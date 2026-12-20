// Print each person's day-1 hours from a solved plan, as a rough sanity check.
import { buildModel, wName } from '../src/model/build';
import { toLP } from '../src/model/writers';
import { FULL_WEEK } from '../src/model/scenario';
const highs = await (await import('highs')).default();
const { model, jobs } = buildModel(FULL_WEEK);
const r = highs.solve(toLP(model), { time_limit: 8, mip_rel_gap: 0.01 });
const on = (v: string) => ((r.Columns[v] as any)?.Primal ?? 0) > 0.5;
const grid = FULL_WEEK.crew.map(() => Array(168).fill('.'));
for (const j of jobs) for (const s of j.starts) for (let p = 0; p < 8; p++)
  if (on(wName(j, s, p))) for (let t = s; t < s + j.task.duration; t++) grid[p][t] = j.task.id[0].toUpperCase();
console.log('hour      ' + Array.from({length: 24}, (_, h) => h % 10).join(''));
for (const d of [0, 1]) { console.log(`day ${d}`); FULL_WEEK.crew.forEach((c, p) => console.log(c.name.padEnd(10) + grid[p].slice(d*24, d*24+24).join('') + '  ' + grid[p].slice(d*24, d*24+24).filter((x: string) => x !== '.').length + 'h')); }
