'use strict';
// What Sonar answers, turned into the `sonar` stream: its mode, every channel as a whole percent
// with its mute, both mixes in stream mode, and the chat mix. Pure functions of the replies.

const { SONAR_CHANNELS, SONAR_MIXES, SONAR_OFF_STATE, pctFromUnit, pctFromBalance } = require('./sonar-values.js');

const CHAT_STATE_RE = /^[A-Za-z]{1,40}$/;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// GET /mode answers a JSON string. Anything else is not a mode Xenon knows.
function modeOf(body) {
  const m = typeof body === 'string' ? body.trim().toLowerCase() : '';
  return m === 'classic' || m === 'stream' ? m : '';
}

// One channel, or null when Sonar did not report it. Stream mode spells the mute `isMuted` in
// writes; reads were measured as `muted`, and either is taken.
function channelOf(id, src) {
  if (!isObject(src)) return null;
  return { id, volume: pctFromUnit(src.volume), muted: src.muted === true || src.isMuted === true };
}

// The source of one channel in /volumeSettings/<mode>: the master under `masters`, the rest
// under `devices.<role>`, each keyed by `classic` or by `stream.<mix>`.
function sourceOf(volumes, id, mix) {
  const holder = id === 'master' ? volumes.masters : (isObject(volumes.devices) ? volumes.devices[id] : null);
  if (!isObject(holder)) return null;
  if (!mix) return holder.classic;
  return isObject(holder.stream) ? holder.stream[mix] : null;
}

function channelsOf(volumes, mix) {
  if (!isObject(volumes)) return [];
  return SONAR_CHANNELS.map((id) => channelOf(id, sourceOf(volumes, id, mix))).filter(Boolean);
}

// GET /v1/chatMix. Usable only while its state is "enabled" (GG 125 also says
// "differentDeviceSelected" and "noDeviceSelected"); -100 is all game, +100 all chat.
function chatMixOf(body) {
  if (!isObject(body)) return { available: false, balance: 0, state: '' };
  const state = typeof body.state === 'string' && CHAT_STATE_RE.test(body.state) ? body.state : 'unknown';
  return { available: state === 'enabled', balance: pctFromBalance(body.balance), state };
}

/**
 * The live stream. In stream mode `channels` is the monitoring mix (what the person hears) and
 * `mixes` carries both. Channel volumes already include the master: that is how Sonar reports them.
 * @param {string} mode 'classic' | 'stream'
 * @param {any} volumes the reply of /volumeSettings/classic or /volumeSettings/streamer
 * @param {any} chat the reply of /v1/chatMix, or null when it could not be read
 * @param {string} [error] a write that was not applied, said until the next one is
 */
function shapeState(mode, volumes, chat, error) {
  const out = { enabled: true, connected: true, mode, channels: [], chatMix: chatMixOf(chat) };
  if (mode === 'stream') {
    const mixes = Object.fromEntries(SONAR_MIXES.map((mix) => [mix, channelsOf(volumes, mix)]));
    out.channels = mixes.monitoring;
    out.mixes = mixes;
  } else {
    out.channels = channelsOf(volumes, '');
  }
  if (error) out.error = error;
  return out;
}

// The stream while Sonar is switched off in Settings: a fresh copy a caller may change.
function offState() {
  return { ...SONAR_OFF_STATE, channels: [], chatMix: { ...SONAR_OFF_STATE.chatMix } };
}

// The stream while Sonar cannot be read: on in Settings, not connected, and why.
function unreachableState(error) {
  return { enabled: true, connected: false, mode: '', channels: [], chatMix: chatMixOf(null), error };
}

// The mute a channel has now, for a toggle; null when Sonar did not report the channel.
function mutedOf(volumes, id, mix) {
  const ch = isObject(volumes) ? channelOf(id, sourceOf(volumes, id, mix)) : null;
  return ch ? ch.muted : null;
}

// The volume a channel has now (0..1), for a step up or down; null when Sonar did not report it.
function volumeOf(volumes, id, mix) {
  const src = isObject(volumes) ? sourceOf(volumes, id, mix) : null;
  return isObject(src) && Number.isFinite(src.volume) ? Math.min(1, Math.max(0, src.volume)) : null;
}

module.exports = { modeOf, chatMixOf, shapeState, unreachableState, offState, mutedOf, volumeOf };
