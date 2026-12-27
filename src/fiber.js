// Fabric composition. The care label's own wording is always kept; this module only reads it.
// Nothing here guesses a fabric from a photo, and nothing here ever moves a garment anywhere.

const NATURAL = ['cotton', 'linen', 'flax', 'wool', 'merino', 'lambswool', 'cashmere', 'alpaca', 'mohair', 'angora', 'silk', 'hemp', 'jute', 'ramie', 'leather', 'suede', 'down', 'feather', 'camel', 'yak'];
const SYNTHETIC = ['polyester', 'nylon', 'polyamide', 'acrylic', 'modacrylic', 'elastane', 'spandex', 'lycra', 'elastodiene', 'polyurethane', 'polypropylene', 'polyethylene', 'pvc', 'vinyl', 'olefin', 'aramid', 'microfiber', 'microfibre', 'fleece', 'metallic', 'lurex', 'pu'];
const REGENERATED = ['viscose', 'rayon', 'modal', 'lyocell', 'tencel', 'cupro', 'acetate', 'triacetate', 'bamboo'];
const WORDS = [...NATURAL, ...SYNTHETIC, ...REGENERATED];
// Section names a label uses for the parts of a garment. The first group is "the main fabric".
const MAIN = /^(shell|self|body|main|outer|fabric|exterior|face|upper)\b/i;
const PART = /\b(shell|self|body|main fabric|main|outer|fabric|exterior|face|upper|lining|liner|interior|inner|fill|filling|padding|insulation|trim|rib|ribbing|cuffs?|collar|pocket(?:ing|s)?(?: lining)?|sleeves?(?: lining)?|contrast|lace|mesh|sole|insole|back|front|waistband|hood(?: lining)?)\s*[:\-–]/gi;

export function fiberClass(name) {
  const n = name.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  // "recycled polyester", "organic cotton", "bamboo viscose": the last recognised word decides.
  const words = n.split(' ');
  for (let i = words.length - 1; i >= 0; i--) {
    if (REGENERATED.includes(words[i])) return 'regenerated';
    if (SYNTHETIC.includes(words[i])) return 'synthetic';
    if (NATURAL.includes(words[i])) return 'natural';
  }
  return 'unknown';
}

const tidy = (s) => s.replace(/\s+/g, ' ').trim();

/**
 * "Shell: 85% polyester, 5% elastane, 10% cotton. Lining: 100% polyester"
 *   -> [{ part: 'Shell', main: true, fibers: [{ name, pct, kind }], total }, { part: 'Lining', ... }]
 * Returns [] when no percentages can be read.
 */
export function parseFiber(text) {
  // "70% alpaca and 30% cotton" reads the same as "70% alpaca, 30% cotton".
  const src = tidy(String(text || '').replace(/[;|•·/\n]+/g, ', ').replace(/\s+(?:and|with|plus)\s+(?=\d)|\s*[&+]\s*(?=\d)/gi, ', '));
  if (!/\d\s*%/.test(src)) return [];
  // Split into labelled sections; text before the first label is the main fabric.
  const cuts = []; let m;
  PART.lastIndex = 0;
  while ((m = PART.exec(src))) cuts.push({ at: m.index, end: PART.lastIndex, name: m[1] });
  const sections = [];
  if (!cuts.length || tidy(src.slice(0, cuts[0].at)).match(/\d\s*%/)) sections.push({ part: 'Main fabric', text: src.slice(0, cuts.length ? cuts[0].at : src.length) });
  cuts.forEach((c, i) => sections.push({ part: c.name[0].toUpperCase() + c.name.slice(1).toLowerCase(), text: src.slice(c.end, i + 1 < cuts.length ? cuts[i + 1].at : src.length) }));
  const out = [];
  for (const sec of sections) {
    const fibers = [];
    // "85% polyester" or "polyester 85%"
    const re = /(\d{1,3}(?:[.,]\d)?)\s*%\s*([a-z][a-z \-]*?)(?=\s*(?:,|\.|\band\b|&|\+|\d|$))|([a-z][a-z \-]*?)\s+(\d{1,3}(?:[.,]\d)?)\s*%/gi;
    let f;
    while ((f = re.exec(sec.text))) {
      const pct = parseFloat((f[1] || f[4]).replace(',', '.'));
      const name = tidy((f[2] || f[3] || '').replace(/\b(and|with|of|the|exclusive|decoration|trims?)\b/gi, ''));
      if (!name || !(pct > 0) || pct > 100) continue;
      fibers.push({ name: name.toLowerCase(), pct, kind: fiberClass(name) });
    }
    if (fibers.length) out.push({ part: sec.part, main: false, fibers, total: Math.round(fibers.reduce((t, x) => t + x.pct, 0) * 10) / 10 });
  }
  if (out.length) (out.find((c) => MAIN.test(c.part) || c.part === 'Main fabric') || out[0]).main = true;
  return out;
}

