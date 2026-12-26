import { h, board, toast } from '../ui.js';
import { S, render, live, dayContext, reload } from '../state.js';
import { suggest, buildOutfit, OCCASIONS, nameOf, catOf } from '../engine.js';
import { describeCode, toUnit, iso } from '../context.js';
import { putItem, putLog, saveSettings } from '../store.js';
import { loadSample } from '../sample.js';
import { startAdd } from './closet.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PHASE = { menstrual: 'Period', follicular: 'Follicular', ovulatory: 'Ovulatory', luteal: 'Luteal', 'late luteal': 'Late luteal' };

let wakeLock = null;
async function setBedside(on) {
  S.bedside = on;
  try { if (on) wakeLock = await navigator.wakeLock?.request('screen'); else { await wakeLock?.release(); wakeLock = null; } } catch {}
  render();
}

function outfitsFor(ctx) {
  const closet = live();
  const key = ctx.date + ':' + ctx.occasion + ':' + S.shuffle;
  const list = suggest(closet, ctx, 3, { seed: key });
  if (!list.length) return list;
  // Apply any single-piece swaps the user made on the lead look.
  const sw = S.swaps[key];
  if (sw?.lead) list.unshift(...list.splice(sw.lead, 1));
  if (sw && Object.keys(sw.picked).length) {
    const o = buildOutfit(closet, ctx, { locked: { ...list[0].slots, ...sw.picked }, strict: true, seed: key });
    if (o) list[0] = o;
  }
  list.key = key;
  return list;
}

function swapPiece(ctx, outfit, key, slot) {
  const closet = live();
  const sw = (S.swaps[key] ||= { lead: 0, picked: {}, seen: {} });
  const seen = (sw.seen[slot] ||= new Set([outfit.slots[slot].id]));
  const locked = { ...outfit.slots }; delete locked[slot];
  let o = buildOutfit(closet, ctx, { locked, strict: true, fill: slot, exclude: seen, seed: key + slot + seen.size, jitter: 0.2 });
  if (!o?.slots[slot]) { seen.clear(); o = buildOutfit(closet, ctx, { locked, strict: true, fill: slot, exclude: new Set([outfit.slots[slot].id]), seed: key + slot, jitter: 0.2 }); }
  if (!o?.slots[slot]) return toast(`That is your only ${slot} for today.`);
  seen.add(o.slots[slot].id);
  sw.picked[slot] = o.slots[slot];
  render();
}

async function wear(ctx, outfit) {
  for (const it of outfit.items) { it.wears = [...(it.wears || []).filter((d) => d !== ctx.date), ctx.date].sort(); await putItem(it); }
  await putLog({ date: ctx.date, ids: outfit.items.map((i) => i.id), slots: Object.fromEntries(Object.entries(outfit.slots).map(([k, v]) => [k, v.id])) });
  await reload(); render();
  toast(S.dayOffset ? 'Set for tomorrow. Sleep well.' : 'Logged. Go get dressed.');
}
async function unwear(ctx) {
  const log = S.logs[ctx.date];
  for (const it of S.items.filter((i) => log.ids.includes(i.id))) { it.wears = (it.wears || []).filter((d) => d !== ctx.date); await putItem(it); }
  await putLog({ date: ctx.date, ids: [], slots: {} });
  await reload(); render();
}

function welcome() {
  return h('section', { class: 'welcome' },
    h('p', { class: 'eyebrow' }, 'Issue No. 1'),
    h('h1', { class: 'display' }, 'Your closet,', h('br'), h('em', {}, 'styled for today.')),
    h('p', { class: 'lede' }, 'Photograph what you own once. Every morning after, one tap lays out what to wear, chosen for the weather, your calendar and how you feel.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => startAdd() }, 'Add your first pieces'),
      h('button', { class: 'btn', onclick: async () => { await loadSample(); saveSettings({ sample: true }); await reload(); render(); } }, 'Look around with a sample closet')),
    h('p', { class: 'fine' }, 'Everything stays on this device. No account.'));
}

