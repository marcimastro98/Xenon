// Writing in the Chat tab of the Discord tile: when the chat turns into Discord's own page, when the
// sign-in is asked, and what happens when it does not open (js/discord-widget/web-chat.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { makeChat } = require('../discord/rpc-chat.js');
const CODE = readFileSync(new URL('../js/discord-widget/web-chat.js', import.meta.url), 'utf8');
const CHAT = '300000000000000001';
const OTHER = '300000000000000002';
const SERVER = '400000000000000001';
const MAIN = { x: 375, y: 82, w: 500, h: 500 };
const SITE = 'https://discord.com';
const here = (chat = CHAT) => ({ site: SITE, path: `/channels/${SERVER}/${chat}`, main: MAIN, open: [] });
const LOGIN = { site: SITE, path: '/login', main: null, open: [] };

/** The parts of an element the sign-in window is made of. */
function element() {
  const heard = {};
  return {
    innerHTML: '', kids: [], append(...k) { this.kids.push(...k); }, setAttribute() {}, focus() { this.focused = true; }, contains: () => false, remove() { this.removed = true; },
    addEventListener: (name, fn) => { heard[name] = fn; }, fire: (name) => heard[name]?.(), showModal() { this.shown = true; }, close() { this.shown = false; heard.close?.(); },
  };
}

function page({ answer = { ok: true, path: here().path } } = {}) {
  const did = [];
  const timers = new Set();
  const body = element();
  const window = { BrowserTile: { canRun: () => true, embed: (host, opts) => { did.push('embed'); p.opts = opts; return { go: (url) => did.push(`go ${url}`), focus: () => did.push('focus'), signOut: () => did.push('sign out'), moveTo: (where) => did.push(where === host ? 'back in the tile' : 'to the window') }; } } };
  const p = { did, body, ran: [], document: { body, activeElement: body } };
  vm.runInNewContext(CODE, {
    window, document: p.document, encodeURIComponent, Math, apiJson: async (url, opts) => { if (opts) p.ran.push(JSON.parse(opts.body)); return p.answers ? p.answers() : answer; }, WeakMap, Object,
    setTimeout: (fn) => { const timer = { fn }; timers.add(timer); return timer; }, clearTimeout: (timer) => timers.delete(timer),
  });
  const host = {};
  p.view = { querySelector: () => host, closest: () => ({ contains: (at) => at === p.inTile }) };
  p.web = window.DiscordWebChat;
  p.moved = [];
  p.start = (chat = CHAT, message = '') => p.web.start(p.view, chat, message, { kit: { el: element, t: (key, words) => words, ICONS: {} }, repaint: () => did.push(`paint ${p.web.stateOf(p.view)}`), moved: (to) => p.moved.push(to) });
  p.area = (area, ready = true) => p.opts.onArea(area, ready);
  p.state = () => p.web.stateOf(p.view);
  p.late = () => { for (const timer of [...timers]) { timers.delete(timer); timer.fn(); } };
  return p;
}

test('the chat is asked for by its address, and shows only once it is ready', async () => {
  const p = page();
  await p.start();
  assert.deepEqual(p.did, ['embed', 'paint opening', `go https://discord.com/channels/${SERVER}/${CHAT}`]);
  p.area({ ...here(), main: null });
  p.area(here(), false);
  assert.equal(p.state(), 'opening');
  p.area(here());
  assert.equal(p.state(), 'live');
  assert.equal(p.did.at(-1), 'focus');
});

test('answering a message opens the chat at that message', async () => {
  const p = page();
  await p.start(CHAT, '60006');
  assert.equal(p.did.at(-1), `go https://discord.com/channels/${SERVER}/${CHAT}/60006`);
  p.area({ ...here(), path: here().path + '/60006' });
  assert.equal(p.state(), 'live');
});

test('not signed in: the sign-in opens large, and leads back to the chat in the tile', async () => {
  const p = page();
  await p.start();
  p.area(LOGIN);
  p.area(LOGIN);
  assert.equal(p.state(), 'signin');
  assert.equal(p.body.kids.length, 1);
  assert.equal(p.body.kids[0].shown, true);
  p.area({ ...here(), path: '/channels/@me' });
  assert.equal(p.state(), 'opening');
  assert.equal(p.body.kids[0].removed, true);
  assert.deepEqual(p.did.slice(-3), ['back in the tile', 'paint opening', `go https://discord.com/channels/${SERVER}/${CHAT}`]);
  p.area(here());
  assert.equal(p.state(), 'live');
});

test('closing the sign-in goes back to reading', async () => {
  const p = page();
  await p.start();
  p.area(LOGIN);
  p.body.kids[0].close();
  assert.equal(p.state(), '');
  assert.equal(p.did.includes('back in the tile'), true);
  p.area(LOGIN);
  assert.equal(p.body.kids.length, 1, 'it does not open by itself again');
});

test('a Discord that does not open says so, and can be tried again', async () => {
  const p = page();
  await p.start();
  p.late();
  assert.equal(p.state(), 'failed');
  await p.start();
  p.opts.onError('launch');
  assert.equal(p.state(), 'failed');
  await p.start();
  p.area(here());
  assert.equal(p.state(), 'live');
});

