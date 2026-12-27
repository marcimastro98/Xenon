// Writing in the Chat tab. Discord lets no other app send a message, so the chat being read turns into
// Discord's own page, in the same place: there the person writes, answers and reacts. The first time
// they sign in to Discord, in a window over the dashboard.
'use strict';

(() => {
  const SITE = 'https://discord.com';
  const PATIENCE_MS = 40000;        // the browser starts, then Discord loads
  const CHAT_PATH = /^\/channels\/(?:@me|\d+)\/(\d+)/;

  const STOPPED = new Set(['', 'failed', 'missing']);

  const views = new WeakMap();      // the chat's element -> what it is doing
  // Each tile has a page of its own, also from one dashboard to another: what is pressed here never moves there.
  const HERE = Math.random().toString(36).slice(2, 10);
  let count = 0;

  const stateOf = (view) => views.get(view)?.state || '';
  const available = () => window.BrowserTile?.canRun() === true;

  // The keyboard is still in this tile: whoever went on to type somewhere else is not interrupted.
  function hasKeyboard(work) {
    const at = document.activeElement;
    return !at || at === document.body || work.tile.contains(at) || work.dialog?.contains(at) === true;
  }

  function say(work, state) {
    if (work.state === state) return;
    work.state = state;
    clearTimeout(work.timer);
    const mine = hasKeyboard(work);
    if (state === 'opening') work.timer = setTimeout(() => say(work, work.there ? 'live' : 'failed'), PATIENCE_MS);
    if (state !== 'signin') closeSignIn(work);
    work.repaint();
    if (state === 'live' && mine) work.page.focus();
  }

  // ── The first time: Discord's sign-in, at a size where its code can be scanned ──
  function openSignIn(work) {
    if (work.dialog) return;
    const { el, t, ICONS } = work.kit;
    const mine = hasKeyboard(work);
    const dialog = el('dialog', 'dc-signin');
    dialog.tabIndex = -1;
    const words = el('div', 'dc-signin-words');
    words.append(el('h2', '', t('discord_w_signin', 'Sign in to Discord')),
      el('p', '', t('discord_w_signin_txt', 'Only once. Scan the code with the Discord app on your phone, or use your email. The sign-in stays on this computer.')));
    const shut = el('button', 'dc-signin-close');
    shut.type = 'button'; shut.innerHTML = ICONS.close;         // static, trusted SVG
    shut.setAttribute('aria-label', t('claude_lightbox_close', 'Close'));
    shut.addEventListener('click', () => dialog.close());
    const head = el('div', 'dc-signin-head');
    head.append(words, shut);
    const room = el('div', 'dc-signin-page');
    dialog.append(head, room);
    dialog.addEventListener('close', () => { if (work.dialog === dialog) { closeSignIn(work); work.chat = ''; say(work, ''); } });
    document.body.append(dialog);
    work.dialog = dialog;
    dialog.showModal();
    work.page.moveTo(room);
    if (mine) work.page.focus(); else dialog.focus();
  }

  function closeSignIn(work) {
    const { dialog } = work;
    if (!dialog) return;
    work.dialog = null;
    work.page.moveTo(work.host);
    dialog.close();
    dialog.remove();
  }

  // ── What the page is showing ──
  function follow(work, area, ready) {
    if (STOPPED.has(work.state) || !work.url) return;
    if (area.site !== SITE) {                          // led elsewhere: never shown, and back to the chat
      if (!work.astray) { work.astray = true; say(work, 'opening'); work.page.go(work.url); }
      return;
    }
    work.astray = false;
    const there = CHAT_PATH.exec(area.path)?.[1];
    const wasThere = work.there;
    work.there = !!there && there === work.chat;       // even with no text field in it, as a forum
    if (work.state !== 'signin' && wasThere && /^\/channels\/@me\/?$/.test(area.path)) { say(work, 'missing'); return; }   // sent back: not a chat of this account
    if (work.state === 'live') {
      if (there && there !== work.chat) { work.chat = there; work.moved(there); }    // a link to another chat, pressed in the page
      else if (/^\/login/.test(area.path)) say(work, 'signin');                      // signed out from another place
      return;
    }
    if (area.main && there === work.chat) { if (ready) say(work, 'live'); return; }
    if (/^\/(login|register)/.test(area.path)) { openSignIn(work); say(work, 'signin'); }
    else if (work.state === 'signin' && area.path.startsWith('/channels/')) {        // signed in: on to the chat
      say(work, 'opening');
      if (!work.there) work.page.go(work.url);
    }
  }

  /**
   * @param {HTMLElement} view the element of the open chat
   * @param {string} chat its channel id
   * @param {string} message the message to answer or react to, '' for the newest
   * @param {{ kit: { el: Function, t: Function, ICONS: object }, repaint: () => void, moved: (chat: string) => void }} opts
   */
  async function start(view, chat, message, { kit, repaint, moved }) {
    let work = views.get(view);
    if (!work) {
      const host = view.querySelector('.dc-chat-live');
      work = { host, state: '', tile: view.closest('.discord-widget-mount') };
      count += 1;
      work.page = window.BrowserTile.embed(host, {
        id: `discord-chat-${HERE}-${count}`, label: kit.t('discord_w_say', 'Write a message'), hint: kit.t('discord_w_say_leave', 'Press Escape, then Tab, to leave the chat'),
        onArea: (area, ready) => follow(work, area, ready), onError: () => { if (work.state) say(work, 'failed'); },
        onLost: () => { if (!STOPPED.has(work.state)) say(work, 'opening'); },
        onLink: (url) => { apiJson('/actions/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'openUrl', url }) }).catch(() => { /* the engine is restarting */ }); },
        onGone: () => { clearTimeout(work.timer); closeSignIn(work); },
      });
      views.set(view, work);
    }
    Object.assign(work, { chat, kit, repaint, moved, there: false, astray: false, url: '' });     // no address yet: what the page shows now does not count
    say(work, 'opening');
    const r = await apiJson('/stream/discord/chat-path?channel=' + encodeURIComponent(chat)).catch(() => null);
    if (work.chat !== chat || work.state !== 'opening') return;
    if (!r?.ok) { say(work, 'failed'); return; }
    work.url = SITE + r.path + (/^\d+$/.test(message) ? '/' + message : '');
    work.page.go(work.url);
  }

  /** Signs out of Discord's page, which then asks to sign in again and goes on to the same chat. */
  function changeAccount(view) {
    const work = views.get(view);
    if (work?.state !== 'missing') return;
    work.there = false;
    say(work, 'opening');
    work.page.signOut();
  }

  /** Back to reading. The page stays a while, so that writing again in the same chat is immediate. */
  function stop(view) {
    const work = views.get(view);
    if (!work?.state) return;
    work.chat = '';
    work.state = '';
    clearTimeout(work.timer);
    closeSignIn(work);
  }

  /** The chat being written in, so that a tile showing another one stops. */
  const chatOf = (view) => views.get(view)?.chat || '';

  window.DiscordWebChat = { available, start, stop, changeAccount, stateOf, chatOf };
})();
