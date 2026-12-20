# Design

What Outpost Planner is meant to be. The brief is Harrison's own words; everything below it describes the design as built. Why each thing was built that way is in [DECISIONS.md](DECISIONS.md).

## The brief (Harrison, 2026-12-20)

> Build "Outpost Planner", a browser-only learning project for me (Harrison). I'm learning constraint solving by watching a solver build a sci-fi base timetable, and I'll mostly use it from my iPhone.
>
> SETUP
> - Create a public GitHub repo called outpost-planner under my account (Harrisonxaph) if it doesn't exist, and work in it.
> - TypeScript, a static web page, no server, no accounts, no stored data. The solver runs in a Web Worker so the page never freezes.
> - Write short plain-English comments and a README that records every choice you make.
> - Before coding, write a short plan and wait for my OK. Then work stage by stage and stop at the end of each stage for my review.
> - Do not train any model, and do not use any AI output as training data.
>
> SCENARIO (fictional, my starting numbers, tune them so the base is busy but solvable)
> Outpost Meridian, an airless-moon base. 8 crew, a 7-day week in 1-hour slots (168 slots). Daylight is 06:00 to 18:00.
> Crew (skills, EVA certified): Vale (Command, yes), Okoro (Flight, yes), Brandt (Engineering, yes), Singh (Engineering + Life support, no), Duarte (Medical + Life support, no), Lindqvist (Geology, yes), Mbeki (Hydroponics + Life support, no), Tanaka (Comms + Command, no).
> Tasks:
> - Base watch: 1 person with Command, Flight or Engineering, 24 hours a day in 8-hour shifts
> - Life support check: 1 with Life support, 2h, 2 per day
> - Equipment maintenance: 1 with Engineering, 3h, 2 per day
> - Hydroponics: 1 with Hydroponics, 3h, daylight, 1 per day
> - Medical check: 1 with Medical, 2h, 1 per day
> - Comms window: 1 with Comms, 2h, at 09:00 and 21:00
> - Morning briefing: Vale plus 3 others, 1h, 08:00 daily
> - Surface EVA: 2 EVA-certified people, at least one Geology or Engineering, 5h, daylight, 4 per week
>
> HARD RULES (every one has an ID and a plain-English name for clash reports)
> R1 Skills: tasks are done by people with the needed skills
> R2 One place: nobody does two tasks in the same hour
> R3 Sleep: 8 unbroken off-duty hours per day (per calendar day, everyone rested at week start)
> R4 Workload: max 10 working hours per person per day
> R5 EVA safety: max one EVA per person per day, and no task for 3 hours after an EVA
> R6 Watch: always covered, one person per 8-hour shift, nobody on two shifts in a row
> R7 Fixed times: briefings and comms windows at their stated times
>
> SOFT RULES (penalty weights, minimise the total)
> S1 Fair night watch shares, S2 even weekly hours, S3 a few invented preferences (4 to 6, e.g. one person prefers mornings), S4 stability: when re-planning, keep unaffected assignments where they are
>
> STAGES
> Stage 0, solver spike: try Z3 (WebAssembly) and HiGHS (WebAssembly) on a cut-down base (3 days, 4 crew). Report load size and solve time. Pick one that loads in about 10 seconds on a phone connection and solves the full week in a few seconds. If neither does, stop and report back.
> Stage 1, the solver: model the full week with R1 to R7 and S1 to S4, shown as a plain unstyled grid. Add automated tests that check every hard rule on every generated plan, including known impossible scenarios to test clash reporting. Done when about 20 scenarios pass.
> Stage 2 (do not start until I say): sci-fi interface, crisis button (crew illness, solar storm with no EVA for 12 hours, equipment failure adding a 6-hour repair needing 2 engineers, double crisis, rule on/off switch), a highlight of the cells that moved after re-planning, a "why" panel, a clash report naming the rules that cannot all hold, offline caching, soft-rule weight sliders.
> Stage 3 (later, optional): plain-English rules turned into constraints by a language model that is only used to translate text.
>
> HOW TO WORK WITH ME
> I'm a learner. After each stage, explain every rule in plain words and ask me to explain a couple back before moving on. Keep the model simple enough that I could add a new rule myself.

## Goals, non-goals and anti-goals

Drawn from the brief.

**Goals**
- Learn constraint solving by watching a real solver build, break and repair a timetable.
- Work well on an iPhone, including offline.
- Keep the model simple enough that Harrison can add a rule himself.
- Explain itself: clash reports name rules in plain English, the why panel answers "why is this here?".

**Non-goals**
- A server, accounts, or stored data. Everything runs in the browser and is forgotten when the page closes.
- A real crew-rostering product. The base, crew and numbers are fictional and tuned for learning.
- The fastest possible solver. A few seconds on a phone is enough.

