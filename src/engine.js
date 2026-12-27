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
    // Knit sleeves rarely fit over another thick knit; a blazer over one is tight too.
    const knitUnder = chosen.some((o) => o.sub === 'sweater');
    if (it.sub === 'cardigan' && knitUnder) s -= 3;
    if (it.sub === 'blazer' && knitUnder) s -= 0.8;
    if (it.sub === 'sweater' && catOf(it) === 'top' && locked.outer?.sub === 'cardigan') s -= 3;
    return s;
  };
  const take = (slot, list, required = true) => {
    const it = locked[slot] || pick(list, fit, rand, jitter, opts.exclude);
    if (it) chosen.push(it);
    return it || (required ? null : undefined);
  };

  const out = {};
  // Hard rule, not a preference: cardigan sleeves are not assumed to fit over another thick knit.
  const dresses = by('dress'), bottoms = by('bottom'), tops = by('top').filter((t) => !(t.sub === 'sweater' && locked.outer?.sub === 'cardigan'))
    // A bra top is not an outfit's only top unless the day is for moving.
    .filter((t) => locked.top?.id === t.id || ctx.occasion === 'active' || !/\bbra\b|bralette/i.test(t.name || ''));
  let useDress = !!locked.dress;
  if (!useDress && !locked.top && !locked.bottom && dresses.length && ctx.occasion !== 'active') {
    const bestDress = Math.max(...dresses.map((d) => itemScore(d, ctx, need)));
    const sepOk = tops.length && bottoms.length;
    useDress = !sepOk || (bestDress > 0.9 && rand() < 0.28);
  }
  // knitOver: a jumper pulled over the dress, so the dress reads as a skirt. It replaces the outer layer.
  const knitOver = useDress && (locked.top || (opts.knitOver && !opts.strict));
  if (useDress) {
    out.dress = take('dress', dresses);
    if (knitOver) out.top = take('top', tops.filter((t) => t.sub === 'sweater'), false);
    if (opts.knitOver && !out.top) return null;
  } else {
    // Anchor on whichever has fewer options so the scarce piece drives the look.
    if (bottoms.length <= tops.length) { out.bottom = take('bottom', bottoms); out.top = take('top', tops); }
    else { out.top = take('top', tops); out.bottom = take('bottom', bottoms); }
  }
  if (!out.dress && !(out.top && out.bottom)) return null;

  // strict: keep exactly the locked pieces (plus opts.fill), add nothing else.
  const allow = (slot) => !opts.strict || locked[slot] || opts.fill === slot;
  const wantOuter = opts.strict ? allow('outer') : out.dress && out.top ? !!locked.outer : (locked.outer || need.outer === 'required' ||
    (need.outer === 'optional' && (rand() < 0.55 || (OCCASIONS[ctx.occasion]?.f === 3))));
  const outers = by('outer').filter((o) => !(o.sub === 'cardigan' && out.top?.sub === 'sweater'));
  if (wantOuter && outers.length) out.outer = take('outer', outers, false);
  if (allow('shoes')) out.shoes = take('shoes', by('shoes'), false);
  if (allow('bag') && by('bag').length) out.bag = take('bag', by('bag'), false);
  const acc = by('accessory').filter((a) => (a.sub === 'scarf' ? need.warmth >= 2.5 : true) && !(a.sub === 'hat' && ctx.occasion === 'meeting'));
  if (allow('accessory') && acc.length && (locked.accessory || opts.strict || rand() < 0.7)) out.accessory = take('accessory', acc, false);
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];

  const items = Object.values(out);
  const h = harmony(items);
  // Outdoor coverage is judged only from what the closet records: a layer, and on a freezing day a warm one.
  const covered = out.outer ? (!need.cold || (out.outer.warmth ?? 2) >= 3) : (!need.cold && (out.top?.warmth ?? 0) >= 3);
  const indoor = need.outer === 'required' && !covered;
  const score = items.reduce((a, i) => a + itemScore(i, ctx, need), 0) / items.length + h.s - (indoor ? 1.2 : 0);
  const flats = by('shoes').find((x) => ['flats', 'sneakers'].includes(x.sub) && x.id !== out.shoes?.id);
  const lessons = lessonsFor(out, h, flats, ctx);
  return { slots: out, items, score, indoor, sig: SIG.map((k) => out[k]?.id || '').join('|'), lessons, lesson: lessons[0], context: contextFor(out, ctx, need, indoor) };
}

// A look is defined by its garments, layer and shoes. A different bag or earrings is a finishing touch, not a new look.
const SIG = ['dress', 'top', 'bottom', 'outer', 'shoes'];
const WEIGHT = { dress: 1, top: 1, bottom: 1, outer: 0.8, shoes: 0.4 };
const GARMENTS = ['dress', 'top', 'bottom', 'outer'];

