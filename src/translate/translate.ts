// Stage 3: plain English -> one custom rule, with a language model as a
// TRANSLATOR ONLY. The model never schedules anything and never touches the
// solver. The pipeline is:
//
//   your sentence -> model fills in ONE template (strict JSON format)
//                 -> validateRule() checks it (the guardrail)
//                 -> describeRule() reads it back in plain English
//                 -> YOU confirm -> it becomes a rule -> the solver obeys it
//                 -> the checker confirms the plan keeps it
//
// Nothing is trained, and nothing the model writes is stored or reused.

import { Scenario } from '../model/scenario';
import { TEMPLATES, CustomRule, validateRule, describeRule } from '../model/custom';

export const MAX_INPUT_CHARS = 300;

// What a model caller returns. Kept tiny so tests can use a fake model.
export type ModelReply = { json: unknown } | { refused: string } | { error: string };
export type ModelCall = (system: string, userText: string) => Promise<ModelReply>;

export type TranslateResult =
  | { status: 'ok'; rule: CustomRule; readBack: string; raw: unknown }
  | { status: 'cannot'; note: string; raw: unknown }      // the model says no template fits
  | { status: 'rejected'; errors: string[]; raw: unknown } // the guardrail said no
  | { status: 'refused' | 'error'; note: string };

// Every field any template uses. The model must fill every one, using null
// for fields the chosen template doesn't need, so the format is fixed.
const FIELD_NAMES = [...new Set(TEMPLATES.flatMap((t) => t.fields.map((f) => f.name)))];

export function outputSchema(sc: Scenario) {
  const props: Record<string, unknown> = {
    kind: { type: 'string', enum: [...TEMPLATES.map((t) => t.kind), 'none'] },
    note: { type: 'string', description: 'If kind is "none": one short sentence saying why no template fits. Otherwise "".' },
  };
  for (const name of FIELD_NAMES) {
    const types = TEMPLATES.flatMap((t) => t.fields.filter((f) => f.name === name).map((f) => f.type));
    if (types[0] === 'person') props[name] = { anyOf: [{ type: 'string', enum: sc.crew.map((c) => c.name) }, { type: 'null' }] };
    else if (types[0] === 'task') props[name] = { anyOf: [{ type: 'string', enum: sc.tasks.map((t) => t.id) }, { type: 'null' }] };
    else props[name] = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
  }
  return { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false };
}

export function systemPrompt(sc: Scenario): string {
  const templates = TEMPLATES.map((t) => `- ${t.kind}: ${t.title}. Fields: ${t.fields.map((f) => `${f.name} (${f.type})`).join(', ')}.`).join('\n');
  return [
    'You translate one scheduling wish for a moon-base crew timetable into exactly one rule template.',
    'You only translate. Do not plan, explain or add rules the sentence does not ask for.',
    '',
    'Templates:',
    templates,
    '',
    `Crew: ${sc.crew.map((c) => c.name).join(', ')}.`,
    `Task ids: ${sc.tasks.map((t) => `${t.id} (${t.name})`).join(', ')}.`,
    `Days are numbered 1 to ${sc.days}. Hours are 0 to 24 on a 24-hour clock ("after 8pm" means from 20).`,
    'For no_work_between, "from" is the first hour off and "to" is the hour work may start again; it may wrap past midnight (from 22 to 6).',
    'Fill every field. Use null for fields the chosen template does not use.',
    'If the wish needs something no template can express, or names someone not in the crew, use kind "none" and say why in "note". Never guess.',
  ].join('\n');
}

// Turn the model's flat answer into the rule format: keep only the chosen
// template's fields, drop nulls. Then the guardrail decides.
export async function translate(text: string, sc: Scenario, call: ModelCall): Promise<TranslateResult> {
  const clean = text.trim();
  if (!clean) return { status: 'error', note: 'Type a rule first.' };
  if (clean.length > MAX_INPUT_CHARS) return { status: 'error', note: `Keep it under ${MAX_INPUT_CHARS} characters: one rule at a time.` };
  const reply = await call(systemPrompt(sc), clean);
  if ('refused' in reply) return { status: 'refused', note: reply.refused };
  if ('error' in reply) return { status: 'error', note: reply.error };
  const raw = reply.json;
  if (typeof raw !== 'object' || raw === null) return { status: 'rejected', errors: ['The model did not return a JSON object.'], raw };
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'none') return { status: 'cannot', note: String(obj.note || 'No template fits this wish.'), raw };
  const template = TEMPLATES.find((t) => t.kind === obj.kind);
  const picked: Record<string, unknown> = { kind: obj.kind };
  for (const f of template?.fields ?? []) if (obj[f.name] !== null && obj[f.name] !== undefined) picked[f.name] = obj[f.name];
  const v = validateRule(picked, sc);
  if (!v.ok) return { status: 'rejected', errors: v.errors, raw };
  return { status: 'ok', rule: v.rule, readBack: describeRule(v.rule), raw };
}
