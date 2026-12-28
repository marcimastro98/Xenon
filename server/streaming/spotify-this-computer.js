'use strict';
// Which of the account's Spotify devices is the computer Xenon runs on. The desktop app names
// itself after the computer, so the name picks it out even with a phone or a speaker in the list.

/** The one computer that carries one of these names. Two with the same name are told apart by
 * nothing here, so neither is it.
 * @template {{ type?: string, name?: string }} D
 * @param {D[]} devices @param {string[]} names @returns {D | null} */
function namedAsThisComputer(devices, names) {
  const mine = new Set(names.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean));
  const found = devices.filter((d) => String(d?.type || '').toLowerCase() === 'computer' && mine.has(String(d.name || '').trim().toLowerCase()));
  return found.length === 1 ? found[0] : null;
}

/** Spotify's own answer with `this_computer` on every device. */
function markThisComputer(data, names) {
  if (!Array.isArray(data?.devices)) return data;
  const mine = namedAsThisComputer(data.devices, names);
  return { ...data, devices: data.devices.map((d) => (d && typeof d === 'object' ? { ...d, this_computer: d === mine } : d)) };
}

module.exports = { namedAsThisComputer, markThisComputer };
