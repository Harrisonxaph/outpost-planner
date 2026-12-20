# Plan

Each stage is a checklist. "Done when" says how we know it's finished. Never start the next stage until Harrison says so.

## Stage 0: solver spike ✅

Done when: one solver loads in about 10 s on a phone connection and solves the full week in a few seconds, or we stop and report.

- [x] Try Z3 and HiGHS (WebAssembly) on a cut-down base (3 days, 4 crew)
- [x] Report load size and solve time (DECISIONS.md, Stage 0 report)
- [x] Pick one: HiGHS (1.4 MB, loads in 1.4 s on 4G, best full-week plan in about 5 s)

## Stage 1: the solver ✅

Done when: about 20 scenarios pass, including impossible ones that test the clash report.

- [x] Full week with R1–R7 and S1–S4, one rule per file
- [x] Plain unstyled grid
- [x] Independent checker for every hard rule on every plan
- [x] Clash report naming the rules that can't all hold
- [x] 30 tests: 10 solvable scenarios, 8 impossible ones, soft-rule and checker tests
- [x] Rules explained in plain words; explain-back questions asked

## Stage 2: the interface ✅

Done when: the brief's list works on an iPhone-sized screen, offline.

- [x] Sci-fi interface for phones
- [x] Crisis button: illness, solar storm (no EVA for 12 h), equipment failure (6 h repair, 2 engineers), double crisis
- [x] Rule on/off switches
- [x] Highlight of cells that moved after re-planning
- [x] "Why" panel with a "what if" counterfactual
- [x] Clash report with "Switch off" buttons
- [x] Offline caching (works with no signal after the first visit)
- [x] Soft-rule weight sliders and a trade-off comparison
- [x] Extra: six rule templates you fill in without code
- [x] 12 Stage 2 tests

## Stage 3: plain English to a rule ✅

Done when: a sentence becomes a checked, confirmed rule, and the translator has an evaluation set.

- [x] Claude translates one sentence into one template (structured output)
- [x] Guardrail (`validateRule`), plain-English read-back, your confirmation
- [x] 30-case evaluation set and 13 offline tests with a fake model
- [ ] Run the live evaluation with your own API key (costs a few cents)

## Publishing and docs ✅

Done when: one live link has the app and its docs together.

- [x] GitHub Pages: https://harrisonxaph.github.io/outpost-planner/
- [x] `CLAUDE.md` with the standing rules for every session
- [x] `docs/`: DESIGN, PLAN, LOG, DECISIONS, LEARNING
- [x] Docs shown on the page (Docs section), bundled at build time

## Learning (ongoing)

- [x] Explain back: Tanaka ill all week (R1)
- [x] Explain back: why validate when the schema forces a name
- [x] Explain back: Tanaka ill one day (R1 + R7)
- [ ] Exercise 1: explain why only the crisis re-plans fail at a 9-hour limit
- [ ] Questions 14–16 in LEARNING.md (R5, R6, Vale and the 08:00 watch)
- [ ] Exercises 2–7
- [ ] Training missions 1–9 (explain-back answers go in LEARNING.md)

## Training mode ✅ (waiting for Harrison's review)

Done when: you can learn every idea on the page itself, without the chat.

- [x] 9 missions at the top of the page: briefing → predict → real solver run → explanation → explain back
- [x] Key-point checklist and a model answer for every mission
- [x] Optional Claude feedback on your answer, with your own key
- [x] "Copy for the learning log" button and "Show it on the timetable"
- [x] Progress is not saved (keeps "no stored data"; choice 34). Harrison can overrule.
- [x] The R4 daily limit is now a scenario setting (`maxDailyHours`), so a mission or test can change it without editing code
- [ ] Not done: a daily-limit slider on the page. Left out so exercise 1 stays yours to explain first.

## Proposed next (not started, waiting for go-ahead)

- [ ] Exercise 7: fix the guardrail gap the eval mission found (30 hours a day is accepted)
- [ ] Run the live evaluation with your own API key
