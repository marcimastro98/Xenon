// The Xenon menu's window on a Mac, its title bar folded into the page (the shell's title_bar.rs
// `fold_menu`): the band of the window buttons told as `--mac-titlebar`, and three dots drawn
// where the buttons sit (about: their real place moves a little between macOS versions), so a
// shot shows what they would cover. The menu itself, Settings and the Store as the window shows
// them (`?panel=sheet`, js/ai/sheet-page.js). scenes.mjs spreads these in.
/* global openSettings */

import { createRequire } from 'node:module';
import { menuState, PHONES } from '../menu-shots/fixture.mjs';

const XenonMenu = createRequire(import.meta.url)('../../server/menu/xenon-menu.js');
const ROUTES = { '/xenon-menu': { ...XenonMenu.compose(menuState()), altGrKeys: [] }, '/api/remote-access/status': { devices: PHONES } };
const SIZES = ['desk'];
const BAND = 28;

/** As the shell does once the page is there (title_bar.rs `tell_page`): the band, and the three buttons over it. */
function macBand(band) {
  if (window.top !== window) return;
  addEventListener('DOMContentLoaded', () => {
    document.documentElement.style.setProperty('--mac-titlebar', `${band}px`);
    const dots = document.createElement('div');
    dots.style.cssText = `position:fixed;z-index:2147483647;left:0;top:0;width:100%;height:${band}px;pointer-events:none;outline:1px dashed rgba(255,0,200,.6)`;
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => {
      const d = document.createElement('i');
      d.style.cssText = `position:absolute;top:${band / 2 - 6}px;left:${14 + i * 20}px;width:12px;height:12px;border-radius:50%;background:${c}`;
      dots.append(d);
    });
    document.body.append(dots);
  });
}

const scene = (path, open) => ({ routes: ROUTES, sizes: SIZES, path, init: { content: `(${macBand})(${BAND})` }, open });

export const macWindowScenes = {
  'mac-menu': scene('menu.html', async () => { await new Promise((r) => setTimeout(r, 1500)); return null; }),
  'mac-settings': scene('?panel=sheet&open=settings', async () => { await new Promise((r) => setTimeout(r, 1500)); return null; }),
  'mac-store': scene('?panel=sheet&open=store', async () => { await new Promise((r) => setTimeout(r, 2500)); return null; }),
};