test('a chat this account does not have is said at once, and another account can be used', async () => {
  const p = page();
  const HOME = { ...here(), path: '/channels/@me', main: null };
  await p.start();
  p.area(HOME);
  assert.equal(p.state(), 'opening', 'where the page was before: not an answer yet');
  p.area({ ...here(), main: null });
  p.area(HOME);
  assert.equal(p.state(), 'missing');
  p.area(here());
  assert.equal(p.state(), 'missing');
  p.web.changeAccount(p.view);
  assert.deepEqual([p.state(), p.did.at(-1)], ['opening', 'sign out']);
  p.area(LOGIN);
  p.area(HOME);
  p.area(here());
  assert.equal(p.state(), 'live');
  p.web.changeAccount(p.view);
  assert.equal(p.did.filter((what) => what === 'sign out').length, 1, 'never from a chat that works');
  p.area(HOME);
  assert.equal(p.state(), 'missing', 'also when Discord closes a chat already open');
});

test('a place with no field to write in still shows, after a while', async () => {
  const p = page();
  await p.start();
  p.area({ ...here(), main: null });
  p.late();
  assert.equal(p.state(), 'live');
});

test('when Discord cannot say where the chat is, nothing is loaded', async () => {
  const p = page({ answer: { ok: false, error: 'not_connected' } });
  await p.start();
  assert.equal(p.state(), 'failed');
  assert.equal(p.did.some((what) => what.startsWith('go ')), false);
});

test('a link to another chat, pressed in the page, is followed by the tile', async () => {
  const p = page();
  await p.start();
  p.area(here());
  p.area(here(OTHER));
  assert.deepEqual(p.moved, [OTHER]);
  assert.equal(p.web.chatOf(p.view), OTHER);
});

test('back to reading, the page says nothing more', async () => {
  const p = page();
  await p.start();
  p.area(here());
  p.web.stop(p.view);
  assert.deepEqual([p.state(), p.web.chatOf(p.view)], ['', '']);
  p.area(here(OTHER));
  assert.deepEqual([p.state(), p.moved], ['', []]);
});

test('the address of a chat: under its server, or under @me for a direct message', async () => {
  const chatWith = (command) => makeChat({ command, rawSend: async () => {}, wantChat: () => false, scopeState: async () => 'missing' });
  assert.deepEqual(await chatWith(async () => ({ id: CHAT, guild_id: SERVER })).chatPath(CHAT), { ok: true, path: `/channels/${SERVER}/${CHAT}` });
  assert.deepEqual(await chatWith(async () => ({ id: CHAT, guild_id: null })).chatPath(CHAT), { ok: true, path: `/channels/@me/${CHAT}` });
  assert.deepEqual(await chatWith(async () => ({ id: CHAT, guild_id: '../x' })).chatPath(CHAT), { ok: true, path: `/channels/@me/${CHAT}` });
  assert.deepEqual(await chatWith(async () => { throw new Error('not_connected'); }).chatPath(CHAT), { ok: false, error: 'not_connected' });
  assert.deepEqual(await chatWith(async () => assert.fail('never asked')).chatPath('../x'), { ok: false, error: 'bad_channel' });
});

test('another site is never shown nor asked to sign in to: the page is led back to the chat', async () => {
  const p = page();
  await p.start();
  p.area(here());
  for (const path of ['/login', `/channels/x/${OTHER}`]) p.area({ site: 'https://elsewhere.example', path, main: MAIN, open: [] });
  assert.deepEqual([p.state(), p.body.kids.length, p.moved], ['opening', 0, []]);
  assert.equal(p.did.filter((what) => what.startsWith('go ')).length, 2, 'once, not at every answer');
  p.area(here());
  assert.equal(p.state(), 'live');
});

test('a link pressed in the chat opens in the browser of the computer', async () => {
  const p = page();
  await p.start();
  p.opts.onLink('https://example.com/watch');
  assert.deepEqual(p.ran, [{ type: 'openUrl', url: 'https://example.com/watch' }]);
});

test('who went on to type somewhere else keeps the keyboard', async () => {
  const p = page();
  await p.start();
  p.document.activeElement = {};
  p.area(here());
  assert.deepEqual([p.state(), p.did.includes('focus')], ['live', false]);
  const q = page();
  await q.start();
  q.document.activeElement = {};
  q.area(LOGIN);
  assert.deepEqual([q.did.includes('focus'), q.body.kids[0].focused], [false, true], 'what is typed does not end in the sign-in');
  const r = page();
  await r.start();
  r.inTile = r.document.activeElement = {};
  r.area(here());
  assert.equal(r.did.at(-1), 'focus');
});

test('a page that is lost is said to be opening again, and is live once it is back', async () => {
  const p = page();
  await p.start();
  p.area(here());
  p.opts.onLost();
  assert.equal(p.state(), 'opening');
  p.area(here());
  assert.equal(p.state(), 'live');
  p.web.stop(p.view);
  p.opts.onLost();
  assert.equal(p.state(), '', 'nobody is writing');
});

test('answering a message waits for its address, also when the page is on that chat already', async () => {
  const p = page();
  await p.start();
  p.area(here());
  p.web.stop(p.view);
  let say;
  p.answers = () => new Promise((resolve) => { say = resolve; });
  const asked = p.start(CHAT, '60006');
  p.area(here());
  assert.equal(p.state(), 'opening');
  say({ ok: true, path: here().path });
  await asked;
  assert.equal(p.did.at(-1), `go https://discord.com/channels/${SERVER}/${CHAT}/60006`);
});

test('the sign-in closed, no chat is being written in; its tile gone, the window goes with it', async () => {
  const p = page();
  await p.start();
  p.area(LOGIN);
  p.body.kids[0].close();
  assert.equal(p.web.chatOf(p.view), '');
  await p.start();
  p.area(LOGIN);
  p.opts.onGone();
  assert.equal(p.body.kids[1].removed, true);
});
