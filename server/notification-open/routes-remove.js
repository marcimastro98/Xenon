'use strict';
// Removing notifications from Xenon's feed: one swiped away, or all of them. Every open dashboard hears
// it; the PC's own notification center is not touched.

const winNotif = require('./winnotif.js');
const { remove } = require('./feed-removal.js');

const MAX_BODY_BYTES = 2048;
const IDS_MAX = 30;   // the feed holds no more

function parse(text) {
  let body = null;
  try { body = JSON.parse(text); } catch { return null; }
  const ids = Array.isArray(body?.ids) ? body.ids : [];
  if (!ids.length || ids.length > IDS_MAX || !ids.every((id) => Number.isSafeInteger(id) && id > 0)) return null;
  return { ids, all: body.all === true };
}

async function removeRoute(req, _res, { json, readBody }) {
  const asked = parse(await readBody(req, MAX_BODY_BYTES).catch(() => ''));
  if (!asked) { json({ ok: false, error: 'bad_request' }); return; }
  try {
    // One that is gone already (another screen was faster) is what was asked for.
    if (await remove(asked.ids, { all: asked.all })) winNotif.announce();
    json({ ok: true });
  } catch {
    winNotif.announce();   // off the feed all the same, only not remembered
    json({ ok: false, error: 'write_failed' });
  }
}

module.exports = { routes: { 'POST /notifications/windows/remove': removeRoute }, parse };
