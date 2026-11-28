'use strict';

// server/shared is a link to packages/core: the dashboard loads /shared/src/*.js through it and
// engine modules require ../shared/src/... from it. A checkout gets it from `npm run link:shared`
// (postinstall); an install whose npm ran with --ignore-scripts, the engine the app carries
// included, has none until this makes it. It runs at the very top of server.js: a module that
// requires shared code when it loads would otherwise stop a new install's engine before the
// link exists (Bit's wardrobe in 5.3, found on a clean VM, 28 Nov 2026).
const fs = require('fs');
const path = require('path');

function ensureSharedLink(serverDir = path.join(__dirname, '..')) {
  const sharedDir = path.join(serverDir, 'shared');
  const coreDir = path.join(serverDir, '..', 'packages', 'core');
  try {
    if (fs.existsSync(sharedDir) || !fs.existsSync(coreDir)) return false;
    fs.symlinkSync(coreDir, sharedDir, process.platform === 'win32' ? 'junction' : 'dir');
    return true;
  } catch (err) {
    console.warn('[shared-link] could not create server/shared:', err.message);
    return false;
  }
}

ensureSharedLink();

module.exports = { ensureSharedLink };
