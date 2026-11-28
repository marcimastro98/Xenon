// server/desktop-glass: what a widget page on the desktop draws its glass from (the wallpaper
// Windows shows on its monitor), and js/layers/layer-glass.js, which lays that picture where
// Windows does. Every value here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { answer, hexOf, coveredBy, COVER_SHARE } = require('../desktop-glass/glass.js');
const { createPictures, imageType, MAX_BYTES } = require('../desktop-glass/picture.js');
const { createGlass, createPicture } = require('../desktop-glass/routes.js');
const { createWindowsReader } = require('../desktop-glass/windows.js');
const { pickReader } = require('../desktop-glass/index.js');
const { REMOTE_DENY } = require('../paired/refused-paths.js');
const LayerGlass = require('../js/layers/layer-glass.js');
const LayerPage = require('../layers/layer-page.js');

const SCREENS = [
  { key: 'main', primary: true, x: 0, y: 0, width: 2560, height: 1440 },
  { key: 'side', primary: false, x: 2560, y: 200, width: 1920, height: 1080 },
];
const reading = (over = {}) => ({
  ok: true,
  monitors: [
    { rect: [0, 0, 2560, 1440], work: [0, 0, 2560, 1392], file: 'pic-a.jpg' },
    { rect: [2560, 200, 4480, 1280], work: [2560, 248, 4480, 1280], file: 'pic-b.jpg' },
  ],
  position: 'fill', color: 0x00332211, transparency: true, over: [],
  ...over,
});
const ask = (r, key, extra = {}) => answer({ reading: r, monitors: SCREENS, key, pictureOf: (f) => 'pic:' + f, ...extra });

test('the main screen gets its own picture, placed from the window, which covers the work area', () => {
  const { glass } = ask(reading(), '');
  assert.equal(glass.picture, 'pic:pic-a.jpg');
  assert.equal(glass.color, '#112233');
  assert.equal(glass.position, 'fill');
  assert.deepEqual(glass.monitor, [0, 0, 2560, 1440]);
  assert.deepEqual(glass.desktop, [0, 0, 4480, 1440]);
});

test('a taskbar on top moves the monitor up from the window', () => {
  const { glass } = ask(reading(), 'side');
  assert.equal(glass.picture, 'pic:pic-b.jpg');
  assert.deepEqual(glass.monitor, [0, -48, 1920, 1080]);
  assert.deepEqual(glass.desktop, [-2560, -248, 4480, 1440]);
});

test('a screen the shell reports at another scale is found by its centre', () => {
  const r = reading({ monitors: [{ rect: [0, 0, 3840, 2160], work: null, file: 'pic-a.jpg' }] });
  const { glass } = ask(r, 'main');
  assert.deepEqual(glass.monitor, [0, 0, 3840, 2160]);
});

test('no glass, and a reason, when it would not be true', () => {
  assert.deepEqual(ask(reading({ transparency: false }), ''), { glass: null, why: 'transparency_off' });
  assert.deepEqual(ask({ ok: false, error: 'unsupported' }, ''), { glass: null, why: 'unsupported' });
  assert.deepEqual(ask({ ok: false, error: 'timeout' }, ''), { glass: null, why: 'unread' });
  assert.deepEqual(ask(null, ''), { glass: null, why: 'unread' });
  assert.deepEqual(ask(reading(), 'gone'), { glass: null, why: 'unknown_screen' });
  // A live wallpaper (or Xenon's own scene) over most of the monitor: the picture is not what shows.
  assert.deepEqual(ask(reading({ over: [[0, 0, 2560, 1440]] }), ''), { glass: null, why: 'covered' });
});

test('a window over less than half the monitor leaves the glass', () => {
  const rect = [0, 0, 1000, 1000];
  assert.equal(coveredBy(rect, [[0, 0, 1000, 499]]), false);
  assert.equal(coveredBy(rect, [[0, 0, 1000, 1000 * COVER_SHARE]]), true);
  assert.equal(coveredBy(rect, [[5000, 0, 6000, 1000]]), false);
  assert.equal(coveredBy(rect, null), false);
});

test('a moved picture falls back to the copy Windows keeps, only when every monitor shows one picture', () => {
  const one = reading({ monitors: reading().monitors.map((m) => ({ ...m, file: 'same.jpg' })) });
  assert.equal(ask(one, '', { shownCopy: 'copy', exists: (f) => f === 'copy' }).glass.picture, 'pic:copy');
  assert.equal(ask(reading(), '', { shownCopy: 'copy', exists: (f) => f === 'copy' }).glass.picture, '');
  // A solid colour desktop: the glass is that colour.
  assert.equal(ask(reading({ monitors: reading().monitors.map((m) => ({ ...m, file: '' })) }), '').glass.picture, '');
});

