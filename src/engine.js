// The stylist. Pure functions, no DOM: takes the closet + the day's context, returns outfits.
import { pairScore, isNeutral, colorFamily, hexToHsl } from './color.js';

// cat: top | bottom | dress | outer | shoes | bag | accessory
// w = warmth 1..3, f = formality 1..3, c = comfort 1..3 (3 = softest / easiest)
export const TYPES = {
  tee: { cat: 'top', label: 'T-shirt', w: 1, f: 1, c: 3 },
  tank: { cat: 'top', label: 'Tank / cami', w: 1, f: 1, c: 3 },
  shirt: { cat: 'top', label: 'Shirt / blouse', w: 1, f: 2, c: 2 },
  sweater: { cat: 'top', label: 'Sweater / knit', w: 3, f: 2, c: 3 },
  jeans: { cat: 'bottom', label: 'Jeans', w: 2, f: 1, c: 2 },
  trousers: { cat: 'bottom', label: 'Trousers', w: 2, f: 2, c: 2 },
  leggings: { cat: 'bottom', label: 'Leggings / joggers', w: 2, f: 1, c: 3 },
  shorts: { cat: 'bottom', label: 'Shorts', w: 1, f: 1, c: 3 },
  skirt: { cat: 'bottom', label: 'Skirt', w: 1, f: 2, c: 2 },
  dress: { cat: 'dress', label: 'Dress', w: 1, f: 2, c: 2 },
  blazer: { cat: 'outer', label: 'Blazer', w: 2, f: 3, c: 1 },
  jacket: { cat: 'outer', label: 'Jacket', w: 2, f: 1, c: 2 },
  cardigan: { cat: 'outer', label: 'Cardigan', w: 2, f: 2, c: 3 },
  coat: { cat: 'outer', label: 'Coat', w: 3, f: 2, c: 2 },
  sneakers: { cat: 'shoes', label: 'Sneakers', w: 2, f: 1, c: 3, rain: 1 },
  boots: { cat: 'shoes', label: 'Boots', w: 3, f: 2, c: 2, rain: 1 },
  flats: { cat: 'shoes', label: 'Flats / loafers', w: 2, f: 2, c: 2 },
  heels: { cat: 'shoes', label: 'Heels', w: 1, f: 3, c: 1 },
  sandals: { cat: 'shoes', label: 'Sandals', w: 1, f: 1, c: 2 },
  tote: { cat: 'bag', label: 'Tote', f: 2 },
  crossbody: { cat: 'bag', label: 'Crossbody / small bag', f: 2 },
  scarf: { cat: 'accessory', label: 'Scarf', w: 3, f: 2 },
  belt: { cat: 'accessory', label: 'Belt', f: 2 },
  hat: { cat: 'accessory', label: 'Hat', f: 1 },
  jewelry: { cat: 'accessory', label: 'Jewelry', f: 3 },
};

export const CATS = [
  ['top', 'Tops'], ['bottom', 'Bottoms'], ['dress', 'Dresses'], ['outer', 'Layers'],
  ['shoes', 'Shoes'], ['bag', 'Bags'], ['accessory', 'Accessories'],
];

export const OCCASIONS = {
  easy: { label: 'Easy day', f: 1, note: 'nothing on the books, so comfort leads' },
  work: { label: 'Work', f: 2, note: 'a working day, so it stays pulled-together' },
  meeting: { label: 'Big meeting', f: 3, note: 'you have people to impress, so it leans polished' },
  night: { label: 'Night out', f: 3, note: 'plans tonight, so it has a little drama' },
  active: { label: 'Active', f: 1, note: 'you are moving today, so everything stretches' },
};

export const catOf = (it) => it.cat || TYPES[it.sub]?.cat;

