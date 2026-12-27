import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOutfit, suggest, gaps, weatherNeeds, alternatives, lookName, TYPES } from '../src/engine.js';
import { parseIcs, eventsOn, occasionFrom, cyclePhase } from '../src/context.js';
import { colorFamily, pairScore } from '../src/color.js';

let n = 0;
const it = (sub, color, extra = {}) => { const t = TYPES[sub]; return { id: 'i' + n++, sub, cat: t.cat, color, warmth: t.w ?? 2, formality: t.f ?? 2, comfort: t.c ?? 2, wears: [], ...extra }; };
const closet = [
  it('tee', '#f5f2ea'), it('tee', '#171717'), it('sweater', '#cdbba0'), it('shirt', '#fbfaf5'), it('tank', '#4a6076', { active: true }),
  it('jeans', '#52749c'), it('trousers', '#18181b', { formality: 3 }), it('shorts', '#d9cdb6'), it('leggings', '#121214', { active: true }), it('skirt', '#f4f1ea'),
  it('dress', '#141414', { formality: 3 }), it('blazer', '#232a3d'), it('coat', '#b38b5d'),
  it('sneakers', '#f2efe8'), it('boots', '#1b1817'), it('heels', '#151515'), it('sandals', '#b98a5a'), it('sneakers', '#3a3f48', { active: true }),
  it('tote', '#4a3327'), it('scarf', '#9d3528'),
];
const ctx = (o = {}) => ({ date: '2026-12-26', occasion: 'work', feels: 60, rainChance: 0, ...o });

test('colour families', () => {
  assert.equal(colorFamily('#ffffff'), 'white'); assert.equal(colorFamily('#111111'), 'black');
  assert.equal(colorFamily('#232a3d'), 'navy'); assert.equal(colorFamily('#52749c'), 'denim');
  assert.equal(colorFamily('#b38b5d'), 'camel'); assert.equal(colorFamily('#b4532f'), 'orange');
  assert.ok(pairScore('#c8452b', '#7a2fa0').s < pairScore('#c8452b', '#18181b').s);
  // army greens and khakis, including the dark jacket from a real phone report
  for (const hex of ['#33321f', '#4b5236', '#3d4a2a', '#5b6138', '#6b6b47', '#2f3320']) assert.equal(colorFamily(hex), 'olive', hex);
  assert.equal(colorFamily('#e3c13a'), 'yellow'); assert.equal(colorFamily('#2f6a45'), 'green'); assert.equal(colorFamily('#5a3a26'), 'brown');
});

test('cold day gets a coat and no shorts or sandals', () => {
  for (let i = 0; i < 40; i++) {
    const o = buildOutfit(closet, ctx({ feels: 30 }), { seed: 's' + i });
    assert.ok(o.slots.outer, 'outer required');
    assert.notEqual(o.slots.bottom?.sub, 'shorts'); assert.notEqual(o.slots.shoes?.sub, 'sandals');
  }
});

test('hot day has no layer, sweater or boots', () => {
  for (let i = 0; i < 40; i++) {
    const o = buildOutfit(closet, ctx({ feels: 88, occasion: 'easy' }), { seed: 's' + i });
    assert.ok(!o.slots.outer); assert.notEqual(o.slots.top?.sub, 'sweater'); assert.notEqual(o.slots.shoes?.sub, 'boots');
  }
});

test('rain picks closed shoes', () => {
  for (let i = 0; i < 20; i++) assert.ok(['sneakers', 'boots'].includes(buildOutfit(closet, ctx({ rainChance: 80 }), { seed: 'r' + i }).slots.shoes.sub));
});

test('active day uses activewear', () => {
  const o = buildOutfit(closet, ctx({ occasion: 'active' }), { seed: 'a' });
  assert.ok(o.slots.top.active && o.slots.bottom.active && o.slots.shoes.active);
});

test('big meeting is never a tee with shorts', () => {
  for (let i = 0; i < 40; i++) {
    const o = buildOutfit(closet, ctx({ occasion: 'meeting' }), { seed: 'm' + i });
    assert.notEqual(o.slots.bottom?.sub, 'shorts'); assert.ok(!o.items.some((x) => x.active));
  }
});

