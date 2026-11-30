'use strict';
// The Xenon menu's content (plan §20): one description of its sections,
// read by both places that show the menu (over the main screen, /menu, and the
// dashboard panel), so neither can have a row the other lacks. Pure: server.js
// gathers the state, this turns it into rows; js/menu/xenon-menu.js draws them.
//
// A row is { kind, id, label, ... }. Texts are { key, vars? } (an i18n key),
// { text } (a name the user chose) or a list of those, shown joined by commas. Every change a row makes is an `act`:
//   { run: <Deck action> }   POST /actions/run, the capability validates it
//   { open: <verb> }         gallery, settings:<cat>, dashboard, bit
// Kinds: heading, tile, status, toggle, choice, place, widget, pages, key, mode, button, add, guide, screens, home.
// Nothing here carries a path, a window title or a file name.

const LayersModel = require('../js/layers/layers-model.js');
const Pages = require('../js/menu/xenon-pages.js');
const { SECTIONS } = require('./screen-menu.js');
const { k, comboText, cornerOf, secondsText } = require('./menu-rows.js');
const { nowSection, agoText } = require('./menu-now.js');
const { addChoices } = require('./menu-widgets.js');
const { screensSection } = require('./menu-screens.js');
const { captureSection } = require('./menu-capture.js');
const { keysSection } = require('./menu-keys.js');
const { airflowSection } = require('./menu-airflow.js');

const BUILDERS = Object.freeze({ screens: screensSection, now: nowSection, airflow: airflowSection, capture: captureSection, keys: keysSection });
const ICONS = Object.freeze({ screens: 'screens', now: 'bolt', airflow: 'fan', capture: 'camera', keys: 'keyboard' });
// A section only some PCs have: Fans needs fans Xenon can reach (not a Mac, not a laptop).
const PRESENT = Object.freeze({ airflow: (st) => st.airflow != null });

// → { menuKey, sections: [{ id, icon, title, sub, beta?, rows }] }
// state.bitAi false: Bit and the AI are switched off (settings.bitAi), so nothing opens Bit's chat.
function compose(state) {
  const st = { ...state, layers: LayersModel.normalize(state && state.layers), keys: (state && state.keys) || {} };
  const menu = {
    menuKey: comboText(st.keys.menu),
    sections: SECTIONS.filter((id) => !PRESENT[id] || PRESENT[id](st)).map((id) => ({
      id, icon: ICONS[id], title: k('xmenu_sec_' + id), sub: k('xmenu_sec_' + id + '_sub'), ...(Pages.BETA.includes(id) ? { beta: k('xmenu_sec_' + id + '_beta') } : {}), rows: BUILDERS[id](st),
    })),
  };
  return st.bitAi === false ? withoutChat(menu) : menu;
}

// Every row and button that opens Bit's chat taken out, wherever it sits.
function withoutChat(node) {
  if (Array.isArray(node)) return node.filter((x) => x?.act?.open !== 'chat').map(withoutChat);
  if (!node || typeof node !== 'object') return node;
  return Object.fromEntries(Object.entries(node).map(([key, v]) => [key, withoutChat(v)]));
}

module.exports = { compose, addChoices, cornerOf, secondsText, agoText };
