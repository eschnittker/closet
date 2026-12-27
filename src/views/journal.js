// The journal: what was actually worn, and what that says about the wardrobe.
import { toast, h, board, visual, wordmark, icon } from '../ui.js';
import { S, render, go, live, resolve, verdictDay, setVerdict, confirmWear, clearPlan, fiberOpts } from '../state.js';
import { fiberStatus } from '../fiber.js';
import { gaps, insights, nameOf, catOf, lookName } from '../engine.js';
import { iso } from '../context.js';
import { showItem } from './closet.js';
import { putItem } from '../store.js';
import { reload } from '../state.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const VERDICTS = { yes: ['Absolutely', 'Worth repeating.'], changes: ['With a few changes', 'Keep the idea. Try one swap next time.'], changed: ['I changed at 11 a.m.', 'A short wear still tells you something.'] };
const REASONS = ['Loved the silhouette', 'Felt like me', 'Waist dug in', 'Too warm', 'Too cold', 'Kept adjusting it', 'Shoes hurt'];
const display = (it) => it.name || nameOf(it);
const short = (d) => { const x = new Date(d + 'T12:00'); return `${MONTHS[x.getMonth()].slice(0, 3)} ${x.getDate()}`; };

// "Did it stay on?" One tap records the verdict; a reason is optional.
function verdictCard(l) {
  const slots = resolve(l.worn || l.plan.slots);
  if (!(slots.dress || (slots.top && slots.bottom))) return null;
  const outfit = { slots, items: Object.values(slots) };
  const name = l.plan?.name || lookName(outfit, { date: l.date }, 0);
  const head = [h('h1', { class: 'title' }, 'Did it stay on?'), h('p', { class: 'sub' }, `${name} · ${short(l.date)}`), h('div', { class: 'stage', style: { maxWidth: '300px' } }, board(outfit, { mini: true }))];
  if (l.verdict) {
    const reasons = new Set(l.reasons || []);
    return h('div', { class: 'stack' }, ...head, h('hr', { class: 'rule' }),
      h('div', { class: 'saved', style: { minHeight: 0 } }, h('span', { class: 'tick' }, icon('check')), 'Wear note saved'),
      h('div', {}, h('h2', { class: 'title sm' }, VERDICTS[l.verdict][0]), h('p', { class: 'sub' }, VERDICTS[l.verdict][1])),
      h('p', { class: 'label' }, 'Anything to remember? (optional)'),
      h('div', { class: 'chips' }, ...REASONS.map((r) => h('button', { class: 'chip' + (reasons.has(r) ? ' on' : ''), onclick: async () => { reasons.has(r) ? reasons.delete(r) : reasons.add(r); await setVerdict(l.date, l.verdict, [...reasons]); render(); } }, r))),
      Object.values(slots).some((i) => !i.hamper && ['top', 'bottom', 'dress'].includes(catOf(i))) ? h('button', { class: 'link', onclick: async () => { for (const i of Object.values(slots)) if (['top', 'bottom', 'dress'].includes(catOf(i))) { i.hamper = true; await putItem(i); } await reload(); render(); toast('In the hamper until you tap “All clean” in Closet.'); } }, 'Send what I wore to the hamper') : null,
      h('button', { class: 'link', onclick: async () => { await setVerdict(l.date, null, []); render(); } }, 'Change answer'));
  }
  return h('div', { class: 'stack' }, ...head,
    h('p', { class: 'label' }, 'Would you wear this outfit again?'),
    ...Object.entries(VERDICTS).map(([k, [label]]) => h('button', { class: 'choice', onclick: async () => { await setVerdict(l.date, k); render(); } }, label, icon('next'))),
    h('button', { class: 'link quiet', onclick: async () => { await confirmWear(l.date, null); if (l.plan) await clearPlan(l.date); render(); } }, 'I did not wear this'));
}

// Materials: a count of GARMENTS (tops, bottoms, dresses, layers) by what their main fabric is. Not a measure of fibre weight.
function materials() {
  const opts = fiberOpts();
  const g = S.items.filter((i) => !i.pending && !i.unsorted && !i.out && !(i.sample && S.settings.hideSample) && ['top', 'bottom', 'dress', 'outer'].includes(catOf(i)));
  if (!g.length) return null;
  const st = g.map((i) => ({ i, f: fiberStatus(i.fiber, opts) }));
  const over = st.filter((x) => x.f.status === 'over'), mostly = st.filter((x) => x.f.status === 'under' && x.f.natural >= 90), mixed = st.filter((x) => x.f.status === 'under' && x.f.natural < 90);
  const need = st.filter((x) => ['none', 'unclear'].includes(x.f.status)), waiting = over.filter((x) => !x.i.fabricDecision).length;
  const open = (list) => () => { S.filter = 'fabrics'; S.fabricList = list; go('closet'); };
  return h('div', { class: 'stack' }, h('hr', { class: 'rule' }), h('p', { class: 'label' }, 'Materials'),
    h('div', { class: 'stats mat' },
      h('button', { onclick: open('done') }, h('span', {}, '90%+ natural'), h('b', {}, mostly.length)),
      h('button', { onclick: open('done') }, h('span', {}, 'Blends'), h('b', {}, mixed.length)),
      h('button', { onclick: open('over') }, h('span', {}, `${opts.threshold}%+ ${opts.countRegenerated ? 'non-natural' : 'synthetic'}`), h('b', {}, over.length))),
    h('p', { class: 'fine' }, `Counts garments, not fibre weight: ${g.length} tops, bottoms, dresses and layers, by main fabric. ${need.length} still need${need.length === 1 ? 's' : ''} a label.`),
    h('button', { class: 'navrow', onclick: open(waiting ? 'over' : 'need') }, h('div', {}, h('b', {}, 'Review my fabrics'), h('span', { class: 'm' }, waiting ? `${waiting} piece${waiting === 1 ? '' : 's'} at your ${opts.threshold}% threshold` : need.length ? `${need.length} label${need.length === 1 ? '' : 's'} to check` : 'All decided')), icon('next')));
}

