import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/**
 * Parses .env text. Trailing spaces are removed first: Node reads an empty
 * setting followed by a space ("KEY= ") as if the next line were its value.
 */
export function parseSettings(text) {
  return parseEnv(text.replace(/[ \t]+$/gm, ''));
}

/** Loads a .env file. Variables that are already set win, as on a host. */
export function loadSettings(file) {
  if (!existsSync(file)) return;
  for (const [name, value] of Object.entries(parseSettings(readFileSync(file, 'utf8')))) {
    process.env[name] ??= value;
  }
}
