// The one switch for Bit and the AI (js/bit-companion/bit-ai-switch.js): its row first in Settings → Bit,
// that page with them off (only the switch is left), and the dashboard with them off (the Agenda out from behind
// Playback in the chat's place, packages/core/src/bit-ai-layout.js; on every screen with `bit-ai-off`); `tab` first
// makes the chat a tab of the playback tile, with the weather in its own place, so the shot shows the tab taken out. The way out at Bit's birth is in the `bit-birth` scene. scenes.mjs
// spreads these in. Run inside the page, so it takes its options as the scene's `arg`. Every value is made up.
/* global BitApp, openSettings, getDashboardLayout, saveDashboardLayout, applyDashboardLayout, updateWeatherForecastDays */

async function switched({ off = false, settings = false, tab = false, days = 0 } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && !BitApp.state(); i++) await pause(100);
  for (let i = 0; i < 40 && !window.BitAiSwitch; i++) await pause(100); // it comes with Bit's other files
  if (tab) {
    const layout = getDashboardLayout();
    const g = layout.groups['media-group'];
    Object.assign(layout.widgets.weather, layout.widgets.chat, { visible: true });
    Object.assign(g, { members: ['media', 'agenda', 'chat'], active: 'chat', autoTabByMedia: false });
    saveDashboardLayout(layout);
    applyDashboardLayout();
    if (days) updateWeatherForecastDays(days); // the tall weather with every day, next to the three of a new install
    await pause(600);
  }
  if (off) await window.BitAiSwitch.set(false);
  if (settings) openSettings('ai');
  await pause(900);
  return settings ? '.settings-ai-group' : 'body';
}

const BIT = {
  ok: true, hatched: true, stage: 'baby', founder: false, everywhere: true, reactionsPerHour: 6,
  prefs: { place: 'topbar', reactions: 'normal', sounds: false, classic: false, setup: true, met: true, desk: 'off', deskScreens: [] },
  seed: '0123456789abcdef', number: 1284, local: false, born: '2026-11-27T09:00:00.000Z', name: 'Nova', worn: [], owned: [], days: 3, traits: [], items: [],
};
// The weather of the `tab` scenes: an invented afternoon, with its days as the real one has them.
const WEATHER = {
  ok: true, stale: false, location: 'Lakeside', tempC: 14, feelsC: 12, condition: 'Partly cloudy', windKph: 9, precipMM: 0,
  humidity: 61, uv: 2, aqi: 18, visibility: 10, pressure: 1016, cloudCover: 40, pm25: 6, pm10: 11, sunrise: '07:31', sunset: '16:44',
  hourly: ['Partly cloudy', 'Cloudy', 'Cloudy', 'Rain', 'Rain', 'Cloudy'].map((condition, i) => ({ time: `${15 + i}:00`, tempC: 14 - i, condition, precipChance: condition === 'Rain' ? 70 : 10 })),
  forecast: [[8, 14, 'Partly cloudy'], [7, 12, 'Rain'], [6, 11, 'Rain'], [5, 12, 'Cloudy'], [6, 13, 'Clear'], [7, 15, 'Clear'], [8, 14, 'Partly cloudy']]
    .map(([minC, maxC, condition], i) => ({ date: `2026-12-0${i + 1}`, minC, maxC, condition })),
};
// What the server answers once the switch is off (server/bit/handlers.js withoutBit) comes after the save.
const routes = (off) => ({ '/api/bit': off ? { ok: false, error: 'bit_off', bit: { ok: false, off: true } } : { bit: BIT }, '/settings': { ok: true, rev: 1 }, '/weather?**': WEATHER });
const scene = (off, settings, tab = false, sizes = ['desk', 'phone']) => ({ sizes, crop: settings, routes: routes(off), open: switched, arg: { off, settings, tab } });

export const bitAiScenes = {
  'bit-ai-settings': scene(false, true),
  'bit-ai-off-settings': scene(true, true),
  'bit-ai-off': scene(true, false, false, ['desk', 'phone', 'monitor', 'edge', 'small-side']),
  'bit-ai-tab': scene(false, false, true),
  'bit-ai-off-tab': scene(true, false, true, ['desk', 'phone', 'monitor']),
  'bit-ai-off-tab-week': { ...scene(true, false, true, ['desk', 'monitor']), arg: { off: true, settings: false, tab: true, days: 7 } },
};
