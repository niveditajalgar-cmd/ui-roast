// Limits of the vision model. Staying inside them means the coordinates it
// returns match the image we display. One visual token covers 28 x 28 pixels.
const PATCH = 28;
const MAX_EDGE = 2576;
const MAX_TOKENS = 4784;

function fits(width, height) {
  const cols = Math.ceil(width / PATCH);
  const rows = Math.ceil(height / PATCH);
  return Math.max(cols, rows) * PATCH <= MAX_EDGE && cols * rows <= MAX_TOKENS;
}

export function fitSize(width, height) {
  let scale = 1;
  let size = { width, height };
  while (!fits(size.width, size.height)) {
    scale *= 0.99;
    size = {
      width: Math.max(1, Math.floor(width * scale)),
      height: Math.max(1, Math.floor(height * scale)),
    };
  }
  return size;
}

/** Shrinks a screenshot in the browser and returns a JPEG. */
export async function prepareImage(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    throw new Error('Use a PNG, JPEG or WebP image.');
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image couldn't be opened. Try exporting it again.");
  }
  const { width, height } = fitSize(bitmap.width, bitmap.height);
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // JPEG has no transparency
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error("That image couldn't be prepared. Try a smaller one.");
  return blob;
}

/** Asks the server whether it can review uploads, and which service it uses. */
export async function getStatus() {
  // In development the page can load before the server is ready, so ask again.
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch('./api/health');
      if (res.ok) return await res.json();
      if (res.status < 500) break; // static hosting, no server
    } catch {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { live: false };
}

export async function requestRoast(blob, doneness, signal) {
  const form = new FormData();
  form.append('doneness', doneness);
  form.append('screenshot', blob, 'screenshot.jpg');
  let res;
  try {
    res = await fetch('./api/roast', { method: 'POST', body: form, signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error("The server couldn't be reached. Check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error(body?.error ?? 'The critique failed. Try again.');
  return body;
}

export const SEVERITY = { high: 'Fix first', medium: 'Fix soon', low: 'Polish' };

export function toMarkdown({ score, verdict, strength, issues }) {
  const items = issues.map((issue, i) => {
    const css = issue.css ? `\n\n\`\`\`css\n${issue.css}\n\`\`\`` : '';
    return `### ${i + 1}. ${issue.title} (${SEVERITY[issue.severity].toLowerCase()})\n\n> ${issue.roast}\n\n${issue.why}\n\n**Fix:** ${issue.fix}${css}`;
  });
  return [`## Design critique: ${score}/100`, verdict, `**Keep:** ${strength}`, ...items].join('\n\n');
}
