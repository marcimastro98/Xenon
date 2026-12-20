'use strict';
// The pictures and videos a person picked for a Store widget's `media` options: one file per
// option, in DATA_DIR/widget-media/<package>/, outside the package's folder so an update never
// touches them and an export never ships them. The widget reads one through its own asset
// address (MEDIA_PREFIX below), so it loads on every screen the widget loads on, a paired
// phone included, under the same CSP as its other files.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DATA_DIR } = require('../engine/paths.js');
const { BACKGROUND_MIME_BY_EXT } = require('../http/upload-limits.js');

const MEDIA_DIR = path.join(DATA_DIR, 'widget-media');
// The folder name a widget's address uses; package-assets.js refuses it for package files.
const MEDIA_FOLDER = '__xenon-media';
const PACKAGE_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const OPTION_RE = /^[a-z][a-zA-Z0-9_-]{0,31}$/;
// <option>.<8 hex>.<width>x<height>.<ext>: the size lets a widget lay it out before it loads.
const NAME_RE = /^([a-z][a-zA-Z0-9_-]{0,31})\.([a-f0-9]{8})\.(\d{1,5})x(\d{1,5})\.(jpe?g|png|webp|gif|webm|mp4)$/;
const SIDE_MAX = 16384;

const isPackage = (id) => typeof id === 'string' && PACKAGE_RE.test(id);
const isOption = (id) => typeof id === 'string' && OPTION_RE.test(id);

/** @param {unknown} name @returns {{ option: string, width: number, height: number, ext: string } | null} */
function parseName(name) {
  const m = typeof name === 'string' ? NAME_RE.exec(name) : null;
  if (!m) return null;
  const width = Number(m[3]);
  const height = Number(m[4]);
  if (width < 1 || height < 1 || width > SIDE_MAX || height > SIDE_MAX) return null;
  return { option: m[1], width, height, ext: `.${m[5]}` };
}

const mimeOf = (name) => BACKGROUND_MIME_BY_EXT.get(path.extname(name).toLowerCase()) || null;

// The file a widget's asset path names, or null: `rest` is the path after the package id.
function fileOf(pkgId, rest) {
  if (!isPackage(pkgId) || typeof rest !== 'string' || !rest.startsWith(`${MEDIA_FOLDER}/`)) return null;
  const name = rest.slice(MEDIA_FOLDER.length + 1);
  if (!parseName(name)) return null;
  return path.join(MEDIA_DIR, pkgId, name);
}


/**
 * Keeps the bytes as this option's file and removes the one it replaces.
 * @param {string} pkgId @param {string} optionId @param {Buffer} bytes
 * @param {string} ext with its dot @param {number} width @param {number} height
 */
async function save(pkgId, optionId, bytes, ext, width, height) {
  if (!isPackage(pkgId) || !isOption(optionId)) throw new Error('bad_option');
  const name = `${optionId}.${crypto.randomBytes(4).toString('hex')}.${width}x${height}${ext}`;
  if (!parseName(name)) throw new Error('bad_media');
  const dir = path.join(MEDIA_DIR, pkgId);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, name), bytes);
  return name;
}

const pathOf = (pkgId, name) => (isPackage(pkgId) && parseName(name) ? path.join(MEDIA_DIR, pkgId, name) : null);

// Whether the file is kept: a value naming one that is not would give the widget a dead address.
async function exists(pkgId, name) {
  const abs = pathOf(pkgId, name);
  return !!abs && fs.promises.stat(abs).then((s) => s.isFile(), () => false);
}

// One file, the one a change replaced or cleared. Only that one: another option's upload may
// be on its way (saved, not yet set), and must not be swept with it.
async function drop(pkgId, name) {
  const abs = pathOf(pkgId, name);
  if (abs) await fs.promises.rm(abs, { force: true });
}

// The widget is gone: all of its picked files.
async function dropPackage(pkgId) {
  if (isPackage(pkgId)) await fs.promises.rm(path.join(MEDIA_DIR, pkgId), { recursive: true, force: true });
}

module.exports = { MEDIA_DIR, MEDIA_FOLDER, parseName, fileOf, mimeOf, save, exists, drop, dropPackage, isPackage, isOption };
