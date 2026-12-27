'use strict';
// What stands between this PC and the frame rate of its games, known with no game running:
//   { reader: false }       no frame reader is installed
//   { access: 'rights' }    Windows does not let it read
//   { access: 'signin' }    allowed, from the next Windows sign-in (sensor-service/fps-access.js)
//   null                    it reads, or it is not known yet
// On Windows the first two are put right by the one key of Settings, Performance
// (js/system/sensor-access.js), so the tiles that show FPS offer it (canTurnOn).

const ask = (fn) => { try { return fn(); } catch { return undefined; } };

function fpsBlocked(fps, access) {
  if (ask(() => fps.isAvailable()) === false) return { reader: false };
  const state = ask(() => access());
  return state === 'signin' || state === 'rights' ? { access: state } : null;
}

function canTurnOn(fps, access) {
  if (fps?.backend !== 'presentmon') return false;
  const blocked = fpsBlocked(fps, access);
  return !!blocked && blocked.access !== 'signin';
}

module.exports = { fpsBlocked, canTurnOn };
