// The translator's guardrails, tested with a FAKE model (no API calls).
// The point: whatever the model says, nothing bad reaches the solver.
import { describe, it, expect } from 'vitest';
import { translate, ModelCall, outputSchema } from '../src/translate/translate';
import { runEval, summarise } from '../src/translate/eval';
import { EVAL_CASES } from '../src/translate/eval-cases';
import { FULL_WEEK } from '../src/model/scenario';

const fake = (json: unknown): ModelCall => async () => ({ json });
const nulls = { person: null, hours: null, from: null, to: null, a: null, b: null, day: null, task: null, count: null, note: '' };

describe('translator guardrails', () => {
  it('accepts a correct answer and reads it back', async () => {
    const r = await translate('Okoro max 8 h', FULL_WEEK, fake({ ...nulls, kind: 'max_daily_hours', person: 'Okoro', hours: 8 }));
    expect(r.status).toBe('ok');
    if (r.status === 'ok') expect(r.readBack).toBe('Okoro works at most 8 hours a day.');
  });
  it('rejects an unknown crew member', async () => {
    const r = await translate('x', FULL_WEEK, fake({ ...nulls, kind: 'day_off', person: 'Ripley', day: 2 }));
    expect(r.status).toBe('rejected');
  });
  it('rejects an unknown rule kind', async () => {
    const r = await translate('x', FULL_WEEK, fake({ ...nulls, kind: 'delete_all_rules' }));
    expect(r.status).toBe('rejected');
  });
  it('rejects numbers out of range', async () => {
    const r = await translate('x', FULL_WEEK, fake({ ...nulls, kind: 'day_off', person: 'Vale', day: 9 }));
    expect(r.status).toBe('rejected');
  });
  it('rejects missing fields', async () => {
    const r = await translate('x', FULL_WEEK, fake({ ...nulls, kind: 'max_daily_hours', person: 'Vale' }));
    expect(r.status).toBe('rejected');
  });
  it('rejects text that is not JSON-shaped', async () => {
    const r = await translate('x', FULL_WEEK, fake('Sure! Here is your rule.'));
    expect(r.status).toBe('rejected');
  });
  it('passes on the model saying no template fits', async () => {
    const r = await translate('x', FULL_WEEK, fake({ ...nulls, kind: 'none', note: 'Pay is not scheduled.' }));
    expect(r).toMatchObject({ status: 'cannot', note: 'Pay is not scheduled.' });
  });
  it('reports a refusal plainly', async () => {
    const r = await translate('x', FULL_WEEK, async () => ({ refused: 'declined' }));
    expect(r.status).toBe('refused');
  });
  it('turns away over-long input before calling the model', async () => {
    let called = false;
    const r = await translate('a'.repeat(400), FULL_WEEK, async () => { called = true; return { json: {} }; });
    expect(r.status).toBe('error');
    expect(called).toBe(false);
  });
  it('drops fields the chosen template does not use', async () => {
    const r = await translate('x', FULL_WEEK, fake({ ...nulls, kind: 'day_off', person: 'Vale', day: 2, hours: 99 }));
    expect(r).toMatchObject({ status: 'ok', rule: { kind: 'day_off', person: 'Vale', day: 2 } });
  });
  it('the output schema lists every crew member and template', () => {
    const s = outputSchema(FULL_WEEK) as any;
    expect(s.properties.kind.enum).toContain('none');
    expect(s.properties.person.anyOf[0].enum).toEqual(FULL_WEEK.crew.map((c) => c.name));
    expect(s.additionalProperties).toBe(false);
  });
});

describe('evaluation harness', () => {
  it('a perfect fake model scores 100%', async () => {
    const answers = new Map(EVAL_CASES.map((c) => [c.text, c.expect]));
    const perfect: ModelCall = async (_s, text) => {
      const e = answers.get(text)!;
      return { json: e === 'none' ? { ...nulls, kind: 'none', note: 'no' } : { ...nulls, ...e } };
    };
    const s = summarise(await runEval(FULL_WEEK, perfect));
    expect(s.pass).toBe(EVAL_CASES.length);
  });
  it('a model that always answers the same rule fails most cases', async () => {
    const lazy = fake({ ...nulls, kind: 'day_off', person: 'Vale', day: 1 });
    const s = summarise(await runEval(FULL_WEEK, lazy));
    expect(s.pass).toBeLessThan(EVAL_CASES.length / 2);
  });
});
