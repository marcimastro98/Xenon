// The pictures and videos picked for a Store widget's `media` options (server/widget-media/):
// the names kept, the address a widget reads one from, and the uploads refused before
// anything is written. The write itself is exercised on a throwaway server, not here: the
// store lives in the real DATA_DIR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WidgetMedia = require('../widget-media/store.js');
const { routes } = require('../widget-media/routes.js');
const { asWebm } = require('../widget-media/to-webm.js');
const { resolveAsset } = require('../widget-sdk/package-assets.js');
const Options = require('../widget-options/options.js');

test('a kept name says its option and size; anything else is refused', () => {
  assert.deepEqual(WidgetMedia.parseName('bg.0a1b2c3d.1920x1080.png'), { option: 'bg', width: 1920, height: 1080, ext: '.png' });
  for (const bad of ['bg.png', '../bg.0a1b2c3d.10x10.png', 'bg.0a1b2c3d.10x10.exe', 'bg.0a1b2c3d.0x10.png', 'Bg.0a1b2c3d.10x10.png', 'bg.0a1b2c3d.99999x10.png', 42]) {
    assert.equal(WidgetMedia.parseName(bad), null, String(bad));
  }
});

test("a widget's media address points into its own folder of picked files, never anywhere else", () => {
  const abs = WidgetMedia.fileOf('my-widget', '__xenon-media/bg.0a1b2c3d.640x360.webm');
  assert.equal(abs, path.join(WidgetMedia.MEDIA_DIR, 'my-widget', 'bg.0a1b2c3d.640x360.webm'));
  assert.equal(WidgetMedia.fileOf('my-widget', '__xenon-media/../../secrets.json'), null);
  assert.equal(WidgetMedia.fileOf('../x', '__xenon-media/bg.0a1b2c3d.640x360.webm'), null);
  assert.equal(WidgetMedia.fileOf('my-widget', 'index.html'), null);
});

test('a package can never ship a file in the folder the picked pictures are served from', () => {
  assert.equal(resolveAsset('/tmp/widgets', 'my-widget', '__xenon-media/bg.0a1b2c3d.640x360.png'), null);
  assert.ok(resolveAsset('/tmp/widgets', 'my-widget', 'media/bg.0a1b2c3d.640x360.png'), 'another folder is the package\'s own');
});

test('a media option takes only a file kept for it, of a kind it accepts', () => {
  const [opt] = Options.normalizeDeclared([{ id: 'bg', kind: 'media', label: 'Background', accept: ['image'] }]);
  assert.deepEqual(opt.accept, ['image']);
  const set = (value) => Options.applyChange([opt], {}, 'bg', value);
  assert.deepEqual(set('bg.0a1b2c3d.10x10.png'), { bg: 'bg.0a1b2c3d.10x10.png' });
  assert.deepEqual(set(''), { bg: '' });
  assert.equal(set('bg.0a1b2c3d.10x10.webm'), null, 'a video where only pictures are taken');
  assert.equal(set('other.0a1b2c3d.10x10.png'), null, "another option's file");
  assert.equal(set('https://example.com/a.png'), null);
  const [both] = Options.normalizeDeclared([{ id: 'bg', kind: 'media', label: 'B', accept: ['sound'] }]);
  assert.deepEqual(both.accept, ['image', 'video'], 'nothing it knows: both');
});

function call(query, { options = [{ id: 'bg', kind: 'media', accept: ['image'] }], body = '', type = 'multipart/form-data; boundary=X' } = {}) {
  const req = Readable.from([Buffer.from(body)]);
  req.headers = { 'content-type': type };
  const out = {};
  const res = { writeHead: (s) => { out.status = s; }, end: (b) => { out.body = b ? JSON.parse(b) : null; } };
  const engine = {
    sdkPackagesCached: async () => ({ packages: [{ id: 'my-widget', options }] }),
    widgetOptionsStore: { set: async () => { throw new Error('must not be reached'); } },
    transcodeMp4BackgroundToWebm: async () => { throw new Error('must not be reached'); },
  };
  return routes['POST /widget-options/media'](req, res, { json: (b) => { out.status = 200; out.body = b; }, urlObj: new URL(`http://127.0.0.1/widget-options/media?${query}`) }, engine).then(() => out);
}

const part = (name, type) => `--X\r\nContent-Disposition: form-data; name="media"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\nDATA\r\n--X--\r\n`;

test('an upload is refused, with nothing written, for an option that is not a media one, a missing size or a wrong file', async () => {
  assert.equal((await call('widget=my-widget&option=nope&w=10&h=10')).body.error, 'bad_option');
  assert.equal((await call('widget=my-widget&option=bg&w=10&h=10', { options: [{ id: 'bg', kind: 'text' }] })).body.error, 'bad_option');
  assert.equal((await call('widget=../x&option=bg&w=10&h=10')).body.error, 'bad_option');
  assert.equal((await call('widget=my-widget&option=bg&w=0&h=10')).body.error, 'bad_size');
  assert.equal((await call('widget=my-widget&option=bg&w=10&h=10', { body: part('clip.mp4', 'video/mp4') })).body.error, 'unsupported_type');
  assert.equal((await call('widget=my-widget&option=bg&w=10&h=10', { body: part('pic.png', 'image/jpeg') })).body.error, 'type_mismatch');
});

test('an MP4 kept as WebM is named with the size the conversion gives it', async () => {
  const fs = await import('node:fs');
  const calls = [];
  const name = await asWebm('my-widget', 'bg.0a1b2c3d.640x360.mp4', async (from, to) => { calls.push([path.basename(from), path.basename(to)]); });
  assert.equal(name, 'bg.0a1b2c3d.1920x1080.webm');
  assert.deepEqual(calls, [['bg.0a1b2c3d.640x360.mp4', 'bg.0a1b2c3d.1920x1080.webm']]);
  assert.equal(fs.existsSync(path.join(WidgetMedia.MEDIA_DIR, 'my-widget')), false, 'nothing written by the test');
  const kept = await asWebm('my-widget', 'bg.0a1b2c3d.640x360.mp4', async () => { throw new Error('no ffmpeg'); });
  assert.equal(kept, 'bg.0a1b2c3d.640x360.mp4', 'without ffmpeg the MP4 stays');
});
