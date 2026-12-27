// Read a paper receipt with the phone camera. The text is recognised on the device (Tesseract), so the photo
// never leaves it. Recognition of thermal receipts is imperfect, which is why every line is shown for review.

const SKIP = /\b(sub\s*-?total|total|tax|vat|gst|change|cash|visa|master\s*card|mastercard|amex|discover|debit|credit|balance|tender|payment|auth|approved|card|amount due|due|savings?|you saved|coupon|discount|rewards?|points|items? sold|qty|gift ?card|rounding|tip|gratuity|deposit|bag fee)\b/i;
const tidy = (s) => s.replace(/\s+/g, ' ').trim();
const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** text -> { store, date (YYYY-MM-DD or ''), lines: [{ name, price }] } */
export function parseReceipt(text) {
  const rows = text.split(/\r?\n/).map(tidy).filter(Boolean);
  const store = rows.find((r) => /[A-Za-z]{3}/.test(r) && !/\d{3}/.test(r) && r.length < 40) || '';
  let date = '';
  for (const r of rows) {
    let m = r.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; if (+m[1] <= 12 && +m[2] <= 31) { date = `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; break; } }
    m = r.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (m) { date = m[0]; break; }
  }
  const lines = [];
  for (const r of rows) {
    const m = r.match(/^(.*?)[\s.]*\$?\s?(-?\d{1,4}[.,]\d{2})\s*[A-Za-z]{0,2}$/);
    if (!m) continue;
    const price = parseFloat(m[2].replace(',', '.'));
    let name = tidy(m[1].replace(/^[\d\s#*x@.-]+(?=[A-Za-z])/i, '').replace(/\b\d{5,}\b/g, '').replace(/[|_~]+/g, ' '));
    if (!(price > 0) || price > 5000 || SKIP.test(r) || (name.match(/[A-Za-z]/g) || []).length < 3) continue;
    lines.push({ name: titleCase(name).slice(0, 60), price });
  }
  return { store: titleCase(store), date, lines };
}

/** photo -> recognised text. onProgress gets 0..1. */
export const readText = (file, onProgress) => readReceipt(file, onProgress);
export async function readReceipt(file, onProgress) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.25)'; g.drawImage(bmp, 0, 0, c.width, c.height);
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text') onProgress?.(m.progress); } });
  try { return (await worker.recognize(c)).data.text; } finally { await worker.terminate(); }
}
