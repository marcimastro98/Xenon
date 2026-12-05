// Under the interface scale (CSS zoom on <html>, native-bridge.js) a rect, a pointer and the
// window read in screen px, while a length written back to style renders ×zoom. Bit's pocket,
// its birth and its moving effects, the greeting, the purchase's sparks and the vitals pet's
// bubble and menu wrote screen readings back as lengths and landed 1.5× off at 150%. Each case
// runs the same scene at 150% (every reading ×1.5) and at 100%: what is written must be the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const { readFileSync } = await import('./browser-source.mjs');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const Z = 1.5;
const zoomOf = (z) => ({ screenPerLayoutPx: () => z });
const scaled = (r, z) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v * z]));
const rectOf = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

// One function of a browser file, cut out by its braces, to run alone.
function fnSource(src, head) {
  const at = src.indexOf(head);
  assert.ok(at >= 0, `${head} is in the file`);
  let depth = 0;
  for (let i = src.indexOf('{', at); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}' && --depth === 0) return src.slice(at, i + 1);
  }
  throw new Error(`${head} has no end`);
}

const styleOf = () => ({ props: {}, setProperty(k, v) { this.props[k] = v; } });

test('at 150% the pocket card sits by the Bit where it sits at 100%, and stays on screen', () => {
  const placeBy = (z, anchorRect) => {
    const ctx = vm.createContext({ Math, innerWidth: 1000 * z, innerHeight: 600 * z, XenonPageZoom: zoomOf(z) });
    ctx.window = ctx;
    const fn = vm.runInContext(`(${fnSource(read('../js/bit-companion/pocket.js'), 'function placeBy(')})`, ctx);
    const card = { offsetWidth: 320, offsetHeight: 194, style: {}, classList: { add() {}, toggle() {} } };
    fn(card, { isConnected: true, getBoundingClientRect: () => scaled(anchorRect, z) });
    return { ...card.style };
  };
  const mid = rectOf(470, 330, 60, 60);
  const edge = rectOf(930, 40, 60, 60); // by the right edge, no room above
  assert.deepEqual(placeBy(1, mid), { left: '340px', top: '128px' });
  assert.deepEqual(placeBy(Z, mid), placeBy(1, mid));
  assert.deepEqual(placeBy(1, edge), { left: '672px', top: '108px' });
  assert.deepEqual(placeBy(Z, edge), placeBy(1, edge));
});

test('at 150% the hatching canvas covers the window, not 1.5× of it, and stays sharp', () => {
  const start = (z) => {
    const canvas = { style: styleOf(), setAttribute() {}, getContext: () => ({ setTransform() {} }) };
    const ctx = vm.createContext({
      Math, Map, Object, Array, Number, Promise,
      innerWidth: 1000 * z, innerHeight: 600 * z, devicePixelRatio: 2, XenonPageZoom: zoomOf(z),
      Xenon: { bit: {} }, document: { createElement: () => canvas },
    });
    ctx.window = ctx;
    vm.runInContext(read('../js/bit-companion/birth-fx.js'), ctx);
    ctx.BitBirthFx.start({ append() {} }, {}, {});
    return { css: canvas.style.props, store: [canvas.width, canvas.height] };
  };
  assert.deepEqual(start(1), { css: { '--bbirth-w': '1000px', '--bbirth-h': '600px' }, store: [2000, 1200] });
  const zoomed = start(Z);
  assert.deepEqual(zoomed.css, start(1).css, 'its CSS size in layout px');
  assert.deepEqual(zoomed.store, [3000, 1800], 'one canvas pixel per device pixel, as the rects it draws from');
});

