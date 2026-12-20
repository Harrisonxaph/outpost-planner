import { buildModel } from '../src/model/build';
import { toLP } from '../src/model/writers';
import { FULL_WEEK, Scenario, Skill } from '../src/model/scenario';
const highs = await (await import('highs')).default();
const addSkill = (sc: Scenario, who: string, s: Skill): Scenario => ({ ...sc, crew: sc.crew.map(c => c.name===who? {...c, skills:[...c.skills, s]}: c) });
const variants: [string, Scenario][] = [
  ['Duarte+Flight', addSkill(FULL_WEEK, 'Duarte', 'Flight')],
  ['Lindqvist+Engineering', addSkill(FULL_WEEK, 'Lindqvist', 'Engineering')],
  ['Mbeki+Command', addSkill(FULL_WEEK, 'Mbeki', 'Command')],
];
for (const [name, sc] of variants) {
  const { model } = buildModel(sc);
  const t = performance.now();
  const r = highs.solve(toLP(model), { time_limit: 120, mip_rel_gap: 0.01 });
  console.log(`${name}: ${r.Status} obj=${r.ObjectiveValue} in ${(performance.now()-t).toFixed(0)} ms`);
}
