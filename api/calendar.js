// Tiny proxy so the browser can read a private calendar feed (calendar hosts do not send CORS headers).
// Deliberately NOT an open proxy: only known calendar hosts, only https, only calendar bodies.
const ALLOWED = [
  /^calendar\.google\.com$/,
  /^([a-z0-9-]+\.)?icloud\.com$/,
  /^outlook\.(office365|live|office)\.com$/,
  /^([a-z0-9-]+\.)?fastmail\.com$/,
];

export default async function handler(req, res) {
  let target;
  try {
    target = new URL(String(req.query.url || '').replace(/^webcal:/i, 'https:'));
  } catch {
    return res.status(400).send('Bad url');
  }
  if (target.protocol !== 'https:' || !ALLOWED.some((re) => re.test(target.hostname))) {
    return res.status(400).send('Only Google, iCloud, Outlook and Fastmail calendar feeds are supported');
  }
  try {
    const r = await fetch(target, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return res.status(502).send('Calendar returned ' + r.status);
    const text = await r.text();
    if (text.length > 5_000_000 || !text.includes('BEGIN:VCALENDAR')) return res.status(502).send('Not a calendar feed');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=900');
    return res.status(200).send(text);
  } catch {
    return res.status(502).send('Could not reach the calendar');
  }
}
