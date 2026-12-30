'use strict';

// The three ways to make a widget that the first minutes show (js/first-run/first-make.js), and the real
// widget each one builds there: they ship with Xenon (server/sdk-example/my-*), with the few things the
// person changes. The words the neon starts with follow the starter layout they chose. Pure but for the
// words of the app.
(() => {
  const COLORS = Object.freeze([
    { color: '#ff4fa3', name: 'fm_c_pink' }, { color: '#ff3b3b', name: 'fm_c_red' }, { color: '#ff7a2f', name: 'fm_c_orange' },
    { color: '#ffc52e', name: 'fm_c_yellow' }, { color: '#6be675', name: 'fm_c_green' }, { color: '#34d8ff', name: 'fm_c_blue' },
  ]);
  const SATURDAY = 6;
  const WORDS_MAX = 24;
  // What the neon sign says to begin with, by starter layout. Signs like these read the same everywhere.
  const SIGNS = Object.freeze({
    gaming: 'GG', friends: 'GG', streaming: 'ON AIR', coding: 'SHIP IT', work: 'FOCUS', study: 'FOCUS',
    music: 'LOUD', football: 'GOAL!', cooling: 'COOL', monitoring: 'COOL', home: 'HOME',
  });

  const two = (n) => String(n).padStart(2, '0');
  const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  function nextSaturday(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((SATURDAY - now.getDay() + 7) % 7 || 7));
  }

  // `fields`: what the person changes, by option of the widget's manifest: 'words' | 'day' | 'color'.
  // `link`: where the real thing is; Bit's is the chat.
  const WAYS = Object.freeze({
    bit: { name: 'Bit', pkg: 'my-neon', fields: ['words', 'color'], ask: 'fm_f_words', link: '', start: (preset) => ({ words: SIGNS[preset] || 'HELLO', color: COLORS[0].color }) },
    maker: { name: 'Xenon Maker', pkg: 'my-countdown', fields: ['words', 'day', 'color'], ask: 'fm_f_what', link: 'https://xenon-app.com/maker/', start: () => ({ words: t('fm_weekend'), day: dayOf(nextSaturday()), color: COLORS[3].color }) },
    code: { name: '', pkg: 'my-drink', fields: ['color'], ask: '', link: 'https://xenon-app.com/create/#mcp', start: () => ({ color: COLORS[2].color }) },
  });

  window.FirstMakeKit = Object.freeze({ WAYS, COLORS, WORDS_MAX, nextSaturday, dayOf });
})();
