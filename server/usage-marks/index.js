'use strict';
// This install's first-week marks and Bit's day-3 question (marks.js), wired to DATA_DIR,
// the anonymous counts and the hub. One instance for the process.

const usageStats = require('../engine/usage-stats.js');
const { readBirth } = require('../updates/version-ping.js');
const { postBatch } = require('../engine/usage-post.js');
const { HUB_BASE } = require('../store-supporters/supporter-redeem.js');
const { writeFileAtomic } = require('../files/atomic-write.js');
const { DATA_DIR } = require('../engine/paths.js');
const { createMarks } = require('./marks.js');

const marks = createMarks({
  dataDir: DATA_DIR,
  record: (id) => usageStats.record(id),
  birth: () => readBirth(DATA_DIR),
  send: postBatch,
  hubBase: HUB_BASE,
  write: writeFileAtomic,
});

// A widget placed on the desktop or over games is the widgets-only user's first widget;
// on the dashboard it is counted by the page (dashboard-grid.js).
usageStats.onCapability((action, result) => {
  if (action && action.type === 'layerPlace' && result && result.ok === true) marks.mark('start.widget').catch(() => {});
});

module.exports = marks;
