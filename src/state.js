// One shared app state. Screens read it, change it, then call render().
import { allItems, settings, allLogs } from './store.js';
import { getWeather, getCalendar, eventsOn, occasionFrom, cyclePhase, iso, addDays } from './context.js';

export const S = {
  items: [], logs: {}, settings: settings(), weather: null, calendar: null,
  tab: 'today', dayOffset: new Date().getHours() >= 19 ? 1 : 0, // after 7pm you are planning tomorrow
  shuffle: 0, swaps: {}, filter: 'all', bedside: false,
};

let renderFn = () => {};
export const onRender = (fn) => { renderFn = fn; };
export const render = () => renderFn();

export async function reload() {
  S.items = await allItems();
  S.logs = Object.fromEntries((await allLogs()).map((l) => [l.date, l]));
  S.settings = settings();
}

export async function refreshContext() {
  const [w, c] = await Promise.all([getWeather(S.settings.loc), getCalendar(S.settings.ics)]);
  S.weather = w; S.calendar = c;
}

// Pieces the stylist may use: confirmed, not archived.
// With photosOnly (the default) a piece is not styled until it has a real photo. The sample closet is exempt.
export const live = () => S.items.filter((i) => !i.pending && !i.archived && (i.img || i.sample || !S.settings.photosOnly));

// Everything the stylist needs to know about the chosen day.
export function dayContext() {
  const day = addDays(new Date(), S.dayOffset), date = iso(day);
  const wx = S.weather?.[date] || null;
  const events = Array.isArray(S.calendar) ? eventsOn(S.calendar, day) : [];
  const auto = occasionFrom(events, day);
  const override = S.settings.occasionOverride?.[date];
  return {
    day, date, wx, events,
    occasion: override || auto.occasion, auto: auto.occasion, event: override ? null : auto.event,
    feels: wx?.feels ?? null, rainChance: wx?.rain ?? 0,
    cycle: cyclePhase(S.settings.cycle, date),
  };
}
