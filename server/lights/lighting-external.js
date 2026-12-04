'use strict';
// External (non-iCUE) lighting providers: colour fan-out + config + on-demand
// discovery (the catalogue is in external-catalog.js). Provider modules are
// lazy-loaded — a module is required only when it has a configured device, so an
// unused provider costs nothing.
// Every colour push is fire-and-forget and per-device rate-limited, so a slow or
// unreachable LAN device can never block the Node event loop or starve the others.

const discovery = require('./lighting-discovery');
const { CATALOG, catalogById } = require('./external-catalog.js');

const moduleCache = {};
const lastError = {};             // providerId → message
const runtimeHooks = {};          // providerId → hooks injected by server.js (e.g. the shared HA client)
function providerModule(id) {
  if (moduleCache[id]) return moduleCache[id];
  const entry = catalogById(id);
  if (!entry) return null;
  try { moduleCache[id] = entry.loader(); }
  catch (e) { lastError[id] = 'load failed: ' + e.message; return null; }
  if (runtimeHooks[id] && typeof moduleCache[id].setRuntime === 'function') moduleCache[id].setRuntime(runtimeHooks[id]);
  if (typeof moduleCache[id].onShapeChange === 'function') moduleCache[id].onShapeChange(() => shapesChanged(id));
  return moduleCache[id];
}

// Inject runtime hooks for a provider that rides an existing integration (the
// Home Assistant client). Kept OUT of the provider config on purpose: no token
// or URL ever lands in `lighting.providers`, so nothing new to redact/preserve.
function setRuntime(id, hooks) {
  runtimeHooks[id] = hooks;
  const mod = moduleCache[id];
  if (mod && typeof mod.setRuntime === 'function') mod.setRuntime(hooks);
}

function providerMaxHz(id) {
  const mod = moduleCache[id];
  return (mod && mod.meta && mod.meta.maxHz) || 20;
}

// providerId → { devices: [{ id, name, host, optedIn }] }
let config = {};
const lastWrite = new Map();      // device id → what it was last sent (on-change guard)
const lastWriteAt = new Map();    // device id → ms timestamp (rate-limit)

// Replace the whole external config (called on startup + when providers change).
// Pairing tokens are preserved: if an incoming device lacks a token (e.g. a client
// settings round-trip that never sees tokens), the existing one is kept.
function applyConfig(providers) {
  const prev = config;
  config = {};
  if (providers && typeof providers === 'object') readProviders(providers, prev);
  forgetDropped(prev);
}

function readProviders(providers, prev) {
  for (const entry of CATALOG) {
    const p = providers[entry.id];
    if (!p || typeof p !== 'object') continue;
    const prevDevices = (prev[entry.id] && prev[entry.id].devices) || [];
    const devices = Array.isArray(p.devices) ? p.devices : [];
    config[entry.id] = {
      devices: devices.map(d => {
        const id = String(d.id || `${entry.id}:${d.host}`).slice(0, 160);
        const old = prevDevices.find(o => o.id === id);
        const token = d.token ? String(d.token).slice(0, 256) : (old ? old.token : undefined);
        return {
          id,
          name: String(d.name || entry.name).slice(0, 80),
          host: String(d.host || '').slice(0, 120),
          optedIn: d.optedIn !== false,
          token,
        };
      }).filter(d => d.host),
    };
  }
}

// A device a new config drops or opts out (a restored backup) is let go as if removed.
function forgetDropped(prev) {
  for (const [providerId, pc] of Object.entries(prev)) {
    const now = config[providerId]?.devices || [];
    for (const dev of pc.devices) {
      if (dev.optedIn === false) continue;
      const kept = now.find(d => d.id === dev.id && d.host === dev.host);
      if (!kept || kept.optedIn === false) forget(providerId, dev);
    }
  }
}

function getConfig() {
  const out = {};
  for (const id of Object.keys(config)) out[id] = { devices: config[id].devices.map(d => ({ ...d })) };
  return out;
}

// Has any external device been configured at all? Lets the orchestrator decide
// whether to paint even when no iCUE session exists (external-only setups).
function hasDevices() {
  return Object.values(config).some(p => p.devices.length > 0);
}

