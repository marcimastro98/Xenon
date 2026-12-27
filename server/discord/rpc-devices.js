'use strict';
// The microphone and the headphones Discord uses in a call: the ones it offers now, the chosen one,
// and choosing another. Discord keeps the choice after Xenon disconnects.

const MAX_DEVICES = 40;
const MAX_NAME = 80;
const SIDES = Object.freeze(['input', 'output']);

const text = (value) => (typeof value === 'string' ? value : '');

// `chosen` is '' when the device picked in Discord is not connected: Discord lists only what is there.
function deviceSide(side) {
  const raw = Array.isArray(side?.available_devices) ? side.available_devices : [];
  const list = raw.filter((d) => d && text(d.id)).slice(0, MAX_DEVICES)
    .map((d) => ({ id: d.id, name: text(d.name).slice(0, MAX_NAME) || d.id }));
  const chosen = text(side?.device_id);
  return { chosen: list.some((d) => d.id === chosen) ? chosen : '', list };
}

function makeDevices({ command }) {
  let seen = '';
  let rev = Date.now();          // never one a page still has from before a restart

  // A number that changes when a device is chosen, plugged in or taken away: it travels with the live
  // voice state, so a tile knows when to ask for the names, which do not.
  function deviceRev(vs) {
    const now = JSON.stringify([deviceSide(vs?.input), deviceSide(vs?.output)]);
    if (now !== seen) { seen = now; rev += 1; }
    return rev;
  }

  async function audioDevices() {
    try {
      const vs = await command('GET_VOICE_SETTINGS');
      return { ok: true, input: deviceSide(vs?.input), output: deviceSide(vs?.output) };
    } catch (e) { return { ok: false, error: e?.message || 'discord_failed' }; }
  }

  // Read first: a device unplugged since the list was drawn gets a named error.
  async function setDevice(side, id) {
    if (!SIDES.includes(side)) return { ok: false, error: 'bad_device' };
    const vs = await command('GET_VOICE_SETTINGS');
    if (!deviceSide(vs?.[side]).list.some((d) => d.id === id)) return { ok: false, error: 'device_gone' };
    await command('SET_VOICE_SETTINGS', { [side]: { device_id: id } });
    return { ok: true };
  }

  return { audioDevices, setDevice, deviceRev };
}

module.exports = { makeDevices };
