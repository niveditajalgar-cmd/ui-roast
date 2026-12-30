import { z } from 'zod';
import { PublicError } from '../errors.js';
import { parseCritique } from '../parse.js';
import { systemPrompt, userPrompt } from '../prompt.js';
import { CritiqueSchema } from '../schema.js';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

// Tried in order. The last one lets OpenRouter pick any free model that can
// read images, in case the named ones are busy or withdrawn.
export const FREE_MODELS = [
  'nvidia/nemotron-3.5-super-vl:free',
  'google/gemma-4-31b-it:free',
  'particle-ai/particle-1:free',
  'google/gemma-4-26b-a4b-it:free',
  'openrouter/free',
];

// Enforced by the models that support it.
const { $schema, ...schema } = z.toJSONSchema(CritiqueSchema);

function toPublic(status) {
  switch (status) {
    case 401:
    case 403:
      return new PublicError(502, "The server's API key was rejected. Check OPENROUTER_API_KEY.");
    case 402:
      return new PublicError(502, 'The OpenRouter account has a negative balance or needs credit for this model.');
    case 404:
      return new PublicError(
        502,
        'OpenRouter has no model available for this key. Check openrouter.ai/settings/privacy, or change OPENROUTER_MODELS.',
      );
    case 429:
      return new PublicError(503, 'The free AI model is busy or out of requests for today. Try again in a minute, or tomorrow.');
    case 504:
      return new PublicError(504, 'The AI service took too long or could not be reached. Try again.');
    case 502:
    case 503:
      return new PublicError(503, 'All the free AI models are overloaded right now. Try again in a few minutes.');
    default:
      return new PublicError(502, 'The AI service had a problem. Try again.');
  }
}

// Free models follow an example more reliably than a schema.
const EXAMPLE = JSON.stringify({
  isInterface: true,
  score: 55,
  verdict: 'One-line overall verdict',
  strength: 'One thing that works',
  issues: [
    {
      title: 'Short name of the problem',
      severity: 'high, medium or low',
      box: { x1: 120, y1: 80, x2: 460, y2: 190 },
      roast: 'The joke',
      why: 'Why it hurts users',
      fix: 'What to change',
      css: 'CSS snippet, or an empty string',
    },
  ],
});

/** We ask for 0 to 1000, but some models answer in fractions or pixels. */
function guessSpace(critique, image) {
  const values = critique.issues.flatMap(({ box }) => Object.values(box));
  const largest = Math.max(0, ...values);
  if (largest > 0 && largest <= 1) return { width: 1, height: 1 };
  if (largest > 1000) return image;
  return { width: 1000, height: 1000 };
}

// Problems that another model may not have. A bad key or a missing model
// policy would fail the same way every time, so those are not retried.
const worthRetrying = (status) => status === 408 || status === 429 || status >= 500;

export function openRouterReviewer({
  apiKey,
  models = FREE_MODELS,
  fetch = globalThis.fetch,
  attemptMs = 75_000,
  totalMs = 170_000,
}) {
  /** Asks one model. Returns { status, critique, detail }. */
  async function ask(model, messages, signal) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'UI Roast',
        },
        body: JSON.stringify({
          model,
          max_tokens: 16000,
          reasoning: { effort: 'low' }, // leaves room for the answer
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'critique', strict: true, schema },
          },
          messages,
        }),
      });
      const body = await res.json().catch(() => null);
      // OpenRouter can report a failure inside a 200 response.
      const failure = body?.error ?? body?.choices?.[0]?.error;
      if (!res.ok || failure) {
        return {
          status: res.ok ? Number(failure.code) || 500 : res.status,
          detail: failure?.message ?? 'no details',
        };
      }
      const choice = body?.choices?.[0];
      const answer = choice?.message?.content;
      const critique = parseCritique(answer);
      if (critique) return { status: 200, critique };
      const start = answer ? `starts with: ${String(answer).slice(0, 120)}` : 'it was empty';
      return {
        status: 200,
        detail: `unusable answer from ${body?.model} (ended: ${choice?.finish_reason}), ${start}`,
      };
    } catch (error) {
      return { status: 504, detail: error.message };
    }
  }

  return {
    name: 'OpenRouter',
    async review({ image, mediaType, width, height, doneness, signal }) {
      const messages = [
        {
          role: 'system',
          // Not every free model enforces the schema, so show the format here too.
          content: `${systemPrompt}\n\nReply with only a JSON object, in exactly this shape:\n${EXAMPLE}`,
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: userPrompt({
                doneness,
                boxes:
                  'positions from 0 to 1000, where x runs from the left edge (0) to the right edge (1000) and y from the top edge (0) to the bottom edge (1000)',
              }),
            },
            {
              type: 'image_url',
              image_url: { url: `data:${mediaType};base64,${image.toString('base64')}` },
            },
          ],
        },
      ];

      const deadline = AbortSignal.any([signal, AbortSignal.timeout(totalMs)]);
      let last;
      for (const model of models) {
        last = await ask(model, messages, AbortSignal.any([deadline, AbortSignal.timeout(attemptMs)]));
        signal.throwIfAborted(); // the visitor left or cancelled
        if (last.critique) break;
        console.error(`OpenRouter: ${model} failed (${last.status}): ${last.detail}`);
        // 400 and 404 can be specific to one model, so the next may still work.
        const modelSpecific = last.status === 200 || last.status === 400 || last.status === 404;
        if (deadline.aborted || !(modelSpecific || worthRetrying(last.status))) break;
      }
      if (last.status !== 200) throw toPublic(last.status);
      if (!last.critique) return { critique: null };
      return { critique: last.critique, space: guessSpace(last.critique, { width, height }) };
    },
  };
}
