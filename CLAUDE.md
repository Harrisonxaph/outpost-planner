# Outpost Planner: standing rules for every session

Harrison set these rules. Follow them in every session.

## Start and end of a session
- **Start:** read `docs/LOG.md` and `docs/PLAN.md`, then tell Harrison in 3 lines where we are.
- **End:** update `docs/LOG.md` (newest first: what we did, what's next, open questions) and tick `docs/PLAN.md`, then commit and push to `main`.

## Working with Harrison
- He is a learner. Explain rules in plain words, and at the end of each stage ask him to explain a couple back. Record his answers and his questions (with the answers) in `docs/LEARNING.md`.
- **Stage gate:** never start the next stage until he says so.
- Keep chat replies short. Point to the files instead of repeating them.
- Record every choice, with the reason, in `docs/DECISIONS.md` (numbered, newest last).

## Hard limits
- Never train any model, and never use AI output as training data.
- No server, no accounts, no stored data. The solver runs in a Web Worker.

## Where things are
- `docs/DESIGN.md`: the brief and the design. `docs/DECISIONS.md`: every choice and the measurements.
- The docs are bundled into the page (Docs section) at build time, so editing them and pushing updates the live page.
- Live page: https://harrisonxaph.github.io/outpost-planner/ (published by `.github/workflows/pages.yml` on every push to `main`).

## Commands
- `npm test`: 55 tests, about 2.5 minutes. `npx tsc`: typecheck. `npm run build`: static site in `dist/`. `npm run dev`: local page.