// js/bit-companion/warp.js, on a sprite whose rect reads `box` ×z.
function warpPage(z) {
  const made = [];
  const transforms = [];
  const frames = [];
  let now = 0;
  const canvas = () => {
    const el = { width: 0, height: 0, style: styleOf(), setAttribute() {}, remove() {},
      classList: { add() {}, remove() {}, toggle() {} },
      getContext: () => ({ setTransform: (...a) => transforms.push(a), clearRect() {}, fillRect() {}, globalAlpha: 1, fillStyle: '' }) };
    made.push(el);
    return el;
  };
  const ctx = {
    console: { ...console, warn() {} }, Math, Promise, Object, Number, Map, WeakSet, Set,
    document: { createElement: canvas, body: { append() {} } },
    matchMedia: () => ({ matches: false }), requestAnimationFrame: (fn) => frames.push(fn),
    performance: { now: () => now }, setTimeout: () => 0, devicePixelRatio: 1, XenonPageZoom: zoomOf(z),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('../js/bit-companion/warp.js'), ctx);
  const box = rectOf(400, 250, 90, 85);
  const svg = { viewBox: { baseVal: { x: -3, y: -5, width: 18, height: 17 } }, getBoundingClientRect: () => scaled(box, z),
    querySelectorAll: () => [{ parentNode: { getAttribute: () => 'translate(0 0) scale(1 1)' }, getAttribute: (k) => ({ d: 'M0 0h4v3h-4z', fill: '#abc' })[k] ?? null }] };
  const sprite = { classList: { add() {}, remove() {}, contains: () => false }, querySelector: () => svg, closest: () => null, getBoundingClientRect: () => scaled(box, z) };
  async function run(promise) {
    let done = false;
    promise.then(() => { done = true; });
    for (let i = 0; i < 200 && !done; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
      now += 50;
      frames.splice(0).forEach((fn) => fn(now));
    }
    assert.equal(done, true, 'the move ends');
  }
  return { warp: ctx.BitWarp, sprite, box, made, transforms, run };
}

test('at 150% Bit\'s cells are read in layout px, the ones the effect\'s canvas is placed in', () => {
  const cells = (z) => { const p = warpPage(z); return Array.from(p.warp.cellsOf(p.sprite), (c) => [c.x, c.y, c.w, c.h]); };
  assert.deepEqual(cells(Z), cells(1));
});

test('at 150% an effect\'s canvas lands over Bit at its size, with a sharp backing store', async () => {
  const effect = async (z) => {
    const p = warpPage(z);
    await p.run(p.warp.move(p.sprite, 'glitch', () => {}));
    return { css: p.made[0].style.props, store: [p.made[0].width, p.made[0].height], transform: p.transforms[0] };
  };
  const [plain, zoomed] = [await effect(1), await effect(Z)];
  assert.deepEqual(zoomed.css, plain.css);
  assert.deepEqual(zoomed.store, plain.store.map((v) => Math.ceil(v * Z)));
  assert.deepEqual(zoomed.transform, plain.transform.map((v) => v * Z));
});

test('at 150% the packet runs from where Bit was to where it is, as at 100%', async () => {
  const packet = async (z) => {
    const p = warpPage(z);
    await p.run(p.warp.move(p.sprite, 'packet', () => { Object.assign(p.box, rectOf(700, 420, 90, 85)); }));
    const dash = p.made.find((c) => c.style.props['--warp-tx'] !== undefined);
    return { size: dash.style.props['--warp-w'], last: [dash.style.props['--warp-tx'], dash.style.props['--warp-ty']] };
  };
  assert.deepEqual(await packet(Z), await packet(1));
});

test('at 150% the greeting\'s pixel grid fits the window, as at 100%', () => {
  const layout = (z) => {
    const ctx = vm.createContext({ Math, innerWidth: 1000 * z, innerHeight: 600 * z, XenonPageZoom: zoomOf(z) });
    ctx.window = ctx;
    vm.runInContext(read('../js/first-run/greeting-scene.js'), ctx);
    ctx.GreetingScene = ctx.window.GreetingScene;
    const apply = vm.runInContext(`(${fnSource(read('../js/first-run/greeting.js'), 'function applyLayout(')})`, ctx);
    const overlay = { classList: { toggle() {} }, style: styleOf() };
    const sky = { innerHTML: '' };
    apply(overlay, sky, 'morning');
    return { css: overlay.style.props, sky: sky.innerHTML };
  };
  const plain = layout(1);
  assert.equal(plain.css['--u'], '10px');
  assert.deepEqual(layout(Z), plain);
});

