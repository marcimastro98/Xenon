// The engine's host of the browser a Browser tile shows.

const { createEmbeddedBrowser } = require('./embedded-browser.js');
const browserAdblock = require('./embedded-browser-adblock.js');
const { DATA_DIR } = require('../engine/paths.js');
const { hub } = require('../settings/current.js');

// Embedded-browser host for the "Browser" dashboard widget. Launches ONE headless
// Edge on demand (when a tile opens) and kills it when the last tile closes, so an
// unused widget costs nothing. Frames/input are relayed over a loopback WebSocket
// (see the /embedded-browser/ws upgrade handler near the bottom of this file).
const tilesBrowser = createEmbeddedBrowser({
  dataDir: DATA_DIR,
  // Opt-in ad-blocker: load the unpacked uBOL extension only when the user enabled
  // it AND it is installed. Read fresh at each Edge launch, so toggling the setting
  // (which tears Edge down — see POST /settings) takes effect on the next open.
  getExtensionDirs: () => {
    try {
      if (hub.settings && hub.settings.browserAdblock === true) {
        const ext = browserAdblock.extensionDir(DATA_DIR);
        if (ext) return [ext];
      }
    } catch (e) { /* never block the browser on an extension-resolver fault */ }
    return [];
  },
});

// The Discord tile's page has a browser of its own: small and full of words, it is drawn at the very pixels of
// the screen that shows it, which a Browser tile playing a video could not afford. It keeps its own sign-in too.
const chatBrowser = createEmbeddedBrowser({ dataDir: DATA_DIR, profile: 'discord-chat-profile', sharpest: 2 });
const CHAT_TILE = /^c\d+:discord-chat-/;          // named by js/discord-widget/web-chat.js

const hostOf = (tileId) => (CHAT_TILE.test(tileId) ? chatBrowser : tilesBrowser);
const forTile = (name) => (tileId, ...rest) => hostOf(tileId)[name](tileId, ...rest);

// One door for both: a tile's name says which browser it lives in.
const embeddedBrowser = {
  open: forTile('open'), navigate: forTile('navigate'), setSize: forTile('setSize'), input: forTile('input'),
  startScreencast: forTile('startScreencast'), stopScreencast: forTile('stopScreencast'), pageArea: forTile('pageArea'),
  navHistory: forTile('navHistory'), reload: forTile('reload'), clearData: forTile('clearData'), closeTile: forTile('closeTile'),
  available: tilesBrowser.available,
  shutdown() { tilesBrowser.shutdown(); chatBrowser.shutdown(); },
};

module.exports = { embeddedBrowser };
