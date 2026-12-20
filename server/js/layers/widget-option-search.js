// The two option controls typed with suggestions (widget-option-fields.js hands them its row maker):
// a time zone from this engine's list, and a place searched by name on the server
// (server/widget-options/places.js). Empty is the PC's own zone or place.
(() => {
  'use strict';

  const t = (k, fb) => {
    const v = typeof window.t === 'function' ? window.t(k) : k;
    return v === k && fb != null ? fb : v;
  };
  const el = makeEl;

  // ── A time zone: typed with suggestions; empty is the PC's own ─────────────
  const ZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const isZone = (v) => { try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; } };
  let zoneList = null;
  function zoneDatalist() {
    if (!zoneList) {
      zoneList = el('datalist');
      zoneList.id = 'wopt-zones';
      for (const z of ZONES) { const o = el('option'); o.value = z; zoneList.append(o); }
      document.body.append(zoneList);
    }
    return zoneList.id;
  }

  function timezoneField(line, name, o, values, change) {
    const input = el('input', 'settings-text-input inst-opt-text');
    input.type = 'text';
    input.maxLength = 64;
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('list', zoneDatalist());
    input.setAttribute('aria-label', name);
    // Empty is the PC's own zone, shown greyed; the full words in the tooltip.
    input.placeholder = Intl.DateTimeFormat().resolvedOptions().timeZone;
    input.title = t('wopt_tz_auto', "This PC's time zone");
    input.value = values[o.id];
    input.addEventListener('change', () => {
      const v = input.value.trim();
      if (v && !isZone(v)) { input.classList.add('invalid'); return; }
      input.classList.remove('invalid');
      const before = values[o.id];
      values[o.id] = v;
      input.value = v;
      change(o.id, v, () => { values[o.id] = before; input.value = before; });
    });
    return line(name, input);
  }

  // ── A place: searched by name (server/widget-options/places.js); empty is where the PC is ──
  const PLACE_NAME = (v) => (typeof v === 'string' && v.split(';').length >= 4 ? v.split(';').slice(3).join(';') : '');
  // The app's language, or the browser's when it follows the browser (an empty setting).
  const appLang = () => {
    const set = typeof hubSettings === 'object' && hubSettings ? hubSettings.language : '';
    const code = String(set || navigator.language || '').slice(0, 2).toLowerCase();
    return /^[a-z]{2}$/.test(code) ? code : 'en';
  };
  let placeLists = 0;

  function placeField(line, name, o, values, change, pkg) {
    const input = el('input', 'settings-text-input inst-opt-text');
    const list = el('datalist');
    list.id = 'wopt-places-' + (++placeLists);
    input.type = 'search';
    input.maxLength = 80;
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('list', list.id);
    input.setAttribute('aria-label', name);
    const here = PLACE_NAME(pkg.optionAuto?.[o.id]);
    input.placeholder = here || t('wopt_place_here', 'Where this PC is');
    input.title = t('wopt_place_here', 'Where this PC is');
    input.value = PLACE_NAME(values[o.id]);
    let found = new Map();
    let timer = 0;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2 || found.has(q)) return;
      timer = setTimeout(async () => {
        const d = await apiJson('/widget-options/places?' + new URLSearchParams({ q, lang: appLang() }));
        found = new Map((d?.places || []).map((p) => [p.label, p.value]));
        list.replaceChildren(...[...found.keys()].map((label) => { const opt = el('option'); opt.value = label; return opt; }));
        input.classList.toggle('invalid', d?.ok === false);
      }, 300);
    });
    input.addEventListener('change', () => {
      const typed = input.value.trim();
      const v = typed ? found.get(typed) : '';
      if (v === undefined) { if (PLACE_NAME(values[o.id]) !== typed) input.classList.add('invalid'); return; }
      input.classList.remove('invalid');
      input.scrollLeft = 0;   // a long place name shows from its start, the city first
      input.scrollLeft = 0;   // a long place name shows from its start, the city first
      const before = values[o.id];
      values[o.id] = v;
      change(o.id, v, () => { values[o.id] = before; input.value = PLACE_NAME(before); });
    });
    return line(name, input, list);
  }

  window.WidgetOptionSearch = { timezoneField, placeField };
})();
