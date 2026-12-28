'use strict';
// The one thing Bit tells a day (server/bit-daily/) in words: the engine sends its kind and the numbers, this file
// gives the sentence, what its buttons say and the question for Bit's AI, in the page's language. Hours, days, sizes
// and degrees are written by Intl, which knows every language's plurals. Pure: no page, no request.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BitDayWords = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const GB = 1024 ** 3;
  const HOUR = 60;
  const FILM = 2 * HOUR;
  // Apollo 11 went into orbit around the Moon 75 h 50 min after its launch (NASA SP-4029, mission timeline).
  const TO_THE_MOON = 76 * HOUR;
  const TITLE_MAX = 60;
  const YEAR = 365;
  const MONTH = 30;

  const short = (text) => (text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1).trimEnd()}…` : text);

  /** @param {{ locale: string, fahrenheit: boolean, appName: (name: string) => string }} page */
  function numbers({ locale, fahrenheit, appName }) {
    const plain = (v, options) => new Intl.NumberFormat(locale, options).format(v);
    const unit = (v, name, digits = 0, display = 'long') => plain(v, { style: 'unit', unit: name, unitDisplay: display, maximumFractionDigits: digits });
    const degrees = (v) => unit(Math.round(v), fahrenheit ? 'fahrenheit' : 'celsius', 0, 'short');
    return {
      hours: (minutes) => unit(Math.max(1, Math.round(minutes / HOUR)), 'hour'),
      days: (n) => unit(n, 'day'),
      time: (days) => (days < YEAR ? unit(Math.max(1, Math.round(days / MONTH)), 'month') : unit(Math.floor(days / YEAR), 'year')),
      ago: (years) => new Intl.RelativeTimeFormat(locale, { numeric: 'always' }).format(-years, 'year'),
      size: (bytes) => unit(bytes / GB, 'gigabyte', bytes < 10 * GB ? 1 : 0, 'short'),
      percent: (n) => plain(Math.abs(n) / 100, { style: 'percent', maximumFractionDigits: 0 }),
      count: (n) => plain(n),
      temperature: (c) => degrees(fahrenheit ? c * 1.8 + 32 : c),
      warmer: (c) => degrees(fahrenheit ? c * 1.8 : c),
      app: appName,
    };
  }

  // Kind -> [the sentence's string, the numbers it takes].
  const SAYS = {
    games: (v, f) => [v.nights ? 'games_late' : `games${than(v.diff)}`,
      { hours: f.hours(v.minutes), films: f.count(Math.round(v.minutes / FILM)), nights: f.count(v.nights), diff: f.hours(Math.abs(v.diff)) }],
    code: (v, f) => [`code${than(v.diff)}`, { hours: f.hours(v.minutes), diff: f.hours(Math.abs(v.diff)) }],
    pc: (v, f) => [v.minutes < TO_THE_MOON ? 'pc' : 'pc_moon', { hours: f.hours(v.minutes), pct: f.percent((v.minutes / TO_THE_MOON) * 100) }],
    hot: (v, f) => [`hot_${v.part === 'gpu' ? 'gpu' : 'cpu'}`, { temp: f.temperature(v.temp), diff: f.warmer(v.diff) }],
    fps: (v, f) => [v.pct > 0 ? 'fps_more' : 'fps_less', { game: f.app(v.game), fps: f.count(v.fps), pct: f.percent(v.pct) }],
    space: (v, f) => ['space', { size: f.size(v.bytes) }],
    full: (v, f) => ['full', { drive: v.drive, days: f.days(v.days) }],
    memory: (v, f) => ['memory', { app: f.app(v.app), size: f.size(v.mb * 1024 ** 2), pct: f.percent(v.pct) }],
    quiet: () => ['quiet', {}],
    unplayed: (v, f) => [v.count > 1 ? 'unplayed' : 'unplayed_one', { count: f.count(v.count), game: short(v.game) }],
    forgotten: (v, f) => ['forgotten', { game: short(v.game), time: f.time(v.days), size: f.size(v.bytes) }],
    back: (v, f) => [v.game ? 'back_game' : v.shots ? 'back_play' : 'back_pics', { ago: f.ago(v.years), game: short(v.game) }],
    oldest: (v) => ['oldest', { year: String(v.year) }],
    met: (v, f) => ['met', { days: f.days(v.days) }],
  };
  const than = (diff) => (diff > 0 ? '_more' : diff < 0 ? '_less' : '');
  // Its button, and what it says once done; its question for the AI, where one is worth asking.
  const GO = Object.freeze({ disk: 'show', look: 'show', reveal: 'show', play: 'play', quiet: 'try' });
  const DONE = Object.freeze({ reveal: 'reveal_done', play: 'play_done', quiet: 'quiet_done' });
  const ASKS = Object.freeze({
    games: 'roast', code: 'roast', pc: 'roast', hot: 'why', fps: 'why', space: 'safe', full: 'why', memory: 'why',
    unplayed: 'which', forgotten: 'worth', met: 'ask_me',
  });
  const askOf = (kind, v) => (kind === 'unplayed' && v.count === 1 ? 'like' : ASKS[kind] || '');

  // A number stays on the line of what it counts; Japanese writes the two without a space. Names are put in after:
  // "Halo 3 ODST" keeps its own.
  const together = (text, locale) => text.replace(/(\d)[ \u00a0\u202f](?=[\p{L}%°])/gu, String(locale).startsWith('ja') ? '$1' : '$1\u00a0');

  const fill = (text, vars) => String(text).replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m));

  /**
   * @param {{ kind: string, vars: any, can?: string, did?: boolean, undo?: boolean }} today
   * @param {{ t: (key: string) => string, locale: string, fahrenheit: boolean, remote?: boolean,
   *   appName: (name: string) => string }} page appName: a program's name as a person writes it; remote: a paired
   *   phone, which starts no program on the PC
   * @returns {{ line: string, go: string, undo: string, ask: string, question: string, note: string } | null} note: what
   *   the engine tells the AI about this question (ai/offered-questions.js); null for a kind this page does not know
   */
  function words(today, page) {
    if (!today || !Object.hasOwn(SAYS, today.kind)) return null;
    const say = (key) => page.t(`bitday_${key}`);
    const v = today.vars || {};
    const [key, vars] = SAYS[today.kind](v, numbers(page));
    const { game, app, ...counts } = vars;
    const counted = together(fill(say(key), { when: say(v.since ? 'since' : 'week'), ...counts }), page.locale);
    const said = fill(counted, { game, app });
    const asks = askOf(today.kind, v);
    const can = page.remote && today.can === 'play' ? '' : today.can;
    return {
      line: today.did && DONE[today.can] ? say(DONE[today.can]) : said,
      go: GO[can] && !today.did ? say(GO[can]) : '',
      undo: today.did && today.undo ? say('undo') : '',
      ask: asks && !today.did ? say(asks) : '',
      question: asks && fill(say('question'), { line: said, ask: say(asks) }),
      note: asks && `day_${asks}`,
    };
  }

  return Object.freeze({ KINDS: Object.freeze(Object.keys(SAYS)), NOTES: Object.freeze([...new Set([...Object.values(ASKS), 'like'])].map((a) => `day_${a}`)), words });
});
