'use strict';

// Settings → General → Dashboard: "Starter layouts". The first run's five layouts
// (packages/core/src/starter-presets.js) for somebody who already has their dashboard: one tap
// and the layout comes as a new page, with a card to keep it or take it back
// (js/starter-presets/starter-page.js). Built here because index.html only shrinks, and only
// when Settings first open: the table is not every page's business. Not in the Xenon menu's
// window, which has no dashboard to add a page to, and not on a paired device, which cannot ask
// what this PC's apps say (/api/starter/facts).
(() => {
  const ROW_ID = 'settings-starter-layouts-row';

  const tr = (key, fallback) => {
    const said = typeof window.t === 'function' ? window.t(key) : key;
    return said && said !== key ? said : fallback;
  };

  function words(key, fallback, className) {
    const node = document.createElement('span');
    if (className) node.className = className;
    node.dataset.i18n = key;
    node.textContent = tr(key, fallback);
    return node;
  }

  // One layout at a time: the keys wait while a page is on its way.
  async function add(id, keys) {
    for (const key of keys) key.disabled = true;
    const res = await window.StarterPage.add(id, closeSettings);
    for (const key of keys) key.disabled = false;
    if (!res.ok) setSettingsStatus(res.key, 'error');
  }

  function build(list) {
    const row = document.createElement('div');
    row.className = 'settings-row full';
    row.id = ROW_ID;
    row.dataset.searchKw = 'settings_starter_layouts_kw';
    const label = document.createElement('span');
    label.className = 'settings-label-line';
    label.append(words('settings_starter_layouts', 'Starter layouts'),
      words('settings_starter_layouts_hint', 'Adds a new page set up for it. Your pages stay as they are.', 'settings-hint'));
    const group = document.createElement('div');
    group.className = 'settings-starter-keys';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', tr('settings_starter_layouts', 'Starter layouts'));
    const keys = list.map(({ id, name }) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = 'settings-btn';
      key.dataset.starter = id;
      key.textContent = name;   // a product name: the same in every language
      key.addEventListener('click', () => add(id, keys));
      return key;
    });
    group.append(...keys);
    row.append(label, group);
    return row;
  }

  async function mount() {
    const card = document.querySelector('#settings-overlay [data-dash-card]');
    if (!card || !window.StarterPage) return;
    const list = await window.StarterPage.names();
    if (list.length && !document.getElementById(ROW_ID)) card.append(build(list));
  }

  const overlay = document.getElementById('settings-overlay');
  if (!overlay || window.__xenonRemote || (typeof isSheetPage === 'function' && isSheetPage())) return;
  const opened = new MutationObserver(() => {
    if (overlay.hidden) return;
    opened.disconnect();
    mount();
  });
  opened.observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
})();
