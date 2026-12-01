// The release the beta track is offered: the newest published one of GitHub's list, betas
// included. Drafts are never offered (they are not public), nor is a tag that is not a
// release version; a stable release newer than every beta wins.

const { parseSemver, releaseNewer } = require('./semver.js');

/**
 * @param {unknown} list GitHub's answer to /releases
 * @returns {any} the newest release, or null
 */
function newestRelease(list) {
  let best = null;
  for (const rel of Array.isArray(list) ? list : []) {
    if (!rel || rel.draft === true) continue;
    const tag = String(rel.tag_name || '');
    if (!parseSemver(tag)) continue;
    if (!best || releaseNewer(tag, best.tag_name)) best = rel;
  }
  return best;
}

module.exports = { newestRelease };
