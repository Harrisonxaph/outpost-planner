import { buildModel } from '../src/model/build';
import { toLP } from '../src/model/writers';
import { FULL_WEEK, Scenario, Skill } from '../src/model/scenario';
const highs = await (await import('highs')).default();
const addSkill = (sc: Scenario, who: string, s: Skill): Scenario => ({ ...sc, crew: sc.crew.map(c => c.name===who? {...c, skills:[...c.skills, s]}: c) });
const sc = addSkill(FULL_WEEK, process.argv[2] ?? 'Lindqvist', (process.argv[3] ?? 'Engineering') as Skill);
const { model } = buildModel(sc);
const lp = toLP(model);
for (const tl of [2, 4, 8, 15]) {
  const t = performance.now();
  const r = highs.solve(lp, { time_limit: tl, mip_rel_gap: 0.01 });
  console.log(`limit ${tl}s: ${r.Status} obj=${r.ObjectiveValue} took ${(performance.now()-t).toFixed(0)} ms`);
}
const { model: feas } = buildModel(sc, { weights: { S1: 0, S2: 0, S3: 0, S4: 0 } });
const t = performance.now(); const r = highs.solve(toLP(feas), { time_limit: 60 });
console.log(`feasibility only: ${r.Status} took ${(performance.now()-t).toFixed(0)} ms`);
