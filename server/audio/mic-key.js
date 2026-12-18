// The Mute microphone key of the Deck, Bit's pocket and the Xenon menu: what it asks, and a failure when
// nothing changed.

const { audioCache } = require('./device-cache.js');
const { setMicMute } = require('./mic-mute.js');

/**
 * 'mute', 'unmute' or 'toggle'. Throws when nothing changed, so the registry answers a failure and
 * the key keeps saying what is true.
 * @param {string} mode
 * @param {Parameters<typeof setMicMute>[1]} [deps]
 */
async function micMuteKey(mode, deps = {}) {
  const cache = deps.cache || audioCache;
  const want = mode === 'mute' ? true : mode === 'unmute' ? false : !cache.muted;
  if (!(await setMicMute(want, deps))) throw new Error('microphone unavailable');
  cache.muted = want;
  return { muted: want };
}

module.exports = { micMuteKey };
