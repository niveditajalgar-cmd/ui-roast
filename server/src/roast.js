import { PublicError } from './errors.js';
import { toClientResult } from './schema.js';

/** Runs a review and turns the raw critique into what the page needs. */
export async function roast(reviewer, input) {
  const { critique, space } = await reviewer.review(input);
  if (!critique) {
    throw new PublicError(502, 'The critique came back incomplete. Try again.');
  }
  if (!critique.isInterface) {
    throw new PublicError(422, "That doesn't look like a website or app. Upload a screenshot of one.");
  }
  return toClientResult(critique, space);
}
