'use strict';
// OpenRGB provider — drives every controller exposed by an OpenRGB SDK server over
// its binary TCP protocol (default port 6742). This covers most non-Corsair PC RGB
// (ASUS Aura, MSI, Gigabyte, Razer, RAM, motherboards, …) through one app, and
// Corsair memory while nothing else drives Corsair lights (see corsairMemoryFree).
//
// The wire is in openrgb-sdk.js. One persistent connection per host is kept while
// painting and dropped on release, so idle cost is zero. A whole OpenRGB server is
// modelled as a single "device": one uniform colour is fanned to all of its
// controllers, matching the "light up all my PC RGB" use case. Reading the devices
// (a probe, when the user adds OpenRGB) changes none of them: only painting switches
// a device to direct mode.

const { DEFAULT_PORT, Client, parseController, header, splitHostPort } = require('./openrgb-sdk.js');

const meta = {
  id: 'openrgb',
  name: 'OpenRGB',
  type: 'lan',
  maxHz: 20,
  needsPairing: false,
  download: 'https://openrgb.org/',
};

const DEVICE_TYPE_DRAM = 1;   // RGBControllerInterface.h
const RECHECK_MS = 3000;     // as often as Airflow looks while it holds the hub (driver-link.js)
const HERE = new Set(['127.0.0.1', 'localhost', '::1']);

// Corsair devices are iCUE's (writing both ways corrupts its profile), or Xenon's own
// (it drives the iCUE LINK hub itself, server/airflow): OpenRGB leaves them alone.
function isCorsairController(info) {
  return /corsair/i.test(info.name || '') || /corsair/i.test(info.vendor || '');
}
const isCorsairMemory = (info) => isCorsairController(info) && info.type === DEVICE_TYPE_DRAM;

// Corsair memory is the one exception: no Xenon driver reaches it, so it follows Xenon through
// OpenRGB, but only while no program that drives Corsair lights runs (iCUE on Windows,
// OpenLinkHub on Linux: the check Airflow makes before it takes the hub). That check sees this
// PC only, so an OpenRGB on another machine never gets its Corsair memory painted, and a check
// that cannot run counts as one running: a doubt leaves the memory alone.
let othersOnCorsair = null;
let recheckMs = RECHECK_MS;
function corsairCheck() {
  if (!othersOnCorsair) {
    const { createLinkBusy } = require('../airflow/link-busy.js');
    const win = process.platform === 'win32';
    othersOnCorsair = createLinkBusy({ table: win ? require('../perf-session/process-table-windows.js').createWindowsProcessTable() : undefined });
  }
  return othersOnCorsair;
}
const isHere = (ip) => HERE.has(String(ip).replace(/^\[|\]$/g, '').toLowerCase());
async function corsairMemoryFree(ip) {
  if (!isHere(ip)) return false;
  try { return (await corsairCheck()()).length === 0; } catch { return false; }
}

/** The controllers Xenon paints, and whether Corsair memory was there to decide about. */
async function chosen(all, ip) {
  const memory = all.some(isCorsairMemory);
  const memoryFree = memory && await corsairMemoryFree(ip);
  const controllers = all.filter((c) => !isCorsairController(c) || (memoryFree && isCorsairMemory(c)));
  return { controllers, memory, memoryFree };
}

// Back-compat shim for the unit test.
function parseLedCount(buf, proto) { return parseController(buf, proto).numLeds; }

// Probe: a working SDK handshake means OpenRGB is present. One server = one device.
async function probe(host) {
  const { ip, port } = splitHostPort(host);
  if (!ip) return null;
  const client = new Client(ip, port);
  try {
    await client.connect();
    const { controllers } = await chosen(await client.enumerate(), ip);
    const totalLeds = controllers.reduce((a, c) => a + (c.numLeds || 0), 0);
    return {
      id: 'openrgb:' + ip + (port !== DEFAULT_PORT ? ':' + port : ''),
      host: port !== DEFAULT_PORT ? `${ip}:${port}` : ip,
      name: 'OpenRGB',
      model: `OpenRGB (${controllers.length} device${controllers.length === 1 ? '' : 's'})`,
      ledCount: totalLeds,
    };
  } catch {
    return null;
  } finally {
    client.close();
  }
}

// Persistent connections, keyed by host. Built on first write, dropped on release.
// { client, ip, connecting, latest, memory, memoryFree, checkedAt, checking }
const conns = new Map();

// The colour asked for while connecting is kept in `latest` and painted once connected: the
// engine writes only on a change, so a frame dropped here would never come again.
async function connectFor(host, color) {
  const { ip, port } = splitHostPort(host);
  const conn = { client: new Client(ip, port), ip, connecting: true, latest: color, memory: false, memoryFree: false, checkedAt: 0, checking: false };
  conns.set(host, conn);
  const mine = () => conns.get(host) === conn;    // false once released while connecting
  try {
    await conn.client.connect();
    const all = mine() ? await conn.client.enumerate() : [];
    const pick = await chosen(all, ip);
    if (!mine()) throw new Error('released');
    Object.assign(conn, { memory: pick.memory, memoryFree: pick.memoryFree, checkedAt: Date.now() });
    conn.client.claim(pick.controllers);
    return conn;
  } catch {
    conn.client.close();
    if (mine()) conns.delete(host);
    return null;
  } finally {
    conn.connecting = false;
  }
}

// With Corsair memory on the server, whether it may be painted is looked at again every few
// seconds while frames go; a change ends the connection, and the next frame reads the devices
// again (without the memory once iCUE runs).
function recheckMemory(conn) {
  if (!conn.memory || conn.checking || Date.now() - conn.checkedAt < recheckMs) return;
  conn.checking = true;
  corsairMemoryFree(conn.ip)
    .then((free) => { if (free !== conn.memoryFree) conn.client.stale = true; })
    .finally(() => { conn.checking = false; conn.checkedAt = Date.now(); });
}

async function write(device, color) {
  const host = String(device?.host || '');
  if (!host) return;
  let conn = conns.get(host);
  if (conn && !conn.connecting && (conn.client.stale || !conn.client.sock)) { conn.client.close(); conns.delete(host); conn = null; }
  if (conn) conn.latest = color;
  if (conn?.connecting) return;        // painted once the connection is up
  if (!conn) conn = await connectFor(host, color);
  if (!conn?.client.sock) return;
  conn.client.paint(conn.latest);
  recheckMemory(conn);
}

// Release: drop the connection (OpenRGB keeps the last frame; reconnect on resume).
async function release(device) {
  const host = String(device?.host || '');
  const conn = conns.get(host);
  if (conn) { conn.client.close(); conns.delete(host); }
}

module.exports = {
  meta, probe, write, release,
  // Internals exported for the unit test only.
  _parseLedCount: parseLedCount,
  _parseController: parseController,
  _isCorsairController: isCorsairController,
  _isHere: isHere,
  _header: header,
  _splitHostPort: splitHostPort,
  /** @param {() => Promise<string[]>} check @param {number} [everyMs] */
  _useCorsairCheck: (check, everyMs = RECHECK_MS) => { othersOnCorsair = check; recheckMs = everyMs; },
};
