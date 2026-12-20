import { buildModel } from '../src/model/build';
import { toLP } from '../src/model/writers';
import { FULL_WEEK, Scenario, Skill } from '../src/model/scenario';
const highs = await (await import('highs')).default();
const addSkill = (sc: Scenario, who: string, s: Skill): Scenario => ({ ...sc, crew: sc.crew.map(c => c.name===who? {...c, skills:[...c.skills, s]}: c) });
const base = addSkill(FULL_WEEK, 'Lindqvist', 'Engineering');
const variants: [string, Scenario][] = [
 ['even starts', { ...base, tasks: base.tasks.map(t => t.fixedStarts ? t : { ...t, startHours: t.startHours.filter(h => h % 2 === 0) }) }],
 ['06-22 window', { ...base, tasks: base.tasks.map(t => t.fixedStarts ? t : { ...t, startHours: t.startHours.filter(h => h >= 6 && h + t.duration <= 22) }) }],
];
for (const [name, sc] of variants) {
  const lp = toLP(buildModel(sc).model);
  for (const tl of [3, 6, 60]) {
    const t = performance.now();
    const r = highs.solve(lp, { time_limit: tl, mip_rel_gap: 0.01 });
    console.log(`${name} limit ${tl}s: ${r.Status} obj=${r.ObjectiveValue} took ${(performance.now()-t).toFixed(0)} ms`);
  }
}
