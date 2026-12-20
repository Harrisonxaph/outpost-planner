// Independent plan checker. It never looks at the solver's model: it reads a
// finished plan and checks every hard rule directly, the way a person would.
// The tests run it on every plan, so a bug in the model can't hide.
import { Plan } from '../solver/solve';
import { Scenario, qualified, LIMITS, range, dailyLimit } from '../model/scenario';
import { makeJobs, RuleId } from '../model/build';
import { PREFERENCES, SoftWeights, DEFAULT_WEIGHTS } from '../model/rules';
import { templateFor } from '../model/custom';

export interface Violation { rule: RuleId | 'DEMAND' | 'AVAIL'; message: string }

const hh = (slot: number) => `day ${Math.floor(slot / 24) + 1} ${String(slot % 24).padStart(2, '0')}:00`;

export function checkPlan(sc: Scenario, plan: Plan, rulesOff: RuleId[] = []): Violation[] {
  const v: Violation[] = [];
  const on = (r: RuleId) => !rulesOff.includes(r);
  const slots = sc.days * 24;
  const crewByName = new Map(sc.crew.map((c) => [c.name, c]));
  const byJob = new Map(plan.assignments.map((a) => [a.jobId, a]));

  // DEMAND: every job is done once, with the right number of people.
  for (const j of makeJobs(sc)) {
    const a = byJob.get(j.id);
    if (!a) { v.push({ rule: 'DEMAND', message: `${j.id} is missing` }); continue; }
    if (a.people.length !== j.task.headcount || new Set(a.people).size !== a.people.length)
      v.push({ rule: 'DEMAND', message: `${j.id} has ${a.people.length} people, needs ${j.task.headcount}` });
    if (!j.starts.includes(a.start)) v.push({ rule: 'DEMAND', message: `${j.id} starts at an allowed hour? no: ${hh(a.start)}` });
    // R7: fixed-time jobs at their stated hour.
    if (on('R7') && j.pinnedStart !== undefined && a.start !== j.pinnedStart)
      v.push({ rule: 'R7', message: `${j.task.name} at ${hh(a.start)}, should be ${hh(j.pinnedStart)}` });
  }
  if (plan.assignments.length !== byJob.size) v.push({ rule: 'DEMAND', message: 'a job appears twice' });

  // Build each person's hour-by-hour timetable.
  const work = new Map(sc.crew.map((c) => [c.name, range(0, slots - 1).map(() => [] as string[])]));
  for (const a of plan.assignments) for (const name of a.people) {
    const person = crewByName.get(name);
    if (!person) { v.push({ rule: 'DEMAND', message: `${name} is not on the base` }); continue; }
    for (let t = a.start; t < a.start + a.duration; t++) work.get(name)![t]?.push(a.jobId);
  }
  const task = (a: { taskId: string }) => sc.tasks.find((t) => t.id === a.taskId)!;

  // R1: qualified people, a Geology/Engineering person on each EVA, Vale at briefings.
  if (on('R1')) for (const a of plan.assignments) {
    const t = task(a);
    for (const name of a.people) {
      const person = crewByName.get(name);
      if (person && !qualified(person, t)) v.push({ rule: 'R1', message: `${name} is not qualified for ${t.name}` });
    }
    if (t.needOneOf && !a.people.some((n) => t.needOneOf!.some((s) => crewByName.get(n)?.skills.includes(s))))
      v.push({ rule: 'R1', message: `${a.jobId} has nobody with ${t.needOneOf.join(' or ')}` });
    for (const must of t.mustInclude ?? [])
      if (!a.people.includes(must)) v.push({ rule: 'R1', message: `${must} is missing from ${a.jobId}` });
  }

  // AVAIL: nobody works while unavailable.
  for (const u of sc.unavailable ?? []) {
    const hours = work.get(u.person);
    if (hours) for (let t = u.from; t < Math.min(u.to, slots); t++)
      if (hours[t].length) v.push({ rule: 'AVAIL', message: `${u.person} works at ${hh(t)} while unavailable` });
  }

  for (const [name, hours] of work) {
    // R2: one job per hour.
    if (on('R2')) hours.forEach((jobs, t) => {
      if (jobs.length > 1) v.push({ rule: 'R2', message: `${name} has ${jobs.join(' + ')} at ${hh(t)}` });
    });
    for (let d = 0; d < sc.days; d++) {
      const day = hours.slice(d * 24, d * 24 + 24);
      // R3: longest off-duty run inside the day must be at least 8 hours.
      if (on('R3')) {
        let run = 0, best = 0;
        for (const jobs of day) { run = jobs.length ? 0 : run + 1; best = Math.max(best, run); }
        if (best < LIMITS.sleepHours) v.push({ rule: 'R3', message: `${name} has only ${best} free hours in a row on day ${d + 1}` });
      }
      // R4: at most 10 working hours.
      const worked = day.filter((jobs) => jobs.length).length;
      if (on('R4') && worked > dailyLimit(sc)) v.push({ rule: 'R4', message: `${name} works ${worked} h on day ${d + 1}` });
    }
  }

  // R5: one EVA per person per day; nothing in the 3 hours after.
  if (on('R5')) for (const a of plan.assignments.filter((x) => task(x).isEva)) {
    for (const name of a.people) {
      const sameDay = plan.assignments.filter((b) => task(b).isEva && b.people.includes(name) && Math.floor(b.start / 24) === Math.floor(a.start / 24));
      if (sameDay.length > 1 && sameDay[0] === a) v.push({ rule: 'R5', message: `${name} has ${sameDay.length} EVAs on day ${Math.floor(a.start / 24) + 1}` });
      const end = a.start + a.duration;
      for (let t = end; t < Math.min(end + LIMITS.evaRestHours, slots); t++)
        if (work.get(name)?.[t].length) v.push({ rule: 'R5', message: `${name} works at ${hh(t)}, within 3 h after an EVA` });
    }
  }

  // R6: one person per watch shift (DEMAND checks the count), never two shifts in a row.
  if (on('R6')) {
    const shifts = plan.assignments.filter((a) => task(a).isWatch).sort((a, b) => a.start - b.start);
    for (let i = 1; i < shifts.length; i++)
      for (const name of shifts[i].people)
        if (shifts[i - 1].people.includes(name) && shifts[i - 1].start + 8 === shifts[i].start)
          v.push({ rule: 'R6', message: `${name} has two watch shifts in a row at ${hh(shifts[i - 1].start)}` });
    // Always covered: every hour of the week has someone on watch.
    const covered = new Array(slots).fill(false);
    for (const s of shifts) for (let t = s.start; t < s.start + s.duration; t++) covered[t] = true;
    const gap = covered.findIndex((c) => !c);
    if (gap >= 0) v.push({ rule: 'R6', message: `nobody on watch at ${hh(gap)}` });
  }
  // AVAIL: no EVA overlaps a no-EVA window (solar storm).
  for (const storm of sc.noEva ?? [])
    for (const a of plan.assignments)
      if (task(a).isEva && a.start < storm.to && a.start + a.duration > storm.from)
        v.push({ rule: 'AVAIL', message: `${a.jobId} at ${hh(a.start)} overlaps the ${storm.reason}` });

  // Custom rules from templates: each template knows how to check itself.
  (sc.customRules ?? []).forEach((r, i) => {
    const id = (r.id ?? `C${i + 1}`) as RuleId;
    if (on(id)) for (const message of templateFor(r.kind)?.check(sc, plan, r) ?? []) v.push({ rule: id, message });
  });
  return v;
}

