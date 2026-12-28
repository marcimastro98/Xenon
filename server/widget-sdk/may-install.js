'use strict';
// May what the user made with Bit be written to disk? Community widgets being off is no reason to throw it away:
// nothing of it runs until they press Allow or Turn on, which also flips the switch. Safe mode stays a no: they are
// looking for a culprit.

const { hub } = require('../settings/current.js');

function sdkMayInstall() {
  return !(hub.settings && hub.settings.safeMode === true);
}

module.exports = { sdkMayInstall };
