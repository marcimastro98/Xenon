'use strict';
// GET /api/desktop-glass?screen=<key>: what a widget page on the desktop draws behind its tiles
// (js/layers/layer-glass.js), and GET /api/desktop-glass/picture?t=<token>: the picture itself.
// The person's wallpaper is theirs: these answer the widget pages of this PC and nothing else,
// refused to a paired device here and at the gate (paired/refused-paths.js). No path ever goes out
// or comes in: a picture is named by the token the answer gave.
const { reader } = require('./index.js');
const { answer } = require('./glass.js');
const { createPictures } = require('./picture.js');

const KEY_RE = /^[\x20-\x7e]{0,64}$/;
const TOKEN_RE = /^[0-9a-f]{24}$/;
const PICTURE = '/api/desktop-glass/picture?t=';

function refuse(res) {
  res.writeHead(403, { 'Content-Type': 'text/plain' });
  res.end('Forbidden');
}

/** The answer for one widget page. */
function createGlass({ read, pictures }) {
  return async (_req, res, { json, urlObj, isRemote }, { layersHost }) => {
    if (isRemote) { refuse(res); return; }
    const key = urlObj.searchParams.get('screen') || '';
    if (!KEY_RE.test(key)) { json({ ok: false, error: 'bad_screen' }); return; }
    try {
      const reading = await read.read();
      const shownCopy = read.shownCopy();
      const files = reading?.ok ? [...reading.monitors.map((/** @type {any} */ m) => m.file), shownCopy] : [];
      const tokens = await pictures.register(files);
      const out = answer({
        reading, monitors: layersHost.monitors(), key, shownCopy,
        exists: (/** @type {string} */ f) => tokens.has(f),
        pictureOf: (/** @type {string} */ f) => PICTURE + tokens.get(f),
      });
      json({ ok: true, ...out });
    } catch { json({ ok: false, error: 'failed' }); }
  };
}

/** The picture an answer named. */
function createPicture({ pictures }) {
  return async (req, res, { urlObj, isRemote }) => {
    if (isRemote) { refuse(res); return; }
    const token = urlObj.searchParams.get('t') || '';
    if (!TOKEN_RE.test(token)) { res.writeHead(404); res.end(); return; }
    await pictures.serve(token, req, res);
  };
}

const pictures = createPictures();

module.exports = {
  routes: {
    'GET /api/desktop-glass': createGlass({ read: reader, pictures }),
    'GET /api/desktop-glass/picture': createPicture({ pictures }),
  },
  stop: () => reader.stop(),
  createGlass,
  createPicture,
};
