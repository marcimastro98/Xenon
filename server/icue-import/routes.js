'use strict';
// Import an iCUE widget: the iCUE widgets of this PC, and one of them (or a `.icuewidget` file the
// user picked) turned into a Xenon package. Both only read: nothing is written here. The package
// comes back to the dashboard, which shows what will not work and installs it through
// /sdk/install, the one door every widget package goes through (validated again there, grants
// never issued, recorded as an import so it can never be shared as the user's own).

const fs = require('node:fs');
const path = require('node:path');
const { readBody } = require('../http/read-body.js');
const sdkWidgets = require('../sdk-widgets.js');
const { convertIcueWidget } = require('./convert.js');
const { readZip } = require('./zip-read.js');
const { findWidgets, describe, readWidget, shippedShared } = require('./sources.js');

const BRIDGE = path.join(__dirname, '..', 'sdk-example', 'icue-bridge.js');
const NET = path.join(__dirname, '..', 'sdk-example', 'icue-net.js');
const KIT = path.join(__dirname, '..', 'sdk-example', 'icue-kit.js');
const PLUGIN_FILES = ['media', 'fps', 'notifications', 'link', 'filesystem', 'storage', 'reader'];   // sdk-example/icue-<name>.js

async function readPlugins() {
  const out = {};
  for (const f of PLUGIN_FILES) out[f] = await fs.promises.readFile(path.join(__dirname, '..', 'sdk-example', `icue-${f}.js`));
  return out;
}
const FONTS_DIR = path.join(__dirname, '..', 'assets', 'fonts', 'icue');
const ZIP_MAX = 8 * 1024 * 1024;
const BODY_MAX = Math.ceil(ZIP_MAX / 3) * 4 + 4096;   // the zip as base64 in a small JSON

async function readFonts() {
  const names = (await fs.promises.readdir(FONTS_DIR)).filter((f) => f.endsWith('.woff2'));
  return new Map(await Promise.all(names.map(async (f) => /** @type {[string, Buffer]} */
    ([f, await fs.promises.readFile(path.join(FONTS_DIR, f))]))));
}

// A zip may hold the widget at its root or inside one folder.
function atRoot(files) {
  if (files.some((f) => f.path === 'manifest.json')) return files;
  const tops = new Set(files.map((f) => f.path.split('/')[0]));
  if (tops.size !== 1) return files;
  const top = `${[...tops][0]}/`;
  return files.filter((f) => f.path.startsWith(top)).map((f) => ({ path: f.path.slice(top.length), bytes: f.bytes }));
}

/**
 * @param {{ id?: unknown, zip?: unknown }} body
 * @returns {Promise<{ ok: true, files: { path: string, bytes: Buffer }[], shared: { path: string, bytes: Buffer }[] }
 *   | { ok: false, error: string }>}
 */
async function widgetFrom(body) {
  if (typeof body.id === 'string') return readWidget(body.id);
  if (typeof body.zip !== 'string') return { ok: false, error: 'bad_request' };
  const buf = Buffer.from(body.zip, 'base64');
  if (buf.length > ZIP_MAX) return { ok: false, error: 'too_large' };
  const zip = readZip(buf);
  if (zip.ok === false) return { ok: false, error: zip.error };
  return { ok: true, files: atRoot(zip.files), shared: await shippedShared() };
}

async function listWidgets(_req, _res, { json, err500 }) {
  try {
    const found = await findWidgets();
    json({ ok: true, widgets: await Promise.all(found.map(describe)) });
  } catch (e) { err500(e.message); }
}

async function convert(req, _res, { json, err500 }) {
  let body;
  try { body = JSON.parse(await readBody(req, BODY_MAX) || '{}'); } catch { body = null; }
  if (!body || typeof body !== 'object') { json({ ok: false, error: 'bad_request' }); return; }
  try {
    const src = await widgetFrom(body);
    if (!src.ok) { json(src); return; }
    const out = convertIcueWidget({
      files: src.files, shared: src.shared, fonts: await readFonts(), bridge: await fs.promises.readFile(BRIDGE), net: await fs.promises.readFile(NET),
      kit: await fs.promises.readFile(KIT), plugins: await readPlugins(),
    });
    if (!out.ok) { json({ ok: false, error: out.reason }); return; }
    const payload = { id: out.id, files: out.files };
    // Checked here as /sdk/install will, so a package that cannot install says why before review.
    const v = sdkWidgets.validateWidgetPayload(payload);
    if (!v.ok) { json({ ok: false, error: 'not_installable', reason: v.reason }); return; }
    const m = v.manifest;
    json({ ok: true, id: out.id, name: m.name, author: m.author || '', streams: m.streams, actions: m.actions, hosts: m.hosts, files: m.files,
      report: out.report, payload });
  } catch (e) { err500(e.message); }
}

module.exports = {
  routes: { 'GET /sdk/icue/widgets': listWidgets, 'POST /sdk/icue/convert': convert },
};
