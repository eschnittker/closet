// Small DOM helpers and shared pieces of the Selvedge look.
import { garmentSvg } from './garments.js';
import { photoUrl, refUrl } from './store.js';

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

const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const ICON = {
  home: svg('<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'),
  hanger: svg('<path d="M12 8.5V7.6c1.2-.5 2-1.300 2-2.400a2 2 0 0 0-4 0"/><path d="M12 8.5 3.500 15.200c-.9.700-.4 2 .7 2h15.600c1.100 0 1.600-1.300.7-2z"/>'),
  looks: svg('<rect x="7" y="3.500" width="13" height="13" rx="1"/><path d="M4 7.500v12a1 1 0 0 0 1 1h12"/><path d="m8 14 3.500-3.500 3 3 2-2 3.500 3.500"/>'),
  journal: svg('<path d="M12 6.500C10.500 5 8 4.500 4 4.500v13c4 0 6.500.5 8 2 1.500-1.500 4-2 8-2v-13c-4 0-6.500.5-8 2zM12 6.500v13"/>'),
  layers: svg('<path d="m12 4 8 4-8 4-8-4z"/><path d="m4 12 8 4 8-4M4 16l8 4 8-4"/>'),
  back: svg('<path d="m14.500 5-7 7 7 7"/>'), next: svg('<path d="m9.500 5 7 7-7 7"/>'),
  swap: svg('<path d="M5 8h13l-3-3M19 16H6l3 3"/>'), cal: svg('<rect x="4" y="5.500" width="16" height="14" rx="1.500"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4M12 12.500v4M10 14.500h4"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/>'),
  moon: svg('<path d="M19 14.500A7.500 7.500 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>'), check: svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 'stroke-width="2.400"'),
  heart: svg('<path d="M12 20s-7-4.500-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.500-7 10-7 10z"/>'), plus: svg('<path d="M12 5v14M5 12h14"/>'),
  bow: `<svg viewBox="0 0 48 34" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M24 15c-4-7-13-11-18-9-3 1.200-2 6 1 9s11 3 17 0z"/><path d="M24 15c4-7 13-11 18-9 3 1.200 2 6-1 9s-11 3-17 0z"/><path d="M24 15c-3 4-8 10-13 15M24 15c3 4 8 10 13 15M22 14.500c-2 4-3 9-3 15M26 14.500c2 4 3 9 3 15"/><ellipse cx="24" cy="14.800" rx="2.400" ry="2.800" fill="currentColor" stroke="none"/></svg>`,
};
export const icon = (name, cls = 'ic') => h('span', { class: cls, html: ICON[name] });
export const wordmark = () => h('span', { class: 'wordmark' }, 'Selvedge');

// Replace an element's children, skipping the false / null / undefined that `cond && node` leaves behind.
export const put = (el, ...kids) => { el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false)); return el; };

// A piece of clothing: its photo if it has one, a drawn stand-in if not.
export function visual(it, { decorative } = {}) {
  const url = photoUrl(it);
  if (url) return h('img', { class: 'piece-img' + (it.cut === false ? ' raw' : ''), src: url, alt: decorative ? '' : it.name || it.sub, draggable: false });
  const ref = refUrl(it);
  if (ref) return h('img', { class: 'piece-img refshot', src: ref, alt: decorative ? '' : `Shop photo of ${it.name || it.sub}`, draggable: false });
  // No photo yet: an honest empty space, never a drawing standing in for the real thing.
  return h('span', { class: 'nophoto', 'aria-hidden': 'true' });
}

export function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('out'), 2400);
  setTimeout(() => t.remove(), 2900);
}

