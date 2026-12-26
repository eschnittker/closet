import { h, visual } from '../ui.js';
import { S, live } from '../state.js';
import { gaps, insights, nameOf, CATS } from '../engine.js';
import { garmentSvg } from '../garments.js';
import { iso } from '../context.js';
import { editItem } from './closet.js';

export function gapsView() {
  const closet = live();
  const g = gaps(closet), ins = insights(closet, iso(new Date()));
  const missing = g.filter((x) => !x.have).sort((a, b) => b.unlocks - a.unlocks);
  const have = g.filter((x) => x.have);
  return h('section', { class: 'gaps' },
    h('header', { class: 'masthead' },
      h('div', {}, h('p', { class: 'eyebrow' }, `${have.length} of ${g.length} staples covered`), h('h1', { class: 'display' }, 'The ', h('em', {}, 'Missing'), ' Pieces'))),
    h('p', { class: 'lede' }, missing.length
      ? 'Ranked by how many pieces you already own that each one would pair with. Buy from the top; skip anything that is not you.'
      : 'Every staple is covered. Anything you buy now is for joy, not need.'),
    h('div', { class: 'gap-list' }, ...missing.map((m, i) => h('article', { class: 'gap', style: { '--i': i } },
      h('span', { class: 'ghost', html: garmentSvg(m.sub, m.color) }),
      h('div', {},
        h('span', { class: 'rank' }, String(i + 1).padStart(2, '0')),
        h('h3', {}, m.name), h('p', {}, m.why),
        h('p', { class: 'fine' }, m.unlocks ? `Pairs with ${m.unlocks} piece${m.unlocks === 1 ? '' : 's'} you own` : 'A foundation to build on'))))),
    ins.notes.length ? h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, 'The honest read'), h('ul', { class: 'why' }, ...ins.notes.map((n) => h('li', {}, n)))) : null,
    h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, 'The balance'),
      h('div', { class: 'balance' }, ...CATS.map(([c, l]) => h('div', {}, h('strong', {}, ins.counts[c]), h('span', {}, l))))),
    ins.idle.length ? h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, `Gathering dust · ${ins.idle.length}`),
      h('p', { class: 'fine' }, 'Not worn in 45 days (or never logged). Wear it this month or let it go.'),
      h('div', { class: 'idle' }, ...ins.idle.slice(0, 12).map((it) => h('button', { class: 'tile sm', title: nameOf(it), onclick: () => editItem(it) }, visual(it))))) : null,
    have.length ? h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, 'Already covered'),
      h('ul', { class: 'covered' }, ...have.map((x) => h('li', {}, '✓ ', x.name, h('span', { class: 'muted' }, ' · ' + nameOf(x.have)))))) : null);
}
