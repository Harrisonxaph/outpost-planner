// Runs the evaluation set through any model caller and scores it.
// A case passes when the final, validated rule matches exactly, or when a
// "none" case is turned away (by the model OR by the guardrail).
import { translate, ModelCall } from './translate';
import { EVAL_CASES, EvalCase } from './eval-cases';
import type { Scenario } from '../model/scenario';
import type { CustomRule } from '../model/custom';

export interface EvalRow { case: EvalCase; pass: boolean; got: string; stoppedBy?: 'model' | 'guardrail' }

const same = (a: CustomRule, b: CustomRule) => {
  const norm = (r: CustomRule) => {
    const x: Record<string, unknown> = { ...r };
    delete x.id;
    // "Not together" is symmetric: A,B is the same rule as B,A.
    if (x.kind === 'not_together') { const [p, q] = [String(x.a), String(x.b)].sort(); x.a = p; x.b = q; }
    return JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]]));
  };
  return norm(a) === norm(b);
};

export async function runEval(sc: Scenario, call: ModelCall, onRow?: (r: EvalRow, i: number) => void): Promise<EvalRow[]> {
  const rows: EvalRow[] = [];
  for (const [i, c] of EVAL_CASES.entries()) {
    const r = await translate(c.text, sc, call);
    let row: EvalRow;
    if (c.expect === 'none') {
      const pass = r.status === 'cannot' || r.status === 'rejected';
      row = { case: c, pass, got: r.status === 'ok' ? JSON.stringify(r.rule) : r.status, stoppedBy: r.status === 'cannot' ? 'model' : r.status === 'rejected' ? 'guardrail' : undefined };
    } else {
      const pass = r.status === 'ok' && same(r.rule, c.expect);
      row = { case: c, pass, got: r.status === 'ok' ? JSON.stringify(r.rule) : `${r.status}: ${'errors' in r ? r.errors.join(' ') : 'note' in r ? r.note : ''}` };
    }
    rows.push(row);
    onRow?.(row, i);
  }
  return rows;
}

export function summarise(rows: EvalRow[]) {
  const by: Record<string, { pass: number; total: number }> = {};
  for (const r of rows) {
    by[r.case.category] ??= { pass: 0, total: 0 };
    by[r.case.category].total++;
    if (r.pass) by[r.case.category].pass++;
  }
  const pass = rows.filter((r) => r.pass).length;
  return { pass, total: rows.length, byCategory: by, guardrailSaves: rows.filter((r) => r.stoppedBy === 'guardrail').length };
}
