import highsLoader from 'highs';
import { findClash } from '../src/solver/solve';
import { INFEASIBLE } from '../test/scenarios';
const highs = await highsLoader();
for (const s of INFEASIBLE) {
  const t = performance.now();
  const c = findClash(highs, s.sc);
  console.log(`${s.name}: ${c.demandAlone ? 'DEMAND alone' : c.rules.map(r => r.id).join('+')} (${c.solves} solves, ${(performance.now()-t).toFixed(0)} ms)`);
}
