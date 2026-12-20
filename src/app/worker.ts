// The solver runs here, in a Web Worker, so the page never freezes.
// The page sends a job; the worker solves, checks the plan independently,
// scores it, and (if there is no plan) finds the clashing rules.
import highsLoader from 'highs';
import wasmUrl from 'highs/runtime?url';
import { solve, findClash, SolveOptions } from '../solver/solve';
import { checkPlan, checkFrozen, scorePlan } from '../check/check';
import type { Scenario } from '../model/scenario';
import type { Plan } from '../model/plan';
import type { RuleId } from '../model/build';
import type { SoftWeights } from '../model/rules';

export interface SolveJob {
  kind: 'solve';
  id: number;
  sc: Scenario;
  rulesOff: RuleId[];
  weights: SoftWeights;
  previous?: Plan;                         // for S4 stability
  frozen?: { before: number; plan: Plan }; // the past can't change
  bans?: { jobId: string; person: string }[];
  timeLimitSec: number;
}
export interface SweepJob { kind: 'sweep'; id: number; sc: Scenario; rulesOff: RuleId[]; values: number[]; timeLimitSec: number }
export type Job = SolveJob | SweepJob;

const highsReady = highsLoader({ locateFile: () => wasmUrl });

self.onmessage = async (e: MessageEvent<Job>) => {
  const job = e.data;
  const highs = await highsReady;
  if (job.kind === 'sweep') {
    // Trade-off explorer: S1 (night fairness) weight changes; S2 (even hours) stays at 1.
    const rows = [];
    for (const v of job.values) {
      const r = solve(highs, job.sc, { rulesOff: job.rulesOff, weights: { S1: v, S2: 1, S3: 0, S4: 0 }, timeLimitSec: job.timeLimitSec });
      const s = r.plan ? scorePlan(job.sc, r.plan) : undefined;
      rows.push({ weight: v, status: r.status, details: s?.details.slice(0, 2) ?? [] });
      postMessage({ id: job.id, kind: 'progress', text: `Trade-off: ${rows.length} of ${job.values.length} solved…` });
    }
    postMessage({ id: job.id, kind: 'sweep', rows });
    return;
  }
  const prevKeys = job.previous ? new Set(job.previous.assignments.flatMap((a) => a.people.map((p) => `${a.jobId}|${a.start}|${p}`))) : undefined;
  const opts: SolveOptions = { rulesOff: job.rulesOff, weights: job.weights, previous: prevKeys, frozen: job.frozen, bans: job.bans, timeLimitSec: job.timeLimitSec };
  const result = solve(highs, job.sc, opts);
  if (result.status === 'infeasible') {
    postMessage({ id: job.id, kind: 'progress', text: 'No plan exists. Finding the rules that clash…' });
    const clash = findClash(highs, job.sc, { ...opts, timeLimitSec: 10 });
    postMessage({ id: job.id, kind: 'solved', result, clash });
    return;
  }
  const plan = result.plan;
  postMessage({
    id: job.id, kind: 'solved', result,
    violations: plan ? checkPlan(job.sc, plan, job.rulesOff) : [],
    frozenIssues: plan && job.frozen ? checkFrozen(job.sc, job.frozen.plan, plan, job.frozen.before) : [],
    score: plan ? scorePlan(job.sc, plan, prevKeys, job.weights) : undefined,
  });
};
