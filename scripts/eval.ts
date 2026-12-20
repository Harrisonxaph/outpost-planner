// Run the translator evaluation against the real model from a computer:
//   ANTHROPIC_API_KEY=... npx tsx scripts/eval.ts
// (On the phone, use the "Run evaluation" button in the translator panel.)
import { claudeCaller } from '../src/translate/claude';
import { runEval, summarise } from '../src/translate/eval';
import { FULL_WEEK } from '../src/model/scenario';

const key = process.env.ANTHROPIC_API_KEY;
if (!key) { console.error('Set ANTHROPIC_API_KEY first.'); process.exit(1); }
const rows = await runEval(FULL_WEEK, claudeCaller(key, FULL_WEEK), (r) =>
  console.log(`${r.pass ? 'PASS' : 'FAIL'} [${r.case.category}] ${r.case.text}\n      -> ${r.got}${r.stoppedBy ? ` (stopped by ${r.stoppedBy})` : ''}`));
const s = summarise(rows);
console.log(`\n${s.pass}/${s.total} passed. Guardrail caught ${s.guardrailSaves} bad answer(s).`);
for (const [k, v] of Object.entries(s.byCategory)) console.log(`  ${k}: ${v.pass}/${v.total}`);
