'use strict';

// The three ways to make a widget that the first minutes show (js/first-run/first-make.js), and the real
// widget Bit's and the code's build there: they ship with Xenon (server/sdk-example/my-*), with the few things
// the person changes. The words the neon starts with follow the starter layout they chose. Pure but for the
// words of the app.
(() => {
  const COLORS = Object.freeze([
    { color: '#ff4fa3', name: 'fm_c_pink' }, { color: '#ff3b3b', name: 'fm_c_red' }, { color: '#ff7a2f', name: 'fm_c_orange' },
    { color: '#ffc52e', name: 'fm_c_yellow' }, { color: '#6be675', name: 'fm_c_green' }, { color: '#34d8ff', name: 'fm_c_blue' },
  ]);
  const WORDS_MAX = 24;
  // What the neon sign says to begin with, by starter layout. Signs like these read the same everywhere.
  const SIGNS = Object.freeze({
    gaming: 'GG', streaming: 'ON AIR', coding: 'SHIP IT', work: 'FOCUS', study: 'FOCUS',
    music: 'LOUD', football: 'GOAL!', cooling: 'COOL', monitoring: 'COOL', home: 'HOME',
  });

  // `fields`: what the person changes, by option of the widget's manifest: 'words' | 'color'.
  // `link`: where the real thing is; Bit's is the chat. `film`: no widget of its own, but the real Xenon Maker
  // recorded at work (tools/first-run-shots/maker.mjs).
  const WAYS = Object.freeze({
    bit: { name: 'Bit', pkg: 'my-neon', fields: ['words', 'color'], ask: 'fm_f_words', link: '', start: (preset) => ({ words: SIGNS[preset] || 'HELLO', color: COLORS[0].color }) },
    maker: { name: 'Xenon Maker', film: Object.freeze({ src: 'assets/first-make/maker.webm', poster: 'assets/first-make/maker.webp' }), link: 'https://xenon-app.com/maker/' },
    code: { name: '', pkg: 'my-drink', fields: ['color'], ask: '', link: 'https://xenon-app.com/create/#mcp', start: () => ({ color: COLORS[2].color }) },
  });

  window.FirstMakeKit = Object.freeze({ WAYS, COLORS, WORDS_MAX });
})();