// Re-planning check: every job that started before `before` is unchanged,
// unless one of its workers became unavailable (then it was handed over).
export function checkFrozen(sc: Scenario, oldPlan: Plan, newPlan: Plan, before: number): string[] {
  const now = new Map(newPlan.assignments.map((a) => [a.jobId, a]));
  const out: string[] = [];
  for (const a of oldPlan.assignments) {
    if (a.start >= before) continue;
    const handedOver = a.people.some((n) => (sc.unavailable ?? []).some((u) => u.person === n && u.from < a.start + a.duration && u.to > a.start));
    if (handedOver) continue;
    const b = now.get(a.jobId);
    if (!b || b.start !== a.start || [...b.people].sort().join() !== [...a.people].sort().join())
      out.push(`${a.jobId} changed although it was already in the past`);
  }
  return out;
}

// Soft-rule scores worked out from the plan itself (also used by the "why" panel later).
export interface SoftScore { S1: number; S2: number; S3: number; S4: number; total: number; details: string[] }

export function scorePlan(sc: Scenario, plan: Plan, previous?: Set<string>, weights: SoftWeights = DEFAULT_WEIGHTS): SoftScore {
  const details: string[] = [];
  const nights = new Map(sc.crew.map((c) => [c.name, 0]));
  const hours = new Map(sc.crew.map((c) => [c.name, 0]));
  let wishes = 0, moved = 0;
  const task = (id: string) => sc.tasks.find((t) => t.id === id)!;
  for (const a of plan.assignments) {
    const t = task(a.taskId);
    for (const name of a.people) {
      hours.set(name, hours.get(name)! + a.duration);
      if (t.isWatch && a.start % 24 === 0) nights.set(name, nights.get(name)! + 1);
      for (const pref of PREFERENCES)
        if (pref.person === name && pref.dislikes({ task: t } as any, a.start % 24)) {
          wishes++;
          details.push(`${name} ${pref.wish}, but has ${t.name} at day ${Math.floor(a.start / 24) + 1} ${a.start % 24}:00`);
        }
    }
  }
  if (previous) {
    const now = new Set(plan.assignments.flatMap((a) => a.people.map((p) => `${a.jobId}|${a.start}|${p}`)));
    for (const k of previous) if (!now.has(k)) moved++;
  }
  const nightMax = Math.max(...nights.values());
  const hourGap = Math.max(...hours.values()) - Math.min(...hours.values());
  const S1 = weights.S1 * nightMax, S2 = weights.S2 * hourGap, S3 = weights.S3 * wishes, S4 = weights.S4 * moved;
  details.unshift(`Most night watches for one person: ${nightMax}`, `Weekly hours range: ${Math.min(...hours.values())}–${Math.max(...hours.values())}`, `Assignments moved: ${moved}`);
  return { S1, S2, S3, S4, total: S1 + S2 + S3 + S4, details };
}
