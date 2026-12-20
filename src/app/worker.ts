// The solver runs here, in a Web Worker, so the page never freezes.
import highsLoader from 'highs';
import wasmUrl from 'highs/runtime?url';
import { solve, findClash } from '../solver/solve';
import { checkPlan, scorePlan } from '../check/check';
import { PAGE_SCENARIOS } from './scenarios';

const highsReady = highsLoader({ locateFile: () => wasmUrl });

self.onmessage = async (e: MessageEvent<{ scenario: number; timeLimitSec: number }>) => {
  const { name, sc } = PAGE_SCENARIOS[e.data.scenario];
  const t0 = performance.now();
  const highs = await highsReady;
  const loadMs = Math.round(performance.now() - t0);
  postMessage({ kind: 'progress', text: `Solving "${name}"…` });
  const result = solve(highs, sc, { timeLimitSec: e.data.timeLimitSec });
  if (result.status === 'infeasible') {
    postMessage({ kind: 'progress', text: 'No plan exists. Looking for the clashing rules…' });
    const clash = findClash(highs, sc);
    postMessage({ kind: 'done', name, result, clash, loadMs });
    return;
  }
  const violations = result.plan ? checkPlan(sc, result.plan) : [];
  const score = result.plan ? scorePlan(sc, result.plan) : undefined;
  postMessage({ kind: 'done', name, result, violations, score, loadMs, crew: sc.crew.map((c) => c.name), days: sc.days });
};
