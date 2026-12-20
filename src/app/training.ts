// Training mode: short missions that teach one idea each, using the REAL
// solver, checker and guardrail. Each mission goes:
//   briefing -> you predict -> the real run -> what happened and why
//   -> you explain it back in your own words -> key points and a model answer
//   -> (optional) feedback from Claude with your own key.
// Your answers live only in this page's memory: nothing is saved or sent
// anywhere unless you press "Ask Claude" (see choice 34 in DECISIONS.md).
//
// To add a mission: copy one entry in MISSIONS and change its text and run().
import { FULL_WEEK, Scenario } from '../model/scenario';
import { applyCrisis, Crisis } from '../model/crises';
import { validateRule } from '../model/custom';
import { outputSchema } from '../translate/translate';
import { EVAL_CASES } from '../translate/eval-cases';
import type { ModelCall } from '../translate/translate';
import type { Plan, SolveResult, ClashReport } from '../solver/solve';
import type { Violation, SoftScore } from '../check/check';
import type { RuleId } from '../model/build';
import { DEFAULT_WEIGHTS } from '../model/rules';

// What a mission can ask the page to do.
export interface SolveReply { result: SolveResult; clash?: ClashReport; violations?: Violation[]; frozenIssues?: string[]; score?: SoftScore }
export interface ShowArgs { plan: Plan; crises?: Crisis[]; rulesOff?: RuleId[]; frozen?: { before: number; plan: Plan }; previous?: Plan; violations?: Violation[]; score?: SoftScore; day?: number }
export interface Ctx {
  solve(sc: Scenario, opts?: { rulesOff?: RuleId[]; previous?: Plan; frozen?: { before: number; plan: Plan }; weights?: typeof DEFAULT_WEIGHTS; timeLimitSec?: number }): Promise<SolveReply>;
  sweep(sc: Scenario, values: number[]): Promise<{ weight: number; status: string; details: string[] }[]>;
  baseline(): Promise<SolveReply>; // the normal full week, solved once per visit
}
export interface Outcome { answer: number; facts: string[]; show?: ShowArgs }
export interface Mission {
  title: string;
  idea: string;          // the AI-engineering idea it teaches, in a few words
  briefing: string[];
  question: string;
  choices: string[];
  run(ctx: Ctx): Promise<Outcome>;
  why: string[];         // the explanation, shown after the run
  explainBack: string;   // the question you answer in your own words
  keyPoints: string[];   // what a good answer covers
  modelAnswer: string;
}

const AT = 2 * 24 + 6; // day 3, 06:00: the same crisis time the tests use

// Hours a person works on each day of a plan.
function dayHours(plan: Plan, person: string, days: number) {
  const h = Array(days).fill(0);
  for (const a of plan.assignments) if (a.people.includes(person))
    for (let t = a.start; t < a.start + a.duration; t++) h[Math.floor(t / 24)]++;
  return h as number[];
}
const clashText = (c?: ClashReport) => !c ? 'no clash report' : c.demandAlone ? 'the work itself' : c.rules.map((r) => r.id).join(' + ');

// A practice "model" for the eval mission. It knows the right answers but
// makes six planted mistakes, so you can see what an eval catches. It runs
// offline and costs nothing. (A real model is tested the same way in Stage 3.)
const PLANTED: Record<string, Record<string, unknown>> = {
  'Singh should not work after 8pm.': { kind: 'no_work_between', person: 'Singh', from: 8, to: 24 },         // read 8pm as 8
  'Duarte works no more than half a ten-hour day.': { kind: 'max_daily_hours', person: 'Duarte', hours: 10 }, // missed "half"
  'Lindqvist must never do maintenance.': { kind: 'none', note: 'No template for "never".' },               // gave up too soon
  'Give Ripley day 2 off.': { kind: 'day_off', person: 'Ripley', day: 2 },                                   // invented a person
  'Okoro works at most 30 hours a day.': { kind: 'max_daily_hours', person: 'Okoro', hours: 30 },            // impossible number (see exercise 7)
  'Everyone should be happier.': { kind: 'day_off', person: 'Vale', day: 1 },                                // made up a rule
};
export const practiceModel: ModelCall = async (_system, text) => {
  if (PLANTED[text]) return { json: PLANTED[text] };
  const c = EVAL_CASES.find((x) => x.text === text);
  if (!c || c.expect === 'none') return { json: { kind: 'none', note: 'Not a rule I can express.' } };
  return { json: { ...c.expect } };
};

