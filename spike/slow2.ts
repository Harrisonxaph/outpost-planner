import highsLoader from 'highs';
import { solve, planKeys } from '../src/solver/solve';
import { FULL_WEEK } from '../src/model/scenario';
const highs = await highsLoader();
const base = solve(highs, FULL_WEEK, { timeLimitSec: 10 }).plan!;
for (const task of ['maint', 'life', 'watch', 'brief']) {
  const a = base.assignments.find((x) => x.taskId === task && x.start > 30)!;
  const r = solve(highs, FULL_WEEK, { bans: [{ jobId: a.jobId, person: a.people[a.people.length - 1] }], previous: planKeys(base), timeLimitSec: 15 });
  console.log('ban', task, a.people.at(-1), r.status, r.solveMs);
}
const sc = { ...FULL_WEEK, customRules: [
  { kind: 'max_daily_hours', person: 'Okoro', hours: 9, id: 'C1' },
  { kind: 'no_work_between', person: 'Singh', from: 20, to: 24, id: 'C2' },
  { kind: 'not_together', a: 'Mbeki', b: 'Duarte', id: 'C3' },
  { kind: 'no_task_two_days_running', person: 'Lindqvist', task: 'eva', id: 'C4' }] } as any;
const r = solve(highs, sc, { timeLimitSec: 20 }); console.log('custom4', r.status, r.solveMs);
