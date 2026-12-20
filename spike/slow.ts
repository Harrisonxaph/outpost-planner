import highsLoader from 'highs';
import { solve, planKeys } from '../src/solver/solve';
import { FULL_WEEK } from '../src/model/scenario';
const highs = await highsLoader();
const base = solve(highs, FULL_WEEK, { timeLimitSec: 10 }).plan!;
const a = base.assignments.find((x) => x.taskId === 'eva')!;
for (const [name, opts] of [
  ['ban + S4', { bans: [{ jobId: a.jobId, person: a.people[0] }], previous: planKeys(base) }],
  ['ban only', { bans: [{ jobId: a.jobId, person: a.people[0] }] }],
  ['S4 only', { previous: planKeys(base) }],
] as const) {
  const r = solve(highs, FULL_WEEK, { ...opts, timeLimitSec: 30 } as any);
  console.log(name, r.status, r.solveMs);
}
const sc = { ...FULL_WEEK, customRules: [
  { kind: 'max_daily_hours', person: 'Okoro', hours: 8, id: 'C1' },
  { kind: 'no_work_between', person: 'Singh', from: 20, to: 24, id: 'C2' },
  { kind: 'not_together', a: 'Brandt', b: 'Lindqvist', id: 'C3' },
  { kind: 'no_task_two_days_running', person: 'Lindqvist', task: 'eva', id: 'C4' }] } as any;
let r = solve(highs, sc, { timeLimitSec: 60 }); console.log('custom4', r.status, r.solveMs);
r = solve(highs, sc, { timeLimitSec: 60, weights: { S1: 0, S2: 0, S3: 0, S4: 0 } }); console.log('custom4 feas', r.status, r.solveMs);
