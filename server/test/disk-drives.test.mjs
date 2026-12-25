// The disk tile before its map (js/disk-widget/capacity-and-advice.js): every drive once with its free
// space, under what the tile is doing or needs, so a new install's first page has no empty half.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';
import { makeDom } from './mini-dom.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SCRIPTS = ['wording', 'known', 'presentation', 'pieces', 'capacity-and-advice'].map((n) => read(`../js/disk-widget/${n}.js`));

const GB = 1024 ** 3;
const volume = (capacity, free) => ({ capacity: capacity * GB, free: free * GB, used: (capacity - free) * GB });

function tile(status, selRoot = null) {
  const { document, descendants } = makeDom();
  const ctx = { document, console, navigator: {}, setTimeout, clearTimeout, SERVER: '', t: (key) => key };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const src of SCRIPTS) vm.runInContext(src, ctx);
  Object.assign(ctx.DiskWidgetKnown.diskState, { status, selRoot, overview: null });
  const view = ctx.DiskWidgetCapacityAndAdvice({});
  const texts = (box, cls) => descendants(box).filter((n) => String(n.className).split(' ').includes(cls)).map((n) => n.textContent);
  const find = (box, cls) => descendants(box).find((n) => n.getAttribute?.('class') === cls);
  return { document, view, texts, find };
}

test('a folder and the drive it is on are one drive, named by the drive', () => {
  const mac = { drive: '/', label: 'Macintosh HD', fileSystem: 'apfs', volume: volume(926, 543) };
  const r = tile({ driveDetails: [{ path: '/', ...mac }], roots: [{ i: 0, path: '/Users/demo', ...mac }] }, 0);
  const box = r.view.renderWaiting({ on: true });
  assert.deepEqual(r.texts(box, 'diskw-drive-name'), ['Macintosh HD']);
  assert.deepEqual(r.texts(box, 'diskw-drive-free'), ['543 GB liberi su 926 GB']);

  const c = { drive: 'C:', label: 'System', volume: volume(500, 100) };
  const d = { drive: 'D:', label: 'Games', volume: volume(1000, 400) };
  const pc = tile({
    driveDetails: [{ path: 'C:\\', ...c }, { path: 'D:\\', ...d }],
    roots: [{ i: 0, path: 'C:\\Users\\demo', ...c }, { i: 1, path: 'C:\\Work', ...c }],
  }, 0);
  assert.deepEqual(pc.texts(pc.view.renderWaiting({ on: true }), 'diskw-drive-name'), ['System', 'Games']);
});

test('a drive only a folder knows is still listed, one with no size never is', () => {
  const r = tile({
    driveDetails: [{ path: 'E:\\', drive: 'E:', volume: null }],
    roots: [{ i: 0, path: '\\\\nas\\media', drive: '', volume: volume(4000, 900) }],
  }, 0);
  assert.deepEqual(r.texts(r.view.renderWaiting({ on: true }), 'diskw-drive-name'), ['media']);
});

test('it says it is learning the disk once a drive is chosen, and asks for one only when none is', () => {
  const says = (idx, selRoot) => {
    const r = tile({ driveDetails: [], roots: [] }, selRoot);
    return r.texts(r.view.renderWaiting(idx), 'diskw-state-card')[0];
  };
  assert.match(says({ on: true }, 0), /^Sto imparando il disco/);
  assert.match(says({ on: true, building: true, files: 12 }, 0), /^Sto imparando il disco/);
  assert.match(says({ on: true }, null), /^Tocca un disco/);
  assert.match(says({ on: false }, 0), /^Tocca un disco/, 'an index that is off never learns');
});

test('what is missing keeps its card, with the free space under it when a drive said it', () => {
  const r = tile({ driveDetails: [{ path: '/', drive: '/', label: 'Disk', volume: volume(100, 25) }], roots: [] });
  const hint = r.document.createElement('div');
  const box = r.view.renderBlocked(hint);
  assert.equal(box.children[0], hint);
  assert.deepEqual(r.texts(box, 'diskw-drive-ring'), ['75% usato']);
  assert.equal(r.find(box, 'is-used').getAttribute('stroke-dasharray'), '75 100', 'the ring draws what the words say');
  assert.equal(tile({ driveDetails: [], roots: [] }).view.renderBlocked(hint).children.length, 1, 'no empty box under the card');
  const widget = read('../js/disk-widget/disk-widget.js');
  for (const card of ['renderHelperHint()', 'renderFdaHint()', 'hint']) assert.ok(widget.includes(`mount.appendChild(renderBlocked(${card}));`), card);
});