**Anti-goals** (things the project must never do)
- Train any model, or use AI output as training data.
- Let a language model make scheduling decisions. In Stage 3 it only translates text; our code checks it and Harrison confirms it.
- Freeze the page while solving: the solver always runs in a Web Worker.

## Changes from the brief's starting numbers

The brief asked for the numbers to be tuned so the base is busy but solvable. As built:

- **Lindqvist also has Engineering.** With the starting numbers, no plan exists (R1 and R4 clash). See DECISIONS.md, choice 4.
- **Watch shifts are 00–08, 08–16 and 16–24**, and **sleep stays inside the calendar day**. Both agreed with Harrison.
- **Flexible tasks start on even hours only**, to make the solver faster (choice 5).
- **R1 also covers** "every EVA has a geologist or engineer" and "Vale is at every briefing".

## How the model works (short version)

The solver only sees yes/no switches and simple sums.

- `z_j_s` = 1 if job *j* starts at hour *s* of the week (0–167).
- `w_j_s_p` = 1 if person *p* works job *j* starting at hour *s*.
- `sl_p_d_b` = 1 if person *p* sleeps on day *d* from hour *b* for 8 hours.

Each rule is a few lines in `src/model/build.ts` that adds sums like "at most 1"
or "exactly 4". Every row is tagged with its rule ID (R1 … R7), so a rule can
be switched off and clashes can be reported by name.

The same model is written out as text for either solver
(`src/model/writers.ts`): CPLEX LP format for HiGHS, SMT-LIB2 for Z3.

## Rules

**Hard rules** (must all hold). Each one is a file in `src/model/rules/`:

| ID | File | In plain words | How it is written for the solver |
|---|---|---|---|
| R1 | `r1-skills.ts` | Jobs go to qualified people. Every EVA has a geologist or engineer. Vale is at every briefing. | An unqualified person's switch = 0. At least one Geology/Engineering person on each EVA. Vale's briefing switch = 1. |
| R2 | `r2-one-place.ts` | Nobody does two things in the same hour. | For each person and hour: jobs covering that hour ≤ 1. |
| R3 | `r3-sleep.ts` | Every day, everyone gets 8 hours in a row with no work. | The solver picks a sleep start for each person and day. Work + asleep ≤ 1 in every hour. |
| R4 | `r4-workload.ts` | At most 10 working hours a day. | For each person and day: hours worked ≤ 10. |
| R5 | `r5-eva-safety.ts` | One EVA per person per day, then 3 hours with no work. | EVAs per person per day ≤ 1. EVA + any job in the next 3 hours ≤ 1. |
| R6 | `r6-watch.ts` | The base is always watched, and nobody does two shifts back to back. | Each shift is a 1-person job. For back-to-back shifts: same person ≤ 1. |
| R7 | `r7-fixed-times.ts` | Briefing at 08:00, comms windows at 09:00 and 21:00. | That job's "starts at the stated hour" switch = 1. |

**Soft rules** (penalty points, fewest wins), all in `soft.ts`:

| ID | In plain words | Points |
|---|---|---|
| S1 | Share the night (00:00) watch fairly | 10 × the most night watches anyone has |
| S2 | Even weekly hours | 1 × (busiest person's hours − quietest person's hours) |
| S3 | Crew wishes (5 listed above) | 3 per assignment against a wish |
| S4 | Stability when re-planning | 2 per old assignment that moved |

### S3 invented preferences

- Okoro prefers mornings: no evening (16–24) watch.
- Brandt avoids the night (00–08) watch.
- Lindqvist likes EVAs to start by 08:00.
- Duarte does the medical check before noon.
- Singh would rather not start work after 20:00.

## Crises (Stage 2)

Each crisis starts at a day and hour you pick. The past stays frozen and the rest of the week is re-planned, moving as little as possible (S4).

| Crisis | What changes |
|---|---|
| Illness | One person can't work for the hours you choose. |
| Solar storm | No EVA may overlap the next 12 hours. |
| Equipment failure | A 6-hour repair needing 2 engineers must happen within 24 hours. |
| Double crisis | An illness and an equipment failure at once. |

## The page

| Part | What it does | Code |
|---|---|---|
| Timetable | One day at a time. Rows are hours, columns are crew. Daylight hours (06–18) are marked. | `src/app/main.ts` `drawGrid` |
| Crisis | Illness, solar storm, equipment failure, or both at once, at a day and hour you pick. Re-plans the rest of the week. | `src/model/crises.ts` |
| Amber cells | Cells that changed in the last re-plan. Dimmed cells are in the past and frozen. Hatched cells: that person is ill. | `diffCells` |
| Why panel | Tap a cell. Shows the facts (who is qualified, fixed times, hours used) and a "What if this person couldn't do this?" button. | `openWhy`, `whatIf` |
| Clash report | When no plan exists, names the smallest set of rules that clash, each with a "Switch off" button. | `findClash` in `src/solver/solve.ts` |
| Rules on and off | Switch any hard rule (or your own rules) off. | `rulesOff` |
| Weights and trade-offs | Sliders for S1–S4, and a button that solves five times with different night-fairness weights. | `worker.ts` sweep |
| Add a rule (form) | Six rule templates you fill in. Checked, read back, then added. | `src/model/custom.ts` |
| Add a rule (plain English) | Stage 3, below. | `src/translate/` |
| Training | 9 missions: predict, run the real solver, explain it back. Key points, a model answer and optional Claude feedback. Nothing saved. | `src/app/training.ts`, `training-ui.ts`, `src/translate/coach.ts` |

