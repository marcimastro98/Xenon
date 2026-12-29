'use strict';

// What one face of a honeycomb says now: a big line, a small one, and how far round its edge is lit.
// Pure: the readings, the clock and the words come from outside (comb-view.js).
(() => {
  const HOT = 85;                            // degrees C, as the Deck's own cards
  const NOW_MS = 30 * 60 * 1000;             // an event without an end counts as on for this long
  const EMPTY = Object.freeze({ big: '--', small: '', level: null });

  const share = (value) => Math.max(0, Math.min(1, value));
  const percent = (value) => Math.round(value) + '%';
  const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

  // Nothing at all read yet is a wait; the other parts read and not this one means it cannot be.
  // With `tempFirst` the degrees are the large line and the edge; a part without them keeps its load.
  function part({ last: { sensors }, tempFirst }, name, { heat, word }) {
    const load = sensors?.[name];
    const temp = sensors?.[name + 'Temp'];
    if (tempFirst && isNumber(temp)) return { big: heat(temp), small: isNumber(load) ? percent(load) : '', level: share(temp / 100), hot: temp >= HOT };
    if (!isNumber(load)) return Object.values(sensors || {}).some(isNumber) ? { ...EMPTY, small: word('comb_no_reading'), quiet: true } : EMPTY;
    return { big: percent(load), small: isNumber(temp) ? heat(temp) : '', level: share(load / 100), hot: isNumber(temp) && temp >= HOT };
  }

  // How fast the network goes one way. From 10 KB/s, where the edge is dark, each ten times lights a quarter of it: a
  // PC at rest shows next to nothing and a full gigabit goes all the way round.
  const SLOWEST = 1e4;
  function traffic(bytes, { speed }) {
    if (!isNumber(bytes)) return EMPTY;   // a speed takes two readings: the first one has none yet
    const { value, unit } = speed(bytes);
    return { big: value, small: unit, level: share(Math.log10(Math.max(bytes, SLOWEST) / SLOWEST) / 4) };
  }

  const pad = (n) => String(n).padStart(2, '0');
  function clockOf(secs) {
    const s = Math.max(0, Math.ceil(secs));
    const minutes = Math.floor(s / 60) % 60;
    return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(minutes)}:${pad(s % 60)}` : `${minutes}:${pad(s % 60)}`;
  }

  // Seconds left of a countdown, running or paused.
  function leftOf(timer, now) {
    const left = (Number(timer.durationSecs) || 0) - (Number(timer.pausedElapsed) || 0);
    return timer.status === 'running' ? left - (now - (Number(timer.startedAt) || now)) / 1000 : left;
  }

  // The one that ends first; a paused one only when nothing runs.
  function countdown(timers, now) {
    const open = (timers || []).filter((t) => t && t.kind !== 'stopwatch' && ['running', 'paused'].includes(t.status) && leftOf(t, now) > 0);
    const rank = (t) => (t.status === 'running' ? 0 : 1);
    return open.sort((a, b) => rank(a) - rank(b) || leftOf(a, now) - leftOf(b, now))[0] || null;
  }

  function nextEvent(events, now) {
    return (events || [])
      .map((e) => ({ title: e.title, at: Date.parse(e.startsAt), end: Date.parse(e.endsAt), allDay: !!e.allDay }))
      .filter((e) => e.title && Number.isFinite(e.at) && (Number.isFinite(e.end) ? e.end : e.at + NOW_MS) > now)
      .sort((a, b) => a.at - b.at)[0] || null;
  }

  const READ = {
    cpu: (data, say) => part(data, 'cpu', say),
    gpu: (data, say) => part(data, 'gpu', say),
    ram: (data, say) => part(data, 'ram', say),
    download: ({ last }, say) => traffic(last.network?.downloadBps, say),
    upload: ({ last }, say) => traffic(last.network?.uploadBps, say),
    music({ last, position }, { word }) {
      const d = last.media;
      if (!d?.active || !d.title) return { big: '', small: word('media_empty_title'), level: null, quiet: true };
      const total = Number(d.duration) || 0;
      return { big: '', small: d.title, level: total ? share(position / total) : null, art: d.thumbnail || '', playing: d.playbackStatus === 'Playing' };
    },
    clock: ({ now }, { time, day }) => ({ big: time(now), small: day(now), level: null }),
    weather({ last }, { warmth, word }) {
      const d = last.weather;
      if (!d) return EMPTY;
      return d.ok ? { big: warmth(d.tempC), small: d.condition || '', level: null, sky: d } : { ...EMPTY, small: word('weather_unavailable'), quiet: true };
    },
    timer({ last, now }, { word }) {
      const t = countdown(last.timers, now);
      if (!t) return { big: '0:00', small: word('comb_timer_none'), level: 0, quiet: true };
      const left = leftOf(t, now);
      return { big: clockOf(left), small: t.label || '', level: share(left / (Number(t.durationSecs) || left)), quiet: t.status === 'paused' };
    },
    volume({ last }, { word }) {
      const d = last.audio?.speaker;
      if (!d || !isNumber(Number(d.volume))) return EMPTY;
      return { big: percent(Number(d.volume)), small: d.muted ? word('comb_muted') : '', level: d.muted ? 0 : share(d.volume / 100), quiet: !!d.muted, muted: !!d.muted };
    },
    lights({ last }, { word }) {
      const d = last.lights;
      if (!isNumber(d?.brightness)) return d ? { ...EMPTY, small: word('comb_no_reading'), quiet: true } : EMPTY;
      return d.enabled ? { big: percent(d.brightness * 100), small: '', level: share(d.brightness) } : { big: percent(d.brightness * 100), small: word('comb_lights_off'), level: 0, quiet: true };
    },
    agenda({ last, now }, { word, when }) {
      if (!last.agenda) return EMPTY;
      const e = nextEvent(last.agenda, now);
      return e ? { big: e.title, small: when(e, now), level: null, words: true } : { big: '', small: word('comb_agenda_none'), level: null, quiet: true };
    },
  };

  /** @param {string} face  @param {any} data { last, now, position, tempFirst }  @param {any} say how to write a temperature, an hour, a word */
  const read = (face, data, say) => (READ[face] ? READ[face](data, say) : null);

  const api = { read, countdown, nextEvent, clockOf, HOT };
  if (typeof window !== 'undefined') window.CombRead = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
