import './styles.css';
import { h, icon } from './ui.js';
import { S, onRender, render, reload, refreshContext, go } from './state.js';
import { todayView } from './views/today.js';
import { closetView } from './views/closet.js';
import { looksView } from './views/looks.js';
import { journalView } from './views/journal.js';
import { settingsView } from './views/settings.js';
import { upgradeSample } from './sample.js';
import { fromHandoff } from './link.js';
import { linkSheet } from './views/closet.js';

const TABS = [['tomorrow', 'Plan', 'cal'], ['closet', 'Closet', 'hanger'], ['looks', 'Looks', 'layers'], ['journal', 'Journal', 'journal']];
const VIEWS = { tomorrow: todayView, closet: closetView, looks: looksView, journal: journalView, settings: settingsView };
const root = document.getElementById('app');
let seenDay = new Date().toDateString();
let lastTab = null;
const planningHour = () => (new Date().getHours() >= 15 ? 1 : 0);

onRender(() => {
  document.body.classList.toggle('bedside', S.bedside && S.tab === 'tomorrow');
  const current = S.tab === 'settings' ? 'journal' : S.tab;
  const nav = h('nav', { class: 'nav', 'aria-label': 'Sections' }, h('div', { class: 'nav-in' },
    ...TABS.map(([id, label, ic]) => h('button', { class: current === id ? 'on' : '', 'aria-current': current === id ? 'page' : null, onclick: () => go(id) },
      icon(ic), label))));
  // Only a change of tab animates in; an ordinary re-render must not blink the page.
  const enter = lastTab !== S.tab; lastTab = S.tab;
  const y = scrollY;
  root.replaceChildren(h('main', { class: 'page' + (enter ? ' enter' : '') + (S.tab === 'tomorrow' ? ' wide' : S.tab === 'closet' ? ' closet-page' : '') }, VIEWS[S.tab]()), nav);
  if (!enter) scrollTo(0, y);
});

(async () => {
  await reload();
  if (await upgradeSample()) await reload();
  render();
  await refreshContext();
  render();
  // A product sent from the "Send to Selvedge" bookmark arrives in the address after #add=.
  const handoff = () => { if (!location.hash.startsWith('#add=')) return; const found = fromHandoff(location.hash); history.replaceState(null, '', location.pathname + location.search); if (found) { go('closet'); linkSheet(null, found); } };
  handoff(); addEventListener('hashchange', handoff);
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
  // Coming back to the app (the morning tap): refresh the day.
  // "Tomorrow" becomes "today" at midnight, and the default flips to planning tomorrow mid-afternoon,
  // whether the app was reopened or simply left on (bedside mode keeps the screen awake all night).
  let seenPhase = planningHour();
  const keepUp = () => {
    const today = new Date().toDateString(), phase = planningHour();
    if (today === seenDay && phase === seenPhase) return false;
    seenDay = today; seenPhase = phase; S.dayOffset = phase; S.preview = null; S.browse = false;
    return true;
  };
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    keepUp(); await refreshContext(); render();
  });
  setInterval(() => { if (keepUp() || S.bedside) render(); }, 60000);
})();
