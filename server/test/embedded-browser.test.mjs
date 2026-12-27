import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import './keep-loop-alive.mjs';
import { engineSource } from './engine-source.mjs';
import { browserSource } from './browser-source.mjs';
const require = createRequire(import.meta.url);
const eb = require('../windows-tiles/embedded-browser.js');

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
// A chain of CDP answers takes as long as the machine's timers allow (a Windows runner
// is slow to tick): wait for what the test asserts, not for a guessed time.
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await delay(10);
}

// ── Pure helpers ──────────────────────────────────────────────────────────────

test('normalizeUrl accepts http/https and prepends https to a bare host', () => {
  assert.deepEqual(eb.normalizeUrl('https://example.com/x'), { ok: true, url: 'https://example.com/x' });
  assert.equal(eb.normalizeUrl('http://a.b/').url, 'http://a.b/');
  assert.equal(eb.normalizeUrl('example.com').url, 'https://example.com/');
});

test('edgeArgs disables extensions by default and loads them when opted in', () => {
  // Default (no ad-blocker): the lean profile keeps --disable-extensions and never
  // loads one.
  const off = eb.edgeArgs('C:/profile');
  assert.ok(off.includes('--disable-extensions'));
  assert.ok(!off.some((a) => a.startsWith('--load-extension')));

  // Empty array is treated the same as "off".
  assert.ok(eb.edgeArgs('C:/profile', []).includes('--disable-extensions'));

  // Opt-in: --disable-extensions is dropped and the chosen dirs are loaded.
  const on = eb.edgeArgs('C:/profile', ['C:/ext/ubol']);
  assert.ok(!on.includes('--disable-extensions'));
  assert.ok(on.includes('--load-extension=C:/ext/ubol'));

  // Multiple extensions join with a comma; falsy entries are ignored.
  const multi = eb.edgeArgs('C:/profile', ['C:/a', null, 'C:/b']);
  assert.ok(multi.includes('--load-extension=C:/a,C:/b'));
});

test('edgeArgs keeps off-screen tiles from being throttled (live streams stay alive, #116)', () => {
  // Every headless window is parked off-screen, so without these Chromium
  // backgrounds the renderer and throttles timers on EVERY tile — an HLS stream
  // then dies ~5 min in with hls.networkError.levelLoadTimeOut. These four flags
  // (the last carried in --disable-features) keep the page running at full speed.
  const args = eb.edgeArgs('C:/profile');
  assert.ok(args.includes('--disable-background-timer-throttling'));
  assert.ok(args.includes('--disable-backgrounding-occluded-windows'));
  assert.ok(args.includes('--disable-renderer-backgrounding'));
  const feats = args.find((a) => a.startsWith('--disable-features='));
  assert.ok(feats && feats.split('=')[1].split(',').includes('CalculateNativeWinOcclusion'));
});

test('normalizeUrl rejects non-http(s) schemes and empty input', () => {
  assert.equal(eb.normalizeUrl('').ok, false);
  assert.equal(eb.normalizeUrl('   ').error, 'empty_url');
  assert.equal(eb.normalizeUrl('file:///c:/secret.txt').error, 'blocked_scheme');
  assert.equal(eb.normalizeUrl('javascript:alert(1)').error, 'blocked_scheme');
  assert.equal(eb.normalizeUrl('chrome://settings').error, 'blocked_scheme');
});

test('normalizeUrl searches free text instead of navigating to a dead host', () => {
  // A bare word or a phrase is a search, like a browser omnibox — not https://google.
  assert.equal(eb.normalizeUrl('google').url, 'https://www.google.com/search?q=google');
  assert.equal(eb.normalizeUrl('best pizza milano').url, 'https://www.google.com/search?q=best%20pizza%20milano');
  // Real hostnames, IPs, ports and localhost still navigate directly.
  assert.equal(eb.normalizeUrl('example.com').url, 'https://example.com/');
  assert.equal(eb.normalizeUrl('sub.example.co.uk/path').url, 'https://sub.example.co.uk/path');
  assert.equal(eb.normalizeUrl('localhost:3030').url, 'https://localhost:3030/');
  assert.equal(eb.normalizeUrl('192.168.1.10').url, 'https://192.168.1.10/');
});

test('Enter brings its character on the key itself, and pasted text goes in whole', () => {
  const enter = eb.inputToCdp({ kind: 'key', subtype: 'down', key: 'Enter', code: 'Enter', keyCode: 13, modifiers: 8 });
  assert.equal(enter.params.text, '\r');
  assert.equal(eb.inputToCdp({ kind: 'key', subtype: 'up', key: 'Enter', code: 'Enter', keyCode: 13 }).params.text, undefined);
  assert.deepEqual(eb.inputToCdp({ kind: 'text', text: 'one\ntwo' }), { method: 'Input.insertText', params: { text: 'one\ntwo' } });
  assert.equal(eb.inputToCdp({ kind: 'text', text: '' }), null);
  assert.equal(eb.inputToCdp({ kind: 'text', text: 7 }), null);
});

test('a letter names no native key, and on a Mac an editing shortcut brings its command', () => {
  const key = (letter, modifiers, mac) => eb.inputToCdp({ kind: 'key', subtype: 'down', key: letter, keyCode: 65, modifiers }, mac).params;
  assert.equal('nativeVirtualKeyCode' in key('a', 0, true), false);
  assert.deepEqual([key('a', 4, true).commands, key('Z', 12, true).commands, key('z', 4, true).commands], [['selectAll'], ['redo'], ['undo']]);
  for (const plain of [key('a', 0, true), key('q', 4, true), key('constructor', 4, true), key('a', 4, false), key('a', 2, false)]) assert.equal(plain.commands, undefined);
});