// Up to n looks that each earn their place: different garments, layers or shoes, never accessory-only variations.
// Returns fewer than n when that is all the closet honestly supports.
export function suggest(closet, ctx, n = 3, opts = {}) {
  const seed = opts.seed ?? ctx.date;
  const pinned = new Set(Object.values(opts.locked || {}).map((i) => i.id));
  const pool = new Map();
  const run = (tag, extra, count) => {
    for (let i = 0; i < count; i++) {
      const o = buildOutfit(closet, ctx, { ...opts, ...extra, seed: `${seed}:${tag}:${i}`, jitter: 0.3 + i * 0.35 });
      if (o && (!pool.has(o.sig) || pool.get(o.sig).score < o.score)) pool.set(o.sig, o);
    }
  };
  run('base', {}, 8);
  run('knit', { knitOver: true }, 2);
  const overlap = (a, b) => SIG.reduce((t, k) => t + (a.slots[k] && a.slots[k].id === b.slots[k]?.id && !pinned.has(a.slots[k].id) ? WEIGHT[k] : 0), 0);
  const chosen = [];
  while (chosen.length < n) {
    let best = null, bv = -Infinity;
    for (const o of pool.values()) {
      if (chosen.includes(o)) continue;
      if (chosen.length && o.score < chosen[0].score - 1.4) continue; // not good enough to show beside the first
      // Changing only the shoes is a switch you can make yourself, not another look.
      // The same garments with the layer simply left off is not one either.
      const same = (c, ks) => ks.every((k) => (c.slots[k]?.id || '') === (o.slots[k]?.id || ''));
      if (chosen.some((c) => same(c, GARMENTS) || (same(c, ['dress', 'top', 'bottom']) && !(c.slots.outer && o.slots.outer)))) continue;
      const v = o.score - chosen.reduce((t, c) => t + overlap(c, o), 0);
      if (v > bv) { bv = v; best = o; }
    }
    if (!best) break;
    chosen.push(best);
    // Widen the pool away from what is already shown: drop each of its pieces in turn, then all of them.
    const mine = SIG.map((k) => best.slots[k]).filter((i) => i && !pinned.has(i.id));
    mine.forEach((i) => run(`x${chosen.length}${i.id}`, { exclude: new Set([i.id]) }, 2));
    const all = new Set(chosen.flatMap((c) => SIG.filter((k) => k !== 'shoes').map((k) => c.slots[k]).filter((i) => i && !pinned.has(i.id)).map((i) => i.id)));
    run(`xa${chosen.length}`, { exclude: all }, 3);
    const core = new Set(chosen.flatMap((c) => ['dress', 'top', 'bottom'].map((k) => c.slots[k]).filter((i) => i && !pinned.has(i.id)).map((i) => i.id)));
    run(`xc${chosen.length}`, { exclude: core }, 3);
    run(`xk${chosen.length}`, { exclude: all, knitOver: true }, 1);
  }
  // Each look teaches something different where it can.
  const used = new Set();
  for (const o of chosen) { o.lesson = o.lessons.find((l) => !used.has(l.key)) || o.lessons[0]; used.add(o.lesson.key); }
  // And each has its own name.
  const names = new Set();
  chosen.forEach((o, i) => {
    let name = lookName(o, ctx, i);
    if (names.has(name) && o.slots.outer) name += ` with the ${last(o.slots.outer)}`;
    if (names.has(name) && o.slots.shoes) name += ` and ${last(o.slots.shoes)}`;
    names.add(name); o.name = name;
  });
  return chosen;
}

// The lesson to show after a switch: one about the piece that changed, if there is one.
export const lessonAbout = (o, slots = []) => o.lessons.find((l) => l.slots.some((k) => slots.includes(k))) || o.lesson;

const kind = (it) => TYPES[it.sub].label.split(' /')[0].toLowerCase();
const last = (it) => { const w = it.name ? it.name.replace(/\(.*\)/g, '').trim().split(/\s+/).pop() : ''; return /^[a-z]{3,}$/i.test(w) && !/^[A-Z0-9]+$/.test(w) ? w.toLowerCase() : kind(it); };

