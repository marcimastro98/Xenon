'use strict';
// The screens of a Mac and where each one sits, read from AppKit through osascript's JavaScript:
// NSScreen needs no permission. Bounds are in points with the origin at the top-left corner of the
// main screen, the space `screencapture -R` takes.

const { runSoft } = require('./darwin-read.js');

const SCREENS_JXA = [
  'ObjC.import("AppKit");',
  'var s = $.NSScreen.screens, o = [];',
  'for (var i = 0; i < s.count; i++) { var c = s.objectAtIndex(i), f = c.frame;',
  'o.push([f.origin.x, f.origin.y, f.size.width, f.size.height, c.localizedName.js].join("|")); }',
  'o.join("\\n")',
].join(' ');

/**
 * AppKit frames have their origin at the BOTTOM-left of the main screen (the first one, the one
 * with the menu bar); a capture region counts from the top-left, so y is turned over.
 * @param {string} text one "x|y|width|height|name" line per screen
 * @returns {{ index: number, x: number, y: number, width: number, height: number, primary: boolean, name: string }[]}
 */
function parseScreens(text) {
  const rows = String(text || '').split(/\r?\n/)
    .map((line) => line.split('|'))
    .filter((parts) => parts.length >= 4)
    .map(([x, y, w, h, ...name]) => ({ x: Number(x), y: Number(y), width: Number(w), height: Number(h), name: name.join('|').trim() }))
    .filter((r) => [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0);
  if (!rows.length) return [];
  const mainHeight = rows[0].height;
  return rows.map((r, index) => ({
    index,
    x: Math.round(r.x),
    y: Math.round(mainHeight - (r.y + r.height)),
    width: Math.round(r.width),
    height: Math.round(r.height),
    primary: index === 0,
    name: r.name || `Display ${index + 1}`,
  }));
}

async function screens() {
  return parseScreens(await runSoft('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SCREENS_JXA], 4000));
}

module.exports = { screens, parseScreens };