// Deterministic PRNG so "today's pick" is stable until you shuffle.
export function rng(seed) {
  let a = 0;
  for (const ch of String(seed)) a = (Math.imul(a, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What the weather asks for. feels = "feels like" in °F.
export function weatherNeeds(feels, rainChance = 0) {
  if (feels == null) return { warmth: 2, outer: 'optional', rain: false };
  const rain = rainChance >= 50;
  if (feels < 40) return { warmth: 3, outer: 'required', rain, cold: true };
  if (feels < 55) return { warmth: 2.6, outer: 'required', rain };
  if (feels < 67) return { warmth: 2, outer: 'optional', rain };
  if (feels < 80) return { warmth: 1.4, outer: rain ? 'optional' : 'none', rain };
  return { warmth: 1, outer: 'none', rain, hot: true };
}

const daysSince = (iso, today) => Math.round((new Date(today) - new Date(iso)) / 864e5);

function itemScore(it, ctx, need) {
  const occ = OCCASIONS[ctx.occasion] || OCCASIONS.easy;
  const cat = catOf(it);
  let s = 0;
  // Formality: being off by one is fine, off by two is wrong.
  const fd = Math.abs((it.formality ?? 2) - occ.f);
  s += fd === 0 ? 1 : fd === 1 ? 0.55 : -0.6;
  // Warmth matters for the pieces that touch weather.
  if (['top', 'bottom', 'dress', 'outer', 'shoes'].includes(cat) && it.warmth) {
    s += 1 - Math.abs(it.warmth - need.warmth) * 0.6;
  }
  if (need.rain && cat === 'shoes') s += TYPES[it.sub]?.rain ? 0.5 : -0.8;
  if (need.cold && ['shorts', 'sandals', 'tank'].includes(it.sub)) s -= 2;
  if (need.cold && cat === 'outer' && (it.warmth ?? 2) < 3) s -= 1.2; // a denim jacket is not a coat
  if (need.hot && ['sweater', 'boots', 'coat'].includes(it.sub)) s -= 2;
  if (ctx.occasion === 'active') s += it.active ? 2 : (cat === 'bag' || cat === 'accessory' ? 0 : -1.2);
  else if (it.active && occ.f > 1) s -= 1.5;
  // Comfort is asked, never assumed. Unknown stays unknown: only a light prior from the garment type.
  const cf = ctx.comfort;
  if (cf === 'waist' && (cat === 'bottom' || cat === 'dress')) {
    if (it.waist === 'structured') s -= 3;
    else if (it.waist === 'easy') s += 0.8;
    else s += { leggings: 0.4, dress: 0.3, skirt: 0, shorts: 0, jeans: -0.9, trousers: -0.7 }[it.sub] ?? 0;
  } else if (cf === 'soft') s += ((it.comfort ?? 2) - 2) * 0.9;
  else if (cf === 'move') {
    if ((it.comfort ?? 2) === 1) s -= 0.9;
    if (it.sub === 'heels') s -= 1.5;
    if (it.waist === 'structured') s -= 0.4;
  }
  // What she said after really wearing it.
  const fb = ctx.fb?.[it.id];
  if (fb) s += Math.min(0.45, fb.yes * 0.15) - Math.min(0.9, fb.changed * 0.45) - Math.min(0.3, fb.changes * 0.1);
  // Rotation: rest what you just wore, resurface what you forgot.
  const last = it.wears?.length ? it.wears[it.wears.length - 1] : null;
  if (last && cat !== 'bag' && cat !== 'shoes' && cat !== 'outer') {
    const d = daysSince(last, ctx.date);
    if (d >= 0 && d <= 1) s -= 1.5; else if (d <= 3) s -= 0.4; else if (d > 21) s += 0.25;
  } else if (!last) s += 0.2;
  if (it.fav) s += 0.15;
  return s;
}

function harmony(items) {
  const main = items.filter((i) => ['top', 'bottom', 'dress', 'outer', 'shoes'].includes(catOf(i)));
  let sum = 0, n = 0, clash = 0;
  for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) {
    const p = pairScore(main[i].color, main[j].color);
    sum += p.s; n++; if (p.why === 'clash') clash++;
  }
  const loud = new Set(main.filter((i) => !isNeutral(i.color)).map((i) => colorFamily(i.color)));
  let s = n ? sum / n : 0.8;
  if (loud.size > 2) s -= 0.3; // more than two statement colours is a costume
  return { s: s - clash * 0.25, loud: [...loud] };
}

function pick(list, scoreFn, rand, jitter, exclude) {
  let best = null, bs = -Infinity;
  for (const it of list) {
    if (exclude?.has(it.id)) continue;
    const s = scoreFn(it) + rand() * jitter;
    if (s > bs) { bs = s; best = it; }
  }
  return best;
}

/**
 * Build one outfit.
 * ctx: { date, occasion, feels, rainChance, cycle:{phase} }
 * opts: { seed, locked: {slot: item}, exclude: Set<id>, jitter }
 */
export function buildOutfit(closet, ctx, opts = {}) {
  const need = weatherNeeds(ctx.feels, ctx.rainChance);
  const rand = rng(opts.seed ?? ctx.date);
  const jitter = opts.jitter ?? 0.5;
  const locked = opts.locked || {};
  const by = (c) => closet.filter((i) => catOf(i) === c && !i.archived && !i.pending);
  const chosen = [];
  const fit = (it) => {
    let s = itemScore(it, ctx, need);
    for (const o of chosen) {
      const p = pairScore(it.color, o.color);
      s += (p.s - 0.6) * 1.6;
      // one statement piece at a time reads intentional
      if (!isNeutral(it.color) && !isNeutral(o.color) && colorFamily(it.color) !== colorFamily(o.color)) s -= 0.25;
    }
    return s;
  };
  const take = (slot, list, required = true) => {
    const it = locked[slot] || pick(list, fit, rand, jitter, opts.exclude);
    if (it) chosen.push(it);
    return it || (required ? null : undefined);
  };

  const out = {};
  const dresses = by('dress'), tops = by('top'), bottoms = by('bottom');
  let useDress = !!locked.dress;
  if (!useDress && !locked.top && !locked.bottom && dresses.length && ctx.occasion !== 'active') {
    const bestDress = Math.max(...dresses.map((d) => itemScore(d, ctx, need)));
    const sepOk = tops.length && bottoms.length;
    useDress = !sepOk || (bestDress > 0.9 && rand() < 0.28);
  }
  if (useDress) out.dress = take('dress', dresses);
  else {
    // Anchor on whichever has fewer options so the scarce piece drives the look.
    if (bottoms.length <= tops.length) { out.bottom = take('bottom', bottoms); out.top = take('top', tops); }
    else { out.top = take('top', tops); out.bottom = take('bottom', bottoms); }
  }
  if (!out.dress && !(out.top && out.bottom)) return null;

  // strict: keep exactly the locked pieces (plus opts.fill), add nothing else.
  const allow = (slot) => !opts.strict || locked[slot] || opts.fill === slot;
  const wantOuter = opts.strict ? allow('outer') : (locked.outer || need.outer === 'required' ||
    (need.outer === 'optional' && (rand() < 0.55 || (OCCASIONS[ctx.occasion]?.f === 3))));
  if (wantOuter && by('outer').length) out.outer = take('outer', by('outer'), false);
  if (allow('shoes')) out.shoes = take('shoes', by('shoes'), false);
  if (allow('bag') && by('bag').length) out.bag = take('bag', by('bag'), false);
  const acc = by('accessory').filter((a) => (a.sub === 'scarf' ? need.warmth >= 2.5 : true) && !(a.sub === 'hat' && ctx.occasion === 'meeting'));
  if (allow('accessory') && acc.length && (locked.accessory || opts.strict || rand() < 0.7)) out.accessory = take('accessory', acc, false);
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];

  const items = Object.values(out);
  const h = harmony(items);
  const score = items.reduce((a, i) => a + itemScore(i, ctx, need), 0) / items.length + h.s;
  return { slots: out, items, score, why: explain(out, ctx, need, h) };
}

// Several distinct outfits, best first.
export function suggest(closet, ctx, n = 3, opts = {}) {
  const res = [], seen = new Set();
  for (let i = 0; i < n * 6 && res.length < n; i++) {
    const o = buildOutfit(closet, ctx, { ...opts, seed: `${opts.seed ?? ctx.date}:${i}`, jitter: opts.jitter ?? 0.5 + i * 0.12 });
    if (!o) break;
    const key = [o.slots.top?.id, o.slots.bottom?.id, o.slots.dress?.id, o.slots.outer?.id].join('|');
    if (seen.has(key)) continue;
    seen.add(key); res.push(o);
  }
  // A pinned dress with one layer can still differ by shoes.
  for (let i = 0; i < n * 6 && res.length < n && res.length; i++) {
    const o = buildOutfit(closet, ctx, { ...opts, seed: `${opts.seed ?? ctx.date}:s${i}`, jitter: 1.2 });
    const key = o && o.items.map((x) => x.id).sort().join('|');
    if (!o || seen.has(key) || res.some((r) => r.items.map((x) => x.id).sort().join('|') === key)) continue;
    seen.add(key); res.push(o);
  }
  return res.sort((a, b) => b.score - a.score);
}

function explain(out, ctx, need, h) {
  const lines = [];
  const main = [out.dress, out.top, out.bottom, out.outer].filter(Boolean);
  // Talk about the clothes, not the shoes and bag; and call a print by its name.
  const fam = (i) => i.print || colorFamily(i.color);
  const fams = [...new Set(main.map(fam))];
  const loud = [...new Set(main.filter((i) => i.print || !isNeutral(i.color)).map(fam))];
  h = { ...h, loud };
  if (h.loud.length === 1 && fams.length > 1) lines.push(`${cap(h.loud[0])} is the one statement; ${fams.filter((f) => f !== h.loud[0]).join(' and ')} keep${fams.length > 2 ? '' : 's'} it grounded.`);
  else if (fams.length === 1) lines.push(`Head-to-toe ${fams[0]} reads deliberate and long.`);
  else if (h.loud.length === 0) lines.push(`${cap(fams.slice(0, 3).join(', ').replace(/, ([^,]*)$/, ' and $1'))}: quiet neutrals that always agree.`);
  else lines.push(`${cap(h.loud.join(' with '))} is a confident pairing.`);
  if (ctx.feels != null) {
    const t = Math.round(ctx.feels);
    if (out.outer && need.outer === 'required') lines.push(`It feels like ${t}°, so the ${nameOf(out.outer)} is doing real work.`);
    else if (need.hot) lines.push(`Feels like ${t}°: light layers only.`);
    else if (out.outer) lines.push(`${t}° is layer weather; the ${nameOf(out.outer)} comes off easily.`);
    else lines.push(`Comfortable at ${t}° without a layer.`);
    if (need.rain && out.shoes) lines.push(`Rain is likely, so ${nameOf(out.shoes)} over anything delicate.`);
  }
  const occ = OCCASIONS[ctx.occasion];
  if (occ) lines.push(cap(ctx.event ? `"${ctx.event}" is on the calendar, so ${occ.note.replace(/^.*?, so /, '')}.` : occ.note + '.'));
  const waistPiece = out.dress || out.bottom;
  if (ctx.comfort === 'waist' && waistPiece) lines.push(waistPiece.waist === 'easy' ? `Nothing pressing at the waist: you marked the ${nameOf(waistPiece)} as easy.` : `The ${nameOf(waistPiece)} is the gentlest waist option here, though you have not rated it yet.`);
  else if (ctx.comfort === 'soft') lines.push('Everything here is from the softer end of your closet.');
  else if (ctx.comfort === 'move') lines.push('Nothing stiff or fussy, so you can move.');
  const forgot = main.find((i) => !i.wears?.length);
  if (forgot) lines.push(`You have not logged the ${nameOf(forgot)} yet. Today is its turn.`);
  return lines;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const nameOf = (it) => (it.name || `${colorFamily(it.color)} ${TYPES[it.sub]?.label || ''}`).toLowerCase();

// Other pieces that could fill one slot while everything else stays put, best first.
export function alternatives(closet, ctx, slots, slot, n = 8) {
  const locked = { ...slots }; delete locked[slot];
  return closet.filter((i) => catOf(i) === slot && i.id !== slots[slot]?.id && !i.archived && !i.pending)
    .map((i) => ({ i, o: buildOutfit(closet, ctx, { locked: { ...locked, [slot]: i }, strict: true, jitter: 0 }) }))
    .filter((x) => x.o).sort((a, b) => b.o.score - a.o.score).slice(0, n).map((x) => x.i);
}

const DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = { sneakers: 'sneakers', boots: 'boots', flats: 'flats', heels: 'heels', sandals: 'sandals' };
// A short, honest title for a look, e.g. "Sunday in navy" or "Navy & boots".
export function lookName(o, ctx, idx = 0) {
  const hero = o.slots.dress || o.slots.top;
  const f = cap(hero.print || colorFamily(hero.color));
  const day = DAYNAMES[new Date(ctx.date + 'T12:00').getDay()];
  if (idx === 0) return `${day} in ${f.toLowerCase()}`;
  if (idx === 1 && o.slots.outer) return `${f} under the ${TYPES[o.slots.outer.sub].label.toLowerCase()}`;
  const shoe = o.slots.shoes && (o.slots.shoes.name?.trim().split(/\s+/).pop().toLowerCase() || SHORT[o.slots.shoes.sub] || 'shoes');
  return shoe ? `${f} & ${shoe}` : `${f}, take ${idx + 1}`;
}
// Familiar, forgotten or new: based only on wears that were actually logged.
export function lookRole(o) {
  const main = [o.slots.dress, o.slots.top, o.slots.bottom, o.slots.outer].filter(Boolean);
  const worn = main.filter((i) => i.wears?.length).length;
  if (worn === main.length) return 'Familiar';
  if (worn === 0) return 'Not tried yet';
  return 'Brings back a forgotten piece';
}

// What goes with one specific piece: outfits built around it.
export function pairingsFor(item, closet, ctx, n = 3) {
  const slot = catOf(item);
  return suggest(closet, ctx, n, { locked: { [slot]: item }, seed: 'pair:' + item.id });
}

// ---- Staples & gaps -------------------------------------------------------
const fam = (...f) => (it) => f.includes(colorFamily(it.color));
const NEUTRAL = (it) => isNeutral(it.color);
export const STAPLES = [
  { id: 'white-tee', name: 'White tee', sub: 'tee', color: '#f6f4ee', test: fam('white', 'cream'), why: 'The base layer under everything.' },
  { id: 'black-tee', name: 'Black tee or tank', sub: 'tee', alt: ['tank'], color: '#161616', test: fam('black'), why: 'Sharpens any bottom you own.' },
  { id: 'white-shirt', name: 'Crisp white shirt', sub: 'shirt', color: '#fbfaf6', test: fam('white', 'cream'), why: 'Instantly polished, open or buttoned.' },
  { id: 'neutral-knit', name: 'Neutral knit', sub: 'sweater', color: '#c9b79c', test: NEUTRAL, why: 'Cold-day default that layers under coats.' },
  { id: 'blue-jeans', name: 'Blue jeans that fit', sub: 'jeans', color: '#4a6a8f', test: fam('denim', 'blue', 'navy'), why: 'The most-worn bottom in most closets.' },
  { id: 'black-trousers', name: 'Black trousers', sub: 'trousers', color: '#1a1a1c', test: fam('black', 'grey', 'navy'), why: 'Meeting-ready with any top.' },
  { id: 'blazer', name: 'Tailored blazer', sub: 'blazer', color: '#23262e', test: NEUTRAL, why: 'Turns a tee and jeans into an outfit.' },
  { id: 'light-jacket', name: 'Light jacket', sub: 'jacket', color: '#8a7a5c', test: () => true, why: 'For the in-between 55 to 67° days.' },
  { id: 'coat', name: 'Proper coat', sub: 'coat', color: '#b08d62', test: () => true, why: 'Winter is non-negotiable.' },
  { id: 'lbd', name: 'Little black dress', sub: 'dress', color: '#141414', test: fam('black', 'navy'), why: 'One-and-done for evenings.' },
  { id: 'white-sneakers', name: 'Clean white sneakers', sub: 'sneakers', color: '#f3f1ec', test: fam('white', 'cream', 'light grey'), why: 'Relaxes dresses and tailoring alike.' },
  { id: 'boots', name: 'Ankle boots', sub: 'boots', color: '#2b211c', test: NEUTRAL, why: 'Rain-proof and cold-proof.' },
  { id: 'flats', name: 'Flats or loafers', sub: 'flats', color: '#3a2a22', test: () => true, why: 'Polished without heels.' },
  { id: 'everyday-bag', name: 'Everyday bag', sub: 'tote', alt: ['crossbody'], color: '#3b2f2a', test: NEUTRAL, why: 'The one you grab without thinking.' },
  { id: 'belt', name: 'Leather belt', sub: 'belt', color: '#2a1f18', test: () => true, why: 'Finishes trousers and jeans.' },
  { id: 'scarf', name: 'Scarf', sub: 'scarf', color: '#9a3b2e', test: () => true, why: 'Warmth plus the easiest pop of colour.' },
];

// For each missing staple, estimate how many new top/bottom/dress combinations it would unlock.
export function gaps(closet) {
  const live = closet.filter((i) => !i.archived);
  return STAPLES.map((st) => {
    const have = live.find((i) => (i.sub === st.sub || st.alt?.includes(i.sub)) && st.test(i));
    if (have) return { ...st, have };
    const cat = TYPES[st.sub].cat;
    const partnerCats = { top: ['bottom'], bottom: ['top'], outer: ['top', 'dress'], shoes: ['bottom', 'dress'], dress: ['shoes', 'outer'], bag: ['top', 'dress'], accessory: ['top', 'dress'] }[cat];
    const partners = live.filter((i) => partnerCats.includes(catOf(i)) && pairScore(i.color, st.color).s >= 0.7);
    return { ...st, have: null, unlocks: partners.length };
  });
}

export function insights(closet, today) {
  const live = closet.filter((i) => !i.archived);
  const worn = live.filter((i) => i.wears?.length);
  // Only call something idle once it has had a fair chance: 45 days in the closet without a wear.
  const old = (i) => !i.created || (new Date(today) - i.created) / 864e5 > 45;
  const idle = live.filter((i) => !['bag', 'accessory'].includes(catOf(i)) && old(i) && (!i.wears?.length || daysSince(i.wears[i.wears.length - 1], today) > 45));
  const famCount = {};
  for (const i of live) { const f = isNeutral(i.color) ? 'neutral' : colorFamily(i.color); famCount[f] = (famCount[f] || 0) + 1; }
  const counts = Object.fromEntries(CATS.map(([c]) => [c, live.filter((i) => catOf(i) === c).length]));
  const notes = [];
  if (counts.top && counts.bottom && counts.top / counts.bottom > 3.5) notes.push(`You own ${counts.top} tops for ${counts.bottom} bottoms. Another bottom will go further than another top.`);
  if (counts.bottom && counts.top && counts.bottom / counts.top > 1.5) notes.push(`More bottoms (${counts.bottom}) than tops (${counts.top}). Tops are where the variety comes from.`);
  if (live.length > 8 && (famCount.neutral || 0) / live.length > 0.9) notes.push('Almost everything is neutral. One or two pieces in a colour you love would wake the whole closet up.');
  if (live.length > 8 && (famCount.neutral || 0) / live.length < 0.45) notes.push('Lots of colour, few neutrals. A couple of quiet basics will make the loud pieces easier to wear.');
  if (counts.shoes === 1) notes.push('Only one pair of shoes logged. Shoes change the mood of an outfit more than anything else.');
  return { total: live.length, wornCount: worn.length, idle, counts, notes };
}
