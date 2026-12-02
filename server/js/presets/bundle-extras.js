'use strict';

// The parts of a package that live on this PC rather than on the dashboard: an icon pack, a
// sound pack, widgets on the desktop, a pump screen's setup and Bit's outfit
// (js/presets/bundle-contents.js reads them). preset-share.js asks this file to:
//   candidates()            what this PC could put in a new package
//   pickerRows(...)         their rows in "Create a package" (all off by default)
//   build(picked, ids)      the data for the rows picked
//   previewInto(body, data) the import window's choices for them, and what will not apply here
//   pumpStyleShapes(widgets) the shapes its pump screen styles draw (the pump's choice covers them)
// The theme on the PC's lights, the last choice of the window, is js/presets/theme-lights.js.
//   apply(data, tx, deps)   install them, each through the path that checks it on the server
// Ownership never travels: Bit wears only the clothes the person already has.
(() => {
  const BC = window.BundleContents;
  const tr = (key, fallback) => (typeof window.t === 'function' ? window.t(key, fallback) : fallback);
  const origin = () => (typeof SERVER === 'string' ? SERVER : '');
  const settings = () => (typeof hubSettings === 'object' && hubSettings ? hubSettings : {});

  async function getJson(path) {
    try {
      const res = await fetch(origin() + path, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }
  async function postJson(path, body) {
    try {
      const res = await fetch(origin() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      return res.ok && d?.ok !== false ? d : null;
    } catch { return null; }
  }

  // A placement's spot and size as the layerPlace action names them.
  function positionOf(r) {
    const cx = r.x + r.w / 2; const cy = r.y + r.h / 2;
    const col = cx < 0.34 ? 'left' : cx > 0.66 ? 'right' : '';
    const row = cy < 0.34 ? 'top' : cy > 0.66 ? 'bottom' : '';
    return row && col ? row + '-' + col : row || col || 'center';
  }
  const WIDTHS = [['button', 0.03], ['hud', 0.09], ['small', 0.14], ['medium', 0.2], ['large', 0.3]];
  const sizeOf = (r) => WIDTHS.reduce((best, s) => (Math.abs(s[1] - r.w) < Math.abs(best[1] - r.w) ? s : best))[0];

  function desktopNow() {
    const L = window.LayersModel;
    if (!L) return [];
    return L.normalize(settings().layers).widgets
      .filter((w) => (w.surface === 'desktop' || w.surface === 'overlay') && !w.instance)
      .map((w) => ({ widget: w.kind === 'sdk' ? w.pkg : w.widget, sdk: w.kind === 'sdk', surface: w.surface, position: positionOf(w.rect), size: sizeOf(w.rect), show: w.show }));
  }

  async function candidates() {
    const [pump, bit] = await Promise.all([getJson('/pump'), getJson('/api/bit')]);
    const screens = pump?.screens && typeof pump.screens === 'object' ? Object.values(pump.screens) : [];
    const own = screens.find((s) => s?.set) || null;
    return {
      desktop: desktopNow(),
      pump: own ? BC.readPump(own) : null,
      outfit: BC.readOutfit(Array.isArray(bit?.worn) ? bit.worn : []),
    };
  }

  // Rows for "Create a package": each off until its author picks it.
  function pickerRows(list, ui, cand) {
    const rows = {};
    const add = (part, meta) => {
      const r = ui.checkRow(tr('bundle_has_' + part, part), meta, false, false);
      ui.track(r.cb, part);
      r.row.classList.add('preset-bundle-extras');
      list.appendChild(r.row);
      rows[part] = r.cb;
    };
    if (!cand || !(cand.desktop.length || cand.pump || cand.outfit.length)) return { picked: () => ({}) };
    list.appendChild(ui.groupLabel(tr('bundle_pick_group', 'Desktop, pump and Bit')));
    if (cand.desktop.length) add('desktop', tr('bundle_pick_desktop_meta', '{n} widgets placed').replace('{n}', String(cand.desktop.length)));
    if (cand.pump) add('pump', tr('bundle_pick_pump_meta', 'what your pump screen shows'));
    if (cand.outfit.length) add('outfit', tr('bundle_pick_outfit_meta', 'what Bit wears now, for whoever has the same clothes'));
    return { picked: () => Object.fromEntries(Object.entries(rows).map(([k, cb]) => [k, cb.checked && !cb.disabled])) };
  }

  // A placed Store widget travels only when the package carries that widget.
  function build(picked, cand, widgetIds) {
    const out = {};
    if (!picked || !cand) return out;
    if (picked.desktop) {
      const ids = new Set(widgetIds || []);
      const placed = cand.desktop.filter((p) => !p.sdk || ids.has(p.widget)).map(({ sdk, ...p }) => p);
      if (placed.length) out.desktop = BC.readDesktop(placed);
    }
    if (picked.pump && cand.pump) out.pump = cand.pump;
    if (picked.outfit && cand.outfit.length) out.outfit = cand.outfit;
    return out;
  }

  function choiceRow(body, label, meta, on) {
    const row = document.createElement('label');
    row.className = 'preset-check-row';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = on; cb.disabled = !on;
    const main = document.createElement('span');
    main.className = 'preset-check-main';
    const nm = document.createElement('span');
    nm.className = 'preset-check-name'; nm.textContent = label;
    const mt = document.createElement('span');
    mt.className = 'preset-check-meta'; mt.textContent = meta;
    main.append(nm, mt); row.append(cb, main); body.appendChild(row);
    return { cb, mt, row };
  }

  // A package's pump screen styles (manifest `pumpStyle`; `pump` lists the shapes they draw, true
  // being round and square) read from the packed manifests before anything is installed, so the
  // person chooses whether the style goes on the pump (js/store-catalog/place-installed.js).
  const PUMP_SHAPES = ['round', 'square', 'wide'];
  function packedManifest(w) {
    const files = Array.isArray(w?.payload?.files) ? w.payload.files : [];
    const file = files.find((f) => f && f.path === 'manifest.json' && typeof f.data === 'string');
    if (!file) return null;
    try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0)))); } catch { return null; }
  }
  function pumpStyleShapes(widgets) {
    const shapes = new Set();
    for (const w of Array.isArray(widgets) ? widgets : []) {
      const m = packedManifest(w);
      if (m?.pumpStyle !== true) continue;
      const own = m.pump === true ? ['round', 'square'] : Array.isArray(m.pump) ? m.pump : [];
      for (const s of own) if (PUMP_SHAPES.includes(s)) shapes.add(s);
    }
    return [...shapes];
  }

  // What the pump's choice does: the setup it carries, or its style (in its theme's colours).
  const pumpMeta = (pump, data) => (pump ? tr('bundle_pick_pump_meta', 'what your pump screen shows')
    : data.theme ? tr('bundle_pick_pump_style_theme', "its style, in the theme's colours") : tr('bundle_pick_pump_style', 'its style'));

  // The import window: one choice per part that changes this PC, and the truth about each.
  function previewInto(body, data) {
    const desktop = BC.readDesktop(data.desktop);
    const pump = BC.readPump(data.pump);
    const styled = pumpStyleShapes(data.widgets);
    const outfit = BC.readOutfit(data.outfit);
    const TL = window.ThemeLights;
    const lights = !!TL && !!TL.accentOf(data.theme);
    if (!desktop.length && !pump && !styled.length && !outfit.length && !lights) return () => ({});
    const list = document.createElement('div');
    list.className = 'preset-check-list preset-bundle-extras';
    body.appendChild(list);
    const rows = {};
    if (desktop.length) rows.desktop = choiceRow(list, tr('bundle_apply_desktop', 'Put its widgets on my desktop'), tr('bundle_pick_desktop_meta', '{n} widgets placed').replace('{n}', String(desktop.length)), true);
    if (pump || styled.length) rows.pump = choiceRow(list, tr('bundle_apply_pump', 'Set up my pump screen with it'), pumpMeta(pump, data), true);
    if (outfit.length) rows.outfit = choiceRow(list, tr('bundle_apply_outfit', 'Dress Bit in it'), tr('bundle_outfit_own', 'Bit puts on only the clothes it already has.'), true);
    if (lights) rows.lights = choiceRow(list, tr('bundle_apply_lights', "Light my PC in the theme's colours"), '', false);
    explainHere(rows, outfit, pump ? null : styled);
    return () => Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.cb.checked && !r.cb.disabled]));
  }

  // What this PC cannot take is said and switched off, never left to fail quietly.
  // `fits`: the shapes a style draws when it is the pump's only part; with no pump of those shapes here the choice is off.
  async function explainHere(rows, outfit, fits) {
    const off = (r, text) => { r.cb.checked = false; r.cb.disabled = true; r.mt.textContent = text; };
    const caps = await getJson('/actions/catalog');
    const has = (cap) => caps?.capabilities?.[cap] !== false;
    if (rows.desktop && !has('layers')) off(rows.desktop, tr('bundle_no_layers', 'Widgets on the desktop are not available on this computer.'));
    if (rows.pump) {
      const pump = await getJson('/pump');
      const screens = pump?.screens && typeof pump.screens === 'object' ? Object.values(pump.screens) : [];
      if (!screens.length) off(rows.pump, tr('bundle_no_pump', 'No pump screen on this computer.'));
      else if (fits && !screens.some((v) => fits.includes(v?.seen?.shape || 'round'))) off(rows.pump, tr('bundle_no_pump_fit', 'No pump screen here has a shape this style draws.'));
    }
    if (rows.outfit) {
      const bit = await getJson('/api/bit');
      const owned = new Set(Array.isArray(bit?.owned) ? bit.owned : []);
      const have = outfit.filter((id) => owned.has(id)).length;
      if (!have) off(rows.outfit, tr('bundle_outfit_none', 'Bit has none of these clothes yet.'));
      else if (have < outfit.length) rows.outfit.mt.textContent = tr('bundle_outfit_some', 'Bit has {n} of these {total} and puts those on.').replace('{n}', String(have)).replace('{total}', String(outfit.length));
    }
    if (rows.lights) window.ThemeLights.say(rows.lights, await getJson('/api/lighting/status'));
  }

  async function placeDesktop(list) {
    let n = 0;
    for (const p of list) {
      const done = await postJson('/actions/run', { type: 'layerPlace', screen: 'main', ...p });
      if (done) n++;
    }
    return n;
  }

  async function setPump(setup) {
    const now = await getJson('/pump');
    const ids = now?.screens ? Object.keys(now.screens) : [];
    let n = 0;
    for (const screen of ids) if (await postJson('/pump', { screen, patch: setup })) n++;
    return n;
  }

  async function dress(outfit) {
    const bit = await getJson('/api/bit');
    const owned = new Set(Array.isArray(bit?.owned) ? bit.owned : []);
    const worn = outfit.filter((id) => owned.has(id));
    if (!worn.length) return 0;
    return (await postJson('/api/bit/wear', { worn })) ? worn.length : 0;
  }

  // { counts: { part: n }, any }. `choose` is the import window's choices; none means all.
  async function apply(data, tx, deps) {
    const d = data && typeof data === 'object' ? data : {};
    const want = (part) => deps.choose?.[part] !== false;
    const counts = {};
    if (BC.readPack(d.icons, 'icons') && await deps.applyIcons(d.icons, tx)) counts.icons = 1;
    if (BC.readPack(d.sounds, 'clips') && await deps.applySounds(d.sounds, tx)) counts.sounds = 1;
    const desktop = BC.readDesktop(d.desktop);
    if (desktop.length && want('desktop')) counts.desktop = await placeDesktop(desktop);
    const pump = BC.readPump(d.pump);
    if (pump && want('pump')) counts.pump = await setPump(pump);
    const outfit = BC.readOutfit(d.outfit);
    if (outfit.length && want('outfit')) counts.outfit = await dress(outfit);
    // Only when ticked: no package carries the lights, so no choice means they stay as they are.
    const accent = window.ThemeLights?.accentOf(d.theme);
    if (accent && deps.choose?.lights === true) await window.ThemeLights.apply(accent);
    const clean = BC.normalize(counts) || {};
    return { counts: clean, any: Object.keys(clean).length > 0 };
  }

  window.BundleExtras = Object.freeze({ candidates, pickerRows, build, previewInto, pumpStyleShapes, apply, positionOf, sizeOf });
})();