export function todayView() {
  const closet = live();
  if (!closet.length && S.items.some((i) => !i.pending)) return h('section', { class: 'welcome' }, h('p', { class: 'eyebrow' }, 'Almost'), h('h1', { class: 'display' }, 'Photos ', h('em', {}, 'first.')),
    h('p', { class: 'lede' }, 'Your pieces are listed, but outfits are built only from pieces with a real photo. Photograph a top, a bottom and a pair of shoes and the first look appears.'),
    h('button', { class: 'btn primary', onclick: () => { S.tab = 'closet'; render(); } }, 'Go to the closet'));
  if (!closet.length) return welcome();
  const ctx = dayContext();
  const log = S.logs[ctx.date];
  const worn = log?.ids?.length ? log : null;
  let outfits, lead;
  if (worn) {
    const slots = Object.fromEntries(Object.entries(worn.slots).map(([k, id]) => [k, S.items.find((i) => i.id === id)]).filter(([, v]) => v));
    lead = buildOutfit(S.items, ctx, { locked: slots, strict: true, seed: ctx.date }) || { slots, items: Object.values(slots), why: [] };
    outfits = [lead];
  } else {
    outfits = outfitsFor(ctx); lead = outfits[0];
  }
  const d = ctx.day, issue = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const u = S.settings.unit;

  const head = h('header', { class: 'masthead' },
    h('div', {},
      h('p', { class: 'eyebrow' }, `No. ${issue} · ${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`),
      h('h1', { class: 'display' }, 'The Daily ', h('em', {}, 'Edit'))),
    h('div', { class: 'head-tools' },
      h('div', { class: 'seg small' },
        ...[[0, 'Today'], [1, 'Tomorrow']].map(([o, l]) => h('button', { class: S.dayOffset === o ? 'on' : '', onclick: () => { S.dayOffset = o; render(); } }, l))),
      h('button', { class: 'icon-btn', title: 'Bedside mode', 'aria-label': 'Bedside mode', onclick: () => setBedside(!S.bedside) }, S.bedside ? '☀' : '☾')));

  if (!lead) {
    return h('section', { class: 'today' }, head, h('div', { class: 'empty' },
      h('h2', { class: 'display sm' }, 'Not enough to build a look yet.'),
      h('p', {}, ctx.occasion === 'active' ? 'Mark a few pieces as activewear so there is something to move in.' : 'An outfit needs at least a top and a bottom, or a dress.'),
      h('button', { class: 'btn primary', onclick: () => startAdd() }, 'Add pieces')));
  }

  const stage = h('div', { class: 'stage' },
    board(lead, { onpiece: worn ? null : (slot) => swapPiece(ctx, lead, outfits.key, slot) }),
    !worn && h('p', { class: 'hint' }, 'Tap any piece to swap just that one'));

  const wx = ctx.wx, wd = wx ? describeCode(wx.code) : null;
  const weather = wx
    ? h('div', { class: 'wx' },
      h('span', { class: 'wx-temp' }, toUnit(wx.feels, u) + '°'),
      h('div', {}, h('strong', {}, `${wd.icon} ${wd.text}`), h('span', {}, `${toUnit(wx.lo, u)}° to ${toUnit(wx.hi, u)}°${wx.rain >= 30 ? ` · ${wx.rain}% rain` : ''}`), h('span', { class: 'muted' }, S.settings.loc?.name || '')))
    : h('button', { class: 'link', onclick: () => { S.tab = 'settings'; render(); } }, 'Set your location for weather-aware outfits →');

  const occasion = h('div', { class: 'chips' }, ...Object.entries(OCCASIONS).map(([k, o]) => h('button', {
    class: 'chip' + (ctx.occasion === k ? ' on' : ''),
    onclick: () => { const ov = Object.fromEntries(Object.entries(S.settings.occasionOverride || {}).filter(([dt]) => dt >= iso(new Date()))); if (k === ctx.auto) delete ov[ctx.date]; else ov[ctx.date] = k; S.settings = saveSettings({ occasionOverride: ov }); render(); },
  }, o.label)));

  const agenda = ctx.events.length
    ? h('ul', { class: 'agenda' }, ...ctx.events.slice(0, 4).map((e) => h('li', {}, h('time', {}, e.time || 'all day'), e.title)), ctx.events.length > 4 && h('li', { class: 'muted' }, `+ ${ctx.events.length - 4} more`))
    : null;

  const side = h('aside', { class: 'notes' },
    weather,
    h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, S.dayOffset ? 'Tomorrow is' : 'Today is'), occasion, agenda,
      S.calendar?.error && h('p', { class: 'fine warn' }, 'Calendar could not be read. Check the link in Settings.')),
    ctx.cycle && h('p', { class: 'cycle' }, h('span', { class: 'dot' }), `${PHASE[ctx.cycle.phase]} · day ${ctx.cycle.day}`, ctx.cycle.stale && h('span', { class: 'muted' }, ' (update your last period date)')),
    h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, 'Why this works'),
      h('ul', { class: 'why' }, ...lead.why.map((w) => h('li', {}, w)))),
    h('ul', { class: 'pieces' }, ...lead.items.map((i) => h('li', {}, h('span', { class: 'sw', style: { background: i.color } }), nameOf(i)))),
    worn
      ? h('div', { class: 'row' }, h('span', { class: 'done' }, '✓ ', S.dayOffset ? 'Set for tomorrow' : 'Wearing this today'), h('button', { class: 'link', onclick: () => unwear(ctx) }, 'Change'))
      : h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: () => wear(ctx, lead) }, S.dayOffset ? 'Set for tomorrow' : 'Wear this'),
        h('button', { class: 'btn', onclick: () => { S.shuffle++; render(); } }, 'Shuffle')));

  const more = !worn && outfits.length > 1 && h('section', { class: 'more' },
    h('p', { class: 'eyebrow' }, 'Or try'),
    h('div', { class: 'more-row' }, ...outfits.slice(1).map((o, i) => h('button', {
      class: 'more-card', 'aria-label': 'Use this look instead',
      onclick: () => { S.swaps[outfits.key] = { lead: i + 1, picked: {}, seen: {} }; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
    }, board(o, { mini: true }), h('span', {}, o.items.filter((x) => ['top', 'dress', 'bottom'].includes(catOf(x))).map(nameOf).join(' + '))))));

  if (S.bedside) {
    const now = new Date();
    return h('section', { class: 'today bedside-view', onclick: (e) => { if (!e.target.closest('button')) setBedside(false); } },
      h('div', { class: 'bed-head' }, h('span', { class: 'bed-clock' }, now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
        h('span', {}, `${S.dayOffset ? 'Tomorrow' : 'Today'} · ${OCCASIONS[ctx.occasion].label}${wx ? ` · ${toUnit(wx.feels, u)}° ${wd.text.toLowerCase()}` : ''}`)),
      stage, h('p', { class: 'hint' }, 'Tap anywhere to leave bedside mode'));
  }
  return h('section', { class: 'today' }, head, h('div', { class: 'spread' }, stage, side), more);
}
