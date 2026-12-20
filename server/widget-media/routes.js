'use strict';
// A picture or video the person picks for a Store widget's `media` option (Store → Installed →
// Options): kept by store.js, then set as the option's value through the widget options
// store, so every copy of the widget is told as for any other option. A paired device may
// pick one too, as it may upload the dashboard's background. In CSRF_MUTATION_PATHS.

const path = require('node:path');
const fs = require('node:fs');
const { readBodyBuffer } = require('../http/read-body.js');
const { BACKGROUND_MAX_BYTES, BACKGROUND_MIME_BY_EXT } = require('../http/upload-limits.js');
const { parseMultipartBackground } = require('../http/multipart-upload.js');
const WidgetMedia = require('./store.js');
const { asWebm } = require('./to-webm.js');

const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const VIDEO_EXT = ['.webm', '.mp4'];

const fail = (res, status, error) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error }));
};

// The option the query names, when the installed package declares it as a media option.
async function mediaOption(urlObj, packages) {
  const pkgId = urlObj.searchParams.get('widget');
  const optionId = urlObj.searchParams.get('option');
  if (!WidgetMedia.isPackage(pkgId) || !WidgetMedia.isOption(optionId)) return null;
  const pkg = ((await packages()) || []).find((p) => p && p.id === pkgId);
  const opt = pkg && (pkg.options || []).find((o) => o.id === optionId && o.kind === 'media');
  return opt ? { pkgId, optionId, opt } : null;
}

// The size the picker measured: a widget lays the picture out with it before it loads.
function sideOf(urlObj, key) {
  const n = Number(urlObj.searchParams.get(key));
  return Number.isInteger(n) && n >= 1 && n <= 16384 ? n : null;
}

async function upload(req, res, { json, urlObj }, { sdkPackagesCached, widgetOptionsStore, transcodeMp4BackgroundToWebm }) {
  try {
    const packages = async () => (await sdkPackagesCached()).packages;
    const target = await mediaOption(urlObj, packages);
    if (!target) { fail(res, 400, 'bad_option'); return; }
    const width = sideOf(urlObj, 'w');
    const height = sideOf(urlObj, 'h');
    if (!width || !height) { fail(res, 400, 'bad_size'); return; }
    const file = parseMultipartBackground(req, await readBodyBuffer(req, BACKGROUND_MAX_BYTES), 'media');
    const ext = path.extname(file.originalName).toLowerCase();
    const takes = [...(target.opt.accept.includes('image') ? IMAGE_EXT : []), ...(target.opt.accept.includes('video') ? VIDEO_EXT : [])];
    if (!takes.includes(ext)) { fail(res, 400, 'unsupported_type'); return; }
    const expected = BACKGROUND_MIME_BY_EXT.get(ext);
    if (file.contentType && file.contentType !== 'application/octet-stream' && file.contentType !== expected) { fail(res, 400, 'type_mismatch'); return; }
    let name = await WidgetMedia.save(target.pkgId, target.optionId, file.data, ext, width, height);
    if (ext === '.mp4') name = await asWebm(target.pkgId, name, transcodeMp4BackgroundToWebm);
    const set = await widgetOptionsStore.set(target.pkgId, target.optionId, name);
    if (!set.ok) { await fs.promises.rm(path.join(WidgetMedia.MEDIA_DIR, target.pkgId, name), { force: true }); fail(res, 400, set.error); return; }
    json({ ok: true, value: name });
  } catch (e) {
    const tooBig = /too large|exceed/i.test(String(e?.message));
    console.warn('[widget-media] upload:', e?.message);
    fail(res, tooBig ? 413 : 400, tooBig ? 'too_large' : 'bad_upload');
  }
}

module.exports = { routes: { 'POST /widget-options/media': upload } };
