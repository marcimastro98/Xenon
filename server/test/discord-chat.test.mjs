// Reading a Discord text channel in the tile: what one message becomes, which channels are
// followed live and for how long, and what the tile is told when the login does not cover it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { normMessage, mediaUrl } = require('../discord/rpc-chat-shapes.js');
const { messageParts } = require('../discord/rpc-chat-words.js');
const { makeChat, CHAT_KEEP_MS, MAX_CHATS } = require('../discord/rpc-chat.js');
const dc = require('../discord/discord-rpc.js');
const { CHAT_SCOPE, CALL_SCOPES, NOTIF_SCOPE, SCOPES, chatScopeState, callScopeState, scopesToAsk } = require('../discord/rpc-sign-in.js');

const CH = '300000000000000001';
const raw = (id, more = {}) => ({
  id: String(id), content: 'hello', type: 0, timestamp: '2026-01-02T03:04:05.000Z', mentions: [], attachments: [], embeds: [],
  author: { id: '200000000000000001', username: 'nova', global_name: 'Nova', avatar: null, discriminator: '0' }, ...more,
});
const kinds = (parts) => parts.map((p) => `${p.type}:${p.text}`);

test('the words of a message come as plain pieces, with names for the ids', () => {
  const users = new Map([['200000000000000002', 'kite']]);
  const parts = messageParts('hi <@200000000000000002> in <#300000000000000009> see https://example.com/a?b=1 <:wave:400000000000000001>', { users, channelName: () => 'raids' });
  assert.deepEqual(kinds(parts), ['text:hi ', 'mention:@kite', 'text: in ', 'mention:#raids', 'text: see ', 'link:https://example.com/a?b=1', 'text: ', 'emoji::wave:']);
  assert.equal(parts.at(-1).url, 'https://cdn.discordapp.com/emojis/400000000000000001.png?size=48');
});

test('a spoiler stays marked as one, and what is inside it is not read as something else', () => {
  assert.deepEqual(kinds(messageParts('the end: ||**he** wins||')), ['text:the end: ', 'spoiler:he wins']);
});

const styled = (parts) => parts.map((p) => [p.type, p.text, ...(p.style || [])].join('|'));

test('bold, code and headings become styled pieces, and single stars inside a name stay', () => {
  assert.deepEqual(styled(messageParts('**now** `npm test` 2*3*4 snake_case_name')), ['text|now|bold', 'text| ', 'code|npm test', 'text| 2*3*4 snake_case_name']);
  assert.deepEqual(styled(messageParts('## Rules\nbe *kind*, ~~no~~ yes\n> said so\n-# small')), ['text|Rules\n|head', 'text|be ', 'text|kind|italic', 'text|, ', 'text|no|strike', 'text| yes\n', 'text|said so\n|quote', 'text|small|small']);
});

test('a style reaches over a mention, and an odd mark stays as typed', () => {
  const users = new Map([['200000000000000002', 'kite']]);
  assert.deepEqual(styled(messageParts('**hi <@200000000000000002>** 2 ** 3', { users })), ['text|hi |bold', 'mention|@kite|bold', 'text| 2 ** 3']);
});

test('nothing inside code is read as a mark, a link or a mention', () => {
  assert.deepEqual(styled(messageParts('```js\nconst a = "**b**"; // https://example.com\n```')), ['block|const a = "**b**"; // https://example.com']);
});

test('a renamed link keeps its address beside its name', () => {
  assert.deepEqual(messageParts('[the notes](https://example.com/n)'), [{ type: 'link', text: 'https://example.com/n', label: 'the notes' }]);
  assert.deepEqual(kinds(messageParts('[x](javascript:alert(1))')), ['text:[x](javascript:alert(1))']);
});

test('roles and channels get the names Discord read for them', () => {
  const tree = [{ type: 'mention', roleId: '600000000000000001', roleName: '@Raiders', content: [] }, { type: 'strong', content: [{ type: 'channelMention', channelId: '300000000000000009', content: [{ type: 'channel', content: [{ type: 'text', content: 'raids' }] }] }] }];
  const m = normMessage(raw(500001, { content: '<@&600000000000000001> **<#300000000000000009>**', content_parsed: tree }));
  assert.deepEqual(kinds(m.parts), ['mention:@Raiders', 'text: ', 'mention:#raids']);
});

