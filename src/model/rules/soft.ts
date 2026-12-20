// Soft rules: wishes, not laws. Breaking one costs penalty points; the solver
// looks for the plan with the fewest points. Each weight says how many points
// one unit of "badness" costs.
import { Ctx, Job, assignmentKey } from '../build';
import { TaskDef } from '../scenario';

export type SoftId = 'S1' | 'S2' | 'S3' | 'S4';
export type SoftWeights = Record<SoftId, number>;
export const DEFAULT_WEIGHTS: SoftWeights = { S1: 10, S2: 1, S3: 3, S4: 2 };

export const SOFT_NAMES: Record<SoftId, string> = {
  S1: 'Fair night watch: keep down the most 00:00 watches anyone has',
  S2: 'Even hours: shrink the gap between the busiest and quietest person',
  S3: 'Preferences: each assignment against a crew wish costs points',
  S4: 'Stability: each assignment moved from the previous plan costs points',
};

// Night watch = the 00:00-08:00 shift.
export const isNightWatch = (j: { task: TaskDef }, start: number) => !!j.task.isWatch && start % 24 === 0;

// S1: nightMax is at least everyone's count of night watches; minimise it.
export function applyS1(ctx: Ctx, weight: number) {
  ctx.addContinuous('nightMax');
  ctx.addPenalty(weight, 'nightMax');
  for (let p = 0; p < ctx.crewCount; p++) {
    const nights = ctx.jobs.filter((j) => isNightWatch(j, j.starts[0])).map((j) => [1, ctx.w(j, j.starts[0], p)] as [number, string]);
    ctx.addRow('SOFT', `s1_${p}`, [...nights, [-1, 'nightMax']], '<=', 0);
  }
}

// S2: hoursMax >= everyone's weekly hours >= hoursMin; minimise the gap.
export function applyS2(ctx: Ctx, weight: number) {
  ctx.addContinuous('hoursMax');
  ctx.addContinuous('hoursMin');
  ctx.addPenalty(weight, 'hoursMax');
  ctx.addPenalty(-weight, 'hoursMin');
  for (let p = 0; p < ctx.crewCount; p++) {
    const all = ctx.busy[p].flat();
    ctx.addRow('SOFT', `s2max_${p}`, [...all, [-1, 'hoursMax']], '<=', 0);
    ctx.addRow('SOFT', `s2min_${p}`, [...all, [-1, 'hoursMin']], '>=', 0);
  }
}

// S3: invented crew wishes. `dislikes` says when a job goes against the wish.
export const PREFERENCES: { person: string; wish: string; dislikes: (j: Job, hour: number) => boolean }[] = [
  { person: 'Okoro', wish: 'prefers mornings: no evening (16:00) watch', dislikes: (j, h) => !!j.task.isWatch && h === 16 },
  { person: 'Brandt', wish: 'avoids the night (00:00) watch', dislikes: (j, h) => !!j.task.isWatch && h === 0 },
  { person: 'Lindqvist', wish: 'likes EVAs to start by 08:00', dislikes: (j, h) => !!j.task.isEva && h > 8 },
  { person: 'Duarte', wish: 'does the medical check before noon', dislikes: (j, h) => j.task.id === 'med' && h >= 12 },
  { person: 'Singh', wish: 'no work starting at 20:00 or later', dislikes: (_j, h) => h >= 20 },
];

export function applyS3(ctx: Ctx, weight: number) {
  for (const pref of PREFERENCES) {
    const p = ctx.sc.crew.findIndex((c) => c.name === pref.person);
    if (p < 0) continue;
    for (const j of ctx.jobs) for (const s of j.starts)
      if (pref.dislikes(j, s % 24)) ctx.addPenalty(weight, ctx.w(j, s, p));
  }
}

// S4: for each assignment in the previous plan, moved_k = 1 if it is no longer
// in the new plan (moved_k >= 1 - w). Minimise the number moved.
export function applyS4(ctx: Ctx, weight: number) {
  const prev = ctx.options.previous;
  if (!prev) return;
  let k = 0;
  for (const j of ctx.jobs) for (const s of j.starts) ctx.sc.crew.forEach((c, p) => {
    if (!prev.has(assignmentKey(j.id, s, c.name))) return;
    const moved = `moved_${k++}`;
    ctx.addContinuous(moved);
    ctx.addPenalty(weight, moved);
    ctx.addRow('SOFT', `s4_${moved}`, [[1, moved], [1, ctx.w(j, s, p)]], '>=', 1);
  });
}
