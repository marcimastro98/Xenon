'use strict';
// The pictures behind the widgets, served to the widget pages of this PC (routes.js). A page names a
// picture by the token the last answer gave it, never by a path: only files the OS reading named are
// known here, and only one that really is an image (its first bytes say so) is sent.
const fsp = require('node:fs/promises');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream');

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_KNOWN = 32;
const HEAD_BYTES = 16;

/** @param {Buffer} head */
function imageType(head) {
  if (!Buffer.isBuffer(head) || head.length < 12) return '';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (head.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  if (head.toString('latin1', 0, 2) === 'BM') return 'image/bmp';
  return '';
}

function createPictures({ stat = fsp.stat, open = fsp.open, stream = fs.createReadStream } = {}) {
  /** @type {Map<string, { file: string, etag: string }>} */
  const known = new Map();

  /** The files that are there and small enough, each with its token. @param {string[]} files */
  async function register(files) {
    /** @type {Map<string, string>} */
    const tokens = new Map();
    for (const file of new Set(files.filter(Boolean))) {
      try {
        const s = await stat(file);
        if (!s.isFile() || s.size <= 0 || s.size > MAX_BYTES) continue;
        const token = crypto.createHash('sha256').update(`${file}\n${s.size}\n${s.mtimeMs}`).digest('hex').slice(0, 24);
        tokens.set(file, token);
        known.delete(token);
        known.set(token, { file, etag: `"${token}"` });
      } catch { /* moved or gone: that monitor keeps its sheet */ }
    }
    while (known.size > MAX_KNOWN) known.delete(/** @type {string} */ (known.keys().next().value));
    return tokens;
  }

  async function headOf(file) {
    const handle = await open(file, 'r');
    try {
      const head = Buffer.alloc(HEAD_BYTES);
      const { bytesRead } = await handle.read(head, 0, HEAD_BYTES, 0);
      return head.subarray(0, bytesRead);
    } finally { await handle.close(); }
  }

  /** @param {string} token @param {import('http').IncomingMessage} req @param {import('http').ServerResponse} res */
  async function serve(token, req, res) {
    const hit = known.get(String(token || ''));
    if (!hit) { res.writeHead(404); res.end(); return; }
    if (req.headers['if-none-match'] === hit.etag) { res.writeHead(304); res.end(); return; }
    try {
      const type = imageType(await headOf(hit.file));
      const s = await stat(hit.file);
      if (!type || s.size > MAX_BYTES) { res.writeHead(415); res.end(); return; }
      res.writeHead(200, {
        'Content-Type': type, 'Content-Length': String(s.size), 'ETag': hit.etag,
        'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff',
      });
      // pipeline: a page that goes away closes the file too.
      pipeline(stream(hit.file), res, () => {});
    } catch { res.writeHead(404); res.end(); }
  }

  return { register, serve };
}

module.exports = { createPictures, imageType, MAX_BYTES };
