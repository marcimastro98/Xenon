'use strict';
// The one thing Bit tells a day about this PC, wired to the engine: its minute is the one of server/bit/index.js,
// its readings are Xenon's own (readings.js) and every screen hears it as the 'bit_day' event.

const fsp = require('fs').promises;
const os = require('os');
const { execFile } = require('child_process');
const { DATA_DIR } = require('../engine/paths.js');
const usageStats = require('../engine/usage-stats.js');
const { broadcastSSE } = require('../http/sse-clients.js');
const current = require('../settings/current.js');
const bit = require('../bit/index.js');
const airflow = require('../airflow/index.js');
const gameDetect = require('../performance/gamedetect');
const { readProcesses } = require('../performance/processes-read.js');
const { openExternalPath } = require('../deck/open-external-path.js');
const { isSteamAppId } = require('../actions/registry-values.js');
const { fileSearch } = require('../search/engine-file-search.js');
const { revealInFileManager } = require('../files/reveal-in-file-manager.js');
const { resolveUserFolder } = require('../platform/user-folders.js');
const { macDiskAccess } = require('../search/mac-disk-access.js');
const { macFdaAnswer } = require('../search/mac-fda-answer.js');
const { steam } = require('../steam/index.js');
const { createKeepsakes } = require('./keepsakes.js');
const { createDaysStore } = require('./store.js');
const { createReadings, readBack } = require('./readings.js');
const { createDoes } = require('./does.js');
const { createDaily } = require('./daily.js');

const warn = (msg) => console.warn(msg);

// The drive's index and the games' sessions, made by server.js after this file is loaded.
let engine = { diskSpace: null, sessions: null };
const use = (parts) => { engine = { ...engine, ...parts }; };

// On a Mac every one of these folders asks for a permission of its own, unless the whole disk was allowed already.
const keepsakes = createKeepsakes({
  folder: (kind) => resolveUserFolder(kind, { execFile }),
  allowed: () => process.platform !== 'darwin' || (macFdaAnswer.answered && macDiskAccess.granted),
});

async function start(id) {
  if (!isSteamAppId(id)) throw new Error('not a game of Steam');
  await openExternalPath(`steam://rungameid/${id}`);
}

const read = createReadings({
  disk: () => engine.diskSpace,
  sessions: () => engine.sessions,
  processes: readProcesses,
  game: () => gameDetect.getGameProcess(),
  fans: async () => (airflow.available() ? airflow.store.ready() : null),
  steam,
  keepsakes,
  account: async () => Math.round((await fsp.stat(os.homedir())).birthtimeMs) || 0,
  warn,
});

const store = createDaysStore({ dataDir: DATA_DIR, warn });
const daily = createDaily({
  store, read,
  does: createDoes({
    airflow, start,
    reveal: (file) => revealInFileManager(file),
    hand: fileSearch.hand,
    pictures: async () => (await readBack(steam, keepsakes, new Date()))?.paths || [],
    oldest: async () => (await keepsakes(new Date())).oldest?.path || '',
  }),
  tell: (today) => broadcastSSE('bit_day', { today }),
  count: (id) => { usageStats.record(id); },
});

// Told only while there is a Bit to tell it and its person wants it (prefs.daily, Bit's room).
const on = () => {
  const model = bit.store.peek();
  return !!model?.bit && model.prefs.daily && current.hub.settings?.bitAi !== false;
};

/** The day's fact as a page draws it, or null. */
async function today() {
  await Promise.all([store.ready(), bit.store.ready()]);
  return on() ? daily.view() : null;
}

const did = async (what, remote) => ((await today()) ? daily.did(what, remote) : { ok: false, error: 'nothing_today' });

bit.attachDaily({
  minute: (facts, model, now) => daily.minute(facts, { on: model.prefs.daily, born: model.bit.born }, now),
  // What the assistant is told: which kind of thing it said today, never the hours it counted.
  told: () => (on() ? daily.view()?.kind || null : null),
});

module.exports = { use, today, did, stop: () => store.flush() };