export function journalView() {
  const closet = live();
  const today = iso(new Date()), month = today.slice(0, 7);
  const head = h('div', { class: 'top' }, wordmark(), h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: () => go('settings') }, icon('gear')));
  const pending = verdictDay();

  // Wear counts come only from confirmed wears. Logging began with the first one.
  const worn = Object.values(S.logs).filter((l) => l.worn).map((l) => l.date).sort();
  const began = worn[0];
  const eligible = closet.filter((i) => !['bag', 'accessory'].includes(catOf(i)));
  const thisMonth = (i) => (i.wears || []).filter((d) => d.startsWith(month)).length;
  const inRotation = eligible.filter((i) => thisMonth(i) > 0);
  const top = [...eligible].sort((a, b) => thisMonth(b) - thisMonth(a))[0];
  const ins = insights(closet, today);
  const missing = gaps(closet).filter((g) => !g.have).sort((a, b) => b.unlocks - a.unlocks);

  return h('section', {}, head,
    pending ? verdictCard(pending) : null, pending ? h('hr', { class: 'rule' }) : null,
    h('div', {}, h(pending ? 'h2' : 'h1', { class: 'title' + (pending ? ' sm' : '') }, 'What I actually wear'), h('p', { class: 'sub' }, `Wardrobe journal · ${MONTHS[+month.slice(5) - 1]}`)),
    !began ? h('div', { class: 'hero', style: { gridTemplateColumns: '1fr' } }, h('p', { class: 'eyebrow' }, 'Nothing logged yet'),
      h('p', {}, 'Wear counts start the first time you tap “I am wearing this”. A saved plan alone never counts as a wear.'))
      : top && thisMonth(top) ? h('button', { class: 'hero', onclick: () => showItem(top) }, h('div', {}, h('p', { class: 'eyebrow' }, 'Most worn this month'), h('p', { class: 'big' }, `${thisMonth(top)} wear${thisMonth(top) === 1 ? '' : 's'}`), h('p', {}, display(top))), h('span', { class: 'tile' }, visual(top))) : null,
    materials(),
    eligible.length ? h('div', { class: 'stack' }, h('p', { class: 'label' }, 'Closet in rotation'),
      h('p', { class: 'title sm' }, `${inRotation.length} of ${eligible.length} clothing and shoe items worn`),
      h('div', { class: 'marks' }, ...eligible.map((i) => h('i', { class: thisMonth(i) ? 'on' : '' }))),
      h('p', { class: 'fine' }, began ? `Each mark is one garment or pair of shoes. Worn at least once this month. Logging began ${short(began)}; earlier wears are unknown, not zero.` : 'Each mark is one garment or pair of shoes with a photo. Bags, jewellery and scarves are not counted.')) : null,
    ins.idle.length ? h('div', { class: 'stack' }, h('hr', { class: 'rule' }), h('p', { class: 'label' }, `Not worn in 45 days · ${ins.idle.length}`),
      h('div', { class: 'idle' }, ...ins.idle.slice(0, 12).map((it) => h('button', { 'aria-label': display(it), onclick: () => { S.subject = it.id; go('looks'); } }, h('span', { class: 'tile' }, visual(it))))),
      h('p', { class: 'fine' }, 'Tap one to see ways to wear it.')) : null,
    h('div', {},
      h('button', { class: 'navrow', onclick: () => go('looks') }, h('div', {}, h('b', {}, 'Bring a piece back'), h('span', { class: 'm' }, 'One underworn piece, up to three looks')), icon('next')),
      missing.length ? h('details', {}, h('summary', { class: 'navrow' }, h('div', {}, h('b', {}, 'Pieces to check at home'), h('span', { class: 'm' }, `${missing.length} common staples with no photo here yet. You may well own them: a missing photo is not a gap.`)), icon('next')),
        ...missing.slice(0, 8).map((m) => h('div', { class: 'gap' },
          h('div', {}, h('b', {}, m.name), h('p', { class: 'fine' }, 'If you own one, photograph it.' + (m.unlocks ? ` It would pair with ${m.unlocks} piece${m.unlocks === 1 ? '' : 's'} already here.` : '')))))) : null,
      ins.notes.length ? h('div', { class: 'panel' }, h('p', { class: 'label' }, 'The honest read'), ...ins.notes.map((n) => h('p', { class: 'sub' }, n))) : null));
}
