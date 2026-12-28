// NOT a test file (the runner's glob is *.test.mjs). The Bit square of the site (docs/bit-square/) in a
// sandbox: the files up to the ones that need a real canvas, chance with a seed so a run is always the
// same, and invented Bits.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDom } from './mini-dom.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const read = (...p) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
export const LANGS = ['en', 'es', 'fr', 'it', 'ja', 'ko', 'zh'];

const WORDS = ['../create/bit-kit.js', '../bit-profile-words.js', 'item-names.js', 'act-words.js', 'words.js', 'hub.js'];
const LIFE = ['sprites.js', 'pixels.js', 'places.js', 'life.js', 'crowd.js', 'house.js', 'train.js', 'solo.js', 'together.js', 'director.js'];

/** Things made on the hub, as its public list says them, with invented drawings. */
export const MADE = [
  { id: 'sled', slot: 'ride', source: 'shop', price: 200, layers: [{ fill: '#b9783f', cells: [[-1, 9, 13]] }], names: { en: 'Sled' } },
  { id: 'crown', slot: 'head', source: 'supporter', month: '2026-12', layers: [{ fill: '#ffd75e', cells: [[3, 1], [5, 1], [3, 2, 6]] }], names: { en: 'Crown' } },
  { id: 'snowflakes', slot: 'move', source: 'shop', price: 150, params: { base: 'crumble', ms: 900 }, layers: [{ fill: '#e8f4ff', cells: [[2, 0, 1, 5]] }], names: { en: 'Snowflakes' } },
];

function chance(from) {
  let seed = from;
  const seeded = Object.create(Math);
  seeded.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return seeded;
}

/** The page's words and hub reader, in that language. answer(path): what the hub says, { status, body }. */
export function words({ lang = 'en', seed = 1, answer = () => ({ status: 0 }), more = [] } = {}) {
  const { document } = makeDom();
  document.documentElement.lang = lang;
  const page = { console, document, performance, Math: chance(seed), matchMedia: () => ({ matches: false, addEventListener() {} }), setTimeout, clearTimeout, AbortController, Intl };
  page.fetch = async (url, how) => {
    const { status, body } = await answer(url, how);
    if (!status) throw new Error('offline');
    return { status, json: async () => JSON.parse(JSON.stringify(body)) };
  };
  page.window = page;
  page.globalThis = page;
  vm.createContext(page);
  for (const file of [...WORDS, ...more]) vm.runInContext(read('docs', 'bit-square', file), page, { filename: file });
  page.Xenon.bitWardrobe.addItems(MADE);
  return page;
}

const LENT = ['guitar', 'topHat', 'sled', 'sled', 'crown', 'balloon', 'snowflakes'];
const PALETTES = ['green-pastel', 'teal-pastel', 'coral-vivid'];
/** Bit number n, invented. */
export const aBit = (n, more = {}) => ({
  number: n,
  name: `Bit ${n - 1}`,
  stage: 'baby',
  founder: false,
  born: new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString(),
  genes: { palette: PALETTES[(n - 1) % 3], pattern: 'plain', patternColor: 'none', tip: 'orb', eyes: 'ink', cheeks: 'pink', shiny: false, temperament: 'calm', quirk: 'hop', voice: 'low' },
  worn: ['hut', n % 2 ? 'bow' : 'cap', ...(LENT[n - 1] ? [LENT[n - 1]] : [])],
  traits: null,
  ...more,
});

/** The square with 180 invented Bits, the last 12 just arrived; nothing is drawn. */
export function square({ seed = 1, lang = 'en', bits = 180 } = {}) {
  const page = words({ lang, seed, more: [...LIFE, 'find.js'] });
  const S = page.BitSquare;
  const all = Array.from({ length: bits }, (_, i) => aBit(i + 1));
  S.crowd.join(all.slice(-12), { fresh: true });
  S.crowd.join(all.slice(0, -12));
  S.crowd.open([[470, 5], [640, 5], [750, 5], [1702, 6], [2086, 6]]); // prettier-ignore
  S.director.start();
  S.page = page;
  page.load = (parts, file) => {
    Object.assign(S, parts);
    vm.runInContext(read('docs', 'bit-square', file), page, { filename: file });
  };
  return S;
}

/** The search of the square in Italian, on invented Bits and a page of its own; the hub misses everyone else. */
export function search() {
  const S = square({ lang: 'it' });
  S.crowd.join([aBit(500, { name: 'Pip' })]);
  const { document } = S.page;
  const pen = new Proxy({}, { get: (_, k) => (k === 'canvas' ? null : () => ({ data: [] })), set: () => true });
  const create = document.createElement.bind(document);
  S.page.innerHeight = 900;
  S.page.ImageData = class {
    constructor(width, height) {
      Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) });
    }
  };
  const el = (tag, className = '', text = '') => {
    const node = create(tag);
    if (tag === 'canvas') node.getContext = () => pen;
    node.className = className;
    node.textContent = text;
    return node;
  };
  document.createElement = (tag) => el(tag);
  const box = {};
  for (const [id, tag] of [['sq-find', 'form'], ['sq-n', 'input'], ['sq-found', 'p'], ['sq-seek', 'div'], ['sq-shown', 'div'], ['sq-shown-title', 'h2'], ['sq-portraits', 'ul']]) { // prettier-ignore
    box[id] = el(tag);
    box[id].id = id;
    box[id].getBoundingClientRect = () => ({ top: 0, bottom: 1 });
    document.body.append(box[id]);
  }
  box['sq-shown'].append(box['sq-portraits']);
  S.page.load({ card: { el, button: (text, className, press) => Object.assign(el('button', className, text), { press }), link: (text) => el('a', '', text) } }, 'seek.js');
  const field = box['sq-n'];
  const submit = async () => {
    box['sq-find'].dispatchEvent({ type: 'submit', preventDefault() {} });
    await new Promise((done) => setTimeout(done, 20));
  };
  return { seek: S.seek, field, submit, portraits: () => box['sq-portraits'].children.map((li) => li.children[0]) };
}
