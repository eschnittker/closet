// Shop the closet: a catalogue of things that are already paid for.
import { h, visual, sheet, seg, toast, wordmark, icon, put } from '../ui.js';
import { S, render, reload, go, fiberOpts } from '../state.js';
import { TYPES, CATS, catOf, nameOf } from '../engine.js';
import { colorFamily, PALETTE } from '../color.js';
import { putItem, delItem, newItem, saveSettings, importAll, refUrl, exportAll } from '../store.js';
import { garmentSvg } from '../garments.js';
import { processPhoto } from '../cutout.js';
import { lookUp, fetchPhoto, shrink } from '../link.js';
import { toast as say } from '../ui.js';
import { fiberStatus, fiberSummary, findComposition, DECISIONS } from '../fiber.js';

const display = (it) => it.name || nameOf(it);
const needsPhoto = (it) => !it.img && !it.sample;
const money = (n) => '$' + (Number.isInteger(n) ? n : n.toFixed(2));

// ---- Adding ----------------------------------------------------------------
// Pick many photos at once; each is cut out on the device, then tagged one by one (type is a single tap).
// Every "add" button leads here: a photo from the phone, or a shop link. For one existing piece, or for new ones.
export function addChoice(forItem) {
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title sm' }, forItem ? `A photo for your ${display(forItem)}` : 'Add a piece'),
    h('button', { class: 'btn primary', onclick: () => { s.close(); startAdd(forItem); } }, forItem ? 'Upload a photo' : 'Upload photos'),
    !forItem && h('p', { class: 'fine', style: { marginTop: '-6px', textAlign: 'center' } }, 'Choose several. One piece per photo.'),
    h('button', { class: 'btn', onclick: () => { s.close(); linkSheet(forItem); } }, 'Paste a shop link'),
    !forItem && h('button', { class: 'link quiet', style: { justifySelf: 'center' }, onclick: () => { s.close(); addSheet(); } }, 'More ways: receipt or order file')));
}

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
        // Saved as a draft the moment it is ready, so closing the app mid-batch loses nothing.
        if (!forItem) { r.item = newItem('tee', { img: r.blob, cut: r.cut, color: r.color, draft: true, unsorted: true }); await putItem(r.item); }
      } catch (e) { console.error(e); }
    }
    s.close();
    if (!done.length) return toast('Those photos could not be read.');
    if (uncut) toast('Kept the original background on ' + uncut + (uncut > 1 ? ' photos.' : ' photo.'));
    if (forItem) {
      Object.assign(forItem, { img: done[0].blob, cut: done[0].cut, color: done[0].color, sample: false, photoFrom: null });
      await putItem(forItem); await reload(); render(); return editItem(forItem);
    }
    await reload(); render();
    tagQueue(done.map((r) => r.item));
  };
  document.body.append(input); input.click();
}

// Tag a run of new pieces one by one. Stopping part-way keeps the rest as drafts ("Resume N photos").
export function tagQueue(queue) {
  const next = async () => {
    const it = queue.shift();
    if (!it) { await reload(); render(); return toast('Added to your closet.'); }
    editItem(it, { isNew: true, remaining: queue.length, onDone: next, onLater: async () => { await reload(); render(); toast(queue.length + 1 > 1 ? `${queue.length + 1} photos saved for later.` : 'Saved for later.'); } });
  };
  next();
}

// "Wide-leg jeans" is jeans. Longest, most specific words first.
const GUESS = [['cardigan', /cardigan/], ['blazer', /blazer/], ['coat', /\b(coat|parka|puffer|trench)\b/], ['jacket', /jacket|anorak|shacket|vest\b/], ['dress', /dress|gown|jumpsuit|romper/], ['skirt', /skirt|skort/],
  ['jeans', /jean|denim|overall/], ['leggings', /legging|jogger|sweatpant|tights/], ['shorts', /shorts?\b/], ['trousers', /trouser|pant|chino|slack/], ['sweater', /sweater|jumper|knit|hoodie|sweatshirt|pullover|crew\b/],
  ['shirt', /shirt(?!.*t-?shirt)|blouse|button[- ]?up|oxford/], ['tank', /tank|cami|bra\b|bralette|halter|bodysuit/], ['tee', /\btee\b|t-?shirt|long sleeve|top\b/],
  ['boots', /boot/], ['sneakers', /sneaker|trainer|runner|dasher/], ['sandals', /sandal|slide|flip/], ['heels', /heel|pump/], ['flats', /flat|loafer|slipper|scuff|mule|clog/],
  ['tote', /tote/], ['crossbody', /bag|satchel|purse|crossbody|clutch/], ['scarf', /scarf|bandana/], ['belt', /belt/], ['hat', /\b(hat|cap|beanie)\b/], ['jewelry', /necklace|earring|hoops?|bracelet|ring\b/]];
export const guessType = (name) => { const n = (name || '').toLowerCase(); if (/t-?shirt|\btee\b/.test(n)) return 'tee'; return (GUESS.find(([, re]) => re.test(n)) || [])[0] || null; };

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

