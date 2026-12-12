// A KVM switch (Discord, Nov 2026): after switching the monitor to another
// computer and back, Xenon on the Edge showed a bright white background behind
// the tiles until it was restarted, with every custom theme.
//
// Custom themes bring an animated background drawn in a canvas inside a frame.
// It is often PAUSED (idle, game mode, and for the whole session on a hybrid-GPU
// PC, which the reporter's is): one picture drawn, then left alone. A screen
// leaving can reset the graphics device, which wipes that canvas; nothing
// redrew it, so the theme's base colour (often light) showed through. Now the
// frame repaints once when the canvas reports it was restored, and when the
// shell reports a display change.
import { test } from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const SRC = read('../js/custom-bg.js');
const BRIDGE = read('../js/native-bridge.js');
const { buildSrcdoc } = require('../js/custom-bg.js');

const DOC = buildSrcdoc('function draw(ctx,t,w,h){ctx.fillRect(0,0,w,h);}', {}, 30, true);

test('the frame repaints once, paused or not', () => {
  assert.match(DOC, /function repaint\(\)\{if\(!draw\)return;size\(\);try\{draw\(ctx,lastEl,innerWidth,innerHeight,assets\);\}catch\(e\)\{\}\}/);
  // It paints the moment it was showing, not the start of the animation.
  assert.match(DOC, /lastEl=el;/);
});

test('it repaints when the canvas says its contents were lost', () => {
  assert.match(DOC, /canvas\.addEventListener\("contextrestored",repaint\);/);
});

test('a repaint request never pauses or resumes the loop', () => {
  // The same message channel carries pause/play; "repaint" must not be read as
  // "play", or every display change would undo the idle and hybrid-GPU freezes.
  assert.match(DOC, /if\(d\.__xbg==="repaint"\)\{repaint\(\);return;\}extPause=\(d\.__xbg==="pause"\);sync\(\);/);
});

test('the host asks for a repaint after every display change', () => {
  assert.match(SRC, /frameEl\.contentWindow\.postMessage\(\{ __xbg: 'repaint' \}, '\*'\)/);
  assert.match(SRC, /window\.CustomBg = \{\s*apply, repaint,/);
  const at = BRIDGE.indexOf('function onDisplaysChanged(');
  const body = BRIDGE.slice(at, BRIDGE.indexOf('\n  }\n', at));
  assert.match(body, /window\.CustomBg\.repaint\(\)/);
});

test('an emptied background shows the theme, never white', () => {
  // Verified in Chromium: on a dark dashboard (root color-scheme: dark, set by
  // theme-tokens.js) a frame whose document declares no scheme gets an OPAQUE
  // WHITE backdrop, which shows the moment its canvas is empty. With
  // color-scheme: normal on the element, the same frame is transparent.
  assert.match(read('../js/look/theme-tokens.js'), /root\.style\.colorScheme = palette\.tone;/,
    'if the root stops carrying a scheme, this guard can be revisited');
  // Every backdrop frame (the front layer too) is built by makeFrame().
  const mount = SRC.slice(SRC.indexOf('function makeFrame('), SRC.indexOf('frame.srcdoc = buildSrcdoc(', SRC.indexOf('function makeFrame(')));
  assert.match(mount, /frame\.style\.colorScheme = 'normal';/);
});

// An HDR switch (Discord, Dec 2026): the window moved and came back, and from then on
// the bats of a drawFront() left trails in a strip over the widgets. The canvas no
// longer matched the size the snippet was told, and no resize event said so. Each
// paint now checks it, and only a real change of size sets the canvas again.
function runPaints(code) {
  const doc = buildSrcdoc(code, {}, 30, false);
  const start = doc.indexOf('<script>') + '<script>'.length;
  const script = doc.slice(start, doc.indexOf('</scr' + 'ipt>', start));
  let rafs = [];
  let scale = 1;
  const seen = [];
  const canvas = { width: 0, height: 0, addEventListener() {} };
  const ctx2d = {
    setTransform(a) { scale = a; },
    fillRect() {},
  };
  canvas.getContext = () => ctx2d;
  const win = {
    innerWidth: 2560, innerHeight: 400, devicePixelRatio: 1.5, // under the pixel cap
    document: { getElementById: () => canvas, addEventListener() {}, hidden: false },
    addEventListener() {},
    requestAnimationFrame: (cb) => { rafs.push(cb); return rafs.length; },
    cancelAnimationFrame: () => { rafs = []; },
    // The loop sleeps on a timer between paints and the boot waits 3 s: run them now.
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
    performance: { timeOrigin: 0, now: () => 0 },
    parent: { postMessage() {} },
    __seen: (w) => seen.push({ w, width: canvas.width, scale }),
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(script, win);
  let t = 0;
  const paint = () => { const cbs = rafs; rafs = []; t += 1000; cbs.forEach((cb) => cb(t)); };
  return { win, paint, seen };
}

test('a paint sets the canvas again when the window changed unseen, and only then', () => {
  const f = runPaints('function draw(ctx,t,w){__seen(w);}');
  f.paint();
  assert.deepEqual(f.seen.at(-1), { w: 2560, width: 3840, scale: 1.5 });
  f.win.innerWidth = 1920; // the window changed, no resize event
  f.paint();
  assert.deepEqual(f.seen.at(-1), { w: 1920, width: 2880, scale: 1.5 });
  f.win.devicePixelRatio = 1.75; // moved to a denser screen, no event
  f.paint();
  assert.deepEqual(f.seen.at(-1), { w: 1920, width: 3360, scale: 1.75 });
});
