// Shop the closet: a catalogue of things that are already paid for.
import { h, visual, sheet, seg, toast, wordmark, icon } from '../ui.js';
import { S, render, reload, go } from '../state.js';
import { TYPES, CATS, catOf, nameOf } from '../engine.js';
import { colorFamily } from '../color.js';
import { putItem, delItem, newItem, saveSettings, importAll } from '../store.js';
import { garmentSvg } from '../garments.js';
import { processPhoto } from '../cutout.js';

const display = (it) => it.name || nameOf(it);
const needsPhoto = (it) => !it.img && !it.sample;
const money = (n) => '$' + (Number.isInteger(n) ? n : n.toFixed(2));

// ---- Adding ----------------------------------------------------------------
// Pick many photos at once; each is cut out on the device, then tagged one by one (type is a single tap).
export function startAdd(forItem) {
  const input = h('input', { type: 'file', accept: 'image/*', multiple: !forItem, style: { display: 'none' } });
  input.onchange = async () => {
    const files = [...input.files]; input.remove();
    if (!files.length) return;
    const status = h('p', { class: 'sub' }, 'Starting');
    const bar = h('div', { class: 'bar' }, h('i'));
    const s = sheet(h('div', { class: 'working' }, h('h2', { class: 'title sm' }, 'Cutting out'), status, bar,
      h('p', { class: 'fine' }, 'This happens on your device. The first photo takes longer while the cut-out tool downloads once.')));
    const done = []; let uncut = 0;
    for (let i = 0; i < files.length; i++) {
      bar.firstChild.style.width = `${(i / files.length) * 100}%`;
      status.textContent = `Photo ${i + 1} of ${files.length}`;
      try {
        const r = await processPhoto(files[i], (m) => { status.textContent = `Photo ${i + 1} of ${files.length} · ${m}`; });
        if (!r.cut) uncut++;
        done.push(r);
      } catch (e) { console.error(e); }
    }
    s.close();
    if (!done.length) return toast('Those photos could not be read.');
    if (uncut) toast('Kept the original background on ' + uncut + (uncut > 1 ? ' photos.' : ' photo.'));
    if (forItem) {
      Object.assign(forItem, { img: done[0].blob, cut: done[0].cut, color: done[0].color, sample: false, photoFrom: null });
      await putItem(forItem); await reload(); render(); return editItem(forItem);
    }
    tagQueue(done.map((r) => newItem('tee', { img: r.blob, cut: r.cut, color: r.color, draft: true })));
  };
  document.body.append(input); input.click();
}

function tagQueue(queue) {
  const next = async () => {
    const it = queue.shift();
    if (!it) { await reload(); render(); return toast('Added to your closet.'); }
    editItem(it, { isNew: true, remaining: queue.length, onDone: next });
  };
  next();
}

function typePicker(it, onpick) {
  const grid = h('div', { class: 'types' });
  for (const [cat, label] of CATS) {
    grid.append(h('p', { class: 'eyebrow' }, label));
    const row = h('div', { class: 'type-row' });
    for (const [sub, t] of Object.entries(TYPES).filter(([, t]) => t.cat === cat)) {
      row.append(h('button', { type: 'button', class: 'type' + (it.sub === sub && !it.draft ? ' on' : ''), 'data-sub': sub,
        onclick: (e) => { grid.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); onpick(sub); },
      }, h('span', { html: garmentSvg(sub, '#d8cfbf') }), t.label));
    }
    grid.append(row);
  }
  return grid;
}

