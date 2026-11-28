// js/streaming-page/streaming-page.js before an account is connected: Twitch, YouTube and Discord
// said what connecting gives only after a Client ID was saved, so a gamer met a bare form first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { appStrings } from './i18n-source.mjs';

const SRC = readFileSync(new URL('../js/streaming-page/streaming-page.js', import.meta.url), 'utf8');

test('a card with nothing saved says what connecting gives before it asks for a Client ID', () => {
  assert.match(SRC, /if \(!st\.configured\) \{[^\n]*\r?\n\s+card\.append\(el\('p', 'settings-note', t\(cfg\.descKey, [^)]*\)\), buildSetupForm\(cfg\)\);/);
  const en = appStrings().en;
  for (const key of ['streaming_twitch_desc', 'streaming_youtube_desc', 'streaming_discord_desc']) assert.ok(en[key]?.trim(), key);
});

test('a secret is typed into a hidden field, an id into a plain one', () => {
  assert.match(SRC, /inp\.type = \/Secret\$\/\.test\(f\.key\) \? 'password' : 'text';/);
  for (const key of ['youtubeClientSecret', 'discordClientSecret']) assert.ok(SRC.includes(`key: '${key}'`), key);
  assert.ok(!/Secret$/.test('twitchClientId'));
});
