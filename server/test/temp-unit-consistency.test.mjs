import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { appStringsSource } from './i18n-source.mjs';

// Settings calls it "Temperature unit", not "Weather temperature unit" — and it
// only ever reached the weather. Someone running Xenon in °F read the forecast
// in °F and the CPU/GPU headers, the Guardian toasts, the thermal warnings and
// the game-session recap in °C, all on the same screen. Reported alongside a
// batch of local customisations: "I extended the selected Celsius/Fahrenheit
// preference to CPU/GPU header temperatures and ambient notifications,
// including thermal warnings and session summaries."
//
// The invariant: Celsius is the ONLY unit that exists inside Xenon — the
// collectors, the stored history, Guardian's thresholds, briefing.js's rules.
// Conversion happens once, at render, and therefore has to happen everywhere a
// temperature is rendered. So no user-facing temperature may carry a hard "°C".

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(__dirname, '..', ...p), 'utf8');
const I18N = appStringsSource();
const SYSTEM = read('js', 'system/system.js');
const AMBIENT = read('js', 'ambient/ambient.js');
const MAIN = read('js', 'main.js');
const INDEX = read('index.html');
const BRIEFING = read('ai/briefing.js');

// Every translated string that interpolates a live temperature.
const TEMP_KEYS = [
  'guardian_alert_cpu', 'guardian_alert_gpu',
  'brief_recap_cpu', 'brief_recap_gpu',
  'brief_thermal_cpu', 'brief_thermal_gpu',
  'brief_anomaly_cpu', 'brief_anomaly_gpu',
  'settings_proactive_thermal_hint',
];

// Each definition of `key`, across every language block (nl quotes its keys).
function definitions(key) {
  const re = new RegExp(`("?)${key}\\1\\s*:\\s*(['"])((?:\\\\.|(?!\\2).)*)\\2`, 'g');
  const out = [];
  for (const m of I18N.matchAll(re)) out.push(m[3]);
  return out;
}

test('every language defines the temperature strings the same way', () => {
  for (const key of TEMP_KEYS) {
    const defs = definitions(key);
    assert.ok(defs.length > 0, `${key} is not defined in any language`);
    for (const text of defs) {
      assert.ok(!/°C/.test(text), `${key} still prints a hard °C: ${text}`);
      assert.match(text, /\{u\}/, `${key} never names the unit: ${text}`);
      // A degree sign must be followed by the unit token, never left bare.
      assert.ok(!/°(?!\{u\})/.test(text), `${key} has a ° that is not °{u}: ${text}`);
    }
  }
});

test('a string with two temperatures names the unit twice', () => {
  // `.replace()` only replaces the first occurrence, which is why fillTemps
  // splits and joins. The anomaly line quotes a reading AND its baseline, and
  // the thermal hint quotes the CPU and the GPU threshold.
  for (const key of ['brief_anomaly_cpu', 'brief_anomaly_gpu', 'settings_proactive_thermal_hint']) {
    for (const text of definitions(key)) {
      assert.equal(
        (text.match(/\{u\}/g) || []).length, 2,
        `${key} interpolates two temperatures but names the unit ${(text.match(/\{u\}/g) || []).length} time(s): ${text}`,
      );
    }
  }
});

test('no temperature is rendered with a hard °C any more', () => {
  for (const [name, src] of [['system.js', SYSTEM], ['ambient.js', AMBIENT], ['main.js', MAIN]]) {
    for (const line of src.split(/\r?\n/)) {
      if (/^\s*(\/\/|\*)/.test(line)) continue;       // prose may still say °C
      assert.ok(!/°C/.test(line), `${name} renders a hard °C: ${line.trim()}`);
    }
  }
});

