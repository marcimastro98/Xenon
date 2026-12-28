'use strict';
// Where the large messages of a widget's sockets wait for the page that owns them. The live event
// stream carries only their number: a large message inside it would go to every open page, and one
// page with more than SSE_MAX_BUFFERED unsent loses its whole stream. A page that does not come for
// them costs at most PARKED_MAX_BYTES per widget, sockets just closed included: the oldest go first.

const PARKED_MAX_BYTES = 8 * 1024 * 1024;
// A program may send a large message and close at once: what it said stays this long.
const LINGER_MS = 10000;

/** @typedef {{ pkg: string, port: number, items: { ref: number, buf: Buffer, binary: boolean }[], timer: NodeJS.Timeout | null }} Parked */
/** @type {Map<string, Parked>} */
const parked = new Map();
let lastRef = 0;

const bytesOf = (/** @type {Parked[]} */ all) => all.reduce((sum, p) => sum + p.items.reduce((n, i) => n + i.buf.length, 0), 0);

// The oldest message first, whichever of the widget's sockets heard it.
function trim(pkg) {
  const all = [...parked.values()].filter((p) => p.pkg === pkg && p.items.length);
  for (let bytes = bytesOf(all); bytes > PARKED_MAX_BYTES;) {
    const oldest = all.filter((p) => p.items.length).reduce((a, b) => (b.items[0].ref < a.items[0].ref ? b : a));
    bytes -= oldest.items.shift().buf.length;
  }
}

/** @param {string} socket @param {{ pkg: string, port: number }} owner @param {Buffer} buf @param {boolean} binary
 * @returns {number} its number, always larger than the one before */
function park(socket, { pkg, port }, buf, binary) {
  let p = parked.get(socket);
  if (!p) { p = { pkg, port, items: [], timer: null }; parked.set(socket, p); }
  const ref = ++lastRef;
  p.items.push({ ref, buf, binary });
  trim(pkg);
  return ref;
}

/** Whose messages wait under this socket, or undefined. */
const ownerOf = (socket) => parked.get(socket);

/** Everything waiting for this socket, oldest first; it waits no more. */
function take(socket) {
  const p = parked.get(socket);
  if (!p) return [];
  const items = p.items;
  p.items = [];
  return items.map(({ ref, buf, binary }) => (binary ? { ref, data: buf.toString('base64'), binary } : { ref, data: buf.toString('utf8') }));
}

function forget(socket) {
  clearTimeout(parked.get(socket)?.timer);
  parked.delete(socket);
}

function linger(socket) {
  const p = parked.get(socket);
  if (!p?.items.length) { parked.delete(socket); return; }
  p.timer = setTimeout(() => parked.delete(socket), LINGER_MS);
  p.timer.unref();
}

module.exports = { park, ownerOf, take, forget, linger, PARKED_MAX_BYTES, LINGER_MS };
