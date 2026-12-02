'use strict';
// What the Antigravity tile shows, in one payload: whether agy is there and signed in, its models,
// its saved conversations, the usage its transcripts record, the live sessions and cards from the
// hooks, and the tile's own turns. The program is asked only while a dashboard shows the tile,
// and each answer is kept a while: `agy models` and `agy conversations list` are separate
// processes. Nothing here runs `agy usage`: it is not a documented command.

const { resolveAntigravity, workDir } = require('../ai/cli-places.js');
const { antigravityStatus, antigravityModels } = require('../ai/cli-antigravity.js');
const { childEnv, run } = require('../ai/cli-run.js');
const transcripts = require('./transcripts.js');

const STATUS_KEEP_MS = 5 * 60 * 1000;
const LIST_KEEP_MS = 60 * 1000;
const USAGE_KEEP_MS = 60 * 1000;
const LIST_TIMEOUT_MS = 15000;
const MAX_CONVERSATIONS = 20;

/**
 * `agy conversations list` (https://antigravity.google/docs/cli/conversations/): a line
 * `Saved conversations: N (total X MB)`, then rows of ID, SIZE, MODIFIED, STATUS, TITLE.
 */
function parseConversations(out) {
  const items = [];
  let total = 0;
  for (const line of String(out || '').split(/\r?\n/)) {
    const head = /^Saved conversations:\s*(\d+)/i.exec(line);
    if (head) { total = Number(head[1]) || 0; continue; }
    const row = /^\s*([0-9A-Za-z-]{8,64})\s+(.+?)\s+(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2})\S*\s+(active|idle)\b\s*(.*)$/i.exec(line);
    if (!row) continue;
    items.push({ id: row[1], modified: row[3].replace('T', ' '), active: row[4].toLowerCase() === 'active', title: row[5].trim().slice(0, 120) });
  }
  items.sort((a, b) => (a.active !== b.active ? (a.active ? -1 : 1) : b.modified.localeCompare(a.modified)));
  return { total: total || items.length, items: items.slice(0, MAX_CONVERSATIONS) };
}

/** A value read at most once per `keepMs`, one read at a time; a failed read keeps the last. */
function kept(keepMs, read) {
  let at = 0;
  let value = null;
  let inFlight = null;
  return (fresh = false) => {
    if (!fresh && value && Date.now() - at < keepMs) return Promise.resolve(value);
    if (!inFlight) {
      inFlight = Promise.resolve().then(read).then((v) => { value = v; at = Date.now(); return v; })
        .catch(() => value).finally(() => { inFlight = null; });
    }
    return inFlight;
  };
}

const status = kept(STATUS_KEEP_MS, async () => {
  const exe = await resolveAntigravity();
  return exe ? antigravityStatus(exe) : { installed: false, loggedIn: false, version: '' };
});

const conversations = kept(LIST_KEEP_MS, async () => {
  const exe = await resolveAntigravity();
  if (!exe) return { total: 0, items: [] };
  const r = await run(exe, ['conversations', 'list', '--sort', 'age', '--limit', String(MAX_CONVERSATIONS)],
    { env: childEnv('antigravity'), timeoutMs: LIST_TIMEOUT_MS, cwd: await workDir() });
  return r.code === 0 ? parseConversations(r.stdout) : { total: 0, items: [] };
});

const usage = kept(USAGE_KEEP_MS, () => transcripts.usage());

/** The whole payload; `fresh` asks agy again (the tile's refresh button). */
async function payload({ bridge, runner, linkStatus, fresh = false }) {
  const st = await status(fresh);
  const ready = !!st?.installed && st.loggedIn !== false;
  const [models, list, used, link] = await Promise.all([
    ready ? antigravityModels().catch(() => []) : [],
    ready ? conversations(fresh) : null,
    ready ? usage(fresh) : null,
    linkStatus(),
  ]);
  return {
    installed: !!st?.installed,
    loggedIn: st ? st.loggedIn : null,
    version: st?.version || '',
    models: models.map((m) => ({ id: m.id, label: m.label })),
    conversations: list || { total: 0, items: [] },
    usage: used,
    link: { linked: !!link.linked, current: !!link.current, unreadable: !!link.unreadable },
    live: bridge.snapshot(),
    runs: runner.snapshot(),
  };
}

/** The part that moves while agy works, pushed on its own: sessions, cards and the tile's turns. */
function livePart({ bridge, runner }) {
  return { part: 'live', live: bridge.snapshot(), runs: runner.snapshot() };
}

module.exports = { payload, livePart, parseConversations, kept };