test('inputToCdp maps mouse, wheel and key events; rejects unknown', () => {
  assert.deepEqual(eb.inputToCdp({ kind: 'mouse', subtype: 'pressed', x: 10, y: 20, button: 'left', clickCount: 1 }), {
    method: 'Input.dispatchMouseEvent',
    params: { type: 'mousePressed', x: 10, y: 20, button: 'left', buttons: 0, clickCount: 1, modifiers: 0 },
  });
  assert.equal(eb.inputToCdp({ kind: 'wheel', x: 1, y: 2, deltaX: 0, deltaY: -120 }).params.type, 'mouseWheel');
  const key = eb.inputToCdp({ kind: 'key', subtype: 'down', key: 'a', code: 'KeyA', keyCode: 65, modifiers: 8 });
  assert.equal(key.method, 'Input.dispatchKeyEvent');
  assert.equal(key.params.type, 'keyDown');
  assert.equal(key.params.windowsVirtualKeyCode, 65);
  assert.equal(key.params.modifiers, 8);
  assert.equal(eb.inputToCdp({ kind: 'nope' }), null);
  assert.equal(eb.inputToCdp(null), null);
});

test('inputToCdp maps touch events; end/cancel send empty touchPoints', () => {
  const start = eb.inputToCdp({ kind: 'touch', subtype: 'start', x: 10, y: 20 });
  assert.equal(start.method, 'Input.dispatchTouchEvent');
  assert.equal(start.params.type, 'touchStart');
  assert.deepEqual(start.params.touchPoints, [{ x: 10, y: 20 }]);
  assert.deepEqual(eb.inputToCdp({ kind: 'touch', subtype: 'move', x: 1, y: 2 }).params.touchPoints, [{ x: 1, y: 2 }]);
  assert.deepEqual(eb.inputToCdp({ kind: 'touch', subtype: 'end', x: 1, y: 2 }).params.touchPoints, []);
  assert.deepEqual(eb.inputToCdp({ kind: 'touch', subtype: 'cancel' }).params.touchPoints, []);
  assert.equal(eb.inputToCdp({ kind: 'touch', subtype: 'bogus' }), null);
});

test('available() returns a boolean', () => {
  const host = eb.createEmbeddedBrowser({ launch: async () => ({}), WebSocketImpl: function () {} });
  assert.equal(typeof host.available(), 'boolean');
});

// ── CDP lifecycle, driven by a fake launcher + fake WebSocket (no real Edge) ──

let seq = 0;
function makeFakeWS(onFrameSessions) {
  return class FakeCdpWS {
    constructor() { this.l = {}; setTimeout(() => this._emit('open', {}), 0); }
    addEventListener(type, cb) { this.l[type] = cb; }
    _emit(type, ev) { if (this.l[type]) this.l[type](ev); }
    send(raw) {
      const m = JSON.parse(raw);
      let result = {};
      if (m.method === 'Target.createTarget') result = { targetId: 'T' + (++seq) };
      else if (m.method === 'Target.attachToTarget') result = { sessionId: 'S' + (++seq) };
      else if (m.method === 'Page.getNavigationHistory') result = { currentIndex: 0, entries: [{ id: 1 }] };
      setTimeout(() => this._emit('message', { data: JSON.stringify({ id: m.id, result }) }), 0);
      // When a screencast starts, push one frame so we can assert delivery + ack.
      if (m.method === 'Page.startScreencast' && onFrameSessions) {
        setTimeout(() => this._emit('message', { data: JSON.stringify({
          method: 'Page.screencastFrame', sessionId: m.sessionId,
          params: { data: 'AAAA', metadata: { deviceWidth: 800, deviceHeight: 600 }, sessionId: 1 },
        }) }), 0);
      }
    }
    close() { setTimeout(() => this._emit('close', {}), 0); }
  };
}

test('open() creates a target, attaches a session and navigates; startScreencast delivers a frame and acks it', async () => {
  const acks = [];
  class TrackingWS extends makeFakeWS(true) {
    send(raw) { const m = JSON.parse(raw); if (m.method === 'Page.screencastFrameAck') acks.push(m.params.sessionId); return super.send(raw); }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: TrackingWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });

  let frame = null;
  await host.open('browser', 'example.com', 400, 300, (data, meta) => { frame = { data, meta }; });
  await host.startScreencast('browser');
  await delay(30);

  assert.equal(host._tiles.has('browser'), true);
  assert.ok(frame, 'a screencast frame was delivered');
  assert.equal(frame.data, 'AAAA');
  assert.equal(frame.meta.deviceWidth, 800);
  assert.deepEqual(acks, [1], 'the frame was acknowledged');
  host.shutdown();
});

test('every page opens in a browser window of its own (#116)', async () => {
  // Chromium composites only the FOREGROUND tab of a window, and a screencast is
  // driven by the compositor. Created as tabs, all but the newest tile stopped
  // sending frames and kept their last picture forever - a screencast is
  // change-driven, so nothing ever corrected it and nothing looked like an error.
  //
  // That is what two open dashboards did to each other: the Edge panel and a
  // browser window on the PC each open their own page for the same tile (they can
  // be different sizes), so whichever opened last froze the other, and closing
  // either one brought the survivor back. Measured against a real Chromium: two
  // 1280x720 tiles on a page repainting every frame went from 0.0 and 23.7 frames
  // per second to 24.0 and 23.8.
  const created = [];
  class SpyWS extends makeFakeWS(true) {
    send(raw) { const m = JSON.parse(raw); if (m.method === 'Target.createTarget') created.push(m.params); return super.send(raw); }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: SpyWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });

  await host.open('edge', 'example.com', 800, 480, () => {});
  await host.open('desktop', 'example.com', 1600, 900, () => {});
  await delay(30);

  assert.ok(created.length >= 2, 'both tiles created a target');
  for (const params of created) {
    assert.equal(params.newWindow, true, 'a tile created as a tab freezes every older tile');
  }
  host.shutdown();
});

