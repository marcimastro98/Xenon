'use strict';
// GET /api/community/drops: { ok, drops, unread }, the Store's news for this PC as the rules
// see them (drop-rules.js). Read-only: it applies and buys nothing, and names no file or path.
// `?pkgs=a,b` is the page's list of installed widgets, only used to leave out what is owned.
// The page asks when it opens, when it comes back into view and once an hour: there is no
// timer here, and the catalog behind it is fetched at most once per its own 45 minutes.

const engine = require('./engine-drops.js');

const PKG_RE = /^[a-z0-9][a-z0-9._-]{0,40}$/;
const MAX_PKGS = 200;

function createRead({ read }) {
  return async function answer(_req, _res, { json, urlObj }) {
    const pkgs = String(urlObj.searchParams.get('pkgs') || '').split(',').filter((id) => PKG_RE.test(id)).slice(0, MAX_PKGS);
    let out = null;
    try { out = await read(pkgs); } catch { out = null; }
    json(out || { ok: false, drops: [], unread: 0 });
  };
}

module.exports = {
  routes: { 'GET /api/community/drops': createRead(engine) },
  createRead,
};
