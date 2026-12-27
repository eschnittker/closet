// Tomorrow (or Today in the morning): the outfit first, then just enough context to decide.
import { h, board, toast, sheet, visual, wordmark, icon, radios } from '../ui.js';
import { S, render, go, live, dayContext, reload, setDayPref, savePlan, setPlan, confirmWear, resolve, idsOf, planOk, verdictDay, setVerdict } from '../state.js';
import { suggest, buildOutfit, alternatives, lookName, lessonAbout, OCCASIONS, nameOf } from '../engine.js';
import { describeCode, toUnit } from '../context.js';
import { saveSettings } from '../store.js';
import { loadSample } from '../sample.js';
import { startAdd, addSheet, addChoice, linkSheet } from './closet.js';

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

// Switch one piece: everything else stays put. onPick decides what the choice changes (a suggestion, or a copy of the saved plan).
function switchSheet(ctx, outfit, slot, onPick) {
  const alts = alternatives(live(), ctx, outfit.slots, slot);
  const cur = outfit.slots[slot];
  const tile = (it, isCur) => h('button', { class: 'card' + (isCur ? ' cur' : ''), 'aria-label': isCur ? `${display(it)}, current` : `Try the ${display(it)}`, onclick: () => { s.close(); if (!isCur) onPick(it); } },
    h('span', { class: 'tile' }, visual(it, { decorative: true }), isCur && h('span', { class: 'tick' }, icon('check'))),
    h('b', {}, display(it)), isCur ? h('span', { class: 'm' }, 'Current') : h('span', { class: 'm' }, 'Tap to try'));
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title sm' }, `Switch the ${SLOT[slot]}`), h('p', { class: 'sub' }, 'Everything else stays put.'),
    alts.length ? h('div', { class: 'alts' }, tile(cur, true), ...alts.map((a) => tile(a, false)))
      : h('p', { class: 'sub' }, `This is the only ${SLOT[slot]} that works with the rest right now.`)));
}

// The same thing as tapping the picture, as a labelled list.
function swapList(ctx, outfit, onSwap) {
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title sm' }, 'Swap a piece'), h('p', { class: 'sub' }, 'Choose the one to change. Everything else stays put.'),
    ...Object.entries(outfit.slots).map(([slot, it]) => h('button', { class: 'choice', onclick: () => { s.close(); switchSheet(ctx, outfit, slot, (x) => onSwap(slot, x)); } },
      h('span', {}, h('span', { class: 'fine' }, SLOT[slot][0].toUpperCase() + SLOT[slot].slice(1)), h('br'), display(it)), icon('next')))));
}

// "How do you want to feel?" — the plan and the comfort need are chosen independently.
function feelSheet(ctx) {
  let occasion = ctx.occasion, comfort = ctx.comfort;
  const wx = ctx.wx, u = S.settings.unit, d = ctx.day;
  const tip = ctx.cycle && ['menstrual', 'late luteal'].includes(ctx.cycle.phase) && !comfort;
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title sm' }, 'How do you want to feel?'),
    h('p', { class: 'sub' }, `${S.dayOffset ? 'Tomorrow' : 'Today'}, ${MONTHS[d.getMonth()]} ${d.getDate()}${wx ? ` · ${toUnit(wx.feels, u)}°${u} ${describeCode(wx.code).text.toLowerCase()}` : ''}`),
    h('p', { class: 'label' }, 'The plan'),
    ctx.events.length ? h('p', { class: 'fine' }, 'On your calendar: ' + ctx.events.slice(0, 3).map((e) => e.title).join(', ')) : null,
    radios(Object.entries(OCCASIONS).map(([k, o]) => [k, o.label]), occasion, (v) => { occasion = v; }),
    h('hr', { class: 'rule' }), h('p', { class: 'label' }, 'What matters most for comfort?'),
    radios(Object.entries(COMFORT), comfort, (v) => { comfort = v; }, { clearable: true }),
    tip ? h('p', { class: 'fine' }, `Day ${ctx.cycle.day} of your cycle. If you want it, “Easy on my waist” is right there. I will not choose it for you.`) : null,
    h('div', { class: 'cta' }, h('button', { class: 'btn primary', onclick: () => { setDayPref(ctx.date, { occasion, comfort }); s.close(); render(); } }, 'Show my look')),
    h('p', { class: 'fine' }, 'Your comfort notes stay private, on this device.')));
}

