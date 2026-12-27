// Colour helpers: hex <-> hsl, naming, and how well two colours sit together.

export function hexToHsl(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

export function shade(hex, amt) {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (v) => Math.max(0, Math.min(255, v + amt * 255));
  return rgbToHex(f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255));
}

// Neutrals go with everything. Navy, denim, olive and camel behave as neutrals in a wardrobe.
export function colorFamily(hex) {
  const { h, s, l } = hexToHsl(hex);
  if (l > 0.9 && s < 0.35) return 'white';
  if (l < 0.13) return 'black';
  if (s < 0.1) return l > 0.62 ? 'light grey' : 'grey';
  if (l > 0.78 && s < 0.5 && h > 20 && h < 70) return 'cream';
  if (h >= 18 && h < 50 && s < 0.6 && l > 0.38 && l <= 0.78) return l > 0.6 ? 'beige' : 'camel';
  if (h >= 10 && h < 45 && l <= 0.38) return 'brown';
  if (h >= 195 && h < 255 && l < 0.3) return 'navy';
  if (h >= 195 && h < 235 && s < 0.5) return 'denim';
  if (h >= 60 && h < 110 && s < 0.45 && l < 0.45) return 'olive';
  // Army green and khaki sit between yellow and green; when dark or dull they read as olive, never yellow.
  if (h >= 42 && h < 130 && l < 0.36 && s < 0.75) return 'olive';
  if (h >= 45 && h < 75 && s < 0.4 && l < 0.6) return 'olive';
  if (h < 12 || h >= 345) return l > 0.7 ? 'pink' : (l < 0.35 ? 'burgundy' : 'red');
  if (h < 40) return 'orange';
  if (h < 65) return 'yellow';
  if (h < 165) return 'green';
  if (h < 195) return 'teal';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return l < 0.35 ? 'burgundy' : 'pink';
}

const NEUTRALS = new Set(['white', 'black', 'grey', 'light grey', 'cream', 'beige', 'camel', 'brown', 'navy', 'denim', 'olive']);
// The colours people actually name their clothes by, for picking without a system colour picker.
export const PALETTE = [
  ['White', '#f7f5ef'], ['Cream', '#eadfc8'], ['Beige', '#d4c2a2'], ['Camel', '#b48a5c'], ['Brown', '#5a3a26'], ['Black', '#17171a'],
  ['Grey', '#8c8c8a'], ['Light grey', '#c9c9c6'], ['Navy', '#232a3d'], ['Denim', '#52749c'], ['Blue', '#3f6fc4'], ['Light blue', '#a9c0dc'],
  ['Army green', '#4b5236'], ['Green', '#2f6a45'], ['Sage', '#9aa68a'], ['Teal', '#2d7f86'], ['Red', '#c22f2f'], ['Burgundy', '#6a1f2c'],
  ['Pink', '#e7a9b6'], ['Rust', '#b4532f'], ['Orange', '#e07b2c'], ['Yellow', '#e3c13a'], ['Purple', '#7650a0'], ['Lilac', '#bba8d6'],
];

export const isNeutral = (hex) => NEUTRALS.has(colorFamily(hex));

// 0..1 — how well two colours pair, plus a short human reason.
export function pairScore(a, b) {
  const na = isNeutral(a), nb = isNeutral(b);
  const A = hexToHsl(a), B = hexToHsl(b);
  const contrast = Math.abs(A.l - B.l);
  if (na && nb) {
    const fa = colorFamily(a), fb = colorFamily(b);
    if (fa === fb) return { s: 0.78 + contrast * 0.2, why: 'tonal' };
    if ((fa === 'black' && fb === 'navy') || (fa === 'navy' && fb === 'black')) return { s: 0.5, why: 'close' };
    if ((fa === 'black' && fb === 'brown') || (fa === 'brown' && fb === 'black')) return { s: 0.55, why: 'close' };
    return { s: 0.8 + Math.min(contrast, 0.5) * 0.4, why: 'neutral' };
  }
  if (na || nb) return { s: 0.86 + Math.min(contrast, 0.4) * 0.2, why: 'anchor' };
  let d = Math.abs(A.h - B.h); if (d > 180) d = 360 - d;
  if (d < 20) return { s: 0.8, why: 'tonal' };
  if (d < 50) return { s: 0.72, why: 'analogous' };
  if (d > 150) return { s: 0.7, why: 'complementary' };
  return { s: 0.35, why: 'clash' };
}

// Dominant colour of the opaque pixels of an image (used after background removal).
export function dominantColor(imageData) {
  const { data } = imageData;
  const bins = new Map();
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 200) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const b = bins.get(key) || [0, 0, 0, 0];
    b[0] += data[i]; b[1] += data[i + 1]; b[2] += data[i + 2]; b[3]++;
    bins.set(key, b);
  }
  let best = null;
  for (const b of bins.values()) if (!best || b[3] > best[3]) best = b;
  if (!best) return '#888888';
  return rgbToHex(best[0] / best[3], best[1] / best[3], best[2] / best[3]);
}
