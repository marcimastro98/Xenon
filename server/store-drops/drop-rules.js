'use strict';

// Which of the Store's news this PC is told about. A paid creation (a Supporters pack or a
// limited edition with copies left) published in the last 30 days that this PC does not have
// is news; the month's main drop (`featured: 'main'` in the catalog, the hub allows one) is
// the only one that may take the whole screen, for 14 days and only on a PC that was already
// installed when it came out. Pure: the catalog, the receipts and the clock are handed in.
// The page turns each one into a message of Bit's (js/store-catalog/catalog-drop.js).

const { contrast } = require('../shared/src/bit-color.js');

const DAY = 24 * 3600 * 1000;
const RECENT_MS = 30 * DAY;
const MAIN_MS = 14 * DAY;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/;

// The copies of a numbered drop: the hub's live `left` wins over the published pair.
function stock(lim) {
  if (!lim || typeof lim !== 'object') return null;
  const total = Math.max(0, Math.round(Number(lim.total) || 0));
  if (!total) return null;
  const claimed = Math.min(total, Math.max(0, Math.round(Number(lim.claimed) || 0)));
  const rawLeft = Number(lim.left);
  const left = Number.isFinite(rawLeft) ? Math.min(total, Math.max(0, Math.round(rawLeft))) : total - claimed;
  return { total, left, soldOut: lim.soldOut === true || left <= 0 };
}

// Free community items are never news here. `active: false` = the hub closed the drop.
function isPaidDrop(entry) {
  if (!entry || !ID_RE.test(String(entry.id))) return false;
  if (entry.limited) {
    const s = stock(entry.limited);
    return !!s && !s.soldOut && entry.limited.active !== false;
  }
  return entry.locked === true || entry.supportersOnly === true;
}

function isRecent(entry, now) {
  const at = Date.parse(entry.addedAt || '');
  if (!Number.isFinite(at) || now - at > RECENT_MS || at - now > DAY) return false;
  const until = entry.activeUntil ? Date.parse(entry.activeUntil) : NaN;
  return !(Number.isFinite(until) && until <= now);
}

// Already this PC's: a Store receipt names the entry (or one copy of its numbered drop), or
// the widget it publishes is installed. News about something they have is how this gets muted.
function isOwned(entry, installs, pkgIds) {
  const dropId = entry.limited?.dropId ? String(entry.limited.dropId) : '';
  const receipts = Array.isArray(installs) ? installs : [];
  if (receipts.some((r) => r && r.source === 'catalog' && r.sourceId
    && (r.sourceId === entry.id || (dropId && String(r.sourceId).startsWith(dropId + '-'))))) return true;
  return !!(entry.pkgId && Array.isArray(pkgIds) && pkgIds.includes(entry.pkgId));
}

// `installedDay` is settings.firstRunDay (YYYY-MM-DD); empty on an install older than the field.
function isMain(entry, now, installedDay) {
  if (entry.featured !== 'main') return false;
  const at = Date.parse(entry.addedAt || '');
  if (!Number.isFinite(at) || now - at > MAIN_MS) return false;
  const since = installedDay ? Date.parse(installedDay) : NaN;
  return !Number.isFinite(since) || at >= since;
}

// The entry's own paper and ink (the catalog's checked hex), so the news wears the colours its
// Store page has: both, and only when text can be read on it (the Store's own bar, 4.5:1).
const HEX_RE = /^#[0-9a-f]{6}$/i;
const READABLE = 4.5;
function paperOf(preview) {
  const p = preview && typeof preview === 'object' ? preview : {};
  if (!HEX_RE.test(String(p.bg)) || !HEX_RE.test(String(p.text))) return null;
  if (contrast(p.bg, p.text) < READABLE) return null;
  return { paper: { bg: p.bg, text: p.text } };
}

function wire(entry, main) {
  const s = entry.limited ? stock(entry.limited) : null;
  return {
    id: entry.id,
    name: String(entry.name || entry.id),
    description: typeof entry.description === 'string' ? entry.description : '',
    ...paperOf(entry.preview),
    tier: entry.limited ? 'limited' : 'supporters',
    ...(Number.isInteger(entry.sparks) ? { sparks: entry.sparks } : null),
    ...(s ? { left: s.left, total: s.total } : null),
    ...(entry.pkgId ? { pkgId: entry.pkgId } : null),
    addedAt: entry.addedAt,
    ...(entry.activeUntil ? { activeUntil: entry.activeUntil } : null),
    main,
  };
}

/**
 * The news, in the order they are told: limited editions first (their copies run out), then
 * the newest. At most one is `main`.
 * @param {any[]} entries the visible catalog
 * @param {{ now: number, installs?: any[], pkgIds?: string[], installedDay?: string, live?: Record<string, any> }} ctx
 *   `live` is the hub's stock by drop id (community-limited.js), where it answered
 */
function select(entries, { now, installs, pkgIds, installedDay = '', live = {} }) {
  const fresh = (Array.isArray(entries) ? entries : [])
    .filter((e) => e && typeof e === 'object')
    .map((e) => (e.limited && live[e.limited.dropId] ? { ...e, limited: { ...e.limited, ...live[e.limited.dropId] } } : e))
    .filter((e) => isPaidDrop(e) && isRecent(e, now) && !isOwned(e, installs, pkgIds))
    .sort((a, b) => (Date.parse(b.addedAt) || 0) - (Date.parse(a.addedAt) || 0));
  const main = fresh.find((e) => isMain(e, now, installedDay));
  return fresh.filter((e) => e.limited).concat(fresh.filter((e) => !e.limited)).map((e) => wire(e, e === main));
}

module.exports = { select, isPaidDrop, isRecent, isOwned, isMain, stock, RECENT_MS, MAIN_MS };