export function sheet(content, { wide, full } = {}) {
  const opener = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    document.removeEventListener('keydown', onKey, true);
    wrap.classList.add('closing'); setTimeout(() => wrap.remove(), 200);
    // Give focus back to whatever opened the sheet, if it is still on the page.
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
  };
  const box = h('div', { class: 'sheet' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', tabindex: '-1' },
    h('button', { class: 'sheet-x', 'aria-label': 'Close', onclick: close }, '×'), content);
  const wrap = h('div', { class: 'sheet-wrap' + (full ? ' full' : ''), onclick: (e) => { if (e.target === wrap) close(); } }, box);
  const focusables = () => [...box.querySelectorAll('button, [href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && e.offsetParent !== null);
  const onKey = (e) => {
    if (wrap !== [...document.querySelectorAll('.sheet-wrap')].pop()) return; // only the top sheet listens
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(); if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  document.body.append(wrap);
  // Name the dialog after its heading (set now and again once async content has replaced it).
  const name = () => { const hd = box.querySelector('h1, h2, .r-mark'); if (hd) box.setAttribute('aria-label', hd.textContent.trim()); };
  name(); new MutationObserver(name).observe(box, { childList: true, subtree: true });
  box.focus({ preventScroll: true });
  return { close, el: wrap };
}

// One-of-many choice drawn as pills.
export function seg(labels, value, onpick) {
  const el = h('div', { class: 'seg', role: 'radiogroup' });
  const paint = (val) => [...el.children].forEach((c, i) => { const on = labels[i][0] === val; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); });
  labels.forEach(([val, label]) => el.append(h('button', { type: 'button', role: 'radio', onclick: () => { paint(val); onpick(val); } }, label)));
  paint(value);
  return el;
}

// Radio rows, as on the "How do you want to feel?" screen. Tapping the selected row clears it when allowed.
export function radios(options, value, onpick, { clearable } = {}) {
  const el = h('div', { class: 'radios', role: 'radiogroup' });
  const paint = (val) => [...el.children].forEach((c, i) => { const on = options[i][0] === val; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); });
  let cur = value;
  options.forEach(([val, label, sub]) => el.append(h('button', { type: 'button', role: 'radio', class: 'radio', onclick: () => { cur = clearable && cur === val ? null : val; paint(cur); onpick(cur); } },
    h('i', {}), h('span', {}, label, sub && h('small', {}, sub)))));
  paint(value);
  return el;
}

// The flat lay: an upright 354 x 338 canvas, every piece at 0 degrees, the group scaled as one unit.
// Boxes are [left, top, width, height] in canvas units, listed back to front.
const W = 354, H = 338;
const LAYOUTS = {
  dressOuter: { dress: [0, 0, 214, 338], outer: [149, 0, 198, 193], accessory: [223, 173, 42, 29], bag: [148, 207, 127, 126], shoes: [272, 207, 81, 126] },
  dress: { dress: [8, 0, 214, 338], accessory: [262, 150, 46, 40], bag: [222, 12, 124, 128], shoes: [240, 207, 100, 126] },
  sepOuter: { bottom: [28, 142, 132, 196], top: [0, 0, 178, 168], outer: [156, 0, 198, 193], accessory: [226, 178, 42, 29], bag: [158, 212, 112, 121], shoes: [272, 207, 81, 126] },
  sep: { bottom: [196, 0, 150, 338], top: [0, 0, 208, 200], accessory: [150, 188, 42, 29], bag: [10, 216, 112, 117], shoes: [118, 207, 84, 126] },
};

export function board(outfit, { onpiece, mini } = {}) {
  const s = outfit.slots;
  // A jumper worn over a dress sits where the layer would.
  const over = s.dress && s.top && !s.outer;
  const layout = over ? { ...LAYOUTS.dressOuter, top: LAYOUTS.dressOuter.outer } : LAYOUTS[(s.dress ? 'dress' : 'sep') + (s.outer ? 'Outer' : '')];
  const el = h('div', { class: 'board' + (mini ? ' mini' : '') });
  // One piece on its own sits in the middle, not in half an empty board.
  const solo = Object.keys(s).length === 1 ? { [Object.keys(s)[0]]: [70, 0, 214, 338] } : null;
  ['dress', 'bottom', 'top', 'outer', 'accessory', 'bag', 'shoes'].filter((k) => s[k] && layout[k]).forEach((slot, i) => {
    const [x, y, w, ht] = (solo || layout)[slot];
    el.append(h(onpiece ? 'button' : 'div', {
      class: 'piece', type: onpiece ? 'button' : null, 'data-slot': slot,
      'aria-label': onpiece ? `Switch the ${s[slot].name || slot}` : null,
      style: { left: (x / W) * 100 + '%', top: (y / H) * 100 + '%', width: (w / W) * 100 + '%', height: (ht / H) * 100 + '%', '--i': i },
      onclick: onpiece ? () => onpiece(slot, s[slot]) : null,
    }, visual(s[slot])));
  });
  return el;
}
