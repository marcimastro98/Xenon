'use strict';
// Gives Bit back to an install that lost it on its first start. Until 5.5.1, a page that saved
// before it had read the settings (js/settings/save.js) replaced a new install's own with factory
// ones: Gemini with no key in place of Bit, and every anonymous count off. That install still has
// its welcome Sparks waiting (welcome-sparks.js), and its chat only says that Bit needs Sparks.
//
// Once per install, and only where all of it is true, so nobody's choice is undone. The counts
// stay off: nothing here can tell that apart from a person who turned them off.

const path = require('path');
const { writeFileAtomic } = require('../files/atomic-write.js');
const welcomeSparks = require('./welcome-sparks.js');

const lost = (s) => !!s && s.aiProvider === 'gemini' && !String(s.geminiApiKey || '').trim()
  && s.usageStats === false && s.versionPing === false && s.catalogStats === false;

/** `settings`: { lock, read, write }, the engine's own. @returns {Promise<boolean>} true when Bit is back */
async function giveBack(dataDir, { lock, read, write }) {
  const marker = await welcomeSparks.marker(dataDir);
  if (!marker?.pending || marker.checked) return false;
  const done = await lock(async () => {
    const cur = await read();
    if (!lost(cur)) return false;
    await write({ ...cur, aiProvider: 'xenon', xenonModel: 'haiku', rev: (Number(cur.rev) || 0) + 1 });
    return true;
  });
  await writeFileAtomic(path.join(dataDir, welcomeSparks.MARKER_FILE), JSON.stringify({ ...marker, checked: true }));
  return done;
}

module.exports = { giveBack };
