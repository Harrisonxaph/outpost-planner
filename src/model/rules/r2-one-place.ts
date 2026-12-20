// R2 One place: nobody does two tasks in the same hour.
import { Ctx } from '../build';

export function applyR2(ctx: Ctx) {
  ctx.busy.forEach((hours, p) => hours.forEach((terms, t) => {
    if (terms.length > 1) ctx.addRow('R2', `r2_${p}_${t}`, terms, '<=', 1);
  }));
}
