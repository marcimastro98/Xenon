'use strict';
// Places for a widget's `place` options: searched by name in Open-Meteo's geocoding (the service
// Xenon's weather and iCUE's weather widgets already use, so a place keeps the same id there), and
// the place this PC is at (the weather's own city when the person set one, else where the PC seems
// to be), matched to an Open-Meteo place as iCUE's own weather widgets do.
//
// A place is kept as one text, `<id>;<lat>;<lon>;<name>`, so the options store holds it like any
// other value; options.js checks it, the dashboard turns it into { id, name, lat, lon }.

const { fetchJson } = require('../http/fetch-json.js');
const { resolveWeatherLocation } = require('../weather/location.js');
const { resolveManualWeatherPlace, resolveAutoLocation } = require('../weather/place-lookup.js');
const { readHubSettings } = require('../settings/read.js');

const SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const RESULTS = 8;
const TIMEOUT_MS = 4000;
const HERE_TTL_MS = 6 * 60 * 60 * 1000;
const LANG_RE = /^[a-z]{2}$/;
const NAME_MAX = 80;
const PLACE_RE = /^([1-9]\d{0,11});(-?\d{1,2}(?:\.\d{1,6})?);(-?\d{1,3}(?:\.\d{1,6})?);([^;]{1,80})$/;
const FAIL_TTL_MS = 2 * 60 * 1000;   // an unknown place (no network yet at startup) is asked again soon

/** @param {unknown} v @returns {{ id: number, lat: number, lon: number, name: string } | null} */
function parsePlace(v) {
  const m = typeof v === 'string' ? PLACE_RE.exec(v) : null;
  if (!m || clean(m[4]) !== m[4]) return null;
  const lat = Number(m[2]);
  const lon = Number(m[3]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { id: Number(m[1]), lat, lon, name: m[4] };
}

const isControl = (ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127;
const clean = (s) => [...String(s || '')].filter((ch) => !isControl(ch) && ch !== ';').join('').trim();

// "Rome, Lazio, Italy": the region only when it says more than the name.
function labelOf(r) {
  const parts = [r.name, r.admin1 && r.admin1 !== r.name ? r.admin1 : '', r.country].map(clean).filter(Boolean);
  // Cut by characters, never inside one, and without a trailing space or comma.
  return Array.from(parts.join(', ')).slice(0, NAME_MAX).join('').replace(/[\s,]+$/, '');
}

function encodePlace(r) {
  const id = Number(r.id);
  const lat = Number(r.latitude);
  const lon = Number(r.longitude);
  const name = labelOf(r);
  if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(lat) || !Number.isFinite(lon) || !name) return null;
  const value = `${id};${lat.toFixed(4)};${lon.toFixed(4)};${name}`;
  return parsePlace(value) ? value : null;
}

const langOf = (lang) => (LANG_RE.test(String(lang)) ? String(lang) : 'en');

async function geocode(name, lang, country) {
  const q = new URLSearchParams({ name, count: String(RESULTS), language: langOf(lang), format: 'json' });
  if (country) q.set('countryCode', country);
  const d = await fetchJson(`${SEARCH_URL}?${q}`, TIMEOUT_MS);
  return d && Array.isArray(d.results) ? d.results : [];
}

/** @returns {Promise<Array<{ value: string, label: string }>>} at most RESULTS places for the text */
async function searchPlaces(text, lang) {
  const name = clean(text).slice(0, NAME_MAX);
  if (name.length < 2) return [];
  return (await geocode(name, lang))
    .map((r) => ({ value: encodePlace(r), label: labelOf(r) }))
    .filter((p) => p.value);
}

// Where the weather is shown for: the person's city, else the PC's own place. Null when unknown.
async function wherePc(loc, lang) {
  if (loc.mode !== 'auto' && loc.city) {
    const p = await resolveManualWeatherPlace(loc.city, langOf(lang));
    return Number.isFinite(p.lat) ? { lat: p.lat, lon: p.lon, city: p.resolvedCity || loc.city } : null;
  }
  const p = await resolveAutoLocation();
  return p ? { lat: p.lat, lon: p.lon, city: p.location } : null;
}

const distance = (a, r) => Math.abs(a.lat - r.latitude) + Math.abs(a.lon - r.longitude);

// One answer per language and weather city: a city changed in Settings is a new question.
const here = new Map();

/** @returns {Promise<string>} this PC's place as a stored value, '' when it cannot be worked out */
async function herePlace(lang) {
  const settings = await readHubSettings().catch(() => null);
  const loc = resolveWeatherLocation(settings?.weather);
  const key = `${langOf(lang)}|${loc.mode}|${loc.city}`;
  const cached = here.get(key);
  if (cached && Date.now() - cached.at < (cached.value ? HERE_TTL_MS : FAIL_TTL_MS)) return cached.value;
  let value = '';
  try {
    const pc = await wherePc(loc, langOf(lang));
    const found = pc?.city ? await geocode(String(pc.city).split(',')[0], langOf(lang)) : [];
    const nearest = found.reduce((best, r) => (!best || distance(pc, r) < distance(pc, best) ? r : best), null);
    value = (nearest && encodePlace(nearest)) || '';
  } catch (e) {
    console.warn('[widget-options] this PC\'s place:', e?.message);
  }
  here.set(key, { value, at: Date.now() });
  return value;
}

module.exports = { parsePlace, searchPlaces, herePlace, encodePlace };
