// Which Store entries cannot work on this computer's system. A review tags an entry `no-macos`
// or `no-linux` when it needs data that system never gives (the xenon-hub skill's os-check),
// and the Store shows it dimmed with the reason instead of installing a tile that stays empty.
'use strict';

const OS_TAGS = Object.freeze({
  darwin: Object.freeze({ tag: 'no-macos', os: 'macos' }),
  linux: Object.freeze({ tag: 'no-linux', os: 'linux' }),
});

/**
 * The system an entry does not work on, when that is the one Xenon runs on; null otherwise.
 * @param {any} entry a catalog entry
 * @param {string} platform a Node platform name ('win32', 'darwin', 'linux')
 * @returns {'macos' | 'linux' | null}
 */
function notHereOn(entry, platform) {
  const rule = Object.hasOwn(OS_TAGS, platform) ? OS_TAGS[/** @type {'darwin'|'linux'} */ (platform)] : null;
  if (!rule || !entry || !Array.isArray(entry.tags)) return null;
  return entry.tags.includes(rule.tag) ? /** @type {'macos' | 'linux'} */ (rule.os) : null;
}

module.exports = { OS_TAGS, notHereOn };
