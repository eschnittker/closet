// A small sample closet so the app is alive before you photograph anything. One tap removes it.
import { newItem, putItem, allItems, delItem } from './store.js';

const S = [
  ['tee', 'White tee', '#f5f2ea'], ['tee', 'Black tee', '#171717'], ['tee', 'Breton stripe tee', '#2a3550'],
  ['shirt', 'White poplin shirt', '#fbfaf5'], ['shirt', 'Blue oxford shirt', '#a9c0dc'], ['tank', 'Silk cami', '#e7d9c6', { formality: 2 }],
  ['sweater', 'Oatmeal knit', '#cdbba0'], ['sweater', 'Rust mohair knit', '#b4532f'], ['sweater', 'Forest crewneck', '#2f5a3f'],
  ['jeans', 'Straight blue jeans', '#52749c'], ['jeans', 'Black jeans', '#1c1c1f'], ['trousers', 'Black tailored trousers', '#18181b', { formality: 3 }],
  ['trousers', 'Camel wide-leg trousers', '#b48a5c'], ['skirt', 'Olive midi skirt', '#5f6843'], ['leggings', 'Black leggings', '#121214', { active: true }],
  ['tank', 'Sports tank', '#4a6076', { active: true, name: 'Slate sports tank' }], ['shorts', 'Linen shorts', '#d9cdb6'],
  ['dress', 'Black slip dress', '#141414', { formality: 3 }], ['dress', 'Terracotta wrap dress', '#b85c3e'],
  ['blazer', 'Navy blazer', '#232a3d'], ['jacket', 'Denim jacket', '#6f8bad'], ['coat', 'Camel wool coat', '#b38b5d'], ['cardigan', 'Grey cardigan', '#9b9a96'],
  ['sneakers', 'White sneakers', '#f2efe8'], ['sneakers', 'Running shoes', '#3a3f48', { active: true }], ['boots', 'Black ankle boots', '#1b1817'],
  ['flats', 'Tan loafers', '#8a5a36'], ['heels', 'Black heels', '#151515'], ['sandals', 'Tan sandals', '#b98a5a'],
  ['tote', 'Brown leather tote', '#4a3327'], ['crossbody', 'Black crossbody', '#191919'],
  ['scarf', 'Red wool scarf', '#9d3528'], ['belt', 'Brown belt', '#3a2a1e'], ['jewelry', 'Gold pendant', '#c9a24e'],
];

export async function loadSample() {
  for (const [sub, name, color, extra] of S) await putItem(newItem(sub, { name, color, sample: true, ...extra }));
}
export async function clearSample() {
  for (const i of await allItems()) if (i.sample) await delItem(i.id);
}