test('easy-on-my-waist never picks a structured waistband', () => {
  const c2 = closet.map((i) => (i.sub === 'jeans' || i.sub === 'trousers' ? { ...i, waist: 'structured' } : i.sub === 'skirt' ? { ...i, waist: 'easy' } : i));
  for (let i = 0; i < 40; i++) {
    const o = buildOutfit(c2, ctx({ occasion: 'easy', feels: 66, comfort: 'waist' }), { seed: 'c' + i });
    assert.notEqual((o.slots.bottom || o.slots.dress).waist, 'structured');
  }
});

test('a piece she changed out of is rested; a loved one is favoured', () => {
  const tees = closet.filter((i) => i.sub === 'tee');
  const fb = { [tees[0].id]: { yes: 0, changes: 0, changed: 2 }, [tees[1].id]: { yes: 3, changes: 0, changed: 0 } };
  let bad = 0, good = 0;
  for (let i = 0; i < 60; i++) { const o = buildOutfit(closet, ctx({ occasion: 'easy', feels: 74, fb }), { seed: 'f' + i }); if (o.slots.top?.id === tees[0].id) bad++; if (o.slots.top?.id === tees[1].id) good++; }
  assert.ok(good > bad * 2, `${good} vs ${bad}`);
});

test('pinning one piece still yields distinct looks, and alternatives keep the rest', () => {
  const dress = closet.find((i) => i.sub === 'dress');
  const looks = suggest(closet, ctx({ feels: 45 }), 3, { locked: { dress } });
  assert.ok(looks.length >= 2); assert.ok(looks.every((o) => o.slots.dress.id === dress.id));
  assert.equal(new Set(looks.map((o) => o.items.map((x) => x.id).sort().join())).size, looks.length);
  const alts = alternatives(closet, ctx({ feels: 45 }), looks[0].slots, 'shoes');
  assert.ok(alts.length >= 2 && alts.every((a) => a.cat === 'shoes' && a.id !== looks[0].slots.shoes.id));
  assert.match(lookName(looks[0], ctx(), 0), /^Saturday in /);
});

test('same day gives the same outfit; yesterday\'s pieces rest', () => {
  const a = buildOutfit(closet, ctx(), { seed: 'x' }), b = buildOutfit(closet, ctx(), { seed: 'x' });
  assert.deepEqual(a.items.map((i) => i.id), b.items.map((i) => i.id));
  const worn = closet.map((i) => (i.id === a.slots.top?.id ? { ...i, wears: ['2026-12-25'] } : i));
  if (a.slots.top) assert.notEqual(buildOutfit(worn, ctx(), { seed: 'x', jitter: 0 }).slots.top?.id, a.slots.top.id);
});

test('strict swap changes only the requested piece', () => {
  const a = buildOutfit(closet, ctx({ feels: 45 }), { seed: 'q' });
  const locked = { ...a.slots }; delete locked.shoes;
  const b = buildOutfit(closet, ctx({ feels: 45 }), { locked, strict: true, fill: 'shoes', exclude: new Set([a.slots.shoes.id]), seed: 'q2' });
  assert.notEqual(b.slots.shoes.id, a.slots.shoes.id);
  for (const k of Object.keys(locked)) assert.equal(b.slots[k].id, a.slots[k].id);
  assert.deepEqual(Object.keys(b.slots).sort(), Object.keys(a.slots).sort());
});

test('suggest returns distinct looks; empty closet returns none', () => {
  const s = suggest(closet, ctx(), 3);
  assert.equal(s.length, 3);
  assert.equal(new Set(s.map((o) => [o.slots.top?.id, o.slots.bottom?.id, o.slots.dress?.id, o.slots.outer?.id].join())).size, 3);
  assert.deepEqual(suggest([], ctx(), 3), []);
  assert.equal(buildOutfit([it('tee', '#fff')], ctx()), null);
});

test('gaps finds missing staples and credits owned ones', () => {
  const g = gaps(closet);
  assert.ok(g.find((x) => x.id === 'white-tee').have);
  assert.ok(!g.find((x) => x.id === 'belt').have);
  assert.ok(g.find((x) => x.id === 'flats').unlocks > 0);
});

test('weather thresholds', () => {
  assert.equal(weatherNeeds(30).outer, 'required'); assert.equal(weatherNeeds(72).outer, 'none'); assert.equal(weatherNeeds(null).warmth, 2);
});

