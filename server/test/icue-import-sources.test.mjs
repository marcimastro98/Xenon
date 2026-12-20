// The iCUE import's inputs and its two routes: a `.icuewidget` read as a zip (and refused when it
// is crafted), the widgets found in iCUE's folders of a made-up PC, and the conversion route
// answering with a package /sdk/install accepts. Every widget here is invented for the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const require = createRequire(import.meta.url);
const { readZip } = require('../icue-import/zip-read.js');
const { findWidgets, describe, readWidget } = require('../icue-import/sources.js');
const { routes } = require('../icue-import/routes.js');
const { validateWidgetPayload } = require('../sdk-widgets.js');

const MANIFEST = {
  id: 'com.example.gauge', name: 'Gauge', author: 'Example', version: '1.2.0', description: 'A gauge',
  preview_icon: 'resources/icon.svg', required_plugins: ['widgetbuilder.sensorsdataprovider:1.0'],
  supported_devices: [{ type: 'dashboard_lcd' }],
};
const PAGE = `<!DOCTYPE html><html><head><title>Gauge</title>
<meta name="x-icue-property" content="showUnits" data-label="Units" data-type="switch" data-default="true">
<link rel="stylesheet" href="../common/tools/shared.css"></head>
<body><div id="v"></div><script>document.getElementById('v').textContent = String(showUnits);</script></body></html>`;
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>';

// A zip as Corsair's tool writes one: local headers, a central directory, the end record.
function makeZip(entries, { deflate = true } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, flags = 0 } of entries) {
    const raw = Buffer.from(data);
    const packed = deflate ? zlib.deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(flags, 6); local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(flags, 8); central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, packed);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const WIDGET_ENTRIES = [
  { name: 'manifest.json', data: JSON.stringify(MANIFEST) },
  { name: 'index.html', data: PAGE },
  { name: 'resources/icon.svg', data: ICON },
];

function writeTree(root, files) {
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), data);
  }
}

// A PC with iCUE: one widget the user added and the shipped folder with its `common`.
function fakePc() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'icue-import-'));
  const env = { APPDATA: path.join(root, 'appdata'), ProgramFiles: path.join(root, 'pf') };
  const yours = path.join(env.APPDATA, 'Corsair', 'CUE5', 'html_widgets', 'com', 'example', 'gauge');
  writeTree(yours, Object.fromEntries(WIDGET_ENTRIES.map((e) => [e.name, e.data])));
  const shipped = path.join(env.ProgramFiles, 'Corsair', 'Corsair iCUE5 Software', 'widgets', 'com', 'corsair');
  writeTree(path.join(shipped, 'clock'), {
    'manifest.json': JSON.stringify({ id: 'com.corsair.clock', name: 'Clock', author: 'Corsair Team' }),
    'index.html': '<!DOCTYPE html><html><head></head><body></body></html>',
  });
  writeTree(path.join(shipped, 'common'), { 'tools/shared.css': 'body{margin:0}', 'tools/unused.css': '' });
  return { root, env };
}

test('a .icuewidget zip gives back its files, deflated or stored', () => {
  for (const deflate of [true, false]) {
    const res = readZip(makeZip(WIDGET_ENTRIES, { deflate }));
    assert.equal(res.ok, true);
    assert.deepEqual(res.files.map((f) => f.path), ['manifest.json', 'index.html', 'resources/icon.svg']);
    assert.equal(res.files[1].bytes.toString('utf8'), PAGE);
  }
});