/**
 * How a piece stands against the review threshold.
 * opts: { threshold = 90, countRegenerated = false }
 * -> { status: 'none' | 'unclear' | 'over' | 'under', share, natural, parts, why }
 *   none    no composition recorded: "Label needed"
 *   unclear percentages do not add up, or a fibre is not recognised: left unclassified
 *   share   percentage of the MAIN fabric that counts toward the threshold (components are never averaged)
 */
export function fiberStatus(text, opts = {}) {
  const threshold = opts.threshold ?? 90;
  const parts = parseFiber(text);
  if (!parts.length) return { status: 'none', share: null, natural: null, parts, why: 'No composition recorded yet.' };
  const main = parts.find((p) => p.main);
  const unknown = main.fibers.filter((f) => f.kind === 'unknown');
  if (Math.abs(main.total - 100) > 1.5) return { status: 'unclear', share: null, natural: null, parts, why: `The main fabric adds up to ${main.total}%, not 100%.` };
  if (unknown.length) return { status: 'unclear', share: null, natural: null, parts, why: `Not sure how to class “${unknown[0].name}”.` };
  const counts = (f) => f.kind === 'synthetic' || (opts.countRegenerated && f.kind === 'regenerated');
  const share = Math.round(main.fibers.filter(counts).reduce((t, f) => t + f.pct, 0) * 10) / 10;
  const natural = Math.round(main.fibers.filter((f) => f.kind === 'natural').reduce((t, f) => t + f.pct, 0) * 10) / 10;
  return { status: share >= threshold ? 'over' : 'under', share, natural, parts, why: '' };
}

// "Main fabric 90% synthetic · Lining 100% polyester"
export function fiberSummary(text, opts = {}) {
  const st = fiberStatus(text, opts);
  if (st.status === 'none') return '';
  const main = st.parts.find((p) => p.main);
  const word = opts.countRegenerated ? 'non-natural' : 'synthetic';
  const head = st.status === 'unclear' ? `${main.part}: ${st.why}` : `${main.part} ${st.share}% ${word}`;
  const rest = st.parts.filter((p) => !p.main).map((p) => `${p.part} ${p.fibers.map((f) => `${f.pct}% ${f.name}`).join(', ')}`);
  return [head, ...rest].join(' · ');
}

// Pull a composition out of free text (a shop's product description, or text read off a care-label photo).
// Returns the label wording to show the user for checking, or '' if none is found.
export function findComposition(text) {
  const src = String(text || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&amp;/g, ' ').replace(/[ \t]+/g, ' ');
  const word = WORDS.join('|');
  const one = `\\d{1,3}(?:[.,]\\d)?\\s*%\\s*(?:[a-z]+\\s+){0,2}(?:${word})\\b`;
  const run = new RegExp(`(?:(?:shell|self|body|main|outer|lining|liner|fill|trim|rib)\\s*[:\\-–]\\s*)?${one}(?:\\s*(?:,|\\/|;|and|&|\\+|\\n|\\.)?\\s*(?:(?:shell|self|body|main|outer|lining|liner|fill|trim|rib)\\s*[:\\-–]\\s*)?${one})*`, 'gi');
  const found = src.match(run) || [];
  if (!found.length) return '';
  // Prefer the candidate whose main fabric adds up to 100.
  const good = found.map(tidy).find((c) => { const p = parseFiber(c); return p.length && Math.abs(p.find((x) => x.main).total - 100) <= 1.5; });
  return tidy(good || found.sort((a, b) => b.length - a.length)[0]).replace(/\s*\n\s*/g, ', ');
}

export const DECISIONS = {
  keep: ['Keep', 'Staying in rotation.'],
  style: ['Try styling', 'You like it; it needs a way to be worn.'],
  alter: ['Alter or repair', 'Something specific to fix first.'],
  phase: ['Phase out', 'Wearing it for now. Replace with a natural fibre one day.'],
  donate: ['Donate or sell', 'Into the bag, where you can still change your mind.'],
};
