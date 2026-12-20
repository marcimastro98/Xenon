'use strict';
// Sends a widget its own picked picture or video (store.js), under the widget's CSP like its
// other files, with ranges so a video can seek. Read only.

const fs = require('node:fs');
const { serveFileRange } = require('../http/http-range.js');
const WidgetMedia = require('./store.js');

async function serveWidgetMedia(req, res, abs, csp) {
  try {
    const stat = await fs.promises.stat(abs);
    if (!stat.isFile()) throw Object.assign(new Error('not a file'), { code: 'ENOENT' });
    serveFileRange(req, res, abs, stat, {
      'Content-Type': WidgetMedia.mimeOf(abs),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=31536000, immutable',   // a new pick is a new name
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
    });
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('[widget-media] serve:', e.message);
    res.writeHead(404); res.end();
  }
}

module.exports = { serveWidgetMedia };
