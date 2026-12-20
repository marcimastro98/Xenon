// iCUE's Media plugin (Mediadataprovider) for a converted widget, fed by Xenon's `media` stream and
// playing through its `media` action. Registered in the kit (icue-kit.js) for the bridge.
(function () {
  'use strict';

  const kit = window.__xenonIcueKit;
  if (!kit) return;
  const FIELDS = ['songName', 'artist', 'album', 'thumbnail', 'isPlaying'];
  const [asyncResponse, respond] = kit.signal();
  const signals = {};
  const plugin = { asyncResponse, songName: '', artist: '', album: '', thumbnail: '', isPlaying: false };
  for (const f of FIELDS) {
    const [sig, emit] = kit.signal();
    plugin[`${f}Changed`] = sig;
    signals[f] = emit;
  }
  const getter = (f) => (rid) => setTimeout(() => respond(rid, plugin[f]), 0);
  Object.assign(plugin, {
    getSongName: getter('songName'), getArtist: getter('artist'), getAlbum: getter('album'),
    getThumbnail: getter('thumbnail'), getIsPlaying: getter('isPlaying'),
    triggerPlayPause: () => kit.action({ type: 'media', cmd: 'playpause' }),
    triggerNextTrack: () => kit.action({ type: 'media', cmd: 'next' }),
    triggerPreviousTrack: () => kit.action({ type: 'media', cmd: 'previous' }),
  });

  // `started`: signals fire only once the widget has its plugins, as in iCUE.
  function data(_stream, m, started) {
    const thumb = m && typeof m.thumbnail === 'string' && m.thumbnail.startsWith('data:image/') ? m.thumbnail : '';
    const next = {
      songName: (m && m.title) || '', artist: (m && m.artist) || '', album: (m && m.album) || '',
      thumbnail: thumb, isPlaying: !!m && m.playbackStatus === 'Playing',
    };
    for (const f of FIELDS) {
      if (plugin[f] === next[f]) continue;
      plugin[f] = next[f];
      if (started) signals[f]();
    }
  }

  kit.plugins.Mediadataprovider = { plugin, streams: ['media'], data };
})();
