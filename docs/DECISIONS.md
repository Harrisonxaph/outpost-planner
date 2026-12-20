# Decisions

Every choice made in the project, with the reason, plus the measurements behind them. Newest choices are at the end. When a new choice is made, add the next number.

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

The five invented S3 wishes are listed in [DESIGN.md](DESIGN.md).

## Stage 2 measurements (iPhone 13 profile, headless Chromium)

| Action | Time | Result |
|---|---|---|
| First plan, full week | 8.3 s (time limit) | Valid, 0 rule breaks, penalty 39 |
| Double crisis (Brandt ill 24 h + equipment failure), day 3 06:00 | 0.5 s | Proven best, 16 cells moved, 0 rule breaks |
| "What if Lindqvist couldn't do maintenance day 1?" | under 8 s | Plan exists, penalty 39 → 39: one of several equal choices |
| Tanaka ill all week | 0.4 s + clash search | No plan; clash = R1 (8 test solves) |
| Offline: load once, cut network, reload, plan | 8.3 s | Works: the solver and its WebAssembly are cached |
| Trade-off sweep, S1 weight 0 / 5 / 10 / 20 / 40 | ~25 s | Most night watches 6 / 2 / 2 / 2 / 2; weekly hours range barely moves |

## Two things the tests taught

- **"Brandt and Lindqvist never on the same job" has no plan.** The clash is
  R1 + R4 + that rule, but proving it takes about 25 s, so the page (8 s) shows
  "time ran out" instead. Working out *why* is exercise 6 in LEARNING.md.
- **Banning someone from an EVA can leave the solver undecided** after 30 s.
  Few pairs may legally do an EVA (R5), and searching for a new pair touches
  rest times on two days. The page says "could not decide in time" instead of
  guessing. Bans on other jobs re-plan in about 1 s.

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

## Choices made for the docs home

| # | Choice | Why |
|---|---|---|
| 32 | **The repo is the single home.** Plans, log, decisions and learning notes live in `docs/`; `CLAUDE.md` holds the standing rules for every session. | Harrison asked not to jump between chats, docs and the page. |
| 33 | **The docs are bundled into the page at build time** and shown under "Docs". They use the `marked` library to turn Markdown into HTML. | They work offline and update on every push, with no server. `marked` is small and handles tables. |

## Choices made for Training mode

| # | Choice | Why |
|---|---|---|
| 34 | **Progress is not saved.** Done marks and answers last only until the page closes. "Copy for the learning log" lets you keep an answer by pasting it. | The brief says "no stored data". Confirmed by Harrison on 2026-12-20 ("go with your recommendation"). |
| 35 | **Missions run the real solver, checker and guardrail, and judge your prediction against the real result.** No answers are hard-coded except the practice model's planted mistakes. | If the code changes, the missions stay true. A mission that lied would teach the wrong thing. |
| 36 | **Feedback is a key-point checklist and a model answer, plus optional Claude feedback with your own key** (`src/translate/coach.ts`: effort low, fallback model on refusal, answer sent only when you press the button, nothing stored). | You judge yourself first; Claude is a second opinion, not a marker. Its reply is shown once and never used as training data. Confirmed by Harrison on 2026-12-20. |
| 37 | **A practice model for the eval mission:** it returns the right answers except six planted mistakes, offline and free. | You can see how an eval works without a key or any cost. |
| 38 | **R4's limit is a scenario setting** (`maxDailyHours`, default 10 from `LIMITS`). | Missions and tests can try another limit without editing code. |

## Findings from exercises

- **The guardrail accepts 30 hours a day (2026-12-20, found by the eval mission):** `max_daily_hours` uses the "count" field type, which allows 0–168. The eval expects "Okoro works at most 30 hours a day" to be refused, so the practice model scores 25, not 26. Left for exercise 7.
- **Daily limit 9 instead of 10 (2026-12-20):** 2 of 55 tests fail, both crisis re-plans (Okoro ill; double crisis with Brandt) on day 3 at 06:00. The normal week still plans (8 crew × 9 h = 72 h against about 47 h of work on the busiest day). The limit was put back to 10.
