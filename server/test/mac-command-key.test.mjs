// On a Mac the Command key does what Ctrl does on a PC: a Mac user presses Cmd+C to copy
// a search result's path and Cmd + / - to zoom (seen 29 Nov 2026 on a MacBook).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from './browser-source.mjs';

const src = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

test('search: Cmd asks Bit, copies the path and shows the file in its folder, like Ctrl', () => {
  const s = src('js/spotlight/spotlight.js');
  assert.match(s, /opts\.onChat && \(e\.ctrlKey \|\| e\.metaKey\) && !e\.shiftKey/);
  assert.match(s, /if \(\(e\.ctrlKey \|\| e\.metaKey\) && !e\.shiftKey && !e\.altKey && \(e\.key === 'c'/);
  assert.match(s, /if \(\(e\.ctrlKey \|\| e\.metaKey\) && !r\.app\) act\('reveal'/);
});

test('app zoom: Cmd on a Mac, never the Windows key, which opens the Magnifier', () => {
  const s = src('js/native-bridge.js');
  assert.match(s, /\/Mac\/i\.test\(navigator\.platform \|\| ''\) \? e\.metaKey \|\| e\.ctrlKey : e\.ctrlKey && !e\.metaKey/);
});
