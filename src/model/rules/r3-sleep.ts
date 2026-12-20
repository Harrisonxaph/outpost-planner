// R3 Sleep: every person gets 8 unbroken off-duty hours inside each calendar day.
// The solver picks one sleep start hour b per person per day; during the
// 8 hours from b, that person may not work.
import { Ctx } from '../build';
import { LIMITS, range } from '../scenario';

export const sleepName = (p: number, d: number, b: number) => `sl_${p}_${d}_${b}`;

export function applyR3(ctx: Ctx) {
  const L = LIMITS.sleepHours;
  for (let p = 0; p < ctx.crewCount; p++) for (let d = 0; d < ctx.sc.days; d++) {
    const starts = range(0, 24 - L);
    starts.forEach((b) => ctx.addBinary(sleepName(p, d, b)));
    ctx.addRow('R3', `r3pick_${p}_${d}`, starts.map((b) => [1, sleepName(p, d, b)]), '=', 1);
    for (let h = 0; h < 24; h++) {
      const work = ctx.busy[p][d * 24 + h];
      if (!work.length) continue;
      const asleep = starts.filter((b) => b <= h && h < b + L).map((b) => [1, sleepName(p, d, b)] as [number, string]);
      ctx.addRow('R3', `r3_${p}_${d}_${h}`, [...work, ...asleep], '<=', 1);
    }
  }
}
