// Spike worker: load HiGHS, build the full-week model, solve it, report timings.
import highsLoader from 'highs';
import wasmUrl from 'highs/runtime?url';
import { buildModel } from '../../src/model/build';
import { toLP } from '../../src/model/writers';
import { FULL_WEEK, Scenario } from '../../src/model/scenario';

const sc: Scenario = {
  ...FULL_WEEK,
  crew: FULL_WEEK.crew.map((c) => (c.name === 'Lindqvist' ? { ...c, skills: [...c.skills, 'Engineering'] } : c)),
  tasks: FULL_WEEK.tasks.map((t) => (t.fixedStarts ? t : { ...t, startHours: t.startHours.filter((h) => h % 2 === 0) })),
};
const limit: number = await new Promise((res) => { self.onmessage = (e) => res(e.data); });
const t0 = performance.now();
const highs = await highsLoader({ locateFile: () => wasmUrl });
const t1 = performance.now();
const lp = toLP(buildModel(sc).model);
const t2 = performance.now();
const r = highs.solve(lp, { time_limit: limit, mip_rel_gap: 0.01 });
const t3 = performance.now();
postMessage({ loadMs: Math.round(t1 - t0), buildMs: Math.round(t2 - t1), solveMs: Math.round(t3 - t2), status: r.Status, objective: r.ObjectiveValue });
