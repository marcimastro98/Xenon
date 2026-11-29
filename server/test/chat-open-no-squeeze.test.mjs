// js/media/chat-and-album-color.js openMediaChat(): "write to Bit" on a layout with no chat tile
// (Gaming) used to add the tile to the page; a full page took a new row and every tile shrank,
// the System numbers cut through. Now Bit talks in the card over the dashboard and the layout stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const SRC = readFileSync(new URL('../js/media/chat-and-album-color.js', import.meta.url), 'utf8');

function load({ chat, card = true }) {
  const did = [];
  const layout = { widgets: { chat }, groups: {} };
  const window = {
    DashboardGrid: { addWidgetToPage: (id, page) => did.push(`add ${id} ${page}`) },
    DashboardPager: { getCurrentPage: () => 'dashboard', goToPage: (p) => did.push('go ' + p) },
    BitChatFull: card ? { ask: (text) => { did.push(`card "${text}"`); return true; } } : undefined,
  };
  const document = { querySelector: () => null, getElementById: () => null };
  const ctx = vm.createContext({ window, document, getDashboardLayout: () => layout, setTimeout });
  vm.runInContext(SRC, ctx);
  ctx.openMediaChat();
  return did;
}

test('no chat tile on any page: the card opens and nothing is added to the page', () => {
  assert.deepEqual(load({ chat: { visible: false } }), ['card ""']);
});

test('a chat tile on a page is used where it is, no card', () => {
  assert.deepEqual(load({ chat: { visible: true } }), []);
});

test('without the card (an older page) the tile is still added, as before', () => {
  assert.deepEqual(load({ chat: { visible: false }, card: false }), ['add chat dashboard']);
});
