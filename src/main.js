import './styles.css';
import { h } from './ui.js';
import { S, onRender, render, reload, refreshContext } from './state.js';
import { todayView } from './views/today.js';
import { closetView } from './views/closet.js';
import { gapsView } from './views/gaps.js';
import { settingsView } from './views/settings.js';

const TABS = [['today', 'Today', '◐'], ['closet', 'Closet', '▤'], ['gaps', 'Gaps', '◇'], ['settings', 'Details', '⚙']];
const VIEWS = { today: todayView, closet: closetView, gaps: gapsView, settings: settingsView };
const root = document.getElementById('app');
let seenDay = new Date().toDateString();

onRender(() => {
  document.body.classList.toggle('bedside', S.bedside && S.tab === 'today');
  const nav = h('nav', { class: 'nav', 'aria-label': 'Sections' },
    h('span', { class: 'nav-mark' }, 'D', h('em', {}, 'E')),
    ...TABS.map(([id, label, icon]) => h('button', { class: S.tab === id ? 'on' : '', 'aria-current': S.tab === id ? 'page' : null, onclick: () => { S.tab = id; S.bedside = false; render(); window.scrollTo(0, 0); } },
      h('i', { 'aria-hidden': 'true' }, icon), label)));
  root.replaceChildren(nav, h('main', { class: 'page', key: S.tab }, VIEWS[S.tab]()));
});

(async () => {
  await reload();
  render();
  await refreshContext();
  render();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
  // Coming back to the app (morning tap): refresh the day.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    // A new day since we last looked: "tomorrow" has become "today".
    const today = new Date().toDateString();
    if (today !== seenDay) { seenDay = today; S.dayOffset = new Date().getHours() >= 19 ? 1 : 0; S.bedside = false; }
    await refreshContext(); render();
  });
  setInterval(() => { if (S.bedside) render(); }, 60000);
})();
