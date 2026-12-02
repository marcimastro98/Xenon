'use strict';
/**
 * Antigravity (`agy`) CLI service: resolves the executable, parses quota windows
 * from `agy usage` and saved chats from `agy conversations list`, and caches snapshots.
 */

const { spawn } = require('node:child_process');
const claudeRun = require('../claude-code/claude-run.js');
const { asLaunch, isFile } = require('../ai/cli-find-codex.js');
const { aggregateLocalUsage } = require('./agy-usage-local.js');
const { listBrainConversations } = require('./agy-history.js');

const CACHE_TTL_MS = 30_000;
const CMD_TIMEOUT_MS = 15_000;
const MAX_CONVERSATIONS = 20;

let _exeCache = null;
let _snapshotCache = { at: 0, data: null };
let _inFlight = null;

/** Resolves and caches the `agy` executable path (with `.exe` preference on Windows). */
async function resolveAgy() {
  if (_exeCache && (_exeCache.pre.length || await isFile(_exeCache.cmd))) return _exeCache;
  _exeCache = null;
  const win = process.platform === 'win32';
  for (const hit of await claudeRun.whichRaw('agy')) {
    const low = hit.toLowerCase();
    if (win ? low.endsWith('.exe') : !low.endsWith('.cmd') && !low.endsWith('.ps1')) {
      return (_exeCache = win ? { cmd: hit, pre: [] } : await asLaunch(hit));
    }
  }
  return null;
}

function runAgy(exe, args) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(exe.cmd, exe.pre.concat(args), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: String((e && e.message) || e) });
      return;
    }
    let stdout = '', stderr = '', done = false;
    const finish = (code) => { if (!done) { done = true; clearTimeout(timer); resolve({ code, stdout, stderr }); } };
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish(-1); }, CMD_TIMEOUT_MS);
    child.stdout.on('data', (d) => { if (stdout.length < 256 * 1024) stdout += d; });
    child.stderr.on('data', (d) => { if (stderr.length < 32 * 1024) stderr += d; });
    child.on('error', () => finish(-1));
    child.on('close', finish);
  });
}

/**
 * Parses tab-separated quota rows from `agy usage` into Gemini and Claude/GPT buckets.
 * Ignores epoch placeholder timestamps (`1970-...`) emitted when a window has not started.
 */
function parseUsage(out) {
  const buckets = { gemini: { fiveHour: null, weekly: null }, claudeGpt: { fiveHour: null, weekly: null } };
  let found = false;
  for (const line of String(out || '').split(/\r?\n/)) {
    const cols = line.split('\t').map((c) => c.trim());
    if (cols.length < 3) continue;
    const pctMatch = cols[2].match(/^(\d+(?:\.\d+)?)%$/);
    if (!pctMatch) continue;
    found = true;
    const entry = {
      remainingPct: Math.max(0, Math.min(100, Number(pctMatch[1]))),
      resetAt: cols[3] && !cols[3].startsWith('1970-') ? cols[3] : '',
    };
    const group = /claude|gpt/i.test(cols[0]) ? 'claudeGpt' : 'gemini';
    const win = /five hour|5h/i.test(cols[1]) ? 'fiveHour' : 'weekly';
    buckets[group][win] = entry;
  }
  return found ? buckets : null;
}

function parseModels(out) {
  const seen = new Set();
  for (const line of String(out || '').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || /^(available|model|id|name|---)/i.test(t)) continue;
    for (const m of t.matchAll(/\b(?:gemini|claude|gpt|o[134])[a-z0-9._:-]{1,55}\b/gi)) {
      seen.add(m[0]);
    }
    const tok = t.split(/[\s\t]+/)[0];
    if (/^[a-z0-9][a-z0-9._:-]{2,63}$/i.test(tok) && /[-.]/.test(tok)) seen.add(tok);
  }
  return Array.from(seen).slice(0, 20);
}

