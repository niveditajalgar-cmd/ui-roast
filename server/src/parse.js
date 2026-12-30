// Reads critiques from models that don't always follow the format exactly.
import { CritiqueSchema } from './schema.js';

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function toSeverity(value) {
  const word = text(value).toLowerCase();
  if (/high|critical|severe|major/.test(word)) return 'high';
  if (/low|minor|trivial/.test(word)) return 'low';
  return 'medium';
}

/** Accepts { x1, y1, x2, y2 } or [x1, y1, x2, y2], with numbers or numeric strings. */
export function toBox(value) {
  const list = Array.isArray(value) ? value : [value?.x1, value?.y1, value?.x2, value?.y2];
  const [x1, y1, x2, y2] = list.map((n) => (n === null || n === '' ? NaN : Number(n)));
  return [x1, y1, x2, y2].every(Number.isFinite) ? { x1, y1, x2, y2 } : null;
}

/** Finds the JSON object in an answer that may include prose or a code fence. */
function findJson(answer) {
  const end = answer.lastIndexOf('}') + 1;
  for (let i = answer.indexOf('{'); i !== -1 && i < end; i = answer.indexOf('{', i + 1)) {
    try {
      const value = JSON.parse(answer.slice(i, end));
      if (value && 'issues' in value) return value;
    } catch {
      // Not the start of the critique. Try the next brace.
    }
  }
  return null;
}

/**
 * Reads a critique, repairing small format mistakes. Problems without the
 * essentials are dropped, never invented. Returns null if nothing is usable.
 */
export function parseCritique(answer, readBox = (issue) => toBox(issue?.box)) {
  const raw = findJson(text(answer));
  if (!raw || !Array.isArray(raw.issues)) return null;

  const issues = raw.issues
    .map((issue) => ({
      title: text(issue?.title),
      severity: toSeverity(issue?.severity),
      box: readBox(issue),
      roast: text(issue?.roast),
      why: text(issue?.why),
      fix: text(issue?.fix),
      css: text(issue?.css),
    }))
    .filter((issue) => issue.title && issue.box && issue.fix);
  if (raw.issues.length > 0 && issues.length === 0) return null;

  const critique = {
    isInterface: raw.isInterface !== false && raw.isInterface !== 'false',
    score: raw.score === null || raw.score === '' ? NaN : Number.parseFloat(raw.score),
    verdict: text(raw.verdict),
    strength: text(raw.strength),
    issues,
  };
  if (critique.isInterface && !critique.verdict) return null;
  return CritiqueSchema.safeParse(critique).data ?? null;
}
