// Add a piece from a shop link. A web page cannot read another site directly, so two public relays help:
// Microlink reads the product page's title and lead photo, and images.weserv.nl passes the photo through
// so it can be saved and cut out on the device. Only the product link is sent to them, nothing about you.
// If either is unavailable the link is still saved, with a name worked out from the address itself.

import { findComposition } from './fiber.js';
import { readPage, blocked } from './page.js';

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
  // A link straight to a picture is the photo itself.
  if (/\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(new URL(link).pathname)) return { link, ...guess, images: [link], via: 'image' };
  try { const shop = await fromShop(link); if (shop) return shop; } catch {}
  // Any other shop: fetch the page (directly if it allows, otherwise through a public relay) and read its product data.
  for (const src of [link, 'https://api.allorigins.win/raw?url=' + encodeURIComponent(link)]) {
    try {
      const r = await fetch(src, { signal: AbortSignal.timeout(12000) });
      const html = r.ok ? await r.text() : '';
      if (blocked(html)) continue;
      const p = readPage(html, link);
      if (p.name && (p.images.length || p.listPrice)) { const brand = p.brand || guess.brand; return { link, brand, name: cleanTitle(p.name, brand) || guess.name, colorName: p.colorName, fiber: p.fiber, images: p.images, listPrice: p.listPrice, via: 'page' }; }
    } catch {}
  }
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

// ---- "Send to Selvedge": the product is read in the user's own browser, on the shop's page, where nothing blocks it.
// The bookmark gathers the product's name, brand, price, colour, pictures and fabric line and opens the app with them.
export function bookmarklet(appUrl) {
  const code = `(()=>{const q=s=>(document.querySelector(s)||{}).content||'';let p={};const w=n=>{if(!n||typeof n!='object')return;if(Array.isArray(n))return n.forEach(w);if(/Product/.test([].concat(n['@type']||[]).join())&&!p.name)p=n;['@graph','mainEntity','hasVariant'].forEach(k=>w(n[k]))};document.querySelectorAll('script[type="application/ld+json"]').forEach(s=>{try{w(JSON.parse(s.textContent))}catch(e){}});const im=[].concat(p.image||[]).map(i=>i&&(i.url||i.contentUrl||i)).concat(q('meta[property="og:image"]'),[...document.images].filter(i=>i.naturalWidth>=500&&i.naturalHeight>=500).map(i=>i.currentSrc||i.src)).filter(u=>typeof u=='string'&&/^http/.test(u));const o=[].concat(p.offers||[])[0]||{};const f=(document.body.innerText.match(/(?:\\d{1,3}(?:\\.\\d)?%\\s*[A-Za-z][A-Za-z ]{2,28}[,;\\/&\\s]*){1,6}/g)||[]).sort((a,b)=>b.length-a.length)[0]||'';const d={u:location.href,n:p.name||q('meta[property="og:title"]')||document.title,b:(p.brand&&(p.brand.name||p.brand))||q('meta[property="og:site_name"]'),p:o.price||o.lowPrice||q('meta[property="product:price:amount"]'),c:typeof p.color=='string'?p.color:'',m:typeof p.material=='string'?p.material:'',i:[...new Set(im)].slice(0,10),t:f.trim().slice(0,200)};location.href=${JSON.stringify(appUrl)}+'#add='+encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(d)))))})()`;
  return 'javascript:' + encodeURIComponent(code);
}

// What the bookmark sent, as the same shape lookUp returns. Everything in it is treated as untrusted text.
export function fromHandoff(hash) {
  try {
    const d = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(hash.replace(/^#add=/, ''))))));
    const link = normalise(String(d.u || ''));
    const guess = fromAddress(link);
    const brand = tidy(String(d.b || '')).slice(0, 60) || guess.brand;
    const price = parseFloat(d.p);
    return { link, brand, name: cleanTitle(String(d.n || '').slice(0, 200), brand) || guess.name, colorName: tidy(String(d.c || '')).slice(0, 60),
      fiber: findComposition([d.m, d.t].filter(Boolean).join('\n')), images: (Array.isArray(d.i) ? d.i : []).filter((u) => typeof u === 'string' && /^https:\/\//.test(u)).slice(0, 10),
      listPrice: Number.isFinite(price) && price > 0 ? Math.round(price * 100) / 100 : null, via: 'bookmark' };
  } catch { return null; }
}
