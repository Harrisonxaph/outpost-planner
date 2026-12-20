// Stage 2: crises, re-planning, custom rules, "what if" bans.
import { describe, it, expect, beforeAll } from 'vitest';
import highsLoader from 'highs';
import { solve, findClash, planKeys, Highs, Plan } from '../src/solver/solve';
import { checkPlan, checkFrozen, scorePlan } from '../src/check/check';
import { FULL_WEEK, Scenario } from '../src/model/scenario';
import { applyCrisis, Crisis } from '../src/model/crises';
import { validateRule, CustomRule } from '../src/model/custom';

let highs: Highs;
let base: Plan;
const AT = 2 * 24 + 6; // day 3, 06:00
beforeAll(async () => { highs = await highsLoader(); base = solve(highs, FULL_WEEK, { timeLimitSec: 10 }).plan!; });

const replan = (sc: Scenario) => solve(highs, sc, { previous: planKeys(base), frozen: { before: AT, plan: base }, timeLimitSec: 10 });

describe('crises and re-planning', () => {
  const ok: Crisis[] = [
    { kind: 'illness', at: AT, person: 'Okoro', hours: 24 },
    { kind: 'solar_storm', at: AT },
    { kind: 'equipment_failure', at: AT },
    { kind: 'double', at: AT, person: 'Brandt', hours: 24 },
  ];
  for (const c of ok) it(`${c.kind} re-plans validly, keeps the past, moves little`, () => {
    const sc = applyCrisis(FULL_WEEK, c);
    const r = replan(sc);
    expect(r.plan).toBeDefined();
    expect(checkPlan(sc, r.plan!)).toEqual([]);
    expect(checkFrozen(sc, base, r.plan!, AT)).toEqual([]);
    expect(scorePlan(sc, r.plan!, planKeys(base)).S4 / 2).toBeLessThan(20);
  });
  it('the repair job is done by 2 engineers inside its 24-hour window', () => {
    const sc = applyCrisis(FULL_WEEK, { kind: 'equipment_failure', at: AT });
    const repair = replan(sc).plan!.assignments.find((a) => a.taskId === 'repair')!;
    expect(repair.people).toHaveLength(2);
    expect(repair.start).toBeGreaterThanOrEqual(AT);
    expect(repair.start).toBeLessThan(AT + 24);
  });
  it('Tanaka ill for a day clashes on R1 + R7 (comms could move if times were free)', () => {
    const sc = applyCrisis(FULL_WEEK, { kind: 'illness', at: AT, person: 'Tanaka', hours: 24 });
    expect(replan(sc).status).toBe('infeasible');
    const c = findClash(highs, sc, { frozen: { before: AT, plan: base } });
    expect(c.rules.map((r) => r.id).sort()).toEqual(['R1', 'R7']);
  });
});

describe('custom rules', () => {
  const add = (...rules: CustomRule[]): Scenario => ({ ...FULL_WEEK, customRules: rules.map((r, i) => ({ ...r, id: `C${i + 1}` })) });
  it('validation catches bad input', () => {
    expect(validateRule({ kind: 'day_off', person: 'Vale', day: 0 }, FULL_WEEK).ok).toBe(false);
    expect(validateRule({ kind: 'not_together', a: 'Vale', b: 'Vale' }, FULL_WEEK).ok).toBe(false);
    expect(validateRule({ kind: 'max_daily_hours', person: 'Vale', hours: 8, extra: 1 }, FULL_WEEK).ok).toBe(false);
    expect(validateRule({ kind: 'max_daily_hours', person: 'Vale', hours: 8 }, FULL_WEEK).ok).toBe(true);
  });
  it('the solver obeys custom rules and the checker confirms it', () => {
    const sc = add(
      { kind: 'max_daily_hours', person: 'Okoro', hours: 9 },
      { kind: 'no_work_between', person: 'Singh', from: 20, to: 24 },
      { kind: 'not_together', a: 'Mbeki', b: 'Duarte' },
      { kind: 'no_task_two_days_running', person: 'Lindqvist', task: 'eva' },
    );
    // Starting from the current plan (S4) helps the solver find a plan fast.
    const r = solve(highs, sc, { previous: planKeys(base), timeLimitSec: 20 });
    expect(r.plan).toBeDefined();
    expect(checkPlan(sc, r.plan!)).toEqual([]);
  });
  it('the checker catches a broken custom rule', () => {
    const sc = add({ kind: 'day_off', person: 'Vale', day: 1 });
    expect(checkPlan(sc, base).some((v) => v.rule === 'C1')).toBe(true);
  });
  it('an impossible custom rule is named in the clash report', () => {
    const sc = add({ kind: 'day_off', person: 'Tanaka', day: 2 });
    expect(solve(highs, sc, { timeLimitSec: 10 }).status).toBe('infeasible');
    const c = findClash(highs, sc);
    expect(c.rules.map((r) => r.id)).toContain('C1');
  });
});

describe('what if (why panel)', () => {
  it('banning one assignment still gives a valid plan that avoids it', () => {
    const a = base.assignments.find((x) => x.taskId === 'maint' && x.start > 30)!;
    const r = solve(highs, FULL_WEEK, { bans: [{ jobId: a.jobId, person: a.people[0] }], previous: planKeys(base), timeLimitSec: 10 });
    expect(checkPlan(FULL_WEEK, r.plan!)).toEqual([]);
    expect(r.plan!.assignments.find((x) => x.jobId === a.jobId)!.people).not.toContain(a.people[0]);
  });
  it('banning the only medic from a medical check is impossible, blamed on R1', () => {
    const r = solve(highs, FULL_WEEK, { bans: [{ jobId: 'med_d0_k0', person: 'Duarte' }], timeLimitSec: 10 });
    expect(r.status).toBe('infeasible');
    const c = findClash(highs, FULL_WEEK, { bans: [{ jobId: 'med_d0_k0', person: 'Duarte' }] });
    expect(c.rules.map((x) => x.id)).toEqual(['R1']);
  });
});