// Fan colours out to every opted-in external device (on-change + per-provider
// rate-limited). `resolve(deviceId)` returns the colour for that device (per-device
// modes) or null to skip it. `resolvePalette(deviceId)` (optional) returns the 2-3
// colour album palette when that device should paint the cover gradient, or null.
// Providers with per-LED support (a writeGradient export) paint a real gradient;
// the bulb-style ones spread the palette stops across the provider's devices
// (bulb 1 = dominant colour, bulb 2 = the next, …) so a multi-light room still
// shows the cover's range. `resolve` may give a device of shapes() a frame (one colour
// per LED, painted with writeFrame). Fire-and-forget; each device's error is isolated.
function writeWith(resolve, resolvePalette) {
  const now = Date.now();
  for (const entry of CATALOG) {
    const pc = config[entry.id];
    if (!pc || !pc.devices.length) continue;
    const mod = providerModule(entry.id);
    if (!mod) continue;
    const minInterval = 1000 / providerMaxHz(entry.id);
    let palIdx = 0;   // which palette stop the next stop-spread device takes (stable: config order)
    for (const dev of pc.devices) {
      if (dev.optedIn === false) continue;
      const pal = resolvePalette ? resolvePalette(dev.id) : null;
      const gradient = !!(pal && pal.length >= 2 && typeof mod.writeGradient === 'function');
      const look = gradient ? null
        : (pal && pal.length >= 2) ? pal[palIdx++ % pal.length]
        : resolve(dev.id);
      if (!gradient && !look) continue;
      const frame = Array.isArray(look);
      const key = gradient ? 'grad:' + rgbList(pal) : frame ? 'frame:' + rgbList(look) : rgbList([look]);
      if (lastWrite.get(dev.id) === key) continue;                       // unchanged → skip
      if (now - (lastWriteAt.get(dev.id) || 0) < minInterval) { paintLater(minInterval); continue; }  // too soon
      lastWrite.set(dev.id, key);
      lastWriteAt.set(dev.id, now);
      const p = gradient ? mod.writeGradient(dev, pal) : frame ? mod.writeFrame(dev, look) : mod.write(dev, look);
      Promise.resolve(p).catch(e => { lastError[entry.id] = 'write: ' + e.message; });
    }
  }
}

// Nothing here paints by itself, so a look that holds still (no ticker) would keep what the
// provider was last sent: `repaint` (paint.js) is asked for in two cases. A write the rate limit
// held back, once its slot is free; and a provider's LEDs that changed (OpenRGB answered, or its
// device list changed), whose devices were sent something drawn for other LEDs.
let repaint = () => {};
let laterTimer = null;
let laterAt = 0;
const whenRepaintNeeded = (fn) => { repaint = fn; };
// One repaint, at the earliest slot asked for: a slow provider never delays a faster one.
function paintLater(ms) {
  if (laterTimer && laterAt <= Date.now() + ms) return;
  clearTimeout(laterTimer);
  laterAt = Date.now() + ms;
  laterTimer = setTimeout(() => { laterTimer = null; repaint(); }, ms);
  laterTimer.unref?.();
}
function shapesChanged(id) {
  for (const d of config[id]?.devices || []) { lastWrite.delete(d.id); lastWriteAt.delete(d.id); }
  repaint();
}

const rgbList = (colours) => colours.map(c => (c ? `${c.r},${c.g},${c.b}` : '-')).join('|');

// The external devices painted LED by LED (a provider with shapeOf and writeFrame: OpenRGB), each
// as a device of the effect engine, { id, ledIds, segments }, while its provider can paint it.
function shapes() {
  const out = [];
  for (const [id, mod] of Object.entries(moduleCache)) {
    if (typeof mod?.shapeOf !== 'function' || typeof mod.writeFrame !== 'function') continue;
    for (const dev of config[id]?.devices || []) {
      const shape = dev.optedIn === false ? null : mod.shapeOf(dev);
      if (shape) out.push(shape);
    }
  }
  return out;
}

// Uniform-colour convenience (same colour to every device).
function write(color) { if (color) writeWith(() => color); }

// Hand all external devices back (restore / turn off / neutral). Fire-and-forget.
// Opted-out devices are skipped — we never painted them (writeWith honours the
// same flag), so sending them an off-command would kill a light the dashboard
// never controlled.
function release() {
  clearTimeout(laterTimer);   // handed back: nothing paints them again until asked
  laterTimer = null;
  for (const entry of CATALOG) {
    const pc = config[entry.id];
    if (!pc || !pc.devices.length) continue;
    const mod = providerModule(entry.id);
    if (!mod) continue;
    for (const dev of pc.devices) {
      if (dev.optedIn === false) continue;
      Promise.resolve(mod.release(dev)).catch(() => { /* best-effort */ });
    }
  }
  lastWrite.clear();
}

