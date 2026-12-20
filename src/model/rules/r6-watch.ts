// R6 Watch: the base is always watched, one person per 8-hour shift, and
// nobody does two shifts in a row. ("One person per shift" is already true
// because each shift is a job with headcount 1; this rule adds "not twice in a row".)
import { Ctx } from '../build';

export function applyR6(ctx: Ctx) {
  const shifts = ctx.jobs.filter((j) => j.task.isWatch).sort((a, b) => a.starts[0] - b.starts[0]);
  for (let i = 1; i < shifts.length; i++) {
    const a = shifts[i - 1], b = shifts[i];
    for (let p = 0; p < ctx.crewCount; p++)
      ctx.addRow('R6', `r6_${b.index}_${p}`, [[1, ctx.w(a, a.starts[0], p)], [1, ctx.w(b, b.starts[0], p)]], '<=', 1);
  }
}
