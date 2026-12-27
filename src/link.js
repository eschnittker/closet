// Add a piece from a shop link. A web page cannot read another site directly, so two public relays help:
// Microlink reads the product page's title and lead photo, and images.weserv.nl passes the photo through
// so it can be saved and cut out on the device. Only the product link is sent to them, nothing about you.
// If either is unavailable the link is still saved, with a name worked out from the address itself.

import { findComposition } from './fiber.js';

const tidy = (s) => s.replace(/\s+/g, ' ').trim();
const title = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());

// "https://christydawn.com/products/the-brynne-dress-midnight" -> { brand: "Christydawn", name: "The Brynne Dress Midnight" }
export function fromAddress(link) {
  const u = new URL(link);
  const host = u.hostname.replace(/^(www|shop|store|m)\./, '').split('.')[0];
  const slug = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_+]+/g, ' ');
  return { brand: title(host), name: /[a-z]{3}/i.test(slug) ? title(tidy(slug.replace(/\b[a-z]*\d{4,}[a-z\d]*\b/gi, ''))) : '' };
}

// Shop page titles end in the shop's name: "The Brynne Dress | Midnight Picnic – Christy Dawn"
export function cleanTitle(t, brand) {
  let parts = tidy(t || '').split(/\s+[|–—·•]\s+|\s+-\s+/).map(tidy).filter(Boolean);
  const b = (brand || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (parts.length > 1) parts = parts.filter((p) => { const q = p.toLowerCase().replace(/[^a-z0-9]/g, ''); return !(b && (q === b || q.includes(b) && q.length < b.length + 12)) && !/^(buy|shop|official|home)\b/i.test(p); });
  return tidy((parts[0] || t || '').replace(/^(buy|shop)\s+/i, '')).slice(0, 80);
}

export function normalise(input) {
  let s = tidy(input || '');
  const m = s.match(/https?:\/\/\S+/i); if (m) s = m[0];
  else if (/^[\w-]+(\.[\w-]+)+\//.test(s)) s = 'https://' + s;
  const u = new URL(s);
  if (!/^https?:$/.test(u.protocol)) throw new Error('That is not a web link.');
  // Tracking tags are not part of the product.
  [...u.searchParams.keys()].filter((k) => /^(utm_|fbclid|gclid|mc_|ref$|srsltid|_pos|_sid|_ss|pr_)/i.test(k)).forEach((k) => u.searchParams.delete(k));
  u.hash = '';
  return u.toString();
}

// Most independent shops run on Shopify, which publishes each product's name, price and every photo at
// <product address>.js and allows any page to read it. That needs no relay at all.
async function fromShop(link) {
  const u = new URL(link), m = u.pathname.match(/\/products\/([^/?#]+)/);
  if (!m) return null;
  const r = await fetch(`${u.origin}/products/${m[1].replace(/\.js(on)?$/, '')}.js`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) return null;
  const j = await r.json();
  if (!j?.title) return null;
  const abs = (x) => (x.startsWith('//') ? 'https:' + x : x);
  // Some shops put an internal code in the vendor field; a real brand name has no digits and is longer.
  const vendor = tidy(j.vendor || '');
  const brand = vendor && !/\d/.test(vendor) && vendor.length > 2 ? vendor : fromAddress(link).brand;
  // "The Natasha Dress | Summer Bounty": the part after the bar is the colourway.
  const parts = tidy(j.title).split(/\s+[|–—]\s+/);
  const colorName = parts.length === 2 && parts[1].length < 40 ? parts[1] : '';
  const fiber = findComposition(j.description || '');
  return { link, brand, name: cleanTitle(j.title, brand), colorName, fiber, images: (j.images || []).slice(0, 12).map(abs), listPrice: j.price ? Math.round(j.price) / 100 : null, via: 'shop' };
}

/** link -> { link, name, brand, images: [url], listPrice?, via: 'shop' | 'reader' | 'address' } */
export async function lookUp(input) {
  const link = normalise(input);
  const guess = fromAddress(link);
  try { const shop = await fromShop(link); if (shop) return shop; } catch {}
  try {
    const r = await fetch('https://api.microlink.io/?url=' + encodeURIComponent(link), { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (j.status !== 'success') throw new Error(j.message || 'no data');
    const d = j.data || {};
    const brand = /\./.test(d.publisher || '') ? guess.brand : tidy(d.publisher || guess.brand);
    const name = cleanTitle(d.title, brand);
    return { link, brand, name: /^[a-z0-9]+(-[a-z0-9]+)+$/.test(name) ? guess.name : name || guess.name, images: d.image?.url ? [d.image.url] : [], via: 'reader' };
  } catch {
    return { link, ...guess, images: [], via: 'address' };
  }
}

export async function fetchPhoto(imageUrl) {
  const via = 'https://images.weserv.nl/?w=1100&h=1400&fit=inside&we&output=jpg&q=88&url=' + encodeURIComponent(imageUrl);
  for (const u of [imageUrl, via]) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
      const b = await r.blob();
      if (r.ok && b.type.startsWith('image/') && b.size > 3000) return b;
    } catch {}
  }
  return null;
}

// A reference photo only needs to be recognisable, so keep it small.
export async function shrink(blob, max = 800) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob((b) => r(b || blob), 'image/jpeg', 0.8));
  } catch { return blob; }
}
