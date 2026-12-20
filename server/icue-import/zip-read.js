'use strict';
// The files of a `.icuewidget`: a plain zip (Corsair's icuewidget-cli writes it with no signing
// or encryption). Read from the central directory, the one list a zip guarantees to be right;
// stored and deflated entries only, which is all that tool writes. Bounded before anything is
// inflated: entry count, each entry's declared size and the total, so a crafted archive cannot
// make the engine allocate more than a widget package may hold. Pure.

const zlib = require('node:zlib');

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const EOCD_MIN = 22;
const EOCD_SEARCH = EOCD_MIN + 0xffff;   // the comment that may follow the record is at most 64 KB
const CENTRAL_MIN = 46;
const LOCAL_MIN = 30;
const STORED = 0;
const DEFLATED = 8;
const FLAG_ENCRYPTED = 0x1;

const LIMITS = Object.freeze({ entries: 400, entryBytes: 4 * 1024 * 1024, totalBytes: 16 * 1024 * 1024 });

function findEnd(buf) {
  const stop = Math.max(0, buf.length - EOCD_SEARCH);
  for (let i = buf.length - EOCD_MIN; i >= stop; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  return -1;
}

// A path inside the archive, kept only when it stays inside it.
function safeName(raw) {
  const name = raw.replace(/\\/g, '/');
  if (!name || name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return null;
  if (name.split('/').some((part) => part === '..')) return null;
  return name;
}

function readEntry(buf, at) {
  if (at + CENTRAL_MIN > buf.length || buf.readUInt32LE(at) !== CENTRAL_SIG) return { error: 'bad_zip' };
  const flags = buf.readUInt16LE(at + 8);
  const method = buf.readUInt16LE(at + 10);
  const packed = buf.readUInt32LE(at + 20);
  const size = buf.readUInt32LE(at + 24);
  const nameLen = buf.readUInt16LE(at + 28);
  const next = at + CENTRAL_MIN + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  const local = buf.readUInt32LE(at + 42);
  const rawName = buf.subarray(at + CENTRAL_MIN, at + CENTRAL_MIN + nameLen).toString('utf8');
  return { flags, method, packed, size, local, rawName, next };
}

function inflate(buf, entry) {
  const head = entry.local;
  if (head + LOCAL_MIN > buf.length || buf.readUInt32LE(head) !== LOCAL_SIG) return null;
  const start = head + LOCAL_MIN + buf.readUInt16LE(head + 26) + buf.readUInt16LE(head + 28);
  if (start + entry.packed > buf.length) return null;
  const packed = buf.subarray(start, start + entry.packed);
  if (entry.method === STORED) return packed.length === entry.size ? Buffer.from(packed) : null;
  try {
    const out = zlib.inflateRawSync(packed, { maxOutputLength: entry.size });
    return out.length === entry.size ? out : null;
  } catch {
    return null;
  }
}

/**
 * @param {Buffer} buf
 * @returns {{ ok: true, files: { path: string, bytes: Buffer }[] } | { ok: false, error: string }}
 */
function readZip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < EOCD_MIN) return { ok: false, error: 'bad_zip' };
  const end = findEnd(buf);
  if (end < 0) return { ok: false, error: 'bad_zip' };
  const count = buf.readUInt16LE(end + 10);
  if (count > LIMITS.entries) return { ok: false, error: 'too_many_files' };
  let at = buf.readUInt32LE(end + 16);
  let total = 0;
  const files = [];
  for (let i = 0; i < count; i++) {
    const entry = readEntry(buf, at);
    if ('error' in entry) return { ok: false, error: entry.error };
    at = entry.next;
    if (entry.rawName.endsWith('/')) continue;
    const name = safeName(entry.rawName);
    if (!name) return { ok: false, error: 'bad_path' };
    if (entry.flags & FLAG_ENCRYPTED) return { ok: false, error: 'encrypted' };
    if (entry.method !== STORED && entry.method !== DEFLATED) return { ok: false, error: 'bad_zip' };
    if (entry.size > LIMITS.entryBytes) return { ok: false, error: 'too_large' };
    total += entry.size;
    if (total > LIMITS.totalBytes) return { ok: false, error: 'too_large' };
    const bytes = inflate(buf, entry);
    if (!bytes) return { ok: false, error: 'bad_zip' };
    files.push({ path: name, bytes });
  }
  return { ok: true, files };
}

module.exports = { readZip, LIMITS };
