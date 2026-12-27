'use strict';
// A text message as Discord sends it turned into what the tile draws: who wrote it, its words
// (rpc-chat-words.js), its pictures and files, the cards of its links, the reactions, what it
// answers. Every address of a picture is built from checked ids or taken only from Discord's own hosts.

const { isSnowflake, avatarUrl } = require('./rpc-shapes.js');
const { messageParts } = require('./rpc-chat-words.js');

const MAX_FILES = 6;
const MAX_NAME = 80;
const MAX_CARDS = 3;
const MAX_REACTIONS = 12;
const JOINED_SERVER = 7;
const MAX_NODES = 1000;
// The last is Discord's own copy of a picture that lives on another site, so that site never sees who reads.
const MEDIA_HOST = /^(cdn\.discordapp\.com|media\.discordapp\.net|images-ext-\d{1,2}\.discordapp\.net)$/;
const IMAGE_TYPES = /^image\/(png|jpe?g|gif|webp|avif)$/i;
const IMAGE_NAME = /\.(png|jpe?g|gif|webp|avif)$/i;
// The message types that carry words somebody wrote: a plain message, a reply, a slash command's
// answer, a context menu's answer. The others (a pin, a join, a call) are told by `system`.
const WRITTEN_TYPES = new Set([0, 19, 20, 23]);

const text = (v, max) => (typeof v === 'string' ? v : '').slice(0, max);
const shortened = (v, max) => text(v, max) + (typeof v === 'string' && v.length > max ? '…' : '');

function mediaUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 2000) return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && MEDIA_HOST.test(u.hostname) ? u.href : '';
  } catch { return ''; }
}

function attachment(a) {
  if (!a || typeof a !== 'object') return null;
  const name = text(a.filename, MAX_NAME);
  // Discord marks a hidden picture in its file name.
  const spoiler = name.startsWith('SPOILER_');
  const isImage = IMAGE_TYPES.test(text(a.content_type, 60)) || (!a.content_type && IMAGE_NAME.test(name));
  const url = isImage ? mediaUrl(a.proxy_url) || mediaUrl(a.url) : '';
  return { name, image: url, width: pixels(a.width), height: pixels(a.height), spoiler };
}

const pixels = (n) => (Number.isInteger(n) && n > 0 && n < 20000 ? n : 0);
const webUrl = (v) => (typeof v === 'string' && v.length <= 2000 && /^https?:\/\//i.test(v) ? v : '');

function cardPicture(e) {
  for (const p of [e.image, e.thumbnail]) {
    const url = p && typeof p === 'object' ? mediaUrl(p.proxy_url) || mediaUrl(p.url) : '';
    if (url) return { image: url, width: pixels(p.width), height: pixels(p.height) };
  }
  return { image: '', width: 0, height: 0 };
}

// The card Discord draws under a link, or that a bot writes. `bare`: a GIF or a picture given by its
// address, drawn as the picture alone.
function card(e) {
  if (!e || typeof e !== 'object') return null;
  const out = {
    url: webUrl(e.url), site: text(e.provider?.name, MAX_NAME), title: text(e.title || e.author?.name, 200),
    words: messageParts(shortened(e.description, 300)), ...cardPicture(e), bare: false,
  };
  out.bare = (e.type === 'gifv' || e.type === 'image') && !!out.image;
  return out.image || out.title || out.words.length ? out : null;
}

function reaction(r) {
  const e = r?.emoji && typeof r.emoji === 'object' ? r.emoji : {};
  const count = Number.isInteger(r?.count) && r.count > 0 ? Math.min(r.count, 9999) : 0;
  const id = isSnowflake(e.id) ? e.id : '';
  const name = text(e.name, 64);
  if (!count || !(id || name)) return null;
  return { name, url: id ? 'https://cdn.discordapp.com/emojis/' + id + (e.animated === true ? '.gif' : '.png') + '?size=48' : '', count, mine: r.me === true };
}

const listOf = (v, max, read) => (Array.isArray(v) ? v.slice(0, max).map(read).filter(Boolean) : []);

// The names of the roles and channels a message mentions: the raw words have only their ids, Discord's
// own reading of them (`content_parsed`, a tree) has the names.
function mentionedNames(tree) {
  const roles = new Map();
  const channels = new Map();
  const todo = Array.isArray(tree) ? tree.slice(0, MAX_NODES) : [];
  for (let seen = 0; todo.length && seen < MAX_NODES; seen += 1) {
    const n = todo.pop();
    if (!n || typeof n !== 'object') continue;
    if (n.type === 'mention' && isSnowflake(n.roleId)) roles.set(n.roleId, text(n.roleName, MAX_NAME).replace(/^@/, ''));
    if (n.type === 'channelMention' && isSnowflake(n.channelId)) {
      const name = [n.content].flat().find((c) => c?.type === 'channel')?.content;
      channels.set(n.channelId, text(typeof name === 'string' ? name : name?.[0]?.content, MAX_NAME));
    } else if (Array.isArray(n.content)) todo.push(...n.content.slice(0, MAX_NODES));
  }
  return { roles, channels };
}

/** One message for the page, or null when it is not one. @param {any} raw @param {{ channelName?: (id: string) => string }} [opts] */
function normMessage(raw, { channelName } = {}) {
  const id = raw && typeof raw.id === 'string' ? raw.id : '';
  if (!isSnowflake(id)) return null;
  const author = raw.author && typeof raw.author === 'object' ? raw.author : {};
  const users = new Map();
  for (const u of Array.isArray(raw.mentions) ? raw.mentions.slice(0, 50) : []) {
    if (u && isSnowflake(u.id)) users.set(u.id, text(u.nick || u.global_name || u.username, MAX_NAME));
  }
  const { roles, channels } = mentionedNames(raw.content_parsed);
  const at = Date.parse(raw.timestamp);
  const blocked = raw.blocked === true;
  const answers = raw.message_reference?.message_id;
  return {
    id,
    author: {
      id: isSnowflake(author.id) ? author.id : '',
      name: text(raw.nick || author.global_name || author.username, MAX_NAME),
      avatar: avatarUrl(author),
      bot: raw.bot === true || author.bot === true,
    },
    // Someone the user blocked: the page says so and keeps the words out, as Discord does.
    blocked,
    parts: blocked ? [] : messageParts(raw.content, { users, roles, channelName: (c) => channels.get(c) || channelName?.(c) || '' }),
    files: blocked ? [] : listOf(raw.attachments, MAX_FILES, attachment),
    cards: blocked ? [] : listOf(raw.embeds, MAX_CARDS, card),
    reactions: blocked ? [] : listOf(raw.reactions, MAX_REACTIONS, reaction),
    answers: raw.type === 19 && isSnowflake(answers) ? answers : '',
    joinedServer: raw.type === JOINED_SERVER,
    edited: !!raw.edited_timestamp,
    system: Number.isInteger(raw.type) && !WRITTEN_TYPES.has(raw.type),
    at: Number.isFinite(at) ? at : null,
  };
}

module.exports = { normMessage, mediaUrl };
