// R7 Fixed times: briefings and comms windows start at their stated hours.
import { Ctx } from '../build';

export function applyR7(ctx: Ctx) {
  for (const j of ctx.jobs)
    if (j.pinnedStart !== undefined) {
      if (j.starts.includes(j.pinnedStart)) ctx.addRow('R7', `r7_${j.index}`, [[1, ctx.z(j, j.pinnedStart)]], '=', 1);
      else ctx.addRow('R7', `r7_${j.index}`, j.starts.map((s) => [1, ctx.z(j, s)]), '=', 0); // stated hour impossible
    }
}
