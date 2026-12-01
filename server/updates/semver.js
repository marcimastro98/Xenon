'use strict';
// Version helpers for the update check. Two different questions, two answers:
// - semverNewer: is the major.minor.patch higher? For "needs at least Xenon X"
//   gates (Store entries): a beta of X has X's features, so it counts as X.
// - releaseNewer: is this release newer, betas included (5.3.2-beta.1 <
//   5.3.2-beta.2 < 5.3.2)? For deciding an update (packages/core release-order).

const releaseOrder = require('../shared/src/release-order.js');

function parseSemver(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

// True when a > b. Unparseable input on either side compares as "not newer",
// so a malformed tag can never produce a false update hint.
function semverNewer(a, b) {
  const pa = parseSemver(a), pb = parseSemver(b);
  if (!pa || !pb) return false;
  for (let i = 0; i < 3; i++) { if (pa[i] !== pb[i]) return pa[i] > pb[i]; }
  return false;
}

module.exports = {
  parseSemver, semverNewer, releaseNewer: releaseOrder.newer, isPrerelease: releaseOrder.isPrerelease,
};
