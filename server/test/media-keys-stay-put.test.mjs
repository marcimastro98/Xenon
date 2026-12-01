// The music tile's keys stay where they are when a song starts, when its title wraps onto a
// second line, when the app's volume row arrives with it and when the lyrics key shows up
// (GitHub #154). Each of those things keeps its room while it has nothing to show, so the
// column, which is centred in the tile, never changes height or width under the keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('../index.html');
const titles = read('../components/MediaPanel/MediaPanelTitles.css');
const spotify = read('../components/MediaPanel/MediaPanelSpotify.css');
const liquid = read('../components/MediaPanel/LiquidPlayerSpotify.css');
const SOURCE_APPS = read('../js/media/source-apps.js');
const LYRICS = read('../js/media/media-lyrics.js');

test('the title keeps the room of two lines, with the words against the artist', () => {
  // A hidden twin of the title holds two blank lines in the same cell; it carries the title's
  // class, so every size step that makes the title one line makes the twin one line too.
  assert.match(html, /data-mf="media-title"[^>]*>[^<]*<\/div><div class="media-title media-title-room" aria-hidden="true"><\/div>/);
  assert.match(titles, /\.media-textblock \{[^}]*display: grid;[^}]*\}/);
  assert.match(titles, /\.media-textblock > \.media-title \{ grid-area: 1 \/ 1; align-self: end; \}/);
  assert.match(titles, /\.media-textblock > \.media-artist \{ grid-row: 2; \}/);
  assert.match(titles, /\.media-title-room \{ visibility: hidden; white-space: pre-line; \}/);
  assert.match(titles, /\.media-title-room::before \{ content: '\\a0\\a\\a0'; \}/);
  // -webkit-box-pack and min-height in lh were the first try: WebKit (Mac, Linux) ignores the
  // first, so the words floated at the top of the room there.
  assert.doesNotMatch(titles, /-webkit-box-pack/);
});

function loadSourceApps() {
  const wrap = { hidden: true, classes: new Set() };
  wrap.classList = { toggle: (c, on) => (on ? wrap.classes.add(c) : wrap.classes.delete(c)), remove: (c) => wrap.classes.delete(c) };
  const ctx = {
    window: {}, document: { activeElement: null },
    $: (id) => (id === 'media-volume' ? wrap : null),
    audioData: null, mediaData: null,
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE_APPS, ctx);
  let session = null;
  ctx.findMediaAppSession = () => session;
  return {
    wrap,
    set(apps, s) { ctx.audioData = apps === undefined ? {} : { speakerApps: apps }; session = s; ctx.updateMediaSource(); },
  };
}

test('the volume row keeps its place once this computer reports its apps', () => {
  const app = { id: 'a', proc: 'player.exe', name: 'Player', volume: 60, muted: false };
  const r = loadSourceApps();
  r.set(undefined, null);
  assert.equal(r.wrap.hidden, true, 'a computer that reports no apps (a Mac) has no row at all');
  r.set([app], null);
  assert.equal(r.wrap.hidden, false, 'apps reported, nothing playing: the row holds its room');
  assert.ok(r.wrap.classes.has('is-idle'), '...unseen');
  r.set([app], app);
  assert.equal(r.wrap.hidden, false);
  assert.ok(!r.wrap.classes.has('is-idle'), 'the song\'s app: the row shows');
  r.set([], null);
  assert.equal(r.wrap.hidden, false, 'every app closed: the room stays, the keys do not move back');
  assert.ok(r.wrap.classes.has('is-idle'));
  assert.match(spotify, /\.media-volume\.is-idle \{ visibility: hidden; \}/);
});

function loadLyrics({ lyricsOn = true } = {}) {
  const el = (tag) => {
    const node = { tag, dataset: {}, attrs: {}, classes: new Set(), hidden: false, parentElement: null, children: [] };
    node.classList = { toggle: (c, on) => (on ? node.classes.add(c) : node.classes.delete(c)), remove: (c) => node.classes.delete(c) };
    node.setAttribute = (k, v) => { node.attrs[k] = v; };
    node.addEventListener = () => {};
    node.appendChild = (child) => { child.parentElement = node; node.children.push(child); };
    node.remove = () => {};
    return node;
  };
  const actions = el('div');
  const content = el('div');
  const root = el('section');
  root.isConnected = true;
  root.querySelector = (sel) => (sel === '.media-actions' ? actions : sel === '.media-pane-play .media-content' ? content : null);
  root.querySelectorAll = () => [];
  let playing = false;
  const ctx = {
    window: {
      t: (k) => k,
      LyricsView: { create: () => ({ render() {}, destroy() {} }) },
      LyricsCore: { subscribe: () => () => {}, sync() {} },
    },
    document: { createElement: el },
    localStorage: { getItem: () => null, setItem() {} },
    hubSettings: { mediaLyrics: lyricsOn },
    hasActiveMedia: () => playing,
    eachMedia: (fn) => fn(root),
  };
  vm.runInNewContext(LYRICS, ctx);
  return {
    key: () => actions.children[0],
    play(on) { playing = on; ctx.window.MediaLyrics.sync(); },
  };
}

test('the lyrics key holds its place unseen while nothing plays', () => {
  const r = loadLyrics();
  r.play(false);
  assert.equal(r.key().hidden, false, 'it keeps its width in the row of keys');
  assert.ok(r.key().classes.has('is-idle'));
  r.play(true);
  assert.equal(r.key().hidden, false);
  assert.ok(!r.key().classes.has('is-idle'), 'a song: the key shows where it already was');
  r.play(false);
  assert.ok(r.key().classes.has('is-idle'));
  assert.match(spotify, /\.media-lyrics-btn\.is-idle \{ visibility: hidden; \}/);
  // In Liquid the key sits beside the title, not in the row of keys: an idle key leaves the
  // words their width.
  assert.match(liquid, /\.media-lyrics-btn:not\(\[hidden\], \.is-idle\)\) \{ --mp-lyr: 56px; \}/);
});

test('lyrics turned off in Settings: no key and no room for one', () => {
  const r = loadLyrics({ lyricsOn: false });
  r.play(false);
  assert.equal(r.key().hidden, true);
  r.play(true);
  assert.equal(r.key().hidden, true);
});
