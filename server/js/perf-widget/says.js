// What the FPS tile says and draws its numbers from: a stat box, the hints of the less known
// numbers, the path of the frame graph, durations, the sentence about the last game, the PC
// shown before a game, and the three alerts it raises.
'use strict';

(() => {
  const el = makeEl;        // shared DOM factory (utils.js)

  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  const GRAPH_W = 120;
  const GRAPH_H = 40;

  // `hint` says what the number means, on hover and to screen readers: the
  // tile stays dense, and "1% low" is not a term everyone knows.
  const HINT_LOW1 = ['perf_low1_hint', 'The frame rate of the slowest 1% of frames: the lower it is against the FPS, the more the game stutters.'];
  const HINT_LOW01 = ['perf_low01_hint', 'The frame rate of the slowest 0.1% of frames: the rare, longest hitches.'];
  const HINT_FRAME = ['perf_frametime_hint', 'How long one frame takes on average, in milliseconds. Lower is smoother.'];

  function stat(cls, labelKey, fallback, hint) {
    const box = el('div', 'perfw-stat ' + cls);
    if (hint) box.title = t(hint[0], hint[1]);
    const value = el('b', 'perfw-stat-val', '--');
    const label = el('span', 'perfw-stat-label', t(labelKey, fallback));
    box.append(label, value);
    return { box, value, label };
  }

  const num = (v) => (v == null || !Number.isFinite(Number(v)) ? '--' : String(Math.round(Number(v))));

  // A polyline, not a smoothed curve: a stutter IS a spike, and smoothing it
  // would hide the one thing this graph is for.
  function graphPath(frames) {
    const list = Array.isArray(frames) ? frames.filter((v) => Number.isFinite(v) && v > 0) : [];
    if (list.length < 2) return '';
    const top = Math.max(16.7, ...list) * 1.1;
    const step = GRAPH_W / (list.length - 1);
    return list.map((v, i) => (i ? 'L' : 'M') + (i * step).toFixed(1) + ' ' + (GRAPH_H - (v / top) * GRAPH_H).toFixed(1)).join(' ');
  }

  // "1 h 12 min" / "45 min": how long the last game lasted.
  function duration(sec) {
    const m = Math.max(1, Math.round((Number(sec) || 0) / 60));
    if (m < 60) return t('perf_dur_m', '{m} min').replace('{m}', String(m));
    return t('perf_dur_hm', '{h} h {m} min').replace('{h}', String(Math.floor(m / 60))).replace('{m}', String(m % 60));
  }

  // One plain sentence: which game the numbers are from, against the time before.
  function lastText(last) {
    const d = Number(last.deltaAvgFps);
    if (last.deltaAvgFps == null || !Number.isFinite(d)) return t('perf_last', 'Last game');
    const n = Math.round(Math.abs(d));
    if (n < 1) return t('perf_last_same', 'Last game, same as the time before');
    const key = d > 0 ? 'perf_last_more' : 'perf_last_less';
    const fb = d > 0 ? 'Last game, {n} FPS more than the time before' : 'Last game, {n} FPS less than the time before';
    return t(key, fb).replace('{n}', String(n));
  }

  // "Benchmark 1:05" in place of the game name: the person knows which game
  // they are in, and this is what tells them the run is recording.
  function benchText(b) {
    const s = Math.max(0, Math.floor(Number(b.elapsedS) || 0));
    return t('perf_bench', 'Benchmark {t}').replace('{t}', Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'));
  }

  function tempText(celsius) {
    const v = typeof toDisplayHwTemp === 'function' ? toDisplayHwTemp(celsius) : celsius;
    return num(v) + '°' + (typeof hwTempUnitSuffix === 'function' ? hwTempUnitSuffix() : 'C');
  }

  // Before a game the tile shows the PC the game will run on, the way gaming control apps open:
  // processor and graphics card side by side, each named, its load large over a bar, then what
  // else this machine reads of it. A reading it has not got is left out, not shown as a dash.
  const RIG = {
    cpu: { load: 'cpu', name: 'cpuName', rows: ['cpuTemp', 'cpuClock', 'cpuPower', 'ram'] },
    gpu: { load: 'gpu', name: 'gpuName', rows: ['gpuTemp', 'gpuClock', 'gpuPower', 'vram'] },
  };
  const ROW_WORDS = {
    Temp: ['perf_rig_temp', 'Temperature'], Clock: ['perf_rig_clock', 'Clock'],
    Power: ['perf_rig_power', 'Power'], ram: ['perf_ram', 'RAM'], vram: ['perf_vram', 'VRAM'],
  };
  const rowWords = (k) => ROW_WORDS[k] || ROW_WORDS[k.replace(/^(cpu|gpu)/, '')];
  const ghz = (mhz) => (Number(mhz) > 0 ? (Number(mhz) / 1000).toFixed(2) + ' GHz' : '--');

  function rig() {
    const box = el('div', 'perfw-rig');
    const cols = {};
    for (const [part, spec] of Object.entries(RIG)) {
      const col = el('div', 'perfw-rig-col perfw-rig-' + part);
      const name = el('span', 'perfw-rig-name');
      const load = el('b', 'perfw-rig-load', '--');
      const bar = el('span', 'perfw-rig-bar');
      const fill = bar.appendChild(el('i'));
      const list = el('div', 'perfw-rig-rows');
      const rows = {};
      for (const k of spec.rows) {
        const [key, fb] = rowWords(k);
        const label = el('span', null, t(key, fb));
        const value = el('b', null, '--');
        const row = list.appendChild(el('div', 'perfw-rig-row'));
        row.append(label, value);
        rows[k] = { row, label, value };
      }
      col.append(name, load, bar, list);
      box.appendChild(col);
      cols[part] = { col, name, load, bar, fill, rows };
    }
    return { box, cols };
  }

  // `read(part)` words one reading of the 'system' tick ('--' when the PC has none). `parts` is
  // what the person chose to show (js/performance/perf-hud.js): the PC follows it like the rest of
  // the tile, and a part with nothing chosen in it is not drawn.
  // With the degrees as the large number (Settings, hwTempFirst) the bar follows them and the load
  // takes their row, for both parts alike: the processor's degrees are not among the rows by default.
  // Returns each bar with its width in %, for the widget to set (a style is its script's to write).
  function paintRig(r, sys, read, parts) {
    const s = sys || {};
    const bars = [];
    const heatFirst = typeof hubSettings === 'object' && hubSettings?.hwTempFirst === true;
    const [tempKey, tempWord] = rowWords('cpuTemp');
    const nameOf = (part) => (typeof shortHwName === 'function' ? shortHwName(s[RIG[part].name]) : '');
    // One chip for both (a Mac): its name twice would not say which column is which.
    const oneChip = nameOf('cpu') === nameOf('gpu');
    for (const [part, spec] of Object.entries(RIG)) {
      const c = r.cols[part];
      const load = s[spec.load] == null ? NaN : Number(s[spec.load]);
      const named = nameOf(part);
      c.name.textContent = (!oneChip && named) || t('perf_' + part, part.toUpperCase());
      const used = Number.isFinite(load) ? Math.round(load) + '%' : '--';
      const temp = part + 'Temp';
      const heat = heatFirst && Number(s[temp]) > 0 ? Number(s[temp]) : 0;
      c.load.textContent = heat ? read(temp) : used;
      c.load.hidden = c.bar.hidden = !parts[spec.load] && !(heat && parts[temp]);
      c.rows[temp].label.textContent = heat ? t('guardian_g_load', 'Load') : t(tempKey, tempWord);
      bars.push([c.fill, Math.max(0, Math.min(100, heat || load || 0))]);
      let rows = 0;
      for (const k of spec.rows) {
        const swapped = heat && k === temp;
        const text = swapped ? used : k.endsWith('Clock') ? ghz(s[k + 'MHz']) : read(k);
        c.rows[k].row.hidden = !parts[swapped ? spec.load : k] || text === '--';
        c.rows[k].value.textContent = text;
        if (!c.rows[k].row.hidden) rows++;
      }
      c.col.classList.toggle('is-bare', !rows);
      c.col.hidden = (!Number.isFinite(load) && !named) || (c.load.hidden && !rows);
    }
    return bars;
  }

  // The frame rate waits for the one key of Settings, Performance (js/system/sensor-access.js):
  // no reader yet, or Windows does not let it read (server/performance/fps-blocked.js).
  const fpsOff = (perf, sys) => perf.active !== true && sys?.platform === 'win32' && (perf.reader === false || perf.access === 'rights');

  // Why there is no frame rate, with what to do about it. `game` is the one running, if any.
  function idleText(perf, sys, game) {
    const platform = sys?.platform;
    if (platform === 'darwin') return t('perf_mac', 'A Mac cannot measure the frame rate of other apps.');
    if (platform === 'linux') return t('perf_linux', 'Start the game with MangoHud to see its frame rate.');
    if (fpsOff(perf, sys)) {
      const off = t('perf_fps_off', 'FPS in games are still off.');
      return window.SensorAccess.away() ? off + ' ' + window.SensorAccess.onPc() : off;
    }
    if (perf.access === 'signin') return t('perf_fps_signin', 'Restart the PC once to see the FPS in games.');
    if (!game) return t('perf_idle', 'Start a game to see its frame rate.');
    // A game runs but draws no readable frames: the cause the server named, with
    // what to do. Nothing is said for its first seconds (a loading screen), until
    // the stream adds `quiet` (server/performance/perf-stream.js).
    if (perf.stopping === true) return t('perf_fps_stopping', 'The FPS reader keeps stopping. Restart the PC; if it goes on, report a bug in Settings.');
    if (perf.behind === true) return t('perf_fps_behind', 'Another app is in front, and many games stop drawing behind it: bring the game to the front.');
    if (perf.quiet === true) return t('perf_fps_quiet', 'No frames from it yet. If it stays blank, report a bug in Settings.');
    return '';
  }

  // "Why does it stutter?" answered (SSE 'stutter_why'): same rule as above.
  function onStutterWhy(d) {
    if (!window.XenonToast || !window.AlertToasts) return;
    if (typeof isLayerPage === 'function' && isLayerPage()) return;
    const toast = window.AlertToasts.stutterWhy(d, { t });
    if (toast) window.XenonToast.show(toast);
  }

  // Exclusive full screen with widgets over the game (SSE 'exclusive_hint').
  function onExclusiveHint(d) {
    if (!window.XenonToast || !window.AlertToasts) return;
    if (typeof isLayerPage === 'function' && isLayerPage()) return;
    const toast = window.AlertToasts.exclusiveHint(d, { t });
    if (toast) window.XenonToast.show(toast);
  }

  // FPS needs a Windows permission (SSE 'fps_access', once per version).
  function onFpsAccess(d) {
    if (!window.XenonToast || !window.AlertToasts) return;
    if (typeof isLayerPage === 'function' && isLayerPage()) return;
    const toast = window.AlertToasts.fpsAccess(d, { t });
    if (toast) window.XenonToast.show(toast);
  }

  window.PerfWidgetSays = {
    el, t, GRAPH_W, GRAPH_H, HINT_LOW1, HINT_LOW01, HINT_FRAME, stat, num, graphPath, duration,
    lastText, benchText, tempText, rig, paintRig, fpsOff, idleText, onStutterWhy, onExclusiveHint,
    onFpsAccess,
  };
})();
