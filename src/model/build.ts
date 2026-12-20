// Turns a Scenario into a solver-neutral model: yes/no variables, linear rows,
// and an objective to minimise. Both Z3 and HiGHS read the same model, so the
// spike compares them fairly.
//
// The key variables:
//   z_j_s   = 1 if job j starts at slot s (slot = hour of the week, 0..167)
//   w_j_s_p = 1 if person p works job j, which starts at slot s
//   sl_p_d_b = 1 if person p sleeps on day d starting at hour b (for 8 hours)

import { Scenario, TaskDef, range } from './scenario';

export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'DEMAND';
export type Term = [number, string];
export interface Row { name: string; rule: RuleId; terms: Term[]; op: '<=' | '>=' | '='; rhs: number }
export interface Model {
  binaries: string[];
  continuous: string[];
  rows: Row[];
  objective: Term[];
}

export interface Job {
  id: string;            // e.g. "life_d2_k1"
  task: TaskDef;
  starts: number[];      // possible start slots
  pinnedStart?: number;  // R7 fixed time (if any)
  index: number;
}

export const SLEEP_HOURS = 8;
export const MAX_DAILY_HOURS = 10;
export const EVA_REST_HOURS = 3;

// Make one Job per piece of work that must happen this week.
export function makeJobs(sc: Scenario): Job[] {
  const jobs: Job[] = [];
  const add = (task: TaskDef, id: string, starts: number[], pinnedStart?: number) =>
    jobs.push({ id, task, starts, pinnedStart, index: jobs.length });
  for (const task of sc.tasks) {
    if (task.perWeek) {
      // Can happen on any day.
      const starts = range(0, sc.days - 1).flatMap((d) => task.startHours.map((h) => d * 24 + h));
      for (let k = 0; k < task.perWeek; k++) add(task, `${task.id}_k${k}`, starts);
      continue;
    }
    for (let d = 0; d < sc.days; d++) {
      if (task.isWatch) {
        // Watch shifts are the structure of the day: always at their hours.
        for (const h of task.fixedStarts!) add(task, `${task.id}_d${d}_h${h}`, [d * 24 + h]);
      } else if (task.fixedStarts) {
        // R7 tasks may start any time of day, but a rule pins them to the stated hour.
        for (const h of task.fixedStarts)
          add(task, `${task.id}_d${d}_h${h}`, task.startHours.map((x) => d * 24 + x), d * 24 + h);
      } else {
        for (let k = 0; k < (task.perDay ?? 1); k++)
          add(task, `${task.id}_d${d}_k${k}`, task.startHours.map((x) => d * 24 + x));
      }
    }
  }
  return jobs;
}

export const zName = (j: Job, s: number) => `z_${j.index}_${s}`;
export const wName = (j: Job, s: number, p: number) => `w_${j.index}_${s}_${p}`;
export const slName = (p: number, d: number, b: number) => `sl_${p}_${d}_${b}`;

// Is person p qualified for this task (rule R1)?
export function qualified(sc: Scenario, task: TaskDef, p: number): boolean {
  const person = sc.crew[p];
  if (task.isEva && !person.eva) return false;
  if (task.skillsAny.length === 0) return true;
  return task.skillsAny.some((s) => person.skills.includes(s));
}

export interface BuildOptions {
  rulesOff?: RuleId[];
  weights?: { S1: number; S2: number; S3: number; S4: number };
  previous?: Set<string>; // w-variable names that were 1 in the previous plan (for S4)
}