test('a browser that rejects newWindow still gets a tile', async () => {
  // One tile in a shared window behaves exactly as it did before, so a build that
  // does not understand the parameter must fall back rather than fail to open.
  const created = [];
  class PickyWS extends makeFakeWS(true) {
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Target.createTarget') {
        created.push(m.params);
        if (m.params && m.params.newWindow) {
          setTimeout(() => this._emit('message', { data: JSON.stringify({
            id: m.id, error: { code: -32602, message: 'Invalid parameters: newWindow' },
          }) }), 0);
          return;
        }
      }
      return super.send(raw);
    }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: PickyWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });

  await host.open('edge', 'example.com', 800, 480, () => {});
  await delay(30);
  assert.equal(host._tiles.has('edge'), true, 'the tile opened anyway');
  assert.ok(created.some((p) => p && p.newWindow === true), 'it asked for a window first');
  assert.ok(created.some((p) => !p || p.newWindow !== true), 'then retried without the parameter');

  // The refusal is remembered: the next tile does not pay for the round trip again.
  created.length = 0;
  await host.open('desktop', 'example.com', 800, 480, () => {});
  await delay(30);
  assert.ok(created.length > 0 && created.every((p) => !p || p.newWindow !== true), 'it stopped asking');
  host.shutdown();
});

test('a popup auto-attaches as a stacked page and detaches back to the opener', async () => {
  let wsInstance = null;
  class DriveWS extends makeFakeWS(true) {
    constructor(...a) { super(...a); wsInstance = this; }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: DriveWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await host.open('browser', 'twitch.tv', 400, 300, () => {});
  await host.startScreencast('browser');
  await delay(20);
  const tile = host._tiles.get('browser');
  assert.equal(tile.pages.length, 1, 'the tile starts with just its base page');
  const baseSession = tile.pages[0].sessionId;
  const baseTarget = tile.pages[0].targetId;

  // The page opens an OAuth "Continue with…" popup → discovered as a new page target
  // whose opener is our base page. We attach + stack it as the active page.
  wsInstance._emit('message', { data: JSON.stringify({
    method: 'Target.targetCreated',
    params: { targetInfo: { targetId: 'PT1', type: 'page', openerId: baseTarget } },
  }) });
  await delay(30);
  assert.equal(tile.pages.length, 2, 'the popup is stacked as a new page');
  assert.equal(tile.pages[1].targetId, 'PT1', 'the popup is now the active page');

  // A discovered target we DIDN'T open (no opener) must be ignored, not stacked.
  wsInstance._emit('message', { data: JSON.stringify({
    method: 'Target.targetCreated',
    params: { targetInfo: { targetId: 'PT-orphan', type: 'page', openerId: '' } },
  }) });
  await delay(10);
  assert.equal(tile.pages.length, 2, 'an unrelated target is not stacked');

  // The popup self-closes (window.close() / the OAuth callback) → targetDestroyed.
  wsInstance._emit('message', { data: JSON.stringify({
    method: 'Target.targetDestroyed', params: { targetId: 'PT1' } }) });
  await delay(20);
  assert.equal(tile.pages.length, 1, 'the tile hands back to the opener');
  assert.equal(tile.pages[0].sessionId, baseSession, 'the opener is active again');
  host.shutdown();
});

test('a tile that keeps to its site hands a link over: the window is closed, never shown', async () => {
  let ws = null;
  const closed = [];
  class LinkWS extends makeFakeWS(false) {
    constructor(...a) { super(...a); ws = this; }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Target.closeTarget') closed.push(m.params.targetId);
      if (m.method === 'Target.getTargetInfo') { setTimeout(() => this._emit('message', { data: JSON.stringify({ id: m.id, result: { targetInfo: { url: 'https://example.com/login' } } }) }), 0); return; }
      super.send(raw);
    }
  }
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: LinkWS, launch: async () => ({ proc: { on() {}, kill() {}, unref() {} }, wsUrl: 'ws://x' }), idleMs: 10000 });
  try {
    const links = [];
    await host.open('chat', 'discord.com', 400, 300, () => {}, () => {}, { silent: true, onLink: (url) => links.push(url) });
    const { pages } = host._tiles.get('chat');
    for (const [targetId, url] of [['L1', ''], ['L2', 'https://example.com/b']]) ws._emit('message', { data: JSON.stringify({ method: 'Target.targetCreated', params: { targetInfo: { targetId, type: 'page', url, openerId: pages[0].targetId } } }) });
    await delay(180);
    assert.deepEqual([links.sort(), closed.filter((id) => id.startsWith('L')).sort(), pages.length], [['https://example.com/b', 'https://example.com/login'], ['L1', 'L2'], 1]);
  } finally { host.shutdown(); }
});

test('a popup whose attach fails is closed, never leaked as a live Edge tab', async () => {
  let wsInstance = null;
  const closed = [];
  class FailAttachWS extends makeFakeWS(false) {
    constructor(...a) { super(...a); wsInstance = this; }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Target.closeTarget') closed.push(m.params.targetId);
      // Reject the popup's attach specifically — the base page attaches fine.
      if (m.method === 'Target.attachToTarget' && m.params.targetId === 'PT-fail') {
        setTimeout(() => this._emit('message', { data: JSON.stringify({ id: m.id, error: { message: 'No target with given id' } }) }), 0);
        return;
      }
      return super.send(raw);
    }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: FailAttachWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await host.open('browser', 'example.com', 400, 300, () => {});
  const baseTarget = host._tiles.get('browser').pages[0].targetId;

  wsInstance._emit('message', { data: JSON.stringify({
    method: 'Target.targetCreated',
    params: { targetInfo: { targetId: 'PT-fail', type: 'page', openerId: baseTarget } },
  }) });
  await delay(30);
  assert.equal(host._tiles.get('browser').pages.length, 1, 'the failed popup is not stacked');
  assert.ok(closed.includes('PT-fail'), 'the unattachable popup target is closed');
  host.shutdown();
});

