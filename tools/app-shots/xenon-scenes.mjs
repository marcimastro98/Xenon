// Xenon, one place (js/xenon-pages.js): a section of the menu and a page of Settings
// under one rail, with the menu's invented answer (tools/menu-shots/fixture.mjs).
// scenes.mjs spreads these in.
/* global openSettings */

import { createRequire } from 'node:module';
import { menuState, PHONES } from '../menu-shots/fixture.mjs';

const XenonMenu = createRequire(import.meta.url)('../../server/menu/xenon-menu.js');
const XENON_ROUTES = { '/xenon-menu': { ...XenonMenu.compose(menuState()), altGrKeys: [] }, '/api/remote-access/status': { devices: PHONES } };
const XENON_SIZES = ['desk', 'phone', 'edge'];
export const xenonScenes = {
  'xenon-screens': { routes: XENON_ROUTES, sizes: XENON_SIZES, open: async () => { openSettings('screens'); await new Promise((r) => setTimeout(r, 1500)); return null; } },
  'xenon-capture': { routes: XENON_ROUTES, sizes: XENON_SIZES, open: async () => { openSettings('capture'); await new Promise((r) => setTimeout(r, 1500)); return null; } },
  // Fans is in beta: the mark in the rail and the line under the page's name.
  'xenon-airflow': { routes: XENON_ROUTES, sizes: XENON_SIZES, open: async () => { openSettings('airflow'); await new Promise((r) => setTimeout(r, 1500)); return null; } },
  'xenon-weather': { routes: XENON_ROUTES, sizes: XENON_SIZES, open: async () => { openSettings('weather'); await new Promise((r) => setTimeout(r, 1500)); return null; } },
};
