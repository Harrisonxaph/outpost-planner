// Turns a Scenario into a solver-neutral model: yes/no variables, linear rows,
// and an objective to minimise.
//
// The key variables (each is 0 or 1):
//   z_j_s    = 1 if job j starts at slot s (slot = hour of the week, 0..167)
//   w_j_s_p  = 1 if person p works job j, which starts at slot s
//   sl_p_d_b = 1 if person p sleeps on day d from hour b (added by rule R3)
//
// This file only sets up the variables and the "every job happens" sums.
// Each rule lives in its own file in ./rules and adds its own rows.

import { Scenario, TaskDef, range } from './scenario';
import { HARD_RULES, SOFT_RULES, SoftWeights, DEFAULT_WEIGHTS } from './rules';
import { templateFor } from './custom';
import type { Plan } from './plan';

// Rules you can switch off: the seven hard rules, plus custom rules C1, C2, ...
export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | `C${number}`;
export const HARD_IDS: RuleId[] = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'];
// Rows that are not switchable rules: the work list itself (DEMAND), tidy-up
// ordering (ORDER), facts about the week such as illness or a solar storm
// (AVAIL), hours already in the past (FROZEN), "what if" bans from the why
// panel (BAN), and soft-rule helpers (SOFT).
export type RowTag = RuleId | 'DEMAND' | 'ORDER' | 'AVAIL' | 'FROZEN' | 'BAN' | 'SOFT';
export type Term = [number, string];
export interface Row { name: string; tag: RowTag; terms: Term[]; op: '<=' | '>=' | '='; rhs: number }
export interface Model {
  binaries: string[];
  continuous: string[];
  rows: Row[];
  objective: Term[];
}

export interface Job {
  id: string;            // e.g. "life_d2_k1" = life support check, day 2, copy 1
  task: TaskDef;
  starts: number[];      // possible start slots
  pinnedStart?: number;  // stated fixed time (used by R7)
  index: number;
}

export interface BuildOptions {
  rulesOff?: RuleId[];
  weights?: SoftWeights;
  // Assignments in the previous plan, as "jobId|start|person" keys (for S4).
  previous?: Set<string>;
  // Re-planning: jobs of this plan that start before `before` stay exactly as they were.
  frozen?: { before: number; plan: Plan };
  // "What if" bans: this person may not do this job (used by the why panel).
  bans?: { jobId: string; person: string }[];
}

// Everything a rule file needs to add its rows.
export interface Ctx {
  sc: Scenario;
  jobs: Job[];
  slots: number;                    // hours in the plan (days * 24)
  crewCount: number;
  busy: Term[][][];                 // busy[p][t] = w variables with p working at slot t
  w: (j: Job, s: number, p: number) => string;
  z: (j: Job, s: number) => string;
  addRow: (tag: RowTag, name: string, terms: Term[], op: Row['op'], rhs: number) => void;
  addBinary: (name: string) => void;
  addContinuous: (name: string) => void;
  addPenalty: (coef: number, variable: string) => void;
  options: BuildOptions;
}

