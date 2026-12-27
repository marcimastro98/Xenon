'use strict';

// "Aa" on a widget's edit bar: its text and keys larger or smaller, in the space it already has.
// The widget is laid out in a smaller box and drawn larger (DashboardGridTextSize.css), so it
// rearranges as it does in a small tile instead of being cut. Saved in the tile's style (`scale`).
(() => {
  const STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  // They show a page or a screen of their own and aim the pointer into it, with their own zoom.
  const OWN_ZOOM = new Set(['browser', 'secondscreen']);
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 18 8 5l5.5 13M4.4 13.5h7.2"/><circle cx="18" cy="15" r="3"/><path d="M21 12v6"/></svg>';
  // A widget that fills the screen has no size of its own meanwhile (the same list is in the CSS).
  const FULL = '.tww-tile-expanded, .yt-tile-expanded, .cw-expanded, .lyw-staged';
  const GAP = 6;
  // Under this many px of its own a widget's words no longer fit; a Deck only counts out fewer keys.
  const ROOM = [220, 130], DECK_ROOM = [150, 110];
  let panel = null;
  let shut = null;

  const styleOf = (id) => tileStyleForId(getDashboardLayout(), id) || {};
  const scaleOf = (id) => styleOf(id).scale || 1;

  /** The next size up or down, whatever the one it has now. */
  function stepFrom(now, by) {
    const list = by > 0 ? STEPS.filter((s) => s > now + 0.001) : STEPS.filter((s) => s < now - 0.001).reverse();
    return list[0] ?? now;
  }

  const tileOf = (id) => [...document.querySelectorAll('.grid-stack-item[gs-id]')].find((el) => el.getAttribute('gs-id') === id);

  /** Whether the tile is large enough for its widget at this size. */
  function fits(id, scale) {
    const box = tileOf(id)?.querySelector('.grid-stack-item-content');
    if (!box) return true;
    const [w, h] = (window.DashboardInstances?.baseWidgetOf(id) || id) === 'deck' ? DECK_ROOM : ROOM;
    return box.offsetWidth / scale >= w && box.offsetHeight / scale >= h;
  }

  function put(id, scale) {
    const { scale: _was, ...rest } = styleOf(id);
    const style = scale === 1 ? rest : { ...rest, scale };
    setTileStyle(id, window.DashboardInstances.normalizeTileStyle(style));
    // A Deck counts again how many keys fit.
    for (const deck of tileOf(id)?.querySelectorAll('[data-dashboard-widget="deck"]') || []) window.Deck?.render(deck, deck.dataset.dashboardInstance || 'deck');
  }

  function key(text, label, act) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', act);
    return b;
  }

  function open(id, from) {
    const again = panel?.dataset.tile === id;
    shut?.();
    if (again) return;
    panel = document.createElement('div');
    panel.className = 'tsz-panel';
    panel.dataset.tile = id;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', t('tile_text_size'));
    const title = document.createElement('p');
    title.textContent = t('tile_text_size');
    const step = (by) => () => { put(id, stepFrom(scaleOf(id), by)); show(); };
    const less = key('−', t('tile_text_smaller'), step(-1));
    const more = key('+', t('tile_text_larger'), step(1));
    const note = document.createElement('small');
    note.textContent = t('tile_text_no_room');
    const now = key('', '', () => { put(id, 1); show(); });
    now.className = 'tsz-now';
    function show() {
      const scale = scaleOf(id);
      now.textContent = Math.round(scale * 100) + '%';
      now.setAttribute('aria-label', now.textContent + ', ' + t('tile_text_reset'));
      now.title = t('tile_text_reset');
      less.disabled = stepFrom(scale, -1) === scale;
      const next = stepFrom(scale, 1);
      note.hidden = next === scale || fits(id, next);
      more.disabled = next === scale || !note.hidden;
      from.classList.toggle('is-set', scale !== 1);
    }
    panel.append(title, less, now, more, note);
    document.body.append(panel);
    document.body.classList.add('sizing-text');
    show();

    const z = window.XenonPageZoom?.screenPerLayoutPx() || 1;
    const at = from.getBoundingClientRect(), own = panel.getBoundingClientRect();
    // Beside the tile when there is room, so the widget is seen changing; under the button otherwise.
    const tile = tileOf(id).getBoundingClientRect();
    const beside = tile.right + GAP + own.width < innerWidth ? tile.right + GAP : tile.left - GAP - own.width;
    const left = beside > 0 ? beside : Math.min(at.left, innerWidth - own.width - GAP);
    const top = beside > 0 ? at.top : at.bottom + GAP + own.height < innerHeight ? at.bottom + GAP : at.top - own.height - GAP;
    panel.style.left = Math.max(GAP, left) / z + 'px';
    panel.style.top = Math.max(GAP, top) / z + 'px';
    (more.disabled ? less : more).focus({ preventScroll: true });

    const outside = (e) => { if (!panel.contains(e.target) && !from.contains(e.target)) shut(); };
    const onEscape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); from.focus(); } };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', onEscape, true);   // before the dashboard's own Escape, which ends editing
    window.addEventListener('resize', close);
    shut = () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('resize', close);
      panel.remove();
      document.body.classList.remove('sizing-text');
      panel = shut = null;
    };
  }
  const close = () => shut?.();

  /** The button for this tile's edit bar, or null for a widget with a zoom of its own. */
  function button(item) {
    const id = item?.getAttribute('gs-id');
    if (!id || OWN_ZOOM.has(window.DashboardInstances?.baseWidgetOf(id) || id)) return null;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gs-text-size';
    b.title = t('tile_text_size');
    b.setAttribute('aria-label', b.title);
    b.innerHTML = ICON;
    b.classList.toggle('is-set', scaleOf(id) !== 1);
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(id, b); });
    return b;
  }

  /** On the tile: read by DashboardGridTextSize.css. True when it has a size of its own. */
  function paint(el, style) {
    const scale = style?.scale;
    el.toggleAttribute('data-tile-scale', !!scale);
    if (scale) el.style.setProperty('--tile-scale', String(scale));
    else el.style.removeProperty('--tile-scale');
    return !!scale;
  }

  /** How much larger than its own px a node inside a tile is drawn, the page's scale aside. */
  const scaleAt = (node) => {
    const tile = node?.closest?.('.grid-stack-item[data-tile-scale]');
    return (tile && !tile.querySelector(FULL) && parseFloat(tile.style.getPropertyValue('--tile-scale'))) || 1;
  };

  window.TileTextSize = { button, close, paint, scaleAt, stepFrom };
})();
