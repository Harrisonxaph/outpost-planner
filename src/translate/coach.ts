// Optional feedback on your explain-back answers in Training mode.
// Claude reads your answer next to the mission's key points and replies in a
// few plain sentences. Nothing is stored, and nothing is used to train
// anything: the reply is shown once and forgotten when you close the page.
import Anthropic from '@anthropic-ai/sdk';
import { MODEL } from './claude';

export interface CoachInput { mission: string; question: string; keyPoints: string[]; answer: string }

const SYSTEM = [
  'You are a patient tutor for a learner studying constraint solving and AI engineering through a moon-base timetable app.',
  'You get one explain-back question, the key points a good answer covers, and the learner’s answer.',
  'Reply in plain British English, at most 120 words, no headings.',
  'First say which key points the answer covers. Then name at most two that are missing or wrong, and say each one in one simple sentence.',
  'Do not invent facts about the app beyond the key points. Do not give a new lesson. End with one short question that would help them think further.',
].join('\n');

export async function coachFeedback(apiKey: string, x: CoachInput): Promise<string> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const user = `Mission: ${x.mission}\nQuestion: ${x.question}\nKey points:\n${x.keyPoints.map((k) => `- ${k}`).join('\n')}\n\nLearner's answer:\n${x.answer}`;
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low' },
      // If a safety check declines on this model, the API may retry on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (res.stop_reason === 'refusal') return 'The model declined to give feedback on this answer.';
    const text = res.content.filter((b) => b.type === 'text').map((b) => (b.type === 'text' ? b.text : '')).join('\n').trim();
    if (!text) return 'The model sent no feedback.';
    return res.stop_reason === 'max_tokens' ? `${text} …(cut off)` : text;
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return 'That API key was not accepted.';
    if (e instanceof Anthropic.RateLimitError) return 'Too many requests. Wait a minute and try again.';
    if (e instanceof Anthropic.APIConnectionError) return 'No connection to the API. Feedback needs internet; the missions do not.';
    if (e instanceof Anthropic.APIError) return `The API returned an error (${e.status ?? 'unknown'}).`;
    throw e;
  }
}
