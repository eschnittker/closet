// Tomorrow (or Today in the morning): the outfit first, then just enough context to decide.
import { h, board, toast, sheet, visual, wordmark, icon, radios } from '../ui.js';
import { S, render, go, live, dayContext, reload, setDayPref, savePlan, clearPlan, confirmWear, resolve, idsOf } from '../state.js';
import { suggest, buildOutfit, alternatives, lookName, lessonAbout, OCCASIONS, nameOf } from '../engine.js';
import { describeCode, toUnit } from '../context.js';
import { saveSettings } from '../store.js';
import { loadSample } from '../sample.js';
import { startAdd } from './closet.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const COMFORT = { soft: 'Soft layers', move: 'Room to move', waist: 'Easy on my waist' };
const SLOT = { top: 'top', bottom: 'bottom', dress: 'dress', outer: 'layer', shoes: 'shoes', bag: 'bag', accessory: 'accessory' };
const display = (it) => it.name || nameOf(it);

let wakeLock = null;
async function setBedside(on) {
  S.bedside = on;
  try { if (on) wakeLock = await navigator.wakeLock?.request('screen'); else { await wakeLock?.release(); wakeLock = null; } } catch {}
  render();
}

// Up to three looks for the day, with any single-piece switches applied.
function looksFor(ctx) {
  const closet = live();
  const key = [ctx.date, ctx.occasion, ctx.comfort, S.pin, S.shuffle].join(':');
  if (S.look.key !== key) { S.look = { key, idx: S.wantIdx ?? 0, picked: {} }; S.wantIdx = null; }
  const pin = S.pin && closet.find((i) => i.id === S.pin);
  // A pinned piece uses the same seed as the Looks tab, so the look you tapped there is the look you get here.
  const seed = pin && !S.shuffle ? 'looks:' + pin.id + ':' + ctx.date : key;
  const list = suggest(closet, ctx, 3, { seed, locked: pin ? { [pin.cat]: pin } : {} });
  list.forEach((o, i) => {
    const sw = S.look.picked[i];
    if (!sw) return;
    const again = buildOutfit(closet, ctx, { locked: { ...o.slots, ...sw }, strict: true, seed: key });
    if (again) { again.switched = Object.keys(sw); again.name = o.name; again.lesson = again.lessons.find((l) => l.key === o.lesson?.key) || again.lessons[0]; list[i] = again; }
  });
  return list;
}

// "Switch the shoes": everything else stays put.
function switchSheet(ctx, outfit, idx, slot) {
  const alts = alternatives(live(), ctx, outfit.slots, slot);
  const cur = outfit.slots[slot];
  const tile = (it, isCur) => h('button', { class: 'card' + (isCur ? ' cur' : ''), onclick: () => { if (!isCur) { (S.look.picked[idx] ||= {})[slot] = it; render(); } s.close(); } },
    h('span', { class: 'tile' }, visual(it), isCur && h('span', { class: 'tick' }, icon('check'))),
    h('b', {}, display(it)), isCur ? h('span', { class: 'm' }, 'Current') : h('span', { class: 'link' }, 'Try this', icon('next')));
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title' }, `Switch the ${SLOT[slot]}`), h('p', { class: 'sub' }, 'Everything else stays put.'),
    h('div', { class: 'stage' }, board(outfit, { mini: true })), h('hr', { class: 'rule' }),
    alts.length ? h('div', { class: 'alts' }, tile(cur, true), ...alts.map((a) => tile(a, false)))
      : h('p', { class: 'sub' }, `This is the only ${SLOT[slot]} that works with the rest right now.`)));
}

