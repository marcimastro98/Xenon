// The controls of a Store widget's options beyond a switch and a list (widget-options/options.js):
// a color, a number on a slider, a short text, a sensor, a picture or video of the person's and a
// time zone. Each one shows the change at once and
// hands it to `change(id, value, undo)`, which saves it and puts the control back if it was refused.
(() => {
  'use strict';

  const t = (k, fb) => {
    const v = typeof window.t === 'function' ? window.t(k) : k;
    return v === k && fb != null ? fb : v;
  };
  const el = makeEl;
  const HEX_RE = /^#?[0-9a-f]{6}$/i;

  function line(name, control) {
    const row = el('label', 'inst-opt-line');
    row.append(el('span', 'inst-opt-name', name), control);
    return row;
  }

  // The swatch opens Xenon's own picker: the native one is unreliable on the Xeneon Edge's WebView.
  function colorField(name, o, values, change) {
    const box = el('span', 'settings-color-wrap inst-opt-color');
    const swatch = el('span', 'settings-color-preview');
    const input = el('input', 'settings-hex-input');
    input.type = 'text';
    input.maxLength = 7;
    input.spellcheck = false;
    input.setAttribute('aria-label', name);
    const show = (v) => { input.value = v; input.classList.remove('invalid'); swatch.style.background = v; };
    const accept = (v) => {
      const before = values[o.id];
      values[o.id] = v;
      show(v);
      change(o.id, v, () => { values[o.id] = before; show(before); });
    };
    show(values[o.id]);
    input.addEventListener('change', () => {
      const v = input.value.trim();
      if (HEX_RE.test(v)) accept(('#' + v.replace(/^#/, '')).toLowerCase());
      else input.classList.add('invalid');
    });
    if (window.ColorPicker) {
      swatch.addEventListener('click', (e) => {
        e.preventDefault();
        window.ColorPicker.open({ anchor: swatch, value: input.value, onPick: accept });
      });
    }
    box.append(swatch, input);
    return line(name, box);
  }

  // Saved when the thumb is let go; the number beside it follows while it moves.
  function numberField(name, o, values, change) {
    const box = el('span', 'inst-opt-range');
    const range = el('input', 'settings-range');
    range.type = 'range';
    range.min = String(o.min);
    range.max = String(o.max);
    range.step = String(o.step);
    range.setAttribute('aria-label', name);
    const out = el('output', 'inst-opt-value');
    const show = (v) => { range.value = String(v); out.textContent = String(v) + (o.unit || ''); };
    show(values[o.id]);
    range.addEventListener('input', () => { out.textContent = range.value + (o.unit || ''); });
    range.addEventListener('change', () => {
      const before = values[o.id];
      values[o.id] = Number(range.value);
      change(o.id, range.value, () => { values[o.id] = before; show(before); });
    });
    box.append(range, out);
    return line(name, box);
  }

  function textField(name, o, values, change) {
    const input = el('input', 'settings-text-input inst-opt-text');
    input.type = 'text';
    input.maxLength = 200;
    input.value = values[o.id];
    input.setAttribute('aria-label', name);
    input.addEventListener('change', () => {
      const before = values[o.id];
      values[o.id] = input.value;
      change(o.id, input.value, () => { values[o.id] = before; input.value = before; });
    });
    return line(name, input);
  }

  // The machine's sensors (the same catalog as Settings, Sensor sources), read once per panel.
  let catalog = null;
  function sensors() {
    if (!catalog) {
      catalog = apiJson('/system/sensors').then((d) => (d && Array.isArray(d.sensors) ? d.sensors : []))
        .catch((e) => { console.warn('[widget-options] sensors unavailable', e?.message); catalog = null; return []; });
    }
    return catalog;
  }

  // Where there is no catalog (a Mac, or before the sensor service answers), the headline readings,
  // under the ids the iCUE bridge gives them (sdk-example/icue-bridge.js, headlineSensors).
  const HEADLINE = [
    ['xenon/cpu/temperature', 'wopt_sensor_cpu_temp', 'CPU temperature'],
    ['xenon/gpu/temperature', 'wopt_sensor_gpu_temp', 'GPU temperature'],
    ['xenon/cooler/temperature', 'wopt_sensor_liquid_temp', 'Liquid temperature'],
    ['xenon/cpu/load', 'wopt_sensor_cpu_load', 'CPU load'],
    ['xenon/gpu/load', 'wopt_sensor_gpu_load', 'GPU load'],
    ['xenon/memory/load', 'wopt_sensor_memory_load', 'Memory in use'],
  ];

  function sensorChoices(list, of) {
    const fit = list.filter((s) => s && typeof s.id === 'string' && (!of || s.type === of));
    if (fit.length) return fit.map((s) => ({ value: s.id, text: s.hw ? `${s.name} (${s.hw})` : String(s.name || s.id) }));
    return HEADLINE.filter(([id]) => !of || id.endsWith(of === 'temperature' ? '/temperature' : '/load'))
      .map(([value, key, fb]) => ({ value, text: t(key, fb) }));
  }

  function sensorField(name, o, values, change) {
    const pick = el('select', 'settings-select');
    pick.setAttribute('aria-label', name);
    const auto = el('option', null, t('wopt_sensor_auto', 'Automatic'));
    auto.value = '';
    pick.appendChild(auto);
    const current = values[o.id];
    if (current) {
      const now = el('option', null, current);
      now.value = current;
      pick.appendChild(now);
    }
    pick.value = current;
    sensors().then((list) => {
      const keep = pick.value;
      pick.replaceChildren(auto);
      for (const c of sensorChoices(list, o.of)) {
        const opt = el('option', null, c.text);
        opt.value = c.value;
        pick.appendChild(opt);
      }
      pick.value = keep;
      if (pick.value !== keep) pick.value = '';
    });
    pick.addEventListener('change', () => {
      const before = values[o.id];
      values[o.id] = pick.value;
      change(o.id, pick.value, () => { values[o.id] = before; pick.value = before; });
    });
    return line(name, pick);
  }

  // ── A picture or video (widget-media/ on the server) ─────────────────────
  const MEDIA_MAX_BYTES = 200 * 1024 * 1024;
  const ACCEPT = { image: '.jpg,.jpeg,.png,.webp,.gif', video: '.webm,.mp4' };
  const isVideoName = (n) => /\.(webm|mp4)$/.test(n);

  // Its size, read here: the widget lays it out with it before the file arrives.
  function measure(file) {
    if (file.type.startsWith('video/') || /\.(webm|mp4)$/i.test(file.name)) {
      return new Promise((resolve, reject) => {
        const v = document.createElement('video');
        const url = URL.createObjectURL(file);
        const done = (fn) => (arg) => { URL.revokeObjectURL(url); fn(arg); };
        v.preload = 'metadata';
        v.muted = true;
        v.addEventListener('loadedmetadata', done(() => resolve({ w: v.videoWidth, h: v.videoHeight })), { once: true });
        v.addEventListener('error', done(() => reject(new Error('unreadable video'))), { once: true });
        v.src = url;
      });
    }
    return createImageBitmap(file).then((b) => { const out = { w: b.width, h: b.height }; b.close(); return out; });
  }

  function mediaThumb(pkgId, name) {
    const box = el('span', 'inst-opt-thumb');
    if (!name) return box;
    const src = '/sdk/widget/' + encodeURIComponent(pkgId) + '/__xenon-media/' + encodeURIComponent(name);
    const shown = el(isVideoName(name) ? 'video' : 'img');
    if (shown instanceof HTMLVideoElement) { shown.muted = true; shown.preload = 'metadata'; }
    shown.src = src;
    shown.alt = '';
    box.append(shown);
    return box;
  }

  async function upload(pkgId, o, file) {
    if (file.size > MEDIA_MAX_BYTES) throw new Error('too_large');
    const size = await measure(file);
    if (!size.w || !size.h) throw new Error('bad_size');
    const form = new FormData();
    form.append('media', file);
    const q = new URLSearchParams({ widget: pkgId, option: o.id, w: String(size.w), h: String(size.h) });
    const res = await fetch('/widget-options/media?' + q, { method: 'POST', body: form });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.ok) throw new Error(d.error || res.statusText);
    return d.value;
  }

  function mediaField(name, o, values, change, pkg) {
    const box = el('span', 'inst-opt-media');
    const input = el('input');
    input.type = 'file';
    input.accept = o.accept.map((a) => ACCEPT[a]).join(',');
    input.hidden = true;
    const pickBtn = el('button', 'settings-btn');
    pickBtn.type = 'button';
    const removeBtn = el('button', 'settings-btn');
    removeBtn.type = 'button';
    removeBtn.textContent = t('wopt_media_remove', 'Remove');
    const note = el('span', 'inst-opt-note');
    note.setAttribute('role', 'status');
    let thumb = mediaThumb(pkg.id, values[o.id]);
    const show = () => {
      const next = mediaThumb(pkg.id, values[o.id]);
      thumb.replaceWith(next);
      thumb = next;
      pickBtn.textContent = values[o.id] ? t('wopt_media_change', 'Change…') : t('wopt_media_pick', 'Choose…');
      removeBtn.hidden = !values[o.id];
    };
    pickBtn.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      pickBtn.disabled = true;
      note.textContent = t('wopt_media_uploading', 'Uploading…');
      try {
        values[o.id] = await upload(pkg.id, o, file);
        note.textContent = '';
        show();
      } catch (e) {
        console.warn('[widget-options] media upload', e?.message);
        note.textContent = e?.message === 'too_large' ? t('wopt_media_too_large', 'Too large: up to 200 MB') : t('wopt_media_failed', 'This file could not be used');
      } finally { pickBtn.disabled = false; }
    });
    removeBtn.addEventListener('click', () => {
      const before = values[o.id];
      values[o.id] = '';
      show();
      change(o.id, '', () => { values[o.id] = before; show(); });
    });
    show();
    box.append(thumb, pickBtn, removeBtn, input);
    // Not a <label>: a tap on the name must not open the file picker.
    const row = el('div', 'inst-opt-line');
    row.append(el('span', 'inst-opt-name', name), box, note);
    return row;
  }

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

  function timezoneField(name, o, values, change) {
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

  const FIELDS = { color: colorField, number: numberField, text: textField, sensor: sensorField, media: mediaField, timezone: timezoneField };

  /** The control for one option of these kinds, or null for a switch or a list. */
  function field(name, o, values, change, pkg) {
    const make = FIELDS[o.kind];
    return make ? make(name, o, values, change, pkg) : null;
  }

  window.WidgetOptionFields = { field };
})();
