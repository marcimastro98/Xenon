// Import an iCUE widget: pick one of the widgets iCUE has on this PC, or a `.icuewidget` file, see
// what of it will not work in Xenon, and install it. The engine converts (server/icue-import/);
// this window only shows the list and the review, then installs through /sdk/install like every
// widget package (validated there again, recorded as an import, no permission granted). Text
// from a widget (name, author, plugin names) goes in as text.
'use strict';

(() => {
  const t = (k, fb) => {
    const v = (typeof window.t === 'function') ? window.t(k) : k;
    return (v === k && fb != null) ? fb : v;
  };
  const el = makeEl; // shared DOM factory from utils.js
  const ZIP_MAX = 8 * 1024 * 1024;
  // A file the page would load; a licence or a readme left out changes nothing on screen.
  const LOADED_RE = /\.(m?js|css|html?|json|ttf|otf|woff2?|png|jpe?g|gif|webp|svg)$/i;

  // What a plugin of iCUE gives a widget, as the person would say it.
  // The iCUE plugins Xenon has no stand-in for (icue-import/convert.js PLUGINS has the rest).
  const PLUGIN_NAMES = {
    streamdeck: ['icue_import_plugin_streamdeck', 'Stream Deck keys'],
    deviceaction: ['icue_import_plugin_device', 'The dials and keys of a Corsair device'],
  };
  // Why one never will: iCUE pairs with the Stream Deck app privately, with no door for other apps.
  const NEVER = {
    streamdeck: ['icue_import_never_streamdeck', 'Stream Deck keys: only iCUE can pair with the Stream Deck app. Xenon\'s Deck, or Elgato\'s Virtual Stream Deck window, gives you keys on this screen.'],
  };
  const ERRORS = {
    bad_zip: ['icue_import_err_zip', 'This file is not an iCUE widget.'],
    bad_manifest: ['icue_import_err_manifest', 'This widget has no readable manifest.json.'],
    missing_entry: ['icue_import_err_entry', 'This widget has no index.html.'],
    too_large: ['icue_import_err_large', 'This widget is too big to import.'],
    too_many_files: ['icue_import_err_large', 'This widget is too big to import.'],
    not_installable: ['icue_import_err_install', 'This widget cannot be installed in Xenon yet.'],
    not_found: ['icue_import_err_gone', 'iCUE no longer has this widget.'],
  };

  function toast(type, title, message) {
    if (window.XenonToast) window.XenonToast.show({ type, title, message: message || '' });
  }

  function errorText(code) {
    const [k, fb] = ERRORS[code] || ['icue_import_err_generic', 'The widget could not be imported.'];
    return t(k, fb);
  }

  async function post(path, body) {
    const res = await fetch(SERVER + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : { ok: false, error: data.error || 'server' };
  }

  function pluginName(entry) {
    const m = /^widgetbuilder\.([a-z]+)/.exec(String(entry));
    const key = m ? m[1] : String(entry);
    const known = PLUGIN_NAMES[key];
    return known ? t(known[0], known[1]) : key;
  }

  const neverOf = (entry) => NEVER[/^widgetbuilder\.([a-z]+)/.exec(String(entry))?.[1]];

  // One line each for what will not work, in the order it matters to the person.
  function missingLines(report) {
    const lines = report.plugins.map((p) => {
      const never = neverOf(p);
      return never ? t(never[0], never[1]) : t('icue_import_missing_plugin', '{name}: not in Xenon yet').replace('{name}', pluginName(p));
    });
    if (report.settings.length === 1) lines.push(t('icue_import_missing_setting_one', 'One setting stays at its default'));
    else if (report.settings.length) {
      lines.push(t('icue_import_missing_settings', '{n} settings stay at their default')
        .replace('{n}', String(report.settings.length)));
    }
    const files = report.skipped.filter((f) => LOADED_RE.test(f)).length + report.outside.length;
    if (files) lines.push(t('icue_import_missing_files', '{n} of its files cannot load in Xenon').replace('{n}', String(files)));
    if (report.handlers > 0) lines.push(t('icue_import_missing_handlers', 'Some of its buttons may not respond to a tap'));
    if (report.fonts.length) lines.push(t('icue_import_missing_fonts', 'Some text uses a similar font'));
    if (report.frame) lines.push(t('icue_import_missing_frame', 'It shows another page inside, and that part stays empty: widgets in Xenon cannot do it'));
    if ((report.network || []).length) lines.push(t('icue_import_missing_network', 'Some addresses it asks for cannot be reached from Xenon'));
    return lines;
  }

  function usesLine(res) {
    const uses = [];
    if ((res.streams || []).includes('sensors')) uses.push(t('icue_import_uses_sensors', 'your sensors'));
    if ((res.streams || []).includes('media')) uses.push(t('icue_import_uses_media', 'what is playing'));
    if ((res.streams || []).includes('weather')) uses.push(t('icue_import_uses_place', 'where your PC is'));
    if ((res.hosts || []).length) uses.push(t('icue_import_uses_net', 'data from {hosts}').replace('{hosts}', res.hosts.join(', ')));
    if ((res.files || []).length) uses.push(t('icue_import_uses_files', 'what is in {files} on this PC').replace('{files}', res.files.map(window.CustomWidgetFileRelay.label).join(', ')));
    return uses.length ? t('icue_import_uses', 'It shows {what}.').replace('{what}', uses.join(', ')) : '';
  }

  // The tile this widget is already on, from the dashboard's assignments ('custom' is the base tile).
  function placedTile(id) {
    const assign = (typeof hubSettings === 'object' && hubSettings && hubSettings.sdkWidgets && hubSettings.sdkWidgets.assign) || {};
    const key = Object.keys(assign).find((k) => assign[k] === id);
    if (!key) return null;
    return key === 'custom'
      ? document.querySelector('[data-dashboard-widget="custom"]:not([data-dashboard-instance])')
      : document.querySelector(`[data-dashboard-instance="${CSS.escape(key)}"]`);
  }

  // A new widget goes where any installed one goes. One imported again is already on a page: the
  // person is taken to it, and asked there for the approval the new code needs.
  async function putOnScreen(id) {
    const CW = window.CustomWidget;
    if (CW && typeof CW.refreshPackages === 'function') await CW.refreshPackages();
    const pkg = CW && typeof CW.cachedPackages === 'function' ? CW.cachedPackages().find((p) => p && p.id === id) : null;
    const done = () => toast('success', t('icue_import_done', 'Widget installed'),
      t('icue_import_done_msg', 'Add it from + in Layout mode, under Custom widget.'));
    const tile = pkg && placedTile(id);
    if (tile) {
      if (window.DashboardPager) window.DashboardPager.goToPageOf(tile);
      toast('success', t('widget_autoupdate_toast_one', '{name} updated').replace('{name}', String(pkg.name)));
      if (!CW.packageGranted(pkg)) CW.requestGrant(pkg, () => {});
      return;
    }
    if (pkg && window.PlaceInstalled) window.PlaceInstalled.useInstalled([pkg], { single: true }, done);
    else done();
  }

  async function install(res, replace, go, close) {
    go.disabled = true;
    go.textContent = t('preset_bundle_installing', 'Installing…');
    const out = await post('/sdk/install', Object.assign({}, res.payload, { origin: 'import', replace }));
    close();
    if (!out.ok) { toast('error', errorText(out.error)); return; }
    if (out.replaced && window.CustomWidget && typeof window.CustomWidget.forgetGrant === 'function') {
      window.CustomWidget.forgetGrant(res.id);
    }
    await putOnScreen(res.id);
  }

  async function review(res) {
    const check = await post('/sdk/install', Object.assign({}, res.payload, { origin: 'import', dryRun: true }));
    if (!check.ok) { toast('error', errorText(check.error)); return; }
    const { body, close } = window.PresetShare.buildModal(t('icue_import_review_title', 'Import from iCUE'));
    const what = el('div', 'preset-modal-what');
    what.append(el('span', 'preset-modal-kind', t('icue_import_kind', 'iCUE widget')), el('span', 'preset-modal-whatname', String(res.name)));
    body.appendChild(what);
    const by = res.author ? t('icue_import_by', 'By {name}.').replace('{name}', String(res.author)) : '';
    if (window.IcuePage.urlOf(res)) { window.IcuePage.review(res, { body, close, by, installed: check.replaces === true }); return; }
    const facts = [by, usesLine(res)].filter(Boolean);
    if (facts.length) body.appendChild(el('p', 'preset-modal-desc', facts.join(' ')));

    // A widget built around something Xenon can never reach (Stream Deck keys) would install as an
    // empty frame: say why, and only that, and offer nothing to install.
    const cannot = res.report.plugins.some(neverOf);
    const lines = cannot ? res.report.plugins.map(neverOf).filter(Boolean).map((n) => t(n[0], n[1])) : missingLines(res.report);
    if (lines.length) {
      const box = el('div', 'preset-deck-acts');
      box.appendChild(el('div', 'icue-imp-missing-title', cannot
        ? t('icue_import_cannot_title', 'This widget cannot work in Xenon') : t('icue_import_missing_title', 'What will not work yet')));
      for (const line of lines) box.appendChild(el('div', 'preset-deck-act', line));
      body.appendChild(box);
    } else {
      body.appendChild(el('p', 'preset-modal-desc icue-imp-allgood', t('icue_import_all_good', 'Everything it uses works in Xenon.')));
    }
    if (check.replaces) {
      body.appendChild(el('p', 'preset-modal-desc preset-deck-caution',
        t('icue_import_replaces', 'It replaces {name}, which is already installed.').replace('{name}', String(check.existingName || res.name))));
    }
    if (!cannot) body.appendChild(el('p', 'preset-modal-desc icue-imp-note', t('icue_import_note',
      'The code stays its author\'s: it is installed on this PC only and cannot be shared from Xenon. It runs in the widget sandbox and asks before it sees any data.')));

    const row = el('div', 'preset-modal-actions');
    const cancel = el('button', cannot ? 'settings-btn primary' : 'settings-btn', cannot ? t('close', 'Close') : t('preset_cancel', 'Cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    if (cannot) { row.append(cancel); body.appendChild(row); cancel.focus(); return; }
    const go = el('button', 'settings-btn primary', t('icue_import_install', 'Install'));
    go.type = 'button';
    go.addEventListener('click', () => install(res, check.replaces === true, go, close));
    row.append(cancel, go);
    body.appendChild(row);
    go.focus();
  }

  async function convert(body, busy, closeList) {
    const label = busy.textContent;
    busy.disabled = true;
    busy.textContent = t('icue_import_reading', 'Reading…');
    const res = await post('/sdk/icue/convert', body).catch(() => ({ ok: false, error: 'server' }));
    busy.disabled = false;
    busy.textContent = label;
    if (!res.ok) { toast('error', errorText(res.error)); return; }
    closeList();
    await review(res);
  }

  function widgetRow(w, closeList) {
    const row = el('div', 'preset-check-row is-static icue-imp-row');
    const icon = el('span', 'icue-imp-icon');
    if (/^data:image\/(svg\+xml|png|jpeg|webp);base64,/.test(w.icon)) {
      const img = el('img');
      img.src = w.icon;
      img.alt = '';
      icon.appendChild(img);
    }
    const main = el('span', 'preset-check-main');
    main.append(el('span', 'preset-check-name', String(w.name)));
    if (w.author) main.append(el('span', 'preset-check-meta', String(w.author)));
    const btn = el('button', 'settings-btn preset-check-action', t('icue_import_btn', 'Import'));
    btn.type = 'button';
    btn.setAttribute('aria-label', t('icue_import_btn_named', 'Import {name}').replace('{name}', String(w.name)));
    btn.addEventListener('click', () => convert({ id: w.id }, btn, closeList));
    row.append(icon, main, btn);
    return row;
  }

  function fillList(host, widgets, closeList) {
    host.replaceChildren();
    if (!widgets.length) {
      host.appendChild(el('p', 'preset-modal-desc', t('icue_import_none', 'iCUE has no widgets on this PC. You can still pick a .icuewidget file.')));
      return;
    }
    const groups = [['yours', t('icue_import_group_yours', 'Added to iCUE')], ['builtin', t('icue_import_group_builtin', 'Shipped with iCUE')]];
    const list = el('div', 'preset-check-list');
    for (const [kind, title] of groups) {
      const items = widgets.filter((w) => w.kind === kind);
      if (!items.length) continue;
      list.appendChild(el('div', 'preset-check-group', title));
      for (const w of items) list.appendChild(widgetRow(w, closeList));
    }
    host.appendChild(list);
  }

  function filePicker(closeList) {
    const input = el('input');
    input.type = 'file';
    input.accept = '.icuewidget,.zip';
    input.hidden = true;
    const btn = el('button', 'settings-btn primary', t('icue_import_pick', 'Choose a .icuewidget file…'));
    btn.type = 'button';
    btn.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      if (file.size > ZIP_MAX) { toast('error', errorText('too_large')); return; }
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      await convert({ zip: btoa(bin) }, btn, closeList);
    });
    return { btn, input };
  }

  async function open() {
    if (!window.PresetShare || typeof window.PresetShare.buildModal !== 'function') return;
    const { body, close } = window.PresetShare.buildModal(t('icue_import_title', 'Import an iCUE widget'));
    body.appendChild(el('p', 'preset-modal-desc', t('icue_import_lead',
      'Pick a widget you have in iCUE, or a .icuewidget file. Before installing you see what of it works in Xenon.')));
    const host = el('div', 'icue-imp-list');
    host.appendChild(el('div', 'cgal-status', t('icue_import_loading', 'Looking for iCUE widgets…')));
    body.appendChild(host);
    const row = el('div', 'preset-modal-actions');
    const pick = filePicker(close);
    const cancel = el('button', 'settings-btn', t('preset_cancel', 'Cancel'));
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    row.append(pick.input, cancel, pick.btn);
    body.appendChild(row);
    try {
      const res = await fetch(SERVER + '/sdk/icue/widgets');
      const data = await res.json();
      if (!host.isConnected) return;
      if (!res.ok || !data.ok) throw new Error(data.error || 'list_failed');
      fillList(host, data.widgets || [], close);
    } catch {
      if (host.isConnected) host.replaceChildren(el('p', 'preset-modal-desc', t('icue_import_list_failed', 'Could not read the iCUE widgets of this PC. You can still pick a .icuewidget file.')));
    }
  }

  // The settings key (index.html) opens it; Bit and other surfaces can call open() too.
  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest('[data-action="icue-import"]') : null;
    if (target) open();
  });

  window.IcueImport = { open };
})();
