// The small picture of the person's own camera in the Discord tile (js/discord-widget/camera-view.js):
// it is let go before Discord takes the camera, and never stays on behind the person's back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../js/discord-widget/camera-view.js', import.meta.url), 'utf8');
const settle = () => new Promise((resolve) => { setImmediate(resolve); });

function element(tag, cls = '', words = '') {
  const node = {
    tag, className: cls, textContent: words, kids: [], dataset: {}, hidden: false, heard: {},
    append(...k) { this.kids.push(...k); }, replaceChildren(...k) { this.kids = k; }, after(k) { this.next = k; }, setAttribute() {}, focus() {}, closest: () => ({ getBoundingClientRect: () => ({ bottom: 0 }) }), getBoundingClientRect: () => ({ bottom: -99 }), querySelectorAll() { return this.all().filter((n) => n.tag === 'button'); }, play: async () => {},
    addEventListener(name, fn) { this.heard[name] = fn; },
    all() { return [this, ...this.kids.flatMap((k) => k.all())]; },
  };
  return node;
}

function tile({ getUserMedia, mediaDevices = { getUserMedia }, platform = 'darwin' } = {}) {
  const timers = new Set();
  const heard = {};
  const state = { voice: { channel: { id: '1' }, camera: false } };
  const box = element('div');
  let made = null;
  const mount = { isConnected: true, offsetParent: {}, querySelector: () => made };
  const after = { after(node) { made = node; } };
  const document = { hidden: false, documentElement: { lang: 'en' }, createElement: element, addEventListener: (name, fn) => { heard[name] = fn; } };
  const window = { XenonPlatform: platform, addEventListener() {} };
  vm.runInNewContext(CODE, {
    window, document, navigator: { mediaDevices }, Object, Promise,
    setTimeout: (fn, ms) => { const timer = { fn, ms }; timers.add(timer); return timer; }, clearTimeout: (timer) => timers.delete(timer), setInterval: (fn, ms) => { const timer = { fn, ms }; timers.add(timer); return timer; }, clearInterval: (timer) => timers.delete(timer),
  });
  const api = window.DiscordWidgetCameraView({ el: element, t: (key, words) => words, discordState: state, paint: () => api.paintCamera(mount, after) });
  const late = (ms) => { for (const timer of [...timers]) if (timer.ms === ms) { timers.delete(timer); timer.fn(); } };
  const words = () => (made && !made.hidden ? made.all().map((n) => n.textContent).filter(Boolean) : []);
  const press = (label) => made.all().find((n) => n.tag === 'button' && n.textContent === label).heard.click();
  return { api, state, mount, box, document, heard, late, words, press };
}

function camera() {
  const tracks = [];
  const getUserMedia = async () => {
    const track = { label: 'Desk camera (046d:085e)', stopped: false, stop() { this.stopped = true; }, addEventListener() {} };
    tracks.push(track);
    return { id: `s${tracks.length}`, getTracks: () => [track], getVideoTracks: () => [track] };
  };
  return { tracks, getUserMedia };
}

test('the picture shows with the name of the camera, and nothing is turned on yet', async () => {
  const cam = camera();
  const p = tile(cam);
  p.api.open(p.mount, () => assert.fail('not pressed'));
  assert.ok(p.words().includes('Starting the camera…'));
  await settle();
  assert.deepEqual(p.words(), ['Look before you turn it on', 'Desk camera', 'Turn on', 'Cancel']);
});

test('the camera is let go before Discord takes it, then shown again while it is on', async () => {
  const cam = camera();
  const p = tile(cam);
  p.api.open(p.mount, async () => { assert.equal(cam.tracks[0].stopped, true); p.state.voice.camera = true; return true; });
  await settle();
  p.press('Turn on');
  assert.equal(p.state.voice.camera, false, 'Discord is not asked before the camera is free');
  assert.deepEqual(p.words(), ['Starting the camera…'], 'the card stays, with nothing more to press');
  p.late(400);
  await settle();
  p.late(1500);
  await settle();
  assert.deepEqual(p.words(), ['Your camera is on', 'Desk camera']);
  p.state.voice.camera = false;
  p.api.paintCamera(p.mount, {});
  assert.deepEqual([cam.tracks[1].stopped, p.words()], [true, []]);
});

