// A widget reading the files and folders its manifest declares (widget-sdk/files.js), relayed by the
// dashboard host for a frame it runs. Needs the `files` grant (which safe mode and a suspend empty)
// and the manifest's own list; read only. In CSRF_MUTATION_PATHS and the Sec-Fetch-Site gate like
// /sdk/fetch, so no other site can drive it.

const { readBody } = require('../http/read-body.js');
const { sdkFeatureEnabled, sdkGrantsFor } = require('./grants.js');
const { readDeclared } = require('./files.js');

const ITEMS_MAX = 16;              // paths one beat may ask about
const CONTENT_BUDGET = 4 * 1024 * 1024;   // text one answer may carry; the rest waits for the next beat

/** @type {Record<string, (req: any, res: any, context: any, engine?: any) => Promise<void>>} */
const branches = {
  'POST /sdk/files': async (req, _res, { json }, { sdkPackagesCached }) => {
    let body;
    try { body = JSON.parse(await readBody(req, 32 * 1024) || '{}'); } catch { body = null; }
    const pkgId = String(body?.pkg || '');
    const items = Array.isArray(body?.items) ? body.items.slice(0, ITEMS_MAX) : null;
    if (!items || !sdkFeatureEnabled() || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(pkgId) || !sdkGrantsFor(pkgId).streams.includes('files')) {
      json({ ok: false, error: 'not_allowed' });
      return;
    }
    const pkg = (await sdkPackagesCached()).packages.find((p) => p.id === pkgId);
    // Only what the person approved: a later version that adds a path reads nothing new until they allow it.
    const approved = sdkGrantsFor(pkgId).files;
    const files = Array.isArray(pkg?.files) ? pkg.files.filter((f) => approved.includes(`${f.kind}:${f.path}`)) : [];
    if (!files.length) { json({ ok: false, error: 'not_allowed' }); return; }
    let budget = CONTENT_BUDGET;
    const out = [];
    for (const it of items) {
      const asked = it && typeof it.path === 'string' ? it.path : '';
      let r;
      try { r = await readDeclared(files, asked, it && Number.isFinite(it.since) ? it.since : null); }
      catch { r = { ok: false, error: 'unreadable' }; }
      if (typeof r.content === 'string') {
        if (r.content.length > budget) r = { ok: false, error: 'later', path: r.path };
        else budget -= r.content.length;
      }
      out.push({ asked, ...r });
    }
    json({ ok: true, items: out });
  },
};

module.exports = { branches };
