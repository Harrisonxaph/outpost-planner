// R5 EVA safety: at most one EVA per person per day, and no task in the
// 3 hours after an EVA ends.
import { Ctx } from '../build';
import { LIMITS } from '../scenario';

export function applyR5(ctx: Ctx) {
  const evaJobs = ctx.jobs.filter((j) => j.task.isEva);
  for (let p = 0; p < ctx.crewCount; p++) {
    for (let d = 0; d < ctx.sc.days; d++) {
      const today = evaJobs.flatMap((j) => j.starts.filter((s) => Math.floor(s / 24) === d)
        .map((s) => [1, ctx.w(j, s, p)] as [number, string]));
      if (today.length > 1) ctx.addRow('R5', `r5day_${p}_${d}`, today, '<=', 1);
    }
    for (const j of evaJobs) for (const s of j.starts) {
      const end = s + j.task.duration;
      for (let t = end; t < Math.min(end + LIMITS.evaRestHours, ctx.slots); t++)
        if (ctx.busy[p][t].length)
          ctx.addRow('R5', `r5rest_${ctx.w(j, s, p)}_${t}`, [[1, ctx.w(j, s, p)], ...ctx.busy[p][t]], '<=', 1);
    }
  }
}
