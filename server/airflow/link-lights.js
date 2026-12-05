'use strict';
// The lights of an iCUE LINK hub while Airflow holds it (driver-link.js): one device in the
// lighting list (lighting-native/held.js), painted through the hub's colour handle. The hub
// lights nothing of its own in software mode, so without this its lights stay off. The
// lights ask for frames at their own pace; while one is on its way only the newest waits,
// so a slow hub never builds a queue. Given back, the hub lights its own saved look again.
// A fan being pointed out ("Spin it up", identify.js) shows in white with the rest of the hub
// dark, whatever the lights paint meanwhile, so the one turning faster is also the one lit.

const P = require('./corsair-link-protocol.js');
const { layoutOf, frameOf, channelOfLed } = require('./corsair-link-lights.js');

const DEVICE_ID = 'corsair-link-hub';
const MODEL = 'iCUE LINK System Hub';
const MAKER = 'CORSAIR';
// The iCUE SDK's type for the hub (a LED controller): the same device either way.
const LED_CONTROLLER = 0x40;
const POINTED = Object.freeze({ r: 255, g: 255, b: 255 });
// A fan of the hub as Airflow names it (driver-link.js): its channel.
const FAN_RE = /^link:hub:ch-(\d+)$/;
const channelOfFan = (/** @type {string|null|undefined} */ id) => {
  const m = typeof id === 'string' ? FAN_RE.exec(id) : null;
  return m ? Number(m[1]) : null;
};

/**
 * @param {{ onChange?: () => void, warn?: (m: string) => void }} [opts] onChange: the device came, went or changed
 */
function createLinkLights({ onChange = () => {}, warn = () => {} } = {}) {
  /** @type {any} */
  let session = null;
  let chainKey = '';
  /** @type {any} */
  let layout = null;
  /** @type {any} */
  let dev = null;
  /** @type {string|null} why a held hub shows no lights: 'unknown-leds' | 'too-many-leds' | 'no-colours' */
  let why = null;
  /** @type {number[]|null} */
  let last = null;
  /** @type {number[]|null} */
  let next = null;
  /** @type {number[]|null} a frame the hub did not take: painted again at the next read */
  let failed = null;
  let sending = false;
  let ok = true;   // one warning per run of failures, not one per frame
  /** @type {{ ledIds: number[], colors: any[] }|null} what the lights asked last */
  let shown = null;
  /** @type {number|null} the channel of the fan being pointed out */
  let pointed = null;

  function deviceOf(l) {
    const ledIds = l.segments.flatMap((/** @type {any} */ s) => s.ledIds);
    if (!ledIds.length) return null;
    return { id: DEVICE_ID, model: MODEL, maker: MAKER, source: 'native', type: LED_CONTROLLER, outputs: 0, ledCount: ledIds.length, ledIds, segments: l.segments };
  }

  function send() {
    if (sending || !next || !session) return;
    const data = next;
    const s = session;
    next = null;
    sending = true;
    s.paint(data)
      .then(() => { ok = true; if (s === session) { last = data; failed = null; } })
      .catch((/** @type {Error} */ e) => {
        if (s === session) failed = data;
        if (ok) warn(`airflow: hub lights not painted (${e.message})`);
        ok = false;
      })
      .finally(() => { sending = false; send(); });
  }

  function drop() {
    const had = !!dev;
    session = null; chainKey = ''; layout = null; dev = null; last = null; next = null; failed = null; shown = null;
    return had;
  }

  // The frame to paint: what the lights asked, or the fan being pointed out alone.
  function frame() {
    if (pointed == null) return P.colourData(frameOf(layout, shown?.ledIds || [], shown?.colors || []));
    return P.colourData(frameOf(layout, dev.ledIds, dev.ledIds.map((/** @type {number} */ id) => (channelOfLed(id) === pointed ? POINTED : null))));
  }

  /**
   * The hub as Airflow holds it now, after each read: lays its lights out when the chain is
   * new; paints again a frame the hub did not take, or the last one when the hub was found
   * back in hardware mode (its colour handle closed).
   * @param {any} s the session (corsair-link-session.js)
   * @param {{ channel: number, type: number, model: number }[]} chain
   */
  function attach(s, chain) {
    const key = JSON.stringify(chain.map((d) => [d.channel, d.type, d.model]));
    if (s !== session || key !== chainKey) {
      const had = drop();
      session = s;
      chainKey = key;
      const l = layoutOf(chain);
      why = l.ok === false ? l.why : null;
      layout = l.ok === true ? l : null;
      dev = layout ? deviceOf(layout) : null;
      if (had || dev) onChange();
      // A fan pointed out across a new session shows at once, the lights may be asking nothing.
      if (dev && pointed != null) { next = frame(); send(); }
      return;
    }
    const again = failed || (s.coloursOpen() ? null : last);
    if (dev && again && !next && !sending) { failed = null; next = again; send(); }
  }

  // Every light dark: the lights let go of the hub, or the PC goes down (lighting-native). What
  // they asked before is gone: a spin ending later leaves the hub dark.
  function off() {
    next = null;
    shown = null;
    if (!dev || !session) return Promise.resolve();
    const s = session;
    const data = P.colourData(frameOf(layout, [], []));
    return s.paint(data)
      .then(() => { if (s === session) last = data; })
      .catch((/** @type {Error} */ e) => warn(`airflow: hub lights not darkened (${e.message})`));
  }

  function detach() {
    why = null;
    if (drop()) onChange();
  }

  /**
   * @param {any} d the device the lights paint
   * @param {({ r: number, g: number, b: number } | null)[]} colors colors[i] is d.ledIds[i]'s
   * @returns {boolean} whether the device was this hub's
   */
  function write(d, colors) {
    if (!dev || !d || d.id !== DEVICE_ID) return false;
    shown = { ledIds: d.ledIds, colors };
    next = frame();
    send();
    return true;
  }

  /**
   * The fan being pointed out now (identify.js), or null: painted at once, and given back to
   * what the lights asked when it ends. @param {string|null} fanId
   */
  function point(fanId) {
    const ch = channelOfFan(fanId);
    if (ch === pointed) return;
    pointed = ch;
    if (!dev || !session) return;
    next = frame();
    send();
  }

  /** Whether this fan shows when pointed out: the hub is held and lit, and the fan has lights. @param {string} fanId */
  const lit = (fanId) => {
    const ch = channelOfFan(fanId);
    return !!dev && ch != null && dev.ledIds.some((/** @type {number} */ id) => channelOfLed(id) === ch);
  };

  return {
    attach,
    detach,
    write,
    off,
    point,
    lit,
    devices: () => (dev ? [dev] : []),
    owns: (/** @type {string} */ id) => !!dev && id === DEVICE_ID,
    /** Why the hub Airflow holds shows no lights, or null. */
    why: () => why,
  };
}

module.exports = { createLinkLights, DEVICE_ID, MODEL, MAKER };