## Stage 3: plain English to a rule

A language model (Claude) is used **only to translate**: it turns one sentence
into one of the six rule templates. It never plans, never sees the timetable,
and its output is never stored or used for training.

```
your sentence
  → Claude fills in ONE template, forced into a fixed JSON shape (structured output)
  → validateRule() checks it: real person? real task? numbers in range?   (the guardrail)
  → describeRule() reads it back in plain English
  → YOU confirm                                                          (human in the loop)
  → it becomes a rule; the solver obeys it; the checker confirms the plan keeps it
```

- **Evaluation:** 30 hand-written sentences in four groups (plain, paraphrase,
  tricky, should-refuse) in `src/translate/eval-cases.ts`. Run them with the
  "Run evaluation" button, or `ANTHROPIC_API_KEY=... npm run eval` on a
  computer. It reports passes per group and how many bad answers the guardrail
  caught. **Not run here: it costs money and needs your key.**
- **Offline tests** (`test/translate.test.ts`, 13 tests) use a fake model that
  gives right, wrong and nonsense answers, to prove the guardrail and the
  scoring work without spending anything.

## How to add a rule yourself

1. Copy `src/model/rules/r4-workload.ts` to a new file, e.g. `r8-no-solo-nights.ts`.
2. Write `applyR8(ctx)`. It loops over people, days or jobs and calls `ctx.addRow('R8', name, terms, '<=', limit)`. `ctx.busy[p][t]` lists the switches that have person *p* working at hour *t*.
3. Add `'R8'` to `RuleId` in `build.ts`, its name to `RULE_NAMES` in `scenario.ts`, and one line to `HARD_RULES` in `rules/index.ts`.
4. Teach the checker (`src/check/check.ts`) the same rule in plain code, and add a test that breaks it on purpose.

## Tests

`npm test` runs 55 tests in about 2.5 minutes. The 30 from Stage 1:

- **10 scenarios that have a plan.** Each plan is checked rule by rule by `src/check/check.ts`, which never looks at the solver's model.
- **8 impossible scenarios.** Each must be reported impossible, and the clash report must name the expected rules:

| Scenario | Clash found |
|---|---|
| Tanaka ill all week | R1 |
| Duarte ill on day 4 | R1 |
| Mbeki ill on day 5 | R1 |
| Vale ill on day 2 | R1 |
| Four comms windows a day | R1 + R3 + R7 |
| Briefing needs 9 people | the work list itself |
| Only Vale and Tanaka can watch on day 3 | R4: 4 crew left, 47 h of work, 40 h allowed |
| Watch shifts of 12 hours | R4 |

- **3 soft-rule tests:** S4 keeps re-plans stable, S1 caps night watches, and S3 keeps every wish when weighted heavily.
- **9 checker tests:** a valid plan passes, and a plan broken on purpose is caught for every rule R1–R7 plus a missing job.

Added in Stages 2 and 3:

- **12 Stage 2 tests** (`test/stage2.test.ts`): each crisis re-plans without touching the past, the repair stays in its window, Tanaka ill for one day gives R1 + R7, custom rules are obeyed and checked, and "what if" bans work.
- **13 translator tests** (`test/translate.test.ts`): a fake model gives right, wrong and nonsense answers; the guardrail and eval scoring must handle each.

## Files

| Where | What |
|---|---|
| `src/model/` | The scenario, the rules (one file each in `rules/`), crises and rule templates |
| `src/solver/solve.ts` | Runs HiGHS, reads the plan back, finds clashes |
| `src/check/check.ts` | The independent plan checker and penalty scoring |
| `src/translate/` | Stage 3: the translator, its guardrail and the evaluation; `coach.ts` gives optional feedback in Training |
| `src/app/` | The page, the Web Worker and Training mode (`training.ts` holds the missions; copy one to add your own) |
| `test/` | All automated tests |
| `spike/` | Stage 0 experiments |
| `docs/` | These documents, also shown on the page under Docs |

## Running the spike yourself

```
npm install
npx tsx spike/run-node.ts highs full 60     # HiGHS on the full week
npx tsx spike/z3.ts small 60                # Z3 vs HiGHS on the cut-down base
npx tsx spike/diagnose.ts 2                 # switch rules off one at a time
```