/** Parses `agy conversations list` output and sorts active sessions before idle ones. */
function parseConversations(out) {
  const items = [];
  let totalCount = 0;
  let totalSize = '';
  for (const line of String(out || '').split(/\r?\n/)) {
    const head = line.match(/^Saved conversations:\s*(\d+)\s*\(total\s+([^)]+)\)/i);
    if (head) {
      totalCount = Number(head[1]) || 0;
      totalSize = head[2].trim();
      continue;
    }
    const row = line.match(/^([0-9a-f-]{8,64})\s+(.+?)\s+(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+(active|idle)(?:\s+(.*))?$/i);
    if (!row) continue;
    items.push({
      id: row[1],
      size: row[2].trim(),
      modified: row[3].trim(),
      status: row[4].toLowerCase(),
      title: (row[5] || '').trim().slice(0, 120),
    });
  }
  items.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return b.modified.localeCompare(a.modified);
  });
  return { totalCount: totalCount || items.length, totalSize, items: items.slice(0, MAX_CONVERSATIONS) };
}

async function fetchSnapshot() {
  const exe = await resolveAgy();
  if (!exe) {
    return { ok: true, installed: false, loggedIn: false, version: '', usage: null, models: [], conversations: { totalCount: 0, totalSize: '', items: [] }, refreshedAt: Date.now() };
  }
  const [ver, usageRes, convRes, modelsRes, localUsage, brainConvs] = await Promise.all([
    runAgy(exe, ['--version']),
    runAgy(exe, ['usage']),
    runAgy(exe, ['conversations', 'list']),
    runAgy(exe, ['models']),
    aggregateLocalUsage(),
    listBrainConversations(),
  ]);
  const version = (String(ver.stdout).match(/\d+\.\d+\.\d+/) || [''])[0];
  const usageText = String(usageRes.stdout || '') + '\n' + String(usageRes.stderr || '');
  const notLoggedIn = /not logged in|please log ?in|sign ?in|unauthori[sz]ed/i.test(usageText);
  const usage = parseUsage(usageRes.stdout);
  const loggedIn = notLoggedIn ? false : usage != null;
  const parsedModels = parseModels(modelsRes.stdout);
  const usedModels = (localUsage && Array.isArray(localUsage.models)) ? localUsage.models.map((m) => m.name) : [];
  const models = Array.from(new Set([...parsedModels, ...usedModels])).filter((m) => m && m !== 'unknown').slice(0, 20);
  const conversations = parseConversations(convRes.stdout);
  const byId = new Map(conversations.items.map((c) => [c.id, c]));
  for (const b of brainConvs) {
    const hit = byId.get(b.id);
    if (hit) {
      if (!hit.title && b.title) hit.title = b.title;
      if (b.modified > hit.modified) hit.modified = b.modified;
    } else {
      byId.set(b.id, b);
    }
  }
  conversations.items = Array.from(byId.values())
    .sort((a, b) => (a.status !== b.status ? (a.status === 'active' ? -1 : 1) : b.modified.localeCompare(a.modified)))
    .slice(0, MAX_CONVERSATIONS);
  conversations.totalCount = Math.max(conversations.totalCount, byId.size);
  return { ok: true, installed: true, loggedIn, version, usage, models, localUsage, conversations, refreshedAt: Date.now() };
}

/** Returns a cached or freshly fetched Antigravity status snapshot (dedupes concurrent refreshes). */
async function getSnapshot({ refresh = false, cachedOnly = false } = {}) {
  if (cachedOnly && _snapshotCache.data) return _snapshotCache.data;
  if (!refresh && _snapshotCache.data && Date.now() - _snapshotCache.at < CACHE_TTL_MS) {
    return _snapshotCache.data;
  }
  if (_inFlight) return _inFlight;
  _inFlight = fetchSnapshot()
    .then((data) => {
      _snapshotCache = { at: Date.now(), data };
      return data;
    })
    .finally(() => { _inFlight = null; });
  return _inFlight;
}

module.exports = { getSnapshot, parseUsage, parseModels, parseConversations, resolveAgy };