export function editItem(it, { isNew, remaining = 0, onDone, onLater } = {}) {
  const draft = { ...it };
  let picked = !isNew;
  // If the name already says what it is, do not make her pick it from 25 tiles.
  if (isNew && it.unsorted !== true || (isNew && draft.name)) { const g = guessType(draft.name); if (g && (draft.sub === 'tee' || !draft.sub)) { const t = TYPES[g]; Object.assign(draft, { sub: g, cat: t.cat, warmth: t.w ?? 2, formality: t.f ?? 2, comfort: t.c ?? 2 }); delete draft.draft; picked = true; } }
  const preview = h('div', { class: 'preview' }, visual(draft));
  const repaint = () => { if (!draft.img) put(preview, visual(draft)); };
  const text = (key, ph, extra = {}) => h('input', { class: 'field', placeholder: ph, value: draft[key] ?? '', oninput: (e) => { draft[key] = extra.type === 'number' ? (e.target.value === '' ? null : +e.target.value) : e.target.value; }, ...extra });
  const fam = h('span', { class: 'muted' }, colorFamily(draft.color));
  const setColor = (hex, label) => { draft.color = hex; color.value = hex; fam.textContent = label || colorFamily(hex); swatches.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); swatches.querySelector(`[data-hex="${hex}"]`)?.classList.add('on'); repaint(); };
  const color = h('input', { type: 'color', value: draft.color, 'aria-label': 'Custom colour', oninput: (e) => setColor(e.target.value) });
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' }, ...PALETTE.map(([label, hex]) => h('button', { type: 'button', class: draft.color.toLowerCase() === hex ? 'on' : '', 'data-hex': hex, title: label, 'aria-label': label, style: { background: hex }, onclick: () => setColor(hex, label.toLowerCase()) })));
  const dials = h('div', { class: 'stack' });
  const paintDials = () => put(dials, 
    h('div', { class: 'f' }, 'Warmth', seg([[1, 'Light'], [2, 'Mid'], [3, 'Warm']], draft.warmth, (v) => { draft.warmth = v; })),
    h('div', { class: 'f' }, 'Dressiness', seg([[1, 'Casual'], [2, 'Smart'], [3, 'Dressy']], draft.formality, (v) => { draft.formality = v; })),
    h('div', { class: 'f' }, 'Feel', seg([[1, 'Structured'], [2, 'Easy'], [3, 'Soft']], draft.comfort, (v) => { draft.comfort = v; })),
    ['bottom', 'dress'].includes(draft.cat) && h('div', { class: 'f' }, 'Waistband', seg([[undefined, 'Not sure yet'], ['easy', 'Easy'], ['structured', 'Structured']], draft.waist, (v) => { draft.waist = v; })),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!draft.active, onchange: (e) => { draft.active = e.target.checked; } }), 'Activewear'));
  paintDials();
  const types = typePicker(draft, (sub) => {
    const t = TYPES[sub]; picked = true;
    Object.assign(draft, { sub, cat: t.cat, warmth: t.w ?? 2, formality: t.f ?? 2, comfort: t.c ?? 2 });
    paintDials(); repaint(); save.disabled = false;
  });
  // Fabric: the label's own words, how the app reads them, and whether she has checked them against the label.
  const reads = h('p', { class: 'fine' });
  const paintReads = () => { const st = fiberStatus(draft.fiber, fiberOpts()); reads.textContent = !draft.fiber ? 'Type what the care label says, or scan it. Shell and lining can go on separate lines.' : st.status === 'none' ? 'No percentages found yet.' : `Reads as: ${fiberSummary(draft.fiber, fiberOpts())}`; reads.className = 'fine' + (st.status === 'unclear' ? ' warn' : ''); };
  const fiberBox = h('textarea', { class: 'field', rows: 2, placeholder: 'e.g. Shell: 100% cotton. Lining: 100% polyester', value: draft.fiber || '', 'aria-label': 'Fabric, as the care label says', oninput: (e) => { draft.fiber = e.target.value; paintReads(); } });
  const checked = h('input', { type: 'checkbox', checked: draft.fiberFrom === 'label', onchange: (e) => { draft.fiberFrom = e.target.checked ? 'label' : (it.fiberFrom === 'label' ? null : it.fiberFrom) || null; } });
  const scan = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: async (e) => {
    const file = e.target.files[0]; if (!file) return;
    reads.textContent = 'Reading the label on your device'; reads.className = 'fine';
    try {
      const { readText } = await import('../receipt.js');
      const found = findComposition(await readText(file));
      draft.label = await shrink(file, 1000);
      if (found) { draft.fiber = found; fiberBox.value = found; checked.checked = false; draft.fiberFrom = null; paintReads(); reads.textContent += ' Check it against the label, then tick the box.'; }
      else { reads.textContent = 'The label photo is saved, but the text could not be read. Type the percentages in.'; reads.className = 'fine warn'; }
    } catch { reads.textContent = 'The label reader could not load. Type the percentages in.'; reads.className = 'fine warn'; }
  } });
  const fabric = h('div', { class: 'stack', style: { gap: '6px' } }, h('p', { class: 'label' }, 'Fabric, as the care label says'), fiberBox, reads,
    h('div', { class: 'row between' }, h('label', { class: 'check' }, checked, 'I checked this against the label'), h('button', { type: 'button', class: 'link', onclick: () => scan.click() }, 'Scan the care label'), scan));
  paintReads();

  const save = h('button', { class: 'btn primary', disabled: !picked, onclick: async () => {
    delete draft.draft; Object.assign(it, draft); delete it.draft; delete it.unsorted;
    await putItem(it); s.close();
    if (onDone) onDone(); else { await reload(); render(); }
  } }, isNew ? (remaining ? `Save & next · ${remaining} more` : 'Save') : 'Save');

  const body = h('div', { class: 'edit' },
    h('h2', { class: 'title sm' }, isNew ? (draft.name && !draft.img ? `What is the ${draft.name}?` : 'What is it?') : 'Edit this piece'),
    h('div', { class: 'row', style: { flexWrap: 'nowrap', alignItems: 'flex-start' } }, preview,
      h('div', { class: 'stack', style: { flex: 1, minWidth: 0 } }, text('name', 'Name, e.g. Gingham dress'), text('source', 'Brand'), h('div', { class: 'row' }, color, fam))),
    h('div', { class: 'stack', style: { gap: '6px' } }, h('p', { class: 'label' }, 'Colour'), swatches),
    isNew && !picked ? types : h('details', {}, h('summary', { class: 'link' }, isNew ? `It is a ${TYPES[draft.sub].label.toLowerCase()} · change` : 'Change type'), types),
    isNew ? h('details', {}, h('summary', { class: 'link' }, 'Warmth, dressiness and feel'), h('div', { style: { paddingTop: '8px' } }, dials)) : dials,
    h('details', { open: (!isNew && !!(draft.fiber || draft.price || draft.note || draft.print)) || S.filter === 'fabrics' }, h('summary', { class: 'link' }, 'Fabric, print, price, links and a note'),
      h('div', { class: 'stack', style: { paddingTop: '8px' } },
        h('label', { class: 'f' }, 'Print or pattern, if any', text('print', 'e.g. gingham, stripe, floral')),
        fabric,
        h('label', { class: 'f' }, 'Product link', text('link', 'https://…', { type: 'url', inputMode: 'url' })),
        h('label', { class: 'f' }, 'Your affiliate or shop link, if you have one', text('affiliate', 'https://…', { type: 'url', inputMode: 'url' })),
        h('label', { class: 'f' }, 'Price paid', text('price', draft.listPrice ? `Listed at ${draft.listPrice} today. What did you pay?` : 'e.g. 228', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' })),
        h('label', { class: 'f' }, 'A note in your own words', text('note', 'e.g. Lovely, but what goes over it?')))),
    isNew && h('div', { class: 'row between' },
      onLater ? h('button', { class: 'link quiet', onclick: () => { s.close(); onLater(); } }, 'Finish later') : h('span'),
      h('button', { class: 'link quiet', onclick: async () => { if (it.unsorted) await delItem(it.id); s.close(); onDone?.(); } }, it.unsorted ? 'Discard this photo' : 'Skip this one')),
    h('div', { class: 'cta' }, save),
    !isNew && h('div', { class: 'row between' },
      h('button', { class: 'link', onclick: () => { s.close(); addChoice(it); } }, it.img ? 'Change photo' : 'Add photo'),
      h('button', { class: 'link danger', onclick: async (e) => { if (!e.currentTarget.dataset.sure) { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = 'Tap again to remove'; return; } await delItem(it.id); s.close(); await reload(); render(); } }, 'Remove from closet')));
  const s = sheet(body, { wide: true });
}

// ---- A piece's own page ------------------------------------------------------
export function showItem(it) {
  const wears = it.wears?.length || 0;
  const cost = it.price != null ? it.price : it.listPrice || null;
  const set = async (patch) => { Object.assign(it, patch); await putItem(it); await reload(); render(); };
  const hero = h('span', { class: 'hero-img' }, visual(it));
  let worn = false;
  const flip = it.img && it.ref ? h('button', { class: 'link flip', onclick: (e) => { worn = !worn; put(hero, worn ? h('img', { class: 'piece-img refshot', src: refUrl(it), alt: `${display(it)} as the shop shows it worn` }) : visual(it)); hero.parentElement.classList.toggle('showing-worn', worn); e.currentTarget.textContent = worn ? 'See the flat lay' : 'See it worn'; } }, 'See it worn') : null;
  const s0 = { close: () => s.close() };
  const s = sheet(h('div', { class: 'detail' },
    h('span', { class: 'tile tall' }, hero,
      h('button', { class: 'keeper', 'aria-label': it.fav ? 'Remove from keepers' : 'Mark as a keeper', onclick: async () => { await set({ fav: !it.fav }); s.close(); showItem(it); } },
        it.fav && h('i', { class: 'gingham' }), it.fav && 'Keeper', h('span', { class: 'ic', html: icon('heart').innerHTML, style: it.fav ? { fill: 'currentColor' } : null }))),
    flip,
    h('div', {}, it.source && h('p', { class: 'eyebrow' }, it.source), h('h2', { class: 'title' }, display(it)),
      h('p', { class: 'sub' }, it.fiber || 'Fabric not checked yet'),
      it.fiber && h('p', { class: 'fine' }, [fiberSummary(it.fiber, fiberOpts()), it.fiberFrom === 'label' ? 'Care label checked' : it.fiberFrom === 'shop' ? 'From the shop’s description, not yet checked' : 'Not yet checked against the label'].filter(Boolean).join(' · '))),
    fabricCard(it, s0),
    h('div', { class: 'stats' },
      h('div', {}, h('span', {}, 'Wears'), h('b', {}, wears)),
      // Cost per wear only when both the price and at least one logged wear are known.
      h('div', {}, h('span', {}, 'Cost per wear'), h('b', {}, cost && wears ? (it.price != null ? '' : '≈ ') + money(Math.round((cost / wears) * 100) / 100) : '—')),
      h('div', {}, h('span', {}, it.price != null ? 'Paid' : it.listPrice ? 'Listed' : 'Paid'), h('b', {}, cost != null && cost !== false ? money(cost) : '—'))),
    cost && !wears ? h('p', { class: 'fine' }, 'Cost per wear appears after the first wear you log.') : null,
    it.priceNote ? h('p', { class: 'fine' }, it.priceNote) : null,
    it.refunded ? h('p', { class: 'fine warn' }, 'A refund email was found for this piece. If you sent it back, let it go below.') : null,
    it.price == null && it.listPrice ? h('p', { class: 'fine' }, 'That is the shop’s listed price, not what you paid. Add what you paid under Edit.') : null,
    it.note && h('p', { class: 'quote' }, `“${it.note}”`),
    (it.affiliate || it.link) && h('div', { class: 'row between linkrow' },
      h('a', { class: 'link', href: it.affiliate || it.link, target: '_blank', rel: 'noopener' }, it.affiliate ? 'Your link for this piece' : 'Product page', icon('next')),
      h('button', { class: 'link quiet', onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(it.affiliate || it.link); b.textContent = 'Copied'; } catch { toast(it.affiliate || it.link); } } }, 'Copy link')),
    it.hamper && h('p', { class: 'fine' }, 'In the hamper, so it is left out of looks.'),
    it.photoFrom === 'ai' && h('p', { class: 'fine' }, 'This flat lay was generated from the shop’s photo, so small details may differ from your piece. Replace it with your own photo whenever you like.'),
    needsPhoto(it) && it.ref && h('p', { class: 'fine' }, 'This is the shop’s photo, worn by a model. It helps you recognise the piece, but looks need a photo of the piece on its own.' + (it.refNote ? ' ' + it.refNote : '')),
    needsPhoto(it) ? h('button', { class: 'btn primary', onclick: () => { s.close(); addChoice(it); } }, icon('plus'), 'Add a photo or link')
      : h('button', { class: 'btn primary', disabled: !!it.hamper, onclick: () => { s.close(); S.subject = it.id; go('looks'); } }, icon('hanger'), `Style this ${TYPES[it.sub]?.label.split(' /')[0].toLowerCase() || 'piece'}`),
    h('div', { class: 'row between' },
      h('button', { class: 'link', onclick: async () => { await set({ hamper: !it.hamper }); s.close(); toast(it.hamper ? 'In the hamper. Left out until it is clean.' : 'Fresh out of the laundry.'); } }, it.hamper ? 'Back from the laundry' : 'Send to the hamper'),
      h('button', { class: 'link', onclick: () => { s.close(); editItem(it); } }, 'Edit')),
    h('button', { class: 'link quiet', onclick: () => { s.close(); letGo([it]); } }, 'Let it go: donate, sell or delete')), { wide: true });
}

