import { h, visual, sheet, seg, toast, board } from '../ui.js';
import { S, render, reload, live, dayContext } from '../state.js';
import { TYPES, CATS, catOf, pairingsFor, nameOf } from '../engine.js';
import { colorFamily } from '../color.js';
import { putItem, delItem, newItem } from '../store.js';
import { garmentSvg } from '../garments.js';
import { processPhoto } from '../cutout.js';

// ---- Adding ----------------------------------------------------------------
// Pick many photos at once; each is cut out on-device, then you tag them one by one (type is a single tap).
export function startAdd(forItem) {
  const input = h('input', { type: 'file', accept: 'image/*', multiple: !forItem, style: { display: 'none' } });
  input.onchange = async () => {
    const files = [...input.files]; input.remove();
    if (!files.length) return;
    const status = h('p', { class: 'lede' }, 'Starting');
    const bar = h('div', { class: 'bar' }, h('i'));
    const s = sheet(h('div', { class: 'working' }, h('p', { class: 'eyebrow' }, 'Cutting out'), status, bar,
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
      Object.assign(forItem, { img: done[0].blob, cut: done[0].cut, color: done[0].color, sample: false });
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
      row.append(h('button', {
        type: 'button', class: 'type' + (it.sub === sub && !it.draft ? ' on' : ''),
        onclick: () => { grid.querySelectorAll('.on').forEach((e) => e.classList.remove('on')); row.querySelector(`[data-sub="${sub}"]`).classList.add('on'); onpick(sub); },
        'data-sub': sub,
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
  const name = h('input', { class: 'field', placeholder: 'Name it (optional), e.g. "Rust mohair knit"', value: draft.name || '', oninput: (e) => { draft.name = e.target.value; } });
  const color = h('input', { type: 'color', value: draft.color, 'aria-label': 'Colour', oninput: (e) => { draft.color = e.target.value; fam.textContent = colorFamily(draft.color); repaint(); } });
  const fam = h('span', { class: 'muted' }, colorFamily(draft.color));
  const dials = h('div', { class: 'dials' });
  const paintDials = () => dials.replaceChildren(
    h('label', {}, 'Warmth', seg([[1, 'Light'], [2, 'Mid'], [3, 'Warm']], draft.warmth, (v) => { draft.warmth = v; })),
    h('label', {}, 'Dressiness', seg([[1, 'Casual'], [2, 'Smart'], [3, 'Dressy']], draft.formality, (v) => { draft.formality = v; })),
    h('label', {}, 'Feel', seg([[1, 'Structured'], [2, 'Easy'], [3, 'Soft']], draft.comfort, (v) => { draft.comfort = v; })),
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

  const pairs = !isNew && !it.pending ? pairingsFor(it, live(), dayContext(), 3) : [];
  const body = h('div', { class: 'edit' },
    h('div', { class: 'edit-top' }, preview,
      h('div', { class: 'edit-fields' },
        h('p', { class: 'eyebrow' }, isNew ? 'What is it?' : (TYPES[it.sub]?.label || 'Piece')),
        name, h('div', { class: 'row' }, color, fam),
        !isNew && h('p', { class: 'fine' }, it.wears?.length ? `Worn ${it.wears.length}× · last ${it.wears[it.wears.length - 1]}` : 'Not worn yet'),
        it.source && h('p', { class: 'fine' }, `${it.source}${it.bought ? ' · ' + it.bought : ''}`))),
    isNew ? types : h('details', { class: 'retype' }, h('summary', {}, 'Change type'), types), dials,
    pairs.length ? h('div', { class: 'block' }, h('p', { class: 'eyebrow' }, 'Pairs well with'),
      h('div', { class: 'more-row' }, ...pairs.map((o) => h('div', { class: 'more-card static' }, board(o, { mini: true }),
        h('span', {}, o.items.filter((x) => x.id !== it.id && ['top', 'bottom', 'dress', 'outer'].includes(catOf(x))).map(nameOf).join(' + ')))))) : null,
    h('div', { class: 'row end' },
      !isNew && h('button', { class: 'link danger', onclick: async () => { if (!confirm('Remove this piece from your closet?')) return; await delItem(it.id); s.close(); await reload(); render(); } }, 'Remove'),
      !isNew && h('button', { class: 'btn', onclick: () => { s.close(); startAdd(it); } }, it.img ? 'Retake photo' : 'Add photo'),
      !isNew && h('button', { class: 'btn', onclick: async () => { it.fav = !it.fav; await putItem(it); s.close(); await reload(); render(); } }, it.fav ? '♥ Favourite' : '♡ Favourite'),
      isNew && h('button', { class: 'link', onclick: () => { s.close(); onDone?.(); } }, 'Skip this one'),
      save));
  const s = sheet(body, { wide: true });
}

// ---- Inbox review ----------------------------------------------------------
// Pieces found in order emails arrive unconfirmed. Keep / gone, one card at a time.
function reviewInbox() {
  const queue = S.items.filter((i) => i.pending);
  const card = h('div', { class: 'review' });
  const s = sheet(card);
  const show = () => {
    const it = queue[0];
    if (!it) { s.close(); reload().then(render); return toast('Inbox reviewed.'); }
    const decide = async (keep) => { queue.shift(); if (keep) { it.pending = false; await putItem(it); } else await delItem(it.id); show(); };
    card.replaceChildren(
      h('p', { class: 'eyebrow' }, `From your inbox · ${queue.length} left`),
      h('div', { class: 'preview' }, visual(it)),
      h('h2', { class: 'display sm' }, it.name || TYPES[it.sub].label),
      h('p', { class: 'muted' }, [it.source, it.bought, it.maybeReturned && 'may have been returned'].filter(Boolean).join(' · ')),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => decide(false) }, 'Returned / gone'),
        h('button', { class: 'btn primary', onclick: () => decide(true) }, 'Still have it')));
  };
  show();
}

// ---- Grid ------------------------------------------------------------------
export function closetView() {
  const items = S.items.filter((i) => !i.pending);
  const pending = S.items.filter((i) => i.pending);
  const shown = items.filter((i) => S.filter === 'all' || catOf(i) === S.filter)
    .sort((a, b) => (!!b.img || !!b.sample) - (!!a.img || !!a.sample) || CATS.findIndex(([c]) => c === catOf(a)) - CATS.findIndex(([c]) => c === catOf(b)) || b.created - a.created);
  const needPhoto = items.filter((i) => !i.img && !i.sample).length;
  return h('section', { class: 'closet' },
    h('header', { class: 'masthead' },
      h('div', {}, h('p', { class: 'eyebrow' }, `${items.length} piece${items.length === 1 ? '' : 's'}`), h('h1', { class: 'display' }, 'The ', h('em', {}, 'Closet'))),
      h('button', { class: 'btn primary', onclick: () => startAdd() }, '+ Add pieces')),
    pending.length ? h('button', { class: 'banner', onclick: reviewInbox }, h('strong', {}, `${pending.length} pieces found in your inbox`), h('span', {}, 'Tap to confirm what you kept →')) : null,
    needPhoto ? h('p', { class: 'fine' }, `${needPhoto} piece${needPhoto === 1 ? '' : 's'} waiting for a photo${S.settings.photosOnly ? ', and left out of outfits until then' : ''}. Tap one to photograph it.`) : null,
    h('div', { class: 'chips' }, ...[['all', 'All'], ...CATS].map(([c, l]) => h('button', { class: 'chip' + (S.filter === c ? ' on' : ''), onclick: () => { S.filter = c; render(); } }, l))),
    shown.length
      ? h('div', { class: 'grid' }, ...shown.map((it, i) => h('button', { class: 'card', style: { '--i': Math.min(i, 20) }, onclick: () => (!it.img && !it.sample ? startAdd(it) : editItem(it)) },
        h('span', { class: 'tile' + (!it.img && !it.sample ? ' todo' : '') }, visual(it), it.fav && h('i', { class: 'fav' }, '♥'), !it.img && !it.sample && h('i', { class: 'tag' }, '+ photo')),
        h('span', { class: 'card-name' }, it.name || nameOf(it)),
        h('span', { class: 'card-meta' }, it.wears?.length ? `worn ${it.wears.length}×` : 'unworn'))))
      : h('div', { class: 'empty' }, h('p', {}, 'Nothing here yet.'), h('button', { class: 'btn primary', onclick: () => startAdd() }, 'Add pieces')));
}
