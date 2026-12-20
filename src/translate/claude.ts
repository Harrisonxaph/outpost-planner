// The real model caller: Claude, called straight from your browser with your
// own API key. The key lives only in this page's memory: it is never saved,
// and it is sent only to Anthropic's API.
import Anthropic from '@anthropic-ai/sdk';
import type { ModelCall } from './translate';
import { outputSchema } from './translate';
import type { Scenario } from '../model/scenario';

export const MODEL = 'claude-opus-5-5';

export function claudeCaller(apiKey: string, sc: Scenario): ModelCall {
  // dangerouslyAllowBrowser: the SDK warns because a key in a web page can be
  // stolen if the page is shared. Here the key is yours, typed in each visit,
  // and never leaves your phone except to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  return async (system, userText) => {
    try {
      const res = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        system,
        messages: [{ role: 'user', content: userText }],
        // Structured output: the reply must match this JSON schema exactly.
        // Effort "low": a short translation doesn't need deep thinking.
        output_config: { effort: 'low', format: { type: 'json_schema', schema: outputSchema(sc) } },
        // If a safety check declines on this model, the API may retry on a fallback model.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
      if (res.stop_reason === 'refusal') return { refused: 'The model declined to translate this.' };
      if (res.stop_reason === 'max_tokens') return { error: 'The reply was cut off. Try a shorter rule.' };
      const text = res.content.find((b) => b.type === 'text');
      if (!text || text.type !== 'text') return { error: 'The model sent no answer.' };
      return { json: JSON.parse(text.text) };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return { error: 'That API key was not accepted.' };
      if (e instanceof Anthropic.RateLimitError) return { error: 'Too many requests. Wait a minute and try again.' };
      if (e instanceof Anthropic.APIConnectionError) return { error: 'No connection to the API. Translation needs internet; the solver does not.' };
      if (e instanceof Anthropic.APIError) return { error: `The API returned an error (${e.status ?? 'unknown'}).` };
      if (e instanceof SyntaxError) return { error: 'The model returned text that is not valid JSON.' };
      throw e;
    }
  };
}
