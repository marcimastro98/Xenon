// What the Discord tiles know about chats: the servers with their text channels, the messages of
// each chat being shown, which chat every tile has open, and keeping the shown ones current.
'use strict';

window.DiscordWidgetChatStore = (wrapper) => {
  const { tiles, tabOf, api, discordState, paint, permission } = wrapper;

  // The engine lets go of a chat nobody has read for two minutes (server/discord/rpc-chat.js), so a
  // shown one is read again well before that. It also mends anything a dropped event missed.
  const RENEW_MS = 45000;
  const MAX_MESSAGES = 80;
  const OPEN_KEY = 'xenon.discordChats';
  const CHAT_ID = /^\d{5,25}$/;
  const TEXT_KINDS = ['text', 'announcement'];   // the channels that are a list of messages

  const chats = new Map();        // channel id -> { state, name, guildId, messages, rev, busy }
  let renewTimer = null;

  function remembered() {
    try {
      const v = JSON.parse(localStorage.getItem(OPEN_KEY) || '{}');
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  }

  const tileKey = (mount) => (window.TileTabMemory ? window.TileTabMemory.tileIdOf(mount, 'discord') : 'discord');

  // The chat this tile has open, '' while it shows the list. Each device keeps its own.
  function openChatOf(mount) {
    if (mount.dataset.dcChat === undefined) {
      const id = String(remembered()[tileKey(mount)] || '');
      mount.dataset.dcChat = CHAT_ID.test(id) ? id : '';
    }
    return mount.dataset.dcChat;
  }

  function openChat(mount, id) {
    mount.dataset.dcChat = CHAT_ID.test(String(id)) ? String(id) : '';
    const all = remembered();
    delete all[tileKey(mount)];
    if (mount.dataset.dcChat) all[tileKey(mount)] = mount.dataset.dcChat;
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-64)))); } catch { /* private mode: this session only */ }
    paint();
  }

  const chatOf = (id) => chats.get(id) || { state: 'loading', messages: [], rev: 0 };

  async function load(id) {
    const chat = chats.get(id) || { state: 'loading', messages: [], rev: 0 };
    if (chat.busy) return;
    chats.set(id, chat);
    chat.busy = true;
    const r = await api('/stream/discord/chat?channel=' + encodeURIComponent(id));
    chat.busy = false;
    if (r?.ok && Array.isArray(r.messages)) {
      Object.assign(chat, { state: 'ok', name: r.channel?.name || '', guildId: r.channel?.guildId || '', messages: r.messages });
    } else if (chat.state !== 'ok' || ['chat_off', 'scope_missing', 'not_connected'].includes(r?.error)) {
      if (r?.error === 'scope_missing') discordState.scopes.chat = 'missing';     // the tile offers to ask for it
      chat.state = r?.error || 'chat_unreadable';     // one failed renewal does not wipe a chat already on screen
    }
    chat.rev += 1;
    paint();
  }

  // A live change (SSE `discord_chat`), only for a chat some tile here is showing.
  function onChat(change) {
    const channel = String(change?.channelId || '');
    const chat = chats.get(channel);
    if (chat?.state !== 'ok') return;
    if (change.kind === 'reread') { load(channel); return; }      // Discord said what changed only in part
    const id = change.message?.id;
    if (!id) return;
    const at = chat.messages.findIndex((m) => m.id === id);
    if (change.kind === 'delete') { if (at < 0) return; chat.messages.splice(at, 1); }
    else if (at >= 0) chat.messages[at] = change.message;
    else if (change.kind === 'create') chat.messages.push(change.message);
    else return;
    if (chat.messages.length > MAX_MESSAGES) chat.messages.splice(0, chat.messages.length - MAX_MESSAGES);
    chat.rev += 1;
    paint();
  }

  const enabled = () => typeof hubSettings === 'object' && hubSettings?.discordChat?.enabled === true;

  function turnOn() {
    if (enabled() || typeof saveTileSetting !== 'function') return;
    saveTileSetting({ discordChat: { enabled: true } }).then(() => { chats.clear(); paint(); });   // read again once the engine knows
    paint();
  }

  // The chats on screen right now: a hidden page or another tab of the tile asks for nothing.
  function shownChats() {
    if (!enabled() || !permission.allowed('chat') || discordState.connected !== true || !discordState.voice?.ok || document.hidden) return [];
    const mounts = tiles().filter(onVisiblePage).map((tile) => tile.querySelector('.discord-widget-mount')).filter(Boolean);
    return [...new Set(mounts.filter((m) => tabOf(m) === 'chat').map(openChatOf).filter(Boolean))];
  }

  // Called from every paint: reads a chat just opened, keeps the shown ones current, forgets the rest.
  function syncChats() {
    const shown = shownChats();
    for (const id of chats.keys()) if (!shown.includes(id)) chats.delete(id);
    for (const id of shown) if (!chats.has(id)) load(id);
    if (shown.length && !renewTimer) renewTimer = setInterval(() => shownChats().forEach(load), RENEW_MS);
    else if (!shown.length && renewTimer) { clearInterval(renewTimer); renewTimer = null; }
  }

  // The servers that have something to read, with only those channels.
  function chatServers() {
    return (discordState.servers || [])
      .map((g) => ({ ...g, text: (g.text || []).filter((c) => TEXT_KINDS.includes(c.type)) }))
      .filter((g) => g.text.length);
  }

  function placeOf(id) {
    for (const g of chatServers()) {
      const channel = g.text.find((c) => c.id === id);
      if (channel) return { name: channel.name, server: g.name, icon: g.icon };
    }
    return null;
  }

  // Direct messages have no list of their own in Discord's local connection: the ones known are
  // those that came in as notifications.
  function recentPeople() {
    const seen = new Set();
    return (discordState.notifItems || []).filter((n) => {
      if (!n.channelId || seen.has(n.channelId) || placeOf(n.channelId)) return false;
      seen.add(n.channelId);
      return true;
    }).slice(0, 12).map((n) => ({ id: n.channelId, name: n.title, icon: n.icon }));
  }

  const favChats = () => (typeof hubSettings === 'object' && Array.isArray(hubSettings?.discordFavChats) ? hubSettings.discordFavChats : []);

  function toggleFavChat(id) {
    if (typeof saveTileSetting !== 'function') return;
    const cur = favChats();
    saveTileSetting({ discordFavChats: cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat([id]) }).then((ok) => { if (!ok) paint(); });
    paint();
  }

  // A tile on another dashboard page reads nothing: showing its page is what starts it.
  document.addEventListener('visibilitychange', syncChats);
  window.addEventListener('xenon:page-change', syncChats);

  return { openChatOf, openChat, chatOf, onChat, enabled, turnOn, syncChats, chatServers, placeOf, recentPeople, favChats, toggleFavChat };
};
