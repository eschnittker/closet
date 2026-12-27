// One shared app state. Screens read it, change it, then call render().
import { allItems, settings, allLogs, saveSettings, putLog, putItem } from './store.js';
import { getWeather, getCalendar, eventsOn, occasionFrom, cyclePhase, iso, addDays } from './context.js';

export const S = {
  items: [], logs: {}, settings: settings(), weather: null, calendar: null,
  tab: 'tomorrow', dayOffset: new Date().getHours() >= 15 ? 1 : 0, // from mid-afternoon you are planning tomorrow
  look: { key: '', idx: 0, picked: {} }, shuffle: 0,
  pin: null,          // a piece every suggested look must include ("Style this piece")
  subject: null,      // the piece the Looks tab is about
  filter: 'all', bedside: false, select: null,
  preview: null,      // an exact look on show before it is chosen: { date, slots: {slot: id}, name, editing?, switched? }
  browse: false,      // looking at other suggestions while a plan is saved
  undo: null,         // the plan that the last save replaced: { date, plan }
};

let renderFn = () => {};
export const onRender = (fn) => { renderFn = fn; };
export const render = () => renderFn();
export const go = (tab) => { if (tab !== 'tomorrow') { S.preview = null; S.browse = false; } S.tab = tab; S.bedside = false; S.select = null; render(); window.scrollTo(0, 0); };

export async function reload() {
  S.items = await allItems();
  S.logs = Object.fromEntries((await allLogs()).map((l) => [l.date, l]));
  S.settings = settings();
  // Examples are only for an empty closet. Unless you chose otherwise, they hide once a piece of your own exists.
  if (!S.settings.sampleChoice && !S.settings.hideSample && S.items.some((i) => i.sample) && S.items.some((i) => !i.sample && !i.pending)) S.settings = saveSettings({ hideSample: true });
}

export async function refreshContext() {
  const [w, c] = await Promise.all([getWeather(S.settings.loc), getCalendar(S.settings.ics)]);
  S.weather = w; S.calendar = c;
}

// Pieces the stylist may use: confirmed, not put away, and (by default) photographed. The sample closet is exempt.
// 'unsorted' marks a photo that is cut out but not yet named (a resumable draft). The older 'draft' flag was
// left on saved pieces by an earlier version, so it is deliberately ignored.
export const live = () => S.items.filter((i) => !i.pending && !i.unsorted && !i.archived && !i.out && !i.hamper && !i.repair?.pause && !(i.sample && S.settings.hideSample) && (i.img || i.sample || !S.settings.photosOnly));
// Her threshold, and whether rayon / modal / lyocell count toward it. Both are hers to change.
export const fiberOpts = () => ({ threshold: S.settings.fiberThreshold ?? 90, countRegenerated: !!S.settings.countRegenerated });
export const byId = (id) => S.items.find((i) => i.id === id);
export const resolve = (slotIds) => Object.fromEntries(Object.entries(slotIds || {}).map(([k, id]) => [k, byId(id)]).filter(([, v]) => v));
// A plan is only good while every piece in it is still in the closet and clean.
export const planOk = (slotIds) => Object.values(slotIds || {}).every((id) => { const i = byId(id); return i && !i.out && !i.hamper && !i.pending; });
export const idsOf = (slots) => Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, v.id]));

// What she told us after wearing things: { itemId: { yes, changes, changed } }. Rebuilt from the journal each time.
export function feedback() {
  const fb = {};
  for (const l of Object.values(S.logs)) {
    if (!l.verdict || !l.worn) continue;
    for (const id of Object.values(l.worn)) (fb[id] ||= { yes: 0, changes: 0, changed: 0 })[l.verdict]++;
  }
  return fb;
}

// Everything the stylist needs to know about the chosen day.
export function dayContext(offset = S.dayOffset) {
  const day = addDays(new Date(), offset), date = iso(day);
  const wx = S.weather?.[date] || null;
  const events = Array.isArray(S.calendar) ? eventsOn(S.calendar, day) : [];
  const auto = occasionFrom(events, day);
  const pref = S.settings.dayPrefs?.[date] || {};
  return {
    day, date, wx, events,
    occasion: pref.occasion || auto.occasion, auto: auto.occasion, event: pref.occasion ? null : auto.event,
    comfort: pref.comfort || null,
    feels: wx?.feels ?? null, rainChance: wx?.rain ?? 0,
    cycle: cyclePhase(S.settings.cycle, date), fb: feedback(),
  };
}

export function setDayPref(date, patch) {
  const today = iso(new Date());
  const prefs = Object.fromEntries(Object.entries(S.settings.dayPrefs || {}).filter(([d]) => d >= today));
  prefs[date] = { ...prefs[date], ...patch };
  S.settings = saveSettings({ dayPrefs: prefs });
}

// ---- The journal: planning and wearing are two different events ------------
const entry = (date) => S.logs[date] || { date, plan: null, worn: null, verdict: null, reasons: [] };

export async function savePlan(date, outfit, name) {
  await putLog({ ...entry(date), plan: { slots: idsOf(outfit.slots), name, at: Date.now() } });
  await reload();
}
export async function setPlan(date, plan) {
  await putLog({ ...entry(date), plan: plan || null });
  await reload();
}
export async function clearPlan(date) {
  await putLog({ ...entry(date), plan: null });
  await reload();
}
// Only this counts as a wear.
export async function confirmWear(date, slotIds) {
  const prev = entry(date);
  for (const id of Object.values(prev.worn || {})) { const it = byId(id); if (it) { it.wears = (it.wears || []).filter((d) => d !== date); await putItem(it); } }
  for (const id of Object.values(slotIds || {})) { const it = byId(id); if (it) { it.wears = [...(it.wears || []).filter((d) => d !== date), date].sort(); await putItem(it); } }
  await putLog({ ...prev, worn: slotIds && Object.keys(slotIds).length ? slotIds : null, ...(slotIds ? {} : { verdict: null, reasons: [] }) });
  await reload();
}
export async function setVerdict(date, verdict, reasons) {
  const e = entry(date);
  if (verdict && !e.worn && e.plan) await confirmWear(date, e.plan.slots);
  await putLog({ ...entry(date), verdict, reasons: reasons ?? (verdict ? entry(date).reasons : []) });
  await reload();
}
// The most recent day (today or the last three) that has an outfit and deserves a verdict.
export function verdictDay() {
  const found = [];
  for (let o = 0; o >= -3; o--) {
    const date = iso(addDays(new Date(), o)), l = S.logs[date];
    // Today's look is asked about from mid-afternoon, not the minute it goes on.
    if (l && (o < 0 ? l.worn || l.plan : (l.worn || l.plan) && new Date().getHours() >= 15)) found.push(l);
  }
  // An unanswered day is never dropped just because a newer one exists.
  return found.find((l) => !l.verdict) || found[0] || null;
}
