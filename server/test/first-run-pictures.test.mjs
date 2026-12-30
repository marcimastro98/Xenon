// The pictures of the first question: a new install shows them before anything else, so one
// missing is a hole in the first screen, and they ship in every update zip.
// Made by tools/first-run-shots/shoot.mjs.
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { readFileSync } from './browser-source.mjs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { makeDom } from './mini-dom.mjs';
import { MAKE_PICTURES } from '../../tools/first-run-shots/make.mjs';
import { DASHBOARDS, DESK, DESK_MAC, DESK_PLAIN, PRESET_PICTURES, PRESET_SHAPES, PRESET_WIDGETS, WIDGETS } from '../../tools/first-run-shots/shoot.mjs';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(SERVER, 'assets', 'first-run');
const MAX_BYTES = 48 * 1024;
// The twelve pictures of the starter layouts (wide, Edge, upright) took it from 256 KB (27 Nov 2026),
// and a Gaming Deck with every slot filled a little more (28 Nov 2026), and a Mac's own desktop (29 Nov 2026),
// and PC monitoring as a PC with no fans to read gets it (25 Dec 2026), and eight more layouts with
// their desktop widgets, and the three widgets a new install can make (30 Dec 2026).
const MAX_TOTAL_BYTES = 1072 * 1024;

const names = [
  ...DASHBOARDS.map(([name]) => name),
  DESK[0],
  DESK_MAC[0],
  DESK_PLAIN[0],
  ...[...WIDGETS, ...PRESET_WIDGETS].map(([name]) => `widget-${name}`),
  ...MAKE_PICTURES.map(([name]) => name),
  ...PRESET_PICTURES.flatMap((id) => PRESET_SHAPES.map(([shape]) => `preset-${id}-${shape}`)),
];

test('every picture the tool makes is there, and nothing else', () => {
  const files = readdirSync(DIR).sort();
  assert.deepEqual(files, names.map((name) => `${name}.webp`).sort());
});

test('each picture is a WebP and stays light', () => {
  let total = 0;
  for (const name of names) {
    const file = path.join(DIR, `${name}.webp`);
    const head = readFileSync(file).subarray(0, 12);
    assert.equal(head.toString('latin1', 0, 4), 'RIFF', name);
    assert.equal(head.toString('latin1', 8, 12), 'WEBP', name);
    const { size } = statSync(file);
    assert.ok(size <= MAX_BYTES, `${name} is ${size} bytes`);
    total += size;
  }
  assert.ok(total <= MAX_TOTAL_BYTES, `all together ${total} bytes`);
});

test('the question asks only for pictures that exist', () => {
  const code = readFileSync(path.join(SERVER, 'js', 'first-run/usage-ask-picture.js'), 'utf8');
  for (const shape of ['tall', 'edge', 'wide']) {
    assert.match(code, new RegExp(`'${shape}'`), shape);
    assert.ok(names.includes(`dash-${shape}`), shape);
  }
  assert.ok(names.includes('dash-phone'));
  const starters = code.match(/STARTERS = Object\.freeze\(\[([^\]]+)\]/)[1].match(/[a-z]+/g);
  for (const name of starters) assert.ok(names.includes(`widget-${name}`), name);
  for (const [, name] of code.matchAll(/pic\('([a-z-]+)'/g)) assert.ok(names.includes(name), name);
  for (const [, name] of code.matchAll(/'(desk[a-z-]*)'/g)) assert.ok(names.includes(name), name);
});

// Seen 7 Nov 2026: decoded late, the pictures popped in over empty screens as the splash lifted.
test('a picture comes with its screen: decoded with the frame, and faded in if it arrives late', () => {
  const { document } = makeDom();
  const made = [];
  const create = document.createElement;
  document.createElement = (tag) => {
    const node = create(tag);
    if (tag === 'img') made.push(node);
    return node;
  };
  const window = {};
  vm.runInNewContext(readFileSync(path.join(SERVER, 'js', 'first-run/usage-ask-picture.js'), 'utf8'), { document, window });
  window.UsageAskPicture.create({ onTap() {}, nameOf: () => '', tapLabel: () => '' });
  assert.ok(made.length > 0);
  for (const img of made) {
    assert.equal(img.decoding, 'sync');
    assert.equal(img.classList.contains('is-in'), false);
    img._handlers.load.forEach((run) => run());
    assert.equal(img.classList.contains('is-in'), true);
  }
  const css = readFileSync(path.join(SERVER, 'components', 'UsageAsk', 'UsageAsk.css'), 'utf8');
  assert.match(css, /.ua-pic {[^}]*opacity: 0;[^}]*transition: opacity/);
  assert.match(css, /.ua-pic.is-in { opacity: 1; }/);
  assert.ok(css.indexOf('.ua-pic.is-in') < css.indexOf('.ua-layer > .ua-w {'), 'a widget picture still waits for its turn');
});