// Upsert found/paired devices into config. Existing entries keep their opt-in;
// a token on the incoming device (from pairing) is applied to the stored entry.
function mergeFound(providerId, found) {
  if (!config[providerId]) config[providerId] = { devices: [] };
  const existing = config[providerId].devices;
  for (const d of found || []) {
    const cur = existing.find(e => e.id === d.id || e.host === d.host);
    if (cur) {
      if (d.name) cur.name = d.name;
      if (d.token) cur.token = d.token;
    } else {
      existing.push({ id: d.id, name: d.name, host: d.host, optedIn: true, token: d.token });
    }
  }
}

// Pair a device (link-button / hold-button providers). Returns the provider's
// result; on success the (tokened) device is upserted into config.
async function pairDevice(providerId, host) {
  const mod = providerModule(providerId);
  if (!mod || typeof mod.pair !== 'function') return { ok: false };
  let r = { ok: false };
  try { r = await mod.pair(host); } catch (e) { lastError[providerId] = 'pair: ' + e.message; }
  if (r && r.ok && r.device) mergeFound(providerId, [r.device]);
  return r;
}

// On-demand discovery across all providers (lighting-discovery.js findAll); what it finds is added.
async function scan() {
  const byProvider = await discovery.findAll(CATALOG, providerModule, (id, e) => { lastError[id] = 'scan: ' + e.message; });
  for (const id of Object.keys(byProvider)) mergeFound(id, byProvider[id]);
  return { found: byProvider, config: getConfig() };
}

// Manually add a device by host (probe first; reject if it doesn't answer).
async function addDevice(providerId, host) {
  const mod = providerModule(providerId);
  if (!mod) return null;
  let dev = null;
  try { dev = await mod.probe(host); } catch { dev = null; }
  if (!dev) return null;
  mergeFound(providerId, [dev]);
  return dev;
}

// A device Xenon stops painting (removed, or opted out): a provider that holds something open
// for it (OpenRGB's connection and its retries) lets go, without changing the light.
function forget(providerId, dev) {
  const mod = moduleCache[providerId];     // a provider never loaded holds nothing open
  if (mod && typeof mod.forget === 'function') Promise.resolve(mod.forget(dev)).catch(() => { /* best-effort */ });
}

function removeDevice(providerId, id) {
  const pc = config[providerId];
  if (!pc) return false;
  const gone = pc.devices.filter(d => d.id === id);
  pc.devices = pc.devices.filter(d => d.id !== id);
  lastWrite.delete(id);
  lastWriteAt.delete(id);
  for (const dev of gone) forget(providerId, dev);
  return gone.length > 0;
}

function setDeviceOptIn(providerId, id, on) {
  const pc = config[providerId];
  if (!pc) return false;
  const dev = pc.devices.find(d => d.id === id);
  if (!dev) return false;
  dev.optedIn = !!on;
  if (!dev.optedIn) forget(providerId, dev);
  return true;
}

// Catalogue + current devices, for the UI (shows every provider — even with no
// devices — so the download link / "search" affordance is always visible).
function getStatus() {
  return {
    providers: CATALOG.map(entry => ({
      id: entry.id,
      name: entry.name,
      type: entry.type,
      needsPairing: !!entry.needsPairing,
      advanced: !!entry.advanced,
      manualOnly: !!entry.manualOnly,
      download: entry.download || null,
      // `paired` exposes token presence WITHOUT leaking the token to the client.
      devices: (config[entry.id] ? config[entry.id].devices : []).map(d => ({
        id: d.id, name: d.name, host: d.host, optedIn: d.optedIn !== false,
        paired: !!d.token, needsPairing: !!entry.needsPairing,
      })),
      reason: lastError[entry.id] || null,
    })),
  };
}

module.exports = {
  applyConfig, getConfig, getStatus, hasDevices, setRuntime,
  write, writeWith, shapes, whenRepaintNeeded, release, scan, addDevice, removeDevice, setDeviceOptIn, pairDevice,
};