// One visible styling detail and something to try in the mirror. Nothing here claims a fit, length or warmth
// the closet does not record: each instruction says what to look at and what to do if it is not right.
function lessonsFor(out, h, flats, ctx = {}) {
  const L = [], add = (key, slots, title, text) => L.push({ key, slots, title, text });
  const { dress, top, bottom, outer, shoes, bag, accessory } = out;
  const n = nameOf, fam = (i) => i.print || colorFamily(i.color);
  const skirted = dress || (bottom?.sub === 'skirt' ? bottom : null);
  if (dress && top) add('knit-over', ['top', 'dress'], `${cap(last(top))} over the dress, like a skirt`, `Pull the ${n(top)} over the ${n(dress)} so the dress reads as a skirt. Check that the dress sleeves lie flat underneath; if they bunch, skip this one.`);
  if (dress && outer?.sub === 'cardigan') add('cardi-length', ['outer', 'dress'], 'Cardigan with the bottom button open', `Leave the bottom button of the ${n(outer)} open and look at where it ends. It should stop about where the skirt starts to flare. If it runs longer, push the sleeves up to shorten the line.`);
  if (dress && outer && outer.sub !== 'cardigan') add('open-layer', ['outer', 'dress'], `${cap(last(outer))} worn open`, `Wear the ${n(outer)} open so a strip of the ${n(dress)} shows from collar to hem. Then button it and compare in the mirror. Keep whichever shows more of the dress.`);
  // Asked for an easy waist: never tell her to tuck into the waistband.
  const easy = ctx.comfort === 'waist';
  if (easy && top && bottom) add('loose', ['top', 'bottom'], 'Worn loose, sleeves pushed up', ['sweater', 'shirt'].includes(top.sub)
    ? `Leave the ${n(top)} loose over the ${n(bottom)} and push the sleeves up to show your wrists.`
    : `Leave the ${n(top)} untucked over the ${n(bottom)}, so nothing sits at the waist.`);
  if (!easy && top && bottom?.sub === 'skirt') add('tuck-skirt', ['top', 'bottom'], top.sub === 'sweater' ? 'Front tuck at the waistband' : 'Tucked in and bloused', top.sub === 'sweater'
    ? `Tuck just the front of the ${n(top)} into the ${n(bottom)} and leave the back out, so the waistband shows.`
    : `Tuck the ${n(top)} in all the way, then pull it up a finger's width so it blouses over the waistband of the ${n(bottom)}.`);
  if (!easy && top && bottom && ['jeans', 'trousers'].includes(bottom.sub)) add('tuck-trouser', ['top', 'bottom'], top.sub === 'sweater' ? 'Front tuck, waistband showing' : /overall|dungaree/i.test(bottom.name || '') ? 'Under the bib' : top.sub === 'shirt' ? 'Tucked in, sleeves rolled' : 'Tucked in, waistband showing', top.sub === 'sweater' && !/overall|dungaree/i.test(bottom.name || '')
    ? `Tuck the front few inches of the ${n(top)} into the ${n(bottom)} and let the sides fall. You should be able to see the waistband in the mirror.`
    : /overall|dungaree/i.test(bottom.name || '') ? `Wear the ${n(top)} under the bib of the ${n(bottom)}. Try one strap undone and see which you prefer.`
      : top.sub === 'shirt' ? `Tuck the ${n(top)} into the ${n(bottom)}, then roll each sleeve twice.`
        : `Tuck the ${n(top)} into the ${n(bottom)} so the waistband shows, then pull it out a little so it is not tight.`);
  if (skirted && shoes?.sub === 'boots') add('hem-boots', ['shoes'], 'Boots under the hem', `Try the ${n(skirted)} with the ${n(shoes)} on before you decide. If the hem catches on the boot tops when you walk, ${flats ? `try the ${n(flats)} indoors` : 'choose other shoes'}.`);
  if (skirted && shoes && ['flats', 'sneakers', 'sandals', 'heels'].includes(shoes.sub)) add('hem-flats', ['shoes'], `${cap(last(shoes))} and space below the hem`,
    `The ${n(shoes)} leave more space below the hem than boots would.` + (bag && pairScore(shoes.color, bag.color).why === 'tonal' ? ` Repeat their ${colorFamily(shoes.color)} with the ${n(bag)}.` : ''));
  if (!skirted && bottom && shoes?.sub === 'boots') add('hem-trouser', ['shoes', 'bottom'], 'Hem over the boots', `Let the ${n(bottom)} fall over the top of the ${n(shoes)}. If the hem bunches, cuff it once.`);
  if (!dress && outer && top?.sub === 'sweater') add('open-over-knit', ['outer', 'top'], `${cap(last(outer))} open over the knit`, `Leave the ${n(outer)} open so the ${n(top)} shows. Closing it over a thick knit adds bulk.`);
  const main = [dress, top, bottom, outer].filter(Boolean);
  for (const a of [shoes, bag, accessory].filter(Boolean)) {
    const b = main.find((m) => !['white', 'black'].includes(colorFamily(m.color)) && colorFamily(m.color) === colorFamily(a.color));
    if (b) { add('repeat-' + a.id, [catOf(a)], `${cap(fam(b))} used twice`, `The ${n(a)} picks up the ${colorFamily(b.color)} of the ${n(b)}. A colour used twice looks chosen.`); break; }
  }
  if (accessory?.sub === 'scarf') add('scarf', ['accessory'], 'Scarf knotted at the neck', `Knot the ${n(accessory)} once, close to the neck, and tuck the ends inside the collar.`);
  // Always something to say: the colour story of the garments themselves.
  const fams = [...new Set(main.map(fam))];
  const loud = [...new Set(main.filter((i) => i.print || !isNeutral(i.color)).map(fam))];
  add('colour', [], loud.length === 1 ? `${cap(loud[0])} as the one statement` : 'Quiet colours together',
    loud.length === 1 && fams.length > 1 ? `${cap(loud[0])} is the one statement here. Keep everything else as plain as it is.`
      : fams.length === 1 ? `Head-to-toe ${fams[0]} reads as one long line. Keep the shoes simple.`
        : loud.length === 0 ? `${cap(fams.slice(0, 3).join(', ').replace(/, ([^,]*)$/, ' and $1'))} sit quietly together. Add one small bright thing if it feels flat.`
          : `${cap(loud.join(' with '))} is a bold pairing. Wear it with plain shoes.`);
  return L;
}

