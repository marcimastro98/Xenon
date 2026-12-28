'use strict';
// Open Spotify on this computer and, when asked, start the music there once it has signed in.
// The one way in for the Spotify tile, a Deck key, Bit and a widget's `spotifyLaunch`.

const { streams } = require('../streaming/providers.js');
const { hub } = require('../settings/current.js');
const { launchSpotify } = require('./spotify-launch.js');
const { computerNames } = require('../system/computer-names.js');

function makeOpenSpotify({ provider, launch, names, minimized }) {
  const running = new Map();   // two presses while it opens are one opening

  async function open(play) {
    // Taken before the launch, so a computer whose name is not known can still be told apart.
    const known = play ? await provider().computerIds() : null;
    const launched = await launch({ minimized: minimized() });
    if (!launched.ok || !play) return launched;
    const played = await provider().playWhenReady(await names(), known);
    return { ...played, launched: true, minimized: launched.minimized };
  }

  return function openSpotify({ play = false } = {}) {
    if (!running.has(play)) running.set(play, open(play).finally(() => running.delete(play)));
    return running.get(play);
  };
}

const openSpotify = makeOpenSpotify({
  provider: () => streams.spotify,
  launch: launchSpotify,
  names: computerNames,
  minimized: () => hub.settings.spotifyStartMinimized === true,
});

module.exports = { openSpotify, makeOpenSpotify };