// "What feels right for this piece?" Offered when the main fabric is at or over her threshold. Her choice is
// recorded, can be changed, and only "Donate or sell" moves anything (into the reversible bag, after she confirms).
function fabricCard(it, parent) {
  const st = fabricOf(it), opts = fiberOpts();
  if (!['top', 'bottom', 'dress', 'outer'].includes(catOf(it))) return null;
  const set = async (patch) => { Object.assign(it, patch); await putItem(it); await reload(); render(); parent.close(); showItem(S.items.find((i) => i.id === it.id) || it); };
  if (it.fabricDecision) {
    const d = it.fabricDecision;
    return h('div', { class: 'banner' }, h('b', {}, `Decided: ${DECISIONS[d.choice][0]}`), d.note && h('span', { class: 'fine' }, d.note),
      it.repair?.pause && h('span', { class: 'fine' }, 'Left out of looks until it is fixed.'),
      h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => set({ fabricDecision: null, repair: null }) }, 'Change my mind'),
        d.choice === 'alter' && h('button', { class: 'link quiet', onclick: () => set({ fabricDecision: { ...d, choice: 'keep', note: 'Fixed.' }, repair: null }) }, 'It is fixed')));
  }
  if (st.status !== 'over') return null;
  const note = h('input', { class: 'field', placeholder: 'Optional note, e.g. hem is too long', 'aria-label': 'Note' });
  const pause = h('input', { type: 'checkbox' });
  const pick = (choice) => async () => {
    const fabricDecision = { choice, note: note.value.trim(), on: new Date().toISOString().slice(0, 10) };
    if (choice === 'donate') { parent.close(); return letGo([it], async () => { const now = S.items.find((i) => i.id === it.id); if (now?.out) { now.fabricDecision = fabricDecision; await putItem(now); await reload(); render(); } }); }
    if (choice === 'style') { Object.assign(it, { fabricDecision }); await putItem(it); await reload(); parent.close(); S.subject = it.id; return go('looks'); }
    set({ fabricDecision, repair: choice === 'alter' ? { note: note.value.trim(), pause: pause.checked } : null });
  };
  return h('div', { class: 'stack fabric-card' },
    h('p', { class: 'label' }, 'What feels right for this piece?'),
    h('p', { class: 'fine' }, `Its main fabric is ${st.share}% ${opts.countRegenerated ? 'non-natural' : 'synthetic'}, at or over your ${opts.threshold}% mark. The choice is yours, and you can change it.`),
    h('div', { class: 'grid2' }, ...['keep', 'style', 'alter', 'phase'].map((k) => h('button', { class: 'btn small', title: DECISIONS[k][1], onclick: pick(k) }, DECISIONS[k][0]))),
    h('button', { class: 'btn small', onclick: pick('donate') }, DECISIONS.donate[0]),
    note, h('label', { class: 'check' }, pause, 'If I choose “Alter or repair”, leave it out of looks until it is fixed'));
}

