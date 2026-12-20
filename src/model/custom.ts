// Rule templates (Stage 2d): rules you can add without writing code.
//
// A custom rule is a small piece of JSON, e.g.
//   { "kind": "max_daily_hours", "person": "Okoro", "hours": 8 }
// Every template has four parts:
//   fields   - what the JSON must contain (used to validate it)
//   describe - reads the rule back in plain English
//   apply    - adds solver rows (like the files in ./rules)
//   check    - checks a finished plan, independently of the solver
//
// The list is deliberately short. A small, strict format is what makes it safe
// for a language model to fill in (Stage 3): anything else is rejected.

import type { Ctx, Term, RuleId } from './build';
import type { Scenario } from './scenario';
import type { Plan } from './plan';

export type FieldType = 'person' | 'task' | 'hour' | 'day' | 'count';
export interface FieldSpec { name: string; type: FieldType; label: string }

export type CustomRule = { id?: string; kind: string } & Record<string, string | number>;

interface Template {
  kind: string;
  title: string;          // shown in the menu
  fields: FieldSpec[];
  describe: (r: CustomRule) => string;
  apply: (ctx: Ctx, r: CustomRule, id: RuleId) => void;
  check: (sc: Scenario, plan: Plan, r: CustomRule) => string[];
}

// ---- helpers ----
const personIndex = (ctx: Ctx, name: unknown) => ctx.sc.crew.findIndex((c) => c.name === name);
const dayOf = (slot: number) => Math.floor(slot / 24);
const hoursOn = (plan: Plan, person: string, day: number) => {
  const hours = new Set<number>();
  for (const a of plan.assignments) if (a.people.includes(person))
    for (let t = a.start; t < a.start + a.duration; t++) if (dayOf(t) === day) hours.add(t % 24);
  return hours;
};

export const TEMPLATES: Template[] = [
  {
    kind: 'max_daily_hours',
    title: 'Person works at most N hours a day',
    fields: [{ name: 'person', type: 'person', label: 'Person' }, { name: 'hours', type: 'count', label: 'Max hours' }],
    describe: (r) => `${r.person} works at most ${r.hours} hours a day.`,
    apply: (ctx, r, id) => {
      const p = personIndex(ctx, r.person);
      for (let d = 0; d < ctx.sc.days; d++)
        ctx.addRow(id, `${id}_${d}`, ctx.busy[p].slice(d * 24, d * 24 + 24).flat(), '<=', Number(r.hours));
    },
    check: (sc, plan, r) => {
      const out: string[] = [];
      for (let d = 0; d < sc.days; d++) {
        const n = hoursOn(plan, String(r.person), d).size;
        if (n > Number(r.hours)) out.push(`${r.person} works ${n} h on day ${d + 1}`);
      }
      return out;
    },
  },
  {
    kind: 'no_work_between',
    title: 'Person never works between two hours',
    fields: [
      { name: 'person', type: 'person', label: 'Person' },
      { name: 'from', type: 'hour', label: 'From hour' },
      { name: 'to', type: 'hour', label: 'To hour' },
    ],
    describe: (r) => `${r.person} never works between ${pad(r.from)}:00 and ${pad(r.to)}:00.`,
    apply: (ctx, r, id) => {
      const p = personIndex(ctx, r.person);
      for (let t = 0; t < ctx.slots; t++)
        if (inHours(t % 24, r)) for (const [, w] of ctx.busy[p][t]) ctx.addRow(id, `${id}_${w}_${t}`, [[1, w]], '=', 0);
    },
    check: (sc, plan, r) => {
      const out: string[] = [];
      for (let d = 0; d < sc.days; d++)
        for (const h of hoursOn(plan, String(r.person), d)) if (inHours(h, r)) out.push(`${r.person} works at day ${d + 1} ${pad(h)}:00`);
      return out;
    },
  },
  {
    kind: 'not_together',
    title: 'Two people never on the same job',
    fields: [{ name: 'a', type: 'person', label: 'Person A' }, { name: 'b', type: 'person', label: 'Person B' }],
    describe: (r) => `${r.a} and ${r.b} are never on the same job.`,
    apply: (ctx, r, id) => {
      const a = personIndex(ctx, r.a), b = personIndex(ctx, r.b);
      for (const j of ctx.jobs) if (j.task.headcount > 1) for (const s of j.starts)
        ctx.addRow(id, `${id}_${j.index}_${s}`, [[1, ctx.w(j, s, a)], [1, ctx.w(j, s, b)]], '<=', 1);
    },
    check: (_sc, plan, r) => plan.assignments
      .filter((x) => x.people.includes(String(r.a)) && x.people.includes(String(r.b)))
      .map((x) => `${r.a} and ${r.b} are both on ${x.jobId}`),
  },
  {
    kind: 'day_off',
    title: 'Person has a whole day off',
    fields: [{ name: 'person', type: 'person', label: 'Person' }, { name: 'day', type: 'day', label: 'Day' }],
    describe: (r) => `${r.person} has day ${r.day} off.`,
    apply: (ctx, r, id) => {
      const p = personIndex(ctx, r.person), d = Number(r.day) - 1;
      for (let t = d * 24; t < d * 24 + 24; t++) for (const [, w] of ctx.busy[p][t] ?? []) ctx.addRow(id, `${id}_${w}_${t}`, [[1, w]], '=', 0);
    },
    check: (_sc, plan, r) => (hoursOn(plan, String(r.person), Number(r.day) - 1).size ? [`${r.person} works on day ${r.day}`] : []),
  },
  {
    kind: 'max_task_per_week',
    title: 'Person does a task at most N times a week',
    fields: [
      { name: 'person', type: 'person', label: 'Person' },
      { name: 'task', type: 'task', label: 'Task' },
      { name: 'count', type: 'count', label: 'Max times' },
    ],
    describe: (r) => `${r.person} does ${taskName(r.task)} at most ${r.count} times a week.`,
    apply: (ctx, r, id) => {
      const p = personIndex(ctx, r.person);
      const terms: Term[] = ctx.jobs.filter((j) => j.task.id === r.task).flatMap((j) => j.starts.map((s) => [1, ctx.w(j, s, p)] as Term));
      ctx.addRow(id, id, terms, '<=', Number(r.count));
    },
    check: (_sc, plan, r) => {
      const n = plan.assignments.filter((a) => a.taskId === r.task && a.people.includes(String(r.person))).length;
      return n > Number(r.count) ? [`${r.person} does ${taskName(r.task)} ${n} times`] : [];
    },
  },
  {
    kind: 'no_task_two_days_running',
    title: 'Person never does a task two days running',
    fields: [{ name: 'person', type: 'person', label: 'Person' }, { name: 'task', type: 'task', label: 'Task' }],
    describe: (r) => `${r.person} never does ${taskName(r.task)} two days running.`,
    apply: (ctx, r, id) => {
      const p = personIndex(ctx, r.person);
      const onDay = (d: number): Term[] => ctx.jobs.filter((j) => j.task.id === r.task)
        .flatMap((j) => j.starts.filter((s) => dayOf(s) === d).map((s) => [1, ctx.w(j, s, p)] as Term));
      // "Did it on day d" can count above 1 (e.g. two maintenance jobs), so
      // compare each single job on day d with each single job on day d+1.
      for (let d = 0; d + 1 < ctx.sc.days; d++)
        for (const [, x] of onDay(d)) for (const [, y] of onDay(d + 1))
          ctx.addRow(id, `${id}_${x}_${y}`, [[1, x], [1, y]], '<=', 1);
    },
    check: (sc, plan, r) => {
      const days = new Set(plan.assignments.filter((a) => a.taskId === r.task && a.people.includes(String(r.person))).map((a) => dayOf(a.start)));
      const out: string[] = [];
      for (let d = 0; d + 1 < sc.days; d++) if (days.has(d) && days.has(d + 1)) out.push(`${r.person} does ${taskName(r.task)} on days ${d + 1} and ${d + 2}`);
      return out;
    },
  },
];

