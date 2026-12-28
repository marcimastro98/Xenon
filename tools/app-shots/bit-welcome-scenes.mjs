// Bit's empty chat (js/ai/bit-welcome.js) in a language: the hello and the four things to ask, on a PC with games and
// lights or with nothing, and what the new creation costs. SHOT_DAY picks the day (even or odd: they differ),
// SHOT_LOOK=light the light look. scenes.mjs spreads these in.
/* global setAppearance, setLang, hubSettings, updateMediaChatKeyState, BitChatFull, _aiRenderWelcomeIfEmpty */

async function welcome({ lang = 'it', look = '' } = {}) {
  if (look === 'light') setAppearance('light');
  setLang(lang);
  hubSettings.aiProvider = 'xenon';
  updateMediaChatKeyState();
  // The chat where it is, or in its sheet when the layout has no chat tile.
  BitChatFull.ask('');
  _aiRenderWelcomeIfEmpty();
  await new Promise((r) => setTimeout(r, 600));
  return BitChatFull.isOpen() ? '.bit-sheet' : '#media-pane-chat';
}

const BALANCE = { ok: true, balance: 300, included: 300, monthly: 300, topup: 0 };
const GAMES = { ok: true, played: 'Copper Tide: The Long Way Home', unopened: 7, lights: true };
const NOTHING = { ok: true, played: '', unopened: 0, lights: false };
const week = (name) => ({ ok: true, balance: 21, included: 0, monthly: 0, topup: 30, wallet: true, welcomeUntil: Math.round(Date.now() / 1000) + 4 * 86400, week: { asked: 5, made: !!name, name } });
const DAY = Number(process.env.SHOT_DAY || 0);
const scene = (lang, sizes, { pc = GAMES, balance = BALANCE } = {}) => ({
  sizes, crop: true, routes: { '/api/ai/xenon/balance': balance, '/api/ai/starters': pc }, open: welcome, arg: { lang, look: process.env.SHOT_LOOK || '' },
  init: `{ const now = Date.now; Date.now = () => now() + ${DAY * 86400e3}; const D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now()); } }; }`,
});

export const bitWelcomeScenes = {
  'bit-welcome-it': scene('it', ['desk', 'phone', 'edge']),
  'bit-welcome-de': scene('de', ['desk']),
  'bit-welcome-ja': scene('ja', ['edge']),
  'bit-welcome-bare': scene('it', ['desk', 'phone'], { pc: NOTHING }),
  'bit-welcome-week': scene('it', ['desk', 'phone'], { balance: week('') }),
  'bit-welcome-week-made': scene('it', ['desk', 'phone'], { balance: week('Coffee Clock') }),
};