test('the card of a link keeps only pictures Discord serves, and a GIF is the picture alone', () => {
  const m = normMessage(raw(500001, { embeds: [
    { type: 'link', url: 'https://example.com/a', title: 'A page', description: 'about **it**', provider: { name: 'Example' }, thumbnail: { url: 'https://example.com/t.png', proxy_url: 'https://images-ext-1.discordapp.net/external/x/t.png', width: 128, height: 128 } },
    { type: 'rich', title: 'No way', url: 'javascript:alert(1)', image: { url: 'https://example.com/spy.png', proxy_url: 'https://images-ext-1.discordapp.net.example.com/x.png' } },
    { type: 'gifv', url: 'https://example.com/g', thumbnail: { proxy_url: 'https://images-ext-2.discordapp.net/external/x/g.png', width: 300, height: 200 } }] }));
  assert.equal(m.cards[0].image, 'https://images-ext-1.discordapp.net/external/x/t.png');
  assert.deepEqual([m.cards[0].site, m.cards[0].title, styled(m.cards[0].words)], ['Example', 'A page', ['text|about ', 'text|it|bold']]);
  assert.deepEqual([m.cards[1].image, m.cards[1].url], ['', '']);
  assert.equal(m.cards[2].bare, true);
});

test('reactions, answers and joins come through; nonsense does not', () => {
  const m = normMessage(raw(500001, { type: 19, message_reference: { message_id: '500000' }, reactions: [
    { emoji: { id: null, name: '👍' }, count: 3, me: true }, { emoji: { id: '400000000000000001', name: 'wave', animated: true }, count: 1 }, { emoji: {}, count: 2 }, { emoji: { name: 'x' }, count: -1 }] }));
  assert.equal(m.answers, '500000');
  assert.deepEqual(m.reactions, [{ name: '👍', url: '', count: 3, mine: true }, { name: 'wave', url: 'https://cdn.discordapp.com/emojis/400000000000000001.gif?size=48', count: 1, mine: false }]);
  assert.equal(normMessage(raw(500002, { type: 7 })).joinedServer, true);
});

test('a sign-in asks for what is wanted, what a tile named, and what was already granted', () => {
  const base = { notifications: false, chat: false };
  assert.deepEqual(scopesToAsk(base), [...SCOPES]);
  assert.deepEqual(scopesToAsk({ ...base, ask: ['chat'] }), [...SCOPES, CHAT_SCOPE]);
  assert.deepEqual(scopesToAsk({ ...base, ask: ['call'], granted: `rpc ${NOTIF_SCOPE} email` }), [...SCOPES, NOTIF_SCOPE, ...CALL_SCOPES]);
  assert.deepEqual(scopesToAsk({ ...base, ask: ['bot', 'constructor', 7, 'rpc.video.write'] }), [...SCOPES]);
  assert.deepEqual(scopesToAsk({ ...base, ask: 'chat' }), [...SCOPES]);
  assert.equal(callScopeState(CALL_SCOPES.join(' ')), 'granted');
  assert.equal(callScopeState('rpc rpc.video.write'), 'missing');
  assert.equal(callScopeState(''), 'unknown');
});

test('a page address inside < > keeps no bracket, and only http and https are links', () => {
  assert.deepEqual(kinds(messageParts('<https://example.com/x>')), ['link:https://example.com/x']);
  assert.deepEqual(kinds(messageParts('javascript:alert(1)')), ['text:javascript:alert(1)']);
});

test('html in a message is only text', () => {
  assert.deepEqual(kinds(messageParts('<img src=x onerror=alert(1)>')), ['text:<img src=x onerror=alert(1)>']);
});

