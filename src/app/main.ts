// Page logic. The page never solves anything itself: it builds a job, sends it
// to the worker (worker.ts), and draws the answer. Everything is kept in
// memory only; closing the page forgets it all.
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-semi-condensed/500.css';
import '@fontsource/barlow-semi-condensed/600.css';
import './style.css';
import { PAGE_SCENARIOS } from './scenarios';
import type { SolveJob, SweepJob } from './worker';
import type { Plan, Assignment, SolveResult, ClashReport } from '../solver/solve';
import type { Violation, SoftScore } from '../check/check';
import { Scenario, TaskDef, qualified, LIMITS, RULE_NAMES, dailyLimit } from '../model/scenario';
import type { RuleId } from '../model/build';
import { Crisis, applyCrisis, describeCrisis } from '../model/crises';
import { TEMPLATES, CustomRule, validateRule, describeRule, templateFor } from '../model/custom';
import { DEFAULT_WEIGHTS, SOFT_NAMES, SoftWeights, SoftId } from '../model/rules';
import { MAX_INPUT_CHARS, translate } from '../translate/translate';
import { setupDocs } from './docs';
import { setupTraining } from './training-ui';
import type { Ctx, ShowArgs, SolveReply } from './training';
import { FULL_WEEK } from '../model/scenario';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
const when = (slot: number) => `day ${Math.floor(slot / 24) + 1} ${hh(slot)}`;
const TIME_LIMIT = 8; // seconds per plan; see README choice 9

// ---------------- state ----------------
let baseIdx = 0;
let crises: Crisis[] = [];
let custom: CustomRule[] = [];
let customCounter = 0;
const rulesOff = new Set<RuleId>();
let weights: SoftWeights = { ...DEFAULT_WEIGHTS };
let plan: Plan | undefined;
let planScore: SoftScore | undefined;
let frozen: { before: number; plan: Plan } | undefined;
let moved = new Set<string>(); // "person|slot" cells that changed in the last re-plan
let day = 0;
let busy = false;

// The scenario as it stands: the starting week + crises + your rules.
function scenario(): Scenario {
  let sc: Scenario = { ...PAGE_SCENARIOS[baseIdx].sc, customRules: custom };
  for (const c of crises) sc = applyCrisis(sc, c);
  return sc;
}
// Only switch off rules that still exist (a deleted custom rule may linger here).
const offList = (sc: Scenario): RuleId[] => [...rulesOff].filter((r) => r in RULE_NAMES || (sc.customRules ?? []).some((c) => c.id === r));

// ---------------- talking to the worker ----------------
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let nextId = 1;
const waiting = new Map<number, (m: any) => void>();
worker.onmessage = (e) => {
  const m = e.data;
  if (m.kind === 'progress') { setStatus(m.text); return; }
  waiting.get(m.id)?.(m);
  waiting.delete(m.id);
};
function run(job: Omit<SolveJob, 'id'> | Omit<SweepJob, 'id'>): Promise<any> {
  const id = nextId++;
  return new Promise((resolve) => { waiting.set(id, resolve); worker.postMessage({ ...job, id }); });
}
function setBusy(b: boolean) {
  busy = b;
  document.querySelectorAll<HTMLButtonElement>('button.primary, button.quiet, #clash button').forEach((x) => (x.disabled = b));
}
const setStatus = (t: string) => ($('status').textContent = t);

const STATUS_WORDS: Record<SolveResult['status'], string> = {
  optimal: 'Best possible plan (proven).',
  feasible: 'Valid plan. Time ran out before the solver could prove it is the best.',
  infeasible: 'No plan can keep every hard rule.',
  unknown: 'Time ran out before the solver found any plan.',
};

