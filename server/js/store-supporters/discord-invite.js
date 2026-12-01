'use strict';

// ── Community Discord: single source for the invite URL + the startup invite card,
// and the row of Xenon's social accounts in Settings → About.
// Every in-app Discord link carries `data-discord` and gets its href wired here, so
// there is exactly one URL to update in the app (INVITE below). If the invite ever
// changes, update it here and in docs/index.html, README.md and FEATURES.md too.
(function () {
  const INVITE = 'https://discord.gg/MBVrw9kZyg';
  window.XENON_DISCORD_INVITE = INVITE;

  // Permanent "don't show again" flag for the startup card. A plain close (×) is
  // session-only — the card returns next launch — so users who ignore it still get
  // a gentle reminder, while "Don't show again" silences it for good.
  //
  // Stored in hub settings since v4.11.6, with the pre-v4.11.6 localStorage key
  // kept in step as a per-device fallback; js/settings/settings.js owns both. It used to
  // live only in localStorage, which meant a browser set to clear its site data
  // on exit put this card back at every boot with "don't show again" already
  // pressed — see the note on XenonStartupCards there.
  //
  // Without that module nothing can be remembered, so the card must not go up at
  // all: one shown a second time is a nuisance, one that cannot be dismissed for
  // good is the complaint this came from.
  const CARDS = () => (window.XenonStartupCards || null);
  const DAYS_BEFORE_INVITE = 2;
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  function dismissed() {
    const c = CARDS();
    return c ? c.discordInviteDismissed() : true;
  }
  function setDismissed() {
    const c = CARDS();
    if (c) c.rememberDiscordInvite();
  }

  // Official Discord mark; inherits `currentColor` so CSS controls the tint.
  const LOGO = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.369A19.79 19.79 0 0 0 16.885 3.1a.074.074 0 0 0-.079.037c-.34.607-.719 1.4-.984 2.02a18.27 18.27 0 0 0-5.487 0 12.6 12.6 0 0 0-.997-2.02.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.056c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>';
  const CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  // Point every [data-discord] link (e.g. the Settings support link) at the invite.
  function wireLinks() {
    document.querySelectorAll('a[data-discord]').forEach(a => { a.href = INVITE; });
  }

  // The other places Xenon posts, the same addresses as the site footer
  // (tools/site-chrome.mjs). Settings → About shows them under the Discord row.
  const FOLLOW = [
    ['YouTube', 'https://www.youtube.com/@xenon-app', 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z'],
    ['Instagram', 'https://www.instagram.com/xenon.app/', 'M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4h-9ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm5.25-3.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Z'],
    ['TikTok', 'https://www.tiktok.com/@xenon.app', 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07Z'],
    ['Facebook', 'https://www.facebook.com/profile.php?id=61596514267824', 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z'],
    ['X', 'https://x.com/XenonDashboard', 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z'],
  ];
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function followLink([name, href, d]) {
    const a = document.createElement('a');
    a.className = 'settings-btn settings-follow-link';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', name);
    a.title = name;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', d);
    svg.append(path);
    a.append(svg);
    return a;
  }

  // Built here rather than in index.html, which only shrinks. data-i18n keeps the
  // label in step when the language changes later.
  function addFollowRow() {
    const discordRow = document.querySelector('[data-settings-cat="about"] a[data-discord]')?.closest('.settings-row');
    if (!discordRow || document.getElementById('settings-follow')) return;
    const row = document.createElement('div');
    row.className = 'settings-row';
    row.id = 'settings-follow';
    const line = document.createElement('span');
    line.className = 'settings-label-line';
    const label = document.createElement('span');
    label.dataset.i18n = 'settings_follow';
    label.textContent = t('settings_follow', 'Follow Xenon');
    line.append(label);
    const links = document.createElement('div');
    links.className = 'settings-follow';
    links.append(...FOLLOW.map(followLink));
    row.append(line, links);
    discordRow.after(row);
  }

  function openInvite() { try { window.open(INVITE, '_blank', 'noopener'); } catch { /* ignore */ } }

  function showCard() {
    if (document.getElementById('discord-invite')) return;
    const card = document.createElement('div');
    card.className = 'discord-invite';
    card.id = 'discord-invite';
    card.setAttribute('role', 'complementary');
    card.setAttribute('aria-label', t('discord_invite_title', 'Join the Xenon community'));

    const head = document.createElement('div');
    head.className = 'discord-invite-head';
    const logo = document.createElement('div');
    logo.className = 'discord-invite-logo';
    logo.innerHTML = LOGO;                 // static, trusted markup
    const title = document.createElement('div');
    title.className = 'discord-invite-title';
    title.textContent = t('discord_invite_title', 'Join the Xenon community');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'discord-invite-close';
    close.setAttribute('aria-label', t('close', 'Close'));
    close.innerHTML = CLOSE;               // static, trusted markup
    close.addEventListener('click', () => hideCard());   // session-only: returns next launch
    head.append(logo, title, close);

    const text = document.createElement('p');
    text.className = 'discord-invite-text';
    text.textContent = t('discord_invite_text', 'Share your themes, swap ideas, and get help: come hang out with other Xenon users on our Discord.');

    const actions = document.createElement('div');
    actions.className = 'discord-invite-actions';
    const join = document.createElement('button');
    join.type = 'button';
    join.className = 'discord-invite-join';
    join.textContent = t('discord_invite_join', 'Join Discord');
    join.addEventListener('click', () => { openInvite(); setDismissed(); hideCard(); });
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'discord-invite-dismiss';
    dismiss.textContent = t('discord_invite_dismiss', "Don't show again");
    dismiss.addEventListener('click', () => { setDismissed(); hideCard(); });
    actions.append(dismiss, join);

    card.append(head, text, actions);
    document.body.appendChild(card);
    // next frame → transition in
    requestAnimationFrame(() => card.classList.add('is-in'));
  }

  function hideCard() {
    const card = document.getElementById('discord-invite');
    if (!card) return;
    card.classList.remove('is-in');
    setTimeout(() => { card.remove(); }, 320);
  }

  function maybeShowStartup() {
    // Asked only once the stored answer is actually known — before hydration the
    // settings copy is the blind local mirror, and on a device whose site data is
    // cleared at every exit that mirror is empty, so this card would go up over a
    // dismissal sitting safely on disk.
    const c = CARDS();
    const decide = () => {
      if (dismissed()) return;
      // Not on the first day: someone who just installed has the app to look at,
      // and an invitation is the first thing they would have to close.
      const use = c && typeof c.usageHistory === 'function' ? c.usageHistory() : null;
      if (!use || use.usageDays < DAYS_BEFORE_INVITE) return;
      // A short delay so it doesn't fight the initial dashboard paint / greeting.
      setTimeout(showCard, 1400);
    };
    if (c && typeof c.whenReady === 'function') c.whenReady(decide); else decide();
  }

  function init() {
    wireLinks();
    addFollowRow();
    maybeShowStartup();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