test('the orphan sweep closes page targets owned by no tile and spares owned ones', async () => {
  let wsInstance = null;
  const closed = [];
  class SweepWS extends makeFakeWS(false) {
    constructor(...a) { super(...a); wsInstance = this; }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Target.closeTarget') closed.push(m.params.targetId);
      if (m.method === 'Target.getTargets') {
        const owned = wsInstance._ownedTarget;
        setTimeout(() => this._emit('message', { data: JSON.stringify({ id: m.id, result: { targetInfos: [
          { targetId: owned, type: 'page' },            // the tile's own page — spared
          { targetId: 'GHOST-1', type: 'page' },        // leaked popup — reclaimed
          { targetId: 'SW-1', type: 'service_worker' }, // non-page — ignored
        ] } }) }), 0);
        return;
      }
      return super.send(raw);
    }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: SweepWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await host.open('browser', 'example.com', 400, 300, () => {});
  wsInstance._ownedTarget = host._tiles.get('browser').pages[0].targetId;

  await host._sweepOrphanTargets();
  await delay(20);
  assert.ok(closed.includes('GHOST-1'), 'the unowned page target is closed');
  assert.ok(!closed.includes(wsInstance._ownedTarget), 'the owned page target is spared');
  assert.ok(!closed.includes('SW-1'), 'non-page targets are ignored');
  host.shutdown();
});

test('open() strips "Headless" from the UA and injects the same-tab shim', async () => {
  const sent = [];
  class CaptureWS extends makeFakeWS(false) {
    send(raw) {
      const m = JSON.parse(raw);
      sent.push(m);
      if (m.method === 'Browser.getVersion') {
        setTimeout(() => this._emit('message', { data: JSON.stringify({
          id: m.id, result: { userAgent: 'Mozilla/5.0 HeadlessChrome/120 Edg/120' },
        }) }), 0);
        return;
      }
      return super.send(raw);
    }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: CaptureWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await host.open('browser', 'twitch.tv', 400, 300, () => {});

  const ua = sent.find((m) => m.method === 'Emulation.setUserAgentOverride');
  assert.ok(ua, 'a UA override was set');
  assert.equal(/Headless/i.test(ua.params.userAgent), false, 'the Headless token is stripped');
  // Brands must be supplied too, or navigator.userAgentData.brands is wiped to []
  // (itself a bot tell) — and they must not carry the Headless marker.
  const md = ua.params.userAgentMetadata;
  assert.ok(md && Array.isArray(md.brands) && md.brands.length > 0, 'UA-CH brands are provided');
  assert.equal(/Headless/i.test(JSON.stringify(md.brands)), false, 'brands carry no Headless marker');
  const shim = sent.find((m) => m.method === 'Page.addScriptToEvaluateOnNewDocument');
  assert.ok(shim, 'the same-tab shim is injected');
  assert.ok(/navigator\).{0,20}webdriver|webdriver/.test(shim.params.source), 'the shim spoofs navigator.webdriver');
  // The shim must be set before navigation so it applies to the loaded page.
  const shimIdx = sent.findIndex((m) => m.method === 'Page.addScriptToEvaluateOnNewDocument');
  const navIdx = sent.findIndex((m) => m.method === 'Page.navigate');
  assert.ok(shimIdx >= 0 && navIdx >= 0 && shimIdx < navIdx, 'shim is injected before navigate');
  host.shutdown();
});

test('clearData wipes the tile page storage and hard-reloads', async () => {
  const sent = [];
  class CaptureWS extends makeFakeWS(false) {
    send(raw) {
      const m = JSON.parse(raw);
      sent.push(m);
      // Answer ONLY the in-page storage wipe (it resolves to the page origin).
      // open() also fires a Widevine warm-up Runtime.evaluate; that one must fall
      // through to the default `{}` reply so the CDM warm-up bails immediately —
      // intercepting it made the probe read a non-'ok' value and spin its capped
      // (unref'd) retry loop, so open() never settled and the test hung.
      if (m.method === 'Runtime.evaluate' && /localStorage/.test((m.params && m.params.expression) || '')) {
        setTimeout(() => this._emit('message', { data: JSON.stringify({ id: m.id, result: { result: { value: 'https://twitch.tv' } } }) }), 0);
        return;
      }
      return super.send(raw);
    }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: CaptureWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await host.open('browser', 'twitch.tv', 400, 300, () => {});
  sent.length = 0;
  await host.clearData('browser');

  assert.ok(sent.find((m) => m.method === 'Runtime.evaluate'), 'the in-page storage wipe runs');
  const clear = sent.find((m) => m.method === 'Storage.clearDataForOrigin');
  assert.ok(clear, 'CDP storage clear runs for the reported origin');
  assert.equal(clear.params.origin, 'https://twitch.tv');
  assert.ok(/cookies/.test(clear.params.storageTypes) && /local_storage/.test(clear.params.storageTypes), 'cookies + local storage are cleared');
  const reload = sent.find((m) => m.method === 'Page.reload');
  assert.ok(reload && reload.params.ignoreCache === true, 'the page hard-reloads');
  host.shutdown();
});

test('clearData throws for an unknown tile', async () => {
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: makeFakeWS(false), launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await assert.rejects(host.clearData('nope'), /no_tile/);
  host.shutdown();
});

test('navigate rejects a blocked scheme', async () => {
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: makeFakeWS(false), launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  await host.open('browser', 'example.com', 400, 300, () => {});
  await assert.rejects(host.navigate('browser', 'file:///etc/passwd'), /blocked_scheme/);
  host.shutdown();
});

test('open() self-heals: a failed first launch is retried and then succeeds', async () => {
  let launches = 0;
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({
    WebSocketImpl: makeFakeWS(true), idleMs: 10000,
    launch: async () => {
      launches += 1;
      if (launches === 1) throw new Error('devtools_port_timeout');   // first attempt fails
      return { proc, wsUrl: 'ws://x' };
    },
  });
  // The retry backoff between launch attempts is a deliberately unref'd timer (so
  // it never blocks a real shutdown). A live Edge keeps the process alive via its
  // ws socket; the fake ws is not a libuv handle, so hold the loop open across the
  // backoff ourselves — otherwise it drains and open() never settles.
  const keepAlive = setInterval(() => {}, 50);
  try {
    await host.open('browser', 'example.com', 400, 300, () => {});
    assert.equal(launches, 2, 'the launch was retried after the first failure');
    assert.equal(host._tiles.has('browser'), true);
  } finally {
    clearInterval(keepAlive);
    host.shutdown();
  }
});

test('the headless browser is killed after the last tile closes (idle)', async () => {
  let killed = false;
  const proc = { on() {}, kill() { killed = true; }, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: makeFakeWS(false), launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 20 });
  await host.open('browser', 'example.com', 400, 300, () => {});
  await host.closeTile('browser');
  await delay(80);
  assert.equal(killed, true, 'Edge process killed once no tiles remain');
  assert.equal(host._tiles.size, 0);
});