// ---------------- solving ----------------
async function plan_(mode: 'fresh' | 'replan') {
  if (busy) return;
  setBusy(true);
  setStatus(mode === 'fresh' ? 'Solving… (up to 8 seconds)' : 'Re-planning the rest of the week…');
  const sc = scenario();
  const old = plan;
  const m = await run({
    kind: 'solve', sc, rulesOff: offList(sc), weights, timeLimitSec: TIME_LIMIT,
    previous: mode === 'replan' ? old : undefined,
    frozen: mode === 'replan' ? frozen : undefined,
  });
  setBusy(false);
  const r: SolveResult = m.result;
  setStatus(`${STATUS_WORDS[r.status]} ${(r.solveMs / 1000).toFixed(1)} s, ${r.variables.toLocaleString()} yes/no choices, ${r.rows.toLocaleString()} rule rows.`);
  showClash(m.clash, sc);
  if (r.plan) {
    moved = mode === 'replan' && old ? diffCells(old, r.plan) : new Set();
    plan = r.plan;
    planScore = m.score;
    showChecks(m.violations, m.frozenIssues ?? []);
    showScore(m.score);
  } else if (mode === 'replan') {
    // Keep the old plan on screen so you can see what the crisis broke.
    moved = new Set();
  } else {
    plan = undefined;
    showChecks(undefined, []);
    showScore(undefined);
  }
  drawGrid();
}

// Which cells (person, hour) hold something different now?
function cellMap(p: Plan) {
  const m = new Map<string, string>();
  for (const a of p.assignments) for (const name of a.people)
    for (let t = a.start; t < a.start + a.duration; t++) m.set(`${name}|${t}`, a.taskId);
  return m;
}
function diffCells(a: Plan, b: Plan) {
  const x = cellMap(a), y = cellMap(b), out = new Set<string>();
  for (const k of new Set([...x.keys(), ...y.keys()])) if (x.get(k) !== y.get(k)) out.add(k);
  return out;
}

// ---------------- clash report ----------------
function showClash(c: ClashReport | undefined, sc: Scenario) {
  const box = $('clash');
  box.replaceChildren();
  box.hidden = !c;
  if (!c) return;
  if (c.demandAlone) {
    box.append(el('h2', {}, 'Clash: the work itself is impossible'),
      el('p', {}, 'Even with every rule switched off, the jobs and the week’s facts cannot fit (for example a job needing more people than are available). Change the work, not the rules.'));
    return;
  }
  box.append(el('h2', {}, 'Clash: these rules cannot all hold'),
    el('p', { className: 'note' }, `Switch off any one of them and a plan exists. Found with ${c.solves} test solves.`));
  const ul = el('ul');
  for (const r of c.rules) {
    const b = el('button', { className: 'quiet', textContent: 'Switch off' });
    b.onclick = () => { rulesOff.add(r.id); drawRules(); plan_('fresh'); };
    ul.append(el('li', {}, el('span', {}, `${r.id}: ${r.name}`), b));
  }
  box.append(ul);
  void sc;
}

// ---------------- results ----------------
function showChecks(v: Violation[] | undefined, frozenIssues: string[]) {
  const ul = $('check');
  ul.replaceChildren();
  if (!v) return;
  const off = [...rulesOff];
  if (!v.length && !frozenIssues.length)
    ul.append(el('li', { className: 'good' }, off.length ? `No problems with the rules that are on. Switched off: ${off.join(', ')}.` : 'Every hard rule checked: no problems.'));
  for (const x of v) ul.append(el('li', { className: 'bad' }, `${x.rule}: ${x.message}`));
  for (const x of frozenIssues) ul.append(el('li', { className: 'bad' }, `Past changed: ${x}`));
}
function showScore(s: SoftScore | undefined) {
  const ul = $('score');
  ul.replaceChildren();
  if (!s) return;
  for (const d of s.details) ul.append(el('li', {}, d));
  ul.append(el('li', {}, el('strong', {}, `Total ${s.total}`), ` (S1 ${s.S1}, S2 ${s.S2}, S3 ${s.S3}, S4 ${s.S4})`));
}

// ---------------- the grid ----------------
const CODES: Record<string, string> = { watch: 'W', life: 'L', maint: 'M', hydro: 'H', med: 'D', comms: 'C', brief: 'B', eva: 'E', repair: 'R' };
const codeOf = (taskId: string) => CODES[taskId] ?? CODES[taskId.replace(/\d+$/, '')] ?? '?';
const classOf = (taskId: string) => `t-${taskId.replace(/\d+$/, '')}`;

