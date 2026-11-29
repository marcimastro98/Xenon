'use strict';
// The desktop glass's reader for this OS, picked here once and never by the callers. Windows says,
// for each monitor, which picture it shows and how (windows.js). macOS and Linux do not tell a
// program that without a permission prompt or a desktop-specific setting, so there the widgets keep
// their plain sheet. Requiring this starts nothing: the first read starts the thread.
const { createWindowsReader } = require('./windows.js');

const NONE = Object.freeze({
  read: async () => ({ ok: false, error: 'unsupported' }),
  shownCopy: () => '',
  stop() {},
});

function pickReader(platform) {
  return platform === 'win32' ? createWindowsReader() : NONE;
}

module.exports = { reader: pickReader(process.platform), pickReader };