// ── Resize repaint (GitHub #116) ─────────────────────────────────────────────

// Collect the width of every Emulation.setDeviceMetricsOverride the host issues.
// forceFrame's repaint nudge is a width+1 wiggle immediately restored, so a forced
// frame shows up here as a [w+1, w] pair.
function trackMetrics(widths) {
  return class MetricsWS extends makeFakeWS(true) {
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Emulation.setDeviceMetricsOverride') widths.push(m.params.width);
      return super.send(raw);
    }
  };
}

test('a resize forces a second repaint once the page has settled (#116)', async () => {
  const widths = [];
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: trackMetrics(widths), launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });

  await host.open('browser', 'example.com', 400, 300, () => {});
  await host.startScreencast('browser');
  await delay(30);

  widths.length = 0;
  await host.setSize('browser', 600, 400);
  await delay(30);
  // The immediate half: the new viewport, then startScreencast's own forced frame.
  assert.deepEqual(widths, [600, 601, 600], 'resize applies the size and forces one frame');

  // The page may still have been relaying out when that frame was captured, and a
  // change-driven screencast would never emit another one — so a second repaint is
  // forced after the settle delay.
  await delay(450);
  assert.deepEqual(widths, [600, 601, 600, 601, 600], 'a second frame is forced once the page settles');

  // …and it does not keep firing.
  await delay(450);
  assert.equal(widths.length, 5, 'the follow-up repaint happens once per resize');
  host.shutdown();
});

test('every viewport is emulated at device scale 1, so a cross-site frame fills its tile', async () => {
  // Above 1, Chromium draws a cross-site iframe at 1/scale in the top-left corner and
  // leaves the rest white: a TikFinity chat widget filled a third of its tile.
  const scales = [];
  class ScaleWS extends makeFakeWS(true) {
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Emulation.setDeviceMetricsOverride') scales.push(m.params.deviceScaleFactor);
      return super.send(raw);
    }
  }
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: ScaleWS, launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });
  try {
    await host.open('browser', 'example.com', 400, 300, () => {});
    await host.startScreencast('browser');
    await host.setSize('browser', 600, 400);
    await delay(30);
    assert.ok(scales.length >= 4, 'open, the forced frames and the resize all set the viewport');
    assert.deepEqual([...new Set(scales)], [1]);
  } finally { host.shutdown(); }
});

test('the settle repaint is dropped when the tile closes first (#116)', async () => {
  const widths = [];
  const proc = { on() {}, kill() {}, unref() {} };
  const host = eb.createEmbeddedBrowser({ WebSocketImpl: trackMetrics(widths), launch: async () => ({ proc, wsUrl: 'ws://x' }), idleMs: 10000 });

  await host.open('browser', 'example.com', 400, 300, () => {});
  await host.startScreencast('browser');
  await delay(30);
  await host.setSize('browser', 600, 400);
  widths.length = 0;
  await host.closeTile('browser');

  await delay(500);
  assert.deepEqual(widths, [], 'nothing is driven at a page that is already gone');
  host.shutdown();
});

// ── One-time reset of a pre-fingerprint-fix ("poisoned") profile ─────────────

test('resetPoisonedProfile wipes an unmarked existing profile once, spares fresh and current ones', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-gen-'));
  const profile = path.join(base, 'embedded-browser-profile');
  const marker = path.join(profile, 'fingerprint-generation');
  const cookieFile = path.join(profile, 'Default', 'Network', 'Cookies');

  // 1. Existing profile from before the fix (Default/ present, no marker) → wiped + marked.
  fs.mkdirSync(path.dirname(cookieFile), { recursive: true });
  fs.writeFileSync(cookieFile, 'poisoned');
  eb.resetPoisonedProfile(profile);
  assert.equal(fs.existsSync(cookieFile), false, 'old site data wiped');
  assert.ok(parseInt(fs.readFileSync(marker, 'utf8'), 10) >= 2, 'generation marker written');

  // 2. Current-generation profile → untouched.
  fs.mkdirSync(path.dirname(cookieFile), { recursive: true });
  fs.writeFileSync(cookieFile, 'fresh-login');
  eb.resetPoisonedProfile(profile);
  assert.equal(fs.readFileSync(cookieFile, 'utf8'), 'fresh-login', 'marked profile is never wiped again');

  // 3. Brand-new profile dir (no Default/) → nothing to wipe, marker written.
  const fresh = path.join(base, 'fresh-profile');
  fs.mkdirSync(fresh, { recursive: true });
  eb.resetPoisonedProfile(fresh);
  assert.ok(fs.existsSync(path.join(fresh, 'fingerprint-generation')), 'fresh profile is just marked');

  fs.rmSync(base, { recursive: true, force: true });
});

// ── An Edge that stays alive but stops answering (GitHub #144) ───────────────
// send() used to wait forever: the tile sat on its loading spinner until Edge
// was killed by hand. Now an unanswered command times out, a quick browser-level
// probe tells a hung Edge from a slow page, and only a hung one is restarted.

// Answers like makeFakeWS until `state.hung` is set, then answers nothing at all.
// With `state.slowNav`, only Page.navigate goes unanswered (a slow site).
function makeHangingWS(state) {
  const Base = makeFakeWS(false);
  return class HangingWS extends Base {
    send(raw) {
      const m = JSON.parse(raw);
      if (state.hung) return;
      if (state.slowNav && m.method === 'Page.navigate') return;
      return super.send(raw);
    }
  };
}