// ---- Inbox review tray -------------------------------------------------------
// A purchase is a clue. Each find gets one quick answer; "Unsure" keeps it in the tray.
function reviewInbox() {
  const queue = S.items.filter((i) => i.pending);
  const card = h('div', { class: 'review' });
  const s = sheet(card);
  let last = null;
  const undo = async () => { S.settings = saveSettings({ dismissed: (S.settings.dismissed || []).filter((x) => x !== last.it.id) }); const back = { ...last.it, pending: true }; await putItem(back); queue.unshift(back); last = null; show(); };
  const show = () => {
    const it = queue[0];
    if (!it) {
      if (!last) { s.close(); reload().then(render); return toast('All reviewed.'); }
      put(card, h('h2', { class: 'title sm' }, 'All reviewed'), h('button', { class: 'link', onclick: undo }, `Undo “${last.word}” for ${display(last.it)}`),
        h('button', { class: 'btn primary', onclick: () => { s.close(); reload().then(render); } }, 'Done'));
      return reload().then(render);
    }
    const decide = async (keep, word) => { queue.shift(); last = { it: { ...it }, word }; if (keep === true) { it.pending = false; await putItem(it); } else if (keep === false) { await delItem(it.id); S.settings = saveSettings({ dismissed: [...new Set([...(S.settings.dismissed || []), it.id])] }); } show(); };
    put(card, 
      h('p', { class: 'eyebrow' }, `From your inbox · ${queue.length} left`),
      h('span', { class: 'tile tall' }, visual(it)),
      h('h2', { class: 'title sm' }, display(it)),
      h('p', { class: 'sub' }, [it.source, it.bought, it.price != null && money(it.price), it.refunded ? 'a refund email was found' : it.maybeReturned && 'may have been returned'].filter(Boolean).join(' · ')),
      it.ref && h('p', { class: 'fine' }, 'Shop photo, to help you recognise it.' + (it.refNote ? ' ' + it.refNote : '')),
      h('button', { class: 'btn primary', onclick: () => decide(true, 'Still own it') }, 'Still own it'),
      queue.length > 3 && h('button', { class: 'link', onclick: async (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = `Tap again to keep all ${queue.length}`; return; } for (const x of queue) { x.pending = false; await putItem(x); } queue.length = 0; last = null; show(); } }, `I still own all ${queue.length}`),
      h('div', { class: 'grid2', style: { width: '100%' } },
        h('button', { class: 'btn small', onclick: () => decide(false, 'Returned') }, 'Returned'),
        h('button', { class: 'btn small', onclick: () => decide(false, 'A gift') }, 'It was a gift')),
      last && h('button', { class: 'link', onclick: undo }, `Undo “${last.word}” for ${display(last.it)}`),
      h('button', { class: 'link quiet', onclick: () => decide(null) }, 'Unsure, ask me later'));
  };
  show();
}