function drawLegend() {
  const names: [string, string][] = [['watch', 'Base watch'], ['life', 'Life support'], ['maint', 'Maintenance'], ['hydro', 'Hydroponics'],
    ['med', 'Medical check'], ['comms', 'Comms window'], ['brief', 'Briefing'], ['eva', 'EVA'], ['repair', 'Emergency repair']];
  $('legend').replaceChildren(...names.map(([id, n]) => el('li', {}, el('span', { className: classOf(id), textContent: CODES[id] }), n)));
}

function drawDays() {
  const sc = scenario();
  const box = $('days');
  box.replaceChildren();
  for (let d = 0; d < sc.days; d++) {
    const b = el('button', { textContent: `Day ${d + 1}`, role: 'tab' });
    b.setAttribute('aria-selected', String(d === day));
    b.onclick = () => { day = d; drawDays(); drawGrid(); };
    box.append(b);
  }
}

function drawGrid() {
  const sc = scenario();
  const grid = $('grid') as HTMLTableElement;
  grid.replaceChildren();
  if (!plan) return;
  const at = new Map<string, Assignment>();
  for (const a of plan.assignments) for (const n of a.people) for (let t = a.start; t < a.start + a.duration; t++) at.set(`${n}|${t}`, a);
  const ill = (n: string, t: number) => (sc.unavailable ?? []).some((u) => u.person === n && u.from <= t && t < u.to);
  const head = el('tr', {}, el('th', { scope: 'col' }, el('span', { className: 'sr-only' }, '')));
  for (const c of sc.crew) head.append(el('th', { scope: 'col', title: c.name }, c.name.slice(0, 4)));
  const tbody = el('tbody');
  for (let h = 0; h < 24; h++) {
    const t = day * 24 + h;
    const tr = el('tr', {}, el('th', { scope: 'row', className: h >= 6 && h < 18 ? 'day-hour' : '' }, hh(h)));
    for (const c of sc.crew) {
      const a = at.get(`${c.name}|${t}`);
      const td = el('td');
      if (a) {
        td.textContent = codeOf(a.taskId);
        td.className = `filled ${classOf(a.taskId)}`;
        td.tabIndex = 0;
        td.setAttribute('role', 'button');
        td.setAttribute('aria-label', `${c.name}, ${hh(h)}: ${a.taskName}. Ask why.`);
        const open = () => openWhy(a, c.name);
        td.onclick = open;
        td.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
      } else if (ill(c.name, t)) {
        td.className = 'ill';
        td.title = `${c.name} is ill`;
      }
      if (moved.has(`${c.name}|${t}`)) td.classList.add('moved');
      if (frozen && t < frozen.before) td.classList.add('frozen');
      tr.append(td);
    }
    tbody.append(tr);
  }
  grid.append(el('thead', {}, head), tbody);
}

// ---------------- the "why" panel ----------------
// Facts are worked out from the plan and the rules. The "what if" button asks
// the solver a counterfactual: ban this one person from this one job, solve
// again, and compare. If no plan exists without them, that is the real reason.
function openWhy(a: Assignment, person: string) {
  const sc = scenario();
  const task = sc.tasks.find((t) => t.id === a.taskId) as TaskDef;
  const d = Math.floor(a.start / 24);
  $('why-title').textContent = `${person}: ${a.taskName}, ${when(a.start)}–${hh(a.start + a.duration)}`;
  const facts: string[] = [];
  const quals = sc.crew.filter((c) => qualified(c, task)).map((c) => c.name);
  facts.push(quals.length === sc.crew.length ? 'Anyone can do this task (R1 puts no limit on it).'
    : `Qualified (R1): ${quals.join(', ')}. ${quals.length} of ${sc.crew.length} crew.`);
  if (task.isWatch) facts.push('Watch shifts are fixed at 00:00, 08:00 and 16:00 (R6).');
  else if (task.fixedStarts) facts.push(`The start time is fixed by R7 at ${task.fixedStarts.map(hh).join(' and ')}.`);
  else facts.push('The solver chose this start time; other times were allowed.');
  if (task.mustInclude?.length) facts.push(`${task.mustInclude.join(', ')} must always attend.`);
  if (task.isEva) facts.push(`EVA (R5): needs 2 EVA-certified people, one with ${task.needOneOf?.join(' or ')}. Then ${LIMITS.evaRestHours} h off.`);
  const others = a.people.filter((p) => p !== person);
  if (others.length) facts.push(`With: ${others.join(', ')}.`);
  let worked = 0;
  for (const x of plan!.assignments) if (x.people.includes(person))
    for (let t = x.start; t < x.start + x.duration; t++) if (Math.floor(t / 24) === d) worked++;
  facts.push(`${person} works ${worked} of ${dailyLimit(sc)} allowed hours on day ${d + 1} (R4).`);
  $('why-facts').replaceChildren(...facts.map((f) => el('li', {}, f)));
  const box = $('why-whatif');
  box.replaceChildren();
  $('why-out').textContent = '';
  const inPast = frozen && a.start < frozen.before;
  if (inPast) {
    box.append(el('p', { className: 'note' }, 'This job is in the past (before the crisis), so it cannot change.'));
  } else {
    const b = el('button', { className: 'quiet', textContent: `What if ${person} couldn’t do this?` });
    b.onclick = () => whatIf(a, person);
    box.append(b);
  }
  ($('why') as HTMLDialogElement).showModal();
}