test('the hardware headers convert, with the hardware unit', () => {
  // Asked on Discord: the forecast in °F, the CPU and GPU in °C. The headers
  // follow hwTempUnit, which follows the weather unit until it is set apart.
  const heat = /const heat = [^\n]*/.exec(SYSTEM);
  assert.ok(heat, 'the rule that writes the degrees is gone');
  assert.match(heat[0], /toDisplayHwTemp\(/, 'it does not convert');
  assert.match(heat[0], /hwTempUnitSuffix\(\)/, 'it does not label the unit');
  for (const part of ['cpu', 'gpu']) {
    assert.match(SYSTEM, new RegExp(`const ${part} = loadAndHeat\\([^\\n]*data\\.${part}Temp\\)`), `${part} does not go through it`);
    assert.match(SYSTEM, new RegExp(`set\\('${part}-head-temp', [^\\n]*${part}\\.small\\)`), `${part} writes something else`);
  }
});

test('the hardware unit follows the weather one until it is set apart', () => {
  const at = SYSTEM.indexOf('function convertTemp(');
  const end = SYSTEM.indexOf('function hwTempUnitSuffix()');
  assert.ok(at !== -1 && end !== -1, 'the temperature helpers are gone');
  const body = SYSTEM.slice(at, SYSTEM.indexOf('\n', end));
  const run = (hubSettings, c) => new Function('hubSettings', `${body}; return [toDisplayTemp(${c}), tempUnitSuffix(), toDisplayHwTemp(${c}), hwTempUnitSuffix()];`)(hubSettings);
  assert.deepEqual(run({ tempUnit: 'c' }, 100), [100, 'C', 100, 'C']);
  assert.deepEqual(run({ tempUnit: 'f' }, 100), [212, 'F', 212, 'F']);
  assert.deepEqual(run({ tempUnit: 'f', hwTempUnit: 'auto' }, 100), [212, 'F', 212, 'F']);
  assert.deepEqual(run({ tempUnit: 'f', hwTempUnit: 'c' }, 100), [212, 'F', 100, 'C']);
  assert.deepEqual(run({ tempUnit: 'c', hwTempUnit: 'f' }, 100), [100, 'C', 212, 'F']);
  assert.deepEqual(run({ tempUnit: 'f', hwTempUnit: 'kelvin' }, 100), [212, 'F', 212, 'F']);
});

test('fillTemps replaces every occurrence, not just the first', () => {
  const m = /function fillTemps\(text, values\) \{([\s\S]*?)\n\}/.exec(SYSTEM);
  assert.ok(m, 'fillTemps is gone');
  assert.ok(!/\.replace\(/.test(m[1]), 'fillTemps is back on .replace(), which stops at the first match');
  // Everything it fills is a hardware reading (Guardian, briefing, the thermal hint).
  assert.match(m[1], /toDisplayHwTemp\(/);
  assert.match(m[1], /\.split\('\{u\}'\)\.join\(hwTempUnitSuffix\(\)\)/);
});

test('the RAM alert keeps its percentage out of the conversion', () => {
  // guardian_alert_mem's {v} is a percentage. Converting it would print
  // "RAM nearly full (199%)" to anyone on °F.
  // The wording lives in alert-toasts.js, shared by the dashboard and the
  // "widgets only" alerts window.
  const A = createRequire(import.meta.url)('../js/alerts/alert-toasts.js');
  const t = (k) => ({ guardian_alert_mem: 'RAM nearly full ({v}%)', guardian_alert_cpu: 'CPU at {v}°{u}' })[k] || k;
  assert.equal(A.guardianText({ type: 'mem', value: 93 }, { t, hwF: true }), 'RAM nearly full (93%)',
    'the RAM alert is going through the temperature conversion');
  assert.equal(A.guardianText({ type: 'cpu', value: 100 }, { t, hwF: true }), 'CPU at 212°F',
    'the Guardian toast no longer converts at all');
  assert.match(MAIN, /window\.AlertToasts\.guardian\(/);
});

test('the thermal hint quotes the thresholds briefing.js actually enforces', () => {
  // The hint's numbers live in the markup, beside the rule they describe. This
  // is the pin that keeps them from drifting away from the real thresholds.
  const attr = /data-i18n="settings_proactive_thermal_hint" data-i18n-temps="([^"]+)"/.exec(INDEX);
  assert.ok(attr, 'the thermal hint lost its data-i18n-temps');
  const quoted = Object.fromEntries(attr[1].split(',').map((p) => {
    const [k, v] = p.split('=');
    return [k.trim(), Number(v)];
  }));
  for (const [token, metric] of [['c', 'cpu'], ['g', 'gpu']]) {
    const re = new RegExp(`\\{ metric: '${metric}', key: '${metric}Temp', threshold: (\\d+) \\}`);
    const m = re.exec(BRIEFING);
    assert.ok(m, `briefing.js no longer declares a ${metric} thermal threshold`);
    assert.equal(
      quoted[token], Number(m[1]),
      `the hint says ${metric} ${quoted[token]}°C but briefing.js alerts at ${m[1]}°C`,
    );
  }
});

test('the generic translation pass can fill those placeholders', () => {
  assert.match(I18N, /function parseTempTokens\(spec\)/);
  assert.match(I18N, /temps \? fillTemps\(t\(key\), parseTempTokens\(temps\)\) : t\(key\)/);
});
