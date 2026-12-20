# Outpost Planner

A learning project: a constraint solver builds a one-week timetable for Outpost Meridian, a fictional base on an airless moon, and you watch how it does it. It runs entirely in your browser: no server, no accounts, nothing stored. No model is trained, and no AI output is used as training data.

**Live:** https://harrisonxaph.github.io/outpost-planner/ (on iPhone: Share → Add to Home Screen; works offline after the first visit). The page's **Docs** section shows everything in `docs/`.

## Run it

```
npm install
npm run dev      # local page
npm test         # 55 tests, about 2.5 minutes
npm run build    # static site in dist/
npm run eval     # translator evaluation; needs ANTHROPIC_API_KEY, costs a few cents
```

## Docs

| File | What |
|---|---|
| [docs/DESIGN.md](docs/DESIGN.md) | The brief and the design as built |
| [docs/PLAN.md](docs/PLAN.md) | Stage checklists |
| [docs/LOG.md](docs/LOG.md) | Dated log: what we did, what's next |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Every choice and why, with measurements |
| [docs/LEARNING.md](docs/LEARNING.md) | Rules in plain words, explain-back answers, guided sections, glossary |

`CLAUDE.md` holds the standing rules for every Claude session.