export function editItem(it, { isNew, remaining = 0, onDone } = {}) {
  const draft = { ...it };
  let picked = !isNew;
  const preview = h('div', { class: 'preview' }, visual(draft));
  const repaint = () => { if (!draft.img) preview.replaceChildren(visual(draft)); };
  const text = (key, ph, extra = {}) => h('input', { class: 'field', placeholder: ph, value: draft[key] ?? '', oninput: (e) => { draft[key] = extra.type === 'number' ? (e.target.value === '' ? null : +e.target.value) : e.target.value; }, ...extra });
  const fam = h('span', { class: 'muted' }, colorFamily(draft.color));
  const color = h('input', { type: 'color', value: draft.color, 'aria-label': 'Colour', oninput: (e) => { draft.color = e.target.value; fam.textContent = colorFamily(draft.color); repaint(); } });
  const dials = h('div', { class: 'stack' });
  const paintDials = () => dials.replaceChildren(
    h('label', { class: 'f' }, 'Warmth', seg([[1, 'Light'], [2, 'Mid'], [3, 'Warm']], draft.warmth, (v) => { draft.warmth = v; })),
    h('label', { class: 'f' }, 'Dressiness', seg([[1, 'Casual'], [2, 'Smart'], [3, 'Dressy']], draft.formality, (v) => { draft.formality = v; })),
    h('label', { class: 'f' }, 'Feel', seg([[1, 'Structured'], [2, 'Easy'], [3, 'Soft']], draft.comfort, (v) => { draft.comfort = v; })),
    ['bottom', 'dress'].includes(draft.cat) && h('label', { class: 'f' }, 'Waistband', seg([[undefined, 'Not sure yet'], ['easy', 'Easy'], ['structured', 'Structured']], draft.waist, (v) => { draft.waist = v; })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!draft.active, onchange: (e) => { draft.active = e.target.checked; } }), 'Activewear'));
  paintDials();
  const types = typePicker(draft, (sub) => {
    const t = TYPES[sub]; picked = true;
    Object.assign(draft, { sub, cat: t.cat, warmth: t.w ?? 2, formality: t.f ?? 2, comfort: t.c ?? 2 });
    paintDials(); repaint(); save.disabled = false;
  });
  const save = h('button', { class: 'btn primary', disabled: !picked, onclick: async () => {
    delete draft.draft; Object.assign(it, draft);
    await putItem(it); s.close();
    if (onDone) onDone(); else { await reload(); render(); }
  } }, isNew ? (remaining ? `Save · ${remaining} more` : 'Save') : 'Save');

  const body = h('div', { class: 'edit' },
    h('h2', { class: 'title sm' }, isNew ? 'What is it?' : 'Edit this piece'),
    h('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, preview,
      h('div', { class: 'stack', style: { flex: 1, minWidth: 0 } }, text('name', 'Name, e.g. Gingham dress'), text('source', 'Brand'), h('div', { class: 'row' }, color, fam))),
    isNew ? types : h('details', {}, h('summary', { class: 'link' }, 'Change type'), types),
    dials,
    h('details', { open: !isNew && !!(draft.fiber || draft.price || draft.note || draft.print) }, h('summary', { class: 'link' }, 'Print, fabric, price and a note'),
      h('div', { class: 'stack', style: { paddingTop: '8px' } },
        h('label', { class: 'f' }, 'Print or pattern, if any', text('print', 'e.g. gingham, stripe, floral')),
        h('label', { class: 'f' }, 'Fabric, as the care label says', text('fiber', 'e.g. 100% cotton')),
        h('label', { class: 'f' }, 'Price paid', text('price', 'e.g. 228', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' })),
        h('label', { class: 'f' }, 'A note in your own words', text('note', 'e.g. Lovely, but what goes over it?')))),
    isNew && h('button', { class: 'link quiet', onclick: () => { s.close(); onDone?.(); } }, 'Skip this one'),
    save,
    !isNew && h('div', { class: 'row between' },
      h('button', { class: 'link', onclick: () => { s.close(); startAdd(it); } }, it.img ? 'Retake photo' : 'Add photo'),
      h('button', { class: 'link danger', onclick: async (e) => { if (!e.currentTarget.dataset.sure) { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = 'Tap again to remove'; return; } await delItem(it.id); s.close(); await reload(); render(); } }, 'Remove from closet')));
  const s = sheet(body, { wide: true });
}

// ---- A piece's own page ------------------------------------------------------
export function showItem(it) {
  const wears = it.wears?.length || 0;
  const set = async (patch) => { Object.assign(it, patch); await putItem(it); await reload(); render(); };
  const s = sheet(h('div', { class: 'detail' },
    h('span', { class: 'tile tall' }, visual(it),
      h('button', { class: 'keeper', 'aria-label': it.fav ? 'Remove from keepers' : 'Mark as a keeper', onclick: async () => { await set({ fav: !it.fav }); s.close(); showItem(it); } },
        it.fav && h('i', { class: 'gingham' }), it.fav && 'Keeper', h('span', { class: 'ic', html: icon('heart').innerHTML, style: it.fav ? { fill: 'currentColor' } : null }))),
    h('div', {}, it.source && h('p', { class: 'eyebrow' }, it.source), h('h2', { class: 'title' }, display(it)),
      h('p', { class: 'sub' }, it.fiber || 'Fabric not checked yet')),
    h('div', { class: 'stats' },
      h('div', {}, h('span', {}, 'Wears'), h('b', {}, wears)),
      // Cost per wear only when both the price and at least one logged wear are known.
      h('div', {}, h('span', {}, 'Cost per wear'), h('b', {}, it.price && wears ? money(Math.round((it.price / wears) * 100) / 100) : '—')),
      h('div', {}, h('span', {}, 'Paid'), h('b', {}, it.price ? money(it.price) : '—'))),
    it.note && h('p', { class: 'quote' }, `“${it.note}”`),
    it.hamper && h('p', { class: 'fine' }, 'In the hamper, so it is left out of looks.'),
    needsPhoto(it) && it.ref && h('p', { class: 'fine' }, 'This is the shop’s photo, worn by a model. It helps you recognise the piece, but looks need a photo of the piece on its own.' + (it.refNote ? ' ' + it.refNote : '')),
    needsPhoto(it) ? h('button', { class: 'btn primary', onclick: () => { s.close(); startAdd(it); } }, icon('plus'), 'Add a photo')
      : h('button', { class: 'btn primary', disabled: !!it.hamper, onclick: () => { s.close(); S.subject = it.id; go('looks'); } }, icon('hanger'), `Style this ${TYPES[it.sub]?.label.split(' /')[0].toLowerCase() || 'piece'}`),
    h('div', { class: 'row between' },
      h('button', { class: 'link', onclick: async () => { await set({ hamper: !it.hamper }); s.close(); toast(it.hamper ? 'In the hamper. Left out until it is clean.' : 'Fresh out of the laundry.'); } }, it.hamper ? 'Back from the laundry' : 'Send to the hamper'),
      h('button', { class: 'link', onclick: () => { s.close(); editItem(it); } }, 'Edit'))), { wide: true });
}

// ---- Inbox review tray -------------------------------------------------------
// A purchase is a clue. Each find gets one quick answer; "Unsure" keeps it in the tray.
function reviewInbox() {
  const queue = S.items.filter((i) => i.pending);
  const card = h('div', { class: 'review' });
  const s = sheet(card);
  const show = () => {
    const it = queue[0];
    if (!it) { s.close(); reload().then(render); return toast('Tray reviewed.'); }
    const decide = async (keep) => { queue.shift(); if (keep === true) { it.pending = false; await putItem(it); } else if (keep === false) await delItem(it.id); show(); };
    card.replaceChildren(
      h('p', { class: 'eyebrow' }, `From your inbox · ${queue.length} left`),
      h('span', { class: 'tile tall' }, visual(it)),
      h('h2', { class: 'title sm' }, display(it)),
      h('p', { class: 'sub' }, [it.source, it.bought, it.maybeReturned && 'may have been returned'].filter(Boolean).join(' · ')),
      it.ref && h('p', { class: 'fine' }, 'Shop photo, to help you recognise it.' + (it.refNote ? ' ' + it.refNote : '')),
      h('button', { class: 'btn primary', onclick: () => decide(true) }, 'Still own it'),
      h('div', { class: 'grid2', style: { width: '100%' } },
        h('button', { class: 'btn small', onclick: () => decide(false) }, 'Returned'),
        h('button', { class: 'btn small', onclick: () => decide(false) }, 'It was a gift')),
      h('button', { class: 'link quiet', onclick: () => decide(null) }, 'Unsure, ask me later'));
  };
  show();
}

// ---- "Add your own": the two ways a real piece gets in, in one place -------------
export function addSheet() {
  const pending = S.items.filter((i) => i.pending).length;
  const hasSample = S.items.some((i) => i.sample);
  const file = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onchange: async (e) => {
    try { const n = await importAll(e.target.files[0]); await reload(); render(); s.close(); toast(`${n} pieces from your order list.`); if (S.items.some((i) => i.pending)) reviewInbox(); } catch (err) { toast(err.message); }
  } });
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title sm' }, 'Add your own'),
    h('p', { class: 'sub' }, 'One piece is enough to start. Lay it flat, shoot from above, and the background is removed on your device.'),
    h('button', { class: 'btn primary', onclick: () => { s.close(); startAdd(); } }, icon('plus'), 'Take or choose a photo'),
    h('button', { class: 'btn', onclick: () => { if (pending) { s.close(); reviewInbox(); } else file.click(); } }, pending ? `Review my order list · ${pending} to check` : 'Review my order list'),
    !pending && h('p', { class: 'fine' }, 'Choose the order-list file you were sent. Each piece gets one question: do you still own it?'), file,
    hasSample ? h('hr', { class: 'rule' }) : null,
    hasSample ? h('div', { class: 'row between' }, h('span', { class: 'fine' }, S.settings.hideSample ? 'The example pieces are hidden.' : 'Pieces marked “Example” are not yours.'),
      h('button', { class: 'link', onclick: () => { S.settings = saveSettings({ hideSample: !S.settings.hideSample }); s.close(); render(); toast(S.settings.hideSample ? 'Examples hidden. Bring them back here any time.' : 'Examples are back.'); } }, S.settings.hideSample ? 'Show the examples' : 'Hide the examples')) : null));
}

