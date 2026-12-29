'use strict';

// Decorations that mean something: a frame, a sticker or a glow shown only while something is true
// (`when`), and an edge bar as long as a reading (`follow`). The allowed names are in
// tile-decor-schema.js. Pure: the readings, the clock and the sky come from outside (decor-live.js).
(() => {
  const Read = (typeof window !== 'undefined' && window.CombRead) || require('../comb/comb-read.js');
  const COOL = Read.HOT - 5;               // once hot, it takes this to be cool again: no blinking on the line
  const SOON_MS = 15 * 60 * 1000;
  const WET = ['state-rain', 'state-storm'];
  const NO_WORDS = Object.freeze({ word: () => '', warmth: () => '', heat: () => '' });

  const warmest = (sensors) => Math.max(...[sensors?.cpuTemp, sensors?.gpuTemp].map((t) => (Number.isFinite(t) ? t : -Infinity)));

  /** @type {Record<string, (data: any, was: boolean) => boolean>} data: { last, now, sky } */
  const HOLDS = {
    hot: ({ last }, was) => warmest(last.sensors) >= (was ? COOL : Read.HOT),
    rain: ({ sky }) => WET.includes(sky),
    music: ({ last }) => !!last.media?.active && last.media.playbackStatus === 'Playing',
    timer: ({ last, now }) => Read.countdown(last.timers, now)?.status === 'running',
    event: ({ last, now }) => { const next = Read.nextEvent(last.agenda, now); return !!next && !next.allDay && next.at - now <= SOON_MS; },
  };
  const holds = (when, data, was = false) => !!HOLDS[when]?.(data, was);

  /** How much of the edge is lit, 0 to 1, or null when there is nothing to show (no timer, no song). */
  function follow(name, { last, now, position }) {
    const said = Read.read(name, { last, now, position }, NO_WORDS);
    const none = !said || said.level === null || (name === 'timer' && !said.level);
    return { level: none ? null : said.level, hot: !none && !!said.hot };
  }

  // What has to be asked for while one of them is on screen; the rest comes on the stream by itself.
  const ASKS = { rain: 'weather', event: 'agenda', timer: 'timers', volume: 'audio' };
  // Those that change with the clock and not only with the readings.
  const TICKING = ['timer', 'music', 'event'];

  const api = { holds, follow, HOLDS, ASKS, TICKING };
  if (typeof window !== 'undefined') window.DecorLiveModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
