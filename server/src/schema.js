import { z } from 'zod';

// What we ask the model to return. Each reviewer decides the units for boxes.
export const CritiqueSchema = z.object({
  isInterface: z.boolean().describe('False if the image is not a website, app or other UI'),
  score: z.number().describe('Design quality from 0 to 100'),
  verdict: z.string().describe('One-line overall verdict, at most 12 words'),
  strength: z.string().describe('One specific thing the design does well, one sentence'),
  issues: z.array(
    z.object({
      title: z.string().describe('The problem in plain words, at most 7 words'),
      severity: z.enum(['high', 'medium', 'low']),
      box: z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }),
      roast: z.string().describe('The joke about this problem, one or two sentences'),
      why: z.string().describe('Why it hurts the people using it, one sentence'),
      fix: z.string().describe('A concrete fix, one or two sentences'),
      css: z.string().describe('A short CSS snippet for the fix, or an empty string'),
    }),
  ),
});

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const round = (n) => Math.round(n * 100) / 100;
const RANK = { high: 0, medium: 1, low: 2 };

/** Converts boxes to percentages of `space`, drops unusable ones and sorts by severity. */
export function toClientResult(critique, { width, height }) {
  const issues = critique.issues
    .map((issue) => {
      const { x1, y1, x2, y2 } = issue.box;
      const left = clamp(Math.min(x1, x2), 0, width);
      const right = clamp(Math.max(x1, x2), 0, width);
      const top = clamp(Math.min(y1, y2), 0, height);
      const bottom = clamp(Math.max(y1, y2), 0, height);
      return {
        ...issue,
        box: {
          x: round((left / width) * 100),
          y: round((top / height) * 100),
          w: round(((right - left) / width) * 100),
          h: round(((bottom - top) / height) * 100),
        },
      };
    })
    .filter((issue) => issue.box.w > 0 && issue.box.h > 0)
    .sort((a, b) => RANK[a.severity] - RANK[b.severity])
    .slice(0, 8);

  return {
    score: clamp(Math.round(critique.score), 0, 100),
    verdict: critique.verdict,
    strength: critique.strength,
    issues,
  };
}
