// What a Discord message can carry besides its words: pictures and files, the card of a link, the
// reactions, the line it answers. Written by other people, so everything goes in as text, links are
// http(s) only and pictures come only from Discord's addresses (server/discord/rpc-chat-shapes.js).
'use strict';

window.DiscordWidgetChatExtras = ({ t }) => {
  const el = makeEl;
  const SMALL_PICTURE = 300;      // narrower than this, a card's picture sits beside its words

  function link(address, label) {
    let url;
    try { url = new URL(address); } catch { return el('span', null, label || address); }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return el('span', null, label || address);
    const a = el('a', 'dc-msg-link', label || address);
    if (label) a.title = url.href;         // a renamed link still says where it goes
    a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }

  function picture(src, cls, alt, onFail) {
    const img = document.createElement('img');
    img.className = cls; img.alt = alt; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.replaceWith(onFail()), { once: true });
    img.src = src;
    return img;
  }

  // Hidden until tapped, as in Discord: the words are not in the page before that.
  function cover(show) {
    const b = el('button', 'dc-msg-cover', t('discord_w_chat_spoiler', 'Spoiler: tap to show'));
    b.type = 'button';
    b.addEventListener('click', () => b.replaceWith(show()), { once: true });
    return b;
  }

  // A picture in its own button, which the chat opens large (chat-tab.js). Its room is kept before it
  // loads, so the lines under it do not jump.
  function zoomable(p, alt) {
    const b = el('button', 'dc-msg-pic');
    b.type = 'button'; b.dataset.dcZoom = p.image;
    b.setAttribute('aria-label', alt || t('discord_w_chat_picture', 'Picture'));
    if (p.width && p.height) b.style.setProperty('--ratio', String(p.width / p.height));
    b.appendChild(picture(p.image, 'dc-msg-img', '', () => { b.replaceWith(el('span', 'dc-msg-file', alt)); return el('span'); }));
    return b;
  }

  function file(f) {
    if (!f.image) return el('span', 'dc-msg-file', f.name);
    const show = () => zoomable(f, f.name);
    return f.spoiler ? cover(show) : show();
  }

  function card(c, words) {
    if (c.bare) return zoomable(c, c.title || t('discord_w_chat_picture', 'Picture'));
    const beside = !!c.image && c.width < SMALL_PICTURE;
    const box = el('div', 'dc-card' + (beside ? ' is-beside' : ''));
    const main = el('div', 'dc-card-main');
    if (c.site) main.appendChild(el('span', 'dc-card-site', c.site));
    if (c.title) { const title = c.url ? link(c.url, c.title) : el('span', null, c.title); title.classList.add('dc-card-head'); main.appendChild(title); }
    if (c.words.length) { const p = el('div', 'dc-card-words'); p.append(...words(c.words)); main.appendChild(p); }
    if (main.childNodes.length) box.appendChild(main);
    if (c.image) box.appendChild(zoomable(c, c.title));
    return box;
  }

  function reactions(list) {
    const row = el('div', 'dc-reacts');
    for (const r of list) {
      const pill = el('span', 'dc-react' + (r.mine ? ' is-mine' : ''));
      pill.append(r.url ? picture(r.url, 'dc-msg-emoji', r.name, () => el('span', null, r.name)) : el('span', null, r.name), el('span', 'dc-react-n', String(r.count)));
      row.appendChild(pill);
    }
    return row;
  }

  // The message this one answers, in one quiet line: only when it is among the ones on screen.
  function answered(m) {
    const line = el('div', 'dc-msg-quote');
    const words = m.blocked ? '' : m.parts.map((p) => (p.type === 'spoiler' || p.type === 'time' ? '…' : p.label || p.text)).join('').replace(/\s+/g, ' ').trim();
    line.append(el('span', 'dc-msg-quote-name', m.author.name), el('span', 'dc-msg-quote-words', words.slice(0, 160) || (m.files.length || m.cards.length ? t('discord_w_chat_picture', 'Picture') : '…')));
    return line;
  }

  return { link, picture, cover, file, card, reactions, answered };
};