test('pictures come only from Discord’s own addresses', () => {
  assert.equal(mediaUrl('https://cdn.discordapp.com/attachments/1/2/a.png'), 'https://cdn.discordapp.com/attachments/1/2/a.png');
  for (const bad of ['http://cdn.discordapp.com/a.png', 'https://cdn.discordapp.com.example.com/a.png', 'https://example.com/a.png', 'javascript:1', 7, null]) assert.equal(mediaUrl(bad), '', String(bad));
  const m = normMessage(raw(500001, { attachments: [
    { filename: 'a.png', content_type: 'image/png', url: 'https://cdn.discordapp.com/attachments/1/2/a.png', width: 640, height: 360 },
    { filename: 'SPOILER_b.png', content_type: 'image/png', url: 'https://example.com/b.png' },
    { filename: 'notes.pdf', content_type: 'application/pdf', url: 'https://cdn.discordapp.com/attachments/1/2/notes.pdf' }] }));
  assert.deepEqual(m.files, [
    { name: 'a.png', image: 'https://cdn.discordapp.com/attachments/1/2/a.png', width: 640, height: 360, spoiler: false },
    { name: 'SPOILER_b.png', image: '', width: 0, height: 0, spoiler: true },
    { name: 'notes.pdf', image: '', width: 0, height: 0, spoiler: false }]);
});

test('the words of somebody the user blocked never leave the engine', () => {
  const m = normMessage(raw(500001, { blocked: true, content: 'secret', attachments: [{ filename: 'secret.png' }] }));
  assert.equal(m.blocked, true);
  assert.ok(!JSON.stringify(m).includes('secret'));
});

test('a message without its author or with a broken id does no harm', () => {
  assert.equal(normMessage(raw('x')), null);
  assert.equal(normMessage(null), null);
  const m = normMessage({ id: '500001', type: 7 });
  assert.equal(m.system, true);
  assert.equal(m.at, null);
  assert.equal(m.author.name, '');
});

function chat({ channel = { id: CH, name: 'general', type: 0, guild_id: '100000000000000001', messages: [raw(500001)] }, want = true, scope = 'granted', refuse = false } = {}) {
  const sent = [];
  let clock = 1000;
  const c = makeChat({
    command: async (cmd, args) => { sent.push(cmd); return typeof channel === 'function' ? channel(args) : channel; },
    rawSend: async (cmd, args, evt) => { if (refuse) throw new Error('no'); sent.push(`${cmd} ${evt} ${args.channel_id}`); },
    wantChat: () => want, scopeState: async () => scope, now: () => clock,
  });
  const got = [];
  c.onChat((x) => got.push(x));
  return { c, sent, got, pass: (ms) => { clock += ms; } };
}

test('reading a chat hands over its messages and follows it once', async () => {
  const w = chat();
  const r = await w.c.readChat(CH);
  assert.equal(r.ok && r.live, true);
  assert.equal(r.channel.name, 'general');
  assert.equal(r.messages[0].author.name, 'Nova');
  await w.c.readChat(CH);
  assert.equal(w.sent.filter((s) => s.startsWith('SUBSCRIBE')).length, 3, 'create, update and delete, once');
});

test('each reason a chat cannot be read is told apart', async () => {
  assert.equal((await chat().c.readChat('../x')).error, 'bad_channel');
  assert.equal((await chat({ want: false }).c.readChat(CH)).error, 'chat_off');
  assert.equal((await chat({ scope: 'missing' }).c.readChat(CH)).error, 'scope_missing');
  // Discord leaves the messages out, without an error, when the login does not cover them.
  assert.equal((await chat({ channel: { id: CH, type: 0 } }).c.readChat(CH)).error, 'scope_missing');
  assert.equal((await chat({ channel: { id: CH, type: 15, messages: [] } }).c.readChat(CH)).error, 'not_a_chat');
  assert.equal((await chat({ channel: null }).c.readChat(CH)).error, 'chat_unreadable');
});

test('with the switch off, nothing at all is asked of Discord', async () => {
  const w = chat({ want: false });
  await w.c.readChat(CH);
  assert.deepEqual(w.sent, []);
});

test('a chat Discord will not follow live can still be read', async () => {
  const r = await chat({ refuse: true }).c.readChat(CH);
  assert.equal(r.ok, true);
  assert.equal(r.live, false);
});

