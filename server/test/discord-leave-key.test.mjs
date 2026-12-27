// The Leave key of the Discord tile is held, not tapped (js/discord-widget/leave-key.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../js/discord-widget/leave-key.js', import.meta.url), 'utf8');

function key({ channel = { id: '1' } } = {}) {
  const on = {}; const cls = new Set(); const did = []; const said = [];
  let timer = null;
  const part = {};
  const btn = {
    isConnected: true,
    addEventListener: (type, fn) => { on[type] = fn; },
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)) },
    querySelector: () => part,
  };
  const context = vm.createContext({ window: {}, setTimeout: (fn) => { timer = fn; return 1; }, clearTimeout: () => { timer = null; } });
  vm.runInContext(CODE, context);
  const discordState = { voice: { ok: true, channel } };
  const { paintLeave } = context.window.DiscordWidgetLeaveKey({
    t: (_k, fb) => fb, ICONS: { leave: '' }, discordState, runAction: (_b, a) => did.push(a.type), say: (w) => said.push(w),
  });
  paintLeave({ querySelector: () => btn });
  const fire = (type, e = {}) => on[type]({ button: 0, detail: 1, preventDefault() {}, ...e });
  return { fire, cls, did, btn, discordState, said, elapse: () => timer?.(), waiting: () => !!timer };
}

test('held to the end, it leaves once', () => {
  const k = key();
  k.fire('pointerdown'); assert.ok(k.cls.has('is-holding'));
  k.elapse(); k.fire('pointerup'); k.fire('click');
  assert.deepEqual(k.did, ['discordLeave']);
  assert.ok(!k.cls.has('is-holding'));
});

test('a tap does not leave, and says what to do', () => {
  const k = key();
  k.fire('pointerdown'); k.fire('pointerup'); k.fire('click');
  assert.deepEqual(k.did, []);
  assert.deepEqual(k.said, ['Hold Leave to leave the call']);
});

test('sliding off the key or scrolling stops it without a word', () => {
  for (const type of ['pointerleave', 'pointercancel', 'blur']) {
    const k = key();
    k.fire('pointerdown'); k.fire(type);
    assert.equal(k.waiting(), false); assert.deepEqual([k.did, k.said], [[], []]);
  }
});

test('the keyboard and a screen reader press it at once', () => {
  const k = key();
  k.fire('pointerdown'); k.fire('pointerup'); k.fire('click');      // a tap before does not count
  k.fire('click', { detail: 0 });
  assert.deepEqual(k.did, ['discordLeave']);
});

test('out of a call it does nothing', () => {
  const k = key({ channel: null });
  k.fire('pointerdown'); k.fire('click', { detail: 0 });
  assert.deepEqual([k.did, k.waiting()], [[], false]);
});

test('a click whose press was on something lying over the key does not leave', () => {
  const k = key();
  k.fire('click', { detail: 1 });
  assert.deepEqual([k.did, k.said], [[], []]);
});

test('a hold does nothing once the key is gone from the page or the call has ended', () => {
  const gone = key(); gone.fire('pointerdown'); gone.btn.isConnected = false; gone.elapse();
  const over = key(); over.fire('pointerdown'); over.discordState.voice.channel = null; over.elapse();
  assert.deepEqual([gone.did, over.did], [[], []]);
});
