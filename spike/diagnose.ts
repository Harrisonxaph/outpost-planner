import { buildModel, RuleId } from '../src/model/build';
import { toLP } from '../src/model/writers';
import { FULL_WEEK } from '../src/model/scenario';
const highs = await (await import('highs')).default();
const days = Number(process.argv[2] ?? 2);
const sc = { ...FULL_WEEK, days, tasks: FULL_WEEK.tasks.map(t => t.id==='eva'? {...t, perWeek: Math.min(4, days)}:t) };
const sets: RuleId[][] = [[], ['R1'],['R2'],['R3'],['R4'],['R5'],['R6'],['R7'],['R3','R4'],['R4','R6'],['R3','R6']];
for (const off of sets) {
  const { model } = buildModel(sc, { rulesOff: off });
  const r = highs.solve(toLP(model), { time_limit: 60, mip_rel_gap: 0.05 });
  console.log(`off=[${off}] -> ${r.Status}`);
}
