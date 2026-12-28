'use strict';
// The one door every spotify* action comes through, from a Deck key, Bit or a widget: it opens the
// app, or asks Spotify's Web API and falls back to the media keys when that refuses.

// Which media key stands in for which Spotify action while Spotify's own service refuses
// requests. A rate limit can last hours on an app with a low quota, even when nothing has been
// played, and the media keys never touch the API. The SDK widget does the same client-side.
const SPOTIFY_LOCAL_FALLBACK = Object.freeze({ spotifyPlay: 'playpause', spotifyNext: 'next', spotifyPrev: 'previous' });

/** `runAction` reads the provider at call time, so a re-created one is picked up by itself. */
function makeSpotifyActions({ runAction, openSpotify, getMediaInfo, mediaAction }) {
  return async function runSpotifyAction(action) {
    if (action.type === 'spotifyLaunch') return openSpotify({ play: action.mode === 'play' });
    const r = await runAction(action);
    const cmd = SPOTIFY_LOCAL_FALLBACK[action.type];
    if (!cmd || r?.ok !== false || r.error !== 'rate_limited') return r;
    let media = null;
    try { media = await getMediaInfo(); } catch { return r; }
    // Only when the media session in use IS Spotify: the key must never skip another app's track.
    if (!media?.active || !/spotify/i.test(String(media.app || ''))) return r;
    // A key that says "play" or "pause" must stay idempotent: under a rate limit the
    // key's own idea of the state is stale, so trust Windows and do nothing when the
    // app is already where the key wants it.
    const wanted = (action.type === 'spotifyPlay' && (action.mode === 'play' || action.mode === 'pause')) ? action.mode : '';
    if (wanted && (wanted === 'play') === (media.playbackStatus === 'Playing')) return { ok: true };
    try { await mediaAction(cmd); return { ok: true }; } catch { return r; }
  };
}

module.exports = { makeSpotifyActions };
