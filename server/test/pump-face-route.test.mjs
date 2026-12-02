// face-route.js: which screen opened the face page. NZXT CAM loads the bare address Xenon
// shows with ?kraken=1 added and a shape on window.nzxt.v1; until 5.3.2 a round Kraken read
// as "square" in a browser, so Store styles drew square on a round glass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Route = require('../js/pump/face-route.js');
const q = (s) => new URLSearchParams(s);

test('NZXT CAM on a round Kraken: the page says cam and round', () => {
  assert.deepEqual(Route.route(q('kraken=1'), undefined, 640, 640), { via: 'cam', shape: 'round' });
  assert.deepEqual(Route.route(q('kraken=1'), { shape: 'circle', width: 640, height: 640 }, 640, 640), { via: 'cam', shape: 'round' });
  // CAM's own attributes alone are enough, should the parameter be missing.
  assert.deepEqual(Route.route(q(''), { shape: 'circle' }, 240, 240), { via: 'cam', shape: 'round' });
});

test('a square NZXT screen says square, and an unknown shape from CAM falls back to round', () => {
  assert.deepEqual(Route.route(q('kraken=1'), { shape: 'square' }, 320, 320), { via: 'cam', shape: 'square' });
  assert.deepEqual(Route.route(q('kraken=1'), { shape: 'hexagon' }, 320, 320), { via: 'cam', shape: 'round' });
  assert.deepEqual(Route.route(q('kraken=1'), { shape: 'toString' }, 320, 320), { via: 'cam', shape: 'round' });
});

test('Xenon\'s own addresses win over everything the page guesses', () => {
  assert.deepEqual(Route.route(q('via=icue&shape=wide'), undefined, 480, 480), { via: 'icue', shape: 'wide' });
  assert.deepEqual(Route.route(q('via=direct&shape=square&kraken=1'), { shape: 'circle' }, 480, 480), { via: 'direct', shape: 'square' });
});

test('a plain browser tab: square when square, wide when one side is longer, unknown values ignored', () => {
  assert.deepEqual(Route.route(q(''), undefined, 500, 500), { via: 'browser', shape: 'square' });
  assert.deepEqual(Route.route(q('via=fax&shape=oval'), null, 800, 480), { via: 'browser', shape: 'wide' });
  assert.deepEqual(Route.route(q(''), 'not an object', 320, 480), { via: 'browser', shape: 'wide' });
  assert.deepEqual(Route.route(q('via=icue'), undefined, 480, 480), { via: 'icue', shape: 'round' });
});