async function whatIf(a: Assignment, person: string) {
  if (busy) return;
  const sc = scenario();
  setBusy(true);
  $('why-out').textContent = 'Asking the solver… (up to 8 seconds)';
  const m = await run({
    kind: 'solve', sc, rulesOff: offList(sc), weights, timeLimitSec: TIME_LIMIT,
    previous: plan, frozen, bans: [{ jobId: a.jobId, person }],
  });
  setBusy(false);
  const r: SolveResult = m.result;
  const box = $('why-whatif');
  if (r.status === 'infeasible') {
    const rules = m.clash?.demandAlone ? 'the work itself' : (m.clash?.rules ?? []).map((x: any) => x.id).join(' + ');
    $('why-out').textContent = `Without ${person} on this job there is no valid plan at all. The rules that force it: ${rules}. That is the real reason ${person} is here.`;
    return;
  }
  if (!r.plan) {
    $('why-out').textContent = 'The solver could not decide in 8 seconds. This happens most with EVAs, where only a few pairs are allowed: it is a hard question, not a broken one.';
    return;
  }
  const s: SoftScore = m.score;
  const before = planScore ? planScore.total - planScore.S4 : 0;
  const after = s.total - s.S4;
  const changes = diffCells(plan!, r.plan).size;
  const diff = after - before;
  $('why-out').textContent = `A plan exists without ${person} here. Penalty without the stability part: ${before} → ${after} (${diff > 0 ? `${diff} worse` : diff < 0 ? `${-diff} better: the first plan was not proven best` : 'no change'}), and ${changes} cells change. ${diff > 0 ? `So ${person} is here because it is the cheaper choice, not the only one.` : `So ${person} being here is one of several equally good choices.`}`;
  const use = el('button', { className: 'quiet', textContent: 'Use this plan instead' });
  use.onclick = () => {
    moved = diffCells(plan!, r.plan!);
    plan = r.plan; planScore = s;
    showChecks(m.violations, m.frozenIssues ?? []); showScore(s); drawGrid();
    ($('why') as HTMLDialogElement).close();
  };
  box.append(use);
}