test('calendar: recurring, all-day, cancelled, keywords', () => {
  const ics = ['BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'SUMMARY:Team standup', 'DTSTART;TZID=America/Chicago:20260105T090000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=America/Chicago:20261223T090000', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Client pitch\\, Acme', 'DTSTART:20261228T150000', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Pilates', 'DTSTART:20261229T070000', 'STATUS:CANCELLED', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Long title that is', ' folded', 'DTSTART;VALUE=DATE:20261230', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Biweekly', 'DTSTART:20261201T100000', 'RRULE:FREQ=WEEKLY;INTERVAL=2', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const ev = parseIcs(ics);
  const on = (d) => eventsOn(ev, new Date(d + 'T12:00:00'));
  assert.deepEqual(on('2026-12-28').map((e) => e.title), ['Team standup', 'Client pitch, Acme']);
  assert.equal(occasionFrom(on('2026-12-28'), new Date('2026-12-28T12:00')).occasion, 'meeting');
  assert.equal(on('2026-12-23').length, 0, 'EXDATE respected');
  assert.deepEqual(on('2026-12-29').map((e) => e.title), ['Biweekly'], 'cancelled dropped, biweekly hits');
  assert.equal(on('2026-12-22').length, 0, 'biweekly skips off week');
  assert.ok(on('2026-12-30').some((e) => e.allDay && e.title === 'Long title that isfolded'), 'folded line + all-day');
  assert.equal(occasionFrom([], new Date('2026-12-26T12:00')).occasion, 'easy');
});

test('cycle phases', () => {
  const c = { on: true, lastStart: '2026-12-01', length: 28, period: 5 };
  assert.equal(cyclePhase(c, '2026-12-02').phase, 'menstrual');
  assert.equal(cyclePhase(c, '2026-12-14').phase, 'ovulatory');
  assert.equal(cyclePhase(c, '2026-12-27').phase, 'late luteal');
  assert.equal(cyclePhase(c, '2026-12-29').day, 1);
  assert.equal(cyclePhase({ ...c, on: false }, '2026-12-02'), null);
});

import { fromAddress, cleanTitle, normalise } from '../src/link.js';
test('a shop link gives a sensible name and brand without any network', () => {
  assert.deepEqual(fromAddress('https://christydawn.com/products/the-brynne-dress-midnight-picnic'), { brand: 'Christydawn', name: 'The Brynne Dress Midnight Picnic' });
  assert.equal(fromAddress('https://www.quince.com/women/european-linen-skort?color=red').name, 'European Linen Skort');
  assert.equal(cleanTitle('The Brynne Dress | Midnight Picnic – Christy Dawn', 'Christy Dawn'), 'The Brynne Dress');
  assert.equal(cleanTitle("Women's Dasher NZ - Blizzard | Allbirds", 'Allbirds'), "Women's Dasher NZ");
  assert.equal(cleanTitle('Inez Sweater', 'sønderhaus'), 'Inez Sweater');
  assert.equal(normalise('look at this https://kotn.com/products/mina-tee?utm_source=ig&variant=12#reviews'), 'https://kotn.com/products/mina-tee?variant=12');
  assert.equal(normalise('kotn.com/products/mina-tee'), 'https://kotn.com/products/mina-tee');
  assert.throws(() => normalise('not a link'));
});

import { parseReceipt } from '../src/receipt.js';
test('a receipt becomes a list of pieces with prices, without totals or payment lines', () => {
  const r = parseReceipt(['MADEWELL', '123 Main Street Naperville IL', '12/20/2026 3:41 PM', '', '00451236 PERFECT VINTAGE JEAN   128.00 T', 'WHISPER COTTON TEE ........ $24.50', '1 @ LEATHER BELT 48,00', 'RETURN SCARF -20.00', 'SUBTOTAL 200.50', 'TAX 14.04', 'TOTAL $214.54', 'VISA ****1234 214.54', 'ITEMS SOLD 3', 'Thank you'].join('\n'));
  assert.equal(r.store, 'Madewell'); assert.equal(r.date, '2026-12-20');
  assert.deepEqual(r.lines, [{ name: 'Perfect Vintage Jean', price: 128 }, { name: 'Whisper Cotton Tee', price: 24.5 }, { name: 'Leather Belt', price: 48 }]);
  assert.deepEqual(parseReceipt('').lines, []);
});
