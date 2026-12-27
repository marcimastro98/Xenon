'use strict';
// Media tile → Lyrics button (free, every player). The button sits with the
// other playback controls: in the Spotify row (shuffle · like · repeat) when that
// row is on screen, otherwise right after the transport. Turning it on switches
// the tile into lyrics mode: the cover shrinks to a thumbnail next to the title,
// the lyrics take the middle of the tile over the blurred cover, and every
// control stays where it can be reached (MediaPanel.css, "Lyrics mode").
//
// Every Media tile instance gets its own button and lyrics area, found through
// data-mf hooks because copies of the tile lose their ids. A copy is a deep clone
// of the primary, so it arrives carrying the primary's button and area as dead
// DOM: those are dropped and rebuilt the first time this module sees the
// instance. The on/off choice is one per surface (localStorage).
(function () {
  const STORAGE_KEY = 'xeneonedge.mediaLyricsOpen.v1';
  const ICON_LYRICS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h11M4 11h11M4 16h6"/><circle cx="17.5" cy="17" r="2.5"/><path d="M20 17V8l-2.5.8"/></svg>';

  const t = (k) => (typeof window.t === 'function' ? window.t(k) : k);
  const instances = new WeakMap();   // media section → { btn, area, view, unsubscribe, io }
  const live = new Set();

  function readOpen() {
    try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
  }
  function writeOpen(on) {
    try { localStorage.setItem(STORAGE_KEY, on ? '1' : '0'); } catch { /* private window: per-session only */ }
  }
  let open = readOpen();

  const enabled = () => !(typeof hubSettings === 'object' && hubSettings && hubSettings.mediaLyrics === false);
  const playing = () => typeof hasActiveMedia === 'function' && hasActiveMedia();

  function build(root) {
    const content = root.querySelector('.media-pane-play .media-content');
    if (!content || !root.querySelector('.media-actions')) return null;
    root.querySelectorAll('[data-mf="lyrics-btn"], [data-mf="lyrics"]').forEach(n => n.remove());
    root.classList.remove('lyrics-open');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.mf = 'lyrics-btn';
    btn.innerHTML = ICON_LYRICS;   // static, trusted SVG
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => { setOpen(!open); if (open) void maybeOffer(); });

    const area = document.createElement('div');
    area.className = 'media-lyrics';
    area.dataset.mf = 'lyrics';
    area.hidden = true;
    content.appendChild(area);

    const inst = { btn, area, view: window.LyricsView.create(area, { compact: true }), io: null };
    inst.unsubscribe = window.LyricsCore.subscribe({
      isVisible: () => !area.hidden && area.offsetParent !== null && !document.hidden && onVisiblePage(root),
      render: (snap) => inst.view.render(snap),
    });
    if (typeof IntersectionObserver === 'function') {
      inst.io = new IntersectionObserver(() => window.LyricsCore.sync(), { threshold: 0.01 });
      inst.io.observe(area);
    }
    instances.set(root, inst);
    live.add(root);
    return inst;
  }

  function teardown(root) {
    const inst = instances.get(root);
    if (!inst) return;
    inst.unsubscribe();
    if (inst.io) inst.io.disconnect();
    inst.view.destroy();
    inst.btn.remove();
    instances.delete(root);
    live.delete(root);
  }

  // The Spotify row only exists for Spotify, and the tile hides it when it is
  // short; the transport row is always there. Moved only when the host changes.
  function placeButton(root, btn) {
    const strip = root.querySelector('.msp');
    const row = strip && !strip.hidden && getComputedStyle(strip).display !== 'none'
      ? strip.querySelector('.msp-row') : null;
    const host = row || root.querySelector('.media-actions');
    if (!host || btn.parentElement === host) return;
    btn.className = (row ? 'msp-ctl' : 'control-btn') + ' media-lyrics-btn';
    if (row) row.insertBefore(btn, row.querySelector('.msp-spacer'));
    else host.appendChild(btn);
  }

  function paint(root, inst) {
    const can = enabled() && playing();
    const on = can && open;
    placeButton(root, inst.btn);
    // On but nothing playing: the key keeps its place unseen, so the transport beside it
    // does not move when a song starts (#154).
    inst.btn.hidden = !enabled();
    inst.btn.classList.toggle('is-idle', !can);
    inst.btn.classList.toggle('is-on', on);
    inst.btn.setAttribute('aria-pressed', String(on));
    const label = t(on ? 'lyrics_close' : 'lyrics_show');
    inst.btn.title = label;
    inst.btn.setAttribute('aria-label', label);
    inst.area.hidden = !on;
    root.classList.toggle('lyrics-open', on);
  }

  function sync() {
    // Instances that left the DOM (layout rebuild) release their subscription.
    for (const root of [...live]) if (!root.isConnected) teardown(root);
    if (!window.LyricsCore || !window.LyricsView) return;
    if (typeof eachMedia !== 'function') return;
    eachMedia(root => {
      const inst = instances.get(root) || build(root);
      if (inst) paint(root, inst);
    });
  }

  function setOpen(on) {
    open = !!on;
    writeOpen(open);
    sync();
    window.LyricsCore.sync();
  }

  // Someone who keeps opening the free lyrics is who the Lyrics widget is for: the third time,
  // once per install, one message says what the widget adds, with the free week (or joining,
  // once the week is used). Never on a paired device, never to someone with a supporter code.
  const OFFER_KEY = 'xeneonedge.lyricsOffer.v1';
  const OFFER_AT = 3;
  async function maybeOffer() {
    if (window.__xenonRemote || !window.XenonToast) return;
    let n = 0;
    try {
      n = Number(localStorage.getItem(OFFER_KEY)) || 0;
      if (n >= OFFER_AT) return;
      localStorage.setItem(OFFER_KEY, String(++n));
    } catch { return; }
    if (n < OFFER_AT || typeof apiJson !== 'function') return;
    const base = typeof SERVER === 'string' ? SERVER : '';
    const [s, sup] = await Promise.all([apiJson(base + '/api/features/lyrics'), apiJson(base + '/api/community/supporter')]);
    if (s?.ok !== true || s.unlocked || sup?.saved) return;
    const trial = s.passTrialAvailable === true;
    window.XenonToast.show({
      type: 'info', duration: 12000, image: '/assets/tile-previews/lyrics.webp',
      title: t('layout_widget_lyrics'),
      message: t('lyrics_offer_line'),
      actions: [{
        label: t(trial ? 'trial_try_btn' : 'trial_support'), terms: trial ? t('trial_try_terms') : window.SupporterPass.monthly(),
        primary: true, onClick: () => (trial ? openTrial() : openSupport()),
      }],
    });
  }
  function openTrial() {
    if (window.TrialPass) window.TrialPass.openTry();
    else window.open(window.Xenon.constants.trialUrl(typeof uiLangCode === 'function' ? uiLangCode() : ''), '_blank', 'noopener,noreferrer');
  }
  function openSupport() {
    if (window.SupportSheet) window.SupportSheet.open('lyrics-offer', { plan: 'monthly' });
    else window.open(window.Xenon.constants.supportUrl('lyrics-offer'), '_blank', 'noopener,noreferrer');
  }

  window.MediaLyrics = { sync, maybeOffer };
})();
