'use strict';
// The person's own Bit: one store, one hatch and the minute that teaches it
// (traits.js), shared by the routes and the actions Bit, the Deck and a phone
// run (actions.js). The minute runs only once a Bit is out of its egg, reads only what
// the engine already keeps (facts.js) and is stopped at shutdown.

const path = require('path');
const fsp = require('fs').promises;
const { DATA_DIR } = require('../engine/paths.js');
const installData = require('../store-supporters/install-data.js');
const supporterRedeem = require('../store-supporters/supporter-redeem.js');
const { createBitStore } = require('./store.js');
const { createHatch } = require('./hatch.js');
const { createPublish } = require('./publish.js');
const { createNumberSync } = require('./number-sync.js');
const { createKeep } = require('./keep.js');
const { createProofs } = require('./proof.js');
const { createBitItems } = require('./items.js');
const sparksWallet = require('../store-supporters/sparks-wallet.js');
const { createBitBackup } = require('./backup.js');
const { readFacts } = require('./facts.js');
const { createBitActions } = require('./actions.js');
const { spriteFor } = require('./sprite.js');
const Model = require('./model.js');
const { broadcastSSE } = require('../http/sse-clients.js');
const current = require('../settings/current.js');

const TICK_MS = 60 * 1000;
const FLUSH_EVERY = 10; // minutes between writes of what was learnt
// A birth this recent on the version ping's own record is a new install, not a founder.
const NEW_INSTALL_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const PROOF_ANSWER_BYTES = 1024;
const PROOF_TIMEOUT_MS = 12000;

const store = createBitStore({ dataDir: DATA_DIR, warn: (msg) => console.warn(msg) });
const hub = {
  scopedId: () => installData.getScopedId(DATA_DIR, installData.SCOPE_BIT),
  post: (p, body, max, timeout) => supporterRedeem.hubPost(p, body, max, timeout),
};
const hatch = createHatch({ store, ...hub });
// The proof its supporter and shop items need there (proof.js), asked as the PC that unlocked them.
const proofs = createProofs({
  store,
  serialOf: (entryId) => installData.getScopedId(DATA_DIR, `bit-item|${entryId}`),
  ask: async (o) => hub.post('/bit/proof', { ...o, scopedId: await installData.getScopedId(DATA_DIR, installData.SCOPE_DEVICES) }, PROOF_ANSWER_BYTES, PROOF_TIMEOUT_MS),
});
// The Bit on xenon-app.com: on by default for a Bit the hub hatches, off with one tap (publish.js).
const publish = createPublish({ store, ...hub, proofs });
// Its number as the hub has it now: soon after start, then once a day (number-sync.js).
const numberSync = createNumberSync({ store, ...hub, turn: publish.turn });
// The items made on the hub (items.js): each month's supporters' item and newer shop items.
const items = createBitItems({ dataDir: DATA_DIR, post: hub.post, warn: (msg) => console.warn(msg) });
items.ready(); // read at start, so the popup's Bit (sprite.js, synchronous) wears them too
// Supporter and shop items, through the hub's /redeem and /buy (keep.js). The pass trial
// never keeps one, and without a saved pass there is nothing to ask the hub with.
const keep = createKeep({
  store,
  redeem: async (o) => ((await supporterRedeem.readSavedCode(DATA_DIR))
    ? supporterRedeem.redeem({ ...o, kv: undefined, dataDir: DATA_DIR, allowTrial: false })
    : { ok: false, error: 'no_code' }),
  buy: (o) => sparksWallet.buy({ ...o, consent: o.consent ?? '', kv: undefined, dataDir: DATA_DIR }),
});

/**
 * Did this install have Xenon before Bit came? Not when the data folder was
 * empty at this start, nor when the version ping saw the install born days ago.
 * @param {boolean} fresh FRESH_INSTALL of this engine
 */
async function founder(fresh, dataDir = DATA_DIR, now = Date.now()) {
  if (fresh) return false;
  try {
    const ping = JSON.parse(await fsp.readFile(path.join(dataDir, 'version-ping.json'), 'utf8'));
    const first = ping && ping.born === 'known' ? Date.parse(`${ping.first}T00:00:00Z`) : NaN;
    if (Number.isFinite(first) && now - first < NEW_INSTALL_DAYS * DAY_MS) return false;
  } catch { /* no record: an install older than the version ping */ }
  return true;
}

// The Bit's part of a settings backup (server.js buildBackup / applyBackup).
const backup = createBitBackup({ store });
// The one thing it tells a day (server/bit-daily/index.js), which attaches itself here once loaded.
let daily = null;
const attachDaily = (d) => { daily = d; };
// Bit in the chat, the Deck and a phone (capabilities/index.js run).
const actions = createBitActions({ store, broadcast: broadcastSSE, publish, told: () => daily?.told() ?? null });

let timer = null;
let minutes = 0;
let unread = false; // its file could not be read yet: the pages have asked in vain
const tell = () => broadcastSSE('bit', Model.view(store.peek(), new Date()));
// The hub took the page down on a refresh: every surface hears it.
const heardOff = (off) => off && tell();

async function tick() {
  const model = store.peek();
  if (!model) { unread = true; return; }
  // Bit and the AI switched off (settings.bitAi): it learns nothing and the hub hears nothing.
  if (current.hub.settings?.bitAi === false) return;
  if (unread) { unread = false; tell(); }
  if (!model.bit) return;
  const now = new Date();
  const facts = readFacts(now.getTime());
  await store.remember((m) => Model.learn(m, facts, now));
  daily?.minute(facts, model, now).catch((e) => console.warn(`bit-daily: this minute failed: ${e.message}`));
  // Its traits show on its page too, while it is shown there: once after start, then each new one.
  publish.refreshTraits().then(heardOff, () => {});
  numberSync.sync().then((changed) => changed && tell(), () => {});
  if (facts.open || facts.active) {
    // A new day can be a new stage: every surface hears it.
    const out = await store.update((m) => Model.countDay(m, now));
    if (out && !out.unchanged && out.model) {
      broadcastSSE('bit', Model.view(out.model, now));
      // A new stage shows on its page too: one call a day at most, only while it is shown.
      if (out.model.shown) publish.refresh().then(heardOff, () => {});
    }
  }
  if (++minutes % FLUSH_EVERY === 0) await store.flush();
}

function start() {
  if (timer) return;
  timer = setInterval(() => { tick().catch(() => {}); }, TICK_MS);
  timer.unref();
}

async function stop() {
  if (timer) clearInterval(timer);
  timer = null;
  await store.flush().catch(() => {});
}

start();

// The person's own Bit for the Windows Vitals popup (vitals-nag.js), or null for the classic one.
const popupSprite = (mood) => spriteFor(store.peek(), mood);

module.exports = { store, hatch, publish, keep, items, founder, backup, actions, attachDaily, popupSprite, stop, _tick: tick };
