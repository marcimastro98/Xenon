// The Vitals pet's settings, or nothing when the pet or Vitals is switched off.

const { hub } = require('../settings/current.js');

function vitalsPetCfg() {
  const v = hub.settings && hub.settings.vitals;
  if (hub.settings && hub.settings.bitAi === false) return null; // the pet is a Bit: none while Bit and the AI are off
  return (v && v.enabled !== false && v.pet && v.pet.enabled === true) ? v.pet : null;
}

module.exports = { vitalsPetCfg };
