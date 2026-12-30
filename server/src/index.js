import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { createApp } from './app.js';
import { loadSettings } from './env.js';
import { claudeReviewer } from './reviewers/claude.js';
import { geminiReviewer } from './reviewers/gemini.js';
import { openRouterReviewer } from './reviewers/openrouter.js';

loadSettings(fileURLToPath(new URL('../../.env', import.meta.url)));
const env = process.env;

const list = (value) => {
  const items = value?.split(',').map((item) => item.trim()).filter(Boolean);
  return items?.length ? items : undefined;
};

/** Uses the first service that has a key. */
function chooseReviewer() {
  const claudeKey = env.ANTHROPIC_API_KEY?.trim();
  if (claudeKey) {
    return claudeReviewer({
      client: new Anthropic({ apiKey: claudeKey, timeout: 120_000, maxRetries: 1 }),
      model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-6',
    });
  }
  const geminiKey = env.GEMINI_API_KEY?.trim();
  if (geminiKey) return geminiReviewer({ apiKey: geminiKey, models: list(env.GEMINI_MODELS) });

  const openRouterKey = env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    return openRouterReviewer({ apiKey: openRouterKey, models: list(env.OPENROUTER_MODELS) });
  }
  return null;
}

const reviewer = chooseReviewer();
const port = Number(env.PORT) || 3001;

const app = createApp({
  reviewer,
  roastsPerHour: Number(env.ROASTS_PER_HOUR) || 10,
  trustProxy: Number(env.TRUST_PROXY) || 0,
});

app.listen(port, (error) => {
  if (error) throw error;
  const mode = reviewer ? `live, using ${reviewer.name}` : 'sample only, no API key';
  console.log(`UI Roast API on http://localhost:${port} (${mode})`);
});
