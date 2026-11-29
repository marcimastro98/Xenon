// Where each screen of a Mac or a Linux desktop sits, in the space their capture tools take.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseScreens } = require('../platform/darwin-screens.js');
const { parseListMonitors } = require('../platform/linux-screens.js');

test('macOS: the main screen is the origin, and a screen above it gets a negative y', () => {
  // AppKit counts y up from the main screen's bottom edge: a 1440-high monitor placed above a
  // 982-high laptop, its left edge 200 points in, has origin y = 982.
  const text = '0|0|1512|982|Built-in Retina\n200|982|2560|1440|Studio Display\n-1080|-300|1080|1920|Side|Panel\n';
  assert.deepEqual(parseScreens(text).map((s) => [s.index, s.x, s.y, s.width, s.height, s.primary, s.name]), [
    [0, 0, 0, 1512, 982, true, 'Built-in Retina'],
    [1, 200, -1440, 2560, 1440, false, 'Studio Display'],
    [2, -1080, -638, 1080, 1920, false, 'Side|Panel'],
  ]);
});

test('macOS: junk and empty answers are no screens, a nameless one gets a number', () => {
  assert.deepEqual(parseScreens(''), []);
  assert.deepEqual(parseScreens('osascript: error\n1|2|x|4|n\n0|0|0|0|zero'), []);
  assert.equal(parseScreens('0|0|800|600|')[0].name, 'Display 1');
});

test('Linux: xrandr --listmonitors gives each monitor its place and the starred one is primary', () => {
  const text = [
    'Monitors: 3',
    ' 0: +HDMI-1 2560/597x1440/336+1920+0  HDMI-1',
    ' 1: +*eDP-1 1920/344x1080/194+0+360  eDP-1',
    ' 2: +DP-2 2560/600x720/170+-2560+0  DP-2',
  ].join('\n');
  assert.deepEqual(parseListMonitors(text).map((s) => [s.index, s.name, s.x, s.y, s.width, s.height, s.primary]), [
    [0, 'HDMI-1', 1920, 0, 2560, 1440, false],
    [1, 'eDP-1', 0, 360, 1920, 1080, true],
    [2, 'DP-2', -2560, 0, 2560, 720, false],
  ]);
});

test('Linux: with no starred monitor the first is primary; nothing listed is no screens', () => {
  const xwayland = 'Monitors: 1\n 0: +XWAYLAND0 1920/509x1080/286+0+0  XWAYLAND0\n';
  assert.deepEqual(parseListMonitors(xwayland).map((s) => [s.name, s.primary]), [['XWAYLAND0', true]]);
  assert.deepEqual(parseListMonitors('Monitors: 0\n'), []);
  assert.deepEqual(parseListMonitors(''), []);
});