test('at 150% the purchase\'s sparks fly from the price to Bit, as at 100%', async () => {
  const flights = async (z) => {
    const keyframes = [];
    const base = rectOf(100, 80, 700, 450);
    const node = (r) => ({ getBoundingClientRect: () => scaled(r, z) });
    const ctx = vm.createContext({
      Math, Promise, XenonPageZoom: zoomOf(z),
      document: { body: { classList: { contains: () => false } } },
      matchMedia: () => ({ matches: false }),
      makeEl: () => ({ setAttribute() {}, appendChild() {}, remove() {} }),
      BuySheetParts: { spark: () => ({ animate: (k) => { keyframes.push(Array.from(k, (f) => f.transform)); return { finished: Promise.resolve(), cancel() {} }; } }) },
    });
    ctx.window = ctx;
    vm.runInContext(read('../js/store-catalog/buy-sheet-motion.js'), ctx);
    const overlay = { getBoundingClientRect: () => scaled(base, z), appendChild() {} };
    await ctx.BuySheetMotion.create(overlay).fly(node(rectOf(150, 430, 40, 20)), node(rectOf(650, 140, 60, 60)));
    return keyframes;
  };
  const plain = await flights(1);
  assert.equal(plain[0][0], 'translate(55px,345px)', 'from the price, less half a spark');
  assert.equal(plain[0][2], 'translate(565px,75px)', 'to Bit');
  assert.deepEqual(await flights(Z), plain);
});

// js/vitals-pet/vitals-pet.js: its bubble and its quick menu under the topbar chip.
function vitalsPet(z) {
  const src = read('../js/vitals-pet/vitals-pet.js');
  const body = [];
  const chip = { getBoundingClientRect: () => scaled(rectOf(413, 19, 32, 32), z) };
  const element = () => ({ style: styleOf(), classList: { add() {} }, dataset: {} });
  const ctx = vm.createContext({
    Math, innerWidth: 1000 * z, XenonPageZoom: zoomOf(z),
    state: { chip, mood: 'neutral' }, MOOD_RGB: { neutral: '1,2,3' }, BUBBLE_MS: 1000,
    setTimeout: () => 0, clearTimeout() {},
    document: { createElement: element, body: { appendChild: (el) => body.push(el) }, querySelector: () => null, addEventListener() {} },
    buildMenu: () => Object.assign(element(), { offsetWidth: 190 }), closeMenu() {}, onOutsideMenu() {},
  });
  ctx.window = ctx;
  const helpers = /function underChip\(/.test(src) ? fnSource(src, 'function underChip(') : '';
  vm.runInContext(`${helpers}\n${fnSource(src, 'function showBubble(')}\n${fnSource(src, 'function toggleMenu(')}`, ctx);
  ctx.showBubble('Hi', 1000);
  ctx.toggleMenu();
  const pick = (el) => ({ top: el.style.top, left: el.style.left, maxWidth: el.style.maxWidth });
  return { bubble: pick(ctx.state.chipBubbleEl), menu: pick(body[1]) };
}

test('at 150% the vitals pet\'s bubble and menu open under its chip, as at 100%', () => {
  const plain = vitalsPet(1);
  assert.deepEqual(plain.bubble, { top: '59px', left: '289px', maxWidth: '280px' });
  assert.deepEqual(plain.menu, { top: '59px', left: '334px', maxWidth: undefined });
  assert.deepEqual(vitalsPet(Z), plain);
});
