'use strict';
// SteelSeries GG Sonar client: reads the mixer and changes it through Sonar's local web server
// (unofficial API, measured on GG 125). Never throws out of its public surface: every failure is
// a named error code.
//
// Rules learned from the real app (GG 125):
//   - Sonar's port changes at every restart: a refused call forgets it and asks GG again.
//   - Each /volumeSettings route answers only in its own mode (500 otherwise).
//   - A channel write that answers `devices: {}` was NOT applied (Sonar's devices are off).
//   - Out-of-range values are ignored or refused, so they are clamped before (registry-sonar.js).

const { findSonar, corePropsPath } = require('./sonar-discovery.js');
const { loopbackRequest } = require('./sonar-http.js');
const { modeOf, shapeState, unreachableState, offState, mutedOf, volumeOf } = require('./sonar-shape.js');
const { pathNumber } = require('./sonar-values.js');

const codeError = (code) => Object.assign(new Error(code), { code });
const isFilledObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0;

// The write path for one channel. Classic and stream mode spell their routes differently.
function writePath(mode, channel, mix, what, value) {
  if (mode === 'stream') return `/volumeSettings/streamer/${mix}/${channel}/${what === 'volume' ? 'volume' : 'isMuted'}/${value}`;
  return `/volumeSettings/classic/${channel}/${what === 'volume' ? 'Volume' : 'Mute'}/${value}`;
}

// What a channel write's answer means. Sonar answers 200 with the part it changed: a 200 that
// names nothing changed is a refusal in disguise, and one that is not JSON is not an answer.
function writeOutcome(reply, channel) {
  if (reply.status === 500) return { ok: false, error: 'sonar_wrong_mode' };
  if (reply.status === 400) return { ok: false, error: 'sonar_bad_channel' };
  if (reply.status !== 200 || !reply.body || typeof reply.body !== 'object' || Array.isArray(reply.body)) return { ok: false, error: 'sonar_unavailable' };
  const changed = channel === 'master' ? reply.body.masters : reply.body.devices;
  return isFilledObject(changed) ? { ok: true } : { ok: false, error: 'sonar_not_applied' };
}

// Why ChatMix was refused. Only Sonar's "differentDeviceSelected" names a cause the person can
// fix; any other state (noDeviceSelected, one GG adds later) stays the general code.
function chatMixRefusal(state) {
  return state === 'differentDeviceSelected' ? 'sonar_chatmix_different_device' : 'sonar_chatmix_unavailable';
}

/**
 * @param {() => Promise<{ enabled?: boolean } | null>} getConfig the live setting
 * @param {{ corePropsFile?: string, request?: typeof loopbackRequest }} [opts]
 */