// Make one Job per piece of work that must happen this week.
export function makeJobs(sc: Scenario): Job[] {
  const jobs: Job[] = [];
  const slots = sc.days * 24;
  const add = (task: TaskDef, id: string, starts: number[], pinnedStart?: number) =>
    jobs.push({ id, task, starts: starts.filter((s) => s + task.duration <= slots), pinnedStart, index: jobs.length });
  for (const task of sc.tasks) {
    if (task.perWeek) {
      // Can happen on any day.
      let starts = range(0, sc.days - 1).flatMap((d) => task.startHours.map((h) => d * 24 + h));
      // One-off jobs (an emergency repair) may only start inside their window.
      if (task.window) starts = starts.filter((s) => s >= task.window![0] && s < task.window![1]);
      for (let k = 0; k < task.perWeek; k++) add(task, `${task.id}_k${k}`, starts);
      continue;
    }
    for (let d = 0; d < sc.days; d++) {
      if (task.isWatch) {
        // Watch shifts are the shape of the day: always at their hours.
        for (const h of task.fixedStarts!) add(task, `${task.id}_d${d}_h${h}`, [d * 24 + h]);
      } else if (task.fixedStarts) {
        // May start at any listed hour, but R7 pins it to its stated hour.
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
export const assignmentKey = (jobId: string, start: number, person: string) => `${jobId}|${start}|${person}`;

export function buildModel(sc: Scenario, options: BuildOptions = {}) {
  const off = new Set(options.rulesOff ?? []);
  const jobs = makeJobs(sc);
  const P = sc.crew.length;
  const slots = sc.days * 24;
  const model: Model = { binaries: [], continuous: [], rows: [], objective: [] };
  const busy: Term[][][] = range(0, P - 1).map(() => range(0, slots - 1).map(() => []));

  const ctx: Ctx = {
    sc, jobs, slots, crewCount: P, busy, options,
    w: wName, z: zName,
    addRow: (tag, name, terms, op, rhs) => {
      if (!off.has(tag as RuleId)) model.rows.push({ name, tag, terms, op, rhs });
    },
    addBinary: (n) => model.binaries.push(n),
    addContinuous: (n) => model.continuous.push(n),
    addPenalty: (coef, v) => model.objective.push([coef, v]),
  };

  // Variables, and DEMAND: each job happens exactly once, with `headcount` people.
  for (const j of jobs) {
    for (const s of j.starts) {
      ctx.addBinary(zName(j, s));
      const ws: Term[] = [];
      for (let p = 0; p < P; p++) {
        const w = wName(j, s, p);
        ctx.addBinary(w);
        ws.push([1, w]);
        for (let t = s; t < s + j.task.duration; t++) busy[p][t].push([1, w]);
      }
      ctx.addRow('DEMAND', `crew_${j.index}_${s}`, [...ws, [-j.task.headcount, zName(j, s)]], '=', 0);
    }
    ctx.addRow('DEMAND', `once_${j.index}`, j.starts.map((s) => [1, zName(j, s)] as Term), '=', 1);
  }

  // ORDER (tidy-up, not a rule): repeated jobs of one task on one day happen in
  // turn without overlapping, and the week's EVAs fall on different days. This
  // removes answers that differ only in which copy is "first".
  const startSum = (j: Job, sign: number): Term[] => j.starts.map((s) => [sign * s, zName(j, s)] as Term);
  for (let i = 1; i < jobs.length; i++) {
    const a = jobs[i - 1], b = jobs[i];
    if (a.task !== b.task || a.task.isWatch || a.pinnedStart !== undefined) continue;
    const day = (j: Job) => j.id.split('_')[1];
    if (a.task.perWeek) {
      const spread = a.task.startHours[a.task.startHours.length - 1] - a.task.startHours[0];
      ctx.addRow('ORDER', `order_${b.index}`, [...startSum(b, 1), ...startSum(a, -1)], '>=', 24 - spread);
    } else if (day(a) === day(b)) {
      ctx.addRow('ORDER', `order_${b.index}`, [...startSum(b, 1), ...startSum(a, -1)], '>=', a.task.duration);
    }
  }

  // AVAIL: nobody works while unavailable (an input, not a switchable rule).
  for (const u of sc.unavailable ?? []) {
    const p = sc.crew.findIndex((c) => c.name === u.person);
    if (p < 0) continue;
    for (let t = Math.max(0, u.from); t < Math.min(u.to, slots); t++)
      for (const [, w] of busy[p][t]) ctx.addRow('AVAIL', `avail_${w}_${t}`, [[1, w]], '=', 0);
  }

  // AVAIL: no EVA may overlap a no-EVA window (solar storm).
  for (const storm of sc.noEva ?? [])
    for (const j of jobs) if (j.task.isEva)
      for (const s of j.starts)
        if (s < storm.to && s + j.task.duration > storm.from) ctx.addRow('AVAIL', `storm_${j.index}_${s}`, [[1, zName(j, s)]], '=', 0);

  // FROZEN: the past can't change. Jobs that started before the crisis stay put,
  // except a job whose worker has just become unavailable (it is handed over).
  if (options.frozen) {
    const byId = new Map(jobs.map((j) => [j.id, j]));
    const isOff = (name: string, from: number, to: number) =>
      (sc.unavailable ?? []).some((u) => u.person === name && u.from < to && u.to > from);
    for (const a of options.frozen.plan.assignments) {
      const j = byId.get(a.jobId);
      if (!j || a.start >= options.frozen.before || !j.starts.includes(a.start)) continue;
      if (a.people.some((n) => isOff(n, a.start, a.start + a.duration))) continue;
      ctx.addRow('FROZEN', `frz_${j.index}`, [[1, zName(j, a.start)]], '=', 1);
      for (const n of a.people) {
        const p = sc.crew.findIndex((c) => c.name === n);
        if (p >= 0) ctx.addRow('FROZEN', `frz_${j.index}_${p}`, [[1, wName(j, a.start, p)]], '=', 1);
      }
    }
  }

  // BAN: "what if this person could not do this job?"
  for (const ban of options.bans ?? []) {
    const p = sc.crew.findIndex((c) => c.name === ban.person);
    for (const j of jobs) if (j.id === ban.jobId && p >= 0)
      for (const s of j.starts) ctx.addRow('BAN', `ban_${j.index}_${s}_${p}`, [[1, wName(j, s, p)]], '=', 0);
  }

  for (const rule of HARD_RULES) if (!off.has(rule.id)) rule.apply(ctx);
  // Custom rules from templates (2d), each with its own ID (C1, C2, ...).
  (sc.customRules ?? []).forEach((r, i) => {
    const id = (r.id ?? `C${i + 1}`) as RuleId;
    if (!off.has(id)) templateFor(r.kind)?.apply(ctx, r, id);
  });
  const weights = options.weights ?? DEFAULT_WEIGHTS;
  for (const rule of SOFT_RULES) if (weights[rule.id] > 0) rule.apply(ctx, weights[rule.id]);

  return { model, jobs };
}
