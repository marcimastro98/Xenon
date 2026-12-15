'use strict';
// SteelSeries GG Sonar actions, checked before anything reaches the mixer: the channel is one of
// Sonar's six, a volume is a number taken as 0..100 (set, or a step up or down) and a chat mix as
// -100..100 (clamped: Sonar ignores a volume above 1 and refuses a balance outside -1..1), and a
// mix is named only for stream mode. Part of the action registry: only registry.js requires this file.

const {
  SONAR_CHANNELS, SONAR_MIXES, numberOf, unitFromPct, balanceFromPct,
} = require('../audio/sonar-values.js');

const MUTE_MODES = Object.freeze(['toggle', 'mute', 'unmute']);
// A volume is set, or moved up or down by `value` points from where it is (a Deck key held down).
const VOLUME_STEPS = Object.freeze(['set', 'up', 'down']);
const MODE_TARGETS = Object.freeze(['toggle', 'classic', 'stream']);

const refused = (error) => ({ ok: false, error });

// The channel and the optional mix of a volume or mute. Whether the mix fits the mode Sonar is in
// can only be known at the mixer (sonar_wrong_mode, audio/sonar-client.js).
function targetOf(action) {
  if (!SONAR_CHANNELS.includes(action.channel)) return { error: 'sonar_bad_channel' };
  const mix = action.mix || '';
  if (mix && !SONAR_MIXES.includes(mix)) return { error: 'sonar_bad_mix' };
  return { channel: action.channel, mix: mix || null };
}

/**
 * A catalog-validated Sonar action → the operation the client runs, or a refusal.
 * @param {Record<string, string>} action
 * @returns {{ ok: boolean, op?: object, error?: string }} `op` when ok, `error` when not
 */
function checkSonarAction(action) {
  const type = action?.type;
  if (type === 'sonarVolume' || type === 'sonarMute') {
    const target = targetOf(action);
    if (target.error) return refused(target.error);
    if (type === 'sonarMute') {
      if (!MUTE_MODES.includes(action.mode)) return refused('sonar_bad_value');
      return { ok: true, op: { kind: 'mute', channel: target.channel, mix: target.mix, mode: action.mode } };
    }
    const step = action.mode || 'set';
    const pct = numberOf(action.value);
    if (!VOLUME_STEPS.includes(step) || pct === null) return refused('sonar_bad_value');
    if (step === 'set') return { ok: true, op: { kind: 'volume', channel: target.channel, mix: target.mix, unit: unitFromPct(pct) } };
    // A step is a distance: its sign comes from up or down, never from the number.
    const delta = (step === 'up' ? 1 : -1) * unitFromPct(Math.abs(pct));
    return { ok: true, op: { kind: 'volume', channel: target.channel, mix: target.mix, delta } };
  }
  if (type === 'sonarChatMix') {
    const pct = numberOf(action.value);
    if (pct === null) return refused('sonar_bad_value');
    return { ok: true, op: { kind: 'chatMix', balance: balanceFromPct(pct) } };
  }
  if (type === 'sonarMode') {
    if (!MODE_TARGETS.includes(action.mode)) return refused('sonar_bad_value');
    return { ok: true, op: { kind: 'mode', mode: action.mode } };
  }
  return refused('unsupported');
}

// Check, then hand the operation to the `sonar` dep (audio/sonar-watch.js sonarAction).
async function runSonarAction(action, dep) {
  const checked = checkSonarAction(action);
  if (!checked.ok) return checked;
  if (typeof dep !== 'function') return refused('sonar_unavailable');
  const r = await dep(checked.op);
  return r?.ok === true ? { ok: true } : refused(r?.error || 'sonar_unavailable');
}

module.exports = { checkSonarAction, runSonarAction };
