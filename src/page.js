// Read a product out of any shop page's HTML: the structured product data most shops publish (JSON-LD),
// then the sharing tags (Open Graph / Twitter), then the page title and its largest images.
import { findComposition } from './fiber.js';

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const decode = (s) => tidy(String(s ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)));
const abs = (u, base) => { try { return new URL(decode(u), base).href; } catch { return ''; } };
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

function meta(html, key) {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k}["'][^>]*content=["']([^"']*)["']`, 'i'))
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${k}["']`, 'i'));
  return m ? decode(m[1]) : '';
}

// Every Product object in the page's JSON-LD, however deeply it is nested.
function products(html) {
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const t = arr(n['@type']).map(String);
    if (t.some((x) => /^(Product|ProductGroup|IndividualProduct|ProductModel)$/i.test(x))) out.push(n);
    for (const k of ['@graph', 'mainEntity', 'hasVariant', 'itemListElement', 'item']) walk(n[k]);
  };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1].replace(/^\s*<!--|-->\s*$/g, '').trim())); } catch {}
  }
  return out;
}

const imgUrls = (x, base) => arr(x).flatMap((i) => (typeof i === 'string' ? [i] : i && typeof i === 'object' ? arr(i.url || i.contentUrl) : [])).map((u) => abs(u, base)).filter(Boolean);
const priceOf = (offers) => { for (const o of arr(offers)) { const p = o && (o.price ?? o.lowPrice ?? arr(o.priceSpecification)[0]?.price); if (p != null && !Number.isNaN(parseFloat(p))) return Math.round(parseFloat(p) * 100) / 100; } return null; };

/** html, link -> { name, brand, colorName, images: [url], listPrice, fiber } (empty strings / [] / null where the page says nothing) */
export function readPage(html, link) {
  const ps = products(html);
  const p = ps.find((x) => x.image && x.name) || ps[0] || {};
  const images = [...imgUrls(p.image, link), ...ps.flatMap((x) => imgUrls(x.image, link)),
    ...[...html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["']/gi)].map((m) => abs(m[1], link)),
    ...[...html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["']/gi)].map((m) => abs(m[1], link))];
  // Fall back to the page's own pictures: skip icons, sprites, trackers and tiny thumbnails.
  if (images.length < 2) {
    for (const m of html.matchAll(/<img[^>]+>/gi)) {
      const tag = m[0], src = (tag.match(/\s(?:data-src|data-zoom-image|src)=["']([^"']+)["']/i) || [])[1] || ((tag.match(/\ssrcset=["']([^"']+)["']/i) || [])[1] || '').split(',').pop().trim().split(' ')[0];
      const w = +((tag.match(/\swidth=["']?(\d+)/i) || [])[1] || 0);
      if (!src || /^data:/.test(src) || /\.svg(\?|$)|sprite|icon|logo|pixel|badge|flag|payment|swatch|avatar/i.test(src) || (w && w < 300)) continue;
      images.push(abs(src, link));
      if (images.length > 14) break;
    }
  }
  const brand = tidy(typeof p.brand === 'string' ? p.brand : p.brand?.name) || meta(html, 'og:site_name') || meta(html, 'product:brand');
  const name = decode(p.name) || meta(html, 'og:title') || meta(html, 'twitter:title') || decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const price = priceOf(p.offers) ?? priceOf(ps.flatMap((x) => arr(x.offers))) ?? (parseFloat(meta(html, 'product:price:amount') || meta(html, 'og:price:amount')) || null);
  const text = [typeof p.material === 'string' ? p.material : '', decode(p.description), meta(html, 'og:description'), meta(html, 'description'),
    html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(p|li|div|br|h\d|td|span)>/gi, '\n').replace(/<[^>]+>/g, ' ')].join('\n');
  return {
    name, brand, colorName: tidy(typeof p.color === 'string' ? p.color : '') || meta(html, 'product:color'),
    images: [...new Set(images.filter((u) => /^https?:/.test(u)))].slice(0, 12), listPrice: price, fiber: findComposition(text),
  };
}

// A page that is a bot check or an error, not a product.
export const blocked = (html) => !html || html.length < 1500 || /(access denied|are you a robot|verify you are human|captcha|request blocked|pardon our interruption|just a moment\.\.\.|enable javascript and cookies)/i.test(html.slice(0, 6000));
