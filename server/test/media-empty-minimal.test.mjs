// The music tile with nothing playing: no "Music" source label, but "Nothing playing" and
// what to do, where a song's title and artist go, so the keys stay where a song puts them.
// The empty cover holds the note and the marks of the players the tile knows by name
// (28 Nov 2026: a big empty square read as a broken tile).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { appStringsSource } from './i18n-source.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const media = read('../js/media/media.js');
const i18n = appStringsSource();
const html = read('../index.html');
const css = read('../components/MediaPanel/MediaPanel.css');
const liquid = read('../components/MediaPanel/LiquidPlayer.css');

test('the hint string is gone from every language and from the page', () => {
  assert.doesNotMatch(i18n, /media_empty_sub/);
  assert.doesNotMatch(html, /media_empty_sub/);
  assert.doesNotMatch(media, /media_empty_sub/);
});

test('the empty state clears the source name and says what the tile is for', () => {
  const at = media.indexOf("t('media_empty_title')");
  assert.ok(at > 0, 'the empty branch still names the title');
  const branch = media.slice(Math.max(0, at - 400), at + 200);
  assert.match(branch, /app\.textContent = ''/);
  assert.match(branch, /artist\.textContent = t\('media_empty_line'\)/);
  assert.equal((i18n.match(/\bmedia_empty_line:/g) || []).length, 11, 'the line in every language');
});

test('the words are shown in their own room, only the source is hidden', () => {
  assert.match(css, /\.media-panel\.is-empty \.app-pill \{ opacity: 0; pointer-events: none; \}/);
  // Hiding the title block again would bring back the empty tile; moving it would move the keys.
  assert.doesNotMatch(css, /\.media-panel\.is-empty[^{]*\.media-textblock[^{]*\{[^}]*(opacity: 0|display: none|visibility: hidden|position: absolute)/);
  assert.match(css, /\.media-panel\.is-empty \.ph-label \{ display: none; \}/);
  // An empty artist line would fold to nothing; one blank line keeps its height.
  assert.match(css, /\.media-panel\.is-empty \.media-artist:empty::before \{ content: '\\a0'; \}/);
});

test('the keys keep their place when a track starts or stops, in both directions (#154)', () => {
  // Nothing playing lays the tile out exactly as a song does: no empty-state rule
  // may move the keys or reshape the column, in any look.
  for (const sheet of [css, liquid]) {
    assert.doesNotMatch(sheet, /\.is-empty[^{]*\.media-(actions|content)\b[^{]*\{/);
  }
  // Liquid's empty rules draw inside the cover only (the placeholder is absolute, inset 0).
  for (const m of liquid.matchAll(/^[^\n{]*\.is-empty[^{]*\{/gm)) assert.match(m[0], /\.(media-placeholder|ph-note|ph-apps)\b/, m[0]);
  assert.match(css, /\.media-panel \.media-actions\s+\{ grid-column: 2; grid-row: 1 \/ -1; justify-self: end; \}/);
  assert.match(css, /\.media-panel \.media-actions \{ grid-column: 1; grid-row: 4; justify-self: start;/);
});

test('a source picker, when there is one, stays visible', () => {
  assert.match(css, /\.media-panel\.is-empty \.media-app-row:not\(:has\(\.media-source-picker:not\(\[hidden\]\)\)\) \{ visibility: hidden; \}/);
});

test('on a wide Liquid tile, the rows a song brings sit above the keys (#154)', () => {
  // The per-app volume and Spotify's row appear only while something plays; under
  // the transport they pushed it up as soon as a song started. Placed before it,
  // the keys stay on the cover's bottom edge in every state.
  const spotify = read('../components/MediaPanel/LiquidPlayerSpotify.css');
  const at = spotify.indexOf('@container mediatile (orientation: landscape) and (min-width: 560px) and (min-height: 400px)');
  assert.ok(at > 0, 'the wide tile step exists');
  const wide = spotify.slice(at, spotify.indexOf('\n}\n', at));
  assert.match(wide, /\.media-content \{ align-self: stretch; grid-template-rows: auto 1fr; \}/, 'the title row takes the room, the keys sit at the bottom');
  assert.match(wide, /:is\(\.msp > \.msp-row, \.media-content > \.media-volume\) \{ order: 0; \}/);
  // Same weight as the rule that sends them after the transport, and later, so it wins.
  assert.ok(spotify.indexOf(':is(.media-actions > .control-btn, .msp-row, .media-volume) { order: 1; }') < at);
});

test('the empty cover shows the marks of the players the tile knows, built once', () => {
  const np = read('../js/media/now-playing.js');
  assert.match(np, /function addIdleMarks\(art\) \{[\s\S]*?box\.querySelector\('\.ph-apps'\)[\s\S]*?Object\.values\(MEDIA_BRAND_ICONS\)\.map\(\(b\) => b\.svg\)/);
  assert.match(np, /if \(art\) \{ art\.classList\.remove\('has-image'\); art\.style\.backgroundImage = ''; \}\n\s*addIdleMarks\(art\);/);
  assert.match(liquid, /\.media-panel\.is-empty \.ph-apps \{ display: flex;/);
  assert.match(liquid, /\.media-panel\.is-empty \.ph-note \{ width: 36%; height: auto; aspect-ratio: 1; \}/);
});