test('colours and positions read as Windows writes them', () => {
  assert.equal(hexOf(0x00ff8000), '#0080ff');
  assert.equal(hexOf(0), '#000000');
  assert.equal(ask(reading({ position: 'weird' }), '').glass.position, 'fill');
  assert.equal(ask(reading({ position: 'span' }), '').glass.position, 'span');
});

test('only a real image is ever sent, by its first bytes', () => {
  const pad = (b) => Buffer.concat([Buffer.from(b), Buffer.alloc(16)]);
  assert.equal(imageType(pad([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(imageType(pad([0x89, 0x50, 0x4e, 0x47])), 'image/png');
  assert.equal(imageType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])), 'image/webp');
  assert.equal(imageType(pad(Buffer.from('GIF89a'))), 'image/gif');
  assert.equal(imageType(pad(Buffer.from('BM'))), 'image/bmp');
  assert.equal(imageType(pad(Buffer.from('<html>'))), '');
  assert.equal(imageType(Buffer.from([0xff])), '');
});

function fakeFiles(files) {
  const stat = async (f) => {
    if (!(f in files)) throw new Error('ENOENT');
    const v = files[f];
    return { isFile: () => v.file !== false, size: v.size ?? v.bytes.length, mtimeMs: 1 };
  };
  const open = async (f) => ({
    read: async (buf, off, len) => ({ bytesRead: Buffer.from(files[f].bytes).copy(buf, off, 0, len) }),
    close: async () => {},
  });
  const stream = (f) => { const s = new PassThrough(); s.end(Buffer.from(files[f].bytes)); return s; };
  return { stat, open, stream };
}

function fakeRes() {
  const res = new PassThrough();
  res.head = null;
  res.writeHead = (code, headers) => { res.head = { code, headers }; };
  return res;
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0, ...new Array(20).fill(7)];

test('pictures are known by token only, missing or oversized files are not', async () => {
  const pictures = createPictures(fakeFiles({
    'a.jpg': { bytes: JPEG }, 'big.jpg': { bytes: JPEG, size: MAX_BYTES + 1 }, 'dir': { bytes: [], file: false },
  }));
  const tokens = await pictures.register(['a.jpg', 'big.jpg', 'dir', 'gone.jpg', '']);
  assert.deepEqual([...tokens.keys()], ['a.jpg']);
  assert.match(tokens.get('a.jpg'), /^[0-9a-f]{24}$/);
  assert.equal((await pictures.register(['a.jpg'])).get('a.jpg'), tokens.get('a.jpg'), 'the same file keeps its token');
});

test('a picture is served whole, cached by its token, and refused when it is not an image', async () => {
  const pictures = createPictures(fakeFiles({ 'a.jpg': { bytes: JPEG }, 'page.jpg': { bytes: [...Buffer.from('<html><body>'), 0, 0, 0, 0] } }));
  const tokens = await pictures.register(['a.jpg', 'page.jpg']);
  let res = fakeRes();
  await pictures.serve(tokens.get('a.jpg'), { headers: {} }, res);
  assert.equal(res.head.code, 200);
  assert.equal(res.head.headers['Content-Type'], 'image/jpeg');
  assert.match(res.head.headers['Cache-Control'], /^private/);
  const etag = res.head.headers.ETag;
  res = fakeRes();
  await pictures.serve(tokens.get('a.jpg'), { headers: { 'if-none-match': etag } }, res);
  assert.equal(res.head.code, 304);
  res = fakeRes();
  await pictures.serve(tokens.get('page.jpg'), { headers: {} }, res);
  assert.equal(res.head.code, 415);
  res = fakeRes();
  await pictures.serve('0'.repeat(24), { headers: {} }, res);
  assert.equal(res.head.code, 404);
});

const ctx = (query, isRemote = false) => {
  const out = {};
  return { out, c: { json: (d) => { out.json = d; }, urlObj: new URL('http://127.0.0.1/x?' + query), isRemote } };
};
const routeDeps = { layersHost: { monitors: () => SCREENS } };

test('the wallpaper is the PC\'s: a paired device is refused at the gate and at the route', async () => {
  assert.ok(REMOTE_DENY.has('/api/desktop-glass'));
  assert.ok(REMOTE_DENY.has('/api/desktop-glass/picture'));
  const glass = createGlass({ read: { read: async () => reading(), shownCopy: () => '' }, pictures: createPictures(fakeFiles({})) });
  const picture = createPicture({ pictures: createPictures(fakeFiles({})) });
  for (const [handler, query] of [[glass, 'screen='], [picture, 't=' + 'a'.repeat(24)]]) {
    const res = fakeRes();
    const { out, c } = ctx(query, true);
    await handler({ headers: {} }, res, c, routeDeps);
    assert.equal(res.head.code, 403);
    assert.equal(out.json, undefined);
  }
});

test('the answer names pictures by token, never by path', async () => {
  const pictures = createPictures(fakeFiles({ 'pic-a.jpg': { bytes: JPEG }, 'pic-b.jpg': { bytes: JPEG } }));
  const glass = createGlass({ read: { read: async () => reading(), shownCopy: () => '' }, pictures });
  const { out, c } = ctx('screen=side');
  await glass({ headers: {} }, fakeRes(), c, routeDeps);
  assert.equal(out.json.ok, true);
  assert.match(out.json.glass.picture, /^\/api\/desktop-glass\/picture\?t=[0-9a-f]{24}$/);
  assert.doesNotMatch(JSON.stringify(out.json), /pic-b/);
  const bad = ctx('screen=' + encodeURIComponent('\u0000'));
  await glass({ headers: {} }, fakeRes(), bad.c, routeDeps);
  assert.deepEqual(bad.out.json, { ok: false, error: 'bad_screen' });
  const res = fakeRes();
  await createPicture({ pictures })({ headers: {} }, res, ctx('t=../../x').c, routeDeps);
  assert.equal(res.head.code, 404);
});

function fakeWorker(reply) {
  const w = new EventEmitter();
  w.unref = () => {};
  w.terminate = async () => { w.ended = true; };
  if (reply) setImmediate(() => w.emit('message', reply));
  return w;
}

test('the reader shares one read between pages, keeps it a while, and gives up on a stuck thread', async () => {
  let made = 0;
  let clock = 0;
  const reader = createWindowsReader({ make: () => { made += 1; return fakeWorker({ ok: true, n: made }); }, now: () => clock });
  const [a, b] = await Promise.all([reader.read(), reader.read()]);
  assert.equal(made, 1);
  assert.equal(a, b);
  clock = 10_000;
  assert.equal((await reader.read()).n, 1);
  clock = 30_000;
  assert.equal((await reader.read()).n, 2);
  const stuck = createWindowsReader({ make: () => fakeWorker(null), timeoutMs: 10 });
  assert.deepEqual(await stuck.read(), { ok: false, error: 'timeout' });
  const dead = createWindowsReader({ make: () => { const w = fakeWorker(null); setImmediate(() => w.emit('exit', 1)); return w; } });
  assert.deepEqual(await dead.read(), { ok: false, error: 'read_failed' });
});

test('macOS and Linux have no reader yet: the widgets keep their sheet', async () => {
  for (const os of ['darwin', 'linux']) {
    const r = pickReader(os);
    assert.deepEqual(await r.read(), { ok: false, error: 'unsupported' });
    assert.equal(r.shownCopy(), '');
  }
});

test('the page lays the picture where Windows does', () => {
  const g = { monitor: [0, -48, 1000, 500], desktop: [-500, -48, 2000, 500] };
  const at = (position, w, h) => LayerGlass.placement({ ...g, position }, w, h);
  assert.deepEqual(at('fill', 500, 500), { rect: [0, -250, 1000, 1000], tile: false });
  assert.deepEqual(at('fit', 500, 500), { rect: [250, 0, 500, 500], tile: false });
  assert.deepEqual(at('stretch', 10, 10), { rect: [0, 0, 1000, 500], tile: false });
  assert.deepEqual(at('center', 200, 100), { rect: [400, 200, 200, 100], tile: false });
  assert.deepEqual(at('tile', 64, 32), { rect: [0, 0, 64, 32], tile: true });
  // Span lays one picture over every monitor: this one starts 500px into it.
  assert.deepEqual(at('span', 2000, 500), { rect: [-500, 0, 2000, 500], tile: false });
  assert.deepEqual(LayerGlass.cssBox(g, 2), { x: '0.00px', y: '-24.00px', w: '500.00px', h: '250.00px' });
});

test('only a widget window on the desktop loads the glass', () => {
  const page = '<html><head></head><body></body></html>';
  const desktop = LayerPage.withGlass(page, 'desktop:');
  assert.ok(desktop.includes(LayerPage.GLASS.css + '\n</head>'));
  assert.ok(desktop.includes(LayerPage.GLASS.js + '\n</body>'));
  assert.equal(LayerPage.withGlass(page, 'overlay:'), page);
  assert.equal(LayerPage.withGlass(page, ''), page);
});
