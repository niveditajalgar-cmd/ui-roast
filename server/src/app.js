import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { imageSize } from 'image-size';
import { DONENESS } from './prompt.js';
import { PublicError } from './errors.js';
import { roast } from './roast.js';

const MEDIA_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MAX_BYTES = 6 * 1024 * 1024;
// The client resizes to this. Larger images would be scaled by the API,
// and the returned coordinates would no longer line up.
const MAX_EDGE = 2576;

const distDir = fileURLToPath(new URL('../../client/dist', import.meta.url));

function readImage(file) {
  if (!file) throw new PublicError(400, 'No screenshot was attached. Choose one and try again.');
  let size;
  try {
    // Reads the actual bytes. The uploaded file name and type can't be trusted.
    size = imageSize(file.buffer);
  } catch {
    size = {};
  }
  const mediaType = MEDIA_TYPES[size.type];
  if (!mediaType || !size.width || !size.height) {
    throw new PublicError(415, 'That file is not a PNG, JPEG or WebP image.');
  }
  if (Math.max(size.width, size.height) > MAX_EDGE) {
    throw new PublicError(413, `Images can be at most ${MAX_EDGE} pixels on each side.`);
  }
  return { image: file.buffer, mediaType, width: size.width, height: size.height };
}

/** `reviewer` is one of the services in ./reviewers, or null to run with the sample only. */
export function createApp({ reviewer, roastsPerHour = 10, trustProxy = 0 }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  const upload = multer({
    storage: multer.memoryStorage(), // screenshots are never written to disk
    limits: { fileSize: MAX_BYTES, files: 1, fields: 2 },
  });
  const limiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: roastsPerHour,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "You've used this hour's roasts. Try again later." },
  });

  app.get('/api/health', (_req, res) => res.json({ live: Boolean(reviewer), reviewer: reviewer?.name ?? null }));

  app.post(
    '/api/roast',
    (_req, _res, next) =>
      next(reviewer ? undefined : new PublicError(503, 'This server has no API key, so only the sample is available.')),
    limiter,
    upload.single('screenshot'),
    async (req, res) => {
      const input = readImage(req.file);
      const doneness = DONENESS.includes(req.body.doneness) ? req.body.doneness : 'medium';

      // Stop paying for a critique nobody is waiting for.
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) abort.abort();
      });
      res.json(await roast(reviewer, { ...input, doneness, signal: abort.signal }));
    },
  );

  app.use('/api', (_req, _res, next) => next(new PublicError(404, 'Not found.')));
  if (existsSync(distDir)) app.use(express.static(distDir));

  app.use((err, _req, res, _next) => {
    if (res.headersSent || res.destroyed) return;
    if (err instanceof PublicError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res
        .status(tooBig ? 413 : 400)
        .json({ error: tooBig ? 'That image is over 6 MB. Use a smaller one.' : 'That upload was not valid.' });
    }
    console.error(err);
    res.status(500).json({ error: 'The critique failed. Try again.' });
  });

  return app;
}