test('new, changed and removed messages reach the page while it keeps reading', async () => {
  const w = chat();
  await w.c.readChat(CH);
  w.c.onChatEvent('MESSAGE_CREATE', { channel_id: CH, message: raw(500002) });
  w.c.onChatEvent('MESSAGE_UPDATE', { channel_id: CH, message: raw(500002, { content: 'edited' }) });
  w.c.onChatEvent('MESSAGE_DELETE', { channel_id: CH, message: { id: '500002' } });
  assert.deepEqual(w.got.map((g) => g.kind), ['create', 'update', 'delete']);
  assert.deepEqual(w.got[2], { channelId: CH, kind: 'delete', message: { id: '500002' } });
  assert.equal(w.c.onChatEvent('VOICE_STATE_UPDATE', {}), false, 'the voice events are left to the watch');
});

test('a change Discord tells only in part has the page read the chat again', async () => {
  const w = chat();
  await w.c.readChat(CH);
  w.c.onChatEvent('MESSAGE_UPDATE', { channel_id: CH, message: { id: '500001', embeds: [] } });
  assert.deepEqual(w.got, [{ channelId: CH, kind: 'reread' }]);
});

test('a message cut short says so, and one no Discord would send breaks nothing', () => {
  const long = messageParts(Array.from({ length: 390 }, () => '**a** `b`').join(' ').slice(0, 4000));
  assert.equal(long.at(-1).text, ' …');
  const whole = messageParts(Array.from({ length: 150 }, () => '**a** b').join(' ') + ' end');
  assert.match(whole.at(-1).text, /end$/);
  const odd = { toString: null };
  const m = normMessage(raw(500001, { type: 19, message_reference: { message_id: odd }, reactions: [{ count: 1, emoji: { id: odd, name: 'x' } }],
    content_parsed: [{ type: 'a', content: Array.from({ length: 300000 }, () => ({ type: 'text' })) }] }));
  assert.equal(m.answers, '');
  assert.equal(m.reactions[0].url, '');
});

test('a chat no page reads any more is let go at its next message', async () => {
  const w = chat();
  await w.c.readChat(CH);
  w.pass(CHAT_KEEP_MS + 1);
  w.c.onChatEvent('MESSAGE_CREATE', { channel_id: CH, message: raw(500002) });
  assert.deepEqual(w.got, []);
  assert.equal(w.c.followedCount(), 0);
  assert.equal(w.sent.filter((s) => s.startsWith('UNSUBSCRIBE')).length, 3);
});

test('only so many chats are followed at once: the one read longest ago goes', async () => {
  const w = chat({ channel: (a) => ({ id: a.channel_id, type: 0, messages: [] }) });
  for (let i = 0; i <= MAX_CHATS; i++) await w.c.readChat('30000000000000001' + i);
  assert.equal(w.c.followedCount(), MAX_CHATS);
  assert.ok(w.sent.includes('UNSUBSCRIBE MESSAGE_CREATE 300000000000000010'));
});

test('the permission is asked for only with the chat switched on', async () => {
  for (const [on, expected] of [[false, false], [true, true]]) {
    const tokensFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xdc-')), 'tokens.json');
    let scopes = null;
    const sock = Object.assign(new EventEmitter(), { destroy() {}, write(buf) {
      const op = buf.readInt32LE(0);
      const msg = JSON.parse(buf.subarray(8, 8 + buf.readInt32LE(4)).toString('utf8'));
      if (op === 0) setImmediate(() => sock.emit('data', dc.encodeFrame(1, { cmd: 'DISPATCH', evt: 'READY', data: {} })));
      if (msg.cmd === 'AUTHORIZE') { scopes = msg.args.scopes; setImmediate(() => sock.emit('data', dc.encodeFrame(1, { cmd: 'AUTHORIZE', evt: 'ERROR', nonce: msg.nonce, data: { message: 'denied' } }))); }
      return true;
    } });
    const p = dc.createDiscordProvider({ clientId: 'id', clientSecret: 'secret', tokensFile, connect: () => Promise.resolve(sock), wantChat: () => on });
    await p.login();
    assert.equal(scopes.includes(CHAT_SCOPE), expected);
    p.close();
  }
});

test('whether the login covers the chat is read from the grant', () => {
  assert.equal(chatScopeState('rpc messages.read'), 'granted');
  assert.equal(chatScopeState('rpc identify'), 'missing');
  assert.equal(chatScopeState(''), 'unknown');
});