test('a camera that belongs to Discord alone leaves no picture and no error', async () => {
  const cam = camera();
  let asked = 0;
  const p = tile({ getUserMedia: () => { asked += 1; return asked === 1 ? cam.getUserMedia() : Promise.reject(Object.assign(new Error('busy'), { name: 'NotReadableError' })); } });
  p.api.open(p.mount, async () => { p.state.voice.camera = true; return true; });
  await settle();
  p.press('Turn on');
  p.late(400);
  await settle();
  p.late(1500);
  await settle();
  assert.deepEqual([asked, p.words()], [2, []]);
});

for (const platform of ['win32', 'linux']) {
  test(`on ${platform}, once Discord has the camera it is never taken back`, async () => {
    const cam = camera();
    const p = tile({ ...cam, platform });
    p.api.open(p.mount, async () => { p.state.voice.camera = true; return true; });
    await settle();
    p.press('Turn on');
    p.late(400);
    await settle();
    p.late(1500);
    await settle();
    assert.deepEqual([cam.tracks.length, cam.tracks[0].stopped, p.words()], [1, true, []]);
  });
}

for (const [name, words] of [['NotReadableError', 'Another app is using the camera, so there is no preview'], ['NotFoundError', 'No camera found on this computer'], ['NotAllowedError', 'Xenon may not use the camera here, so there is no preview']]) {
  test(`${name}: says why, and the camera can still be turned on`, async () => {
    let confirmed = false;
    const p = tile({ getUserMedia: () => Promise.reject(Object.assign(new Error('x'), { name })) });
    p.api.open(p.mount, async () => { confirmed = true; return false; });
    await settle();
    assert.deepEqual(p.words(), ['Turn on the camera?', words, 'Turn on', 'Cancel']);
    p.press('Turn on');
    await settle();
    assert.deepEqual([confirmed, p.words()], [true, []]);
  });
}

test('a screen with no camera access, or one that never answers, says so', async () => {
  const none = tile({ mediaDevices: null });
  none.api.open(none.mount, () => {});
  await settle();
  assert.ok(none.words().includes('The preview does not work on this screen'));
  const cam = camera();
  let answer;
  const mute = tile({ getUserMedia: () => new Promise((resolve) => { answer = resolve; }) });
  mute.api.open(mute.mount, () => {});
  mute.late(20000);
  await settle();
  assert.ok(mute.words().includes('The preview does not work on this screen'));
  answer(await cam.getUserMedia());
  await settle();
  assert.equal(cam.tracks[0].stopped, true, 'an answer that comes later is let go');
});

test('it is let go when it is cancelled, when nobody looks, and when the call ends', async () => {
  for (const leave of [(p) => p.press('Cancel'), (p) => { p.document.hidden = true; p.heard.visibilitychange(); }, (p) => { p.mount.querySelector().checkVisibility = () => false; p.late(1000); }, (p) => { p.mount.isConnected = false; p.late(1000); }, (p) => { p.state.voice.channel = null; p.api.paintCamera(p.mount, {}); }]) {
    const cam = camera();
    const p = tile(cam);
    p.api.open(p.mount, () => {});
    await settle();
    leave(p);
    assert.deepEqual([cam.tracks[0].stopped, p.words()], [true, []]);
  }
});

test('turned on while it is still starting: it is let go first, and then Discord is asked', async () => {
  const cam = camera();
  let answer;
  const p = tile({ getUserMedia: () => new Promise((resolve) => { answer = resolve; }) });
  let asked = false;
  p.api.open(p.mount, async () => { asked = cam.tracks[0].stopped; return true; });
  p.press('Turn on');
  p.late(400);
  await settle();
  assert.equal(asked, false);
  answer(await cam.getUserMedia());
  await settle();
  p.late(400);
  await settle();
  assert.equal(asked, true);
});

test('Discord is not asked any more when the call ends before the camera is free', async () => {
  const p = tile(camera());
  p.api.open(p.mount, () => assert.fail('the call is over'));
  await settle();
  p.press('Turn on');
  p.state.voice.channel = null;
  p.api.paintCamera(p.mount, {});
  p.late(400);
  await settle();
  assert.deepEqual(p.words(), []);
});
