'use strict';
// Another app's own link, such as obsidian://open?vault=Notes (openAppLink). Part of the action
// registry: only registry.js requires this file.

// Links that open a file, a script or a shared folder: openFile and runScript have checks of
// their own for those, and a link must not go round them. The ms- and search ones are Windows
// handlers known for running what the link says.
const BLOCKED_SCHEMES = new Set([
  'file', 'smb', 'cifs', 'afp', 'nfs', 'javascript', 'vbscript', 'data', 'shell',
  'search', 'search-ms', 'ms-msdt', 'ms-officecmd', 'ms-appinstaller',
]);

/**
 * The link, ready to hand to the system. Spaces and double quotes are encoded:
 * Windows puts the link between quotes on the app's command line, and a raw quote would end it there.
 * @param {unknown} raw
 * @returns {string} '' when it is not a link Xenon opens
 */
function appLink(raw) {
  const link = String(raw ?? '').trim().replace(/ /g, '%20').replace(/"/g, '%22');
  const scheme = /^([a-z][a-z0-9+.-]+):\/\/[^\s\p{Cc}]+$/iu.exec(link)?.[1];
  return scheme && !BLOCKED_SCHEMES.has(scheme.toLowerCase()) ? link : '';
}

/**
 * @param {{ type: string, link?: string }} action a validated openAppLink
 * @param {{ openExternal: (link: string) => Promise<unknown> }} deps
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function runAppLink(action, { openExternal }) {
  const link = appLink(action.link);
  if (!link) return { ok: false, error: 'bad_app_link' };
  try {
    await openExternal(link);
    return { ok: true };
  } catch (err) {
    // The scheme alone: the rest of a link can hold a person's own text.
    console.warn('[deck] app link not opened:', link.split(':')[0], err?.code);
    return { ok: false, error: 'app_link_failed' };
  }
}

module.exports = { appLink, runAppLink };
