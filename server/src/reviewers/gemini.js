import { z } from 'zod';
import { PublicError } from '../errors.js';
import { parseCritique, toBox } from '../parse.js';
import { systemPrompt, userPrompt } from '../prompt.js';
import { CritiqueSchema } from '../schema.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Tried in order. Flash-Lite comes first because it is the fastest and has
// the largest free allowance. Each model has its own daily limit.
export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];

// Gemini is trained to give boxes as [top, left, bottom, right] from 0 to 1000.
const issueShape = CritiqueSchema.shape.issues.element
  .omit({ box: true })
  .extend({ box_2d: z.array(z.number()).describe('[ymin, xmin, ymax, xmax] from 0 to 1000') });
const { $schema, ...schema } = z.toJSONSchema(
  CritiqueSchema.extend({ issues: z.array(issueShape) }),
);

function readBox(issue) {
  if (!Array.isArray(issue?.box_2d)) return null;
  const [y1, x1, y2, x2] = issue.box_2d;
  return toBox([x1, y1, x2, y2]);
}

function toPublic(status) {
  switch (status) {
    case 401:
    case 403:
      return new PublicError(502, "The server's API key was rejected. Check GEMINI_API_KEY.");
    case 429:
      return new PublicError(503, 'The free Gemini limit was reached. Wait a minute, or try again tomorrow.');
    case 503:
      return new PublicError(503, 'Gemini is overloaded right now. Try again in a minute.');
    case 504:
      return new PublicError(504, 'Gemini took too long or could not be reached. Try again.');
    default:
      return new PublicError(502, 'Gemini had a problem. Try again.');
  }
}

export function geminiReviewer({
  apiKey,
  models = GEMINI_MODELS,
  fetch = globalThis.fetch,
  attemptMs = 45_000,
}) {
  async function send(model, request, signal) {
    try {
      const res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        signal,
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      const body = await res.json().catch(() => null);
      if (res.ok) return { status: 200, body };
      const detail = body?.error?.message ?? 'no details';
      // Gemini reports an invalid key as 400.
      const badKey = res.status === 400 && /api key/i.test(detail);
      return { status: badKey ? 401 : res.status, detail };
    } catch (error) {
      return { status: 504, detail: error.message };
    }
  }

  return {
    name: 'Gemini',
    async review({ image, mediaType, doneness, signal }) {
      const prompt = userPrompt({
        doneness,
        boxes: 'box_2d: [ymin, xmin, ymax, xmax], normalized to 0-1000',
      });
      const request = (generationConfig) => ({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: mediaType, data: image.toString('base64') } },
              { text: `${prompt}\n\nReply with JSON that matches this schema:\n${JSON.stringify(schema)}` },
            ],
          },
        ],
        generationConfig,
      });
      const strict = request({ responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } } });
      const simple = request({ responseMimeType: 'application/json' });

      let status;
      for (const model of models) {
        const timed = AbortSignal.any([signal, AbortSignal.timeout(attemptMs)]);
        let result = await send(model, strict, timed);
        if (result.status === 400) {
          console.error(`Gemini: ${model} refused the schema: ${result.detail}`);
          result = await send(model, simple, timed);
        }
        signal.throwIfAborted(); // the visitor left or cancelled
        status = result.status;

        if (status === 200) {
          const candidate = result.body?.candidates?.[0];
          if (result.body?.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY') {
            throw new PublicError(422, 'The reviewer declined this image. Try a different screenshot.');
          }
          const answer = (candidate?.content?.parts ?? [])
            .filter((part) => !part.thought)
            .map((part) => part.text ?? '')
            .join('');
          const critique = parseCritique(answer, readBox);
          if (critique) return { critique, space: { width: 1000, height: 1000 } };
          result.detail = `unusable answer (ended: ${candidate?.finishReason}), starts with: ${answer.slice(0, 120)}`;
        }
        console.error(`Gemini: ${model} failed (${status}): ${result.detail}`);
        if (status === 401 || status === 403) break; // the next model would fail too
      }
      if (status !== 200) throw toPublic(status);
      return { critique: null };
    },
  };
}
