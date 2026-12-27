import { h, toast, icon, put } from '../ui.js';
import { S, render, reload, refreshContext, go } from '../state.js';
import { saveSettings, exportAll, importAll } from '../store.js';
import { geocode, iso, cyclePhase } from '../context.js';
import { loadSample, clearSample } from '../sample.js';
import { downloadBackup } from './closet.js';
import { bookmarklet } from '../link.js';

const set = async (patch, ctx) => { S.settings = saveSettings(patch); if (ctx) await refreshContext(); render(); };

export function settingsView() {
  const st = S.settings;
  const relay = import.meta.env.BASE_URL === '/'; // the calendar relay only exists where the app is served from a domain root
  const build = `Selvedge · build ${__BUILD__}`;
  const results = h('div', { class: 'results' });
  const city = h('input', { class: 'field', placeholder: 'City or ZIP', value: '' });
  const search = async () => {
    if (!city.value.trim()) return;
    put(results, h('p', { class: 'fine' }, 'Searching'));
    try {
      const r = await geocode(city.value.trim());
      put(results, ...(r.length ? r.map((p) => h('button', { class: 'chip', onclick: () => set({ loc: p }, true) }, p.name)) : [h('p', { class: 'fine' }, 'No match. Try the nearest larger city.')]));
    } catch { put(results, h('p', { class: 'fine warn' }, 'Could not search right now.')); }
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
    h('div', { class: 'top center' }, h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: () => go('journal') }, icon('back')), h('span', { class: 'label' }, 'Settings'), h('span')),
    h('h1', { class: 'title' }, 'Set once'),

    h('div', { class: 'panel' }, h('h2', {}, 'Weather'),
      h('p', { class: 'fine' }, st.loc ? `Dressing you for ${st.loc.name}. Only the town’s coordinates are sent, to the Open-Meteo weather service.` : 'Tell me where you live so looks match the forecast.'),
      h('div', { class: 'row' }, city, h('button', { class: 'btn auto small', onclick: search }, 'Find'), h('button', { class: 'btn auto small', onclick: here }, 'Use my location')), results,
      h('div', { class: 'row' }, h('span', {}, 'Units'), h('div', { class: 'seg' }, ...['F', 'C'].map((u) => h('button', { class: st.unit === u ? 'on' : '', onclick: () => set({ unit: u }) }, '°' + u))))),

    relay ? h('div', { class: 'panel' }, h('h2', {}, 'Calendar'),
      h('p', { class: 'fine' }, 'Optional. You can always choose the plan yourself when you pick how you want to feel. A calendar link only pre-selects it from your event titles.'),
      h('p', { class: 'fine' }, 'Before you paste a link, know what it is: a private iCal address lets anyone who has it read that whole calendar. Here is exactly where yours goes. It is stored only in this browser on this device. To read it, the app sends it to this app’s own small relay, which fetches the calendar from Google, iCloud or Outlook and passes it straight back without keeping it. Event titles are cached on this device for 30 minutes. The link is never included in a backup, a receipt or anything you export. To disconnect, clear the box and press Save: the link and the cached events are deleted. If a link was ever shared by mistake, reset it in Google Calendar settings.'),
      h('p', { class: 'fine' }, 'Try it with a test calendar first.'),
      h('div', { class: 'row' }, ics, h('button', { class: 'btn auto small', onclick: async () => { localStorage.removeItem('closet.ics'); await set({ ics: ics.value.trim() }, true); toast(S.calendar?.error ? 'Could not read that calendar.' : ics.value.trim() ? 'Calendar connected.' : 'Calendar removed.'); } }, 'Save')),
      Array.isArray(S.calendar) && h('p', { class: 'fine ok' }, `Connected · ${S.calendar.length} events read`),
      S.calendar?.error && h('p', { class: 'fine warn' }, 'That link could not be read: ' + S.calendar.error))
      : h('div', { class: 'panel' }, h('h2', {}, 'Calendar'), h('p', { class: 'fine' }, 'Calendar linking is not available on this address yet. Choose the plan yourself with “Edit plan” on the first screen; nothing else is needed.')),

    h('div', { class: 'panel' }, h('h2', {}, 'Cycle'),
      h('p', { class: 'fine' }, 'Optional. It never changes a look by itself. On some days it reminds you that “Easy on my waist” is available, and you decide. Dates stay on this device.'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: cy.on, onchange: (e) => cyc({ on: e.target.checked }) }), 'Remind me of comfort options around my period'),
      cy.on && h('div', { class: 'stack' },
        h('label', { class: 'f' }, 'Last period started', h('input', { class: 'field', type: 'date', value: cy.lastStart, max: iso(new Date()), onchange: (e) => cyc({ lastStart: e.target.value }) })),
        h('label', { class: 'f' }, 'Cycle length (days)', h('input', { class: 'field', type: 'number', min: 20, max: 45, value: cy.length, onchange: (e) => cyc({ length: Math.min(45, Math.max(20, +e.target.value || 28)) }) })),
        h('div', { class: 'row' }, h('button', { class: 'btn auto small', onclick: () => { cyc({ lastStart: iso(new Date()) }); toast('Noted. Day 1.'); } }, 'Period started today'),
          ph && h('span', { class: 'muted' }, `Today: ${ph.phase}, day ${ph.day}`)))),

    h('div', { class: 'panel' }, h('h2', {}, 'Send to Selvedge'),
      h('p', { class: 'fine' }, 'Adds a piece from any shop’s product page, including shops that block link readers, because it reads the page in your own browser. It sends the product’s name, brand, price, pictures and fabric line to this app and nothing else.'),
      h('a', { class: 'btn auto small bookmark', href: bookmarklet(location.origin + import.meta.env.BASE_URL), onclick: (e) => { e.preventDefault(); toast('Drag this to your bookmarks bar, or use Copy below on a phone.'); } }, 'Send to Selvedge'),
      h('p', { class: 'fine' }, 'On a computer: drag that button to your bookmarks bar. On an iPhone or iPad: tap Copy, bookmark any page in Safari, edit that bookmark, and paste this in place of its address. Then, on a product page, open your bookmarks and tap it.'),
      h('button', { class: 'link', onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(bookmarklet(location.origin + import.meta.env.BASE_URL)); b.textContent = 'Copied'; } catch { toast('Copy is not available here.'); } } }, 'Copy the bookmark’s address')),

    h('div', { class: 'panel' }, h('h2', {}, 'Fabrics'),
      h('p', { class: 'fine' }, 'Garments whose main fabric reaches this share are offered for review. Nothing is ever moved or flagged for donation automatically.'),
      h('label', { class: 'f' }, 'Review at this share of synthetic fibre (%)', h('input', { class: 'field', type: 'number', inputMode: 'numeric', min: 50, max: 100, value: st.fiberThreshold ?? 90, onchange: (e) => set({ fiberThreshold: Math.min(100, Math.max(50, +e.target.value || 90)) }) })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.countRegenerated, onchange: (e) => set({ countRegenerated: e.target.checked }) }), 'Count rayon, viscose, modal and lyocell toward it too'),
      h('p', { class: 'fine' }, 'Those are made from plant pulp by a chemical process, so they are neither plainly natural nor synthetic. The choice is yours.')),

    h('div', { class: 'panel' }, h('h2', {}, 'Photos'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.photosOnly, onchange: (e) => set({ photosOnly: e.target.checked }) }), 'Only style pieces that have a real photo'),
      h('p', { class: 'fine' }, 'Fastest way to add one: lay the piece flat, shoot from above. Or on a shop page or order email, press and hold the product photo, save it to Photos, then add it here.')),

    h('div', { class: 'panel' }, h('h2', {}, 'Bedside'),
      h('p', { class: 'fine' }, 'On your iPad: open this page in Safari → Share → Add to Home Screen. Then tap the moon on the first screen: the display stays awake and shows the look you saved for tomorrow.')),

    h('div', { class: 'panel' }, h('h2', {}, 'Your data'),
      h('p', { class: 'fine' }, 'Your closet lives on this device only. Export a backup to move it to another device or keep it safe.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn auto small', onclick: async () => { await downloadBackup(); S.settings = saveSettings({ backupAt: Date.now() }); } }, 'Export backup'),
        h('button', { class: 'btn auto small', onclick: () => file.click() }, 'Import backup or inbox list'), file),
      h('div', { class: 'row' }, S.items.some((i) => i.sample)
        ? h('button', { class: 'link danger', onclick: async () => { await clearSample(); saveSettings({ sample: false }); await reload(); render(); toast('Sample closet removed.'); } }, 'Remove the sample closet')
        : h('button', { class: 'link', onclick: async () => { await loadSample(); await reload(); render(); toast('Sample closet added.'); } }, 'Add the sample closet'))),

    h('div', { class: 'panel' }, h('h2', {}, 'About'),
      h('div', { class: 'row between' }, h('span', { class: 'mono', id: 'build' }, build),
        h('button', { class: 'link', onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(build); b.textContent = 'Copied'; } catch { toast(build); } } }, 'Copy')),
      h('p', { class: 'fine' }, 'This line identifies the version only. It contains nothing about your closet.')));
}