// ---------------- crises ----------------
function drawCrisisForm() {
  const sc = PAGE_SCENARIOS[baseIdx].sc;
  const person = $('crisis-person') as HTMLSelectElement;
  person.replaceChildren(...sc.crew.map((c) => new Option(c.name)));
  const daySel = $('crisis-day') as HTMLSelectElement;
  daySel.replaceChildren(...Array.from({ length: sc.days }, (_, d) => new Option(`Day ${d + 1}`, String(d))));
  daySel.value = String(Math.min(2, sc.days - 1));
  const hour = $('crisis-hour') as HTMLSelectElement;
  hour.replaceChildren(...Array.from({ length: 24 }, (_, h) => new Option(hh(h), String(h))));
  hour.value = '6';
  syncCrisisFields();
}
function syncCrisisFields() {
  const k = ($('crisis-kind') as HTMLSelectElement).value;
  const needsPerson = k === 'illness' || k === 'double';
  $('crisis-person-f').hidden = !needsPerson;
  $('crisis-hours-f').hidden = !needsPerson;
}
function crisisLog() {
  $('crisis-log').textContent = crises.map(describeCrisis).join('\n');
}
$('crisis-kind').onchange = syncCrisisFields;
$('crisis-go').onclick = () => {
  if (!plan) { setStatus('Plan the week first, then trigger a crisis.'); return; }
  const kind = ($('crisis-kind') as HTMLSelectElement).value as Crisis['kind'];
  const at = Number(($('crisis-day') as HTMLSelectElement).value) * 24 + Number(($('crisis-hour') as HTMLSelectElement).value);
  const person = ($('crisis-person') as HTMLSelectElement).value;
  const hours = Math.max(1, Number(($('crisis-hours') as HTMLInputElement).value) || 24);
  const c: Crisis = kind === 'illness' || kind === 'double' ? { kind, at, person, hours } : { kind, at };
  crises.push(c);
  // Freeze everything that started before the crisis. A later crisis can't rewrite an earlier one's past.
  frozen = { before: Math.max(at, frozen?.before ?? 0), plan };
  day = Math.floor(at / 24);
  crisisLog(); drawDays();
  plan_('replan');
};
$('crisis-reset').onclick = () => {
  crises = []; frozen = undefined; moved = new Set();
  crisisLog(); drawDays(); drawGrid();
  setStatus('Crises cleared. Plan the week again to start fresh.');
};

// ---------------- rule switches ----------------
function drawRules() {
  const sc = scenario();
  const ul = $('rules');
  ul.replaceChildren();
  const items: [RuleId, string][] = [
    ...(Object.entries(RULE_NAMES) as [RuleId, string][]),
    ...(sc.customRules ?? []).map((r) => [r.id as RuleId, `Custom: ${describeRule(r)}`] as [RuleId, string]),
  ];
  for (const [id, name] of items) {
    const box = el('input', { type: 'checkbox', checked: !rulesOff.has(id) });
    box.onchange = () => { if (box.checked) rulesOff.delete(id); else rulesOff.add(id); };
    ul.append(el('li', {}, el('label', {}, box, el('span', {}, `${id}: ${name}`))));
  }
}

// ---------------- weights and trade-off sweep ----------------
function drawWeights() {
  const box = $('weights');
  box.replaceChildren();
  for (const id of ['S1', 'S2', 'S3', 'S4'] as SoftId[]) {
    const out = el('output', { textContent: String(weights[id]) });
    const input = el('input', { type: 'range', min: '0', max: '20', step: '1', value: String(weights[id]) });
    input.setAttribute('aria-label', `${id} weight`);
    input.oninput = () => { weights = { ...weights, [id]: Number(input.value) }; out.textContent = input.value; };
    box.append(el('label', { className: 'slider' }, el('span', {}, `${id}: ${SOFT_NAMES[id]}`), input, out));
  }
}
$('sweep').onclick = async () => {
  if (busy) return;
  setBusy(true);
  const sc = scenario();
  const values = [0, 5, 10, 20, 40];
  const table = $('sweep-out') as HTMLTableElement;
  table.replaceChildren();
  const m = await run({ kind: 'sweep', sc, rulesOff: offList(sc), values, timeLimitSec: 5 });
  setBusy(false);
  setStatus('Trade-off comparison done.');
  table.append(el('thead', {}, el('tr', {}, el('th', {}, 'S1 weight'), el('th', {}, 'Most night watches'), el('th', {}, 'Weekly hours range'))));
  const tb = el('tbody');
  for (const r of m.rows) {
    const [nights, hours] = r.details.map((d: string) => d.split(': ')[1] ?? '–');
    tb.append(el('tr', {}, el('td', {}, String(r.weight)), el('td', {}, r.status === 'infeasible' ? 'no plan' : nights ?? '–'), el('td', {}, hours ?? '–')));
  }
  table.append(tb);
};

