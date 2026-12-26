// The day's context: weather (Open-Meteo, no key), calendar (private .ics feed), cycle phase.

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const WMO = [
  [[0], 'Clear', '☀'], [[1, 2], 'Partly cloudy', '⛅'], [[3], 'Overcast', '☁'], [[45, 48], 'Fog', '≋'],
  [[51, 53, 55, 56, 57], 'Drizzle', '☂'], [[61, 63, 65, 66, 67, 80, 81, 82], 'Rain', '☂'],
  [[71, 73, 75, 77, 85, 86], 'Snow', '❄'], [[95, 96, 99], 'Storms', '⚡'],
];
export const describeCode = (c) => { const m = WMO.find(([codes]) => codes.includes(c)); return m ? { text: m[1], icon: m[2] } : { text: '', icon: '' }; };

export async function geocode(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(name)}`);
  const j = await r.json();
  return (j.results || []).map((p) => ({ name: [p.name, p.admin1, p.country_code].filter(Boolean).join(', '), lat: p.latitude, lon: p.longitude }));
}

// Returns { [isoDate]: { hi, lo, feels, rain, code } } in °F, cached for an hour.
export async function getWeather(loc) {
  if (!loc) return null;
  const key = 'closet.weather';
  try {
    const c = JSON.parse(localStorage.getItem(key));
    if (c && c.lat === loc.lat && c.lon === loc.lon && Date.now() - c.at < 36e5) return c.days;
  } catch {}
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=3`;
    const d = (await (await fetch(u)).json()).daily;
    const days = {};
    d.time.forEach((t, i) => {
      days[t] = {
        hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i],
        // You dress for the day, not the 5am low, so weight the high.
        feels: d.apparent_temperature_max[i] * 0.65 + d.apparent_temperature_min[i] * 0.35,
        rain: d.precipitation_probability_max[i] ?? 0, code: d.weather_code[i],
      };
    });
    localStorage.setItem(key, JSON.stringify({ lat: loc.lat, lon: loc.lon, at: Date.now(), days }));
    return days;
  } catch {
    try { return JSON.parse(localStorage.getItem(key)).days; } catch { return null; }
  }
}

export const toUnit = (f, unit) => Math.round(unit === 'C' ? (f - 32) * 5 / 9 : f);

// ---- Cycle ---------------------------------------------------------------
export function cyclePhase(cfg, dateIso) {
  if (!cfg?.on || !cfg.lastStart) return null;
  const len = cfg.length || 28, per = cfg.period || 5;
  const diff = Math.round((new Date(dateIso) - new Date(cfg.lastStart)) / 864e5);
  if (diff < 0) return null;
  const day = (diff % len) + 1;
  const ov = len - 14; // ovulation sits ~14 days before the next period
  let phase;
  if (day <= per) phase = 'menstrual';
  else if (day < ov - 1) phase = 'follicular';
  else if (day <= ov + 1) phase = 'ovulatory';
  else if (day > len - 5) phase = 'late luteal';
  else phase = 'luteal';
  return { day, phase, stale: diff > len * 3 };
}

// ---- Calendar ------------------------------------------------------------
const unfold = (t) => t.replace(/\r?\n[ \t]/g, '');
function parseDt(v, params) {
  const m = v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (h == null) return { date: new Date(+y, mo - 1, +d), allDay: true };
  // TZID times are treated as wall-clock time, which is right unless you are travelling.
  return { date: z ? new Date(Date.UTC(+y, mo - 1, +d, +h, +mi)) : new Date(+y, mo - 1, +d, +h, +mi), allDay: false };
}

export function parseIcs(text) {
  const events = [];
  let cur = null;
  for (const line of unfold(text).split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') cur = { ex: [] };
    else if (line === 'END:VEVENT') { if (cur?.start) events.push(cur); cur = null; }
    else if (cur) {
      const i = line.indexOf(':'); if (i < 0) continue;
      const [prop, ...params] = line.slice(0, i).split(';'); const val = line.slice(i + 1);
      if (prop === 'SUMMARY') cur.title = val.replace(/\\([,;])/g, '$1').replace(/\\n/gi, ' ');
      else if (prop === 'DTSTART') cur.start = parseDt(val, params);
      else if (prop === 'RRULE') cur.rrule = Object.fromEntries(val.split(';').map((p) => p.split('=')));
      else if (prop === 'EXDATE') val.split(',').forEach((v) => { const d = parseDt(v); if (d) cur.ex.push(iso(d.date)); });
      else if (prop === 'STATUS') cur.status = val;
      else if (prop === 'RECURRENCE-ID') cur.override = true;
      else if (prop === 'TRANSP') cur.transp = val;
    }
  }
  return events;
}

