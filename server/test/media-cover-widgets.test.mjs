// "The album art went away from my Now Playing widget and never came back": a Store widget can
// only draw a cover handed to it as a `data:image/` picture (its frame's CSP is
// `img-src 'self' data: blob:`, server/widget-sdk/frame-csp.js), and two things kept that
// picture from it while the dashboard's own Media tile still showed a cover:
//   1. the server sent a song's cover once, and counted an online cover (an https:// lookup
//      made while the player had not given its own yet) as that once, so the player's own
//      picture, landing a moment later, was left out of every update for the rest of the song;
//   2. the widget host handed a frame the last update it had, which for the same song carries
//      no cover, so a widget that started or came back on screen mid-song drew it with none,
//      and the pages with no Media tile (a layer, "Widgets only", a pump screen) never kept it.
// Every value here is invented; nothing is fetched (the lookup answers from its cache).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { engineSource } from './engine-source.mjs';

const require = createRequire(import.meta.url);
const { attachCover, mediaForBroadcast } = require('../media/cover-memory.js');
const { thumbMemory } = require('../media/thumb-memory.js');
const { artworkCache } = require('../media/artwork-cache.js');

const PLAYER_COVER = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const ONLINE_COVER = 'https://covers.example.com/one/600x600bb.jpg';
const song = (title, extra = {}) => ({ active: true, title, artist: 'An Artist', album: '', playbackStatus: 'Playing', ...extra });
const wire = (info) => JSON.parse(JSON.stringify(mediaForBroadcast(info)));

function forget() {
  thumbMemory.lastSentKey = null;
  thumbMemory.lastGood = { title: '', artist: '', album: '', value: '' };
  artworkCache.clear();
}

test('the player\'s own cover reaches the screens after an online cover went first for the same song', (t) => {
  forget();
  t.after(forget);
  assert.equal(wire(song('One', { thumbnail: ONLINE_COVER })).thumbnail, ONLINE_COVER);
  assert.equal(wire(song('One', { thumbnail: PLAYER_COVER })).thumbnail, PLAYER_COVER,
    'a different cover for the same song is news, not a repeat');
  assert.equal(wire(song('One', { thumbnail: PLAYER_COVER })).thumbnail, undefined,
    'the same cover again is still left out, so the 2 s updates stay small');
  assert.equal(wire(song('Two', { thumbnail: PLAYER_COVER })).thumbnail, PLAYER_COVER,
    'another song sends its cover even when the picture is the same');
  wire({ ...song('Two'), active: false, thumbnail: null });
  assert.equal(wire(song('Two', { thumbnail: PLAYER_COVER })).thumbnail, PLAYER_COVER,
    'after nothing played, the song starts again with its cover');
});

test('a song that comes back after one with no cover sends its cover again', (t) => {
  forget();
  t.after(forget);
  assert.equal(wire(song('One', { thumbnail: PLAYER_COVER })).thumbnail, PLAYER_COVER);
  assert.equal(wire(song('One')).thumbnail, undefined, 'a read of the same song without a cover changes nothing');
  assert.equal(wire(song('One', { thumbnail: PLAYER_COVER })).thumbnail, undefined, 'and it is still not sent twice');
  wire(song('An ad with no cover'));
  assert.equal(wire(song('One', { thumbnail: PLAYER_COVER })).thumbnail, PLAYER_COVER,
    'every screen dropped the cover with the other track, so it goes out again');
});

test('a reading without a cover keeps the player\'s own one for the same song before looking one up', async (t) => {
  forget();
  t.after(forget);
  artworkCache.set('an artist::one', ONLINE_COVER);
  artworkCache.set('an artist::two', null);   // looked up before and not found: no request
  assert.equal((await attachCover(song('One'))).thumbnail, ONLINE_COVER, 'no cover yet: the online one');
  assert.equal((await attachCover(song('One', { thumbnail: PLAYER_COVER }))).thumbnail, PLAYER_COVER);
  assert.equal((await attachCover(song('One'))).thumbnail, PLAYER_COVER,
    'a read that briefly lost the cover keeps the player\'s, it does not swap back to the online one');
  assert.equal((await attachCover(song('Two'))).thumbnail, null, 'another song never wears the last cover');
});

test('the engine reads every song\'s cover through that one step', () => {
  const server = engineSource();
  assert.ok(/const hydrated = await attachCover\(data\);/.test(server), 'the engine\'s media read');
  const standIn = readFileSync(new URL('../media/stand-in.js', import.meta.url), 'utf8');
  assert.ok(/await attachCover\(normalizeMedia\(await getMediaFallback\(error\)\)\)/.test(standIn), 'the stand-in read');
});

function hostCover() {
  const window = {};
  vm.runInNewContext(readFileSync(new URL('../js/custom-widget/stream-data.js', import.meta.url), 'utf8'), { window });
  return window.CustomWidgetStreamData.withMediaCover;
}

test('the widget host keeps the song\'s cover between the updates that leave it out', (t) => {
  forget();
  t.after(forget);
  const relay = hostCover();
  // What the host keeps as the last update is what a frame starting now, or coming back on
  // screen, is handed (custom-widget.js lastData: the init seed and replayTo).
  let last = relay(wire(song('One', { thumbnail: PLAYER_COVER })));
  assert.equal(last.thumbnail, PLAYER_COVER);
  last = relay(wire(song('One', { thumbnail: PLAYER_COVER, position: 12 })));
  assert.equal(last.thumbnail, PLAYER_COVER, 'a frame starting mid-song gets the cover');
  last = relay(wire(song('One', { thumbnail: PLAYER_COVER, playbackStatus: 'Paused' })));
  assert.equal(last.thumbnail, PLAYER_COVER);

  assert.equal(relay(wire(song('Two'))).thumbnail, undefined, 'another song never wears the last cover');
  assert.equal(relay(wire(song('One'))).thumbnail, undefined, 'nor does an earlier song get it back from memory');
  relay(wire(song('Three', { thumbnail: PLAYER_COVER })));
  assert.equal(relay({ ...song('Three'), active: false }).thumbnail, undefined, 'nothing playing: no cover kept');
  assert.equal(relay(null), null);
});

test('the host copies the update instead of changing the one the dashboard shares', () => {
  const relay = hostCover();
  relay(song('One', { thumbnail: PLAYER_COVER }));
  const update = song('One');
  const out = relay(update);
  assert.equal(out.thumbnail, PLAYER_COVER);
  assert.ok(!('thumbnail' in update), 'the dashboard\'s own copy is left as it came');
});

test('every media update a widget gets goes through the host\'s cover keeper', () => {
  const host = readFileSync(new URL('../js/custom-widget/custom-widget.js', import.meta.url), 'utf8');
  assert.ok(/stream === 'media'\) payload = withMediaCover\(payload\)/.test(host), 'custom-widget.js onData');
});
