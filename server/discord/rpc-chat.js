'use strict';
// Reading the text channels of the Discord app on this PC: the last messages of one, and the new,
// changed and removed ones as they happen, for as long as a page keeps asking for that channel.
//
// A page showing a chat reads it again every CHAT_KEEP_MS / 2 or so. Each read renews the channel's
// place here; a channel nobody has read for CHAT_KEEP_MS is dropped at its next message, so a closed
// page leaves nothing subscribed and there is no timer to stop.

const { isSnowflake } = require('./rpc-shapes.js');
const { normMessage } = require('./rpc-chat-shapes.js');

const CHAT_EVENTS = Object.freeze({ MESSAGE_CREATE: 'create', MESSAGE_UPDATE: 'update', MESSAGE_DELETE: 'delete' });
const CHAT_KEEP_MS = 120000;
const MAX_CHATS = 6;            // chats followed at once, over every page and tile
const MAX_MESSAGES = 50;        // what Discord hands over for one channel
const MAX_NAMES = 2000;
// Channels made of posts, with no list of messages of their own, or of servers' headings.
const NOT_A_CHAT = new Set([4, 14, 15, 16]);

/**
 * @param {{ command: (cmd: string, args?: object) => Promise<any>,
 *   rawSend: (cmd: string, args: object, evt?: string) => Promise<any>, wantChat: () => boolean,
 *   scopeState: () => Promise<string>, now?: () => number }} deps
 */
function makeChat({ command, rawSend, wantChat, scopeState, now = Date.now }) {
  const followed = new Map();   // channel id -> when a page last read it
  const names = new Map();      // channel id -> name, for the #channel mentions
  let chatCb = null;            // called with { channelId, kind, message } on each change; 'reread' has no message

  const channelName = (id) => names.get(id) || '';
  function learnNames(channels) {
    if (names.size > MAX_NAMES) names.clear();
    for (const c of channels || []) if (c && isSnowflake(String(c.id))) names.set(String(c.id), String(c.name || '').slice(0, 100));
  }

  const each = (cmd, id) => Promise.all(Object.keys(CHAT_EVENTS).map((evt) => rawSend(cmd, { channel_id: id }, evt)));

  async function drop(id) {
    if (!followed.delete(id)) return;
    await each('UNSUBSCRIBE', id).catch(() => {});   // the socket may be gone, and its subscriptions with it
  }

  async function follow(id) {
    const known = followed.has(id);
    followed.delete(id);
    followed.set(id, now());                        // newest last, so the first is the one read longest ago
    if (known) return;
    if (followed.size > MAX_CHATS) await drop(followed.keys().next().value);
    try { await each('SUBSCRIBE', id); }
    catch (e) { followed.delete(id); throw e; }
  }

  /** The last messages of a text channel or a direct message. Never throws. @param {string} channelId */
  async function readChat(channelId) {
    const id = String(channelId || '').trim();
    if (!isSnowflake(id)) return { ok: false, error: 'bad_channel' };
    if (!wantChat()) return { ok: false, error: 'chat_off' };
    if (await scopeState() === 'missing') return { ok: false, error: 'scope_missing' };
    try {
      const ch = await command('GET_CHANNEL', { channel_id: id });
      if (!ch?.id) return { ok: false, error: 'chat_unreadable' };
      if (NOT_A_CHAT.has(ch.type)) return { ok: false, error: 'not_a_chat' };
      // Discord leaves `messages` out, rather than answering with an error, when the login does not
      // cover reading them.
      if (!Array.isArray(ch.messages)) return { ok: false, error: 'scope_missing' };
      learnNames([ch]);
      let live = true;
      try { await follow(id); } catch { live = false; }   // still readable: the page reads it again anyway
      return {
        ok: true, live,
        channel: { id, name: String(ch.name || '').slice(0, 100), guildId: isSnowflake(ch.guild_id) ? ch.guild_id : '' },
        messages: ch.messages.slice(-MAX_MESSAGES).map((m) => normMessage(m, { channelName })).filter(Boolean),
      };
    } catch (e) {
      return { ok: false, error: e?.message === 'not_connected' ? 'not_connected' : 'chat_unreadable' };
    }
  }

  /**
   * Where a chat lives on discord.com, for a page that opens it there. Never throws.
   * @param {string} channelId
   * @returns {Promise<{ ok: true, path: string } | { ok: false, error: string }>}
   */
  async function chatPath(channelId) {
    const id = String(channelId || '').trim();
    if (!isSnowflake(id)) return { ok: false, error: 'bad_channel' };
    try {
      const ch = await command('GET_CHANNEL', { channel_id: id });
      if (!ch?.id) return { ok: false, error: 'chat_unreadable' };
      return { ok: true, path: `/channels/${isSnowflake(ch.guild_id) ? ch.guild_id : '@me'}/${id}` };
    } catch (e) {
      return { ok: false, error: e?.message === 'not_connected' ? 'not_connected' : 'chat_unreadable' };
    }
  }

  function tell(change) {
    try { chatCb?.(change); } catch { /* a page's trouble never stops the watch */ }
  }

  /** Whether this event was one of a chat's, and so is dealt with. @param {string} evt @param {any} payload */
  function onChatEvent(evt, payload) {
    const kind = CHAT_EVENTS[evt];
    if (!kind) return false;
    const id = payload && isSnowflake(payload.channel_id) ? payload.channel_id : '';
    const readAt = followed.get(id);
    if (readAt === undefined) return true;
    if (!wantChat() || now() - readAt > CHAT_KEEP_MS) { drop(id); return true; }
    const raw = payload.message;
    // Only the changed fields: drawn as they are they would blank the message, so the page reads the chat again.
    if (kind === 'update' && typeof raw?.content !== 'string') { tell({ channelId: id, kind: 'reread' }); return true; }
    const message = kind === 'delete'
      ? (raw && isSnowflake(raw.id) ? { id: raw.id } : null)
      : normMessage(raw, { channelName });
    if (message) tell({ channelId: id, kind, message });
    return true;
  }

  // The socket went away and took its subscriptions along: the next read of each chat makes them again.
  function forgetFollowed() { followed.clear(); }
  function onChat(cb) { chatCb = typeof cb === 'function' ? cb : null; }

  return { readChat, chatPath, onChatEvent, onChat, forgetFollowed, learnNames, followedCount: () => followed.size };
}

module.exports = { makeChat, CHAT_KEEP_MS, MAX_CHATS };
