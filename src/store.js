// Everything lives on the device: items (with photos) in IndexedDB, small settings in localStorage.
import { TYPES } from './engine.js';

let dbp;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('closet', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('items', { keyPath: 'id' });
      r.result.createObjectStore('log', { keyPath: 'date' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const tx = async (store, mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode); const rq = fn(t.objectStore(store));
    t.oncomplete = () => res(rq?.result); t.onerror = () => rej(t.error);
  });
};

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const allItems = () => tx('items', 'readonly', (s) => s.getAll());
export const putItem = (it) => tx('items', 'readwrite', (s) => s.put(it));
export const delItem = (id) => tx('items', 'readwrite', (s) => s.delete(id));
export const getLog = (date) => tx('log', 'readonly', (s) => s.get(date));
export const putLog = (entry) => tx('log', 'readwrite', (s) => s.put(entry));
export const allLogs = () => tx('log', 'readonly', (s) => s.getAll());

export function newItem(sub, patch = {}) {
  const t = TYPES[sub];
  return { id: uid(), sub, cat: t.cat, name: '', color: '#888888', warmth: t.w ?? 2, formality: t.f ?? 2, comfort: t.c ?? 2, active: false, wears: [], fav: false, created: Date.now(), ...patch };
}

const DEFAULTS = { unit: 'F', loc: { name: 'Naperville, Illinois, US', lat: 41.7508, lon: -88.1535 }, ics: '', cycle: { on: false, lastStart: '', length: 28, period: 5 }, dayPrefs: {}, sample: false, photosOnly: true, hideSample: false, fiberThreshold: 90, countRegenerated: false };
export function settings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('closet.settings')) }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(patch) {
  const s = { ...settings(), ...patch };
  localStorage.setItem('closet.settings', JSON.stringify(s));
  return s;
}

// Photos as object URLs, created once per blob.
const urls = new Map();
export function photoUrl(it) {
  if (!it.img) return null;
  if (!urls.has(it.id) || urls.get(it.id).blob !== it.img) urls.set(it.id, { blob: it.img, url: URL.createObjectURL(it.img) });
  return urls.get(it.id).url;
}

// A shop's photo of the piece on a model: good for recognising it, never used in a look.
const refs = new Map();
export function refUrl(it) {
  if (!it.ref) return null;
  if (!refs.has(it.id) || refs.get(it.id).blob !== it.ref) refs.set(it.id, { blob: it.ref, url: URL.createObjectURL(it.ref) });
  return refs.get(it.id).url;
}

// ---- Backup --------------------------------------------------------------
const toDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
export async function exportAll() {
  const items = await Promise.all((await allItems()).map(async (i) => ({ ...i, img: i.img ? await toDataUrl(i.img) : null, ref: i.ref ? await toDataUrl(i.ref) : null, label: i.label ? await toDataUrl(i.label) : null })));
  // The private calendar link is a secret that grants read access to the calendar, so it never goes into a backup.
  const { ics, ...safe } = settings();
  return new Blob([JSON.stringify({ v: 1, at: Date.now(), settings: safe, items, log: await allLogs() })], { type: 'application/json' });
}
export async function importAll(file) {
  const data = JSON.parse(await file.text());
  if (data.v !== 1 || !Array.isArray(data.items)) throw new Error('That does not look like a closet backup.');
  const have = Object.fromEntries((await allItems()).map((i) => [i.id, i]));
  const gone = new Set(settings().dismissed || []);
  for (const i of data.items) {
    // Skip rows that are not pieces, and anything she already said was returned or a gift.
    if (!i || typeof i !== 'object' || !i.id || !i.sub || gone.has(i.id)) continue;
    i.color ||= '#9a9186'; i.wears = Array.isArray(i.wears) ? i.wears : [];
    if (i.img) i.img = await (await fetch(i.img)).blob();
    if (i.ref) i.ref = await (await fetch(i.ref)).blob();
    if (i.label) i.label = await (await fetch(i.label)).blob();
    i.created ||= Date.now(); // inbox finds start their clock when they enter the app
    // Importing again never undoes your work: what you confirmed, edited or photographed wins; a new photo only fills a gap.
    const mine = have[i.id];
    await putItem(mine ? { ...i, ...mine, ...(mine.img ? {} : { img: i.img, cut: i.cut, color: i.img ? (mine.color && mine.color !== '#888888' && mine.color !== '#9a9186' ? mine.color : i.color) : mine.color, photoFrom: i.photoFrom }), ref: mine.ref || i.ref, price: mine.price ?? i.price, listPrice: mine.listPrice ?? i.listPrice, link: mine.link || i.link, size: mine.size || i.size, fiber: mine.fiber || i.fiber, fiberFrom: mine.fiber ? mine.fiberFrom : i.fiberFrom, colorName: mine.colorName || i.colorName, print: mine.print || i.print, refNote: mine.refNote || i.refNote } : i);
  }
  for (const l of data.log || []) await putLog(l);
  if (data.settings) { const { ics, ...rest } = data.settings; saveSettings(rest); }
  return data.items.length;
}
