'use strict';
// What a widget page on the desktop needs to draw its glass (js/layers/layer-glass.js): the picture
// the OS shows behind it and where that picture sits, in physical pixels from the window's top-left
// (the window covers the work area). From the OS reading (windows.js) and the screens the shell
// reported (layers/layers-host.js). Pure; picture.js looks at the files.

// A window over this share of a monitor or more (an animated wallpaper, Xenon's own scene): the
// wallpaper is not what shows there, so that monitor keeps the plain sheet.
const COVER_SHARE = 0.5;
const POSITIONS = new Set(['center', 'tile', 'stretch', 'fit', 'fill', 'span']);

/** @typedef {[number, number, number, number]} Box left, top, right, bottom */

/** The screen a page's key names ('' is the main one), as the shell reported it. */
function screenOf(monitors, key) {
  const list = Array.isArray(monitors) ? monitors : [];
  const m = key ? list.find((s) => s.key === key) : list.find((s) => s.primary);
  return m && Number.isInteger(m.x) && Number.isInteger(m.width) ? m : null;
}

/** The OS's monitor for that screen: the same rectangle, else the one holding its centre. */
function monitorFor(reading, screen) {
  const list = Array.isArray(reading?.monitors) ? reading.monitors : [];
  const want = [screen.x, screen.y, screen.x + screen.width, screen.y + screen.height];
  const same = list.find((m) => m.rect.every((v, i) => v === want[i]));
  if (same) return same;
  const cx = screen.x + screen.width / 2;
  const cy = screen.y + screen.height / 2;
  return list.find(({ rect: r }) => cx >= r[0] && cx < r[2] && cy >= r[1] && cy < r[3]) || null;
}

const area = (/** @type {Box} */ b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);

function coveredBy(rect, over) {
  const whole = area(rect);
  return whole > 0 && (Array.isArray(over) ? over : []).some((o) => {
    const cut = [Math.max(rect[0], o[0]), Math.max(rect[1], o[1]), Math.min(rect[2], o[2]), Math.min(rect[3], o[3])];
    return area(/** @type {Box} */ (cut)) >= whole * COVER_SHARE;
  });
}

// The bounds of every monitor together: a spanned or tiled picture is laid on these.
function desktopOf(monitors) {
  return monitors.reduce((b, { rect: r }) => [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])],
    [Infinity, Infinity, -Infinity, -Infinity]);
}

// COLORREF is 0x00BBGGRR.
function hexOf(colorref) {
  const n = Number(colorref) >>> 0;
  const byte = (/** @type {number} */ v) => (v & 0xff).toString(16).padStart(2, '0');
  return '#' + byte(n) + byte(n >> 8) + byte(n >> 16);
}

/** [x, y, w, h] of `b` from `origin`'s top-left. */
const from = (/** @type {Box} */ b, /** @type {Box} */ origin) => [b[0] - origin[0], b[1] - origin[1], b[2] - b[0], b[3] - b[1]];

/**
 * The file to show behind one monitor. Windows keeps a copy of the picture it shows (`shownCopy`),
 * good when the original was moved away, but only while every monitor shows the same one.
 */
function fileFor(monitor, reading, shownCopy, exists) {
  if (monitor.file && exists(monitor.file)) return monitor.file;
  const files = new Set(reading.monitors.map((m) => m.file));
  return shownCopy && files.size === 1 ? shownCopy : '';
}

/**
 * The answer for one page: `{ glass }`, or `{ glass: null, why }` and the page keeps its sheet.
 * `pictureOf(file)` gives the address the picture is served at ('' when it cannot be).
 * @param {{ reading: any, monitors: any[], key: string, pictureOf: (file: string) => string,
 *   shownCopy?: string, exists?: (file: string) => boolean }} args
 */
function answer({ reading, monitors, key, pictureOf, shownCopy = '', exists = () => true }) {
  if (!reading?.ok) return { glass: null, why: reading?.error === 'unsupported' ? 'unsupported' : 'unread' };
  if (reading.transparency === false) return { glass: null, why: 'transparency_off' };
  const screen = screenOf(monitors, key);
  const monitor = screen && monitorFor(reading, screen);
  if (!monitor) return { glass: null, why: 'unknown_screen' };
  if (coveredBy(monitor.rect, reading.over)) return { glass: null, why: 'covered' };
  const work = monitor.work || monitor.rect;
  const file = fileFor(monitor, reading, shownCopy, exists);
  return {
    glass: {
      picture: file ? pictureOf(file) : '',
      color: hexOf(reading.color),
      position: POSITIONS.has(reading.position) ? reading.position : 'fill',
      monitor: from(monitor.rect, work),
      desktop: from(/** @type {Box} */ (desktopOf(reading.monitors)), work),
    },
  };
}

module.exports = { answer, screenOf, monitorFor, coveredBy, hexOf, fileFor, COVER_SHARE };
