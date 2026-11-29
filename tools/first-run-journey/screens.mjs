// The screens Xenon promises to fill, for look.mjs: the Xeneon Edge both ways, the sensor-panel
// bars (docs/sensor-panel.html), desk monitors from a laptop to an ultrawide, a monitor stood on
// its side, a tablet and a phone held both ways. `scrolls` marks the sizes where the page scrolls on
// purpose, so only a tile wider than the screen is wrong there: a phone (one column) and an upright
// tablet under 1200px tall, which keeps the tablet layout (server/js/phone/phone-view.js PORTRAIT_MIN_H).
// Tested in server/test/first-run-journey-tool.test.mjs.

export const SCREENS = Object.freeze({
  edge: { width: 2560, height: 720 },
  'edge-upright': { width: 720, height: 2560 },
  bar: { width: 1920, height: 480 },
  'small-bar': { width: 1280, height: 400 },
  laptop: { width: 1366, height: 768 },
  monitor: { width: 1920, height: 1080 },
  qhd: { width: 2560, height: 1440 },
  ultrawide: { width: 3440, height: 1440 },
  'monitor-upright': { width: 1080, height: 1920 },
  tablet: { width: 1180, height: 820, isMobile: true, hasTouch: true },
  'tablet-upright': { width: 820, height: 1180, isMobile: true, hasTouch: true, scrolls: true },
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true, scrolls: true },
  'phone-side': { width: 844, height: 390, isMobile: true, hasTouch: true, scrolls: true },
});

/**
 * The screens a look is taken at: "all", names joined by commas, or one WIDTHxHEIGHT.
 * @param {string} asked
 * @returns {{ name: string, width: number, height: number, isMobile?: boolean, hasTouch?: boolean, scrolls?: boolean }[]}
 */
export function screensFor(asked) {
  if (asked === 'all') return Object.entries(SCREENS).map(([name, s]) => ({ name, ...s }));
  const custom = /^(\d{3,4})x(\d{3,4})$/.exec(asked);
  if (custom) return [{ name: asked, width: Number(custom[1]), height: Number(custom[2]) }];
  return asked.split(',').map((name) => {
    if (!Object.hasOwn(SCREENS, name)) throw new Error(`unknown screen "${name}": all, WIDTHxHEIGHT or ${Object.keys(SCREENS).join(', ')}`);
    return { name, ...SCREENS[name] };
  });
}
