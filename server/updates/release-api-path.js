'use strict';
// Which GitHub release a download for this install comes from. A stable build
// takes the newest release; a beta build takes ITS OWN release, so a beta never
// pairs with the stable helper, capture engine or app setup. GitHub's
// "latest" never returns a beta, and a beta's tag is always v<its version>.
//
// Its own pattern, not packages/core release-order: release-asset-cli.js runs
// from the installers before server/shared exists on a new install.

const BETA_VERSION = /^v?\d+\.\d+\.\d+-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*$/;

function isBetaVersion(version) {
  return BETA_VERSION.test(String(version || '').trim());
}

function releaseApiPath(appVersion) {
  const v = String(appVersion || '').trim().replace(/^v/i, '');
  return isBetaVersion(v) ? `releases/tags/v${v}` : 'releases/latest';
}

module.exports = { isBetaVersion, releaseApiPath };
