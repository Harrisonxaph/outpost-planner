# Learning

Everything for learning in one place: the big idea, the rules in plain words, your explain-back answers, your questions, the guided sections and exercises, and a glossary.

## The big idea

This project teaches one AI engineering idea:

> **Let each part do what it is good at, and check every hand-over.**
> A language model is good at reading messy human words. A solver is good at
> exact reasoning under hard rules. Plain code is good at checking. Neither the
> model nor the solver is trusted on its own: something independent checks each one.

```
 you ──"Okoro shouldn't work after 8pm"──▶ language model (translates only)
                                              │ fixed JSON shape
                                              ▼
                                         guardrail (validateRule) ──✗──▶ rejected, with reasons
                                              │ ✓
                                              ▼
                                         read-back ──▶ YOU confirm
                                              │
                                              ▼
   scenario + rules ──────────────────▶ solver (HiGHS, in a Web Worker)
                                              │ plan, or "impossible"
                          ┌───────────────────┴───────────────────┐
                          ▼                                       ▼
                independent checker                      clash report
           (re-checks every rule in plain code)    (which rules fight each other)
```

## The rules in plain words

**Hard rules** (every plan must keep all of them):

- **R1 Skills.** Each job is done by someone with the right skill. Every EVA includes a geologist or engineer, and Vale is at every briefing.
- **R2 One place.** Nobody does two things in the same hour.
- **R3 Sleep.** Every day, everyone gets 8 hours in a row with no work.
- **R4 Workload.** Nobody works more than 10 hours in a day.
- **R5 EVA safety.** At most one EVA per person per day, and no work for 3 hours after an EVA.
- **R6 Watch.** Someone is always on watch, one person per 8-hour shift, and nobody does two shifts back to back.
- **R7 Fixed times.** The briefing is at 08:00 and the comms windows at 09:00 and 21:00.

**Soft rules** (allowed to bend; the solver keeps the penalty points as low as it can):

- **S1 Fair nights.** Share the 00:00 night watch fairly.
- **S2 Even hours.** Keep everyone's weekly hours close together.
- **S3 Wishes.** Respect five crew preferences (listed in [DESIGN.md](DESIGN.md)).
- **S4 Stability.** When re-planning, move as little as possible.

