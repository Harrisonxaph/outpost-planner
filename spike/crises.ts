import highsLoader from 'highs';
import { solve, planKeys, findClash } from '../src/solver/solve';
import { checkPlan, checkFrozen, scorePlan } from '../src/check/check';
import { FULL_WEEK } from '../src/model/scenario';
import { applyCrisis, Crisis, describeCrisis } from '../src/model/crises';
const highs = await highsLoader();
const base = solve(highs, FULL_WEEK, { timeLimitSec: 8 }).plan!;
const at = 2 * 24 + 6;
const crises: Crisis[] = [
  { kind: 'illness', at, person: 'Okoro', hours: 24 },
  { kind: 'solar_storm', at },
  { kind: 'equipment_failure', at },
  { kind: 'double', at, person: 'Brandt', hours: 24 },
  { kind: 'illness', at, person: 'Tanaka', hours: 24 },
];
for (const c of crises) {
  const sc = applyCrisis(FULL_WEEK, c);
  const prev = planKeys(base);
  const r = solve(highs, sc, { previous: prev, frozen: { before: at, plan: base }, timeLimitSec: 8 });
  if (!r.plan) { const cl = findClash(highs, sc, { frozen: { before: at, plan: base } }); console.log(describeCrisis(c), r.status, 'clash:', cl.demandAlone ? 'facts' : cl.rules.map(x=>x.id).join('+'), `${r.solveMs}ms`); continue; }
  const s = scorePlan(sc, r.plan, prev);
  console.log(describeCrisis(c), r.status, `${r.solveMs}ms`, 'violations', checkPlan(sc, r.plan).length, 'frozen', checkFrozen(sc, base, r.plan, at).length, 'moved', s.S4 / 2, 'of', prev.size);
}