// The receipt: everything on it is already yours.
function receipt(ctx, outfit) {
  const d = ctx.day, mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  const s = sheet([
    h('div', { class: 'receipt' },
      h('div', { class: 'r-head' }, h('span', { class: 'r-mark' }, 'Selvedge'), h('span', { class: 'r-by' }, 'by Fair Marrow')),
      h('hr', { class: 'r-rule' }),
      h('h2', { class: 'r-title' }, S.dayOffset ? 'Tomorrow’s look' : `${DAYS[d.getDay()]}’s look`),
      h('ul', { class: 'r-lines' }, ...outfit.items.map((i) => h('li', {}, display(i)))),
      h('hr', { class: 'dash' }),
      h('p', { class: 'r-label' }, 'New spending'), h('p', { class: 'r-total' }, '$0.00'),
      h('p', { class: 'r-yours' }, 'Already yours.'),
      h('i', { class: 'barcode' }), h('p', { class: 'r-code' }, `FM ${mm}${dd} SV`)),
    h('button', { class: 'btn primary', onclick: () => s.close() }, 'Done'),
  ], { full: true });
}

// An outfit is a dress, or a top and a bottom. The same rule everywhere.
const complete = (slots) => !!(slots && (slots.dress || (slots.top && slots.bottom)));

function welcome(hasPieces) {
  return h('section', { class: 'welcome' }, h('div', { class: 'top' }, wordmark()),
    !hasPieces && h('p', { class: 'r-by', style: { marginTop: '-8px' } }, 'by Fair Marrow'),
    h('h1', { class: 'title' }, hasPieces ? 'Photos first.' : 'What should we wear tomorrow?'),
    h('p', { class: 'sub' }, hasPieces
      ? 'Your pieces are listed, but looks are built only from pieces with a photo. Add a photo to a dress, or to a top and a bottom, and the first look appears.'
      : 'Start with a dress, or a top and a bottom. You can add the rest later.'),
    hasPieces ? h('button', { class: 'btn primary', onclick: () => go('closet') }, 'Go to my closet')
      : [h('button', { class: 'btn primary', onclick: () => startAdd() }, 'Add photos'), h('p', { class: 'fine', style: { marginTop: '-10px', textAlign: 'center' } }, 'Choose several. One piece per photo.'),
        h('button', { class: 'btn', onclick: () => linkSheet() }, 'Paste a shop link'),
        h('button', { class: 'link', style: { justifySelf: 'center' }, onclick: () => addSheet() }, 'Other ways to add'),
        h('button', { class: 'link quiet', style: { justifySelf: 'center' }, onclick: async () => { await loadSample(); saveSettings({ sample: true }); await reload(); render(); } }, 'Try the sample closet')],
    h('p', { class: 'fine', style: { textAlign: 'center' } }, 'Saved in this browser. No account needed.'));
}

