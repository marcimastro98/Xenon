'use strict';
// Which releases this install follows: 'stable' (only full releases) or 'beta'
// (test builds too, and the stable one as soon as it is newer). The setting is
// '' until the user picks one in Settings -> General, and then the build decides:
// whoever installed a beta wants the next beta, everyone else never sees one.

const { isPrerelease } = require('./semver.js');

const CHANNELS = Object.freeze(['stable', 'beta']);

function chosenChannel(settings) {
  const v = settings?.updateChannel;
  return CHANNELS.includes(v) ? v : '';
}

function effectiveChannel(settings, appVersion) {
  return chosenChannel(settings) || (isPrerelease(appVersion) ? 'beta' : 'stable');
}

module.exports = { CHANNELS, chosenChannel, effectiveChannel };
