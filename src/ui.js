// Small DOM helpers shared by every screen.
import { garmentSvg } from './garments.js';
import { photoUrl } from './store.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

// A piece of clothing: its photo if it has one, a drawn silhouette if not.
export function visual(it) {
  const url = photoUrl(it);
  if (url) return h('img', { class: 'piece-img' + (it.cut === false ? ' raw' : ''), src: url, alt: it.name || it.sub, draggable: false });
  return h('span', { class: 'piece-svg', html: garmentSvg(it.sub, it.color) });
}

export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('out'), 2200);
  setTimeout(() => t.remove(), 2700);
}

export function sheet(content, { wide } = {}) {
  const close = () => { wrap.classList.add('closing'); setTimeout(() => wrap.remove(), 220); };
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true' },
      h('button', { class: 'sheet-x', 'aria-label': 'Close', onclick: close }, '×'), content));
  document.body.append(wrap);
  return { close, el: wrap };
}

// Three-step choice, e.g. Light / Mid / Warm.
export function seg(labels, value, onpick) {
  const el = h('div', { class: 'seg', role: 'radiogroup' });
  labels.forEach(([val, label]) => el.append(h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(val === value), class: val === value ? 'on' : '',
    onclick: () => { [...el.children].forEach((c) => { c.classList.remove('on'); c.setAttribute('aria-checked', 'false'); }); const b = el.children[labels.findIndex((l) => l[0] === val)]; b.classList.add('on'); b.setAttribute('aria-checked', 'true'); onpick(val); },
  }, label)));
  return el;
}

// The flat lay. Positions are % of the board; pieces overlap a little, like real ones do.
const LAYOUTS = {
  sepOuter: { outer: [2, 2, 47, -5], top: [45, 7, 44, 4], bottom: [24, 43, 40, -2], shoes: [64, 65, 30, 7], bag: [1, 60, 26, -8], accessory: [72, 45, 19, 11] },
  sep: { top: [26, 2, 47, -2], bottom: [30, 41, 41, 2], shoes: [67, 66, 29, 7], bag: [3, 54, 27, -8], accessory: [73, 34, 19, 10] },
  dressOuter: { outer: [1, 4, 43, -6], dress: [38, 4, 50, 3], shoes: [66, 68, 29, 7], bag: [4, 60, 27, -8], accessory: [12, 44, 18, -10] },
  dress: { dress: [22, 3, 56, -2], shoes: [68, 68, 28, 7], bag: [2, 56, 27, -8], accessory: [74, 30, 18, 10] },
};
const ORDER = ['outer', 'dress', 'top', 'bottom', 'bag', 'accessory', 'shoes'];

export function board(outfit, { onpiece, mini } = {}) {
  const s = outfit.slots;
  const layout = LAYOUTS[(s.dress ? 'dress' : 'sep') + (s.outer ? 'Outer' : '')];
  const el = h('div', { class: 'board' + (mini ? ' mini' : '') });
  ORDER.filter((k) => s[k]).forEach((slot, i) => {
    const [x, y, w, r] = layout[slot];
    const tall = slot === 'dress' ? 1.55 : 1.2;
    el.append(h(onpiece ? 'button' : 'div', {
      class: 'piece', type: onpiece ? 'button' : null, 'data-slot': slot,
      'aria-label': onpiece ? `Swap ${s[slot].name || slot}` : null,
      style: { left: x + '%', top: y + '%', width: w + '%', aspectRatio: `1 / ${tall}`, '--r': r + 'deg', '--i': i },
      onclick: onpiece ? () => onpiece(slot, s[slot]) : null,
    }, visual(s[slot])));
  });
  return el;
}
