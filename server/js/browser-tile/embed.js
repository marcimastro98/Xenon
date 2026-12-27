// A page of the hidden browser inside another tile, without the Browser tile around it: the chat part of
// Discord's own page in the Discord tile (js/discord-widget/web-chat.js). Only the conversation is
// shown, filling the space it is given; the menus open over it are drawn on top (pieces.js).
'use strict';

window.BrowserTileEmbed = (wrapper) => {
  const { groups, createTab, relaySend, pushResize, wireResize, observeVisibility, openActive, releaseGroup } = wrapper;

  // The page is never laid out smaller than this: in a smaller space it is drawn smaller.
  const LEAST_CHAT = { w: 340, h: 200 };   // the field and a few lines, in a tile half an Edge high
  const LEAST_PAGE = { w: 900, h: 640 };   // a sign-in page narrower than this hides its code
  const MOST = 4096;                       // the largest page the server lays out (browser-render-size.js)
  const ASK_MS = 400;
  const QUIET_MS = 3000;                   // its pictures say it all: it is asked only when none came for this long
  const KEEP_MS = 180000;                  // a page out of sight stays this long: Discord takes seconds to load
  const SETTLE_MS = 120;                   // a menu opened by a click is there by now
  const PRESSED_MS = 5000;                 // a link opens because it was pressed just now, never by itself
  const SHARPEST = 2;                      // pixels for each CSS one, as many as the server's browser draws
  const MAX_STEPS = 8;                     // sizes tried for one space, so a page that answers oddly is not chased forever

  const scaleFor = (space, least) => Math.min(1, space.w / least.w, space.h / least.h);

  /** The size the page needs for its chat to fill the space: what stands around the chat does not change with it. */
  function pageSize(space, area) {
    const scale = scaleFor(space, area?.main ? LEAST_CHAT : LEAST_PAGE);
    const around = area?.main ? { w: area.w - area.main.w, h: area.h - area.main.h } : { w: 0, h: 0 };
    const fit = (size, extra) => Math.min(MOST, Math.round(size / scale + extra));
    return { w: fit(space.w, around.w), h: fit(space.h, around.h) };
  }

  /** Which part of the page is on show and how large: the chat, or the whole page where there is none. */
  function framing(space, area) {
    const { x: left, y: top, w, h } = area.main || { x: 0, y: 0, w: area.w, h: area.h };
    const scale = Math.min(1, space.w / w, space.h / h);
    // In the middle, and down on the field the person writes in, when it is smaller than the space.
    return { scale, x: left - (space.w / scale - w) / 2, y: top - (space.h / scale - h), cut: [top, area.w - left - w, area.h - top - h, left] };
  }

  function buildGroup(host, id) {
    const stage = document.createElement('div');
    stage.className = 'browser-stage is-embedded';
    const loading = document.createElement('div');
    loading.className = 'browser-loading'; loading.hidden = true;
    // A real text field takes the typing, so accents, the emoji panel and the on-screen keyboard work.
    const typing = document.createElement('textarea');
    typing.className = 'browser-typing'; typing.autocapitalize = 'sentences'; typing.spellcheck = false;
    stage.append(typing, loading);
    host.replaceChildren(stage);
    return {
      id, mount: host, wrap: stage, stage, loadingEl: loading, typing, tabs: [], active: 0, seq: 0,
      visible: false, onScreen: false, moveQueued: false, closeTimer: null,
      embedded: true, silent: true, sharp: Math.min(SHARPEST, (window.devicePixelRatio || 1) * (host.currentCSSZoom || 1)), perfOverride: true, closeDelay: KEEP_MS,      // the person asked for it, also in performance mode
    };
  }

  /**
   * @param {HTMLElement} host an empty element of a dashboard tile
   * @param {{ id: string, label: string, hint: string, onArea: (area: object, ready: boolean) => void, onError: (code: string) => void,
   *   onLost: () => void, onLink: (url: string) => void, onGone: () => void }} opts `onLost`: the page is gone and opens again by itself
   */
  function embed(host, { id, label, hint, onArea, onError, onLost, onLink, onGone }) {
    const group = buildGroup(host, id);
    groups.set(id, group);
    group.typing.setAttribute('aria-label', label);
    group.typing.setAttribute('aria-description', hint);
    let area = null;                       // what the page last said of itself
    let shown = null;                      // the same, for the picture on the canvas
    let steps = 0;
    let wanted = false;                    // asked for and not given up: only then a lost page opens again
    let pressed = 0;
    let placed = false;                    // the pictures bring their measures
    let heard = 0;                         // when the page last said something of itself

    let room = null;                       // the tile's space, measured again only when it changes
    const space = () => { if (!room) { const r = group.stage.getBoundingClientRect(); const zoom = group.stage.currentCSSZoom || 1; room = { w: Math.max(64, r.width / zoom), h: Math.max(64, r.height / zoom) }; } return room; };
    group.page = pageSize({ ...LEAST_PAGE }, null);
    const tab = createTab(group, '');
    tab.canvas.hidden = false;
    tab.canvas.addEventListener('mousedown', (e) => e.preventDefault());       // the text field keeps the focus
    // Pressed beside a panel that fills the tile: closed as Escape does.
    const pieces = window.BrowserTilePieces(group.stage, tab.canvas, () => {
      for (const subtype of ['down', 'up']) relaySend({ type: 'input', tile: tab.tileId, event: { kind: 'key', subtype, key: 'Escape', code: 'Escape', keyCode: 27, modifiers: 0 } });
    });
    tab.glide = window.BrowserTileGlide();
    tab.rectAt = (e) => (shown ? pieces.pageRect(e, shown) : null);
    const ask = () => {
      if (!group.section.isConnected) { releaseGroup(group); groups.delete(id); onGone(); return; }      // its tile left the dashboard
      if (!group.visible || !wanted || tab.retryTimer) return;
      if (!tab.opened) openActive(group);
      else if (!tab.going && (!placed || Date.now() - heard > QUIET_MS)) relaySend({ type: 'area', tile: tab.tileId });
    };
    for (const name of ['pointerup', 'wheel']) tab.canvas.addEventListener(name, () => setTimeout(ask, SETTLE_MS), { passive: true });
    for (const on of [tab.canvas, group.typing]) for (const name of ['pointerdown', 'keydown']) on.addEventListener(name, () => { pressed = Date.now(); }, { passive: true });
    tab.onLink = (url) => { if (Date.now() - pressed < PRESSED_MS) onLink(url); pressed = 0; };

    // On whole pixels of the screen, or every letter would be smeared over two.
    const onPixel = (v) => Math.round(v * (window.devicePixelRatio || 1)) / (window.devicePixelRatio || 1);
    let drawn = '';

    function draw() {
      if (!shown) return;
      const view = framing(space(), shown);
      const { scale, x, y, cut } = view;
      const look = { width: `${shown.w * scale}px`, height: `${shown.h * scale}px`, transform: `translate(${onPixel(-x * scale)}px, ${onPixel(-y * scale)}px)`, clipPath: `inset(${cut.map((side) => `${Math.max(0, side * scale)}px`).join(' ')})` };
      const now = Object.values(look).join();
      if (now !== drawn) { drawn = now; Object.assign(tab.canvas.style, look); }
      pieces.draw(space(), view, shown);
    }

    // Asks for another page size when the chat does not fill the space; true once it does.
    function fit() {
      const want = pageSize(space(), area);
      draw();
      if (Math.abs(want.w - group.page.w) <= 1 && Math.abs(want.h - group.page.h) <= 1) return true;
      if (steps >= MAX_STEPS) return true;
      steps += 1;
      group.page = want;
      pushResize(group, false);
      return false;
    }

    // Each picture comes with its own measures ('drawn'), also one not shown because the page was still changing
    // size ('skipped'). Those asked for in between ('asked') place the picture only when it came without.
    tab.onArea = (next, from) => {
      if (from === 'drawn') placed = !!next;
      if (!next || group.gone) return;
      heard = Date.now();
      if (from === 'drawn' || (from === 'asked' && !placed && tab.loaded)) shown = next;
      const known = !!area?.main;
      area = next;
      if (known !== !!next.main) steps = 0;
      const fits = fit() && Math.abs(next.w - group.page.w) <= 1 && Math.abs(next.h - group.page.h) <= 1;
      onArea(next, fits && tab.loaded);
    };
    group.onError = (code) => { wanted = false; onError(code); };
    group.onLost = () => { if (!wanted) return; area = shown = null; placed = false; tab.going = false; tab.loaded = false; onLost(); };
    wireResize(group, () => { room = null; steps = 0; fit(); });
    observeVisibility(group, host, host);
    const timer = setInterval(ask, ASK_MS);
    group.onRelease = () => { group.gone = true; clearInterval(timer); };

    return {
      focus: () => group.typing.focus({ preventScroll: true }),
      /** A page already on that address is kept, with what was being written in it. */
      go(url) {
        wanted = true;
        if (tab.url === url && tab.opened) { ask(); return; }
        area = shown = null; steps = 0;
        tab.url = url; tab.launchRetries = 0;
        if (tab.opened) { tab.going = true; relaySend({ type: 'navigate', tile: tab.tileId, url }); }
        else if (group.visible) openActive(group);        // else it opens when it comes into view
      },
      signOut() { area = shown = null; steps = 0; relaySend({ type: 'clearData', tile: tab.tileId }); },
      moveTo(where) { where.append(group.stage); room = null; steps = 0; },
    };
  }

  return { embed, pageSize, framing };
};
