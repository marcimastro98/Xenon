;((root, factory) => {
  'use strict';
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  root.Xenon = root.Xenon || {};
  root.Xenon.releaseOrder = mod;
})(globalThis, () => {
  'use strict';

  /* Which of two Xenon releases is newer, betas included. ONE order for every
   * place that decides an update: the engine's check and automatic update, the
   * dashboard's update flow, the app shell's catch-up and the page that reloads
   * after an update. They used to read only x.y.z, so 5.3.2-beta.2 looked the
   * same as 5.3.2 and a beta tester was never offered the stable build.
   *
   * Semver precedence (semver.org, section 11): 5.3.1 < 5.3.2-beta.1 <
   * 5.3.2-beta.2 < 5.3.2-beta.10 < 5.3.2. Fail-closed: anything that is not a
   * release version parses to null and is never newer than anything.
   */

  const RELEASE = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;
  const NUMERIC = /^\d+$/;

  function parse(v) {
    const m = RELEASE.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] };
  }

  // One prerelease identifier against another: numbers by value and below
  // words, words by ASCII order.
  function compareIdent(a, b) {
    const an = NUMERIC.test(a);
    const bn = NUMERIC.test(b);
    if (an && bn) return Math.sign(Number(a) - Number(b));
    if (an !== bn) return an ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // -1, 0 or 1; null when either side is not a release version.
  function compare(a, b) {
    const pa = parse(a);
    const pb = parse(b);
    if (!pa || !pb) return null;
    for (let i = 0; i < 3; i++) {
      if (pa.core[i] !== pb.core[i]) return pa.core[i] < pb.core[i] ? -1 : 1;
    }
    // Same x.y.z: a release ranks above its own prereleases.
    if (!pa.pre.length || !pb.pre.length) return Math.sign(pb.pre.length - pa.pre.length);
    for (let i = 0; i < Math.min(pa.pre.length, pb.pre.length); i++) {
      const c = compareIdent(pa.pre[i], pb.pre[i]);
      if (c) return c;
    }
    return Math.sign(pa.pre.length - pb.pre.length);
  }

  function newer(a, b) {
    return compare(a, b) === 1;
  }

  function isPrerelease(v) {
    return !!parse(v)?.pre.length;
  }

  return { parse, compare, newer, isPrerelease };
});