**Facts, not rules** (can't be switched off or blamed in a clash): the work list (DEMAND), illness and storms (AVAIL), and the frozen past (FROZEN).

## Your explain-back answers

### Why does "Tanaka ill all week" clash only with R1? (2026-12-20)

**Your answer:** Only Tanaka has Comms, so no one can staff the comms windows, and relaxing any other rule doesn't help.

**Feedback:** Correct. Confirmed by the tests and on the page (clash = R1, found in 8 trial solves). The illness itself is not in the clash because it is a fact, not a rule (DECISIONS.md, choice 13). Small fix: watch duty can be done by Vale, Okoro, Brandt, Singh, Lindqvist and Tanaka.

### Why do we still validate a rule when the schema forces a real crew name? (2026-12-20)

**Your answer:** A schema guarantees the shape, not the meaning, and model output is untrusted input.

**Feedback:** Correct. The protection comes in layers, and each catches different mistakes:

| Problem | What catches it |
|---|---|
| Wrong shape, or a name not on the crew list | The schema |
| Unknown task, numbers out of range, A = B, from = to | `validateRule` |
| Misreading (it picked Tanaka, you meant Mbeki) | The read-back and your "yes" |
| Weakening a hard rule | The template design: templates can only add limits |
| A rule that makes the week impossible | The solver and clash report, after you add it |

Two details: "30 hours a day" passes `validateRule` (numbers may go up to 168) but is harmless because R4 still caps at 10, and "from 22 to 6" is allowed on purpose (it means overnight).

### Why does Tanaka ill for one day (from 06:00 on day 3) clash with R1 + R7? (2026-12-20)

**Your answer:** R7 fixes comms times, so they can't move to Tanaka's healthy days.

**Feedback:** Nearly. It's healthy *hours*, not days: each comms window belongs to its own day and can never move to another day. Tanaka is still healthy from 00:00 to 06:00 on day 3. With R7 on, the day-3 windows are pinned to 09:00 and 21:00, inside the sick hours. With R7 off, a window could start before 06:00. A rule joins a clash only if switching it off would open a way out.

### Exercise 1: what fails if the daily limit drops from 10 to 9? (2026-12-20)

**Your prediction:** The hours don't add up, so the timetable can't be filled.

**What happened:** Only 2 of 55 tests fail, both crisis re-plans on day 3 at 06:00 (Okoro ill; double crisis with Brandt). The normal week still plans, because 8 crew × 9 h = 72 h is more than the busiest day's 47 h. "Only Vale and Tanaka can watch" was already impossible (4 × 10 = 40 < 47).

**Still to explain:** why only the crisis re-plans fail. Hints: the morning before 06:00 is frozen, a watch shift is 8 hours (leaving 1 hour under a 9-hour limit), and someone qualified must take over Okoro's work.

## Your questions

**Is there a visual aid for the explain-back questions?** Yes: the [Outpost clash lab](https://claude.ai/artifact/HyR4jyMgwz7cw97bBWmNwW) (private to you) has a skills grid you can mark people ill on, a fixed-times strip with an R7 switch, a daily-limit slider and a "which check stops it" stack.

**Can Claude turn on GitHub Pages?** No. Only the repo owner can switch Pages on (Settings → Pages → Source: GitHub Actions). After that, every push to `main` publishes the page.

## Guided sections

Work through the sections in order. Each has **try it** steps for the page, a
pointer to the code, and **explain it back** questions. Answer those out loud
or in a message before moving on. Hints are folded under each question.

---

### 1. A timetable as yes/no switches

**The idea.** The solver doesn't understand "watch" or "sleep". It sees about
10,500 yes/no switches (`w_job_start_person` = "this person works this job from
this hour") and 12,400 rows like "these switches add up to at most 1". Hard rules
are rows that must hold. Soft rules add penalty points the solver makes as small
as it can.

**Try it.** Plan the week. Read the status line: how many switches and rows.
Tap a few cells.

**Code.** `src/model/build.ts` (switches), `src/model/rules/r2-one-place.ts`
(the shortest rule: 15 lines).

**Explain it back.**
1. In your own words, what does R2 (one place) add up, and to what limit?
   <details><summary>Hint</summary>For each person and each hour: all the switches that would have them working that hour. At most 1.</details>
2. Why is "share night watches fairly" a soft rule and not a hard one?
   <details><summary>Hint</summary>What would happen in a week where perfect fairness is impossible?</details>

### 2. When there is no answer: the clash report

**The idea.** "No plan exists" is useless on its own. The clash report finds a
small set of rules that can't all hold together: switch off any one and a plan
appears. Method: switch rules off one at a time; if it's *still* impossible
without a rule, that rule wasn't part of the problem. (The textbook name is a
*minimal infeasible subset*, found by a *deletion filter*.)

**Try it.** Pick "Tanaka ill all week (impossible)" and plan. Press "Switch
off" next to R1 and see who does the comms window now. Try "Four comms windows a
day": three rules clash.

**Code.** `findClash` in `src/solver/solve.ts`.

**Explain it back.**
3. Why does Tanaka being ill clash with R1 (skills) and nothing else?
   <details><summary>Hint</summary>Look at the crew list: who has Comms?</details>
4. "Four comms windows a day" needs R1, R3 *and* R7 to clash. Why all three?
   <details><summary>Hint</summary>Windows at 03, 09, 15 and 21. Only one person may do them (R1). They must be at those hours (R7). What does R3 need?</details>

### 3. Never trust the generator: the independent checker

**The idea.** The solver could be wrong if the model has a bug. So a separate
checker re-checks the finished plan rule by rule, in plain code, without looking
at the model. This is the same habit as checking a language model's output.

**Try it.** After any plan, read "Rule check". Switch R4 off, plan again, and
see what the checker says about the rules still on.

**Code.** `src/check/check.ts`, `test/checker.test.ts` (plans broken on purpose).

**Explain it back.**
5. If the checker shared code with the model builder, what kind of bug could slip through both?

### 4. Changing the plan when the world changes

**The idea.** Real plans break mid-week. A re-plan must (a) not change the past
and (b) move as little as possible, because people hate surprise changes. (a) is
hard (FROZEN rows). (b) is soft: S4 adds points for every old assignment that moves.

**Try it.** Plan, open Crisis, choose a double crisis for Brandt on day 3 at
06:00. Amber cells moved; dim cells are the frozen past; hatched cells are
Brandt off sick. Then try the same with S4 set to 0 and count the amber cells.

**Code.** `src/model/crises.ts`, FROZEN in `build.ts`, `applyS4` in `rules/soft.ts`.

**Explain it back.**
6. Why is the job Brandt was doing *at* the moment of illness allowed to change, even though it started in the past?

### 5. Explaining a decision: counterfactuals

**The idea.** "Why is Lindqvist on maintenance?" The honest answer is a
*counterfactual*: what if they couldn't? Solve again with that one thing banned.
If no plan exists, they were essential. If the penalty rises, they were the
cheaper choice. If nothing changes, it was one of several equal choices.

**Try it.** Tap a maintenance cell, then "What if … couldn't do this?". Try an
EVA cell too: the solver may say it couldn't decide in time. That is honest, not
broken.

**Code.** `openWhy` and `whatIf` in `src/app/main.ts`; BAN rows in `build.ts`.

**Explain it back.**
7. Why is this better than the solver printing "because constraint 8,412 was tight"?

### 6. Trade-offs between goals

**The idea.** Soft rules pull against each other. Weights say how much each one
matters. Changing a weight changes which plan counts as best.

**Try it.** Open Weights and trade-offs and press "Compare night fairness
weights". With weight 0, someone gets 6 night watches; any weight at all drops
it to 2, and the spread of weekly hours hardly moves. So here fairness is nearly
free. Then set S3 (wishes) to 20, plan, and read the penalty list.

**Explain it back.**
8. If fairness were *not* nearly free, what would the table look like?

### 7. Rules without code: templates

**The idea.** A small, strict format (six templates) lets anyone add rules
safely. Every template has four parts: fields, a read-back, solver rows, and a
check. Strictness is what will later make it safe to let a language model fill one in.

**Try it.** Add "Okoro works at most 8 hours a day" with the form, plan, and
check the rule list. Add "Brandt and Lindqvist never on the same job" and plan.

**Code.** `src/model/custom.ts`.

**Explain it back.**
9. The Brandt/Lindqvist rule has no plan, but proving that takes the solver about 25 seconds, longer than the page waits, so the page says "time ran out". Proven on a computer: the clash is **R1 + R4 + your rule**. Explain why those three can't all hold.
   <details><summary>Hint</summary>Who has Engineering? Maintenance needs it twice a day, 3 hours each. Who is EVA-certified, and which of them has Geology or Engineering? Now add up hours per day against R4's limit of 10.</details>

### 8. The language model as a translator

**The idea.** Five safeguards, each simple:
1. **Narrow job.** The model only translates; it never plans.
2. **Fixed shape.** Structured output forces the reply into a JSON schema.
   Names must come from the real crew list; `kind` may be `"none"` ("I can't").
3. **Guardrail.** Our own code (`validateRule`) checks the meaning: real person,
   sensible numbers, not "A with A".
4. **Human in the loop.** The rule is read back in plain English. Nothing
   changes until you press "Yes, add this rule".
5. **Downstream check.** The checker confirms the plan keeps the new rule.

**Try it.** Paste your Anthropic API key (it stays in the page's memory only)
and try: "Okoro shouldn't work after 8pm", "Give Mbeki Thursday off" (which day
number is Thursday?), "Zed never does EVAs" (no such person), "Make everyone happy".
Open "What the model returned" each time.

**Code.** `src/translate/translate.ts`, `src/translate/claude.ts`.

**Explain it back.**
10. The schema already forces a real person's name. Why do we still need `validateRule`?
11. Why is the read-back step there, if the model is usually right?

### 9. Measuring a model: evals

**The idea.** "It seemed to work when I tried it" is not evidence. An eval is a
fixed set of inputs with the right answers, scored the same way every time.
Grouping cases (plain, paraphrase, tricky, should-refuse) shows *where* it fails.
Evals measure; they are never used to train anything here.

**Try it.** Press "Run evaluation" (30 calls, a few cents). Which group scores
worst? Did the guardrail catch anything the model got wrong?

**Code.** `src/translate/eval-cases.ts`, `src/translate/eval.ts`,
`test/translate.test.ts` (the same scoring, tested with a fake model, free).

**Explain it back.**
12. Why do the "should refuse" cases count as passed if *either* the model *or* the guardrail stops them?
13. If you changed the system prompt to fix one failing case, what must you do before trusting the change?

---

## Questions carried over from Stage 1

14. In plain words, what does R5 (EVA safety) ask for, and why might it be the rule that makes EVA re-plans slow?
15. R6 says nobody does two watch shifts in a row. Why does that matter more than R4 alone?
16. Vale must attend the 08:00 briefing. Which watch shift can Vale therefore never take, and which rule stops it?

## Training mode

The Training section at the top of the page has 9 missions. Each one asks you to predict, runs the real solver, then asks you to explain it back. Use "Copy for the learning log" and paste your answers here (or in chat) so they are kept.

## Exercises (do them in order)

1. **Change a number.** Set `maxDailyHours` in `src/model/scenario.ts` to 9. Run `npm test`. Which tests fail, and why?
2. **Add a preference.** Add a sixth wish to `PREFERENCES` in `src/model/rules/soft.ts`. Plan and find it in the penalty list.
3. **Add a template.** Add `min_rest_between_jobs` (or your own idea) to `src/model/custom.ts`: fields, describe, apply, check. Add it to the form and test it.
4. **Add a hard rule.** Follow "How to add a rule yourself" in [DESIGN.md](DESIGN.md) to write R8 "nobody does the night watch two nights running". Write a checker test that breaks it on purpose.
5. **Add an eval case.** Write three new sentences for your new template in `eval-cases.ts`, including one the model *should* refuse.
6. **Explain a clash.** Answer question 9 above. Then make the page wait longer (`TIME_LIMIT` in `src/app/main.ts`) so it can show the clash itself.
7. **Fix a guardrail gap.** The eval mission (Training 9) found that "Okoro works at most 30 hours a day" gets through `validateRule`. Make `max_daily_hours` accept only 1 to 24 hours. Then: the mission should score 26, and `test/training.test.ts` needs its expected number changed. Why is that test change right, and not cheating?

## Glossary

| Word | Meaning here |
|---|---|
| Constraint solver | A program that finds values for switches so every rule holds and the penalty is as low as possible. |
| Hard / soft rule | Must hold / costs points when broken. |
| Infeasible | No plan can keep every hard rule. |
| Counterfactual | "What would happen if this one thing were different?" |
| Structured output | Making a language model reply in an exact JSON shape. |
| Guardrail | Plain code that checks a model's answer before it is used. |
| Human in the loop | A person confirms before anything takes effect. |
| Eval | A fixed, scored set of test inputs for a model. |
| Variable (switch) | One yes/no choice the solver makes, such as "Okoro works this job from 08:00". |
| Row (constraint) | A sum over switches with a limit, such as "at most 1". Each rule adds rows. |
| Objective | The total penalty points the solver tries to make as small as possible. |
| Optimal / feasible | Proven best plan / a valid plan that may not be the best. |
| Clash (minimal infeasible subset) | A small set of rules that can't all hold; switch off any one and a plan exists. |
| Deletion filter | How the clash is found: switch rules off one at a time and keep only those still needed for the clash. |
| Frozen past | Jobs that started before a crisis; a re-plan may not change them. |
| Web Worker | A background thread in the browser, so solving never freezes the page. |
| WebAssembly | Fast compiled code that runs in the browser; HiGHS is shipped this way. |
| Template | One of six fill-in-the-blanks rule shapes, such as "Person has day N off". |
