import { h, toast } from '../ui.js';
import { S, render, reload, refreshContext } from '../state.js';
import { saveSettings, exportAll, importAll } from '../store.js';
import { geocode, iso, cyclePhase } from '../context.js';
import { loadSample, clearSample } from '../sample.js';

const set = async (patch, ctx) => { S.settings = saveSettings(patch); if (ctx) await refreshContext(); render(); };

export function settingsView() {
  const st = S.settings;
  const results = h('div', { class: 'results' });
  const city = h('input', { class: 'field', placeholder: 'City or ZIP', value: '' });
  const search = async () => {
    if (!city.value.trim()) return;
    results.replaceChildren(h('p', { class: 'fine' }, 'Searching'));
    try {
      const r = await geocode(city.value.trim());
      results.replaceChildren(...(r.length ? r.map((p) => h('button', { class: 'chip', onclick: () => set({ loc: p }, true) }, p.name)) : [h('p', { class: 'fine' }, 'No match. Try the nearest larger city.')]));
    } catch { results.replaceChildren(h('p', { class: 'fine warn' }, 'Could not search right now.')); }
  };
  const here = () => navigator.geolocation.getCurrentPosition(
    (p) => set({ loc: { name: 'Current location', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) } }, true),
    () => toast('Location was not shared. Search for your city instead.'));

  const ics = h('input', { class: 'field', type: 'url', placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics', value: st.ics || '' });
  const cy = st.cycle, ph = cyclePhase(cy, iso(new Date()));
  const cyc = (patch) => set({ cycle: { ...cy, ...patch } });
  const file = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onchange: async (e) => {
    try { const n = await importAll(e.target.files[0]); await reload(); await refreshContext(); render(); toast(`Imported ${n} pieces.`); } catch (err) { toast(err.message); }
  } });

  return h('section', { class: 'settings' },
    h('header', { class: 'masthead' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Set once'), h('h1', { class: 'display' }, 'The ', h('em', {}, 'Details')))),

    h('div', { class: 'panel' }, h('h2', {}, 'Weather'),
      h('p', { class: 'fine' }, st.loc ? `Dressing you for ${st.loc.name}.` : 'Tell me where you live so outfits match the forecast.'),
      h('div', { class: 'row' }, city, h('button', { class: 'btn', onclick: search }, 'Find'), h('button', { class: 'btn', onclick: here }, 'Use my location')), results,
      h('div', { class: 'row' }, h('span', {}, 'Units'), h('div', { class: 'seg small' }, ...['F', 'C'].map((u) => h('button', { class: st.unit === u ? 'on' : '', onclick: () => set({ unit: u }) }, '°' + u))))),

    h('div', { class: 'panel' }, h('h2', {}, 'Calendar'),
      h('p', { class: 'fine' }, 'Paste your calendar’s private iCal link and each day’s events decide how dressed-up the outfit is. In Google Calendar: Settings → your calendar → “Secret address in iCal format”. No link? Just tap the day type on the Today screen.'),
      h('div', { class: 'row' }, ics, h('button', { class: 'btn', onclick: async () => { localStorage.removeItem('closet.ics'); await set({ ics: ics.value.trim() }, true); toast(S.calendar?.error ? 'Could not read that calendar.' : ics.value.trim() ? 'Calendar connected.' : 'Calendar removed.'); } }, 'Save')),
      Array.isArray(S.calendar) && h('p', { class: 'fine ok' }, `Connected · ${S.calendar.length} events read`),
      S.calendar?.error && h('p', { class: 'fine warn' }, 'That link could not be read: ' + S.calendar.error)),

    h('div', { class: 'panel' }, h('h2', {}, 'Cycle'),
      h('p', { class: 'fine' }, 'Optional. Nudges toward softer, darker pieces during your period and the days before it. It is an estimate from dates and never leaves this device.'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cy.on, onchange: (e) => cyc({ on: e.target.checked }) }), 'Factor in my cycle'),
      cy.on && h('div', { class: 'stack' },
        h('label', {}, 'Last period started', h('input', { class: 'field', type: 'date', value: cy.lastStart, max: iso(new Date()), onchange: (e) => cyc({ lastStart: e.target.value }) })),
        h('label', {}, 'Cycle length (days)', h('input', { class: 'field', type: 'number', min: 20, max: 45, value: cy.length, onchange: (e) => cyc({ length: Math.min(45, Math.max(20, +e.target.value || 28)) }) })),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { cyc({ lastStart: iso(new Date()) }); toast('Noted. Day 1.'); } }, 'Period started today'),
          ph && h('span', { class: 'muted' }, `Today: ${ph.phase}, day ${ph.day}`)))),

    h('div', { class: 'panel' }, h('h2', {}, 'Photos'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.photosOnly, onchange: (e) => set({ photosOnly: e.target.checked }) }), 'Only style pieces that have a real photo'),
      h('p', { class: 'fine' }, 'Fastest way to add one: lay the piece flat, shoot from above. Or on a shop page or order email, press and hold the product photo, save it to Photos, then add it here.')),

    h('div', { class: 'panel' }, h('h2', {}, 'Bedside'),
      h('p', { class: 'fine' }, 'On your iPad: open this page in Safari → Share → Add to Home Screen. Then tap ☾ on the Today screen: the screen stays awake and shows tomorrow’s look after 7pm. One tap in the morning and it is laid out.')),

    h('div', { class: 'panel' }, h('h2', {}, 'Your data'),
      h('p', { class: 'fine' }, 'Your closet lives on this device only. Export a backup to move it to another device or keep it safe.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { const b = await exportAll(); const a = h('a', { href: URL.createObjectURL(b), download: `closet-${iso(new Date())}.json` }); a.click(); } }, 'Export backup'),
        h('button', { class: 'btn', onclick: () => file.click() }, 'Import backup or inbox list'), file),
      h('div', { class: 'row' }, S.items.some((i) => i.sample)
        ? h('button', { class: 'link danger', onclick: async () => { await clearSample(); saveSettings({ sample: false }); await reload(); render(); toast('Sample closet removed.'); } }, 'Remove the sample closet')
        : h('button', { class: 'link', onclick: async () => { await loadSample(); await reload(); render(); toast('Sample closet added.'); } }, 'Add the sample closet'))));
}
