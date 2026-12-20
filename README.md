# Outpost Planner

A learning project. A constraint solver builds a one-week timetable for
**Outpost Meridian**, a fictional base on an airless moon, and you watch how it
does it. The page is static: no server, no accounts, nothing stored. The solver
runs in a Web Worker so the page never freezes.

No model is trained in this project, and no AI output is used as training data.

**Try it:** https://harrisonxaph.github.io/outpost-planner/ (on iPhone: Share → Add to Home Screen; works offline after the first visit).

## Stages

| Stage | What | Status |
|---|---|---|
| 0 | Solver spike: Z3 vs HiGHS | Done: HiGHS chosen |
| 1 | Full-week model (R1–R7, S1–S4), plain grid, ~20 test scenarios | Done |
| 2 | Sci-fi interface, crises, "why" panel, clash report UI, weights, rule templates, offline | Done |
| 3 | Plain-English rules → constraints (language model as translator only) | Done (live evaluation needs your API key) |

**Start here: [LEARNING.md](LEARNING.md)** is the learning guide: what each part
teaches, things to try on the page, exercises and explain-back questions.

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

## Stage 0 report: solver spike

Measured on 2026-12-20. Node figures come from a 4-core 2.1 GHz cloud Xeon.
Browser figures come from headless Chromium on the same machine, through a
server that limits bandwidth. "4G" = 10 Mbit/s with 50 ms delay; "slow" =
1.6 Mbit/s with 150 ms delay. A phone CPU may solve 1.5–2× slower than this.

### Download size

| | Raw | Gzipped (what a phone downloads) |
|---|---|---|
| HiGHS 1.16.1 (`highs` npm) | 4.1 MB wasm + 0.17 MB JS | **1.44 MB** |
| Z3 5.5.0 (`z3-solver` npm) | 40.5 MB wasm + 0.36 MB JS | **9.3 MB** |

### Load time (download + start)

| | 4G | Slow |
|---|---|---|
| HiGHS (measured in browser) | **1.4 s** | **7.6 s** |
| Z3 (wasm download only, measured) | 9.8 s | 49 s |

Z3 also needs `SharedArrayBuffer`. That needs special server headers
(COOP/COEP), which GitHub Pages cannot send without a service-worker workaround.

### Solve time

Model size: cut-down base (3 days, 4 crew, no EVA) = 954 yes/no variables;
full week = 10,528 yes/no variables and 12,385 rows.

| | Cut-down base | Full week |
|---|---|---|
| HiGHS, Node | 0.6 s, best plan proven | best plan (penalty 39) found by ~6 s; proven best at 30 s |
| HiGHS, browser | – | first plan at 3 s (penalty 82); best plan (39) by 5 s |
| Z3, Node | 2.8 s, a plan found | **no answer after 120 s** |

The cut-down base has no EVAs. With only 4 crew, 3 are on watch every day, so
two people can never be free for an EVA together.

### Decision: HiGHS

HiGHS loads in under 10 s even on a slow connection, and finds the best plan
for the full week in about 5 s in a browser. Z3 is 6× bigger and did not solve
the full week in 2 minutes.

Catch: HiGHS finds the best plan fast, but *proving* it is the best takes
about 30 s. So the app will give the solver a time limit (about 6–8 s on a
phone). It will show the best plan found, and say when it isn't proven best.

## Choices made (and why)

