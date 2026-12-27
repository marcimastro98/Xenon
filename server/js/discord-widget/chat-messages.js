// One message of a Discord chat as the tile draws it: whose it is, its words, and under them what
// chat-extras.js draws.
'use strict';

window.DiscordWidgetChatMessages = ({ t, fmtNotifTime }) => {
  const el = makeEl;
  const { link, picture, cover, file, card, reactions, answered } = window.DiscordWidgetChatExtras({ t });
  const SAME_VOICE_MS = 5 * 60000;     // lines this close, by one person, share a name

  function plain(p) {
    if (p.type === 'link') return link(p.text, p.label);
    if (p.type === 'mention') return el('span', 'dc-msg-mention', p.text);
    if (p.type === 'code') return el('code', 'dc-msg-code', p.text);
    if (p.type === 'block') return el('pre', 'dc-msg-block', p.text);
    if (p.type === 'spoiler') return cover(() => el('span', null, p.text));
    if (p.type === 'emoji' && p.url) return picture(p.url, 'dc-msg-emoji', p.text, () => el('span', null, p.text));
    if (p.type === 'time') {
      const at = new Date(Number(p.text) * 1000);
      return el('span', null, Number.isNaN(at.getTime()) ? '' : at.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));
    }
    return el('span', null, p.text);
  }

  function words(parts) {
    return parts.map((p) => {
      const node = plain(p);
      for (const s of p.style || []) node.classList.add('dc-w-' + s);
      return node;
    });
  }

  const follows = (m, prev) => !!prev && !m.system && !prev.system && !m.answers && m.author.id !== '' && m.author.id === prev.author.id
    && m.author.name === prev.author.name && Math.abs((m.at || 0) - (prev.at || 0)) < SAME_VOICE_MS;

  function face(author) {
    const initial = () => el('span', 'dc-msg-face dc-msg-initial', (author.name.trim()[0] || '?').toUpperCase());
    return author.avatar ? picture(author.avatar, 'dc-msg-face', '', initial) : initial();
  }

  // Not words somebody wrote: one quiet line.
  function systemRow(m) {
    const row = el('div', 'dc-msg-system');
    row.append(el('span', 'dc-msg-quote-name', m.author.name),
      el('span', null, m.joinedServer ? t('discord_w_chat_joined', 'joined the server') : t('discord_w_chat_notice', 'Discord notice')),
      el('span', 'dc-msg-time', fmtNotifTime(m.at)));
    return row;
  }

  function wordsOf(m, shown) {
    const body = el('div', 'dc-msg-text');
    // An address whose picture is right below it says nothing more.
    const only = m.parts.length === 1 && m.parts[0].type === 'link' && m.cards[0]?.bare === true;
    if (m.blocked) body.append(el('span', 'dc-msg-quiet', t('discord_w_chat_blocked', 'Message from someone you blocked')));
    else if (!only) body.append(...words(m.parts));
    if (!m.blocked && !m.parts.length && !shown) body.append(el('span', 'dc-msg-quiet', t('discord_w_chat_embed', 'Content you can see in Discord')));
    if (m.edited && m.parts.length) body.append(el('span', 'dc-msg-edited', t('discord_w_chat_edited', 'edited')));
    if (m.parts.length && m.parts.length <= 6 && m.parts.every((p) => p.type === 'emoji' || !p.text.trim())) body.classList.add('is-emoji');
    return body;
  }

  /** The row of one message; `joined` when it goes on from the one above, `quoted` the message it answers. */
  function messageRow(m, joined, quoted) {
    if (m.system) return systemRow(m);
    const row = el('div', 'dc-msg' + (joined ? ' is-joined' : ''));
    const main = el('div', 'dc-msg-main');
    if (!joined) {
      row.appendChild(face(m.author));
      if (quoted) main.appendChild(answered(quoted));
      const head = el('div', 'dc-msg-head');
      head.append(el('span', 'dc-msg-name', m.author.name), el('span', 'dc-msg-time', fmtNotifTime(m.at)));
      main.appendChild(head);
    }
    const extras = [...m.files.map(file), ...m.cards.map((c) => card(c, words))];
    main.append(wordsOf(m, extras.length > 0), ...extras);
    if (m.reactions.length) main.appendChild(reactions(m.reactions));
    row.appendChild(main);
    return row;
  }

  /** The line between two days. */
  function dayRow(at) {
    const day = new Date(at);
    const away = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
    const near = new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto' });
    const words = away < 2 ? near.format(-away, 'day') : day.toLocaleDateString(document.documentElement.lang || [], { weekday: 'long', day: 'numeric', month: 'long' });
    return el('div', 'dc-chat-day', words.charAt(0).toLocaleUpperCase() + words.slice(1));
  }

  return { messageRow, dayRow, follows };
};
