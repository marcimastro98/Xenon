'use strict';

// The bar panel of Layout mode: "Customize bar" in the Layout dock opens a side
// sheet with the parts of Settings → Top bar a person reaches for while looking
// at the bar: where the clock is and how large, the buttons (order, place, hidden,
// each one's icon, label and colours), what the bar shows, the ready-made looks
// and, in Minimal and None, the side rails. The
// controls are the Settings page's own (js/topbar-look-settings/topbar-look-settings.js,
// renderTopbarActionsEditor in settings/topbar-editors.js), so both places write the same keys
// and repaint together. Everything else stays one tap away under "All options".
// Listeners are added on open and removed on close; leaving Layout mode closes it.
(function () {
  let panel = null;
  let onKey = null;
  let from = null;

  function text(tag, key, cls) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.setAttribute('data-i18n', key);
    el.textContent = t(key);
    return el;
  }

  // One part of the bar, folded to its name: the panel opens as a short list of what can be
  // changed, and one part is open at a time (`name`).
  function section(titleKey, hintKey, ...body) {
    const box = document.createElement('details');
    box.className = 'tbp-sec';
    box.name = 'tbp-sec';
    const inside = document.createElement('div');
    inside.className = 'tbp-sec-body';
    if (hintKey) inside.append(text('p', hintKey, 'settings-hint'));
    inside.append(...body);
    box.append(text('summary', titleKey, 'tbp-sec-title'), inside);
    // One that does not fit below its name, or whose name was scrolled past, starts at the top.
    box.addEventListener('toggle', () => {
      const sheet = box.parentElement;
      if (!box.open || !sheet) return;
      const top = box.offsetTop - sheet.offsetTop;
      if (top < sheet.scrollTop || top + box.offsetHeight > sheet.scrollTop + sheet.clientHeight) sheet.scrollTop = top;
    });
    return box;
  }

  function closeIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M18 6 6 18M6 6l12 12');
    svg.append(path);
    return svg;
  }

  // Rails exist in Minimal and None, never on a phone (one stacked column).
  function hasRails() {
    if (document.documentElement.classList.contains('is-stacked')) return false;
    const layout = typeof getDashboardLayout === 'function' ? getDashboardLayout() : null;
    return (layout && layout.topbarHidden === true) || hubSettings.topbarStyle === 'minimal';
  }

  function rowsBox() {
    const rows = document.createElement('div');
    rows.className = 'tbp-rows';
    return rows;
  }

  // Where the Minimal capsule stands. This and the clock's sizes have the Settings page's own
  // classes and writers, so either place repaints the other.
  function alignRow() {
    const seg = document.createElement('div');
    seg.className = 'settings-segmented tbp-seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', t('settings_topbar_align'));
    for (const [align, key] of [['left', 'settings_topbar_align_left'], ['center', 'settings_topbar_align_center'], ['right', 'settings_topbar_align_right']]) {
      const b = text('button', key, 'settings-topbar-align settings-segment-btn');
      b.type = 'button';
      b.dataset.topbarAlign = align;
      b.addEventListener('click', () => updateTopbarAlign(align));
      seg.append(b);
    }
    const row = document.createElement('div');
    row.className = 'settings-row';
    row.append(text('span', 'settings_topbar_align', 'settings-label-line'), seg);
    return row;
  }

  // Whether the rails hide by themselves, over the rows that say how and after how long.
  function autoHideRow() {
    const row = document.createElement('label');
    row.className = 'settings-toggle-row full';
    const input = document.createElement('input');
    Object.assign(input, { className: 'settings-check', type: 'checkbox', checked: hubSettings.topbarRailsAutoHide !== false });
    input.addEventListener('change', () => updateTopbarRailsAutoHide(input.checked));
    const line = document.createElement('span');
    line.className = 'settings-label-line';
    line.append(text('span', 'settings_topbar_autohide'), text('span', 'settings_topbar_autohide_hint', 'settings-hint'));
    row.append(input, line);
    return row;
  }

  function clockRows() {
    const rows = rowsBox();
    for (const [key, label] of [['clockScale', 'settings_clock_scale'], ['clockDateScale', 'settings_clock_date_scale']]) {
      const row = document.createElement('label');
      row.className = 'settings-row';
      const line = document.createElement('span');
      line.className = 'settings-label-line';
      const value = document.createElement('span');
      value.className = 'settings-value';
      const range = document.createElement('input');
      Object.assign(range, { className: 'settings-range', type: 'range', min: '0.8', max: '2', step: '0.05', value: String(hubSettings[key]) });
      const say = () => { value.textContent = Math.round(range.value * 100) + '%'; };
      range.addEventListener('input', () => { say(); updateSettingsRange(key, range.value); });
      say();
      line.append(text('span', label), value);
      row.append(line, range);
      rows.append(row);
    }
    return rows;
  }

  function list(id) {
    const el = document.createElement('div');
    el.id = id;
    el.className = 'island-edit-list tbp-list';
    return el;
  }

  // In the bar's panel, too narrow for a chooser on every row, a button's place is read under its
  // name and changed among its options: the name opens them too.
  function placedName(name, side) {
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'island-edit-name';
    const place = document.createElement('span');
    place.className = 'settings-hint';
    place.textContent = side.querySelector('.active')?.textContent || '';
    label.append(name, place);
    return label;
  }

  function withPlace(options, side) {
    const sub = options || document.createElement('div');
    if (!options) sub.className = 'island-edit-sub tbo-panel';
    const row = document.createElement('div');
    row.className = 'tbo-row';
    const label = document.createElement('span');
    label.className = 'settings-label-line';
    label.textContent = t('tbl_rail_align');
    // Drawn as every other choice of the panel.
    side.className = 'settings-segmented';
    side.querySelectorAll('button').forEach((b) => { b.classList.replace('island-edit-side-btn', 'settings-segment-btn'); });
    row.append(label, side);
    sub.prepend(row);
    return sub;
  }

  function build() {
    const root = document.createElement('aside');
    root.className = 'tbp';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', t('settings_cat_island'));

    const head = document.createElement('div');
    head.className = 'tbp-head';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'tbp-close';
    close.setAttribute('aria-label', t('tbp_close'));
    close.title = t('tbp_close');
    close.append(closeIcon());
    close.addEventListener('click', closePanel);
    head.append(text('h2', 'settings_cat_island', 'tbp-title'), close);

    const body = document.createElement('div');
    body.className = 'tbp-body';
    const bar = getDashboardLayout().topbarHidden !== true;
    body.append(section('topbar_btn_head', 'topbar_btn_hint', list('tbp-actions-editor')));
    if (bar) body.append(section('topbar_island_head', 'topbar_island_hint_v2', list('tbp-island-editor')));
    const presets = document.createElement('div');
    presets.className = 'tbl-presets tbp-presets';
    const look = section('tbl_look_title', 'tbl_look_hint', presets);
    if (bar && hubSettings.topbarStyle === 'minimal') presets.before(alignRow());
    let rails = null;
    if (hasRails()) {
      rails = { place: rowsBox(), hide: rowsBox() };
      body.append(section('tbl_rails_title', 'tbl_rails_hint', rails.place, autoHideRow(), rails.hide));
    }
    if (bar) body.append(section('settings_clock', '', clockRows()));
    body.append(look);

    const foot = document.createElement('div');
    foot.className = 'tbp-foot';
    const all = text('button', 'tbp_all', 'settings-btn');
    all.type = 'button';
    all.addEventListener('click', () => {
      closePanel();
      if (typeof setDashboardLayoutEditMode === 'function') setDashboardLayoutEditMode(false);
      openSettings('island');
    });
    foot.append(all);

    root.append(head, body, foot);
    return { root, presets, rails };
  }

  function open() {
    if (panel) return;
    const built = build();
    panel = built.root;
    document.body.append(panel);
    window.TopbarLookSettings.mountInto(built.presets, 'presets');
    if (built.rails) {
      window.TopbarLookSettings.mountInto(built.rails.place, 'rails-place');
      window.TopbarLookSettings.mountInto(built.rails.hide, 'rails-hide');
    }
    syncTopbarClockControls();
    // Before the dashboard's own Escape, which ends editing.
    onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePanel(); } };
    window.addEventListener('keydown', onKey, true);
    from = document.activeElement;
    // Under the bar it changes, wherever on the screen's edge that stands.
    const pill = hubSettings.topbarStyle === 'minimal' && document.getElementById('topbar-mini');
    const z = window.XenonPageZoom?.screenPerLayoutPx() || 1;
    if (pill?.offsetHeight) panel.style.setProperty('--tbp-top', Math.round(pill.getBoundingClientRect().bottom / z + 8) + 'px');
    panel.querySelector('.tbp-close').focus({ preventScroll: true });
  }

  function closePanel() {
    if (!panel) return;
    window.removeEventListener('keydown', onKey, true);
    onKey = null;
    panel.remove();
    panel = null;
    if (from?.isConnected) from.focus({ preventScroll: true });
    from = null;
  }

  window.TopbarLayoutPanel = { open, close: closePanel, isOpen: () => !!panel, placedName, withPlace };
})();