// ---------------- custom rules (form) ----------------
const tplSel = $('tpl') as HTMLSelectElement;
TEMPLATES.forEach((t) => tplSel.add(new Option(t.title, t.kind)));
function formRule(): Record<string, unknown> {
  const t = templateFor(tplSel.value)!;
  const r: Record<string, unknown> = { kind: t.kind };
  for (const f of t.fields) {
    const v = ($(`f-${f.name}`) as HTMLInputElement).value;
    r[f.name] = f.type === 'person' || f.type === 'task' ? v : Number(v);
  }
  return r;
}
function drawTplFields() {
  const sc = scenario();
  const t = templateFor(tplSel.value)!;
  const box = $('tpl-fields');
  box.replaceChildren();
  for (const f of t.fields) {
    let input: HTMLElement;
    if (f.type === 'person') input = el('select', {}, ...sc.crew.map((c) => new Option(c.name)));
    else if (f.type === 'task') input = el('select', {}, ...sc.tasks.map((x) => new Option(x.name, x.id)));
    else {
      const [min, max, val] = f.type === 'hour' ? [0, 24, f.name === 'to' ? 6 : 22] : f.type === 'day' ? [1, sc.days, 1] : [0, 168, 8];
      input = el('input', { type: 'number', min: String(min), max: String(max), value: String(val), inputMode: 'numeric' });
    }
    input.id = `f-${f.name}`;
    input.oninput = previewTpl;
    box.append(el('label', { className: 'field' }, f.label, input));
  }
  previewTpl();
}
function previewTpl() {
  const v = validateRule(formRule(), scenario());
  $('tpl-readback').textContent = v.ok ? describeRule(v.rule) : '';
  $('tpl-errors').replaceChildren(...(v.ok ? [] : v.errors.map((e) => el('li', {}, e))));
}
function addRule(r: CustomRule) {
  custom = [...custom, { ...r, id: `C${++customCounter}` }];
  drawCustom(); drawRules();
  setStatus(`Rule added: ${describeRule(r)} Plan the week again to apply it.`);
}
function drawCustom() {
  const ul = $('custom-list');
  ul.replaceChildren();
  if (!custom.length) ul.append(el('li', { className: 'note' }, 'None yet.'));
  for (const r of custom) {
    const b = el('button', { className: 'quiet', textContent: 'Remove' });
    b.onclick = () => { custom = custom.filter((x) => x !== r); rulesOff.delete(r.id as RuleId); drawCustom(); drawRules(); };
    ul.append(el('li', {}, el('span', {}, `${r.id}: ${describeRule(r)}`), b));
  }
}
tplSel.onchange = drawTplFields;
$('tpl-add').onclick = () => {
  const v = validateRule(formRule(), scenario());
  if (v.ok) addRule(v.rule);
  else previewTpl();
};

// ---------------- plain English (Stage 3) ----------------
// The Claude code is loaded only when you first use it, so the solver page
// stays small and works offline without it.
const keyInput = $('api-key') as HTMLInputElement;
const caller = async () => {
  const key = keyInput.value.trim();
  if (!key) throw new Error('Paste your Anthropic API key first.');
  const { claudeCaller } = await import('../translate/claude');
  return claudeCaller(key, scenario());
};
$('nl-go').onclick = async () => {
  const out = $('nl-out');
  out.replaceChildren(el('p', { className: 'status' }, 'Translating…'));
  try {
    const text = ($('nl-text') as HTMLTextAreaElement).value;
    const r = await translate(text, scenario(), await caller());
    out.replaceChildren();
    const raw = 'raw' in r ? el('details', {}, el('summary', {}, 'What the model returned'), el('pre', {}, JSON.stringify(r.raw, null, 2))) : '';
    if (r.status === 'ok') {
      const yes = el('button', { className: 'primary', textContent: 'Yes, add this rule' });
      yes.onclick = () => { addRule(r.rule); out.replaceChildren(el('p', { className: 'status' }, 'Added. Plan the week again to apply it.')); };
      out.append(el('p', {}, 'The model read it as:'), el('p', { className: 'readback' }, r.readBack), el('p', { className: 'note' }, 'Is that what you meant? Nothing changes until you confirm.'), yes, raw);
    } else if (r.status === 'cannot') {
      out.append(el('p', {}, `No template fits: ${r.note}`), raw);
    } else if (r.status === 'rejected') {
      out.append(el('p', {}, 'The checks rejected the model’s answer (the guardrail working):'), el('ul', { className: 'errors' }, ...r.errors.map((e) => el('li', {}, e))), raw);
    } else {
      out.append(el('p', {}, r.note));
    }
  } catch (e) {
    out.replaceChildren(el('p', {}, (e as Error).message));
  }
};
($('nl-text') as HTMLTextAreaElement).maxLength = MAX_INPUT_CHARS;
$('eval-go').onclick = async () => {
  const table = $('eval-out') as HTMLTableElement;
  const sum = $('eval-sum');
  table.replaceChildren();
  try {
    const call = await caller();
    const { runEval, summarise } = await import('../translate/eval');
    sum.textContent = 'Running 0 of 30…';
    const tb = el('tbody');
    table.append(el('thead', {}, el('tr', {}, el('th', {}, 'Sentence'), el('th', {}, 'Kind'), el('th', {}, 'Result'))), tb);
    const rows = await runEval(scenario(), call, (row, i) => {
      sum.textContent = `Running ${i + 1} of 30…`;
      tb.append(el('tr', {}, el('td', {}, row.case.text), el('td', {}, row.case.category),
        el('td', { className: row.pass ? 'pass' : 'fail' }, `${row.pass ? 'Pass' : 'Fail'}${row.stoppedBy ? ` (stopped by ${row.stoppedBy})` : ''}: ${row.got}`)));
    });
    const s = summarise(rows);
    sum.textContent = `${s.pass} of ${s.total} passed. ` + Object.entries(s.byCategory).map(([k, v]) => `${k} ${v.pass}/${v.total}`).join(', ') + `. The guardrail caught ${s.guardrailSaves}.`;
  } catch (e) {
    sum.textContent = (e as Error).message;
  }
};