test('a crafted zip is refused: a path leaving the archive, encryption, a lie about sizes, garbage', () => {
  assert.equal(readZip(makeZip([{ name: '../evil.js', data: 'x' }])).error, 'bad_path');
  assert.equal(readZip(makeZip([{ name: '/etc/evil', data: 'x' }])).error, 'bad_path');
  assert.equal(readZip(makeZip([{ name: 'C:/evil', data: 'x' }])).error, 'bad_path');
  assert.equal(readZip(makeZip([{ name: 'a.js', data: 'x', flags: 1 }])).error, 'encrypted');
  const lying = makeZip([{ name: 'a.js', data: 'x'.repeat(1000) }]);
  const central = lying.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  lying.writeUInt32LE(10, central + 24);   // declares 10 bytes, inflates to 1000
  assert.equal(readZip(lying).error, 'bad_zip');
  const huge = makeZip([{ name: 'a.js', data: 'x' }]);
  huge.writeUInt32LE(64 * 1024 * 1024, huge.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
  assert.equal(readZip(huge).error, 'too_large');
  assert.equal(readZip(Buffer.from('not a zip at all, just text')).error, 'bad_zip');
  assert.equal(readZip(Buffer.alloc(0)).ok, false);
});

test("the iCUE widgets of this PC are found in both places, named by id with no folder on the wire", async () => {
  const { root, env } = fakePc();
  try {
    const found = await findWidgets(env);
    assert.deepEqual(found.map((w) => [w.id, w.kind]), [['com.example.gauge', 'yours'], ['com.corsair.clock', 'builtin']]);
    const listed = await describe(found[0]);
    assert.equal(listed.name, 'Gauge');
    assert.match(listed.icon, /^data:image\/svg\+xml;base64,/);
    assert.equal(JSON.stringify(listed).includes(root), false);
    assert.deepEqual(await findWidgets({}), [], 'no iCUE, no widgets');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('reading a widget brings the shipped common folder, and an unknown or path-like id is refused', async () => {
  const { root, env } = fakePc();
  try {
    const res = await readWidget('com.example.gauge', env);
    assert.equal(res.ok, true);
    assert.deepEqual(res.files.map((f) => f.path).sort(), ['index.html', 'manifest.json', 'resources/icon.svg']);
    assert.deepEqual(res.shared.map((f) => f.path).sort(), ['tools/shared.css', 'tools/unused.css']);
    assert.equal((await readWidget('com.example.none', env)).error, 'not_found');
    assert.equal((await readWidget('../../etc', env)).error, 'bad_id');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

function call(handler, method, body) {
  const req = Object.assign(new (require('node:events').EventEmitter)(), { method });
  let answer;
  const done = handler(req, {}, { json: (v) => { answer = v; }, err500: (m) => { answer = { err500: m }; } });
  if (body !== undefined) { req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end'); }
  return done.then(() => answer);
}

test('the convert route turns a picked .icuewidget into a package /sdk/install accepts', async () => {
  const zip = makeZip(WIDGET_ENTRIES.map((e) => ({ ...e, name: `gauge/${e.name}` })));
  const out = await call(routes['POST /sdk/icue/convert'], 'POST', { zip: zip.toString('base64') });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(out.id, 'icue-com-example-gauge');
  assert.deepEqual(out.streams, ['sensors', 'system']);
  assert.equal(validateWidgetPayload(out.payload).ok, true);
  const paths = out.payload.files.map((f) => f.path);
  assert.ok(paths.includes('xenon-icue/bridge.js') && paths.includes('xenon-icue/env.js'));
  assert.deepEqual(out.report.outside, ['../common/tools/shared.css'], 'a picked file has no iCUE common folder');
});

test('the convert route says why it cannot convert', async () => {
  const handler = routes['POST /sdk/icue/convert'];
  assert.equal((await call(handler, 'POST', { zip: Buffer.from('nope').toString('base64') })).error, 'bad_zip');
  const noManifest = makeZip([{ name: 'index.html', data: PAGE }]);
  assert.equal((await call(handler, 'POST', { zip: noManifest.toString('base64') })).error, 'bad_manifest');
  assert.equal((await call(handler, 'POST', { nothing: true })).error, 'bad_request');
  assert.equal((await call(handler, 'POST', { id: '../x' })).error, 'bad_id');
});
