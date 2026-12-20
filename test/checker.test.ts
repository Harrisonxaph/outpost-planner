// The checker must catch each kind of rule break. We take one valid plan and
// damage it on purpose, one rule at a time.
import { describe, it, expect, beforeAll } from 'vitest';
import highsLoader from 'highs';
import { solve, Plan } from '../src/solver/solve';
import { checkPlan } from '../src/check/check';
import { FULL_WEEK } from '../src/model/scenario';

let good: Plan;
beforeAll(async () => { good = solve(await highsLoader(), FULL_WEEK, { timeLimitSec: 10 }).plan!; });

const copy = (p: Plan): Plan => ({ assignments: p.assignments.map((a) => ({ ...a, people: [...a.people] })) });
const find = (p: Plan, test: (a: Plan['assignments'][0]) => boolean) => p.assignments.find(test)!;
const rulesBroken = (p: Plan) => [...new Set(checkPlan(FULL_WEEK, p).map((v) => v.rule))];

describe('checker catches broken plans', () => {
  it('a valid plan passes', () => expect(checkPlan(FULL_WEEK, good)).toEqual([]));

  it('R1: Mbeki doing the medical check', () => {
    const p = copy(good); find(p, (a) => a.taskId === 'med').people = ['Mbeki'];
    expect(rulesBroken(p)).toContain('R1');
  });
  it('R2: someone doing two jobs at once', () => {
    const p = copy(good);
    const comms = find(p, (a) => a.taskId === 'comms' && a.start === 9);
    const watch = find(p, (a) => a.taskId === 'watch' && a.start === 8);
    watch.people = ['Tanaka']; void comms;
    expect(rulesBroken(p)).toContain('R2');
  });
  it('R3: a day with no 8-hour rest', () => {
    const p = copy(good);
    p.assignments.push({ jobId: 'extra', taskId: 'life', taskName: 'x', start: 4, duration: 2, people: ['Tanaka'] });
    p.assignments.push({ jobId: 'extra2', taskId: 'life', taskName: 'x', start: 15, duration: 2, people: ['Tanaka'] });
    expect(rulesBroken(p)).toContain('R3');
  });
  it('R4: more than 10 hours in a day', () => {
    const p = copy(good);
    const watch = find(p, (a) => a.taskId === 'watch' && a.start === 0);
    const maint = find(p, (a) => a.taskId === 'maint' && a.start < 24 && a.start >= 8);
    maint.people = watch.people;
    expect(rulesBroken(p)).toContain('R4');
  });
  it('R5: work straight after an EVA', () => {
    const p = copy(good);
    const eva = find(p, (a) => a.taskId === 'eva');
    p.assignments.push({ jobId: 'extra', taskId: 'brief', taskName: 'x', start: eva.start + 5, duration: 1, people: [eva.people[0]] });
    expect(rulesBroken(p)).toContain('R5');
  });
  it('R6: two watch shifts in a row', () => {
    const p = copy(good);
    const a = find(p, (x) => x.taskId === 'watch' && x.start === 24 + 8);
    const b = find(p, (x) => x.taskId === 'watch' && x.start === 24 + 16);
    b.people = [...a.people];
    expect(rulesBroken(p)).toContain('R6');
  });
  it('R7: comms window at the wrong time', () => {
    const p = copy(good); find(p, (a) => a.taskId === 'comms').start += 1;
    expect(rulesBroken(p)).toContain('R7');
  });
  it('DEMAND: a missing job', () => {
    const p = copy(good); p.assignments.pop();
    expect(rulesBroken(p)).toContain('DEMAND');
  });
});
