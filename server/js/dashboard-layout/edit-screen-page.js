'use strict';

// /edit-screen: the dashboard of another screen, edited on this one. The frame has that screen's own size
// and is scaled to fit the window, so tiles, text and page breaks are the ones the other screen shows.
// edit-on-monitor.js opens this page, and inside the frame it turns edit mode on. The size starts as the
// screen it was opened from; the list shows the same dashboard on any other. The layout is one for all of
// them: only how it adapts changes (js/phone/phone-view.js), and a phone has no editor, so it is a preview.
//
// /edit-screen?look, from Settings, Screens (screen-preview.js), only shows it, on the screen looked at last
// in this browser or on the one named (?look=tablet); editing is a key away.
(() => {
  // CSS px, what a page has to lay out in: a tablet or a phone has more real pixels than these.
  const SCREENS = Object.freeze([
    { id: 'edge', key: 'edit_screen_edge', w: 2560, h: 720 },
    { id: 'bar', key: 'edit_screen_bar', w: 1920, h: 480 },
    { id: 'monitor', key: 'edit_screen_monitor', w: 1920, h: 1080 },
    { id: 'tablet', key: 'edit_screen_tablet', w: 1180, h: 820 },
    { id: 'phone', key: 'edit_screen_phone', w: 393, h: 852 },
  ]);
  const OWN = 'own';
  const CUSTOM = 'custom';
  const LAST = 'xenon.screenPreview';   // localStorage: { id, w, h }
  const LEAST = 320;
  const MOST = 8000;
  const SLOW_MS = 25000;   // no edit mode by then: the dashboard did not come up
  const PAGE_ID = /^[\w-]{1,64}$/;

  const byId = (id) => /** @type {any} */ (document.getElementById(id));
  const stage = byId('es-stage');
  const holder = byId('es-screen');
  const frame = byId('es-frame');
  const line = byId('es-line');
  const again = byId('es-again');
  const pick = byId('es-pick');
  const rotate = byId('es-rotate');
  const back = byId('es-back');
  const custom = byId('es-custom');
  const fields = { w: byId('es-w'), h: byId('es-h') };

  const query = new URLSearchParams(location.search);
  const valid = (n) => Number.isInteger(n) && n >= LEAST && n <= MOST;
  const asked = { w: Number(query.get('w')), h: Number(query.get('h')) };
  const look = query.has('look');
  const own = !look && valid(asked.w) && valid(asked.h) ? asked : null;

  let size = own || SCREENS[0];
  let state = 'loading';   // 'loading' | 'editing' | 'done' | 'failed'
  let wrong = false;       // the size typed is one no screen has
  let timer = 0;
  let phone = false;
  let columns = false;  // a narrow tablet: two columns the dashboard fills by itself, nothing to drag
  let resume = false;   // edit mode was on when a phone was chosen: back on with the next screen

  const sizeOf = (id) => (id === OWN ? own : SCREENS.find((s) => s.id === id));

  function fit() {
    const scale = Math.min(stage.clientWidth / size.w, stage.clientHeight / size.h);
    holder.style.width = `${size.w * scale}px`;
    holder.style.height = `${size.h * scale}px`;
    frame.style.transform = `scale(${scale})`;
  }

  function resize(next) {
    size = { w: next.w, h: next.h };
    frame.style.width = `${size.w}px`;
    frame.style.height = `${size.h}px`;
    fields.w.value = String(size.w);
    fields.h.value = String(size.h);
    for (const o of pick.options) {
      const at = o.selected ? size : sizeOf(o.value);
      if (o.value !== CUSTOM) o.textContent = `${o.dataset.name} (${at.w} × ${at.h})`;
    }
    fit();
  }

  /** The screen to look at first: the one in the address, or the last one chosen here. */
  function firstLook() {
    const named = SCREENS.find((s) => s.id === query.get('look'));
    if (named) return named;
    try {
      const last = JSON.parse(localStorage.getItem(LAST) || 'null');
      return valid(last?.w) && valid(last?.h) ? last : null;
    } catch { return null; }   // no storage, or not what was written there
  }

  function keepLook() {
    try { localStorage.setItem(LAST, JSON.stringify({ id: pick.value, w: size.w, h: size.h })); } catch { /* no storage: the next look starts from the first screen */ }
  }

  function lineKey() {
    if (wrong) return 'edit_screen_bad_size';
    if (state === 'failed') return 'edit_screen_failed';
    if (phone) return 'edit_screen_phone_note';
    if (state === 'editing' && columns) return 'edit_screen_columns_note';
    if (state === 'editing') return look ? 'edit_screen_look_on' : 'edit_screen_on';
    if (state === 'done') return look ? 'edit_screen_look' : 'edit_screen_done';
    return 'edit_screen_loading';
  }

  function show() {
    line.textContent = t(lineKey());
    line.classList.toggle('is-wrong', wrong || state === 'failed');
    holder.hidden = state === 'failed';   // a browser's own error page, white
    again.textContent = t(state === 'failed' ? 'edit_screen_retry' : 'layout_customize');
    again.hidden = state !== 'failed' && (state !== 'done' || phone);
    for (const f of [fields.w, fields.h]) f.setAttribute('aria-invalid', String(wrong && !valid(Number(f.value))));
  }

  function turn(next) {
    clearTimeout(timer);
    state = next;
    show();
  }

  function load() {
    turn('loading');
    timer = setTimeout(() => turn('failed'), SLOW_MS);
    frame.src = '/';
  }

  const edit = () => frame.contentWindow.EditDashboard.open();

  /** How the dashboard laid itself out for the size it was given: a phone's list, two columns, the grid. */
  function layoutChanged() {
    const look = frame.contentDocument.documentElement.classList;
    const wasPhone = phone;
    phone = look.contains('is-phone');
    columns = look.contains('is-stacked') && !phone;
    if (phone && !wasPhone) {
      resume = state === 'editing';
      if (resume) frame.contentWindow.setDashboardLayoutEditMode(false);
    } else if (!phone && resume) {
      resume = false;
      edit();
    }
    show();
  }

  function option(value, label) {
    const o = document.createElement('option');
    o.value = value;
    o.dataset.name = label;
    o.textContent = label;
    pick.append(o);
  }

  function words() {
    document.documentElement.lang = lang;
    document.title = `${t('layout_customize')} - Xenon`;
    rotate.textContent = t('edit_screen_rotate');
    back.textContent = t('bit_back');
    back.hidden = !look;
    byId('es-pick-name').textContent = t('edit_screen_pick');
    byId('es-w-name').textContent = t('edit_screen_width');
    byId('es-h-name').textContent = t('edit_screen_height');
    if (own) option(OWN, t('edit_screen_own'));
    for (const s of SCREENS) if (s.w !== own?.w || s.h !== own?.h) option(s.id, t(s.key));
    option(CUSTOM, t('edit_screen_custom'));
  }

  function choose(next) {
    wrong = false;
    resize(next);
    if (look) keepLook();
    show();
  }

  pick.addEventListener('change', () => {
    custom.hidden = pick.value !== CUSTOM;
    choose(sizeOf(pick.value) || size);
    if (!custom.hidden) fields.w.focus();
  });
  rotate.addEventListener('click', () => choose({ w: size.h, h: size.w }));
  custom.addEventListener('change', () => {
    const next = { w: Number(fields.w.value), h: Number(fields.h.value) };
    if (valid(next.w) && valid(next.h)) { choose(next); return; }
    wrong = true;
    show();
  });
  again.addEventListener('click', () => {
    if (state === 'failed') { load(); return; }
    edit();
    frame.focus();   // this key goes away
  });
  frame.addEventListener('xenon-editing', (e) => {
    if (e.detail === true) turn('editing');
    else if (look || state === 'editing') turn('done');
  });
  frame.addEventListener('load', () => {
    const root = frame.contentDocument?.documentElement;
    if (!root || !frame.contentWindow.EditDashboard) { turn('failed'); return; }
    new MutationObserver(layoutChanged).observe(root, { attributes: true, attributeFilter: ['class'] });
    layoutChanged();
  });

  const page = query.get('page') || '';
  if (PAGE_ID.test(page)) frame.dataset.page = page;
  if (look) frame.dataset.look = '1';
  words();
  const first = look && firstLook();
  if (first) {
    pick.value = first.id;
    if (pick.selectedIndex < 0) pick.value = CUSTOM;
    custom.hidden = pick.value !== CUSTOM;
    size = first;
  }
  resize(size);
  new ResizeObserver(fit).observe(stage);
  load();
})();
