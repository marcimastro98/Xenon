'use strict';
// The screens of a Linux desktop and where each one sits, from `xrandr --listmonitors`: real X11,
// and the XWayland most Wayland desktops run, both answer it. Bounds in pixels, the space x11grab
// takes. No X display, or no xrandr, is an empty list: the caller then takes the whole screen.

const { run } = require('./linux-read.js');

// " 0: +*eDP-1 1920/344x1080/194+0+0  eDP-1": index, flags (* = primary), name, w/mm x h/mm + x + y;
// a screen left of the origin prints "+-2560+0".
const MONITOR_LINE = /^\s*(\d+):\s+\+?(\*?)(\S+)\s+(\d+)\/\d+x(\d+)\/\d+\+(-?\d+)\+(-?\d+)/;

/**
 * @param {string} text the output of `xrandr --listmonitors`
 * @returns {{ index: number, x: number, y: number, width: number, height: number, primary: boolean, name: string }[]}
 */
function parseListMonitors(text) {
  const rows = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = MONITOR_LINE.exec(line);
    if (!m) continue;
    const [width, height, x, y] = [m[4], m[5], m[6], m[7]].map(Number);
    if (!(width > 0) || !(height > 0)) continue;
    rows.push({ index: rows.length, x, y, width, height, primary: m[2] === '*', name: m[3] });
  }
  if (rows.length && !rows.some((r) => r.primary)) rows[0].primary = true;
  return rows;
}

async function screens() {
  if (!process.env.DISPLAY) return [];
  try { return parseListMonitors(await run('xrandr', ['--listmonitors'], 4000)); } catch { return []; }
}

module.exports = { screens, parseListMonitors };
