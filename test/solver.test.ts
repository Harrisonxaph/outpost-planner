// Every plan the solver makes is checked rule by rule by the independent checker.
import { describe, it, expect, beforeAll } from 'vitest';
import highsLoader from 'highs';
import { solve, findClash, planKeys, Highs } from '../src/solver/solve';
import { checkPlan, scorePlan } from '../src/check/check';
import { FEASIBLE, INFEASIBLE, EXPECTED_CLASH, ill, withIll } from './scenarios';
import { FULL_WEEK } from '../src/model/scenario';

let highs: Highs;
beforeAll(async () => { highs = await highsLoader(); });
const LIMIT = 10; // seconds per solve

describe('scenarios with a valid plan', () => {
  for (const f of FEASIBLE) it(f.name, () => {
    const r = solve(highs, f.sc, { rulesOff: f.rulesOff, timeLimitSec: LIMIT });
    expect(['optimal', 'feasible']).toContain(r.status);
    expect(checkPlan(f.sc, r.plan!, f.rulesOff)).toEqual([]);
  });
});

describe('impossible scenarios name the clashing rules', () => {
  for (const s of INFEASIBLE) it(`${s.name} (${s.why})`, () => {
    expect(solve(highs, s.sc, { timeLimitSec: LIMIT }).status).toBe('infeasible');
    const c = findClash(highs, s.sc);
    expect(c.demandAlone ? 'DEMAND' : c.rules.map((r) => r.id).join('+')).toBe(EXPECTED_CLASH[s.name]);
  });
});

describe('soft rules', () => {
  it('S4 stability: re-planning after an illness keeps most of the old plan', () => {
    const first = solve(highs, FULL_WEEK, { timeLimitSec: LIMIT }).plan!;
    const previous = planKeys(first);
    const sick = withIll(FULL_WEEK, ill('Okoro', 2, 2));
    const stable = solve(highs, sick, { previous, timeLimitSec: LIMIT }).plan!;
    const free = solve(highs, sick, { previous, weights: { S1: 10, S2: 1, S3: 3, S4: 0 }, timeLimitSec: LIMIT }).plan!;
    expect(checkPlan(sick, stable)).toEqual([]);
    const movedStable = scorePlan(sick, stable, previous).S4 / 2;
    const movedFree = scorePlan(sick, free, previous).S4 / 2;
    expect(movedStable).toBeLessThan(movedFree);
    expect(movedStable).toBeLessThan(previous.size / 4); // most assignments stay put
  });

  it('S1 fairness: nobody gets more than 2 night watches by default', () => {
    const plan = solve(highs, FULL_WEEK, { timeLimitSec: LIMIT }).plan!;
    expect(scorePlan(FULL_WEEK, plan).S1).toBeLessThanOrEqual(20);
  });

  it('S3 preferences: a heavy weight means no wish is broken', () => {
    const plan = solve(highs, FULL_WEEK, { weights: { S1: 0, S2: 0, S3: 50, S4: 0 }, timeLimitSec: LIMIT }).plan!;
    expect(scorePlan(FULL_WEEK, plan).S3).toBe(0);
  });
});