// ---- Scan a paper receipt -------------------------------------------------------
// For things bought in person. The text is read on the device; you confirm which lines are clothes.
export function receiptSheet() {
  const input = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
  input.onchange = async () => {
    const file = input.files[0]; input.remove();
    if (!file) return;
    const status = h('p', { class: 'sub' }, 'Getting the reader ready'), bar = h('div', { class: 'bar' }, h('i'));
    const box = h('div', { class: 'stack' }, h('h2', { class: 'title sm' }, 'Reading the receipt'), status, bar,
      h('p', { class: 'fine' }, 'The photo is read on your device and is not kept. The first scan downloads the reader once.'));
    const s = sheet(box, { wide: true });
    let found;
    try {
      const { readReceipt, parseReceipt } = await import('../receipt.js');
      found = parseReceipt(await readReceipt(file, (p) => { status.textContent = 'Reading'; bar.firstChild.style.width = `${Math.round(p * 100)}%`; }));
    } catch (e) { console.error(e); put(box, h('h2', { class: 'title sm' }, 'That did not work'), h('p', { class: 'sub' }, 'The receipt reader could not load. Check your connection and try again, or add the piece with a photo.')); return; }
    const store = h('input', { class: 'field', value: found.store, placeholder: 'Shop' });
    const date = h('input', { class: 'field', type: 'date', value: found.date });
    const rows = found.lines.map((l) => ({ ...l, on: true }));
    const list = h('div', { class: 'stack' });
    const add = h('button', { class: 'btn primary' });
    const paint = () => {
      const n = rows.filter((r) => r.on && r.name.trim()).length;
      add.textContent = n ? `Add ${n} piece${n === 1 ? '' : 's'}` : 'Nothing ticked'; add.disabled = !n;
    };
    const row = (r) => h('div', { class: 'rcpt' },
      h('input', { type: 'checkbox', checked: r.on, 'aria-label': 'This is clothing', onchange: (e) => { r.on = e.target.checked; paint(); } }),
      h('input', { class: 'field', value: r.name, 'aria-label': 'Name', oninput: (e) => { r.name = e.target.value; paint(); } }),
      h('input', { class: 'field price', type: 'number', step: '0.01', inputMode: 'decimal', value: r.price ?? '', 'aria-label': 'Price', oninput: (e) => { r.price = e.target.value === '' ? null : +e.target.value; } }));
    rows.forEach((r) => list.append(row(r)));
    add.onclick = () => {
      const src = store.value.trim(), when = date.value;
      const drafts = rows.filter((r) => r.on && r.name.trim()).map((r) => newItem('tee', { name: r.name.trim(), price: r.price ?? undefined, source: src, bought: when, draft: true }));
      s.close(); tagQueue(drafts);
    };
    put(box, h('h2', { class: 'title sm' }, rows.length ? 'Which of these are clothes?' : 'No priced lines found'),
      h('p', { class: 'sub' }, rows.length ? 'Untick anything that is not a piece for your closet, and fix any name or price the reader got wrong.' : 'Receipt print is hard to read. Add the piece by hand below, or try again in brighter, flatter light.'),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, 'Shop', store), h('label', { class: 'f' }, 'Date', date)),
      list,
      h('button', { class: 'link', onclick: () => { const r = { name: '', price: null, on: true }; rows.push(r); list.append(row(r)); paint(); list.lastChild.querySelector('.field').focus(); } }, icon('plus'), 'Add a line by hand'),
      add, h('p', { class: 'fine' }, 'Next you tap each one’s type. Add photos whenever you like; the price paid is saved now.'));
    paint();
  };
  document.body.append(input); input.click();
}

// ---- Add from a shop link -------------------------------------------------------
// Paste a product link: the name, brand and photo are read from the page where possible, the link is kept
// on the piece either way, and you say whether the shop's photo shows the piece on its own.
export function linkSheet(target, preset) {
  const box = h('div', { class: 'stack' });
  const s = sheet(box, { wide: true });
  const input = h('input', { class: 'field', type: 'url', inputMode: 'url', placeholder: 'Paste the product link', autocapitalize: 'off', autocomplete: 'off' });
  const status = h('p', { class: 'fine' }, 'Shopify shops are read directly. For other shops the link is passed to two public page-reading services (Microlink and images.weserv.nl). Nothing about you or your closet is sent.');
  const go = h('button', { class: 'btn primary', onclick: async () => {
    let found;
    go.disabled = true; status.textContent = 'Reading the product page';
    try { found = preset || await lookUp(input.value); } catch { go.disabled = false; status.textContent = 'That does not look like a web link. Paste the full address of the product page.'; return; }
    const draft = target || newItem('tee', { name: found.name, source: found.brand, link: found.link, colorName: found.colorName || '', listPrice: found.listPrice ?? null, fiber: found.fiber || '', fiberFrom: found.fiber ? 'shop' : null, draft: true });
    if (target && !target.fiber && found.fiber) Object.assign(target, { fiber: found.fiber, fiberFrom: 'shop' });
    if (target) Object.assign(target, { link: target.link || found.link, listPrice: target.listPrice ?? found.listPrice ?? null, colorName: target.colorName || found.colorName || '' });
    const finish = async () => { s.close(); if (target) { await putItem(target); await reload(); render(); return showItem(target); } editItem(draft, { isNew: true, onDone: async () => { await reload(); render(); toast('Added, with its product link.'); } }); };
    const head = [h('h2', { class: 'title sm' }, found.name || 'Link saved'), h('p', { class: 'sub' }, [found.brand, found.colorName, found.listPrice && `listed at $${found.listPrice.toFixed(2).replace(/\.00$/, '')} today`].filter(Boolean).join(' · '))];
    if (!found.images.length) {
      put(box, ...head,
        h('p', { class: 'fine' }, found.via === 'address' ? 'The page could not be read just now, so the name comes from the link itself. The link is kept; you can fix the name and add a photo next.' : 'The page did not offer a photo. The link is kept; add your own photo whenever you like.'),
        h('p', { class: 'fine' }, 'Some shops block readers. Two ways round it: on the shop’s page, press and hold the product photo and choose Copy, then tap “Paste a copied photo” here. Or use the “Send to Selvedge” bookmark from Settings, which reads the page in your own browser.'),
        h('button', { class: 'btn', onclick: async (e) => {
          const b = e.currentTarget;
          try {
            const items = await navigator.clipboard.read();
            let blob = null;
            for (const it of items) { const t = it.types.find((x) => x.startsWith('image/')); if (t) { blob = await it.getType(t); break; } }
            if (!blob) { b.textContent = 'No photo on the clipboard yet. Copy it, then tap again'; return; }
            b.disabled = true; b.textContent = 'Cutting out';
            const r = await processPhoto(blob); Object.assign(draft, { img: r.blob, cut: r.cut, color: r.color, photoFrom: 'retailer' });
            finish();
          } catch { b.textContent = 'This browser would not share the clipboard. Save the photo and upload it instead'; }
        } }, 'Paste a copied photo'),
        h('button', { class: 'btn', onclick: () => { s.close(); if (target) startAdd(target); else { draft.unsorted = true; putItem(draft).then(() => startAdd(draft)); } } }, 'Upload a photo instead'),
        h('button', { class: 'btn primary', onclick: finish }, 'Continue without a photo'));
      return;
    }
    // Shops usually show several photos. Pick the one that shows the piece best: on its own if there is one.
    let pick = 0;
    const big = h('img', { class: 'piece-img', src: found.images[0], alt: 'The shop’s photo', style: { objectFit: 'contain' } });
    const strip = h('div', { class: 'picker' }, ...found.images.map((u, i) => h('button', { class: i ? '' : 'on', 'aria-label': `Photo ${i + 1}`, onclick: (e) => { pick = i; big.src = u; strip.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); } },
      h('span', { class: 'tile', style: { padding: 0, overflow: 'hidden' } }, h('img', { class: 'piece-img refshot', src: u, alt: '', loading: 'lazy' })))));
    const note = h('p', { class: 'fine' }, 'A photo with a model is kept for reference only. Looks need the piece on its own, so you can add your own photo later.');
    const choose = async (alone, btn) => {
      btn.disabled = true; btn.textContent = alone ? 'Cutting out' : 'Saving';
      const photo = await fetchPhoto(found.images[pick]);
      if (!photo) { note.textContent = 'That photo could not be saved from the shop. The link is kept; add your own photo next.'; note.className = 'fine warn'; return setTimeout(finish, 1800); }
      if (alone) { try { const r = await processPhoto(photo); Object.assign(draft, { img: r.blob, cut: r.cut, color: r.color, photoFrom: 'retailer' }); } catch { draft.ref = await shrink(photo); } } else draft.ref = await shrink(photo);
      finish();
    };
    put(box, ...head,
      h('span', { class: 'tile tall', style: { padding: '8px' } }, big),
      found.images.length > 1 ? h('p', { class: 'label' }, 'Tap the photo that shows the piece best') : null, found.images.length > 1 ? strip : null,
      h('p', { class: 'label' }, 'Does that photo show the piece on its own?'),
      h('button', { class: 'btn primary', onclick: (e) => choose(true, e.currentTarget) }, 'Yes, just the piece'),
      h('button', { class: 'btn', onclick: (e) => choose(false, e.currentTarget) }, 'No, someone is wearing it'),
      note, h('button', { class: 'link quiet', onclick: finish }, 'Skip the photo'));
  } }, 'Find it');
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
  box.append(h('h2', { class: 'title sm' }, target ? 'Get the shop’s photos' : 'Add from a link'), h('p', { class: 'sub' }, target ? `For your ${display(target)}.` : 'For a piece you own but have no photo of, or one whose product page you want to keep.'), input, go, status);
  if (preset) { input.value = preset.link; setTimeout(() => go.click(), 50); }
  else if (target?.link) { input.value = target.link; setTimeout(() => go.click(), 100); } else setTimeout(() => input.focus(), 250);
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
    h('button', { class: 'btn primary', onclick: () => { s.close(); startAdd(); } }, icon('plus'), 'Upload photos'),
    h('button', { class: 'btn', onclick: () => { s.close(); linkSheet(); } }, 'Paste a shop link'),
    h('button', { class: 'btn', onclick: () => { s.close(); receiptSheet(); } }, 'Scan a paper receipt'),
    h('button', { class: 'btn', onclick: () => { if (pending) { s.close(); reviewInbox(); } else file.click(); } }, pending ? `Review ${pending} purchase${pending === 1 ? '' : 's'}` : 'Import order file'),
    !pending && h('p', { class: 'fine' }, 'Choose the order file you were sent. Each purchase gets one question: do you still own it?'), file,
    hasSample ? h('hr', { class: 'rule' }) : null,
    hasSample ? h('div', { class: 'row between' }, h('span', { class: 'fine' }, S.settings.hideSample ? 'The example pieces are hidden.' : 'Pieces marked “Example” are not yours.'),
      h('button', { class: 'link', onclick: () => { S.settings = saveSettings({ hideSample: !S.settings.hideSample, sampleChoice: true }); s.close(); render(); toast(S.settings.hideSample ? 'Examples hidden. Bring them back here any time.' : 'Examples are back.'); } }, S.settings.hideSample ? 'Show the examples' : 'Hide the examples')) : null));
}

