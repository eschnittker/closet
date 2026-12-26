// The live product review's scenarios, pinned as fixed inputs (sample closet, fixed weather).
import test from 'node:test';
import assert from 'node:assert/strict';
import { suggest, buildOutfit, lessonAbout, TYPES } from '../src/engine.js';

const S = [
  ['dress', 'Gingham dress', '#59627a', { print: 'gingham', waist: 'easy' }], ['cardigan', 'Cropped cardigan', '#d9c8a9', { comfort: 3 }],
  ['flats', 'Penny loafers', '#5b2a22'], ['crossbody', 'Oxblood satchel', '#5c1f24'], ['jacket', 'Field jacket', '#5b6138'],
  ['jewelry', 'Gold hoops', '#c9a24e', { formality: 2 }], ['shirt', 'Eyelet blouse', '#eadfc8'], ['jeans', 'Wide-leg jeans', '#2a3550', { waist: 'structured' }],
  ['boots', 'Ankle boots', '#7a4526'], ['skirt', 'Pleated skirt', '#5f6638', { waist: 'easy', warmth: 2 }], ['sweater', 'Merlot jumper', '#6a1f2c'], ['scarf', 'Floral scarf', '#b5552f', { warmth: 2 }],
];
const closet = S.map(([sub, name, color, extra], i) => { const t = TYPES[sub]; return { id: 's' + i, sub, cat: t.cat, name, color, warmth: t.w ?? 2, formality: t.f ?? 2, comfort: t.c ?? 2, wears: [], ...extra }; });
const by = (name) => closet.find((i) => i.name === name);
const ctx = (o = {}) => ({ date: '2026-12-27', occasion: 'easy', feels: 50, rainChance: 0, ...o });
const SIG = ['dress', 'top', 'bottom', 'outer', 'shoes'];
const sig = (o) => SIG.map((k) => o.slots[k]?.id || '').join('|');
const show = (o) => SIG.map((k) => o.slots[k]?.name).filter(Boolean).join(' + ');

for (const feels of [34, 50, 62]) {
  test(`styling the gingham dress at ${feels}°: every look differs by garment, layer or shoes`, () => {
    const dress = by('Gingham dress');
    const looks = suggest(closet, ctx({ feels }), 3, { locked: { dress }, seed: 'looks' });
    console.log(`  dress @${feels}:`); looks.forEach((o) => console.log('   ', show(o), o.indoor ? '[indoors]' : '', '|', o.lesson.title));
    assert.ok(looks.length >= 2, 'at least two honest looks');
    assert.ok(looks.every((o) => o.slots.dress.id === dress.id), 'the chosen piece stays fixed');
    assert.equal(new Set(looks.map(sig)).size, looks.length, 'no accessory-only variations');
    assert.ok(new Set(looks.map((o) => (o.slots.outer || o.slots.top)?.id)).size >= 2, 'the layer changes across the set');
    assert.equal(new Set(looks.map((o) => o.lesson.key)).size, looks.length, 'each look teaches something different');
  });
}

test('wide-leg jeans and the cropped cardigan also get distinct looks', () => {
  for (const name of ['Wide-leg jeans', 'Cropped cardigan']) {
    const it = by(name);
    const looks = suggest(closet, ctx(), 3, { locked: { [it.cat]: it }, seed: 'looks' });
    console.log(`  ${name}:`); looks.forEach((o) => console.log('   ', show(o), '|', o.lesson.title));
    assert.ok(looks.length >= 2); assert.equal(new Set(looks.map((o) => sig(o).split('|').slice(0, 4).join('|'))).size, looks.length, 'not shoes-only');
    assert.ok(!looks.some((o) => o.slots.top?.sub === 'sweater' && o.slots.outer?.sub === 'cardigan'), 'no thick knit under the cardigan');
  }
});

test('Tomorrow: the three suggestions do not all share the same jumper', () => {
  for (const feels of [34, 50, 62]) {
    const looks = suggest(closet, ctx({ feels }), 3, { seed: 't' + feels });
    console.log(`  tomorrow @${feels}:`); looks.forEach((o) => console.log('   ', show(o), o.indoor ? '[indoors]' : '', '|', o.lesson.title));
    assert.ok(looks.length >= 2);
    const heroes = looks.map((o) => (o.slots.dress || o.slots.top).id);
    assert.ok(new Set(heroes).size >= 2, 'variety across the set');
  }
});

test('no thick knit under the cable cardigan', () => {
  for (const feels of [34, 50, 62]) for (let i = 0; i < 30; i++) {
    const o = buildOutfit(closet, ctx({ feels }), { seed: 'b' + i, jitter: 1 });
    assert.ok(!(o.slots.top?.sub === 'sweater' && o.slots.outer?.sub === 'cardigan'), show(o));
  }
});

test('a freezing day with no warm coat is called an indoor look, and never claims warmth', () => {
  const looks = suggest(closet, ctx({ feels: 34 }), 3, { seed: 'cold' });
  for (const o of looks) {
    assert.ok(o.indoor, 'no piece in this closet is recorded as a warm coat');
    assert.match(o.context[0], /for indoors/);
    assert.doesNotMatch(o.lesson.text + o.context.join(' '), /real work|keeps? you warm/);
  }
});

test('switching boots for loafers changes the styling note', () => {
  const dress = by('Gingham dress'), outer = by('Field jacket'), bag = by('Oxblood satchel');
  const a = buildOutfit(closet, ctx(), { locked: { dress, outer, bag, shoes: by('Ankle boots') }, strict: true });
  const b = buildOutfit(closet, ctx(), { locked: { dress, outer, bag, shoes: by('Penny loafers') }, strict: true });
  const la = lessonAbout(a, ['shoes']), lb = lessonAbout(b, ['shoes']);
  console.log('  boots:', la.text); console.log('  loafers:', lb.text);
  assert.notEqual(la.text, lb.text);
  assert.match(la.text, /hem catches/); assert.match(lb.text, /more space below the hem/); assert.match(lb.text, /satchel/);
});
