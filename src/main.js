import './styles.css';
import { h, icon } from './ui.js';
import { S, onRender, render, reload, refreshContext, go } from './state.js';
import { todayView } from './views/today.js';
import { closetView } from './views/closet.js';
import { looksView } from './views/looks.js';
import { journalView } from './views/journal.js';
import { settingsView } from './views/settings.js';
import { upgradeSample } from './sample.js';

const TABS = [['tomorrow', null, 'home'], ['closet', 'Closet', 'hanger'], ['looks', 'Looks', 'looks'], ['journal', 'Journal', 'journal']];
const VIEWS = { tomorrow: todayView, closet: closetView, looks: looksView, journal: journalView, settings: settingsView };
const root = document.getElementById('app');
let seenDay = new Date().toDateString();
const planningHour = () => (new Date().getHours() >= 15 ? 1 : 0);

onRender(() => {
  document.body.classList.toggle('bedside', S.bedside && S.tab === 'tomorrow');
  const current = S.tab === 'settings' ? 'journal' : S.tab;
  const nav = h('nav', { class: 'nav', 'aria-label': 'Sections' }, h('div', { class: 'nav-in' },
    ...TABS.map(([id, label, ic]) => h('button', { class: current === id ? 'on' : '', 'aria-current': current === id ? 'page' : null, onclick: () => go(id) },
      icon(ic), label || (S.dayOffset ? 'Tomorrow' : 'Today')))));
  root.replaceChildren(h('main', { class: 'page' + (S.tab === 'tomorrow' ? ' wide' : S.tab === 'closet' ? ' closet-page' : '') }, VIEWS[S.tab]()), nav);
});

(async () => {
  await reload();
  if (await upgradeSample()) await reload();
  render();
  await refreshContext();
  render();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
  // Coming back to the app (the morning tap): refresh the day.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    // A new day since we last looked: "tomorrow" has become "today".
    const today = new Date().toDateString();
    if (today !== seenDay) { seenDay = today; S.dayOffset = planningHour(); S.bedside = false; }
    await refreshContext(); render();
  });
  setInterval(() => { if (S.bedside) render(); }, 60000);
})();