export const MISSIONS: Mission[] = [
  {
    title: 'How big is a week?',
    idea: 'Models as yes/no switches',
    briefing: [
      'The solver does not "think" about the week. It gets a long list of yes/no switches, such as "Okoro does the watch at 08:00 on day 2", and rules written as sums of those switches.',
      'Every job, every possible start time and every person who could do it gets a switch.',
    ],
    question: 'Roughly how many yes/no choices does the full week have?',
    choices: ['About 100', 'About 1,000', 'About 10,000', 'About 100,000'],
    async run(ctx) {
      const m = await ctx.baseline();
      const n = m.result.variables;
      const answer = n < 500 ? 0 : n < 5000 ? 1 : n < 50000 ? 2 : 3;
      return {
        answer,
        facts: [`The full week has ${n.toLocaleString()} choices and ${m.result.rows.toLocaleString()} rule rows.`, `The solver settled it in ${(m.result.solveMs / 1000).toFixed(1)} s.`],
        show: m.result.plan && { plan: m.result.plan, violations: m.violations, score: m.score },
      };
    },
    why: [
      'Trying every combination is hopeless: even 100 switches give more combinations than there are atoms on Earth.',
      'The solver wins by reasoning about the sums: one rule row can rule out millions of combinations at once. That is why the rules are written as rows of numbers.',
    ],
    explainBack: 'Why does the solver need a switch for every start time, and not just one switch per job?',
    keyPoints: [
      'The solver can only choose between switches that exist.',
      'A job with several allowed start times needs one switch per time, so the solver can pick the time.',
      'Rules like "nobody in two places" are sums over the switches that cover the same hour.',
    ],
    modelAnswer: 'The solver can only flip switches that exist. If a job had one switch, the solver could say whether it happens but not when. One switch per start time lets it pick the time, and rules like R2 can then add up every switch that covers a given hour for a person.',
  },
  {
    title: 'Tanaka ill all week',
    idea: 'Clash reports explain "impossible"',
    briefing: [
      'Tanaka is the only crew member with the Comms skill. Comms windows happen twice a day, at 09:00 and 21:00.',
      'The two rules that matter here: R1 (skills) says a job can only be done by someone with the right skill. R7 (fixed times) says comms windows must start at exactly 09:00 and 21:00.',
      'If no plan exists, the page runs a clash report: it switches rules off one at a time to find a smallest group of rules that cannot all hold together.',
    ],
    question: 'Tanaka is ill for the whole week. Which rules will the clash report name?',
    choices: ['R1 (skills) alone', 'R1 and R7 (fixed times)', 'R4 (workload)', 'None: a plan still exists'],
    async run(ctx) {
      const sc = applyCrisis(FULL_WEEK, { kind: 'illness', at: 0, person: 'Tanaka', hours: 168 });
      const m = await ctx.solve(sc);
      const rules = m.clash?.rules.map((r) => r.id) ?? [];
      const answer = m.result.plan ? 3 : rules.join() === 'R1' ? 0 : rules.join() === 'R1,R7' ? 1 : rules.includes('R4') ? 2 : -1;
      return { answer, facts: [m.result.plan ? 'A plan was found.' : `No plan. Clash: ${clashText(m.clash)}. Found with ${m.clash?.solves ?? 0} test solves.`] };
    },
    why: [
      'With Tanaka away all week, nobody left has Comms. Moving the windows to other times does not help: there is no time when a Comms person is free.',
      'Only switching off R1 (letting someone unskilled do comms) makes a plan possible. So R1 alone is the clash.',
    ],
    explainBack: 'Why does switching off R7 not help here, when it does help when Tanaka is ill for only one day?',
    keyPoints: [
      'Nobody else has Comms, so R1 blocks every other person.',
      'R7 only fixes the TIME of comms windows.',
      'All week ill means there is no free time to move the windows to.',
    ],
    modelAnswer: 'R1 says only Comms people do comms, and Tanaka is the only one. R7 only pins the windows to 09:00 and 21:00. If Tanaka is away all week, there is no time at all to move the windows to, so freeing the time (R7 off) changes nothing. Only R1 matters.',
  },
  {
    title: 'Tanaka ill for one day',
    idea: 'Clashes can need two rules',
    briefing: [
      'Same crew, but now Tanaka is ill for 24 hours: from day 3 at 06:00 until day 4 at 06:00. The day 3 09:00 and day 3 21:00 comms windows fall inside that time.',
      'Remember: R1 says only someone with Comms (only Tanaka) can do a comms window. R7 says the windows must start at exactly 09:00 and 21:00.',
      'How to work it out: a rule belongs in the clash if switching it off ALONE would let a plan exist. Try each one in your head. If R1 were off, could someone else cover the missed windows? If R7 were off, could the windows move to hours when Tanaka is well?',
    ],
    question: 'Which rules will the clash report name this time?',
    choices: ['R1 alone', 'R1 and R7', 'R7 alone', 'None: a plan still exists'],
    async run(ctx) {
      const sc = applyCrisis(FULL_WEEK, { kind: 'illness', at: AT, person: 'Tanaka', hours: 24 });
      const m = await ctx.solve(sc);
      const rules = m.clash?.rules.map((r) => r.id).join() ?? '';
      const answer = m.result.plan ? 3 : rules === 'R1' ? 0 : rules === 'R1,R7' ? 1 : rules === 'R7' ? 2 : -1;
      return { answer, facts: [m.result.plan ? 'A plan was found.' : `No plan. Clash: ${clashText(m.clash)}. Found with ${m.clash?.solves ?? 0} test solves.`] };
    },
    why: [
      'Two ways out exist: let someone else do comms (R1 off), or move the windows to hours when Tanaka is well (R7 off).',
      'Because switching off EITHER one fixes it, both are in the smallest clashing group. The report means "these cannot all hold at once", not "this one is to blame".',
    ],
    explainBack: 'In your own words: what does it mean when a clash report names two rules?',
    keyPoints: [
      'The rules cannot all hold together.',
      'Switching off any ONE of them makes a plan possible.',
      'No single rule is "the" culprit: the clash is the combination.',
    ],
    modelAnswer: 'It means those rules together make the week impossible, and dropping any one of them is enough to get a plan. Here, dropping R1 lets someone else do comms, and dropping R7 lets the windows move to hours when Tanaka is well. The problem is the pair, not one rule.',
  },
  {
    title: 'Trust, but check',
    idea: 'Independent checking of outputs',
    briefing: [
      'Every plan is checked by a separate checker that never looks inside the solver. It reads the finished timetable and tests each rule that is switched on.',
      'Here R4 (at most 10 working hours a day) is switched off. R3 (8 hours of sleep) is still on.',
    ],
    question: 'With R4 off, what is the most hours anyone works in a single day?',
    choices: ['10 or fewer', '11 to 13', '14 to 16', 'More than 16'],
    async run(ctx) {
      const m = await ctx.solve(FULL_WEEK, { rulesOff: ['R4'] });
      if (!m.result.plan) return { answer: -1, facts: ['The solver ran out of time. Try again.'] };
      let best = { h: 0, who: '', day: 0 };
      for (const c of FULL_WEEK.crew) dayHours(m.result.plan, c.name, FULL_WEEK.days).forEach((h, d) => { if (h > best.h) best = { h, who: c.name, day: d + 1 }; });
      const answer = best.h <= 10 ? 0 : best.h <= 13 ? 1 : best.h <= 16 ? 2 : 3;
      return {
        answer,
        facts: [`Most hours in one day: ${best.who}, ${best.h} hours on day ${best.day}.`, `The checker reports ${m.violations?.length ? m.violations.length + ' problems' : 'no problems'}, because it only tests rules that are on.`],
        show: { plan: m.result.plan, rulesOff: ['R4'], violations: m.violations, score: m.score, day: best.day - 1 },
      };
    },
    why: [
      'With R4 off, nothing stops long days except sleep (R3 leaves at most 16 hours) and the soft wish for even hours (S2), which pulls the other way.',
      'The checker says "no problems" because it was told R4 is off. A checker is only as good as the rules you give it: it confirms the plan keeps the rules that are on, nothing more.',
    ],
    explainBack: 'Why do we check the solver’s plan with separate code, if the solver already obeys the rules?',
    keyPoints: [
      'The model (rule rows) could have a bug, so the solver would faithfully obey the wrong rule.',
      'The checker is written differently, from the plain meaning of each rule, so the two are unlikely to share a mistake.',
      'It only checks the rules that are switched on.',
    ],
    modelAnswer: 'The solver obeys the rule rows, but those rows are code I wrote and could be wrong. The checker tests the finished plan from the plain meaning of each rule, written a different way. If both agree, a bug would have to be in both places at once. It only tests rules that are on, so turning R4 off means it will not complain about long days.',
  },
  {
    title: 'Vale and the 08:00 watch',
    idea: 'Rules combine into hidden rules',
    briefing: [
      'Vale is the commander and must attend the 08:00 morning briefing every day (R7). Base watch shifts start at 00:00, 08:00 and 16:00 and last 8 hours (R6).',
    ],
    question: 'How many 08:00 watches does Vale get in the week?',
    choices: ['None', 'One or two', 'Three or more', 'It depends on the run'],
    async run(ctx) {
      const m = await ctx.baseline();
      if (!m.result.plan) return { answer: -1, facts: ['The solver ran out of time. Try again.'] };
      const vale = m.result.plan.assignments.filter((a) => a.taskId === 'watch' && a.people.includes('Vale'));
      const at8 = vale.filter((a) => a.start % 24 === 8).length;
      const answer = at8 === 0 ? 0 : at8 <= 2 ? 1 : 2;
      return {
        answer,
        facts: [`Vale has ${vale.length} watches: ${vale.map((a) => `day ${Math.floor(a.start / 24) + 1} ${String(a.start % 24).padStart(2, '0')}:00`).join(', ') || 'none'}.`, `08:00 watches: ${at8}.`],
        show: { plan: m.result.plan, violations: m.violations, score: m.score },
      };
    },
    why: [
      'The 08:00 watch runs 08:00–16:00, and the briefing is at 08:00. R2 says nobody is in two places in the same hour. So Vale can never take the 08:00 watch.',
      'Nobody wrote "Vale never takes the 08:00 watch", yet it is always true. Rules combine into new rules nobody typed. This is why the clash report and the "why" panel matter: the reasons are often a mix.',
    ],
    explainBack: 'Which rules together stop Vale ever taking the 08:00 watch, and why would that be "always", not just "this run"?',
    keyPoints: [
      'R7 puts the briefing at 08:00 and Vale must attend.',
      'The 08:00 watch covers 08:00–16:00.',
      'R2 forbids two jobs in the same hour.',
      'It follows from hard rules, so every valid plan has it.',
    ],
    modelAnswer: 'R7 fixes the briefing at 08:00 and Vale must be there. The 08:00 watch covers 08:00 to 16:00. R2 says nobody does two things in one hour. Together they forbid it, and because these are hard rules, every valid plan must follow them, not just this one.',
  },
  {
    title: 'Fairness has a price',
    idea: 'Trade-offs with weighted goals',
    briefing: [
      'Soft rules are wishes with a penalty. S1 (weight 10 normally) keeps down the most night watches anyone has. S2 keeps weekly hours even.',
      'The page will solve twice: once with S1’s weight at 0 (no one cares about nights) and once at 10.',
    ],
    question: 'At weight 0, what happens to the most night watches one person gets?',
    choices: ['Same as at weight 10', 'A bit higher (one more)', 'Much higher (two or more extra)', 'No plan can be found'],
    async run(ctx) {
      const rows = await ctx.sweep(FULL_WEEK, [0, 10]);
      const n = (r: { details: string[] }) => Number((r.details[0] ?? '').match(/(\d+)/)?.[1] ?? NaN);
      const [a, b] = [n(rows[0]), n(rows[1])];
      if (rows.some((r) => r.status === 'infeasible')) return { answer: 3, facts: ['No plan at one of the weights.'] };
      const d = a - b;
      const answer = d <= 0 ? 0 : d === 1 ? 1 : 2;
      return { answer, facts: [`Weight 0: ${rows[0].details.join('; ')}.`, `Weight 10: ${rows[1].details.join('; ')}.`] };
    },
    why: [
      'At weight 0 the solver has no reason to spread nights, so they pile up on whoever is convenient.',
      'A weight is a price: "one extra night watch on one person costs 10 points". The solver trades it against other wishes. Choosing weights is a human decision about what matters, not a fact the solver can work out.',
    ],
    explainBack: 'Why does a soft rule need a weight, and who should choose it?',
    keyPoints: [
      'Soft rules can conflict, so the solver needs to know which matters more.',
      'The weight is the cost of breaking the wish by one unit.',
      'It is a value judgement, so people choose it, not the solver.',
    ],
    modelAnswer: 'Wishes can pull against each other, like fair nights against even hours. The weight says how much one unit of each wish is worth, so the solver can trade them. That is a judgement about what the crew values, so a person should choose it and check the result.',
  },
  {
    title: 'Double crisis',
    idea: 'Re-planning with stability',
    briefing: [
      'A plan is running. On day 3 at 06:00, Brandt falls ill for 24 hours AND a machine breaks, needing a 6-hour repair by two engineers within 24 hours.',
      'Re-planning freezes everything that started before the crisis, and adds S4: a small penalty for every change to the old plan.',
    ],
    question: 'Across the whole week, how many person-hour cells of the timetable change?',
    choices: ['Fewer than 20', '20 to 60', 'More than 60', 'No plan can be found'],
    async run(ctx) {
      const base = await ctx.baseline();
      if (!base.result.plan) return { answer: -1, facts: ['The solver ran out of time. Try again.'] };
      const crisis: Crisis = { kind: 'double', at: AT, person: 'Brandt', hours: 24 };
      const sc = applyCrisis(FULL_WEEK, crisis);
      const frozen = { before: AT, plan: base.result.plan };
      const m = await ctx.solve(sc, { previous: base.result.plan, frozen });
      if (!m.result.plan) return { answer: 3, facts: [`No plan. Clash: ${clashText(m.clash)}.`] };
      const cells = (p: Plan) => { const s = new Map<string, string>(); for (const a of p.assignments) for (const n of a.people) for (let t = a.start; t < a.start + a.duration; t++) s.set(`${n}|${t}`, a.taskId); return s; };
      const x = cells(base.result.plan), y = cells(m.result.plan);
      let changed = 0;
      for (const k of new Set([...x.keys(), ...y.keys()])) if (x.get(k) !== y.get(k)) changed++;
      const answer = changed < 20 ? 0 : changed <= 60 ? 1 : 2;
      return {
        answer,
        facts: [`${changed} cells changed. The past stayed put: ${m.frozenIssues?.length ? m.frozenIssues.length + ' problems' : 'no problems'}.`, `Hard rules: ${m.violations?.length ? m.violations.length + ' problems' : 'no problems'}.`],
        show: { plan: m.result.plan, crises: [crisis], frozen, previous: base.result.plan, violations: m.violations, score: m.score, day: 2 },
      };
    },
    why: [
      'Without S4 the solver might reshuffle the whole week for a tiny gain, and the crew would get a brand-new timetable. S4 makes every change cost a little, so it only moves what it must.',
      'This is a general habit in AI engineering: when an automated system updates a decision, prefer small changes people can follow.',
    ],
    explainBack: 'What would go wrong if we re-planned with no frozen past and no S4?',
    keyPoints: [
      'Without freezing, the plan could change jobs that already happened.',
      'Without S4, the new plan could be very different even where nothing went wrong.',
      'People need a stable plan they can trust and follow.',
    ],
    modelAnswer: 'Without the frozen past, the solver could rewrite jobs that already happened, which is nonsense. Without S4 it could pick a completely different week that scores a little better, so everyone’s schedule would change for no good reason. Freezing and S4 keep the new plan close to the old one.',
  },
  {
    title: 'The guardrail',
    idea: 'Schemas check shape, code checks meaning',
    briefing: [
      'In Stage 3 a language model turns your sentence into a rule. Its reply must match a JSON schema: the right fields, crew names from a fixed list, and whole numbers.',
      'Then our own check, validateRule, tests the meaning before anything reaches the solver.',
    ],
    question: 'The model replies {"kind":"day_off","person":"Okoro","day":9}. What happens?',
    choices: ['The rule is added', 'The schema rejects it', 'Our check rejects it', 'The solver crashes'],
    async run() {
      const reply = { kind: 'day_off', person: 'Okoro', day: 9 };
      const schema = outputSchema(FULL_WEEK) as { properties: Record<string, unknown> };
      const dayField = JSON.stringify(schema.properties.day);
      const v = validateRule(reply, FULL_WEEK);
      const same = validateRule({ kind: 'not_together', a: 'Vale', b: 'Vale' }, FULL_WEEK);
      return {
        answer: v.ok ? 0 : 2,
        facts: [
          `The schema only says day is ${dayField}. 9 is a whole number, so the schema is happy.`,
          `Our check: ${v.ok ? 'accepted' : v.errors.join(' ')}`,
          `Another example, "Vale not together with Vale": ${same.ok ? 'accepted' : same.errors.join(' ')}`,
        ],
      };
    },
    why: [
      'A schema guarantees SHAPE: the right fields and types. It cannot know that the week has 7 days, or that "not together with yourself" is nonsense.',
      'So model output is treated as untrusted input, exactly like a form typed by a stranger, and checked by our own code. The model never touches the solver directly.',
    ],
    explainBack: 'If the schema already forces a valid crew name, why do we still run our own check on the model’s answer?',
    keyPoints: [
      'A schema guarantees shape, not meaning.',
      'Values can be the right type but impossible (day 9, 30 hours, A equals B).',
      'Model output is untrusted input and must be validated by our code.',
      'Only checked rules reach the solver, after you confirm the read-back.',
    ],
    modelAnswer: 'The schema guarantees the answer has the right shape, such as a real crew name and a whole number. It cannot judge meaning: day 9 in a 7-day week, 30 hours in a day, or a person paired with themselves all fit the schema. Model output is untrusted, so our own check decides before anything reaches the solver.',
  },
  {
    title: 'Grading a model',
    idea: 'Evals measure, they do not train',
    briefing: [
      'An eval is a fixed list of test sentences, each with the right answer written by hand. We run a model on all of them and count passes. Nothing is learned or stored: it is a measurement.',
      'Here a built-in practice model (offline, free) answers the 30 test sentences. It makes 6 mistakes on purpose. A "refuse" case passes if either the model or our guardrail turns it away.',
    ],
    question: 'How many of the 30 cases will pass?',
    choices: ['All 30', '25 to 29', '20 to 24', 'Under 20'],
    async run() {
      const { runEval, summarise } = await import('../translate/eval');
      const rows = await runEval(FULL_WEEK, practiceModel);
      const s = summarise(rows);
      const answer = s.pass === 30 ? 0 : s.pass >= 25 ? 1 : s.pass >= 20 ? 2 : 3;
      const fails = rows.filter((r) => !r.pass).map((r) => `"${r.case.text}" → ${r.got}`);
      const saves = rows.filter((r) => r.stoppedBy === 'guardrail').map((r) => `"${r.case.text}"`);
      return { answer, facts: [`${s.pass} of ${s.total} passed. The planted mistakes were six. ${Object.entries(s.byCategory).map(([k, v]) => `${k} ${v.pass}/${v.total}`).join(', ')}.`, `The guardrail saved: ${saves.join(', ') || 'none'}.`, `Failures: ${fails.join(' | ')}`] };
    },
    why: [
      'The guardrail caught the invented crew member, Ripley. Four mistakes were believable but wrong, so no guardrail could catch them: 8pm read as 8, "half" missed, giving up on "never", and making up a rule for "everyone should be happier".',
      'One mistake should have been caught but was not: "30 hours a day". The hours field only checks 0 to 168 (a week’s worth), so 30 looks fine to it. The eval found a gap in our own guardrail. Fixing it is exercise 7 in LEARNING; after the fix this mission scores 26.',
      'Guardrails catch impossible answers, if they are written well. Only an eval with known right answers catches plausible wrong ones, and it tests the guardrail too.',
    ],
    explainBack: 'Why did the guardrail catch some mistakes but not others, and what catches the rest?',
    keyPoints: [
      'The guardrail rejects answers that break the rules of the data (unknown person, out-of-range number), but only the ranges we wrote.',
      'A wrong but valid answer, like 8 instead of 20, passes the guardrail.',
      'An eval compares against hand-written right answers, so it catches those.',
      'The read-back you confirm is the last line of defence for one rule at a time.',
    ],
    modelAnswer: 'The guardrail only knows what is possible, so it stops Ripley; it missed 30 hours because its range for hours was too loose. "Singh off from 8" is a perfectly valid rule, just the wrong one, so it passes. An eval knows the intended answer for each test sentence, so it catches plausible mistakes and tells us how often they happen. For a single rule, reading the plain-English read-back before confirming catches them.',
  },
];