test('a hung Edge is restarted, and the next open works on a fresh one (#144)', async () => {
  const state = { hung: false };
  let launches = 0;
  let kills = 0;
  const host = eb.createEmbeddedBrowser({
    WebSocketImpl: makeHangingWS(state), idleMs: 10000,
    cmdTimeoutMs: 400, navTimeoutMs: 400, probeTimeoutMs: 300,
    launch: async () => { launches += 1; return { proc: { on() {}, kill() { kills += 1; }, unref() {} }, wsUrl: 'ws://x' }; },
  });
  const keepAlive = setInterval(() => {}, 20);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    assert.equal(launches, 1);

    state.hung = true;
    await assert.rejects(host.open('b', 'example.com', 400, 300, () => {}), /cdp_timeout/,
      'an unanswered command fails instead of waiting forever');
    for (let i = 0; i < 500 && kills < 1; i++) await delay(10);   // the probe has its own deadline
    await delay(80);   // the old socket has to be gone before a new open, as the tile waits before its retry
    assert.equal(kills, 1, 'the probe got no answer either: the hung Edge is killed');

    state.hung = false;
    await host.open('c', 'example.com', 400, 300, () => {});
    assert.equal(launches, 2, 'the next open starts a fresh Edge');
    assert.equal(host._tiles.has('c'), true);
  } finally {
    clearInterval(keepAlive);
    host.shutdown();
  }
});

test('a slow page is not a hung browser: Edge is kept (#144)', async () => {
  const state = { slowNav: true };
  let launches = 0;
  let kills = 0;
  const host = eb.createEmbeddedBrowser({
    WebSocketImpl: makeHangingWS(state), idleMs: 10000,
    cmdTimeoutMs: 400, navTimeoutMs: 400, probeTimeoutMs: 300,
    launch: async () => { launches += 1; return { proc: { on() {}, kill() { kills += 1; }, unref() {} }, wsUrl: 'ws://x' }; },
  });
  const keepAlive = setInterval(() => {}, 20);
  try {
    await assert.rejects(host.open('a', 'example.com', 400, 300, () => {}), /cdp_timeout/);
    await delay(450);   // longer than the probe's deadline: an unanswered one would have killed by now
    assert.equal(kills, 0, 'the probe was answered: the browser is alive and stays');
    assert.equal(launches, 1);
  } finally {
    clearInterval(keepAlive);
    host.shutdown();
  }
});

test('the reasons a hung Edge fails with are ones the tile retries on', () => {
  // browser-tile.js retries an open whose error matches this pattern; an error
  // it does not recognise would leave the tile showing nothing.
  const retried = /timeout|connect|launch|exited|closed|port|socket|failed/i;
  const src = engineSource('server/windows-tiles/embedded-browser.js');
  assert.match(src, /reject\(new Error\('cdp_timeout'\)\)/);
  assert.match(src, /killBrowser\('hung_closed'\)/);
  assert.match(src, /killBrowser\('stalled_closed'\)/);
  assert.ok(retried.test('cdp_timeout') && retried.test('hung_closed') && retried.test('stalled_closed'));
  assert.match(browserSource('server/js/browser-tile/browser-tile.js'),
    /return \/timeout\|connect\|launch\|exited\|closed\|port\|socket\|failed\/i\.test/);
});

// An Edge that answers every command but paints nothing (#144 after 5.0): a lost
// frame ack holds the stream, or the renderer stops compositing. Nothing fails, so
// the tile sat on its spinner. A started stream must now paint within frameWaitMs.

// Like makeFakeWS(true), but Page.startScreencast pushes a frame only from the
// `state.paintFrom`-th start on (Infinity = never paints). A repaint nudge
// paints only on the sessions listed in `state.healthy`.
function makeStallingWS(state) {
  const Base = makeFakeWS(false);
  return class StallingWS extends Base {
    frame(sessionId) {
      setTimeout(() => this._emit('message', { data: JSON.stringify({
        method: 'Page.screencastFrame', sessionId,
        params: { data: 'BBBB', metadata: {}, sessionId: 1 },
      }) }), 0);
    }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Page.startScreencast') {
        state.starts += 1;
        state.lastSession = m.sessionId;
        if (state.starts >= state.paintFrom) this.frame(m.sessionId);
      }
      if (m.method === 'Emulation.setDeviceMetricsOverride' && state.healthy && state.healthy.has(m.sessionId)) {
        this.frame(m.sessionId);
      }
      return super.send(raw);
    }
  };
}

function stallingHost(state, counts) {
  return eb.createEmbeddedBrowser({
    WebSocketImpl: makeStallingWS(state), idleMs: 10000, frameWaitMs: 40,
    launch: async () => { counts.launches += 1; return { proc: { on() {}, kill() { counts.kills += 1; }, unref() {} }, wsUrl: 'ws://x' }; },
  });
}

test('a stream that never paints is restarted, and Edge is kept when that works (#144)', async () => {
  const state = { starts: 0, paintFrom: 2 };
  const counts = { launches: 0, kills: 0 };
  const host = stallingHost(state, counts);
  try {
    let frames = 0;
    await host.open('a', 'example.com', 400, 300, () => { frames += 1; });
    await host.startScreencast('a');
    assert.equal(state.starts, 2, 'the silent stream was started again');
    assert.equal(frames, 1, 'the restarted stream painted the tile');
    assert.equal(counts.kills, 0, 'Edge was not restarted');
  } finally { host.shutdown(); }
});

test('Edge that paints nothing even after a stream restart is restarted, with an error the tile retries on (#144)', async () => {
  const state = { starts: 0, paintFrom: Infinity };
  const counts = { launches: 0, kills: 0 };
  const host = stallingHost(state, counts);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    await assert.rejects(host.startScreencast('a'), /stalled_closed/);
    assert.equal(counts.kills, 1, 'the stuck Edge was killed');
    assert.equal(host._tiles.size, 0);

    await delay(80);   // the tile retries after a pause, once the old socket is gone
    state.paintFrom = 0;
    await host.open('b', 'example.com', 400, 300, () => {});
    await host.startScreencast('b');
    assert.equal(counts.launches, 2, 'the retried open runs on a fresh Edge');
  } finally { host.shutdown(); }
});