| # | Choice | Why |
|---|---|---|
| 1 | **Sleep (R3) stays inside the calendar day**: one 8-hour off-duty block between 00:00 and 24:00. | Agreed with Harrison. Simple to explain. |
| 2 | **Watch shifts are 00–08, 08–16, 16–24.** | Agreed. So whoever has the 08–16 shift can't attend the 08:00 briefing, which means Vale never takes it. |
| 3 | **No job crosses midnight.** | Keeps "per day" rules (R3, R4) simple. |
| 4 | **Tuned numbers: Lindqvist also has Engineering.** | With the starting numbers, R1 and R4 can't both hold (see below). |
| 5 | **Tasks start on even hours only** (00, 02, … 22). Fixed-time tasks (briefing 08:00, comms 09:00 and 21:00) and watch shifts keep their stated hours. | Halves the variables. The best plan is then found in ~5 s instead of ~8 s. |
| 6 | Repeated jobs on the same day are done in order and don't overlap. The 4 EVAs fall on different days. | Removes duplicate answers that only differ by which copy is "first", so the solver has less to search. |
| 7 | **R7 fixed times** is written as a rule pinning the start hour, not baked into the task. | So R7 can be switched off and show up in clash reports. |
| 8 | **R1 skills** is written as rules ("unqualified person = 0"), not by leaving people out. | Same reason: R1 can be switched off and named in clashes. The solver's presolve removes these cheaply. |
| 9 | Single points of failure kept: only Tanaka has Comms, only Duarte Medical, only Mbeki Hydroponics. | Approved. An illness of one of them gives a real, named clash (R1) to learn from. |
| 10 | Soft rules: S1 = keep down the largest number of night (00–08) watches anyone gets. S2 = gap between most and fewest weekly hours. S3 = 5 invented wishes (below). S4 = penalty per assignment moved from the previous plan. Weights 10 / 1 per hour / 3 / 2. | Simple sums, easy to explain. Sliders come in Stage 2. |
| 11 | HiGHS through the `highs` npm package, run in a Web Worker. | See the Stage 0 report. |
| 12 | The page gives the solver **8 seconds**, then shows the best plan found. | It finds the best plan in ~5–8 s, but proving it is the best takes ~30 s. The page says which you got. |
| 13 | **Illness is an input, not a rule** (`unavailable` in the scenario, tag AVAIL). | It is a fact about the week, so it can't be "switched off" or blamed in a clash. |
| 14 | **The work list (DEMAND) and tidy-up ordering (ORDER) are never switched off.** | If the work list alone is impossible (e.g. a briefing needing 9 of 8 crew), the clash report says so. |
| 15 | **Clash report = deletion filter over R1–R7.** It finds *one* smallest clash, not every clash. | Easy to explain, about 8 quick solves (~3 s). |
| 16 | **Penalty points are recounted from the finished plan** (`scorePlan`), not taken from the solver. | One honest number, and the same code will feed the "why" panel in Stage 2. |
| 17 | S4 uses a helper `moved_k` for each old assignment, which is 1 if it was dropped. | Keeps every penalty a plain count with no hidden constant. |

### Why the starting numbers were impossible (tuning note 4)

- Only Vale, Okoro, Brandt and Singh can realistically stand watch. Tanaka has two 2-hour comms windows a day, and 8 + 4 = 12 hours breaks R4.
- So 3 of those 4 are on watch every day.
- On an EVA day, an EVA-certified person with Geology or Engineering must go out. Vale and Okoro are on watch, so it has to be Brandt with Lindqvist.
- That leaves Singh with a watch shift *and* 6 hours of maintenance: 14 hours.

Giving Lindqvist Engineering fixes it, with the lowest penalty of the fixes tried.
Giving Duarte Flight also works. Giving Mbeki Command does not.

### S3 invented preferences

- Okoro prefers mornings: no evening (16–24) watch.
- Brandt avoids the night (00–08) watch.
- Lindqvist likes EVAs to start by 08:00.
- Duarte does the medical check before noon.
- Singh would rather not start work after 20:00.

## Stage 1: the solver

### The rules in plain words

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

### How to add a rule yourself

1. Copy `src/model/rules/r4-workload.ts` to a new file, e.g. `r8-no-solo-nights.ts`.
2. Write `applyR8(ctx)`. It loops over people, days or jobs and calls `ctx.addRow('R8', name, terms, '<=', limit)`. `ctx.busy[p][t]` lists the switches that have person *p* working at hour *t*.
3. Add `'R8'` to `RuleId` in `build.ts`, its name to `RULE_NAMES` in `scenario.ts`, and one line to `HARD_RULES` in `rules/index.ts`.
4. Teach the checker (`src/check/check.ts`) the same rule in plain code, and add a test that breaks it on purpose.

### Tests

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

### Running it

```
npm install
npm run dev      # open the page at the address it prints
npm test         # run every test (55, about 2.5 minutes)
npm run build    # static files in dist/
npm run eval     # translator evaluation; needs ANTHROPIC_API_KEY, costs a few cents
```

## Stage 2: the interface

### What is on the page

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

### Measured (iPhone 13 profile, headless Chromium)

