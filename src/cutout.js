// Turn a phone photo into a clean cut-out. Runs entirely on the device; the photo never leaves it.
import { dominantColor } from './color.js';

const MAX = 900;

async function toCanvas(src) {
  const bmp = await createImageBitmap(src, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(src));
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

// Crop to the visible pixels so every piece fills its slot on the flat lay.
function trim(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width: w, height: h } = canvas;
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0 || y1 <= y0) return canvas;
  const pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0; out.height = y1 - y0;
  out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

const hasAlpha = (canvas) => {
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data;
  let clear = 0; for (let i = 3; i < d.length; i += 400) if (d[i] < 20) clear++;
  return clear > d.length / 400 * 0.08;
};

const blobOf = (canvas, type = 'image/png', q) => new Promise((r) => canvas.toBlob(r, type, q));

let lib;
/**
 * file -> { blob, color, cut }
 * cut=false means background removal was unavailable and the original photo is kept.
 */
export async function processPhoto(file, onProgress) {
  let canvas = await toCanvas(file);
  let cut = hasAlpha(canvas); // already a cut-out (e.g. an iOS "lifted subject" sticker)
  if (!cut) {
    try {
      lib ||= await import('@imgly/background-removal');
      const input = await blobOf(canvas, 'image/jpeg', 0.92);
      const out = await lib.removeBackground(input, {
        model: 'isnet_quint8',
        ...(import.meta.env.VITE_BG_ASSETS ? { publicPath: import.meta.env.VITE_BG_ASSETS } : {}),
        progress: (key, cur, total) => onProgress?.(key.startsWith('fetch') ? `Getting the cut-out tool ready ${Math.round((cur / total) * 100)}%` : 'Cutting out'),
      });
      canvas = await toCanvas(out);
      cut = true;
    } catch (e) {
      console.warn('Background removal unavailable, keeping the original photo', e);
    }
  }
  if (cut) {
    // Faint leftovers of the background would stretch the crop and show as haze, so drop them.
    const c2 = canvas.getContext('2d', { willReadFrequently: true }), px = c2.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < px.data.length; i += 4) if (px.data[i] < 110) px.data[i] = 0;
    c2.putImageData(px, 0, 0);
    canvas = trim(canvas);
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // With no cut-out the edges are background, so read the colour from the middle of the frame.
  const m = cut ? 0 : 0.3, { width: w, height: h } = canvas;
  const color = dominantColor(ctx.getImageData(w * m, h * m, w * (1 - 2 * m), h * (1 - 2 * m)));
  return { blob: await blobOf(canvas, cut ? 'image/png' : 'image/jpeg', 0.85), color, cut };
}
