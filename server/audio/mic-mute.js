// Mutes or unmutes the microphone.

const { audioCache } = require('./device-cache.js');
const { svvExec } = require('./svv-exec.js');

// Required when first needed: info-read.js pulls in the speech and app-icon code.
const readDevices = () => require('./info-read.js').getAudioInfo();

/**
 * Resolves true once the system took the change, false when it could not (no microphone, a failed
 * command). The devices are read first when nothing has read them yet: with no dashboard open
 * ("widgets only", a Deck key, Bit's pocket) the cache is empty and the press used to do nothing.
 * @param {boolean} mute
 * @param {{ cache?: typeof audioCache, exec?: (args: string[]) => Promise<unknown>, read?: () => Promise<unknown> }} [deps]
 * @returns {Promise<boolean>}
 */
async function setMicMute(mute, deps = {}) {
  const cache = deps.cache || audioCache;
  const exec = deps.exec || svvExec;
  const read = deps.read || readDevices;
  const action = mute ? '/Mute' : '/Unmute';
  if (!cache.micId && !cache.speakerName) {
    try { await read(); } catch (e) { console.error('[mic] could not read the audio devices:', e instanceof Error ? e.message : e); }
  }
  // The cached mic CLI ID works regardless of the Windows display language; the generic
  // 'DefaultCaptureDevice' selector is the last resort when only the speaker is known.
  const target = cache.micId || (cache.speakerName ? 'DefaultCaptureDevice' : '');
  if (!target) return false;
  try {
    await exec([action, target]);
    return true;
  } catch (e) {
    console.error('[mic]', e instanceof Error ? e.message : e);
    return false;
  }
}

module.exports = { setMicMute };
