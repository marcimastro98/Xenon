// The Chat tab of a Discord tile: the list of chats (pinned, recent people, servers) and, once one is
// tapped, its messages.
'use strict';

window.DiscordWidgetChatTab = (wrapper) => {
  const { el, t, ICONS, fmtNotifTime, discordState, paint, store, permission } = wrapper;
  const { messageRow, dayRow, follows } = window.DiscordWidgetChatMessages({ t, fmtNotifTime });

  const glyph = (cls, svg) => { const s = el('span', cls); s.innerHTML = svg; return s; };   // static, trusted SVG
  const { NEAR_END, canWrite, replyTo, stopWriting, withKey, pickMessage, paintWriting } = window.DiscordWidgetChatWriting({ el, t, ICONS, paint, store, permission, glyph });
  const drawn = new WeakMap();    // messages box -> { chat, rows }

  const notice = (key, fallback) => el('div', 'dc-chat-note', t(key, fallback));

  // The way in, when chats are not being read yet: what it does, one key, and what Discord is waiting for.
  function welcome() {
    const ask = permission.askOf('chat');
    const box = el('div', 'dc-chat-welcome');
    const face = glyph('dc-chat-welcome-ico', ICONS.chat);
    box.append(face, el('strong', 'dc-chat-welcome-title', t('discord_w_chat_welcome', 'Your Discord chats, here')),
      el('span', 'dc-chat-welcome-txt', t('discord_w_chat_welcome_txt', 'The channels of your servers and the people who write to you. Messages stay on this computer and are never saved.')));
    if (permission.isRemote()) {
      box.append(el('span', 'dc-chat-welcome-say', t('discord_w_chat_remote', 'Turn it on from the computer, in this same tile.')));
      return box;
    }
    if (ask?.state !== 'waiting') {
      const b = el('button', 'dc-chat-go', ask ? t('discord_w_ask_again', 'Try again') : t('discord_w_chat_turn_on', 'Turn on chats'));
      b.type = 'button';
      b.addEventListener('click', async () => { if (permission.allowed('chat') || await permission.request('chat')) store.turnOn(); });
      box.append(b);
    }
    if (ask) {
      const say = el('span', 'dc-chat-welcome-say' + (ask.state === 'waiting' ? ' is-waiting' : ''), permission.askWords('chat'));
      say.setAttribute('role', 'status');
      box.append(say);
    }
    return box;
  }

  function badge(icon, name) {
    const initial = () => el('span', 'dc-chat-ico', (name.trim()[0] || '?').toUpperCase());
    if (!icon) return initial();
    const img = document.createElement('img');
    img.className = 'dc-chat-ico'; img.alt = '';
    img.addEventListener('error', () => img.replaceWith(initial()), { once: true });
    img.src = icon;
    return img;
  }

  function chatRow(mount, chat, inside) {
    const row = el('button', 'dc-chan dc-chat-row' + (inside ? ' is-inside' : ''));
    row.type = 'button';
    row.append(chat.icon === undefined ? glyph('dc-chat-hash', ICONS.hash) : badge(chat.icon, chat.name), el('span', 'dc-chan-name', chat.name));
    if (chat.server) row.appendChild(el('span', 'dc-chat-where', chat.server));
    row.addEventListener('click', () => store.openChat(mount, chat.id));
    return row;
  }

  function serverGroup(mount, server) {
    const open = mount.dataset.dcChatServer === server.id;
    const head = el('button', 'dc-guild dc-chat-server' + (open ? '' : ' is-collapsed'));
    head.type = 'button';
    head.setAttribute('aria-expanded', String(open));
    head.append(badge(server.icon, server.name), el('span', 'dc-guild-name', server.name),
      el('span', 'dc-guild-count', String(server.text.length)), glyph('dc-guild-caret', ICONS.caret));
    head.addEventListener('click', () => { mount.dataset.dcChatServer = open ? '' : server.id; paint(); });
    return open ? [head, ...server.text.map((c) => chatRow(mount, c, true))] : [head];
  }

  function paintList(mount, list) {
    const servers = store.chatServers();
    const people = store.recentPeople();
    const pinned = store.favChats().map((id) => {
      const person = people.find((p) => p.id === id);
      const place = store.placeOf(id);
      return place ? { id, ...place } : person;
    }).filter(Boolean);
    const sig = JSON.stringify([servers.map((g) => [g.id, g.name, g.icon, g.text.length]), people, pinned, mount.dataset.dcChatServer || '',
      discordState.servers === null, document.documentElement.lang]);
    if (list.dataset.dcSig === sig) return;
    list.dataset.dcSig = sig;
    const heading = (key, fallback) => el('div', 'dc-sec-label dc-chat-heading', t(key, fallback));
    const rows = [];
    if (pinned.length) rows.push(heading('discord_w_favourites', 'Favourites'), ...pinned.map((c) => chatRow(mount, c)));
    if (people.length) rows.push(heading('discord_w_chat_recent', 'Who wrote to you'), ...people.map((c) => chatRow(mount, c)));
    if ((pinned.length || people.length) && servers.length) rows.push(heading('discord_w_chat_servers', 'Servers'));
    rows.push(...servers.flatMap((g) => serverGroup(mount, g)));
    if (!rows.length) rows.push(discordState.servers === null ? notice('discord_w_loading', 'Loading…') : notice('discord_w_chat_none', 'No chats to show'));
    list.replaceChildren(...rows);
  }

  // It opens in Discord all the same, on the computer Discord is on.
  function unreadable(id) {
    const box = el('div', 'dc-chat-unread');
    box.append(notice('discord_w_chat_unreadable', 'Discord cannot show this chat here'));
    if (permission.isRemote()) return box;
    const b = el('button', 'dc-chat-go', t('discord_w_open', 'Open Discord'));
    b.type = 'button';
    b.addEventListener('click', () => replyTo(b, id));
    box.append(b);
    return box;
  }

  // Why a chat shows no messages, in words; null when it has some.
  function stateNotice(chat, id) {
    if (chat.state === 'loading') return notice('discord_w_loading', 'Loading…');
    if (chat.state !== 'ok') return unreadable(id);
    return chat.messages.length ? null : notice('discord_w_chat_empty', 'No messages yet');
  }

  const showJump = (box, on) => { box.parentElement.querySelector('.dc-chat-jump').hidden = !on; };

  // Once per tile: the way back down, and a picture opened large over the chat.
  function wire(view) {
    if (view.dataset.dcWired) return;
    view.dataset.dcWired = '1';
    const box = view.querySelector('.dc-chat-msgs');
    const jump = view.querySelector('.dc-chat-jump');
    jump.addEventListener('click', () => { box.scrollTo({ top: box.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
    box.addEventListener('scroll', () => { if (box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_END) showJump(box, false); }, { passive: true });
    const zoom = view.querySelector('.dc-chat-zoom');
    let opener = null;
    const close = () => { zoom.hidden = true; zoom.replaceChildren(); opener?.focus(); };
    zoom.addEventListener('click', close);
    zoom.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    box.addEventListener('click', (e) => {
      const from = e.target.closest('[data-dc-zoom]');
      if (!from) { pickMessage(e); return; }
      const img = document.createElement('img');
      img.alt = from.getAttribute('aria-label') || ''; img.referrerPolicy = 'no-referrer'; img.src = from.dataset.dcZoom;
      const shut = el('button', 'dc-chat-zoom-close');
      shut.type = 'button'; shut.innerHTML = ICONS.close;      // static, trusted SVG
      shut.setAttribute('aria-label', t('claude_lightbox_close', 'Close'));
      zoom.replaceChildren(img, shut);
      zoom.hidden = false;
      opener = from;
      shut.focus();
    });
  }

  // Rows already on screen stay the same elements, so the faces do not blink at each new message, and
  // someone reading further up is not pulled down.
  function paintMessages(box, id) {
    const chat = store.chatOf(id);
    const words = document.documentElement.lang + (timeParts().hour12 ? '12' : '24') + (canWrite() ? 'w' : '');
    const sig = [id, chat.state, chat.rev, words].join('#');
    if (box.dataset.dcSig === sig) return;
    box.dataset.dcSig = sig;
    const before = drawn.get(box);
    const kept = before?.chat === id + words ? before.rows : new Map();
    const reading = kept.size > 0 && box.scrollHeight - box.scrollTop - box.clientHeight > NEAR_END;
    const note = stateNotice(chat, id);
    const rows = new Map();
    const byId = new Map(chat.messages.map((m) => [m.id, m]));
    if (!note) {
      chat.messages.forEach((m, i) => {
        const day = new Date(m.at || 0).toDateString();
        const newDay = !!m.at && day !== new Date(chat.messages[i - 1]?.at || 0).toDateString();
        if (newDay) rows.set(day, kept.get(day) || dayRow(m.at));
        const joined = !newDay && follows(m, chat.messages[i - 1]);
        const key = JSON.stringify([joined, m]);      // the whole message: a change nobody announced shows too
        rows.set(key, kept.get(key) || withKey(messageRow(m, joined, byId.get(m.answers)), m));
      });
    }
    drawn.set(box, { chat: id + words, rows });
    const top = box.scrollTop;
    box.replaceChildren(...(note ? [note] : rows.values()));
    box.scrollTop = reading ? top : box.scrollHeight;
    const newest = chat.messages.at(-1)?.id;
    if (!reading) box.dataset.dcSeen = newest || '';
    showJump(box, reading && box.dataset.dcSeen !== newest);
  }

  function paintHead(mount, view, id) {
    const head = view.querySelector('.dc-chat-head');
    const chat = store.chatOf(id);
    const place = store.placeOf(id);
    const person = place ? null : store.recentPeople().find((p) => p.id === id);
    const name = place?.name || person?.name || chat.name || '';
    const starred = store.favChats().includes(id);
    const sig = JSON.stringify([id, name, place?.server, starred, window.DiscordWebChat.stateOf(view) === 'live', document.documentElement.lang]);
    if (head.dataset.dcSig === sig) return;
    head.dataset.dcSig = sig;
    view.querySelector('.dc-chat-jump-lbl').textContent = t('discord_w_chat_new', 'New messages');
    view.querySelector('.dc-chat-zoom').setAttribute('aria-label', t('discord_w_chat_picture', 'Picture'));
    const button = (cls, svg, label, onClick) => {
      const b = el('button', 'dc-chat-key ' + cls);
      b.type = 'button'; b.title = label; b.setAttribute('aria-label', label);
      b.innerHTML = svg;                                                  // static, trusted SVG
      b.addEventListener('click', () => onClick(b));
      return b;
    };
    const title = el('div', 'dc-chat-names');
    title.append(el('span', 'dc-chat-name', (place ? '# ' : '') + name));
    if (place) title.append(el('span', 'dc-chat-where', place.server));
    const star = button('dc-chat-star' + (starred ? ' is-on' : ''), ICONS.star,
      starred ? t('discord_w_unfavourite', 'Unpin') : t('discord_w_favourite', 'Pin to the top'), () => store.toggleFavChat(id));
    star.setAttribute('aria-pressed', String(starred));
    head.replaceChildren(button('dc-chat-back', ICONS.back, t('discord_w_chat_back', 'All chats'), () => store.openChat(mount, '')), title, star);
    if (window.DiscordWebChat.stateOf(view) !== 'live') return;
    const done = button('dc-chat-open', ICONS.check, t('discord_w_sounds_pick_done', 'Done'), () => { stopWriting(view); view.querySelector('.dc-chat-write')?.focus(); });
    done.title = t('discord_w_say_leave', 'Press Escape, then Tab, to leave the chat');
    done.append(el('span', 'dc-chat-open-lbl', t('discord_w_sounds_pick_done', 'Done')));
    head.append(done);
  }

  function paintChat(mount) {
    const panel = mount.querySelector('.dc-panel--chat');
    if (!panel || panel.hidden) return;
    const list = panel.querySelector('.dc-chat-list');
    const view = panel.querySelector('.dc-chat-view');
    const ready = store.enabled() && permission.allowed('chat');
    const writing = window.DiscordWebChat.chatOf(view);
    const id = ready || writing ? store.openChatOf(mount) : '';
    if (writing && writing !== id) window.DiscordWebChat.stop(view);
    list.hidden = !!id;
    view.hidden = !id;
    wire(view);
    if (id) {
      paintHead(mount, view, id);
      paintMessages(view.querySelector('.dc-chat-msgs'), id);
      paintWriting(view, id);
    } else if (!ready) {
      const sig = ['off', document.documentElement.lang, permission.askWords('chat')].join();
      if (list.dataset.dcSig !== sig) { list.dataset.dcSig = sig; list.replaceChildren(welcome()); }
    } else paintList(mount, list);
  }

  return { paintChat, replyTo };
};
