// Keeps a track's cover picture on screen when a reading comes without it, and leaves the
// picture out of an update when the screens already have it.

const { _sameStickyTrack } = require('./snapshot.js');
const { thumbMemory } = require('./thumb-memory.js');
const { hydrateArtwork } = require('./artwork-lookup.js');

function applyStickyThumb(data) {
  if (!data || !data.active) return data;
  const title = (data && data.title) || '';
  if (!title) return data; // no reliable track identity → don't stick
  if (data.thumbnail) {
    thumbMemory.lastGood = { title, artist: data.artist || '', album: data.album || '', value: data.thumbnail };
  } else if (thumbMemory.lastGood.value && _sameStickyTrack(data, thumbMemory.lastGood)) {
    data.thumbnail = thumbMemory.lastGood.value;
  }
  return data;
}

// The cover a reading goes out with: the player's own, or the one the player gave earlier for
// the same track, and only when there is neither one looked up online. Remembered before the
// lookup so the memory holds the player's pictures only: the other way round, a read that
// briefly lost the cover swapped it for the online one, and a Store widget, which can show a
// `data:image/` picture but not an https:// one (its frame's CSP), lost it.
async function attachCover(data) {
  return hydrateArtwork(applyStickyThumb(data));
}

// The key of a cover sent is its track and its picture: left out only when THIS picture went out
// for this track. A track's first cover can be the online lookup and the player's own picture land
// a moment later: keyed on the track alone, that one never went out, and a widget kept the cover it
// cannot show for the whole song.
function mediaForBroadcast(info) {
  if (!info) return info;
  const track = `${info.title || ''}|${info.artist || info.album || ''}\n`;
  if (!info.thumbnail) {
    // Nothing playing, or another track with no cover: the next cover goes out again, also when
    // the song before comes back.
    if (!info.active || !String(thumbMemory.lastSentKey || '').startsWith(track)) thumbMemory.lastSentKey = null;
    return info;
  }
  const sent = track + info.thumbnail;
  if (sent === thumbMemory.lastSentKey) {
    const { thumbnail, ...rest } = info;             // same track, same cover → drop the heavy payload
    return rest;
  }
  thumbMemory.lastSentKey = sent;
  return info;
}

module.exports = { attachCover, mediaForBroadcast };