| Action | Time | Result |
|---|---|---|
| First plan, full week | 8.3 s (time limit) | Valid, 0 rule breaks, penalty 39 |
| Double crisis (Brandt ill 24 h + equipment failure), day 3 06:00 | 0.5 s | Proven best, 16 cells moved, 0 rule breaks |
| "What if Lindqvist couldn't do maintenance day 1?" | under 8 s | Plan exists, penalty 39 → 39: one of several equal choices |
| Tanaka ill all week | 0.4 s + clash search | No plan; clash = R1 (8 test solves) |
| Offline: load once, cut network, reload, plan | 8.3 s | Works: the solver and its WebAssembly are cached |
| Trade-off sweep, S1 weight 0 / 5 / 10 / 20 / 40 | ~25 s | Most night watches 6 / 2 / 2 / 2 / 2; weekly hours range barely moves |

### Two things the tests taught

- **"Brandt and Lindqvist never on the same job" has no plan.** The clash is
  R1 + R4 + that rule, but proving it takes about 25 s, so the page (8 s) shows
  "time ran out" instead. Working out *why* is exercise 6 in LEARNING.md.
- **Banning someone from an EVA can leave the solver undecided** after 30 s.
  Few pairs may legally do an EVA (R5), and searching for a new pair touches
  rest times on two days. The page says "could not decide in time" instead of
  guessing. Bans on other jobs re-plan in about 1 s.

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

## Choices made in Stages 2 and 3

| # | Choice | Why |
|---|---|---|
| 18 | **Grid rows are hours, columns are crew.** | 8 columns fit a phone; 24 would not. |
| 19 | **A crisis is a change to the scenario** (illness → unavailable hours, storm → no-EVA window, failure → a one-off repair job with a 24 h window). | The model and checker need no special crisis code: they already understand these inputs. |
| 20 | **Re-plan = freeze everything that started before the crisis + S4 stability.** A job whose worker has just fallen ill is the one exception: it is handed over. | You can't change the past, and crews hate needless changes. |
| 21 | **The why panel asks a counterfactual** ("ban this person from this job, solve again, compare") rather than reading the solver's internals. | Honest and easy to understand: if no plan exists without them, that *is* the reason. |
| 22 | **Clash searches use 10 s per test solve in the page** (20 s in tests). A time-out counts as "possible", so the rule is kept. | Keeps the page responsive; may report a clash that is slightly bigger than the smallest, never a wrong one. |
| 23 | **Trade-off sweep varies only S1, with S3 and S4 off**, 5 s each. | One knob at a time makes the trade-off visible. |
| 24 | **Six rule templates, strict JSON, validated against the crew and task lists.** Custom rules get IDs C1, C2 … that don't change when one is removed. | Simple enough to add a template yourself; strict enough to be safe for a language model to fill in. |
| 25 | **Claude Opus 5.5, called from the browser with your own key, kept in memory only.** The Claude code loads only when you first use it. | No server allowed. The solver page stays 30 KB and works offline without it. |
| 26 | **Structured output (a JSON schema) instead of tool calling.** Every field is always present; unused ones are `null`; `kind` may be `"none"`. | The shape is guaranteed by the API; the meaning is checked by our own code. Forced tool choice is not available on this model. |
| 27 | **Effort "low"; refusals use the API's built-in fallback model.** | A one-line translation doesn't need deep thinking. |
| 28 | **Evaluation is measurement only.** 30 cases, never used to train or tune a model. | Project rule: no training, no AI output as training data. |
| 29 | **Offline via a service worker** (vite-plugin-pwa) that caches the page, the solver and its 4 MB WebAssembly file. Fonts are bundled, not fetched from a font service. | The planner must work with no signal. The translator still needs internet. |
| 30 | **Design: moon-base materials.** Basalt background `#1A2130`, regolith panels `#283142`, moon-dust text `#E4DFD2`. Amber `#F0A239` means only "this changed"; oxygen blue `#7CC4D6` means "you can act here". Barlow typefaces, sentence case, tabular numbers. Motion only for the moved-cell glow, and none if your phone asks for reduced motion. | One colour, one meaning, so a crisis re-plan is readable at a glance. |
| 31 | **Published with GitHub Pages** by `.github/workflows/pages.yml` on every push to `main`. The build always runs as a check; publishing runs only when the repo is public. | A free static host. A free GitHub plan has no Pages for private repos, so publishing from a private repo would fail on every push. |

## Running the spike yourself

```
npm install
npx tsx spike/run-node.ts highs full 60     # HiGHS on the full week
npx tsx spike/z3.ts small 60                # Z3 vs HiGHS on the cut-down base
npx tsx spike/diagnose.ts 2                 # switch rules off one at a time
```
