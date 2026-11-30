'use strict';
// The Store's news, as Bit's messages (js/ai/bit-messages.js). The engine says what is news
// for this PC (server/store-drops/drop-rules.js: a paid creation of the last 30 days that it
// does not have); each one is filed here once and takes its turn, at most one a day. The
// month's main drop may take the whole screen, once in an install's life; the others are a
// card with their picture that stays until somebody is there to see it.
//
// A popup on arrival is the pattern people resent most (NN/g, "Popups: 10 Problematic
// Trends", 2019): so one drop a month may open the stage, never twice, and the rest wait.
//
// The switch is monthlyDrops (Settings → General, "Store news"), default on; off, nothing is
// filed and what waited unread is taken back. The old catalogDrops switch and the per-device
// mute belonged to an older window and stay ignored (2026-09-28).
//
// It reuses the ONE import/purchase boundary: the button opens the entry in the Store, which
// has the Unlock and Claim buttons, so nothing here can apply or buy anything on its own.
// Pictures load from the id-derived assets path, never from catalog-supplied URLs.
(function () {
  const api = apiJson;               // shared fetch-JSON helper from utils.js
  const t = (k, fb) => { const v = (typeof window.t === 'function') ? window.t(k) : k; return (v === k && fb != null) ? fb : v; };
  // Same shape the server and the hub accept for an id: checked before an id from
  // the catalog is ever interpolated into a URL.
  const ID_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/;

  // Screenshots are served from the assets host (R2), same as the Store gallery
  // and the website catalog. Must stay in step with SHOTS_BASE in
  // community-gallery.js: a stale host here just leaves the card without a picture.
  const SHOTS_BASE = 'https://assets.xenon-app.com/community/shots/';
  const FIRST_LOOK = 20000;            // clear of the first paint
  const LOOK_EVERY = 60 * 60 * 1000;   // a drop published while the page stays open
  const LOOK_GAP = 5 * 60 * 1000;      // coming back into view asks again, not at every glance
  const MAX_PKGS = 200;                // as many as the address reads (server/store-drops/routes.js)
  const LEAD_MAX = 140;                // the card tells what it is in a sentence; the Store page has the rest

  let news = [];                       // the engine's last answer: what the card lists and Bit's face counts
  let lastLook = 0;
  let registered = false;

  // Does this PC keep a supporter code? A supporter is not sold the membership
  // again: the words say the saved code unlocks it.
  let passSaved = false;
  async function readPassSaved() {
    const r = await api('/api/community/supporter');
    if (r && typeof r.saved === 'boolean') passSaved = r.saved;
  }

  const HS = () => { try { return (typeof hubSettings !== 'undefined' && hubSettings) ? hubSettings : {}; } catch { return {}; } };
  const isOn = () => HS().monthlyDrops !== false;
  const idOf = (drop) => 'drop:' + drop.id;
  const dropOf = (msg) => news.find((d) => idOf(d) === msg.id);
  const waiting = () => news.filter((d) => !d.read);

  const tier = (drop) => (drop.tier === 'limited' ? t('gallery_limited_section', 'Limited edition') : t('gallery_supporters_section', 'Supporters'));

  // What it costs or who it is for, as the Store's page says it, with the copies left NOW: a
  // number filed with the message would go on saying yesterday's stock. A supporter drop is
  // included in the pass, or bought alone for its Sparks.
  function offer(msg) {
    const drop = dropOf(msg);
    if (!drop) return '';
    if (drop.tier === 'limited') {
      const left = drop.total > 0 ? t('gallery_limited_left', '{n} of {t} left').replace('{n}', String(drop.left)).replace('{t}', String(drop.total)) : '';
      return left ? tier(drop) + ', ' + left : tier(drop);
    }
    const line = document.createElement('span');
    line.className = 'bm-offer';
    line.append(t('gallery_hero_supporters', 'Included for supporters'));
    if (drop.sparks > 0) {
      const price = document.createElement('span');
      price.className = 'bm-offer-sparks';
      if (window.XenonCredits?.spark) price.append(window.XenonCredits.spark({ still: true }));
      price.append(t('gallery_sparks_price', '{n} Sparks').replace('{n}', String(drop.sparks)));
      const [before, after = ''] = t('gallery_or_sparks', 'or {price}').split('{price}');
      line.append(' ' + before, price, after);
    }
    return line;
  }

  // The drop in its Store colours, as the engine sends them: only a pair that reads.
  function dress(root, msg) {
    const p = dropOf(msg)?.paper;
    if (!p) return;
    root.classList.add('is-paper');
    root.style.setProperty('--bm-paper', p.bg);
    root.style.setProperty('--bm-ink', p.text);
  }

  // A picture that does not come leaves a cover with the name, in the drop's colours: never an
  // empty frame, and the same on the alerts window, where the Store is not loaded.
  function art(msg) {
    const drop = dropOf(msg);
    if (!drop) return null;
    const cover = document.createElement('div');
    cover.className = 'bm-cover';
    cover.textContent = drop.name;
    return cover;
  }

  function lead(text) {
    const before = String(text).split(/\s•\s/)[0].trim();
    let out = '';
    for (const sentence of before.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || []) {
      const next = (out + ' ' + sentence.trim()).trim();
      if (next.length > LEAD_MAX) break;
      out = next;
    }
    return out || before.slice(0, LEAD_MAX).replace(/\s+\S*$/, '') + '…';
  }

  function summary(drop) {
    const rt = window.Xenon && window.Xenon.richText;
    const own = drop.description && (rt ? rt.plain(drop.description) : drop.description);
    if (own) return lead(own);
    if (drop.tier === 'limited') return t('drop_limited_sub', 'A limited-edition drop with a fixed number of copies worldwide. Once they’re gone, it retires for good.');
    return passSaved ? t('drop_supporter_sub_saved', 'A new supporter creation is here. Your saved supporter code unlocks it.')
      : t('drop_supporter_sub', 'A new supporter creation is here. Become a supporter to unlock it: what you unlock stays yours.');
  }

  // The switch is in Settings, and the card says where.
  function openSwitch() {
    if (typeof window.openSettings !== 'function') return;
    window.openSettings('general');
    requestAnimationFrame(() => {
      const row = document.getElementById('settings-monthly-drops');
      const line = row && row.closest('.settings-toggle-row');
      if (!line) return;
      line.scrollIntoView({ block: 'center' });
      line.classList.remove('settings-search-flash');
      void line.offsetWidth;
      line.classList.add('settings-search-flash');
      setTimeout(() => line.classList.remove('settings-search-flash'), 2600);
    });
  }

  function messageFor(drop) {
    const until = Date.parse(drop.activeUntil || '');
    return {
      id: idOf(drop),
      kind: 'drop',
      title: String(drop.name || drop.id),
      line: tier(drop),
      body: summary(drop),
      entryId: drop.id,
      media: { type: 'image', url: SHOTS_BASE + encodeURIComponent(drop.id) + '.webp', alt: '' },
      action: { type: 'store', label: t('drop_see_store', 'See in the Store') },
      expires: Number.isFinite(until) ? until : undefined,
      where: drop.main ? 'stage' : undefined,
    };
  }

  // ── The card ───────────────────────────────────────────────────────────────
  // The other news still unread, told in the same card and read with it. The main drop
  // stands alone: its stage has no room for a list.
  const others = (msg) => (msg.where === 'stage' ? [] : waiting().filter((d) => idOf(d) !== msg.id));

  function also(body, _foot, _close, msg) {
    const rest = others(msg);
    if (!rest.length) return null;
    const line = document.createElement('p');
    line.className = 'bm-also';
    line.textContent = t('drop_also_new', 'Also new: {names}').replace('{names}', rest.map((d) => d.name).join(', '));
    body.append(line);
    return null;
  }

  function along(msg) {
    const ids = others(msg).map(idOf);
    for (const d of news) if (idOf(d) === msg.id || ids.includes(idOf(d))) d.read = true;
    return ids;
  }

  function register() {
    if (registered || !window.BitMessages) return;
    registered = true;
    window.BitMessages.kind('drop', {
      extra: also,
      along,
      card: {
        open: true,
        eyebrow: () => t('drop_new_in_store', 'New in the Store'),
        offer,
        dress,
        art,
        count: () => waiting().length,
        // The alerts window lies over the screen somebody works on: there it steps aside by the clock.
        stays: window.BitMessages.surface !== 'screen',
      },
    });
  }

  // ── When to look ───────────────────────────────────────────────────────────
  async function installed() {
    const CW = window.CustomWidget;
    if (!CW || typeof CW.getPackages !== 'function') return [];
    try { await CW.getPackages(); } catch { /* ownership by receipt still works */ }
    const list = typeof CW.cachedPackages === 'function' ? CW.cachedPackages() : [];
    return (Array.isArray(list) ? list : []).map((p) => p && p.id).filter(Boolean).slice(0, MAX_PKGS);
  }

  async function checkOnStart() {
    try {
      if (!window.BitMessages) return;
      register();
      lastLook = Date.now();
      if (!isOn()) { news = []; await window.BitMessages.file([], { drop: [] }); return; }
      const out = await api('/api/community/drops?pkgs=' + encodeURIComponent((await installed()).join(',')));
      if (!out || !out.ok || !Array.isArray(out.drops)) return;          // offline or not known: next look
      await readPassSaved();
      news = out.drops.filter((d) => d && ID_RE.test(String(d.id)));
      // A drop that sold out or was bought since is taken back if still unread.
      await window.BitMessages.file(news.map(messageFor), { drop: news.map(idOf) });
    } catch { /* best-effort: never surface an error for a promo */ }
  }

  window.CatalogDrop = { checkOnStart, openSwitch };
  register();
  // Twenty seconds after the page opens (the update message, store-update-mail.js, reads the
  // catalog after it), then every hour and when the page comes back into view: the engine
  // answers from its kept catalog, so a look costs no request to the hub most of the time.
  // A chain of timeouts, not setInterval. A layer window shows no messages.
  if (window.BitMessages && window.BitMessages.surface !== 'screen' && typeof isLayerPage === 'function' && isLayerPage()) return;
  const look = () => { try { checkOnStart(); } catch { /* ignore */ } };
  const loop = () => setTimeout(() => { look(); loop(); }, LOOK_EVERY);
  setTimeout(() => { look(); loop(); }, FIRST_LOOK);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastLook > LOOK_GAP) look(); });
})();
