// Which chats the Discord tiles read (js/discord-widget/chat-store.js), with a page made of plain objects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const CODE = readFileSync(new URL('../js/discord-widget/chat-store.js', import.meta.url), 'utf8');
const CHAT = '50002';

function page() {
  const heard = {};
  const reads = [];
  const place = { visible: false };
  const mount = { dataset: { dcChat: CHAT } };
  const tile = { querySelector: () => mount };
  const window = { addEventListener: (name, fn) => { heard[name] = fn; } };
  const context = {
    window, document: { hidden: false, addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} },
    hubSettings: { discordChat: { enabled: true } }, onVisiblePage: () => place.visible, setInterval: () => 1, clearInterval() {}, encodeURIComponent,
  };
  vm.runInNewContext(CODE, context);
  let painted = 0;
  const store = window.DiscordWidgetChatStore({
    tiles: () => [tile], tabOf: () => 'chat', discordState: { connected: true, voice: { ok: true }, scopes: {} }, permission: { allowed: () => true },
    paint: () => { painted += 1; }, api: async (url) => { reads.push(url); return { ok: true, channel: { name: 'general' }, messages: [{ id: '1' }] }; },
  });
  const settle = () => new Promise((resolve) => { setImmediate(resolve); });
  return { store, reads, place, heard, settle, painted: () => painted };
}

test('a tile on another dashboard page starts reading its chat when that page is shown', async () => {
  const p = page();
  p.store.syncChats();
  assert.equal(p.reads.length, 0, 'nothing is read for a page nobody sees');
  p.place.visible = true;
  p.heard['xenon:page-change']();
  await p.settle();
  assert.equal(p.reads.length, 1);
  assert.equal(p.store.chatOf(CHAT).state, 'ok');
  assert.ok(p.painted() > 0);
});

test('a change told only in part reads the chat again', async () => {
  const p = page();
  p.place.visible = true;
  p.store.syncChats();
  await p.settle();
  p.store.onChat({ channelId: CHAT, kind: 'reread' });
  p.store.onChat({ channelId: '50099', kind: 'reread' });
  await p.settle();
  assert.equal(p.reads.length, 2, 'only the chat on screen');
});

test('a paired phone cannot turn the reading of chats on, and its save keeps the choice made at the PC', () => {
  const { keepStoredOnSave } = require('../settings/keep-stored-on-save.js');
  const saved = (stored, sent, isRemote) => keepStoredOnSave({ discordChat: stored }, { discordChat: sent }, isRemote).discordChat;
  assert.deepEqual(saved({ enabled: false }, { enabled: true }, true), { enabled: false });
  assert.deepEqual(saved({ enabled: true }, { enabled: false }, true), { enabled: true });
  assert.deepEqual(saved({ enabled: false }, { enabled: true }, false), { enabled: true });
});