// Weather and comfort, stated only as far as the closet's data goes.
function contextFor(out, ctx, need, indoor) {
  const lines = [];
  if (indoor) lines.push('This one is for indoors. If you will be outside, choose a warm coat first.');
  else if (ctx.feels != null) {
    const t = Math.round(ctx.feels);
    if (out.outer && need.outer === 'required') lines.push(`It feels like ${t}°, so keep the ${nameOf(out.outer)} on outside.`);
    else if (need.hot) lines.push(`It feels like ${t}°, so nothing here is heavy.`);
    else if (out.outer) lines.push(`At ${t}° the ${nameOf(out.outer)} can come off indoors.`);
  }
  if (need.rain && out.shoes) lines.push(TYPES[out.shoes.sub]?.rain ? 'Rain is likely; these shoes can take it.' : 'Rain is likely and these shoes are not for puddles.');
  const waistPiece = out.dress || out.bottom;
  if (ctx.comfort === 'waist' && waistPiece) lines.push(waistPiece.waist === 'easy' ? `You marked the ${nameOf(waistPiece)} as easy on the waist.` : `You have not rated the waist of the ${nameOf(waistPiece)} yet, so treat it as a guess.`);
  else if (ctx.comfort === 'soft') lines.push('These are from the softer end of your closet.');
  else if (ctx.comfort === 'move') lines.push('Nothing here is marked stiff or structured.');
  return lines;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const nameOf = (it) => (it.name || `${colorFamily(it.color)} ${TYPES[it.sub]?.label || ''}`).toLowerCase();

// Other pieces that could fill one slot while everything else stays put, best first.
export function alternatives(closet, ctx, slots, slot, n = 8) {
  const locked = { ...slots }; delete locked[slot];
  return closet.filter((i) => catOf(i) === slot && i.id !== slots[slot]?.id && !i.archived && !i.pending && !(slot === 'top' && slots.dress && i.sub !== 'sweater'))
    .map((i) => ({ i, o: buildOutfit(closet, ctx, { locked: { ...locked, [slot]: i }, strict: true, jitter: 0 }) }))
    .filter((x) => x.o).sort((a, b) => b.o.score - a.o.score).slice(0, n).map((x) => x.i);
}

const DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// A short, honest title for a look, e.g. "Sunday in navy" or "Navy & boots".
export function lookName(o, ctx, idx = 0, { shoes } = {}) {
  const hero = o.slots.dress || o.slots.top;
  const f = cap(hero.print || colorFamily(hero.color));
  const day = DAYNAMES[new Date(ctx.date + 'T12:00').getDay()];
  // After a shoe switch the name says so.
  if (shoes && o.slots.shoes) return `${f} & ${last(o.slots.shoes)}`;
  if (idx === 0) return `${day} in ${f.toLowerCase()}`;
  // Later looks are named for what makes them different.
  if (o.slots.dress && o.slots.top) return `${f} under the ${last(o.slots.top)}`;
  if (o.slots.dress) return o.slots.outer ? `${f} with the ${last(o.slots.outer)}` : o.slots.shoes ? `${f} & ${last(o.slots.shoes)}` : `The ${last(o.slots.dress)} on its own`;
  return `${cap(last(o.slots.top))} and ${last(o.slots.bottom)}`;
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
