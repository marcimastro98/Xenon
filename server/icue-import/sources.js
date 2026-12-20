'use strict';
// Where the iCUE widgets of this PC are, and their files. Two places: the widgets the user added to
// iCUE (unpacked under %APPDATA%\Corsair\CUE5\html_widgets) and the ones iCUE ships (its install
// folder's `widgets`). Found from the environment iCUE itself uses, so a machine without iCUE
// (any Mac or Linux box, a PC that never had it) simply has none. A widget is named on the wire
// by its iCUE id, never by a path: the caller sends an id back and the folder is found again here.
// Reads only, with bounds on depth, file count and size.

const fs = require('node:fs');
const path = require('node:path');
const { LIMITS } = require('./zip-read.js');

const MANIFEST = 'manifest.json';
const SHARED = 'common';
const MAX_DEPTH = 5;
const MAX_WIDGETS = 200;
const ICON_MAX = 64 * 1024;
const ICON_TYPES = Object.freeze({ '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' });
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

/** @param {NodeJS.ProcessEnv} env */
function roots(env) {
  const out = [];
  if (env.APPDATA) out.push({ kind: 'yours', dir: path.join(env.APPDATA, 'Corsair', 'CUE5', 'html_widgets') });
  if (env.ProgramFiles) {
    out.push({ kind: 'builtin', dir: path.join(env.ProgramFiles, 'Corsair', 'Corsair iCUE5 Software', 'widgets') });
  }
  return out;
}

async function readJson(file) {
  try { return JSON.parse(await fs.promises.readFile(file, 'utf8')); } catch { return null; }
}

// Every folder under `dir` that holds a manifest, `common` folders left out.
async function widgetDirs(dir, depth = 0, found = []) {
  if (depth > MAX_DEPTH || found.length >= MAX_WIDGETS) return found;
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return found; }
  if (entries.some((e) => e.isFile() && e.name === MANIFEST)) { found.push(dir); return found; }
  for (const e of entries) {
    if (e.isDirectory() && e.name !== SHARED) await widgetDirs(path.join(dir, e.name), depth + 1, found);
  }
  return found;
}

async function iconOf(dir, manifest) {
  const rel = typeof manifest.preview_icon === 'string' ? manifest.preview_icon : '';
  const type = ICON_TYPES[path.extname(rel).toLowerCase()];
  if (!type || rel.split(/[\\/]/).includes('..')) return '';
  try {
    const bytes = await fs.promises.readFile(path.join(dir, rel));
    return bytes.length <= ICON_MAX ? `data:${type};base64,${bytes.toString('base64')}` : '';
  } catch { return ''; }
}

/** @param {NodeJS.ProcessEnv} [env] */
async function findWidgets(env = process.env) {
  const out = [];
  for (const root of roots(env)) {
    for (const dir of await widgetDirs(root.dir)) {
      const m = await readJson(path.join(dir, MANIFEST));
      if (!m || typeof m.id !== 'string' || !ID_RE.test(m.id)) continue;
      if (out.some((w) => w.id === m.id)) continue;
      out.push({ id: m.id, kind: root.kind, dir, manifest: m });
    }
  }
  return out;
}

/** What the list on the wire says of a widget: no folder. */
async function describe(widget) {
  const m = widget.manifest;
  return {
    id: widget.id,
    kind: widget.kind,
    name: String(m.name || widget.id).slice(0, 60),
    author: String(m.author || '').slice(0, 60),
    description: String(m.description || '').slice(0, 200),
    icon: await iconOf(widget.dir, m),
  };
}

// The files of one folder, relative to it, with the same caps as a `.icuewidget`.
async function readFolder(dir) {
  const files = [];
  let total = 0;
  async function walk(rel, depth) {
    if (depth > MAX_DEPTH) return;
    const entries = await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true });
    for (const e of entries) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { await walk(child, depth + 1); continue; }
      if (!e.isFile()) continue;
      if (files.length >= LIMITS.entries) throw new Error('too_many_files');
      const bytes = await fs.promises.readFile(path.join(dir, child));
      total += bytes.length;
      if (bytes.length > LIMITS.entryBytes || total > LIMITS.totalBytes) throw new Error('too_large');
      files.push({ path: child, bytes });
    }
  }
  await walk('', 0);
  return files;
}

// iCUE resolves a page's `../common/` next to the widget's folder; the shipped one stands in when
// the widget's author folder has none.
async function sharedFor(widget, all) {
  const sibling = path.join(path.dirname(widget.dir), SHARED);
  const builtin = all.find((w) => w.kind === 'builtin');
  for (const dir of [sibling, builtin && path.join(path.dirname(builtin.dir), SHARED)]) {
    if (!dir) continue;
    try { return await readFolder(dir); } catch { /* not there: try the next */ }
  }
  return [];
}

/** iCUE's shipped `common` folder, for a picked `.icuewidget` that names it. @param {NodeJS.ProcessEnv} [env] */
async function shippedShared(env = process.env) {
  const all = await findWidgets(env);
  const builtin = all.find((w) => w.kind === 'builtin');
  if (!builtin) return [];
  try { return await readFolder(path.join(path.dirname(builtin.dir), SHARED)); } catch { return []; }
}

/**
 * @param {string} id @param {NodeJS.ProcessEnv} [env]
 * @returns {Promise<{ ok: true, files: { path: string, bytes: Buffer }[], shared: { path: string, bytes: Buffer }[] }
 *   | { ok: false, error: string }>}
 */
async function readWidget(id, env = process.env) {
  if (typeof id !== 'string' || !ID_RE.test(id)) return { ok: false, error: 'bad_id' };
  const all = await findWidgets(env);
  const widget = all.find((w) => w.id === id);
  if (!widget) return { ok: false, error: 'not_found' };
  try {
    return { ok: true, files: await readFolder(widget.dir), shared: await sharedFor(widget, all) };
  } catch (e) {
    return { ok: false, error: e instanceof Error && /^too_/.test(e.message) ? e.message : 'unreadable' };
  }
}

module.exports = { findWidgets, describe, readWidget, readFolder, shippedShared, roots };
