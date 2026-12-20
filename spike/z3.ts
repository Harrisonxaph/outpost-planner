import { buildModel } from '../src/model/build';
import { toSMT, toLP } from '../src/model/writers';
import { FULL_WEEK, CREW, Scenario, Skill } from '../src/model/scenario';
const size = process.argv[2] ?? 'small'; const limit = Number(process.argv[3] ?? 60);
const addSkill = (sc: Scenario, who: string, s: Skill): Scenario => ({ ...sc, crew: sc.crew.map(c => c.name===who? {...c, skills:[...c.skills, s]}: c) });
const even = (sc: Scenario): Scenario => ({ ...sc, tasks: sc.tasks.map(t => t.fixedStarts ? t : { ...t, startHours: t.startHours.filter(h => h % 2 === 0) }) });
const full = even(addSkill(FULL_WEEK, 'Lindqvist', 'Engineering'));
const small: Scenario = { days: 3, crew: full.crew.filter(c => ['Vale','Brandt','Lindqvist','Singh'].includes(c.name)),
  tasks: full.tasks.filter(t => !['hydro','med','comms','eva'].includes(t.id)).map(t => t.id==='brief'? {...t, headcount: 2}: t.id==='eva'? {...t, perWeek: 2}: t.id==='maint'||t.id==='life'? {...t, perDay:1}: t) };
const sc = size === 'full' ? full : small;
const { model } = buildModel(sc);
console.log(`${size}: ${model.binaries.length} binaries, ${model.rows.length} rows`);
const highs = await (await import('highs')).default();
let t = performance.now(); const h = highs.solve(toLP(model), { time_limit: limit, mip_rel_gap: 0.01 });
console.log(`HiGHS: ${h.Status} obj=${h.ObjectiveValue} in ${(performance.now()-t).toFixed(0)} ms`);
t = performance.now();
const { init } = await import('z3-solver'); const { Context } = await init(); const ctx = Context('main');
console.log(`Z3 init ${(performance.now()-t).toFixed(0)} ms`);
t = performance.now();
const opt = new ctx.Optimize(); opt.set('timeout', limit * 1000); opt.fromString(toSMT(model));
const res = await opt.check();
let obj = ''; if (res === 'sat') { const m = opt.model(); obj = String(m.eval(ctx.Int.const('nightMax'))) }
console.log(`Z3: ${res} (nightMax=${obj}) in ${(performance.now()-t).toFixed(0)} ms`);
process.exit(0);
