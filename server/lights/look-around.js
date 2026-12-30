'use strict';
// Which LED lights Xenon could light on this PC, looked for once on purpose: the first run and Bit's
// card show them (starter-presets/hardware.js). A new install holds no iCUE session (every light
// effect starts off: lighting.js), so nothing would be listed: this opens one, reads the devices and
// lets go if nobody wants the lights within HOLD_MS. It never paints: connecting alone changes no colour.

const { bridge } = require('./bridge-state.js');
const session = require('./session.js');
const { disconnect } = require('./sdk-load.js');
const { shouldConnect } = require('./paint-rules.js');
const { getDevices } = require('./sdk-write.js');
const { isAvailable } = require('./sdk-dll.js');
const external = require('./lighting-external.js');
const { icueHere } = require('./icue-here.js');
const { probe } = require('../lighting-native/board-probe.js');

const LOOK_MS = 2200;
const STEP_MS = 60;
const HOLD_MS = 90_000;
const NAMES_MAX = 3;
// CorsairDeviceType: what sits on the desk (keyboard, mouse, mousemat, headset, headset stand); the rest is in the case.
const DESK_TYPES = 0x1 | 0x2 | 0x4 | 0x8 | 0x10;

let letGo = null;
let running = null;

// Whether iCUE is open: without it there is no session to ask for. A check that cannot run says yes.
function icueRuns() {
  running ??= require('../airflow/link-busy.js').createLinkBusy({
    table: process.platform === 'win32' ? require('../perf-session/process-table-windows.js').createWindowsProcessTable() : undefined,
  });
  return running().then((apps) => apps.length > 0);
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

async function listIcue() {
  if (!isAvailable() || !(await icueRuns())) return;
  if (!bridge.connected) session.connect();
  const until = Date.now() + LOOK_MS;
  while (Date.now() < until && !(bridge.connected && bridge.devices.length && !bridge.enumerating)) await wait(STEP_MS);
  clearTimeout(letGo);
  letGo = setTimeout(() => { if (!shouldConnect()) disconnect(); }, HOLD_MS);
  letGo.unref?.();
}

/**
 * What the lights found say of themselves: up to three names, each once, and whether they are all on the desk.
 * @param {Array<{ model?: string, name?: string, type?: number, ledCount?: number }>} devices
 */
function summary(devices) {
  const lit = devices.filter((d) => d && d.ledCount !== 0);
  if (!lit.length) return null;
  const names = [...new Set(lit.map((d) => String(d.model || d.name || '').trim()).filter(Boolean))];
  return { count: lit.length, names: names.slice(0, NAMES_MAX), place: lit.every((d) => (Number(d.type) & DESK_TYPES) !== 0) ? 'desk' : 'case', ready: true };
}

/**
 * { count, names, place: 'desk'|'case', ready, on }, or null. `ready`: they light up at once; a board
 * Xenon could drive but was not told to (board-probe.js) is found and not ready. `icue: 'closed'` with
 * it where iCUE is installed and not open.
 */
async function lookAround() {
  const on = bridge.config.enabled === true;
  const known = () => [...getDevices(), ...external.getStatus().providers.flatMap((p) => p.devices || [])];
  if (!known().length) await listIcue();
  const found = summary(known());
  if (found) return { ...found, on };
  if (!((await probe.refresh()) > 0)) return null;
  // iCUE installed and closed: its lights are there and unseen, which the person can change.
  const closed = icueHere() && !(await icueRuns());
  return { count: 1, names: [], place: 'case', ready: false, on, ...(closed ? { icue: 'closed' } : {}) };
}

module.exports = { lookAround, summary, HOLD_MS };