export function todayView() {
  const closet = live();
  if (!closet.length) return welcome(S.items.some((i) => !i.pending && !i.unsorted));
  const ctx = dayContext();
  const log = S.logs[ctx.date];
  const u = S.settings.unit, wx = ctx.wx, wd = wx && describeCode(wx.code);
  const isTomorrow = S.dayOffset === 1, dayName = DAYS[ctx.day.getDay()];

  const head = h('div', { class: 'top' }, wordmark(),
    h('button', { class: 'wxchip', onclick: () => go('settings'), 'aria-label': wx ? `Weather for ${S.settings.loc?.name?.split(',')[0] || 'your town'}: ${wd.text}, feels like ${toUnit(wx.feels, u)} degrees. Change location` : 'Set your location for weather' },
      wx ? [h('span', { class: 'wx-ic', 'aria-hidden': 'true' }, wd.icon), h('b', {}, `${toUnit(wx.feels, u)}°${u}`)] : 'Set location'));
  // Today | Tomorrow, with the plan one tap away on the same line.
  const editPlan = h('button', { class: 'edit-plan', onclick: () => feelSheet(dayContext()) }, 'Edit plan');
  const dayTabs = h('div', { class: 'tabs daytabs' },
    ...[[0, 'Today'], [1, 'Tomorrow']].map(([o, l]) => h('button', { class: S.dayOffset === o ? 'on' : '', 'aria-pressed': String(S.dayOffset === o), onclick: () => { S.dayOffset = o; S.browse = false; render(); } }, l)), editPlan);

  // Which look is on screen, in order of precedence: what was worn; an exact look being previewed
  // (from Looks, or an edit of the saved plan); the saved plan; otherwise up to three suggestions.
  const exact = (slots) => buildOutfit(S.items, ctx, { locked: slots, strict: true, seed: ctx.date }) || { slots, items: Object.values(slots), context: [] };
  const stale = log?.plan && !planOk(log.plan.slots);
  const plan = log?.plan && !stale && complete(resolve(log.plan.slots)) ? log.plan : null;
  const worn = log?.worn && complete(resolve(log.worn)) ? resolve(log.worn) : null;
  const pv = S.preview && S.preview.date === ctx.date && complete(resolve(S.preview.slots)) ? S.preview : null;
  let mode, outfit, looks = [], idx = 0, name;
  if (worn) { mode = 'worn'; outfit = exact(worn); name = plan?.name || lookName(outfit, ctx, 0); }
  else if (pv) { mode = 'preview'; outfit = exact(resolve(pv.slots)); outfit.switched = pv.switched; name = pv.switched?.includes('shoes') ? lookName(outfit, ctx, 0, { shoes: true }) : pv.name || lookName(outfit, ctx, 0); }
  else if (plan && !S.browse) { mode = 'saved'; outfit = exact(resolve(plan.slots)); name = plan.name || lookName(outfit, ctx, 0); }
  else {
    mode = 'browse'; looks = looksFor(ctx); idx = Math.min(S.look.idx, Math.max(0, looks.length - 1)); outfit = looks[idx];
    if (outfit) name = outfit.switched?.includes('shoes') ? lookName(outfit, ctx, idx, { shoes: true }) : outfit.name || lookName(outfit, ctx, idx);
  }
  if (mode !== 'browse') editPlan.remove();

  if (!outfit) {
    const has = (c) => closet.some((i) => i.cat === c);
    const next = ctx.occasion === 'active' ? ['Mark a few pieces as activewear so there is something to move in.', null]
      : ctx.comfort === 'waist' ? ['Nothing easy on the waist is available. Rate a waistband or two in your closet, or change what matters.', null]
        : has('top') && !has('bottom') ? ['You have a top. Add a bottom and your first look appears.', 'Add a bottom']
          : has('bottom') && !has('top') ? ['You have a bottom. Add a top and your first look appears.', 'Add a top']
            : ['A look needs a dress, or a top and a bottom.', 'Add photos'];
    return h('section', {}, head, dayTabs, h('div', { class: 'stack', style: { padding: '30px 0' } },
      h('h2', { class: 'title sm' }, 'Almost a look.'), h('p', { class: 'sub' }, next[0]),
      next[1] ? h('button', { class: 'btn primary', onclick: () => addChoice() }, next[1].replace('Add photos', 'Add a piece')) : h('button', { class: 'btn primary', onclick: () => feelSheet(ctx) }, 'Change the plan')));
  }

  const canSwap = mode !== 'worn';
  const onSwap = (slot, it) => {
    if (!S.settings.swapped) S.settings = saveSettings({ swapped: true });
    if (mode === 'browse') (S.look.picked[idx] ||= {})[slot] = it;
    else {
      // The saved plan itself is never touched until "Save changes".
      const base = mode === 'saved' ? { date: ctx.date, slots: { ...plan.slots }, name: plan.name, editing: true } : S.preview;
      S.preview = { ...base, slots: { ...base.slots, [slot]: it.id }, switched: [...new Set([...(base.switched || []), slot])] };
    }
    render();
  };
  const stage = h('div', { class: 'stage' }, board(outfit, { onpiece: canSwap ? (slot) => switchSheet(ctx, outfit, slot, (it) => onSwap(slot, it)) : null }));

  if (S.bedside) {
    return h('section', { class: 'bedside-view', onclick: (e) => { if (!e.target.closest('button')) setBedside(false); } },
      h('span', { class: 'bed-clock' }, new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
      h('p', { class: 'sub' }, `${isTomorrow ? 'Tomorrow' : 'Today'} · ${name}${wx ? ` · ${toUnit(wx.feels, u)}° ${wd.text.toLowerCase()}` : ''}`),
      stage, h('button', { class: 'btn auto small', onclick: () => setBedside(false) }, 'Leave bedside mode'));
  }

  const pager = mode === 'browse' && looks.length > 1 && h('div', { class: 'pager' },
    h('button', { class: 'icon-btn', 'aria-label': 'Previous look', disabled: idx === 0, onclick: () => { S.look.idx = idx - 1; render(); } }, icon('back')),
    h('span', { class: 'count', 'aria-live': 'polite' }, `${idx + 1} / ${looks.length}`),
    h('button', { class: 'icon-btn', 'aria-label': 'Next look', disabled: idx >= looks.length - 1, onclick: () => { S.look.idx = idx + 1; render(); } }, icon('next')));
  // Swipe left or right across the outfit to move between looks.
  if (mode === 'browse' && looks.length > 1) { let x0 = null; stage.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true }); stage.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) < 60) return; const n = idx + (dx < 0 ? 1 : -1); if (n >= 0 && n < looks.length) { S.look.idx = n; render(); } }, { passive: true }); }
  // One-tap verdict for the last look she wore, right where she lands.
  const vd = verdictDay();
  const ask = vd && !vd.verdict && vd.date !== ctx.date ? h('div', { class: 'banner verdict' }, h('b', {}, `Would you wear ${vd.plan?.name ? `“${vd.plan.name}”` : 'yesterday’s look'} again?`),
    h('div', { class: 'chips' }, ...[['yes', 'Absolutely'], ['changes', 'With changes'], ['changed', 'I changed']].map(([k, l]) => h('button', { class: 'chip', onclick: async () => { await setVerdict(vd.date, k); render(); toast('Noted. Add a reason in Journal if you like.'); } }, l)))) : null;
  const staleNote = stale ? h('p', { class: 'fine warn' }, 'A piece in your saved look is in the hamper or the bag, so here are fresh ideas.') : null;
  const hint = canSwap && !S.settings.swapped ? h('p', { class: 'fine hint' }, 'Tap any piece to swap it') : null;

  // One weather note for the day, near the forecast, instead of the same warning on every look.
  const coatOk = S.settings.dayPrefs?.[ctx.date]?.coatOk;
  const cold = outfit.indoor && !coatOk && mode !== 'worn' ? h('div', { class: 'banner coat' },
    h('span', {}, `${wx ? `It feels like ${toUnit(wx.feels, u)}°. ` : ''}No warm coat is in your closet yet, so these are indoor looks.`),
    h('button', { class: 'link', onclick: () => { setDayPref(ctx.date, { coatOk: true }); render(); } }, 'I’ll grab a coat')) : null;
  const context = (outfit.context || []).filter((l) => !/for indoors/.test(l));
  const lesson = outfit.lessons ? lessonAbout(outfit, outfit.switched || []) : null;

  const save = async () => {
    const prev = log?.plan || null;
    await savePlan(ctx.date, outfit, name);
    S.undo = { date: ctx.date, plan: prev }; S.preview = null; S.browse = false; S.pin = null;
    render();
    // The receipt is a moment, not a toll: shown the first time, one tap away afterwards.
    if (!S.settings.seenReceipt) { S.settings = saveSettings({ seenReceipt: true }); receipt(ctx, outfit); } else toast(`Saved for ${dayName}.`);
  };
  const wear = async () => { await confirmWear(ctx.date, idsOf(outfit.slots)); S.preview = null; S.browse = false; render(); toast('Logged as worn. Tell me tonight how it went.'); };
  const replacing = plan && mode !== 'saved' ? h('p', { class: 'fine' }, `This would replace “${plan.name || 'your saved look'}”. Nothing changes until you choose.`) : null;
  const keep = plan && mode !== 'saved' ? h('button', { class: 'btn', onclick: () => { S.preview = null; S.browse = false; render(); } }, 'Keep my plan') : null;

  let actions;
  if (mode === 'worn') {
    actions = [h('div', { class: 'saved' }, h('span', { class: 'tick' }, icon('check')), 'Wearing this today'),
      h('div', { class: 'row between' }, h('button', { class: 'link', onclick: () => go('journal') }, 'How did it go?'),
        h('button', { class: 'link quiet', onclick: async () => { await confirmWear(ctx.date, null); render(); } }, 'I did not wear this'))];
  } else if (mode === 'saved') {
    actions = [isTomorrow ? h('div', { class: 'saved' }, h('span', { class: 'tick' }, icon('check')), `Saved for ${dayName}`)
      : h('div', { class: 'cta' }, h('button', { class: 'btn primary', onclick: wear }, 'Wearing this today')),
    h('div', { class: 'row between' },
      h('button', { class: 'link quiet', onclick: () => receipt(ctx, outfit) }, 'See receipt'),
      S.undo?.date === ctx.date ? h('button', { class: 'link quiet', onclick: async () => { await setPlan(ctx.date, S.undo.plan); S.undo = null; render(); toast(S.logs[ctx.date]?.plan ? 'Back to your earlier look.' : 'Unsaved.'); } }, 'Undo') : null,
      h('button', { class: 'link', onclick: () => { S.browse = true; render(); } }, 'Change this look'))];
  } else {
    const label = mode === 'preview' && pv.editing ? 'Save changes' : plan ? 'Wear this instead' : isTomorrow ? 'Wear tomorrow' : 'Wearing this today';
    actions = [replacing, h('div', { class: 'cta' }, h('button', { class: 'btn primary', onclick: !plan && !isTomorrow ? wear : save }, label)), keep,
      !plan && mode === 'preview' ? h('button', { class: 'link quiet', style: { justifySelf: 'center' }, onclick: () => go('looks') }, 'Back to looks') : null];
  }

  const side = h('div', { class: 'side' },
    h('h1', { class: 'title look-name' }, name),
    lesson ? h('div', { class: 'why' }, h('p', {}, lesson.text), context.length ? h('p', { class: 'ctx' }, context.join(' ')) : null) : null,
    ...actions.filter(Boolean),
    // Quiet row: what the look was planned for, the labelled way to swap, bedside mode.
    h('div', { class: 'row between daybar' },
      h('span', { class: 'fine' }, [ctx.event || OCCASIONS[ctx.occasion].label, ctx.comfort && COMFORT[ctx.comfort]].filter(Boolean).join(' · ')),
      h('span', { class: 'row', style: { gap: '4px' } },
        canSwap ? h('button', { class: 'link quiet', onclick: () => swapList(ctx, outfit, onSwap) }, 'Swap a piece') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Bedside mode', onclick: () => setBedside(!S.bedside) }, icon('moon')))));
  return h('section', { class: 'tmr' }, head, dayTabs, ask, staleNote, cold, h('div', { class: 'spread' }, h('div', { class: 'stack' }, stage, pager, hint), side));
}