test('a starter layout shows only pictures that exist, and every one made is shown', () => {
  const code = readFileSync(path.join(SERVER, 'js', 'first-run/usage-ask-picture.js'), 'utf8');
  const list = (name) => code.match(new RegExp(name + ' = Object\\.freeze\\(\\[([^\\]]+)\\]'))[1].match(/[a-z-]+/g);
  assert.deepEqual(list('PRESETS'), PRESET_PICTURES);
  assert.deepEqual(list('PRESET_SHAPES'), PRESET_SHAPES.map(([shape]) => shape));
  assert.deepEqual(list('WIDGET_PICTURES'), [...WIDGETS, ...PRESET_WIDGETS].map(([name]) => name));
  // Every desktop widget a layout places has its picture, so no layout draws an empty desktop.
  const starter = createRequire(import.meta.url)('../../packages/core/src/starter-presets.js');
  const everything = { can: { fanControl: true }, found: ['watts', 'discord', 'code'] };
  const facts = [everything, { can: {}, found: [] }, { can: {}, found: ['watts'] }, { can: { fanControl: true }, found: ['watts'] }];
  for (const id of starter.IDS) {
    for (const f of facts) assert.ok(['essentials', ...PRESET_PICTURES].includes(starter.resolve(id, f).picture), `${id}: a picture for every PC`);
    for (const widget of starter.PRESETS[id].desk) assert.ok(names.includes(`widget-${widget}`), `${id}: ${widget}`);
  }
});

test('the picture starts from the same widgets the plan places', () => {
  const plan = readFileSync(path.join(SERVER, 'js', 'first-run/usage-ask-plan.js'), 'utf8');
  const picture = readFileSync(path.join(SERVER, 'js', 'first-run/usage-ask-picture.js'), 'utf8');
  const list = (code) => code.match(/STARTERS = Object\.freeze\(\[([^\]]+)\]/)[1].match(/[a-z]+/g);
  assert.deepEqual(list(picture), list(plan));
});

// Seen 29 Nov 2026 in the Mac app: the first question drew a Windows taskbar and window buttons.
test('a Mac is shown a Mac desktop, also when the system is known only after the first drawing', () => {
  const { document } = makeDom();
  const window = {
    XenonMenuMap: { layout: () => ({ ratio: 16 / 9, screens: [{ left: 0, top: 0, width: 100, height: 100, w: 16, h: 9 }] }) },
  };
  vm.runInNewContext(readFileSync(path.join(SERVER, 'js', 'first-run/usage-ask-picture.js'), 'utf8'), { document, window });
  const picture = window.UsageAskPicture.create({ onTap() {}, nameOf: () => 'Built-in Retina Display', tapLabel: () => '' });
  picture.draw([{ id: 'one', width: 1512, height: 982 }]);
  const wall = () => picture.node.querySelector('.ua-desk img').src;
  assert.match(wall(), /\/desk\.webp$/, 'not known yet: the ordinary desktop');
  window.XenonPlatform = 'darwin';
  picture.paint({ shows: ['widgets'], chosen: 'one', movable: true });
  assert.match(wall(), /\/desk-mac\.webp$/);
  picture.draw([{ id: 'one', width: 1512, height: 982 }]);
  assert.match(wall(), /\/desk-mac\.webp$/, 'drawn again, still the Mac one');
  window.XenonPlatform = 'linux';
  picture.paint({ shows: ['widgets'], chosen: 'one', movable: true });
  assert.match(wall(), /\/desk\.webp$/);
});
