// Stage 0 spike: time Z3 and HiGHS on the same model in Node.
// Usage: npx tsx spike/run-node.ts [highs|z3|both] [small|full] [timeLimitSec]
import { buildModel } from '../src/model/build';
import { toLP, toSMT } from '../src/model/writers';
import { FULL_WEEK, CREW, Scenario } from '../src/model/scenario';

const [which = 'both', size = 'small', limit = '60'] = process.argv.slice(2);

// Cut-down base: 3 days, 4 crew who can still cover every task type that
// needs them. Tasks nobody can do are dropped.
function smallScenario(): Scenario {
  const crew = CREW.filter((c) => ['Vale', 'Brandt', 'Lindqvist', 'Singh'].includes(c.name));
  const tasks = FULL_WEEK.tasks
    .filter((t) => !['hydro', 'med', 'comms'].includes(t.id))
    .map((t) => (t.id === 'brief' ? { ...t, headcount: 2 } : t.id === 'eva' ? { ...t, perWeek: 2 } : t));
  return { days: 3, crew, tasks };
}

const sc = size === 'full' ? FULL_WEEK : smallScenario();
const { model } = buildModel(sc);
console.log(`${size}: ${model.binaries.length} binaries, ${model.rows.length} rows`);

async function runHighs() {
  const t0 = performance.now();
  const highs = await (await import('highs')).default();
  const t1 = performance.now();
  const lp = toLP(model);
  const r = highs.solve(lp, { time_limit: Number(limit), mip_rel_gap: 0.01 });
  const t2 = performance.now();
  console.log(`HiGHS: init ${(t1 - t0).toFixed(0)} ms, solve ${(t2 - t1).toFixed(0)} ms, status ${r.Status}, objective ${r.ObjectiveValue}`);
}

async function runZ3() {
  const t0 = performance.now();
  const { init } = await import('z3-solver');
  const { Context } = await init();
  const ctx = Context('main');
  const t1 = performance.now();
  const opt = new ctx.Optimize();
  opt.set('timeout', Number(limit) * 1000);
  opt.fromString(toSMT(model));
  const res = await opt.check();
  const t2 = performance.now();
  let obj = '';
  if (res === 'sat') {
    const mdl = opt.model();
    const v = (n: string) => Number(mdl.eval(ctx.Int.const(n)).toString());
    obj = `nightMax=${v('nightMax')} hoursMax-hoursMin=${v('hoursMax') - v('hoursMin')}`;
  }
  console.log(`Z3: init ${(t1 - t0).toFixed(0)} ms, solve ${(t2 - t1).toFixed(0)} ms, result ${res} ${obj}`);
  process.exit(0); // Z3 keeps worker threads alive
}

if (which !== 'z3') await runHighs();
if (which !== 'highs') await runZ3();
