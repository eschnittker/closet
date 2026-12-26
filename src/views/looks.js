// Bring a piece back: one underworn piece, up to three different ways to wear it.
import { h, board, visual, wordmark, icon } from '../ui.js';
import { S, render, go, live, dayContext } from '../state.js';
import { suggest, lookName, lookRole, nameOf, catOf, TYPES } from '../engine.js';
import { iso } from '../context.js';

const display = (it) => it.name || nameOf(it);
const MAIN = ['dress', 'top', 'bottom', 'outer'];
const days = (it, today) => (it.wears?.length ? Math.round((new Date(today) - new Date(it.wears[it.wears.length - 1])) / 864e5) : 9999);

// The pieces most in need of a comeback: never logged first, then longest unworn.
function forgotten(closet) {
  const today = iso(new Date());
  return closet.filter((i) => MAIN.includes(catOf(i))).sort((a, b) => days(b, today) - days(a, today) || (a.created || 0) - (b.created || 0));
}

// What makes this look different from the piece on its own, in plain words.
function describe(o, subject) {
  const parts = [o.slots.outer, o.slots.top, o.slots.bottom, o.slots.dress].filter((i) => i && i.id !== subject.id).slice(0, 1).map((i) => `the ${display(i).toLowerCase()}`);
  if (o.slots.shoes) parts.push(TYPES[o.slots.shoes.sub].label.split(' /')[0].toLowerCase());
  return parts.length ? 'With ' + parts.join(' and ') : 'On its own';
}

export function looksView() {
  const closet = live();
  const pool = forgotten(closet);
  const subject = closet.find((i) => i.id === S.subject) || pool[0];
  const head = h('div', { class: 'top' }, wordmark(), h('button', { class: 'icon-btn', 'aria-label': 'Journal', onclick: () => go('journal') }, icon('journal')));
  if (!subject) {
    return h('section', {}, head, h('h1', { class: 'title' }, 'Looks'),
      h('p', { class: 'sub' }, 'Once a few pieces have photos, pick one here and see up to three ways to wear it.'),
      h('button', { class: 'btn primary', onclick: () => go('closet') }, 'Go to my closet'));
  }
  const ctx = dayContext(1);
  const looks = suggest(closet, ctx, 3, { locked: { [catOf(subject)]: subject }, seed: 'looks:' + subject.id + ':' + ctx.date });
  const never = !subject.wears?.length;
  const ways = ['', 'one way', 'two ways', 'three ways'][looks.length];
  return h('section', {}, head,
    h('div', {}, h('h1', { class: 'title' }, 'Still thinking about her?'),
      h('p', { class: 'sub' }, looks.length ? `Your ${display(subject).toLowerCase()}, ${ways} to wear it tomorrow.` : `Your ${display(subject).toLowerCase()} has nothing to go with it yet.`),
      h('p', { class: 'fine' }, never ? 'No wears logged yet.' : `Last worn ${days(subject, iso(new Date()))} days ago.`)),
    h('div', { class: 'picker', 'aria-label': 'Choose another piece' }, ...[subject, ...pool.filter((i) => i.id !== subject.id)].slice(0, 12).map((it) => h('button', { class: it.id === subject.id ? 'on' : '', 'aria-label': display(it), onclick: () => { S.subject = it.id; render(); } }, h('span', { class: 'tile' }, visual(it))))),
    looks.length ? h('div', {}, ...looks.map((o, i) => h('button', {
      class: 'lookrow',
      // Open the look on Tomorrow with this piece pinned, ready to "Add to tomorrow".
      onclick: () => { S.pin = subject.id; S.dayOffset = 1; S.look = { key: '', idx: 0, picked: {} }; S.wantIdx = i; go('tomorrow'); },
    }, board(o, { mini: true }),
      h('div', {}, h('p', { class: 'eyebrow' }, `Look ${i + 1} · ${lookRole(o)}`), h('h3', {}, lookName(o, ctx, i)), h('p', { class: 'sub' }, describe(o, subject)),
        h('span', { class: 'link' }, 'See the look', icon('next'))))))
      : h('p', { class: 'sub' }, 'Photograph a piece or two that could go with it and the looks will appear here.'),
    looks.length === 1 ? h('p', { class: 'fine' }, 'Only one workable look with what is available, so that is the one shown.') : null);
}
