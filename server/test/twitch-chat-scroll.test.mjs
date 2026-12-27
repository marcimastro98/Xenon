// The chat in the Twitch Live tile scrolls inside its card (30 Nov 2026, a streamer's report:
// "it gets to the bottom and then I can't see beyond that"). With `flex: 1 1 auto` the log's
// whole history counted as the chat card's minimum height: the card grew with every message
// past the bottom of the tile, the log never overflowed, and new lines were drawn out of sight.
// Measured in Chromium: 120 lines in a 500px tile made a 2,507px log; with a 0 basis the log
// stays inside the tile and scrolls. Checked on 30 Nov against a live channel at about 13 lines
// a second, tiles of 300, 520, 696 and 900px, normal and expanded: the newest line was always in view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';

const css = readFileSync(new URL('../components/TwitchPanel/TwitchPanel.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const rule = (sel) => {
  const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')} \\{([^}]*)\\}`));
  assert.ok(m, `${sel} rule missing`);
  return m[1];
};

test('the chat log grows from a zero basis, so its history never sets the card height', () => {
  const log = rule('.twitch-chat-log');
  assert.match(log, /flex: 1 1 0;/);
  assert.match(log, /min-height: 104px;/);
  assert.match(log, /overflow-y: auto;/);
});

test('the chat card keeps its share and floor, and the actions card is the one that shrinks', () => {
  const card = rule('.twitch-card--chat');
  assert.match(card, /flex: 1 0 60%;/);
  assert.doesNotMatch(card, /min-height/);
  assert.match(rule('.twitch-card--actions'), /flex: 0 1 auto; min-height: 0; overflow-y: auto;/);
  assert.match(rule('.twitch-cards'), /min-height: 0;/);
  // Never sideways; down, so a tile too short for the floors above shows them all (26 Dec 2026).
  assert.match(rule('.twitch-wrap'), /overflow: hidden auto;/);
});

test('the expanded chat on a short tile takes what is left instead of running past the bottom', () => {
  assert.match(rule('.twitch-wrap.chat-expanded .twitch-card--chat'), /min-height: 0;/);
  assert.match(rule('.twitch-wrap.chat-expanded .twitch-chat-log'), /min-height: 0;/);
});

test('new lines follow the bottom only when the reader is already there', () => {
  const js = readFileSync(new URL('../js/streaming-page/streaming-page.js', import.meta.url), 'utf8');
  assert.match(js, /const near = log\.scrollHeight - log\.scrollTop - log\.clientHeight < 40;/);
  assert.match(js, /if \(near\) log\.scrollTop = log\.scrollHeight;/);
});
