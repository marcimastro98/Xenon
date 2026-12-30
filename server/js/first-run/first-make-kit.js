'use strict';

// The three widgets a new install can make in the first minutes (js/first-run/first-make.js): real ones,
// that ship with Xenon (server/sdk-example/my-*), each with the few things the person changes. Which one
// comes first, and the words it starts with, follow the starter layout they chose. Pure but for the
// words of the app.
(() => {
  const COLORS = Object.freeze(['#ff4fa3', '#ff3b3b', '#ff7a2f', '#ffc52e', '#6be675', '#34d8ff', '#7c6cff']);
  const SATURDAY = 6;
  const WORDS_MAX = 24;
  // What a neon sign says to begin with, by starter layout. Signs like these read the same everywhere.
  const SIGNS = Object.freeze({
    gaming: 'GG', friends: 'GG', streaming: 'ON AIR', coding: 'SHIP IT', work: 'FOCUS', study: 'FOCUS',
    music: 'LOUD', football: 'GOAL!', cooling: 'COOL', monitoring: 'COOL', home: 'HOME',
  });
  const LEADS = Object.freeze({
    count: ['work', 'study', 'home', 'news', 'football'],
    drink: ['cooling', 'monitoring'],
  });

  const two = (n) => String(n).padStart(2, '0');
  const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  function nextSaturday(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((SATURDAY - now.getDay() + 7) % 7 || 7));
  }

  // `fields`: what the person changes, by option of the widget's manifest: 'words' | 'day' | 'color'.
  const KINDS = Object.freeze({
    neon: { pkg: 'my-neon', fields: ['words', 'color'], ask: 'fm_f_words', start: (preset) => ({ words: SIGNS[preset] || 'HELLO', color: COLORS[0] }) },
    count: { pkg: 'my-countdown', fields: ['words', 'day', 'color'], ask: 'fm_f_what', start: () => ({ words: t('fm_weekend'), day: dayOf(nextSaturday()), color: COLORS[3] }) },
    drink: { pkg: 'my-drink', fields: ['color'], ask: '', start: () => ({ color: COLORS[2] }) },
  });

  /** The three, the one that suits the chosen layout first. */
  function order(preset) {
    const lead = Object.keys(LEADS).find((kind) => LEADS[kind].includes(preset)) || 'neon';
    return [lead, ...Object.keys(KINDS).filter((kind) => kind !== lead)];
  }

  window.FirstMakeKit = Object.freeze({ KINDS, COLORS, WORDS_MAX, order, nextSaturday, dayOf });
})();
