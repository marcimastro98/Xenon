'use strict';
// Pump screens plugged into this PC, found by their USB ids, so the Screens page can
// offer the one step that puts Xenon on them. Read only when the menu asks, at most
// once every few minutes; hid/ reads what each device declares and never opens one for
// writing. A pump Xenon can draw on itself (`direct`: a driver in lcd-*.js, see direct.js)
// is found on Windows and Linux; the others only on Windows, where their own programs
// (iCUE, NZXT CAM) are the way onto them. Not on macOS yet: hid/ writes no reports there.

const { panelOf } = require('./lcd-corsair.js');
const { modelOf, CORSAIR, NZXT } = require('./models.js');

const CACHE_MS = 10 * 60000;

// A CORSAIR device not in models.js that names itself an LCD counts too: a newer cooler, or one
// whose id nobody wrote down. Its own name is the model.
function pumpOf(d) {
  const { vendorId, productId } = d;
  const own = { vendorId, productId, direct: !!panelOf(vendorId, productId) };
  const known = modelOf(vendorId, productId);
  if (known) return { brand: known.brand, route: known.route, shape: known.shape, model: known.model, ...own };
  const name = String(d.product || '').trim();
  if (vendorId === CORSAIR && /\bLCD\b/i.test(name)) return { brand: 'corsair', route: 'icue', shape: 'round', model: name.slice(0, 60), ...own };
  return null;
}

/**
 * [{ brand, route, shape, model, vendorId, productId, direct }], one per pump: a device lists one entry per
 * USB interface. onlyDirect: off Windows, where no vendor program is a way onto the others.
 */
function pumpsIn(devices, onlyDirect = false) {
  const seen = new Set();
  const out = [];
  for (const d of devices || []) {
    const pump = pumpOf(d);
    const key = d.vendorId + ':' + d.productId;
    if (!pump || seen.has(key) || (onlyDirect && !pump.direct)) continue;
    seen.add(key);
    out.push(pump);
  }
  return out;
}

function createPumpDetect({ hid = require('../hid/index.js'), platform = process.platform, clock = Date.now, warn = (_msg) => {} } = {}) {
  let found = [];
  let at = -Infinity;
  let pending = null;
  let warned = false;

  async function scan() {
    try {
      return pumpsIn(await hid.list({ vendorIds: [CORSAIR, NZXT] }), platform !== 'win32');
    } catch (e) {
      if (!warned) warn(`pump screens: the USB list could not be read (${e.message})`);
      warned = true;
      return found;
    }
  }

  return function detect() {
    if (!['win32', 'linux'].includes(platform) || !hid.available) return Promise.resolve([]);
    if (clock() - at < CACHE_MS) return Promise.resolve(found);
    if (!pending) {
      pending = scan().then((list) => {
        found = list;
        at = clock();
        pending = null;
        return list;
      });
    }
    return pending;
  };
}

module.exports = { createPumpDetect, pumpsIn, CACHE_MS };