test('a stream stopped or closed before its first frame is not a stall (#144)', async () => {
  const state = { starts: 0, paintFrom: Infinity };
  const counts = { launches: 0, kills: 0 };
  const host = stallingHost(state, counts);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    const started = host.startScreencast('a');
    await delay(5);
    await host.stopScreencast('a');
    await started;

    await host.open('b', 'example.com', 400, 300, () => {});
    const startedB = host.startScreencast('b');
    await delay(5);
    await host.closeTile('b');
    await startedB;
    await delay(100);
    assert.equal(state.starts, 2, 'no stream was restarted');
    assert.equal(counts.kills, 0, 'Edge was kept');
  } finally { host.shutdown(); }
});

test('a page stuck on its own is reopened without restarting Edge for the other tiles (#144)', async () => {
  const state = { starts: 0, paintFrom: 0, healthy: new Set() };
  const counts = { launches: 0, kills: 0 };
  const host = stallingHost(state, counts);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    await host.startScreencast('a');
    state.healthy.add(state.lastSession);   // tile a keeps painting when asked

    state.paintFrom = Infinity;
    await host.open('b', 'example.com', 400, 300, () => {});
    await assert.rejects(host.startScreencast('b'), /stalled_closed/, 'the tile retries, reopening only its page');
    assert.equal(counts.kills, 0, 'Edge is kept: another tile still paints');
    assert.equal(host._tiles.has('a'), true);
  } finally { host.shutdown(); }
});

test('Edge is restarted for a stall at most once per window (#144)', async () => {
  const state = { starts: 0, paintFrom: Infinity };
  const counts = { launches: 0, kills: 0 };
  const host = stallingHost(state, counts);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    await assert.rejects(host.startScreencast('a'), /stalled_closed/);
    assert.equal(counts.kills, 1);

    await delay(80);
    await host.open('b', 'example.com', 400, 300, () => {});
    await assert.rejects(host.startScreencast('b'), /stalled_closed/, 'the tile still gets an error it handles');
    assert.equal(counts.kills, 1, 'a page that stalls again does not restart Edge again');
  } finally { host.shutdown(); }
});

// #201: on macOS the page Edge streams could turn `hidden` hours into a healthy stream. A hidden
// page composites nothing, so the tile froze on its last picture while the page kept running.
// A screencast alone does not keep a page visible; focus emulation does, for as long as the
// session that asked for it stays attached. This fake paints a session only while it has it.
function makeHiddenPageWS(state) {
  const Base = makeFakeWS(false);
  return class HiddenPageWS extends Base {
    paint(sessionId) {
      if (!state.focused.has(sessionId)) return;
      setTimeout(() => this._emit('message', { data: JSON.stringify({
        method: 'Page.screencastFrame', sessionId,
        params: { data: 'CCCC', metadata: {}, sessionId: 1 },
      }) }), 0);
    }
    send(raw) {
      const m = JSON.parse(raw);
      state.log.push({ method: m.method, sessionId: m.sessionId, params: m.params });
      if (m.method === 'Emulation.setFocusEmulationEnabled') {
        if (m.params.enabled) state.focused.add(m.sessionId); else state.focused.delete(m.sessionId);
      }
      if (m.method === 'Page.startScreencast') { state.starts += 1; this.paint(m.sessionId); }
      if (m.method === 'Emulation.setDeviceMetricsOverride') this.paint(m.sessionId);
      return super.send(raw);
    }
  };
}

// No test on this host wants a stall: a 40 ms wait for the first frame was overrun on a loaded
// macOS runner and restarted a stream that was fine. A page never made visible still fails each
// test, through its frame count or its focus state, whatever this wait is.
function hiddenPageHost(state, counts) {
  return eb.createEmbeddedBrowser({
    WebSocketImpl: makeHiddenPageWS(state), idleMs: 10000, frameWaitMs: 2000,
    launch: async () => { counts.launches += 1; return { proc: { on() {}, kill() { counts.kills += 1; }, unref() {} }, wsUrl: 'ws://x' }; },
  });
}

const focusCalls = (state, sessionId) => state.log
  .filter((c) => c.method === 'Emulation.setFocusEmulationEnabled' && c.sessionId === sessionId)
  .map((c) => c.params.enabled);

test('a page the system reports hidden still paints while its tile is shown (#201)', async () => {
  const state = { starts: 0, focused: new Set(), log: [] };
  const counts = { launches: 0, kills: 0 };
  const host = hiddenPageHost(state, counts);
  try {
    let frames = 0;
    await host.open('a', 'example.com', 400, 300, () => { frames += 1; });
    await host.startScreencast('a');
    await delay(10);
    assert.ok(frames >= 1, 'the hidden page painted the tile');
    assert.equal(state.starts, 1, 'no stall recovery was needed');
    assert.equal(counts.kills, 0, 'Edge was kept');

    const session = host._tiles.get('a').pages[0].sessionId;
    const methods = state.log.filter((c) => c.sessionId === session).map((c) => c.method);
    assert.ok(methods.indexOf('Emulation.setFocusEmulationEnabled') < methods.indexOf('Page.startScreencast'),
      'the page is made visible before its stream starts, so the first frame can paint');
  } finally { host.shutdown(); }
});

test('a tile that stops streaming lets its page go back to the system visibility (#201)', async () => {
  const state = { starts: 0, focused: new Set(), log: [] };
  const counts = { launches: 0, kills: 0 };
  const host = hiddenPageHost(state, counts);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    const session = host._tiles.get('a').pages[0].sessionId;
    await host.startScreencast('a');
    await host.stopScreencast('a');
    await delay(10);
    assert.deepEqual(focusCalls(state, session), [true, false]);
  } finally { host.shutdown(); }
});

