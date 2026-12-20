'use strict';
// A picked MP4 kept as WebM (routes.js).

const path = require('node:path');
const fs = require('node:fs');
const WidgetMedia = require('./store.js');

// An MP4 becomes WebM where ffmpeg can, as the dashboard's own background does: every
// engine Xenon draws in plays WebM. It comes out 1920 wide (look/background-to-webm.js), so
// the name says that size. Without ffmpeg the MP4 stays.
const WEBM_WIDTH = 1920;
async function asWebm(pkgId, name, transcode) {
  const dir = path.join(WidgetMedia.MEDIA_DIR, pkgId);
  const { width, height } = /** @type {{ width: number, height: number }} */ (WidgetMedia.parseName(name));
  const outHeight = 2 * Math.round((height * WEBM_WIDTH) / width / 2);
  const webm = name.replace(/\.\d+x\d+\.mp4$/, `.${WEBM_WIDTH}x${outHeight}.webm`);
  try {
    await transcode(path.join(dir, name), path.join(dir, webm));
    await fs.promises.rm(path.join(dir, name), { force: true });
    return webm;
  } catch (e) {
    await fs.promises.rm(path.join(dir, webm), { force: true });
    console.warn('[widget-media] kept the MP4:', e.message);
    return name;
  }
}

module.exports = { asWebm };
