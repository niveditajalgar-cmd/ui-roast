import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { PublicError } from '../errors.js';
import { systemPrompt, userPrompt } from '../prompt.js';
import { CritiqueSchema } from '../schema.js';

function toPublic(error) {
  if (error.status === 401 || error.status === 403) {
    return new PublicError(502, "The server's API key was rejected. Check ANTHROPIC_API_KEY.");
  }
  if (error.status === 429 || error.status === 529) {
    return new PublicError(503, 'The reviewer is busy. Try again in a minute.');
  }
  return error;
}

/** `client` is an Anthropic SDK client. */
export function claudeReviewer({ client, model }) {
  return {
    name: 'Claude',
    async review({ image, mediaType, width, height, doneness, signal }) {
      // Claude is most accurate with pixel positions.
      const space = { width, height };
      let message;
      try {
        message = await client.messages.parse(
          {
            model,
            max_tokens: 16000,
            system: systemPrompt,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'image',
                    source: { type: 'base64', media_type: mediaType, data: image.toString('base64') },
                  },
                  {
                    type: 'text',
                    text: userPrompt({
                      doneness,
                      boxes: `pixel coordinates. The image is ${width} pixels wide and ${height} pixels tall`,
                    }),
                  },
                ],
              },
            ],
            output_config: { format: zodOutputFormat(CritiqueSchema) },
          },
          { signal },
        );
      } catch (error) {
        console.error(error);
        throw toPublic(error);
      }
      if (message.stop_reason === 'refusal') {
        throw new PublicError(422, 'The reviewer declined this image. Try a different screenshot.');
      }
      return { critique: message.parsed_output, space };
    },
  };
}