const DOW = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function occursOn(ev, day) {
  const s = ev.start.date, d0 = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  const target = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  if (iso(d0) === iso(target)) return true;
  const r = ev.rrule;
  if (!r || target < d0 || ev.ex.includes(iso(target))) return false;
  if (r.UNTIL) { const u = parseDt(r.UNTIL); if (u && target > u.date) return false; }
  const n = Math.round((target - d0) / 864e5), int = +(r.INTERVAL || 1);
  if (r.COUNT && r.FREQ === 'DAILY' && n / int >= +r.COUNT) return false;
  if (r.FREQ === 'DAILY') return n % int === 0;
  if (r.FREQ === 'WEEKLY') {
    const days = r.BYDAY ? r.BYDAY.split(',') : [DOW[d0.getDay()]];
    if (!days.includes(DOW[target.getDay()])) return false;
    const wk = Math.floor((n + d0.getDay()) / 7);
    if (r.COUNT && wk / int >= +r.COUNT / days.length) return false;
    return wk % int === 0;
  }
  if (r.FREQ === 'MONTHLY' && !r.BYDAY) return target.getDate() === d0.getDate();
  if (r.FREQ === 'YEARLY') return target.getDate() === d0.getDate() && target.getMonth() === d0.getMonth();
  return false;
}

export function eventsOn(events, day) {
  return events
    .filter((e) => e.status !== 'CANCELLED' && !e.override && occursOn(e, day))
    .map((e) => ({ title: e.title || 'Busy', allDay: e.start.allDay, time: e.start.allDay ? null : e.start.date.toTimeString().slice(0, 5) }))
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

const RULES = [
  ['active', /\b(gym|workout|yoga|pilates|run|running|spin|barre|hike|tennis|pickleball|training|crossfit|lift)\b/i],
  ['night', /\b(dinner|date|drinks|party|wedding|gala|cocktail|birthday|concert|show|reception|happy hour)\b/i],
  ['meeting', /\b(pitch|client|presentation|interview|board|keynote|speaking|podcast|photoshoot|shoot|discovery call|proposal|kickoff|kick-off|onboarding|review)\b/i],
];
// Read a day's events and decide what kind of day it is. Highest-stakes event wins.
export function occasionFrom(events, day) {
  const order = ['meeting', 'night', 'active'];
  let best = null;
  for (const e of events) for (const [occ, re] of RULES) {
    if (re.test(e.title) && (!best || order.indexOf(occ) < order.indexOf(best.occasion))) best = { occasion: occ, event: e.title };
  }
  if (best) return best;
  const timed = events.filter((e) => !e.allDay);
  const weekend = [0, 6].includes(day.getDay());
  if (timed.length && !weekend) return { occasion: 'work', event: timed.length > 1 ? null : timed[0].title };
  return { occasion: weekend ? 'easy' : 'work', event: null };
}

export async function getCalendar(url) {
  if (!url) return null;
  const key = 'closet.ics';
  try {
    const c = JSON.parse(localStorage.getItem(key));
    if (c && c.url === url && Date.now() - c.at < 18e5) return parseIcs(c.text);
  } catch {}
  try {
    const r = await fetch(import.meta.env.BASE_URL + 'api/calendar?url=' + encodeURIComponent(url));
    if (r.status === 404) throw new Error('calendar reading is not available on this host yet');
    if (!r.ok) throw new Error(await r.text());
    const text = await r.text();
    if (!text.includes('BEGIN:VCALENDAR')) throw new Error('Not a calendar feed');
    try { localStorage.setItem(key, JSON.stringify({ url, at: Date.now(), text })); } catch {}
    return parseIcs(text);
  } catch (e) {
    try { return parseIcs(JSON.parse(localStorage.getItem(key)).text); } catch { return { error: String(e.message || e) }; }
  }
}