test('a popup on top takes the visibility from its opener and gives it back (#201)', async () => {
  const state = { starts: 0, focused: new Set(), log: [] };
  const counts = { launches: 0, kills: 0 };
  let wsInstance = null;
  const Hidden = makeHiddenPageWS(state);
  class DriveWS extends Hidden { constructor(...a) { super(...a); wsInstance = this; } }
  const host = eb.createEmbeddedBrowser({
    WebSocketImpl: DriveWS, idleMs: 10000, frameWaitMs: 40,
    launch: async () => ({ proc: { on() {}, kill() { counts.kills += 1; }, unref() {} }, wsUrl: 'ws://x' }),
  });
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    await host.startScreencast('a');
    const tile = host._tiles.get('a');
    const base = tile.pages[0];
    wsInstance._emit('message', { data: JSON.stringify({
      method: 'Target.targetCreated',
      params: { targetInfo: { targetId: 'PT-201', type: 'page', openerId: base.targetId } },
    }) });
    await until(() => tile.pages[1] && focusCalls(state, tile.pages[1].sessionId).length > 0);
    const popup = tile.pages[1];
    assert.ok(popup, 'the popup is stacked');
    assert.deepEqual(focusCalls(state, base.sessionId), [true, false], 'the covered opener is let go');
    assert.deepEqual(focusCalls(state, popup.sessionId), [true], 'the popup on top is kept visible');

    wsInstance._emit('message', { data: JSON.stringify({
      method: 'Target.targetDestroyed', params: { targetId: 'PT-201' } }) });
    await until(() => focusCalls(state, base.sessionId).length >= 3);
    assert.deepEqual(focusCalls(state, base.sessionId), [true, false, true], 'the opener is visible again');
    assert.equal(counts.kills, 0);
  } finally { host.shutdown(); }
});

test('a stream stopped and started again at once leaves the shown page visible (#201)', async () => {
  // The dashboard hides and shows a group in one go, so a stop and a start for the same tile
  // reach the host together. The stop's "let it rest" must never land after the start's "keep
  // it visible", or the shown tile is hidden, stalls, and Edge is restarted for every tile.
  const state = { starts: 0, focused: new Set(), log: [] };
  const counts = { launches: 0, kills: 0 };
  const host = hiddenPageHost(state, counts);
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    await host.startScreencast('a');
    const session = host._tiles.get('a').pages[0].sessionId;
    await Promise.all([host.stopScreencast('a'), host.startScreencast('a')]);
    await delay(60);
    assert.equal(host._tiles.get('a').streaming, true);
    assert.equal(state.focused.has(session), true, 'the shown page is still kept visible');
    assert.equal(counts.kills, 0, 'Edge was kept');
  } finally { host.shutdown(); }
});

// Chromium refuses Page.startScreencast while a screencast already runs on that page
// ("Screencast is already active", page_handler.cc), where it once took the new size.
// A resize re-issues the stream with new caps, so the running one must be stopped first.
function makeOneStreamWS(state) {
  const Base = makeFakeWS(false);
  return class OneStreamWS extends Base {
    send(raw) {
      const m = JSON.parse(raw);
      if (m.method === 'Page.stopScreencast') state.active.delete(m.sessionId);
      if (m.method === 'Page.startScreencast') {
        if (state.active.has(m.sessionId)) {
          state.refused += 1;
          setTimeout(() => this._emit('message', { data: JSON.stringify({ id: m.id, error: { code: -32000, message: 'Screencast is already active' } }) }), 0);
          return;
        }
        state.active.add(m.sessionId);
        state.started.push(m.params);
        setTimeout(() => this._emit('message', { data: JSON.stringify({
          method: 'Page.screencastFrame', sessionId: m.sessionId,
          params: { data: 'DDDD', metadata: {}, sessionId: 1 },
        }) }), 0);
      }
      return super.send(raw);
    }
  };
}

test('a resize of a streaming tile restarts its stream at the new size (Chromium refuses a second start)', async () => {
  const state = { active: new Set(), started: [], refused: 0 };
  const host = eb.createEmbeddedBrowser({
    WebSocketImpl: makeOneStreamWS(state), idleMs: 10000, frameWaitMs: 40,
    launch: async () => ({ proc: { on() {}, kill() {}, unref() {} }, wsUrl: 'ws://x' }),
  });
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    await host.startScreencast('a');
    await host.setSize('a', 900, 500);
    assert.equal(state.refused, 0, 'no start was sent over a running stream');
    const last = state.started[state.started.length - 1];
    assert.equal(last.maxWidth, 900, 'the stream runs at the new width');
    assert.equal(last.maxHeight, 500, 'and at the new height');
  } finally { host.shutdown(); }
});

test('a start overtaken by a stop leaves the tile silent and its page not streamed (#201)', async () => {
  // A tile shown and hidden again within one round trip: the start waits for the page to be
  // made visible, the stop lands meanwhile. The start must give up, not stream and unmute a
  // tile nobody sees.
  const state = { active: new Set(), started: [], refused: 0, muted: new Map() };
  const Base = makeOneStreamWS(state);
  class AudioWS extends Base {
    send(raw) {
      const m = JSON.parse(raw);
      const set = m.method === 'Runtime.evaluate' && /__xenonAudio\.set\((true|false)\)/.exec(m.params.expression);
      if (set) state.muted.set(m.sessionId, set[1] === 'true');
      return super.send(raw);
    }
  }
  const host = eb.createEmbeddedBrowser({
    WebSocketImpl: AudioWS, idleMs: 10000, frameWaitMs: 40,
    launch: async () => ({ proc: { on() {}, kill() {}, unref() {} }, wsUrl: 'ws://x' }),
  });
  try {
    await host.open('a', 'example.com', 400, 300, () => {});
    const session = host._tiles.get('a').pages[0].sessionId;
    for (const order of ['start-stop', 'stop-start-stop']) {
      await host.startScreencast('a');
      if (order === 'start-stop') await Promise.all([host.startScreencast('a'), host.stopScreencast('a')]);
      else await Promise.all([host.stopScreencast('a'), host.startScreencast('a'), host.stopScreencast('a')]);
      await delay(30);
      assert.equal(host._tiles.get('a').streaming, false, order);
      assert.equal(state.active.has(session), false, order + ': no screencast left running');
      assert.equal(state.muted.get(session), true, order + ': the page is silent');
    }
  } finally { host.shutdown(); }
});