export function buildModel(sc: Scenario, opts: BuildOptions = {}) {
  const off = new Set(opts.rulesOff ?? []);
  const W = opts.weights ?? { S1: 10, S2: 1, S3: 3, S4: 2 };
  const jobs = makeJobs(sc);
  const P = sc.crew.length;
  const slots = sc.days * 24;
  const m: Model = { binaries: [], continuous: [], rows: [], objective: [] };
  const row = (rule: RuleId, name: string, terms: Term[], op: Row['op'], rhs: number) => {
    if (!off.has(rule)) m.rows.push({ name, rule, terms, op, rhs });
  };

  // busy[p][t] lists every w variable that has person p working at slot t.
  const busy: Term[][][] = range(0, P - 1).map(() => range(0, slots - 1).map(() => []));
  const evaW: { name: string; p: number; s: number; j: Job }[] = [];

  for (const j of jobs) {
    const zs: Term[] = [];
    for (const s of j.starts) {
      if (s + j.task.duration > slots) continue;
      const z = zName(j, s);
      m.binaries.push(z);
      zs.push([1, z]);
      const ws: Term[] = [];
      const oneOf: Term[] = [];
      for (let p = 0; p < P; p++) {
        const w = wName(j, s, p);
        m.binaries.push(w);
        ws.push([1, w]);
        for (let t = s; t < s + j.task.duration; t++) busy[p][t].push([1, w]);
        if (!qualified(sc, j.task, p)) row('R1', `r1_${w}`, [[1, w]], '=', 0);
        if (j.task.needOneOf?.some((k) => sc.crew[p].skills.includes(k))) oneOf.push([1, w]);
        if (j.task.isEva) evaW.push({ name: w, p, s, j });
      }
      // DEMAND: exactly `headcount` people work the job at the chosen start.
      row('DEMAND', `crew_${j.index}_${s}`, [...ws, [-j.task.headcount, z]], '=', 0);
      if (j.task.needOneOf) row('R1', `oneof_${j.index}_${s}`, [...oneOf, [-1, z]], '>=', 0);
      for (const name of j.task.mustInclude ?? []) {
        const p = sc.crew.findIndex((c) => c.name === name);
        if (p >= 0) row('R1', `must_${j.index}_${s}_${p}`, [[1, wName(j, s, p)], [-1, z]], '>=', 0);
      }
    }
    // DEMAND: every job happens exactly once.
    row('DEMAND', `once_${j.index}`, zs, '=', 1);
    // R7: fixed-time jobs start at their stated hour.
    if (j.pinnedStart !== undefined) row('R7', `fixed_${j.index}`, [[1, zName(j, j.pinnedStart)]], '=', 1);
  }

  // Tidy-up (not a rule): repeated jobs of the same task on the same day are
  // done in order and do not overlap. This removes pointless duplicate answers.
  const startExpr = (j: Job): Term[] =>
    j.starts.filter((s) => s + j.task.duration <= slots).map((s) => [s, zName(j, s)] as Term);
  for (let i = 1; i < jobs.length; i++) {
    const a = jobs[i - 1], b = jobs[i];
    if (a.task !== b.task || a.pinnedStart !== undefined || a.task.isWatch) continue;
    if (a.task.isEva) {
      // EVAs happen on different days: start(b) >= start(a) + 24 - (hours spread).
      row('DEMAND', `order_${b.index}`, [...startExpr(b), ...startExpr(a).map(([c, v]) => [-c, v] as Term)], '>=', 24 - (a.task.startHours.at(-1)! - a.task.startHours[0]));
    } else if (a.id.split('_')[1] === b.id.split('_')[1]) {
      row('DEMAND', `order_${b.index}`, [...startExpr(b), ...startExpr(a).map(([c, v]) => [-c, v] as Term)], '>=', a.task.duration);
    }
  }

  for (let p = 0; p < P; p++) {
    // R2 One place: at most one job per hour.
    for (let t = 0; t < slots; t++)
      if (busy[p][t].length > 1) row('R2', `r2_${p}_${t}`, busy[p][t], '<=', 1);

    for (let d = 0; d < sc.days; d++) {
      // R3 Sleep: pick one 8-hour block inside the day; no work during it.
      const sleepVars = range(0, 24 - SLEEP_HOURS).map((b) => slName(p, d, b));
      if (!off.has('R3')) {
        m.binaries.push(...sleepVars);
        row('R3', `r3pick_${p}_${d}`, sleepVars.map((v) => [1, v] as Term), '=', 1);
        for (let h = 0; h < 24; h++) {
          const t = d * 24 + h;
          const asleep = sleepVars.filter((_, b) => b <= h && h < b + SLEEP_HOURS).map((v) => [1, v] as Term);
          if (busy[p][t].length) row('R3', `r3_${p}_${t}`, [...busy[p][t], ...asleep], '<=', 1);
        }
      }
      // R4 Workload: at most 10 working hours per day.
      const dayTerms = range(d * 24, d * 24 + 23).flatMap((t) => busy[p][t]);
      row('R4', `r4_${p}_${d}`, dayTerms, '<=', MAX_DAILY_HOURS);
      // R5a: at most one EVA per person per day.
      const evaToday = evaW.filter((e) => e.p === p && Math.floor(e.s / 24) === d).map((e) => [1, e.name] as Term);
      if (evaToday.length > 1) row('R5', `r5day_${p}_${d}`, evaToday, '<=', 1);
    }
  }
  // R5b: no work in the 3 hours after an EVA.
  for (const e of evaW) {
    const end = e.s + e.j.task.duration;
    for (let t = end; t < Math.min(end + EVA_REST_HOURS, slots); t++)
      if (busy[e.p][t].length) row('R5', `r5rest_${e.name}_${t}`, [[1, e.name], ...busy[e.p][t]], '<=', 1);
  }
  // R6 Watch: nobody does two watch shifts in a row (one person per shift is DEMAND).
  const watches = jobs.filter((j) => j.task.isWatch).sort((a, b) => a.starts[0] - b.starts[0]);
  for (let i = 1; i < watches.length; i++)
    for (let p = 0; p < P; p++)
      row('R6', `r6_${i}_${p}`, [[1, wName(watches[i - 1], watches[i - 1].starts[0], p)], [1, wName(watches[i], watches[i].starts[0], p)]], '<=', 1);

  // ---------- Soft rules (penalties) ----------
  // S1 fair night watch: minimise the largest number of 00:00 shifts anyone has.
  m.continuous.push('nightMax');
  m.objective.push([W.S1, 'nightMax']);
  for (let p = 0; p < P; p++) {
    const nights = watches.filter((j) => j.starts[0] % 24 === 0).map((j) => [1, wName(j, j.starts[0], p)] as Term);
    m.rows.push({ name: `s1_${p}`, rule: 'DEMAND', terms: [...nights, [-1, 'nightMax']], op: '<=', rhs: 0 });
  }
  // S2 even weekly hours: minimise (most hours) - (fewest hours).
  m.continuous.push('hoursMax', 'hoursMin');
  m.objective.push([W.S2, 'hoursMax'], [-W.S2, 'hoursMin']);
  for (let p = 0; p < P; p++) {
    const all = busy[p].flat();
    m.rows.push({ name: `s2a_${p}`, rule: 'DEMAND', terms: [...all, [-1, 'hoursMax']], op: '<=', rhs: 0 });
    m.rows.push({ name: `s2b_${p}`, rule: 'DEMAND', terms: [...all, [-1, 'hoursMin']], op: '>=', rhs: 0 });
  }
  // S3 preferences: each listed assignment that goes against a wish costs W.S3.
  for (const pref of PREFERENCES) {
    const p = sc.crew.findIndex((c) => c.name === pref.person);
    if (p < 0) continue;
    for (const j of jobs) for (const s of j.starts)
      if (s + j.task.duration <= slots && pref.dislikes(j.task, s % 24))
        m.objective.push([W.S3, wName(j, s, p)]);
  }
  // S4 stability: each assignment from the previous plan that is dropped costs W.S4.
  if (opts.previous) for (const v of opts.previous) if (m.binaries.includes(v)) m.objective.push([-W.S4, v]);

  return { model: m, jobs };
}

// S3: invented crew preferences. `dislikes` says when a job breaks the wish.
export const PREFERENCES: { person: string; wish: string; dislikes: (t: TaskDef, hour: number) => boolean }[] = [
  { person: 'Okoro', wish: 'prefers mornings: no evening watch', dislikes: (t, h) => !!t.isWatch && h === 16 },
  { person: 'Brandt', wish: 'avoids the night watch', dislikes: (t, h) => !!t.isWatch && h === 0 },
  { person: 'Lindqvist', wish: 'likes EVAs to start early (by 08:00)', dislikes: (t, h) => !!t.isEva && h > 8 },
  { person: 'Duarte', wish: 'does the medical check before noon', dislikes: (t, h) => t.id === 'med' && h >= 12 },
  { person: 'Singh', wish: 'no work starting after 20:00', dislikes: (_t, h) => h >= 20 },
];
