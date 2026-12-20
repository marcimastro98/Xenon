// The option controls that pick sensors of this PC (widget-option-fields.js hands them its row maker):
// one sensor, or a list of them each with its own color (kind `sensors`, stored `id=#rrggbb,…`).
(() => {
  'use strict';

  const t = (k, fb) => {
    const v = typeof window.t === 'function' ? window.t(k) : k;
    return v === k && fb != null ? fb : v;
  };
  const el = makeEl;
  const SENSORS_MAX = 16;   // server/widget-options/options.js
  const NEW_COLOR = '#ffffff';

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

  function sensorField(line, name, o, values, change) {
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


  // ── A list of sensors, each with its color ───────────────────────────────
  const listOf = (v) => (typeof v === 'string' && v ? v.split(',').map((p) => {
    const eq = p.lastIndexOf('=');
    return { sensor: p.slice(0, eq), color: p.slice(eq + 1) };
  }) : []);
  const textOf = (list) => list.map((s) => `${s.sensor}=${s.color}`).join(',');

  function iconButton(cls, label, text) {
    const b = el('button', 'settings-btn ' + cls, text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    return b;
  }

  function sensorRow(item, choices, onEdit, onRemove) {
    const row = el('div', 'inst-opt-sensor-row');
    const swatch = iconButton('inst-opt-sensor-color', t('wopt_sensors_color', 'Color'), '');
    swatch.style.background = item.color;
    if (window.ColorPicker) {
      swatch.addEventListener('click', () => window.ColorPicker.open({
        anchor: swatch, value: item.color, onPick: (c) => onEdit({ ...item, color: String(c).toLowerCase() }),
      }));
    }
    const pick = el('select', 'settings-select');
    pick.setAttribute('aria-label', t('wopt_sensors_which', 'Sensor'));
    const known = choices.some((c) => c.value === item.sensor);
    for (const c of known ? choices : [{ value: item.sensor, text: item.sensor }, ...choices]) {
      const opt = el('option', null, c.text);
      opt.value = c.value;
      pick.appendChild(opt);
    }
    pick.value = item.sensor;
    pick.addEventListener('change', () => onEdit({ ...item, sensor: pick.value }));
    const remove = iconButton('inst-opt-sensor-remove', t('wopt_sensors_remove', 'Remove this sensor'), '\u00d7');
    remove.addEventListener('click', onRemove);
    row.append(swatch, pick, remove);
    return row;
  }

  function sensorsField(_line, name, o, values, change) {
    const box = el('div', 'inst-opt-sensors');
    let choices = [];
    const save = (next) => {
      const before = values[o.id];
      values[o.id] = textOf(next);
      draw();
      change(o.id, values[o.id], () => { values[o.id] = before; draw(); });
    };
    function draw() {
      const list = listOf(values[o.id]);
      const rows = list.map((item, i) => sensorRow(item, choices,
        (edited) => save(list.map((s, j) => (j === i ? edited : s))),
        () => save(list.filter((_, j) => j !== i))));
      // The option's label is the add button's words, as in iCUE ("Add Sensor").
      const add = el('button', 'settings-btn inst-opt-sensor-add', name);
      add.type = 'button';
      add.disabled = list.length >= SENSORS_MAX || !choices.length;
      add.addEventListener('click', () => {
        const unused = choices.find((c) => !list.some((s) => s.sensor === c.value)) || choices[0];
        save([...list, { sensor: unused.value, color: NEW_COLOR }]);
      });
      const empty = list.length ? [] : [el('span', 'inst-opt-note', t('wopt_sensors_auto', 'The widget picks the sensor'))];
      box.replaceChildren(...rows, ...empty, add);
    }
    draw();
    sensors().then((all) => { choices = sensorChoices(all, o.of); draw(); });
    // The whole width, under the group's heading: a div, not the label `line` makes (a label would hand
    // a click to its first button).
    const row = el('div', 'inst-opt-line inst-opt-line-list');
    row.append(box);
    return row;
  }

  window.WidgetOptionSensors = { sensorField, sensorsField };
})();