// ---------------- Training mode ----------------
// Missions use the normal full week and the same worker as the rest of the page.
let baselineP: Promise<SolveReply> | undefined;
const trainingCtx: Ctx = {
  solve: (sc, o = {}) => run({ kind: 'solve', sc, rulesOff: o.rulesOff ?? [], weights: o.weights ?? DEFAULT_WEIGHTS, previous: o.previous, frozen: o.frozen, timeLimitSec: o.timeLimitSec ?? TIME_LIMIT }),
  sweep: async (sc, values) => (await run({ kind: 'sweep', sc, rulesOff: [], values, timeLimitSec: 5 })).rows,
  baseline: () => {
    baselineP ??= trainingCtx.solve(FULL_WEEK).then((m) => { if (!m.result.plan) baselineP = undefined; return m; });
    return baselineP;
  },
};
// Put a mission's plan on the timetable, with the same settings it was solved with.
function showMission(s: ShowArgs) {
  baseIdx = 0; scenarioSel.value = '0';
  custom = []; drawCustom();
  crises = s.crises ?? []; frozen = s.frozen;
  rulesOff.clear(); (s.rulesOff ?? []).forEach((r) => rulesOff.add(r));
  weights = { ...DEFAULT_WEIGHTS }; drawWeights(); drawRules();
  moved = s.previous ? diffCells(s.previous, s.plan) : new Set();
  plan = s.plan; planScore = s.score;
  day = s.day ?? 0;
  showClash(undefined, scenario()); showChecks(s.violations ?? [], []); showScore(s.score);
  crisisLog(); drawDays(); drawGrid(); drawCrisisForm();
  setStatus('Showing the plan from the training mission.');
}

// ---------------- start ----------------
const scenarioSel = $('scenario') as HTMLSelectElement;
PAGE_SCENARIOS.forEach((s, i) => scenarioSel.add(new Option(s.name, String(i))));
scenarioSel.onchange = () => {
  baseIdx = Number(scenarioSel.value);
  crises = []; frozen = undefined; plan = undefined; moved = new Set(); day = 0;
  crisisLog(); drawDays(); drawGrid(); drawCrisisForm(); drawTplFields(); showClash(undefined, scenario());
  showChecks(undefined, []); showScore(undefined);
};
$('solve').onclick = () => { crises = []; frozen = undefined; crisisLog(); plan_('fresh'); };
setupDocs($('doc-tabs'), $('doc-body'));
setupTraining($('tr-list'), $('tr-card'), { el, ctx: trainingCtx, show: showMission, busy: () => busy, setBusy, keyInput });
drawLegend(); drawDays(); drawRules(); drawWeights(); drawCrisisForm(); drawTplFields(); drawCustom();
