// The microphone muted from Bit's pocket, seen.
//
// Reported on macOS in "widgets only": after Mute microphone nothing said whether it was muted, so it
// looked broken (a Mac shows no sign of a muted input). Now Bit on the desktop (or in the notch) gives
// its place to a microphone for a moment when it changes, crossed out when muted, and the pocket's key
// offers to turn it back on. Pinned here: when it shows, and that the desktop and the pocket are wired.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

function rig() {
  const told = [];
  const pending = [];
  const w = {
    CustomEvent: class { constructor(type) { this.type = type; } },
    dispatchEvent: (e) => { told.push(e.type); return true; },
    setTimeout: (fn) => { pending.push(fn); return pending.length; },
    clearTimeout: () => {},
  };
  const { live } = require('../js/bit-companion/mic-now.js');
  return { mic: live(w), told, later: () => pending.splice(0).forEach((fn) => fn()) };
}

test('live from the start says nothing; a change shows for a moment, then gives Bit back', () => {
  const r = rig();
  r.mic.heard({ muted: false });
  assert.equal(r.mic.showing(), null, 'live at start: Bit stays');
  assert.deepEqual(r.told, ['xenon-bit-mic']);
  r.mic.heard({ muted: false });
  assert.equal(r.told.length, 1, 'the same again: nothing told');
  r.mic.heard({ muted: true });
  assert.equal(r.mic.muted(), true);
  assert.deepEqual(r.mic.showing()?.muted, true, 'muted: the crossed-out microphone shows');
  assert.ok(r.told.includes('xenon-bit-mic-show'));
  r.later();
  assert.equal(r.mic.showing(), null, 'then Bit again');
  r.mic.heard({ muted: false });
  assert.deepEqual(r.mic.showing()?.muted, false, 'back on: the live microphone shows');
});

test('muted already when it starts: it says so once; a status without the field changes nothing', () => {
  const r = rig();
  r.mic.heard({ gaming: false });
  assert.equal(r.told.length, 0);
  r.mic.heard({ muted: true });
  assert.ok(r.mic.showing());
});

test('the desktop Bit, the pocket and the stream are wired to it', () => {
  const desk = read('../js/bit-companion/desk.js');
  assert.match(desk, /window\.BitMic\?\.showing\(\)/);
  assert.match(desk, /frames\(\)\?\.micSign\(mic\.muted\)/);
  assert.match(desk, /addEventListener\('xenon-bit-mic-show', schedule\)/);
  assert.match(read('../js/bit-companion/desk-frames.js'), /function micSign\(muted\)/);
  const pocket = read('../js/bit-companion/pocket.js');
  assert.match(pocket, /addEventListener\('xenon-bit-mic', drawKeys/);
  assert.match(pocket, /window\.BitMic\?\.load\(\)/);
  assert.match(read('../js/bit-companion/moments.js'), /on\('status', \(d\) => window\.BitMic\?\.heard\(d\)\)/);
  assert.match(read('../js/bit-companion/companion.js'), /'js\/bit-companion\/mic-now\.js'/);
  assert.match(read('../js/bit-companion/desk-driver.js'), /'js\/bit-companion\/mic-now\.js'/);
});
