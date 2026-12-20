// Training mode: the offline missions give the answers the page promises,
// and the scenario's own daily limit reaches both the solver and the checker.
import { describe, it, expect } from 'vitest';
import highsLoader from 'highs';
import { MISSIONS, practiceModel } from '../src/app/training';
import { runEval, summarise } from '../src/translate/eval';
import { FULL_WEEK } from '../src/model/scenario';
import { solve } from '../src/solver/solve';
import { checkPlan } from '../src/check/check';

describe('training missions', () => {
  it('every mission has a question, choices, key points and a model answer', () => {
    for (const m of MISSIONS) {
      expect(m.choices.length).toBeGreaterThanOrEqual(3);
      expect(m.keyPoints.length).toBeGreaterThanOrEqual(2);
      expect(m.modelAnswer.length).toBeGreaterThan(40);
    }
  });
  it('the practice model scores 25 of 30 (guardrail catches Ripley, misses 30 hours)', async () => {
    const s = summarise(await runEval(FULL_WEEK, practiceModel));
    expect(s.pass).toBe(25);
    expect(s.guardrailSaves).toBe(1);
  });
  it('the guardrail mission: our check rejects day 9', async () => {
    const m = MISSIONS.find((x) => x.title === 'The guardrail')!;
    const o = await m.run({} as never);
    expect(m.choices[o.answer]).toBe('Our check rejects it');
  });
});

describe('scenario daily limit', () => {
  it('maxDailyHours 9 is obeyed by the solver and enforced by the checker', async () => {
    const highs = await highsLoader();
    const sc = { ...FULL_WEEK, maxDailyHours: 9 };
    const r = solve(highs, sc, { timeLimitSec: 10 });
    expect(r.plan).toBeDefined();
    expect(checkPlan(sc, r.plan!)).toEqual([]);
    // The same plan judged against a limit of 7 must show R4 problems.
    expect(checkPlan({ ...FULL_WEEK, maxDailyHours: 7 }, r.plan!).some((v) => v.rule === 'R4')).toBe(true);
  }, 30000);
});