// "How do you want to feel?" — the plan and the comfort need are chosen independently.
function feelSheet(ctx) {
  let occasion = ctx.occasion, comfort = ctx.comfort;
  const wx = ctx.wx, u = S.settings.unit, d = ctx.day;
  const tip = ctx.cycle && ['menstrual', 'late luteal'].includes(ctx.cycle.phase) && !comfort;
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'row between' }, h('h2', { class: 'title' }, 'How do you want', h('br'), 'to feel?'),
      wx && h('div', { class: 'label', style: { textAlign: 'center' } }, describeCode(wx.code).icon, h('br'), `${toUnit(wx.feels, u)}°${u}`)),
    h('p', { class: 'sub' }, `${S.dayOffset ? 'Tomorrow' : 'Today'}, ${MONTHS[d.getMonth()]} ${d.getDate()} · ${S.settings.loc?.name?.split(',')[0] || ''}`),
    h('hr', { class: 'rule' }), h('p', { class: 'label' }, 'The plan'),
    ctx.events.length ? h('p', { class: 'fine' }, 'On your calendar: ' + ctx.events.slice(0, 3).map((e) => e.title).join(', ')) : null,
    radios(Object.entries(OCCASIONS).map(([k, o]) => [k, o.label]), occasion, (v) => { occasion = v; }),
    h('hr', { class: 'rule' }), h('p', { class: 'label' }, 'What matters most for comfort?'),
    radios(Object.entries(COMFORT), comfort, (v) => { comfort = v; }, { clearable: true }),
    tip ? h('p', { class: 'fine' }, `Day ${ctx.cycle.day} of your cycle. If you want it, “Easy on my waist” is right there. I will not choose it for you.`) : null,
    h('p', { class: 'fine' }, 'Your comfort notes stay private, on this device.'),
    h('button', { class: 'btn primary', onclick: () => { setDayPref(ctx.date, { occasion, comfort }); s.close(); render(); } }, icon('hanger'), 'Show my look')));
}

// The receipt: everything on it is already yours.
function receipt(ctx, outfit) {
  const d = ctx.day, mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  const s = sheet([
    h('div', { class: 'receipt' }, h('i', { class: 'tape' }), wordmark(), h('hr', { class: 'dash' }),
      h('div', {}, h('h2', { class: 'title sm' }, `Saved for ${DAYS[d.getDay()]}`),
        h('p', { class: 'mono' }, `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}  /  ${outfit.items.length} pieces`)),
      h('ul', { class: 'lines' }, ...outfit.items.map((i) => h('li', {}, h('span', { class: 'thumb' }, visual(i)), display(i), h('span', { class: 'mono' }, 'Owned')))),
      h('hr', { class: 'dash' }), h('div', { class: 'total' }, h('b', {}, 'New spending'), h('strong', {}, '$0.00')), h('hr', { class: 'dash' }),
      h('p', { class: 'label', style: { color: 'var(--oxblood)' } }, 'See you in the morning!'),
      h('i', { class: 'barcode' }), h('p', { class: 'mono' }, `FM · ${mm}${dd} · AY`)),
    h('button', { class: 'btn primary', onclick: () => s.close() }, 'View outfit'),
  ], { full: true });
}

function welcome(hasPieces) {
  return h('section', { class: 'welcome' }, h('div', { class: 'top' }, wordmark()),
    h('h1', { class: 'title' }, hasPieces ? 'Photos first.' : 'Everything here is already yours.'),
    h('p', { class: 'sub' }, hasPieces
      ? 'Your pieces are listed, but looks are built only from pieces with a real photo. Photograph a top, a bottom and a pair of shoes and the first look appears.'
      : 'Photograph a few pieces you really wear. Each evening, pick how you want to feel and get up to three looks from your own closet.'),
    hasPieces ? h('button', { class: 'btn primary', onclick: () => go('closet') }, 'Go to my closet')
      : h('button', { class: 'btn primary', onclick: () => startAdd() }, icon('plus'), 'Add my first pieces'),
    !hasPieces && h('button', { class: 'btn', onclick: async () => { await loadSample(); saveSettings({ sample: true }); await reload(); render(); } }, 'Look around with a sample closet'),
    h('p', { class: 'fine' }, 'Your closet stays on this device. No account.'));
}