// ---- The catalogue -------------------------------------------------------------
const GROUPS = [['all', 'All'], ['clothes', 'Clothes'], ['shoes', 'Shoes'], ['accessory', 'Accessories']];
const groupOf = (it) => (catOf(it) === 'shoes' ? 'shoes' : ['bag', 'accessory'].includes(catOf(it)) ? 'accessory' : 'clothes');

export function closetView() {
  const items = S.items.filter((i) => !i.pending && !(i.sample && S.settings.hideSample));
  const pending = S.items.filter((i) => i.pending);
  const onlySample = items.length > 0 && items.every((i) => i.sample);
  const hiddenSample = S.settings.hideSample && S.items.some((i) => i.sample);
  const hamper = items.filter((i) => i.hamper);
  const shown = items.filter((i) => S.filter === 'all' || groupOf(i) === S.filter)
    .sort((a, b) => needsPhoto(a) - needsPhoto(b) || CATS.findIndex(([c]) => c === catOf(a)) - CATS.findIndex(([c]) => c === catOf(b)) || b.created - a.created);
  const todo = items.filter(needsPhoto).length;
  return h('section', {},
    h('div', { class: 'top' }, wordmark(), h('button', { class: 'icon-btn', 'aria-label': 'Add your own pieces', onclick: addSheet }, icon('plus'))),
    h('div', { class: 'row between' }, h('h1', { class: 'title' }, 'My closet'), onlySample || hiddenSample
      ? h('button', { class: 'link', onclick: addSheet }, onlySample ? 'Sample closet · Add your own' : `${items.length} piece${items.length === 1 ? '' : 's'} · Add`)
      : h('span', { class: 'sub' }, `${items.length} piece${items.length === 1 ? '' : 's'}`)),
    pending.length ? h('button', { class: 'banner', onclick: reviewInbox }, h('b', {}, `${pending.length} finds from your inbox`), h('span', { class: 'fine' }, 'Tap to say what you still own')) : null,
    hamper.length ? h('div', { class: 'banner' }, h('div', { class: 'row between' }, h('b', {}, `${hamper.length} in the hamper`),
      h('button', { class: 'link', onclick: async () => { for (const i of hamper) { i.hamper = false; await putItem(i); } await reload(); render(); toast('Fresh out of the laundry.'); } }, 'All clean'))) : null,
    h('div', { class: 'tabs' }, ...GROUPS.map(([g, l]) => h('button', { class: S.filter === g ? 'on' : '', onclick: () => { S.filter = g; render(); } }, l))),
    todo ? h('p', { class: 'fine' }, `${todo} waiting for a photo${S.settings.photosOnly ? ', and left out of looks until then' : ''}. Tap one to photograph it.`) : null,
    shown.length
      ? h('div', { class: 'grid' }, ...shown.map((it) => h('button', { class: 'card', onclick: () => (needsPhoto(it) && !it.ref ? startAdd(it) : showItem(it)) },
        h('span', { class: 'tile' + (needsPhoto(it) ? (it.ref ? ' hasref' : ' todo') : '') + (it.hamper ? ' out' : '') }, visual(it, { decorative: true }), needsPhoto(it) && h('i', { class: 'tag' }, '+ Photo'), it.hamper && h('i', { class: 'tag r' }, 'Hamper'), !it.hamper && it.photoFrom === 'retailer' && h('i', { class: 'tag r' }, 'Shop photo')),
        h('b', {}, display(it)), it.sample && h('span', { class: 'eg' }, 'Example'), h('span', { class: 'm' }, [it.source, it.colorName].filter(Boolean).join(' · ') || it.fiber || `${colorFamily(it.color)} ${TYPES[it.sub]?.label.toLowerCase() || ''}`))))
      : h('div', { class: 'stack' }, h('p', { class: 'sub' }, 'Nothing here yet.'), h('button', { class: 'btn primary', onclick: addSheet }, icon('plus'), 'Add your own')));
}
