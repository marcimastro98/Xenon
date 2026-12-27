'use strict';
// The PC's apps for a new Deck key: their names, and what a key needs to open the one picked.

const { listDeckApps, pickDeckApp } = require('./installed-apps.js');

async function list(_req, _res, { json }) {
  try {
    json({ ok: true, apps: await listDeckApps() });
  } catch (e) {
    console.warn('[deck] installed apps:', e?.message);
    json({ ok: false, error: 'unavailable', apps: [] });
  }
}

async function pick(_req, _res, { json, urlObj }) {
  try {
    const app = await pickDeckApp(String(urlObj.searchParams.get('id') || ''));
    json(app ? { ok: true, ...app } : { ok: false, error: 'not_found' });
  } catch (e) {
    console.warn('[deck] picked app:', e?.message);
    json({ ok: false, error: 'unavailable' });
  }
}

module.exports = { routes: { 'GET /deck/apps': list, 'GET /deck/app-pick': pick } };