function createSonar(getConfig, opts = {}) {
  const file = opts.corePropsFile !== undefined ? opts.corePropsFile : corePropsPath();
  const request = opts.request || loopbackRequest;
  // `refusedOn`: the address of the Sonar that last answered a write without making it ('' when none).
  const link = { base: null, resolving: null, refusedOn: '' };
  const addressOf = (base) => `${base.host}:${base.port}`;

  async function resolveBase() {
    if (link.base) return { ok: true, base: link.base };
    if (!link.resolving) link.resolving = findSonar(file, request).finally(() => { link.resolving = null; });
    const found = await link.resolving;
    // Sonar takes a new port at every start: found on another one, it is a new process and the
    // old refusal is not its. The same port after a timeout is the same Sonar, still refusing.
    if (found.ok) {
      link.base = found.base;
      if (link.refusedOn && link.refusedOn !== addressOf(found.base)) link.refusedOn = '';
    }
    return found;
  }

  // One call to Sonar, answered with the address it went to. A refused call on a port that worked
  // before means Sonar restarted on another one: ask GG again and try once more (the request
  // never reached Sonar).
  async function call(method, path) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const known = !!link.base;
      const found = await resolveBase();
      if (!found.ok) throw codeError(found.error);
      try {
        return { ...(await request(found.base, { method, path })), base: found.base };
      } catch (e) {
        link.base = null;
        if (!(e && e.code === 'refused' && known && attempt === 0)) throw codeError(e && e.code === 'refused' ? 'sonar_not_running' : 'sonar_unavailable');
      }
    }
    throw codeError('sonar_unavailable');
  }

  async function readJson(path) {
    const reply = await call('GET', path);
    if (reply.status === 500) throw codeError('sonar_wrong_mode');
    if (reply.status !== 200) throw codeError('sonar_unavailable');
    return reply.body;
  }

  async function currentMode() {
    const mode = modeOf(await readJson('/mode'));
    if (!mode) throw codeError('sonar_unavailable');
    return mode;
  }

  const volumesPath = (mode) => (mode === 'stream' ? '/volumeSettings/streamer' : '/volumeSettings/classic');

  // The mode and its volumes, read together. A mode switched between the two reads answers 500:
  // read the mode once more rather than show an error for a second.
  async function readVolumes() {
    let mode = await currentMode();
    try {
      return { mode, volumes: await readJson(volumesPath(mode)) };
    } catch (e) {
      if (e.code !== 'sonar_wrong_mode') throw e;
      mode = await currentMode();
      return { mode, volumes: await readJson(volumesPath(mode)) };
    }
  }

  // The setting, read again at every call: off means nothing here talks to GG or Sonar.
  const isOn = async () => (await Promise.resolve().then(getConfig).catch(() => null))?.enabled === true;

  async function read() {
    if (!await isOn()) { link.refusedOn = ''; return offState(); }
    try {
      const { mode, volumes } = await readVolumes();
      const chat = await readJson('/v1/chatMix').catch(() => null);
      return shapeState(mode, volumes, chat, link.refusedOn ? 'sonar_not_applied' : '');
    } catch (e) {
      return unreachableState(e?.code || 'sonar_unavailable');
    }
  }

  // What goes in the write's path: a volume (set, or a step from the one Sonar has now) or a
  // mute (toggle reads the one it has now). Null when Sonar does not report the channel.
  async function writeValue(op, mode, mix) {
    if (op.kind === 'volume' && op.delta === undefined) return pathNumber(op.unit);
    if (op.kind === 'mute' && op.mode !== 'toggle') return String(op.mode === 'mute');
    const volumes = await readJson(volumesPath(mode));
    const which = mode === 'stream' ? mix : '';
    if (op.kind === 'volume') {
      const now = volumeOf(volumes, op.channel, which);
      return now === null ? null : pathNumber(Math.min(1, Math.max(0, now + op.delta)));
    }
    const muted = mutedOf(volumes, op.channel, which);
    return muted === null ? null : String(!muted);
  }

  async function writeChannel(op) {
    const mode = await currentMode();
    if (op.mix && mode !== 'stream') return { ok: false, error: 'sonar_wrong_mode' };
    const mix = op.mix || 'monitoring';
    const value = await writeValue(op, mode, mix);
    if (value === null) return { ok: false, error: 'sonar_bad_channel' };
    const reply = await call('PUT', writePath(mode, op.channel, mix, op.kind, value));
    const outcome = writeOutcome(reply, op.channel);
    // The master answers even while Sonar's devices refuse: only a channel landing shows they work.
    if (outcome.ok && op.channel !== 'master') link.refusedOn = '';
    // The Sonar that refused, even if another request failed meanwhile and dropped `link.base`.
    else if (outcome.error === 'sonar_not_applied') link.refusedOn = addressOf(reply.base);
    return outcome;
  }

  async function writeChatMix(balance) {
    const chat = await readJson('/v1/chatMix');
    if (chat?.state !== 'enabled') return { ok: false, error: chatMixRefusal(chat?.state) };
    const reply = await call('PUT', `/v1/chatMix?balance=${pathNumber(balance)}`);
    return reply.status === 200 ? { ok: true } : { ok: false, error: 'sonar_unavailable' };
  }

  async function writeMode(target) {
    const mode = await currentMode();
    const next = target === 'toggle' ? (mode === 'stream' ? 'classic' : 'stream') : target;
    if (next === mode) return { ok: true };
    const reply = await call('PUT', `/mode/${next}`);
    return reply.status === 200 ? { ok: true } : { ok: false, error: 'sonar_unavailable' };
  }

  /**
   * Run an operation already checked by actions/registry-sonar.js:
   * { kind: 'volume', channel, mix, unit | delta } | { kind: 'mute', channel, mix, mode } |
   * { kind: 'chatMix', balance } | { kind: 'mode', mode }.
   * @returns {Promise<{ ok: boolean, error?: string }>} `error` names why when not ok
   */
  async function runAction(op) {
    if (!await isOn()) return { ok: false, error: 'sonar_off' };
    try {
      if (op.kind === 'chatMix') return await writeChatMix(op.balance);
      if (op.kind === 'mode') return await writeMode(op.mode);
      return await writeChannel(op);
    } catch (e) {
      return { ok: false, error: e?.code || 'sonar_unavailable' };
    }
  }

  // Forget the port and what it answered, so the next call asks GG (the engine stopping, a test).
  function close() { link.base = null; link.refusedOn = ''; }

  return { read, runAction, close };
}

module.exports = { createSonar, writePath, writeOutcome };
