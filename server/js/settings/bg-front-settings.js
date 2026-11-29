'use strict';

// Settings → Animated background (code): the two rows of the front layer
// (js/look/bg-front.js), "Effects over the widgets" and their strength. They are
// built here, under the heavy-background guard row, because index.html only
// shrinks. Shown only when the current background has a drawFront(): the rows
// say what is true for the background on screen. A device choice (`bgFront`),
// never part of the background, so it never travels in a share code.
(() => {
  const tr = (key, fallback) => {
    const v = typeof window.t === 'function' ? window.t(key) : key;
    return v && v !== key ? v : fallback;
  };

  function labelLine(key, fallback, hintKey, hintFallback) {
    const line = document.createElement('span');
    line.className = 'settings-label-line';
    const title = document.createElement('span');
    title.dataset.i18n = key;
    title.textContent = tr(key, fallback);
    line.append(title);
    if (hintKey) {
      const hint = document.createElement('span');
      hint.className = 'settings-hint';
      hint.dataset.i18n = hintKey;
      hint.textContent = tr(hintKey, hintFallback);
      line.append(hint);
    }
    return line;
  }

  function buildRows() {
    const toggle = document.createElement('label');
    toggle.className = 'settings-toggle-row full';
    toggle.id = 'settings-bgfront-row';
    toggle.dataset.searchKw = 'settings_bg_front_kw';
    toggle.hidden = true;
    const check = document.createElement('input');
    check.className = 'settings-check';
    check.type = 'checkbox';
    check.id = 'settings-bgfront-enabled';
    toggle.append(check, labelLine('settings_bg_front', 'Effects over the widgets',
      'settings_bg_front_hint', 'This background also draws in front of the widgets. Touches still reach them.'));

    const strength = document.createElement('label');
    strength.className = 'settings-row full';
    strength.id = 'settings-bgfront-opacity-row';
    strength.hidden = true;
    const range = document.createElement('input');
    range.className = 'settings-range';
    range.type = 'range';
    range.id = 'settings-bgfront-opacity';
    range.min = String(window.BgFront ? BgFront.OPACITY_MIN : 20);
    range.max = String(window.BgFront ? BgFront.OPACITY_MAX : 100);
    range.step = '5';
    strength.append(labelLine('settings_bg_front_opacity', 'Strength of the effects'), range);
    return { toggle, check, strength, range };
  }

  function save(patch) {
    const current = window.BgFront ? BgFront.normalizeBgFront(hubSettings.bgFront) : { on: true, opacity: 100 };
    hubSettings = normalizeSettings({ ...hubSettings, bgFront: { ...current, ...patch } });
    saveHubSettings();
    applyHubSettings();
    sync();
  }

  // The ready-made background that shows the front layer, next to the other templates.
  function addRainTemplate() {
    const gallery = document.querySelector('.settings-bgcode-gallery');
    if (!gallery || gallery.querySelector('[data-bgtpl="rain"]')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-bgtpl';
    button.dataset.bgtpl = 'rain';
    button.dataset.i18n = 'settings_bg_code_tpl_rain';
    button.textContent = tr('settings_bg_code_tpl_rain', 'Rain');
    button.addEventListener('click', () => applyBgCustomTemplate('rain'));
    gallery.append(button);
  }

  let rows = null;
  function mount() {
    addRainTemplate();
    const guard = document.getElementById('settings-bgguard-enabled');
    const anchor = guard?.closest('label');
    if (!anchor || rows) return;
    rows = buildRows();
    anchor.after(rows.toggle, rows.strength);
    rows.check.addEventListener('change', () => save({ on: rows.check.checked }));
    // Live while dragging, saved once on release.
    rows.range.addEventListener('input', () => {
      document.getElementById('custom-bg-front')?.style.setProperty('--bg-front-opacity', String(rows.range.value / 100));
    });
    rows.range.addEventListener('change', () => save({ opacity: Number(rows.range.value) }));
  }

  // Called by syncBgFxControls (background-effects.js) whenever the section refreshes.
  function sync() {
    if (!rows || typeof hubSettings === 'undefined' || !window.BgFront || !window.CustomBg) return;
    const bg = hubSettings.bgCustom && typeof hubSettings.bgCustom === 'object' ? hubSettings.bgCustom : {};
    const has = !!bg.enabled && CustomBg.hasFront(bg.code);
    const prefs = BgFront.normalizeBgFront(hubSettings.bgFront);
    rows.toggle.hidden = !has;
    rows.strength.hidden = !has || !prefs.on;
    rows.check.checked = prefs.on;
    if (document.activeElement !== rows.range) rows.range.value = String(prefs.opacity);
  }

  mount();
  window.BgFrontSettings = { sync };
})();
