'use strict';

// The parts of a package Bit can write besides theme, pages, decks, bg, topbar and widgets
// (js/presets/bundle-contents.js): an icon pack, widgets on the desktop, a pump screen's setup
// and Bit's own outfit. Each is read as the import reads it, and what the import would drop is
// said in the report. A sound pack is audio, which Bit cannot write, so it stays out.

const BundleContents = require('../js/presets/bundle-contents.js');
const PumpFaces = require('../js/pump/pump-faces.js');
const Wardrobe = require('../../packages/core/src/bit-wardrobe.js');
const { note, fail, isObject } = require('./ai-preset-diff.js');
const { join } = require('./ai-preset-checks.js');
const { checkIcons } = require('./ai-preset-packages.js');

function checkDesktop(list, ctx) {
  if (!Array.isArray(list)) { fail(ctx.report, join(ctx.path, 'desktop'), 'bad_part', 'desktop is a list of {widget, surface, position, size, show}'); return null; }
  const kept = BundleContents.readDesktop(list);
  list.forEach((raw, i) => {
    if (i >= BundleContents.MAX_DESKTOP) note(ctx.report, { path: 'desktop[' + i + ']', issue: 'dropped', was: raw, why: 'at most ' + BundleContents.MAX_DESKTOP });
  });
  if (kept.length < Math.min(list.length, BundleContents.MAX_DESKTOP)) {
    note(ctx.report, { path: 'desktop', issue: 'dropped', was: (list.length - kept.length) + ' of ' + list.length + ' placements', why: 'each needs "widget": a built-in tile id or a package id' });
  }
  return kept.length ? kept : undefined;
}

function checkPump(raw, ctx) {
  const setup = isObject(raw) ? BundleContents.readPump(raw) : null;
  if (!setup || !PumpFaces.normalizeFace(setup.base)) {
    fail(ctx.report, join(ctx.path, 'pump'), 'bad_part', 'pump needs base: {face: ' + PumpFaces.FACES.join('|') + '} and stays under 8000 characters');
    return null;
  }
  return setup;
}

// Bit wears only what the person owns, so an unknown item would only ever be skipped.
function checkOutfit(list, ctx) {
  const worn = BundleContents.readOutfit(list);
  const known = worn.filter((id) => Wardrobe.item(id));
  if (!Array.isArray(list) || known.length < list.length) {
    note(ctx.report, { path: 'outfit', issue: 'dropped', was: list, why: 'item ids from Bit\'s wardrobe, at most ' + BundleContents.MAX_OUTFIT + ', each once' });
  }
  return known.length ? known : undefined;
}

// Adds the parts `data` names to `out`; false when one is wrong enough to stop.
function checkBundleParts(data, out, ctx) {
  const part = (key) => Object.assign({}, ctx, { path: join(ctx.path, key) });
  // An icon pack with no icons is left out, as the import would; a broken one stops the build.
  if (data.icons !== undefined && !(isObject(data.icons) && Array.isArray(data.icons.icons) && data.icons.icons.length)) {
    note(ctx.report, { path: 'icons', issue: 'dropped', was: data.icons, why: 'icons is an icon pack: {manifest, icons} (preset_reference icons)' });
  } else if (data.icons !== undefined) {
    const icons = checkIcons(data.icons, part('icons'));
    if (!icons) return false;
    out.icons = icons;
  }
  /** @type {Record<string, (raw: any, ctx: any) => any>} */
  const steps = { desktop: checkDesktop, pump: checkPump, outfit: checkOutfit };
  for (const key of Object.keys(steps)) {
    if (data[key] === undefined) continue;
    const res = steps[key](data[key], ctx);
    if (res === null) return false;
    if (res !== undefined) out[key] = res;
  }
  return true;
}

module.exports = { checkBundleParts };