export async function downloadBackup() {
  const b = await exportAll();
  const a = h('a', { href: URL.createObjectURL(b), download: `selvedge-closet-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
}

// Pieces that have a product link but are still missing a photo, a fabric line or a price.
const thin = (i) => i.link && !i.pending && !i.out && ((!i.img && !i.ref) || !i.fiber || (i.price == null && !i.listPrice));
// Go back to each piece's own product page and fill in only what is empty. Nothing she entered is overwritten.
async function enrich(list, note) {
  let photos = 0, fabrics = 0, prices = 0, missed = 0;
  for (let n = 0; n < list.length; n++) {
    const it = list[n]; note(`Reading ${n + 1} of ${list.length}: ${display(it)}`);
    let f; try { f = await lookUp(it.link); } catch { missed++; continue; }
    if (f.via === 'address' || f.via === 'reader') { missed++; if (!f.images.length) continue; }
    if (!it.fiber && f.fiber) { it.fiber = f.fiber; it.fiberFrom = 'shop'; fabrics++; }
    if (it.price == null && !it.listPrice && f.listPrice) { it.listPrice = f.listPrice; prices++; }
    if (!it.colorName && f.colorName) it.colorName = f.colorName;
    if (!it.img && !it.ref && f.images.length) { const b = await fetchPhoto(f.images[0]); if (b) { it.ref = await shrink(b); photos++; } }
    await putItem(it);
  }
  await reload(); render();
  return `Added ${photos} photo${photos === 1 ? '' : 's'}, ${fabrics} fabric line${fabrics === 1 ? '' : 's'} and ${prices} price${prices === 1 ? '' : 's'}.` + (missed ? ` ${missed} shop${missed === 1 ? '' : 's'} would not let the page be read; use the Send to Selvedge bookmark for those.` : '');
}

// ---- Letting go ----------------------------------------------------------------
// One question, three answers. Donate and Sell move the piece into the bag (out of looks, history kept, undoable);
// Remove is for things that were never really in the closet.
export function letGo(pieces, after) {
  const n = pieces.length, what = n === 1 ? display(pieces[0]) : `${n} pieces`;
  const move = async (out, msg) => { for (const it of pieces) { it.out = out; it.hamper = false; await putItem(it); } s.close(); await reload(); render(); after?.(); toast(msg); };
  const s = sheet(h('div', { class: 'stack' },
    h('h2', { class: 'title sm' }, 'Let it go'), h('p', { class: 'sub' }, what),
    h('button', { class: 'btn', onclick: () => move('donate', `In the donate pile. Tick ${n === 1 ? 'it' : 'them'} off in the bag once ${n === 1 ? 'it has' : 'they have'} left.`) }, 'Donate'),
    h('button', { class: 'btn', onclick: () => move('sell', `In the sell pile. Find ${n === 1 ? 'it' : 'them'} in the bag.`) }, 'Sell'),
    h('p', { class: 'fine' }, 'Both leave your looks straight away and wait in the bag until they have really gone. You can put anything back.'),
    h('hr', { class: 'rule' }),
    h('button', { class: 'link danger', onclick: async (e) => {
      if (!e.currentTarget.dataset.sure) { e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = `Tap again to delete ${n === 1 ? 'it' : `all ${n}`} for good`; return; }
      for (const it of pieces) await delItem(it.id);
      s.close(); await reload(); render(); after?.(); toast(n === 1 ? 'Deleted.' : `${n} pieces deleted.`);
    } }, 'Delete from the app'),
    h('p', { class: 'fine' }, 'For a return, a duplicate or something that was never yours. This also erases its wear history.')));
}

const listing = (it) => [display(it) + (it.source ? ` by ${it.source}` : ''), it.colorName && `Colour: ${it.colorName}`, it.size && `Size: ${it.size}`, it.fiber && `Fabric: ${it.fiber}`,
  it.wears?.length ? `Worn ${it.wears.length} time${it.wears.length === 1 ? '' : 's'}.` : 'Barely worn.', it.link && `Original listing: ${it.link}`].filter(Boolean).join('\n');

// The bag: a checklist of what is leaving, split into donate and sell.
function bagSheet() {
  const box = h('div', { class: 'stack' });
  const s = sheet(box, { wide: true });
  const paint = () => {
    const bag = S.items.filter((i) => i.out && !i.gone);
    if (!bag.length) { s.close(); return; }
    const row = (it) => h('div', { class: 'bagrow' }, h('span', { class: 'tile' }, visual(it, { decorative: true })),
      h('div', {}, h('b', {}, display(it)), h('span', { class: 'fine' }, [it.source, it.price && money(it.price)].filter(Boolean).join(' · ')),
        h('div', { class: 'row' },
          h('button', { class: 'link', onclick: async () => { it.gone = new Date().toISOString().slice(0, 10); await putItem(it); await reload(); paint(); render(); } }, it.out === 'sell' ? 'Sold' : 'Donated'),
          it.out === 'sell' && h('button', { class: 'link quiet', onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(listing(it)); b.textContent = 'Copied'; } catch { toast('Copy is not available here.'); } } }, 'Copy listing text'),
          h('button', { class: 'link quiet', onclick: async () => { it.out = null; await putItem(it); await reload(); paint(); render(); toast('Back in your closet.'); } }, 'Put back'))));
    const pile = (out, title, hint) => { const l = bag.filter((i) => i.out === out); return l.length ? [h('div', { class: 'row between' }, h('p', { class: 'label' }, `${title} · ${l.length}`), l.length > 1 && h('button', { class: 'link', onclick: async () => { for (const i of l) { i.gone = new Date().toISOString().slice(0, 10); await putItem(i); } await reload(); paint(); render(); } }, out === 'sell' ? 'All sold' : 'All donated')), h('p', { class: 'fine' }, hint), ...l.map(row)] : []; };
    put(box, h('h2', { class: 'title sm' }, 'The bag'),
      ...pile('donate', 'To donate', 'Tick each off once it has left the house.'),
      ...pile('sell', 'To sell', 'Copy the listing text into Vinted, Depop or wherever you sell.'));
  };
  paint();
}

// ---- The catalogue -------------------------------------------------------------
const GROUPS = [['all', 'All'], ['clothes', 'Clothes'], ['shoes', 'Shoes'], ['accessory', 'Accessories'], ['fabrics', 'Check fabrics']];
// Fabric review applies to garments; shoes, bags and jewellery are left out of the counts.
const isGarment = (it) => ['top', 'bottom', 'dress', 'outer'].includes(catOf(it));
export const fabricOf = (it) => fiberStatus(it.fiber, fiberOpts());
const FABRIC_LISTS = { over: (it) => fabricOf(it).status === 'over' && !it.fabricDecision, need: (it) => ['none', 'unclear'].includes(fabricOf(it).status), done: (it) => !!it.fabricDecision };
const groupOf = (it) => (catOf(it) === 'shoes' ? 'shoes' : ['bag', 'accessory'].includes(catOf(it)) ? 'accessory' : 'clothes');

export function closetView() {
  const items = S.items.filter((i) => !i.pending && !i.unsorted && !i.out && !(i.sample && S.settings.hideSample));
  const drafts = S.items.filter((i) => i.unsorted);
  const fillable = S.items.filter(thin);
  const mine = S.items.filter((i) => !i.sample && !i.pending && !i.unsorted);
  // Offer a backup once there is real work to lose, and again after another ten pieces.
  const nudge = mine.length >= 3 && mine.length >= (S.settings.backupCount ?? 0) + (S.settings.backupCount == null ? 0 : 10);
  const pending = S.items.filter((i) => i.pending);
  const bag = S.items.filter((i) => i.out && !i.gone);
  const sel = S.select;
  const onlySample = items.length > 0 && items.every((i) => i.sample);
  const hiddenSample = S.settings.hideSample && S.items.some((i) => i.sample);
  const hamper = items.filter((i) => i.hamper);
  const fab = S.filter === 'fabrics', garments = items.filter(isGarment), opts = fiberOpts();
  const fabList = S.fabricList || 'over';
  const shown = items.filter((i) => (fab ? isGarment(i) && FABRIC_LISTS[fabList](i) : S.filter === 'all' || groupOf(i) === S.filter))
    .sort((a, b) => needsPhoto(a) - needsPhoto(b) || CATS.findIndex(([c]) => c === catOf(a)) - CATS.findIndex(([c]) => c === catOf(b)) || b.created - a.created);
  const todo = items.filter(needsPhoto).length;
  return h('section', {},
    h('div', { class: 'top' }, wordmark(), h('span', { class: 'row', style: { gap: '2px', flexWrap: 'nowrap' } },
      items.length ? h('button', { class: 'link quiet', style: { padding: '0 8px' }, 'aria-pressed': String(!!sel), onclick: () => { S.select = sel ? null : new Set(); render(); } }, sel ? 'Done' : 'Select') : null,
      h('button', { class: 'icon-btn', 'aria-label': 'Add your own pieces', onclick: addSheet }, icon('plus')))),
    h('div', { class: 'row between' }, h('h1', { class: 'title' }, 'My closet'), onlySample || hiddenSample
      ? h('button', { class: 'link', onclick: addSheet }, onlySample ? 'Sample closet · Add your own' : `${items.length} piece${items.length === 1 ? '' : 's'} · Add`)
      : h('span', { class: 'sub' }, `${items.length} piece${items.length === 1 ? '' : 's'}`)),
    bag.length ? h('button', { class: 'banner', onclick: bagSheet }, h('b', {}, 'The bag'), h('span', { class: 'fine' }, [['donate', 'to donate'], ['sell', 'to sell']].map(([o, l]) => { const c = bag.filter((i) => i.out === o).length; return c ? `${c} ${l}` : null; }).filter(Boolean).join(' · ') + ' · tap to tick them off')) : null,
    pending.length ? h('button', { class: 'banner', onclick: reviewInbox }, h('b', {}, `Review ${pending.length} purchase${pending.length === 1 ? '' : 's'}`), h('span', { class: 'fine' }, 'Tap to say what you still own')) : null,
    fillable.length ? h('div', { class: 'banner' }, h('b', {}, `Fill in missing details · ${fillable.length}`), h('span', { class: 'fine', id: 'fill-note' }, 'Photos, fabric and price from each piece’s own product page. Nothing you entered is changed.'),
      h('button', { class: 'link', onclick: async (e) => { const b = e.currentTarget, note = document.getElementById('fill-note'); b.disabled = true; b.textContent = 'Working'; const msg = await enrich(fillable, (t) => { note.textContent = t; }); say(msg); } }, 'Fill them in')) : null,
    drafts.length ? h('button', { class: 'banner', onclick: () => tagQueue([...drafts]) }, h('b', {}, `Resume ${drafts.length} photo${drafts.length === 1 ? '' : 's'}`), h('span', { class: 'fine' }, 'Cut out and waiting for you to say what they are')) : null,
    nudge ? h('div', { class: 'banner' }, h('b', {}, 'Back up my closet'), h('span', { class: 'fine' }, 'Saved in this browser. Export a copy to keep it safe or use it on another device.'),
      h('div', { class: 'row' }, h('button', { class: 'link', onclick: async () => { await downloadBackup(); S.settings = saveSettings({ backupAt: Date.now(), backupCount: mine.length }); render(); } }, 'Export a copy'),
        h('button', { class: 'link quiet', onclick: () => { S.settings = saveSettings({ backupCount: mine.length }); render(); } }, 'Later'))) : null,
    hamper.length ? h('div', { class: 'banner' }, h('div', { class: 'row between' }, h('b', {}, `${hamper.length} in the hamper`),
      h('button', { class: 'link', onclick: async () => { for (const i of hamper) { i.hamper = false; await putItem(i); } await reload(); render(); toast('Fresh out of the laundry.'); } }, 'All clean'))) : null,
    h('div', { class: 'tabs' }, ...GROUPS.map(([g, l]) => h('button', { class: S.filter === g ? 'on' : '', onclick: () => { S.filter = g; render(); } }, l)),
    ),
    items.length > 8 ? h('input', { class: 'field search', type: 'search', placeholder: 'Search by name, brand or colour', 'aria-label': 'Search my closet', value: S.q || '', oninput: (e) => { S.q = e.target.value; const q = S.q.trim().toLowerCase(); document.querySelectorAll('.grid .card').forEach((c) => { c.hidden = !!q && !c.dataset.text.includes(q); }); } }) : null,
    sel ? h('p', { class: 'fine' }, 'Tap the pieces you are done with, then choose what happens to them.') : null,
    fab ? h('div', { class: 'stack', style: { gap: '8px' } },
      h('div', { class: 'chips' }, ...[['over', `${opts.threshold}%+ ${opts.countRegenerated ? 'non-natural' : 'synthetic'}`], ['need', 'Label needed'], ['done', 'Reviewed']].map(([k, l]) => h('button', { class: 'chip' + (fabList === k ? ' on' : ''), 'aria-pressed': String(fabList === k), onclick: () => { S.fabricList = k; render(); } }, `${l} · ${garments.filter(FABRIC_LISTS[k]).length}`))),
      h('p', { class: 'fine' }, fabList === 'over' ? 'Counted from the main fabric only, never averaged with a lining. Nothing is moved for you: open a piece to decide.' : fabList === 'need' ? 'No composition yet, or one that does not add up. Open a piece and type or scan its care label.' : 'Pieces you have already decided about. Open one to change your mind.')) : null,
    todo && !fab ? h('p', { class: 'fine' }, `${todo} waiting for a photo${S.settings.photosOnly ? ', and left out of looks until then' : ''}. Tap one to photograph it.`) : null,
    shown.length
      ? h('div', { class: 'grid' }, ...shown.map((it) => h('button', { class: 'card' + (sel?.has(it.id) ? ' picked' : ''), 'data-text': [display(it), it.source, it.colorName, colorFamily(it.color), TYPES[it.sub]?.label].filter(Boolean).join(' ').toLowerCase(), hidden: !!(S.q || '').trim() && ![display(it), it.source, it.colorName].filter(Boolean).join(' ').toLowerCase().includes(S.q.trim().toLowerCase()), 'aria-pressed': sel ? String(sel.has(it.id)) : null, onclick: () => { if (sel) { sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); return render(); } showItem(it); } },
        h('span', { class: 'tile' + (needsPhoto(it) ? (it.ref ? ' hasref' : ' todo') : '') + (it.hamper ? ' out' : '') }, visual(it, { decorative: true }), sel?.has(it.id) && h('span', { class: 'tick' }, icon('check')), needsPhoto(it) && h('i', { class: 'tag' }, '+ Photo'), it.hamper && h('i', { class: 'tag r' }, 'Hamper')),
        h('b', {}, display(it)), it.sample && h('span', { class: 'eg' }, 'Example'), h('span', { class: 'm' }, fab ? (it.fabricDecision ? `${DECISIONS[it.fabricDecision.choice][0]} · ` : '') + (fiberSummary(it.fiber, opts) || 'No label yet') : [it.source, it.colorName].filter(Boolean).join(' · ') || it.fiber || `${colorFamily(it.color)} ${TYPES[it.sub]?.label.toLowerCase() || ''}`))))
      : fab ? h('p', { class: 'sub' }, fabList === 'over' ? `Nothing at your ${opts.threshold}% threshold is waiting for a decision.` : fabList === 'need' ? 'Every garment has a readable composition.' : 'No decisions recorded yet.')
        : h('div', { class: 'stack' }, h('p', { class: 'sub' }, 'Nothing here yet.'), h('button', { class: 'btn primary', onclick: addSheet }, icon('plus'), 'Add your own')),
    sel && sel.size ? h('div', { class: 'cta selbar' }, h('button', { class: 'btn primary', onclick: () => letGo(items.filter((i) => sel.has(i.id)), () => { S.select = null; render(); }) }, `Let go of ${sel.size} piece${sel.size === 1 ? '' : 's'}`)) : null);
}
