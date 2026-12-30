// How the fans tile reads a fan: the speeds its bands and spin are scaled against, the shape of a
// blade, the band a speed falls in, the name a fan goes by, whether a header has no fan on it, and
// the AIO's liquid temperature in the tile's head.
'use strict';

(() => {
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  // Reference speeds the colour bands, bar and spin rate are scaled against:
  // case/CPU fans cruise at 600–1600 RPM, so 2200 puts a normal system in the
  // calm-to-warm range and reserves the top bands for a fan really working.
  // Pumps are different machines: 2000–3000 RPM is their idle, so anything the
  // hardware (or the user's rename) calls a pump scales against 4800 — without
  // this, a healthy AIO pump reads permanently red.
  const SOFT_MAX_RPM = 2200;
  const SOFT_MAX_PUMP_RPM = 4800;
  const PUMP_RE = /pump|pompa/i;

  // Visual speed is NOT real speed: 2400 RPM is 40 revolutions per second, which
  // renders as a strobing blur (and reads as noise, not speed). The reading is
  // mapped onto a legible seconds-per-revolution range instead, so "faster" stays
  // perceptible at a glance across the whole scale.
  const SPIN_SLOWEST_S = 2.6;
  const SPIN_FASTEST_S = 0.32;
  // The blades turn in steps of one length on every fan, so they all move on the same picture: turning
  // smoothly, each asked for a new one at the screen's own rate, 240 a second on a 240 Hz panel.
  const SPIN_STEPS_PER_S = 30;
  // Under this a step is over a third of the gap between two blades, and the fan starts to look like it
  // turns backwards: twice the steps.
  const SPIN_FINE_BELOW_S = 0.7;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const BLADE_COUNT = 7;
  // One blade as on a real case fan (js/light-fx/pump-art.js draws the same one large): wide and
  // swept, from the motor's cap to the ring. Turned BLADE_COUNT times around (50,50); the gaps
  // between them are what makes the spin legible at the 26px this glyph renders at in a row.
  const BLADE_PATH = 'M50.0 33.0 C 49.5 25.0, 55.5 16.2, 69.2 14.9 A40 40 0 0 1 85.3 31.1 C 73.7 26.9, 63.9 30.5, 59.6 36.0 A17 17 0 0 0 50.0 33.0 Z';

  // How the blades turn for a fan working at `ratio` (0 to 1) of its range.
  function spinFor(ratio) {
    const secs = SPIN_SLOWEST_S - (SPIN_SLOWEST_S - SPIN_FASTEST_S) * ratio;
    const perSecond = secs < SPIN_FINE_BELOW_S ? SPIN_STEPS_PER_S * 2 : SPIN_STEPS_PER_S;
    const steps = Math.round(secs * perSecond);
    return { steps, duration: `${Math.round((steps / perSecond) * 10000) / 10000}s` };
  }

  function tiles() {
    return Array.from(document.querySelectorAll('[data-dashboard-widget="fans"]')).filter(n => n.closest('.pager-page, .layer-slot'));
  }

  // Colour band by how hard the fan is working — the scale users already read on
  // thermometers and RPM gauges: calm green → yellow → orange → red — violet for
  // a fan at full tilt. A stopped fan is deliberately colourless.
  function bandClass(ratio, stopped) {
    if (stopped) return 'is-off';
    if (ratio < 0.35) return 'is-calm';
    if (ratio < 0.55) return 'is-mid';
    if (ratio < 0.70) return 'is-warm';
    if (ratio < 0.86) return 'is-hot';
    return 'is-max';
  }

  // Stable identity for renames: kind + the sensor's own (pre-rename) name.
  function fanKey(f) {
    return (f.kind || 'mb') + '|' + String(f.name || 'Fan');
  }

  function labelFor(f, labels) {
    const custom = labels[fanKey(f)];
    return (typeof custom === 'string' && custom) ? custom : (f.name || 'Fan');
  }

  // A motherboard header reporting 0 RPM is AMBIGUOUS. The board enumerates every
  // header it physically has — plugged or not — so 0 means "no tachometer signal":
  // an EMPTY socket, or a fan that stopped. Drawing it as a fan named "Fan #2"
  // invents hardware the user may not own, which is what made a 6-header board
  // read as "6 fans, 3 broken" to someone who owns 9 fans on an iCUE Link hub.
  // These collapse into one quiet line instead.
  //
  // GPU and PSU fans are NOT ambiguous — their sensor exists because the fan
  // exists — so a 0 there is a genuinely stopped fan (idle zero-RPM mode) and
  // stays a full row. Same for a hub/AIO channel, which reports what it drives.
  function isDeadHeader(f) {
    return f && f.rpm != null && Number(f.rpm) === 0;
  }

  // An AIO's liquid (the `system` payload's liquidTemp, read by Airflow while it runs) in the
  // hardware unit Settings chose (js/system/readings.js). Warm from 45 °C, hot from 50, where
  // Airflow runs every fan full (server/airflow/limits.js). No reading: the chip is hidden.
  const LIQUID_WARM_C = 45;
  const LIQUID_HOT_C = 50;
  function setLiquid(chip, celsius) {
    const known = typeof celsius === 'number' && Number.isFinite(celsius);
    chip.hidden = !known;
    if (!known) { chip.replaceChildren(); return; }
    chip.dataset.tone = celsius >= LIQUID_HOT_C ? 'hot' : celsius >= LIQUID_WARM_C ? 'warm' : 'ok';
    const shown = typeof toDisplayHwTemp === 'function' ? toDisplayHwTemp(celsius) : Math.round(celsius);
    const unit = typeof hwTempUnitSuffix === 'function' ? hwTempUnitSuffix() : 'C';
    const label = document.createElement('span');
    label.className = 'fanw-liquid-label';
    label.textContent = t('fans_liquid', 'Coolant');
    const value = document.createElement('b');
    value.textContent = shown + '°' + unit;
    chip.replaceChildren(label, value);
  }
  function liquidChip(celsius) {
    const chip = document.createElement('span');
    chip.className = 'fanw-liquid';
    chip.title = t('fans_liquid_why', 'The liquid in your AIO, read by Fan control while it runs.');
    setLiquid(chip, celsius);
    return chip;
  }

  // On Windows an empty list with no word on the access is a reader still on its way. Said for a
  // minute, not for good: one that never answers has no fan to show either. `again` redraws then.
  const WAKE_MS = 60000;
  const wait = { timer: 0, over: false };
  function onItsWay({ fans, access, platform }, again) {
    if (wait.over || fans.length || access || platform !== 'win32') return false;
    wait.timer ||= setTimeout(() => { wait.over = true; again(); }, WAKE_MS);
    return true;
  }

  window.FansWidgetReadings = {
    t, SOFT_MAX_RPM, SOFT_MAX_PUMP_RPM, PUMP_RE, spinFor, SVG_NS, BLADE_COUNT, BLADE_PATH, tiles,
    bandClass, fanKey, labelFor, isDeadHeader, liquidChip, setLiquid, onItsWay,
  };
})();
