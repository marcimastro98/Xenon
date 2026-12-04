'use strict';
// OpenRGB provider — drives every controller exposed by an OpenRGB SDK server over
// its binary TCP protocol (default port 6742). This covers most non-Corsair PC RGB
// (ASUS Aura, MSI, Gigabyte, Razer, RAM, motherboards, …) through one app, and
// Corsair memory while nothing else drives Corsair lights (see corsairMemoryFree).
//
// The wire is in openrgb-sdk.js. One persistent connection per host is kept while
// painting and dropped on release, so idle cost is zero. A whole OpenRGB server is
// modelled as a single "device" holding all of its controllers, matching the "light up
// all my PC RGB" use case: a colour goes to every LED, and while connected an effect
// runs across them too (shapeOf gives the LEDs to the effect engine, one line per
// controller; writeFrame paints one colour per LED). Reading the devices (a probe,
// when the user adds OpenRGB) changes none of them: only painting switches a device
// to direct mode, and a device whose paint mode saves itself is never painted.

const { DEFAULT_PORT, Client, parseController, paintsWithoutSaving, header, splitHostPort, joinHostPort } = require('./openrgb-sdk.js');
const { paletteGradient } = require('../lights/colour-basics.js');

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
// Connecting again: at once after a device-list change, then later and later while OpenRGB is not
// up (at sign-in it often starts after Xenon) or after it closed. The engine paints only on a
// change, so without this a colour asked for while OpenRGB was away would never reach it.
const RETRY_MS = [0, 2000, 5000, 15000, 30000];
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
let retryMs = RETRY_MS;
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
  const paintable = all.filter(paintsWithoutSaving);
  const memory = paintable.some(isCorsairMemory);
  const memoryFree = memory && await corsairMemoryFree(ip);
  const controllers = paintable.filter((c) => !isCorsairController(c) || (memoryFree && isCorsairMemory(c)));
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
    const where = port !== DEFAULT_PORT ? joinHostPort(ip, port) : ip;
    return {
      id: 'openrgb:' + where,
      host: where,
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
// { host, client, ip, connecting, latest, shape, memory, memoryFree, checkedAt, checking }
// `latest` is what was last asked for: a colour, or a frame (one colour per LED).
const conns = new Map();
// Hosts waiting to connect again: { latest, timer }. A write meanwhile only updates `latest`.
const waiting = new Map();
// Told when a connection comes up with its LEDs (shapeOf changes), so the next paint uses them.
let shapeChanged = () => {};
const onShapeChange = (fn) => { shapeChanged = fn; };

const show = (client, look) => (Array.isArray(look) ? client.paintFrame(look) : client.paint(look));

// What was asked for while connecting is kept in `latest` and painted once connected. A device
// list that changes while it is read is read again later, so no frame goes to old indexes.
async function connectFor(host, look, tries) {
  const { ip, port } = splitHostPort(host);
  const conn = { host, client: new Client(ip, port), ip, connecting: true, latest: look, shape: null, memory: false, memoryFree: false, checkedAt: 0, checking: false };
  conns.set(host, conn);
  const mine = () => conns.get(host) === conn;    // false once released while connecting
  conn.client.onStale = () => { if (!conn.connecting) reconnect(conn, 0); };
  conn.client.onLost = () => { if (!conn.connecting) reconnect(conn, 1); };
  try {
    await conn.client.connect();
    const all = mine() ? await conn.client.enumerate() : [];
    const pick = await chosen(all, ip);
    if (!mine()) throw new Error('released');
    if (conn.client.stale || !conn.client.sock) throw new Error('device list changed or connection lost while reading');
    Object.assign(conn, { memory: pick.memory, memoryFree: pick.memoryFree, checkedAt: Date.now() });
    conn.client.claim(pick.controllers);
    shapeChanged();
    return conn;
  } catch {
    conn.client.close();
    if (mine()) { conns.delete(host); retryLater(host, conn.latest, tries + 1); }
    return null;
  } finally {
    conn.connecting = false;
  }
}

function retryLater(host, look, tries) {
  const wait = { latest: look, timer: null };
  wait.timer = setTimeout(async () => {
    if (waiting.get(host) !== wait) return;
    waiting.delete(host);
    const conn = await connectFor(host, wait.latest, tries);
    if (conn) show(conn.client, conn.latest);
  }, retryMs[Math.min(tries, retryMs.length - 1)]);
  wait.timer.unref?.();
  waiting.set(host, wait);
}

// The connection no longer matches OpenRGB: its device list changed, it went away, or Corsair
// memory changed hands. Connect again (`tries` sets how soon) and paint the last look asked for.
function reconnect(conn, tries) {
  if (conns.get(conn.host) !== conn) return;
  conns.delete(conn.host);
  conn.client.close();
  retryLater(conn.host, conn.latest, tries);
}

// With Corsair memory on the server, whether it may be painted is looked at again every few
// seconds while frames go; a change reads the devices again (without the memory once iCUE runs).
function recheckMemory(conn) {
  if (!conn.memory || conn.checking || Date.now() - conn.checkedAt < recheckMs) return;
  conn.checking = true;
  corsairMemoryFree(conn.ip)
    .then((free) => { if (free !== conn.memoryFree) reconnect(conn, 0); })
    .finally(() => { conn.checking = false; conn.checkedAt = Date.now(); });
}

// Paint a colour, or a frame: one colour per LED, in the order shapeOf gives them.
async function send(device, look) {
  const host = String(device?.host || '');
  if (!host) return;
  const wait = waiting.get(host);
  if (wait) { wait.latest = look; return; }    // painted once connected again
  let conn = conns.get(host);
  if (conn) conn.latest = look;
  if (conn?.connecting) return;                // painted once the connection is up
  if (!conn) conn = await connectFor(host, look, 0);
  if (!conn) return;
  show(conn.client, conn.latest);
  recheckMemory(conn);
}

const write = (device, color) => send(device, color);
const writeFrame = (device, colours) => send(device, colours);

// The album cover's colours spread across every LED, as on the devices Xenon drives itself.
function writeGradient(device, palette) {
  const shape = shapeOf(device);
  return send(device, shape ? paletteGradient(palette, shape.ledIds.length) : palette[0]);
}

// The LEDs Xenon paints on a connected OpenRGB, as a device of the effect engine
// (js/light-fx/light-fx-device.js): one open line per controller, in claim order, the
// order a frame fills them. The same object while the connection lasts, so the engine keeps
// its parts; null while not connected.
function shapeOf(device) {
  const conn = conns.get(String(device?.host || ''));
  if (!conn || conn.connecting || !conn.client.sock) return null;
  if (!conn.shape) conn.shape = lineOfControllers(String(device.id || 'openrgb:' + conn.host), conn.client.controllers);
  return conn.shape;
}

function lineOfControllers(id, controllers) {
  const segments = controllers.filter((c) => c.numLeds > 0)
    .map((c) => ({ kind: 'strip', ledIds: Array.from({ length: c.numLeds }, (_, i) => `${c.index}:${i}`) }));
  const ledIds = segments.flatMap((s) => s.ledIds);
  return ledIds.length ? { id, ledIds, segments } : null;
}

// Release: drop the connection and any retry (OpenRGB keeps the last frame; reconnect on resume).
async function release(device) {
  const host = String(device?.host || '');
  const wait = waiting.get(host);
  if (wait) { clearTimeout(wait.timer); waiting.delete(host); }
  const conn = conns.get(host);
  if (conn) { conns.delete(host); conn.client.close(); }
}

// Whether an OpenRGB on this PC answers now, so the Lighting page stops sending Corsair memory to
// it (lights/drivers.js): it then paints that memory, or this PC has none it can see, which its own
// line and guide cover. Only a live connection counts: a release or a retry is not an answer.
function answersHere() {
  return [...conns.values()].some((c) => !c.connecting && isHere(c.ip));
}

module.exports = {
  meta, probe, write, writeFrame, writeGradient, shapeOf, onShapeChange, release, answersHere,
  forget: release,     // a removed or opted-out OpenRGB: its connection and retries go, the lights stay
  // Internals exported for the unit tests and tools/openrgb-check only.
  _parseLedCount: parseLedCount,
  _parseController: parseController,
  _isCorsairController: isCorsairController,
  _isHere: isHere,
  _chosen: chosen,
  _othersOnCorsair: () => corsairCheck()(),
  _header: header,
  _splitHostPort: splitHostPort,
  /** @param {() => Promise<string[]>} check @param {number} [everyMs] */
  _useCorsairCheck: (check, everyMs = RECHECK_MS) => { othersOnCorsair = check; recheckMs = everyMs; },
  /** @param {number[]} [ms] */
  _useRetryDelays: (ms = RETRY_MS) => { retryMs = ms; },
};
