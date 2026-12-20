// R1 Skills: tasks are done by people with the needed skills.
import { Ctx } from '../build';
import { qualified } from '../scenario';

export function applyR1(ctx: Ctx) {
  const { sc, jobs } = ctx;
  for (const j of jobs) for (const s of j.starts) {
    // Unqualified people may not work this job.
    sc.crew.forEach((person, p) => {
      if (!qualified(person, j.task)) ctx.addRow('R1', `r1_${ctx.w(j, s, p)}`, [[1, ctx.w(j, s, p)]], '=', 0);
    });
    // "At least one worker has one of these skills" (EVA: Geology or Engineering).
    if (j.task.needOneOf) {
      const terms = sc.crew.flatMap((person, p) =>
        j.task.needOneOf!.some((k) => person.skills.includes(k)) ? [[1, ctx.w(j, s, p)] as [number, string]] : []);
      ctx.addRow('R1', `r1oneof_${j.index}_${s}`, [...terms, [-1, ctx.z(j, s)]], '>=', 0);
    }
    // Named people who must take part (Vale at the briefing).
    for (const name of j.task.mustInclude ?? []) {
      const p = sc.crew.findIndex((c) => c.name === name);
      if (p >= 0) ctx.addRow('R1', `r1must_${j.index}_${s}`, [[1, ctx.w(j, s, p)], [-1, ctx.z(j, s)]], '>=', 0);
      else ctx.addRow('R1', `r1must_${j.index}_${s}`, [[1, ctx.z(j, s)]], '=', 0); // that person isn't on the base
    }
  }
}
