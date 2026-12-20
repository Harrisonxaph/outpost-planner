# Log

Newest first. Each entry: what we did, what's next, open questions.

## 2026-12-20: Training mode

**Did**
- Added Training mode at the top of the page: 9 missions (switches, two clash reports, the checker, Vale's 08:00 watch, trade-offs, double crisis, the guardrail, evals). Each one runs the real solver or guardrail, then asks Harrison to explain it back.
- Key points, a model answer, optional Claude feedback (his key, kept in memory) and a "Copy for the learning log" button.
- R4's daily limit is now a scenario setting (`maxDailyHours`), used by the model, the checker and the "why" panel.
- 4 new tests (59 in all). Checked all 9 missions on an iPhone-sized screen: no errors, no sideways scrolling.
- **Finding:** the eval mission showed our guardrail accepts "30 hours a day" (the hours field allows 0–168). Recorded as exercise 7, not fixed, so Harrison can fix it.

**Next:** Harrison reviews Training mode and does the missions. Then exercise 1's explanation and exercise 7.

**Open questions**
- Defaults chosen because the two questions were skipped (choice 34): no saved progress; checklist plus optional Claude feedback. Harrison can overrule either.

## 2026-12-20: docs home

**Did**
- Made the repo the single home: `CLAUDE.md` (standing rules) and `docs/` (DESIGN, PLAN, LOG, DECISIONS, LEARNING).
- Moved the old README's content into DESIGN.md and DECISIONS.md; the README is now short.
- Added a Docs section to the page with tabs for each file, bundled at build time so it works offline.

**Next:** wait for Harrison's go-ahead. The proposed next step is Training mode (see PLAN.md).

**Open questions**
- Training mode: remember progress on the phone, or keep "no stored data"?
- Training mode: checklist feedback only, or optional Claude feedback?

## 2026-12-20: exercise 1 and Pages live

**Did**
- Pages switched on by Harrison; the app is live at https://harrisonxaph.github.io/outpost-planner/ and loads on his phone.
- Fixed the publish workflow so it no longer fails while the repo is private.
- Ran exercise 1 (daily limit 9): 2 of 55 tests fail, both crisis re-plans. Limit put back to 10.
- Made the Outpost clash lab, a private picture page for the explain-back questions.

**Next:** Harrison explains why only the crisis re-plans fail (hints in LEARNING.md).

## 2026-12-20: Stages 2 and 3

**Did**
- Stage 2: phone interface, crises with a frozen past, moved-cell highlight, why panel, clash report buttons, rule switches, weights and trade-offs, rule templates, offline caching.
- Stage 3: Claude as translator only, with schema, guardrail, read-back and confirmation; 30-case evaluation set.
- 55 tests pass.

**Open:** the live evaluation needs Harrison's API key.

## 2026-12-20: Stage 1

**Did:** full-week model with R1–R7 and S1–S4, independent checker, clash report, plain grid, 30 tests. Tuned the numbers: Lindqvist also has Engineering.

## 2026-12-20: Stage 0

**Did:** compared Z3 and HiGHS. Chose HiGHS: 1.4 MB, loads in 1.4 s on 4G, best full-week plan in about 5 s. Z3 was 9.3 MB and found no answer in 2 minutes.
