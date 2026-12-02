'use strict';
// The paid packs' descriptions in the Store's other languages. The hub keeps one English text
// per entry; the site keeps the translations in /catalog/text.json, each beside the English it
// was made from (tools/catalog-text.mjs). An entry carries a translation only while that English
// is still its description, so a text changed on the hub shows the new English, never an old
// translation. Nothing here blocks the Store: a read returns the copy at hand and refreshes it
// in the background, and with no copy the descriptions stay in English.
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('../files/atomic-write');
const { fetchText } = require('./catalog-fetch.js');
const { DESCRIPTION_MAX } = require('./description-limit.js');
const { normalizeCodeId } = require('./catalog-entry-clean.js');

const TEXT_URL = 'https://xenon-app.com/catalog/text.json';
// The site's languages besides English, then the app's own four (tools/catalog-text.mjs TEXT_LANGS).
const LANGS = ['it', 'es', 'fr', 'ja', 'ko', 'zh', 'de', 'nl', 'pt', 'ru'];
const TTL_MS = 45 * 60 * 1000;                         // as the catalog's own copy
const RETRY_MS = 5 * 60 * 1000;                        // after a failed fetch with nothing at hand
const MAX_ROWS = 400;

let _cache = null;      // { texts, fetchedAt, etag }
let _pending = null;
let _triedAt = 0;
let _file = null;       // set by initCache(); until then nothing is fetched (unit tests)
let _fetchImpl = fetchText;

// Rebuilt key by key: an id the catalog would accept, then only the known languages, as
// non-empty strings no longer than a description may be.
function normalizeTexts(raw) {
  const out = Object.create(null);
  const rows = raw && typeof raw === 'object' ? raw.entries : null;
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return out;
  for (const id of Object.keys(rows).slice(0, MAX_ROWS)) {
    const row = rows[id];
    if (normalizeCodeId(id) !== id || !row || typeof row !== 'object') continue;
    if (typeof row.en !== 'string' || !row.en || row.en.length > DESCRIPTION_MAX) continue;
    const clean = { en: row.en };
    for (const lang of LANGS) {
      const s = row[lang];
      if (typeof s === 'string' && s && s.length <= DESCRIPTION_MAX) clean[lang] = s;
    }
    out[id] = clean;
  }
  return out;
}

// Each entry whose description is still the English a translation was made from gets
// `descriptions: { it, es, ... }`; every other entry is returned as it was.
function withTranslations(entries, texts) {
  if (!texts || !Array.isArray(entries)) return entries;
  return entries.map((e) => {
    const row = e && texts[e.id];
    if (!row || row.en !== e.description) return e;
    const descriptions = {};
    for (const lang of LANGS) if (row[lang]) descriptions[lang] = row[lang];
    return Object.keys(descriptions).length ? { ...e, descriptions } : e;
  });
}

// Best effort: the memory copy still serves this run.
async function persist() {
  if (!_file || !_cache) return;
  try { await writeFileAtomic(_file, JSON.stringify({ entries: _cache.texts })); } catch { /* kept in memory */ }
}

// Never rejects: a failure keeps the copy at hand.
function refresh() {
  if (_pending) return _pending;
  _triedAt = Date.now();
  _pending = (async () => {
    try {
      const resp = await _fetchImpl(TEXT_URL, _cache?.etag ? { etag: _cache.etag } : null);
      if (resp.notModified && _cache) { _cache.fetchedAt = Date.now(); return; }
      const texts = normalizeTexts(JSON.parse(resp.text || ''));
      _cache = { texts, fetchedAt: Date.now(), etag: resp.etag || '' };
      await persist();
    } catch { /* offline or a bad file: the copy at hand stays */ }
    finally { _pending = null; }
  })();
  return _pending;
}

// The translations at hand. A copy past its TTL, or none at all, is refreshed for the next read.
function current() {
  if (!_file) return null;
  const now = Date.now();
  const due = _cache ? now - _cache.fetchedAt >= TTL_MS : now - _triedAt >= RETRY_MS;
  if (due && now - _triedAt >= RETRY_MS / 5) refresh();
  return _cache ? _cache.texts : null;
}

// The last copy from disk, re-checked like a fresh fetch and due at once.
function initCache(dataDir) {
  if (!dataDir) return;
  _file = path.join(dataDir, 'community-catalog-text-cache.json');
  try { _cache = { texts: normalizeTexts(JSON.parse(fs.readFileSync(_file, 'utf8'))), fetchedAt: 0, etag: '' }; }
  catch { /* absent or corrupt: no translations until the first fetch */ }
}

module.exports = {
  TEXT_URL, LANGS, normalizeTexts, withTranslations, current, refresh, initCache,
  _setFetcher(fn) { _fetchImpl = fn || fetchText; },
  _reset() { _cache = null; _pending = null; _triedAt = 0; _file = null; _fetchImpl = fetchText; },
};