export function todayView() {
  const closet = live();
  if (!closet.length) return welcome(S.items.some((i) => !i.pending));
  const ctx = dayContext();
  const log = S.logs[ctx.date];
  const u = S.settings.unit, wx = ctx.wx, wd = wx && describeCode(wx.code);
  const isTomorrow = S.dayOffset === 1;

  const head = h('div', { class: 'top' }, wordmark(),
    h('div', { class: 'row', style: { gap: '2px' } },
      h('button', { class: 'wxchip', onclick: () => go('settings'), 'aria-label': 'Weather and location' },
        wx ? [wd.icon, ' ', S.settings.loc?.name?.split(',')[0], ' ', h('b', {}, toUnit(wx.feels, u) + '°')] : (S.settings.loc?.name?.split(',')[0] || 'Set location')),
    ));
  // Quiet controls under the main action: which day, and bedside mode.
  const dayTabs = h('div', { class: 'row between daybar' },
    h('button', { class: 'link quiet', onclick: () => { S.dayOffset = isTomorrow ? 0 : 1; render(); } }, isTomorrow ? 'Dress me for today instead' : 'Plan tomorrow instead'),
    h('button', { class: 'icon-btn', 'aria-label': 'Bedside mode', onclick: () => setBedside(!S.bedside) }, icon('moon')));
  // A saved plan or a confirmed wear replaces the suggestions.
  const fixedSlots = log?.worn || log?.plan?.slots;
  let outfit, looks = [], idx = 0, fixed = false;
  if (fixedSlots && Object.keys(resolve(fixedSlots)).length >= 2) {
    const slots = resolve(fixedSlots);
    outfit = buildOutfit(S.items, ctx, { locked: slots, strict: true, seed: ctx.date }) || { slots, items: Object.values(slots), context: [] };
    fixed = true;
  } else {
    looks = looksFor(ctx); idx = Math.min(S.look.idx, Math.max(0, looks.length - 1)); outfit = looks[idx];
  }

  if (!outfit) {
    return h('section', {}, head, h('div', { class: 'stack', style: { padding: '30px 0' } },
      h('h2', { class: 'title sm' }, 'Not enough to build a look yet.'),
      h('p', { class: 'sub' }, ctx.occasion === 'active' ? 'Mark a few pieces as activewear so there is something to move in.' : ctx.comfort === 'waist' ? 'Nothing easy on the waist is available. Rate a waistband or two in your closet, or change what matters.' : 'A look needs at least a top and a bottom, or a dress.'),
      h('button', { class: 'btn', onclick: () => feelSheet(ctx) }, 'Change the plan'), h('button', { class: 'btn primary', onclick: () => startAdd() }, 'Add pieces')));
  }

  const name = fixed ? (log.plan?.name || lookName(outfit, ctx, 0)) : outfit.switched?.includes('shoes') ? lookName(outfit, ctx, idx, { shoes: true }) : outfit.name || lookName(outfit, ctx, idx);
  const stage = h('div', { class: 'stage' }, board(outfit, { onpiece: fixed ? null : (slot) => switchSheet(ctx, outfit, idx, slot) }));

  if (S.bedside) {
    return h('section', { class: 'bedside-view', onclick: (e) => { if (!e.target.closest('button')) setBedside(false); } },
      h('span', { class: 'bed-clock' }, new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
      h('p', { class: 'sub' }, `${isTomorrow ? 'Tomorrow' : 'Today'} · ${name}${wx ? ` · ${toUnit(wx.feels, u)}° ${wd.text.toLowerCase()}` : ''}`),
      stage, h('p', { class: 'fine' }, 'Tap anywhere to leave bedside mode'));
  }

  const pager = !fixed && h('div', { class: 'pager' },
    h('div', { class: 'count' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous look', disabled: idx === 0, onclick: () => { S.look.idx = idx - 1; render(); } }, icon('back')),
      `${idx + 1} / ${looks.length}`,
      h('button', { class: 'icon-btn', 'aria-label': 'Next look', disabled: idx >= looks.length - 1, onclick: () => { S.look.idx = idx + 1; render(); } }, icon('next'))),
    outfit.slots.shoes ? h('button', { class: 'link', onclick: () => switchSheet(ctx, outfit, idx, 'shoes') }, icon('swap'), 'Swap shoes')
      : h('button', { class: 'link', onclick: () => { S.shuffle++; render(); } }, icon('swap'), 'New ideas'));

  const lesson = outfit.lessons ? lessonAbout(outfit, outfit.switched || []) : null;
  const pinned = S.pin && !fixed && closet.find((i) => i.id === S.pin);
  const side = h('div', { class: 'side' },
    pinned && h('div', { class: 'pinned' }, h('span', {}, 'Styling your ', h('b', {}, display(pinned))), h('button', { class: 'link', onclick: () => { S.pin = null; render(); } }, 'Clear')),
    h('div', {}, h('h1', { class: 'title' }, name),
      h('div', { class: 'meta' }, h('span', {}, [isTomorrow ? null : 'Today', ctx.event || OCCASIONS[ctx.occasion].label, ctx.comfort && COMFORT[ctx.comfort]].filter(Boolean).join(' · ')),
        !fixed && h('button', { class: 'link edit-plan', onclick: () => feelSheet(ctx) }, 'Edit plan'))),
    // The note is recomputed from the final outfit: after a switch it is about the piece that changed.
    lesson ? h('div', { class: 'why' }, h('p', { class: 'label' }, 'Try this'), h('p', {}, lesson.text), outfit.context?.length ? h('p', { class: 'ctx' }, outfit.context.join(' ')) : null) : null,
    log?.worn
      ? [h('div', { class: 'saved' }, h('span', { class: 'tick' }, icon('check')), 'Wearing this today'),
        h('div', { class: 'row between' }, h('button', { class: 'link', onclick: () => go('journal') }, 'How did it go?', icon('next')),
          h('button', { class: 'link quiet', onclick: async () => { await confirmWear(ctx.date, null); render(); } }, 'I did not wear this'))]
      : fixed
        ? [isTomorrow ? h('div', { class: 'saved' }, h('span', { class: 'tick' }, icon('check')), `Saved for ${DAYS[ctx.day.getDay()]}`)
          : h('button', { class: 'btn primary', onclick: async () => { await confirmWear(ctx.date, idsOf(outfit.slots)); render(); toast('Logged as worn. Tell me tonight how it went.'); } }, icon('check'), 'I am wearing this'),
        h('div', { class: 'row between' }, isTomorrow ? h('button', { class: 'link', onclick: () => receipt(ctx, outfit) }, 'See the receipt') : h('span'),
          h('button', { class: 'link quiet', onclick: async () => { await clearPlan(ctx.date); render(); } }, 'Choose something else'))]
        : isTomorrow
          ? h('button', { class: 'btn primary', onclick: async () => { await savePlan(ctx.date, outfit, name); S.pin = null; render(); receipt(ctx, outfit); } }, icon('cal'), 'Add to tomorrow')
          : [h('button', { class: 'btn primary', onclick: async () => { await confirmWear(ctx.date, idsOf(outfit.slots)); render(); toast('Logged as worn. Tell me tonight how it went.'); } }, icon('check'), 'I am wearing this'),
          ]);

  // The main action stays in view above the tabs however long the note is; everything else scrolls.
  const cta = side.querySelector(':scope > .btn.primary'); if (cta) { const bar = h('div', { class: 'cta' }); cta.replaceWith(bar); bar.append(cta); }
  side.append(dayTabs);
  return h('section', { class: 'tmr' }, head, h('div', { class: 'spread' }, h('div', { class: 'stack' }, stage, pager), side));
}
