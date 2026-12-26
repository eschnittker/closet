// A sample closet so the app is alive before you photograph anything: the twelve pieces from the design guide,
// as real photo cut-outs. One tap removes them.
import { newItem, putItem, allItems, delItem } from './store.js';

const img = (n) => new URL(`./sample-img/${n}.webp`, import.meta.url).href;
// [type, name, brand or material, colour, photo, extra]
const S = [
  ['dress', 'Gingham dress', 'Christy Dawn', '#59627a', 'dress', { print: 'gingham', fiber: '100% cotton', price: 228, note: 'Lovely, but what goes over it?', waist: 'easy', fav: true }],
  ['cardigan', 'Cropped cardigan', 'Oatmeal wool', '#d9c8a9', 'cardigan', { fiber: '100% wool', comfort: 3 }],
  ['flats', 'Penny loafers', 'Chestnut leather', '#5b2a22', 'loafers', {}],
  ['crossbody', 'Oxblood satchel', 'Italian leather', '#5c1f24', 'satchel', {}],
  ['jacket', 'Field jacket', 'Olive quilt', '#5b6138', 'jacket', {}],
  ['jewelry', 'Gold hoops', 'Gold plate', '#c9a24e', 'hoops', { formality: 2 }],
  ['shirt', 'Eyelet blouse', 'Cream cotton', '#eadfc8', 'blouse', { fiber: '100% cotton' }],
  ['jeans', 'Wide-leg jeans', 'Dark denim', '#2a3550', 'jeans', { waist: 'structured' }],
  ['boots', 'Ankle boots', 'Cognac leather', '#7a4526', 'boots', {}],
  ['skirt', 'Pleated skirt', 'Olive wool', '#5f6638', 'skirt', { waist: 'easy', warmth: 2 }],
  ['sweater', 'Merlot jumper', 'Soft knit', '#6a1f2c', 'jumper', { fiber: '90% polyester, 10% wool' }],
  ['scarf', 'Floral scarf', 'Printed silk', '#b5552f', 'scarf', { warmth: 2 }],
];

export async function loadSample() {
  for (const [sub, name, source, color, file, extra] of S) {
    const blob = await (await fetch(img(file))).blob();
    await putItem(newItem(sub, { name, source, color, img: blob, cut: true, sample: true, ...extra }));
  }
}
export async function clearSample() {
  for (const i of await allItems()) if (i.sample) await delItem(i.id);
}
// Earlier versions shipped a drawn sample closet. Swap it for the photo one, keeping anything real untouched.
export async function upgradeSample() {
  const old = (await allItems()).filter((i) => i.sample && !i.img);
  if (!old.length) return false;
  await clearSample(); await loadSample();
  return true;
}
