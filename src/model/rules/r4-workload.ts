// R4 Workload: at most 10 working hours per person per day (or the scenario's own limit).
import { Ctx } from '../build';
import { dailyLimit } from '../scenario';

export function applyR4(ctx: Ctx) {
  for (let p = 0; p < ctx.crewCount; p++) for (let d = 0; d < ctx.sc.days; d++) {
    const terms = ctx.busy[p].slice(d * 24, d * 24 + 24).flat();
    if (terms.length) ctx.addRow('R4', `r4_${p}_${d}`, terms, '<=', dailyLimit(ctx.sc));
  }
}
