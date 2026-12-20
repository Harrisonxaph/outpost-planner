# Outpost Planner

A learning project. A constraint solver builds a one-week timetable for
**Outpost Meridian**, a fictional base on an airless moon, and you watch how it
does it. The page is static: no server, no accounts, nothing stored. The solver
runs in a Web Worker so the page never freezes.

No model is trained in this project, and no AI output is used as training data.

## Stages

| Stage | What | Status |
|---|---|---|
| 0 | Solver spike: Z3 vs HiGHS | **Done, waiting for review** |
| 1 | Full-week model (R1–R7, S1–S4), plain grid, ~20 test scenarios | Not started |
| 2 | Sci-fi interface, crises, "why" panel, clash report UI, offline | Waits for go-ahead |
| 3 | Plain-English rules → constraints (language model as translator only) | Later, optional |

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
| 9 | Single points of failure kept: only Tanaka has Comms, only Duarte Medical, only Mbeki Hydroponics. | Not yet decided by Harrison. Kept for now, because illness of one of them makes a good clash-report example. |
| 10 | Soft rules: S1 = keep down the largest number of night (00–08) watches anyone gets. S2 = gap between most and fewest weekly hours. S3 = 5 invented wishes (below). S4 = penalty per assignment moved from the previous plan. Weights 10 / 1 per hour / 3 / 2. | Simple sums, easy to explain. Sliders come in Stage 2. |
| 11 | HiGHS through the `highs` npm package, run in a Web Worker. | See the Stage 0 report. |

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

## Running the spike yourself

```
npm install
npx tsx spike/run-node.ts highs full 60     # HiGHS on the full week
npx tsx spike/z3.ts small 60                # Z3 vs HiGHS on the cut-down base
npx tsx spike/diagnose.ts 2                 # switch rules off one at a time
```
