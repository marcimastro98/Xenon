'use strict';
// Places a person searches for a widget's `place` option (Store → Installed → Options), by name.
// Read only; a paired device searches too, as it sets any other option.

const { searchPlaces } = require('./places.js');

const Q_MAX = 80;

async function search(_req, _res, { json, urlObj }) {
  const q = String(urlObj.searchParams.get('q') || '').slice(0, Q_MAX);
  const lang = String(urlObj.searchParams.get('lang') || 'en');
  try {
    json({ ok: true, places: await searchPlaces(q, lang) });
  } catch (e) {
    console.warn('[widget-options] place search:', e?.message);
    json({ ok: false, error: 'unavailable', places: [] });
  }
}

module.exports = { routes: { 'GET /widget-options/places': search } };