const pad = (n: unknown) => String(n).padStart(2, '0');
// Hours [from, to). If from > to the range wraps past midnight (e.g. 22 to 06).
const inHours = (h: number, r: CustomRule) => {
  const from = Number(r.from), to = Number(r.to);
  return from <= to ? h >= from && h < to : h >= from || h < to;
};
// Friendly task names for read-backs (kept here so describe() needs no scenario).
const TASK_NAMES: Record<string, string> = {
  watch: 'base watch', life: 'life support checks', maint: 'maintenance', hydro: 'hydroponics',
  med: 'medical checks', comms: 'comms windows', brief: 'briefings', eva: 'EVAs', repair: 'emergency repairs',
};
const taskName = (id: unknown) => TASK_NAMES[String(id)] ?? String(id);

export const templateFor = (kind: string) => TEMPLATES.find((t) => t.kind === kind);

// ---------------- Validation (the guardrail) ----------------
// Checks untrusted input (from a form, or from a language model) and returns
// either a clean rule or a list of plain-English problems. Nothing reaches the
// solver without passing this.
export type Validated = { ok: true; rule: CustomRule } | { ok: false, errors: string[] };

export function validateRule(raw: unknown, sc: Scenario): Validated {
  const errors: string[] = [];
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['The rule must be a JSON object.'] };
  const obj = raw as Record<string, unknown>;
  const tpl = templateFor(String(obj.kind));
  if (!tpl) return { ok: false, errors: [`Unknown rule kind "${String(obj.kind)}". Allowed: ${TEMPLATES.map((t) => t.kind).join(', ')}.`] };
  const allowed = new Set(['kind', 'id', ...tpl.fields.map((f) => f.name)]);
  for (const k of Object.keys(obj)) if (!allowed.has(k)) errors.push(`Unexpected field "${k}".`);
  const rule: CustomRule = { kind: tpl.kind };
  for (const f of tpl.fields) {
    const v = obj[f.name];
    if (v === undefined || v === null || v === '') { errors.push(`Missing "${f.name}".`); continue; }
    switch (f.type) {
      case 'person':
        if (!sc.crew.some((c) => c.name === v)) errors.push(`"${String(v)}" is not a crew member (${sc.crew.map((c) => c.name).join(', ')}).`);
        else rule[f.name] = String(v);
        break;
      case 'task':
        if (!sc.tasks.some((t) => t.id === v)) errors.push(`"${String(v)}" is not a task id (${sc.tasks.map((t) => t.id).join(', ')}).`);
        else rule[f.name] = String(v);
        break;
      default: {
        const n = typeof v === 'number' ? v : Number.NaN;
        const [lo, hi] = f.type === 'hour' ? [0, 24] : f.type === 'day' ? [1, sc.days] : [0, 168];
        if (!Number.isInteger(n) || n < lo || n > hi) errors.push(`"${f.name}" must be a whole number from ${lo} to ${hi}.`);
        else rule[f.name] = n;
      }
    }
  }
  if (tpl.kind === 'not_together' && rule.a && rule.a === rule.b) errors.push('Person A and Person B must be different people.');
  if (tpl.kind === 'no_work_between' && rule.from !== undefined && rule.from === rule.to) errors.push('"from" and "to" must differ.');
  return errors.length ? { ok: false, errors } : { ok: true, rule };
}

// Plain-English read-back of a rule (used before the user confirms it).
export const describeRule = (r: CustomRule) => templateFor(r.kind)?.describe(r) ?? `Unknown rule ${r.kind}`;
