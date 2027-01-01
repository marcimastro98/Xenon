'use strict';
// An iCUE widget (the folder a `.icuewidget` zip holds, or one iCUE installed) turned into a
// Xenon widget package, as the `{ id, files:[{ path, data }] }` payload `validateWidgetPayload`
// checks and `/sdk/install` writes. The widget's own code is not touched: inline scripts move to
// files unchanged, and `xenon-icue/bridge.js` (a copy of `server/sdk-example/icue-bridge.js`)
// gives it the iCUE globals and plugins it expects, fed by the SDK bridge. `xenon-icue/env.js`
// declares the globals iCUE's own bootstrap declares and carries what the import learned.
// The report lists everything that will not work, for the user to see before installing. Pure.

const crypto = require('node:crypto');
const { hostsOf, localPortsOf, opensSocket } = require('./hosts.js');
const { frameOf } = require('./frames.js');
const { normalizeManifestFiles } = require('../widget-sdk/manifest-files.js');
const { normalizeAssetRelPath } = require('../widget-sdk/package-assets.js');
const { readProperties, readGroups, rewriteHtml, SHARED_DIR } = require('./html.js');
const { rewriteFonts, FONT_DIR } = require('./fonts.js');
const { toOptions, withFill } = require('./options.js');

const ENV_FILE = 'xenon-icue/env.js';
const BRIDGE_FILE = 'xenon-icue/bridge.js';
const KIT_FILE = 'xenon-icue/kit.js';   // what the bridge and the plugin files share; loads first
// fetch and XMLHttpRequest over the host's fetch proxy, for a widget that reaches the network.
const NET_FILE = 'xenon-icue/net.js';
const ENTRY = 'index.html';
const MAX_TRANSLATION_BYTES = 256 * 1024;
const ID_MAX = 41;
const DESCRIPTION_MAX = 200;
const NAME_MAX = 60;
const SHARED_REF_RE = new RegExp(`\\b(?:src|href)\\s*=\\s*["']${SHARED_DIR}/([^"']+)["']`, 'g');

// iCUE plugin modules Xenon gives a widget, and what each needs from the SDK.
const PLUGINS = Object.freeze({
  // `system` stands in for the catalog where a machine has none (a Mac): see the bridge.
  sensorsdataprovider: { global: 'Sensorsdataprovider', streams: ['sensors', 'system'], actions: [] },
  // `file`: the plugin's own file in sdk-example/ (icue-<file>), shipped only to a widget that needs it.
  mediadataprovider: { global: 'Mediadataprovider', streams: ['media'], actions: ['media'], file: 'media' },
  fpsdataprovider: { global: 'Fpsdataprovider', streams: ['perf'], actions: [], file: 'fps' },
  notificationsprovider: { global: 'Notificationsprovider', streams: ['notificationCount'], actions: [], file: 'notifications' },
  linkprovider: { global: 'Linkprovider', streams: [], actions: ['url'], file: 'link' },
  filesystemprovider: { global: 'Filesystemprovider', streams: ['files'], actions: [], file: 'filesystem' },
});

// The tile shape a new tile starts in, from the first device the widget was made for.
const SIZE_BY_DEVICE = Object.freeze({
  dashboard_lcd: 'wide', keyboard_lcd: 'small', pump_lcd: 'small', pump_dashboard_lcd: 'small',
});

// The screens iCUE draws a widget on, per device, as CORSAIR's own widgets name them in their media
// queries: the Xeneon Edge's eight slots, the 1:1 screen of a pump (480x480 from a widget maker's
// README; only its shape matters), the four slots of the 5-inch pump dashboard ("Taiga") and the
// keyboard screen at 248x170. A widget is laid out at the one nearest its tile's shape and scaled
// (manifest `canvas`), so its own media queries match.
const EDGE_SLOTS = [[840, 344], [840, 696], [1688, 696], [2536, 696], [696, 416], [696, 840], [696, 1688], [696, 2536]];
const CANVAS_BY_DEVICE = Object.freeze({
  dashboard_lcd: EDGE_SLOTS,
  pump_lcd: [[480, 480]],
  pump_dashboard_lcd: [[616, 226], [456, 304], [616, 456], [456, 616]],
  keyboard_lcd: [[248, 170]],
});

// The pump screens Xenon offers the widget on (manifest `pump`): a pump's own screen is round or
// square, the 5-inch pump dashboard is wide.
const PUMP_BY_DEVICE = Object.freeze({ pump_lcd: ['round', 'square'], pump_dashboard_lcd: ['wide'] });
function pumpOf(devices) {
  const shapes = (Array.isArray(devices) ? devices : []).flatMap((d) => PUMP_BY_DEVICE[d?.type] || []);
  return [...new Set(shapes)];
}

function canvasOf(devices) {
  const sizes = [];
  for (const d of Array.isArray(devices) ? devices : []) {
    for (const [width, height] of CANVAS_BY_DEVICE[d?.type] || []) {
      if (!sizes.some((c) => c.width === width && c.height === height)) sizes.push({ width, height });
    }
  }
  return sizes;
}

function xenonId(icueId) {
  const slug = String(icueId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `icue-${slug}`.slice(0, ID_MAX).replace(/-+$/, '');
}

function parsePlugin(entry) {
  const m = /^widgetbuilder\.([a-z]+):/.exec(String(entry));
  return m ? m[1] : String(entry);
}

function jsonOf(file) {
  try { return JSON.parse(file.bytes.toString('utf8')); } catch { return null; }
}

// A file a Store package can hold, by the installer's own rule (name and type): an iCUE widget folder often
// carries others (its sources, a README, an icon@2x.png), left out and listed instead of failing the import.
const STORAGE_RE = /\b(localStorage|sessionStorage)\b/;
const READER_RE = /\bFunction\s*\(/;   // a setting read by name with generated code (icue-reader.js)
const codeHas = (files, re) => files.some((f) => /\.(m?js|html?)$/i.test(f.path) && re.test(f.bytes.toString('utf8')));

function servable(relPath) {
  return normalizeAssetRelPath(relPath) === relPath;
}

// A UUID without braces, as iCUE gives one, the same for a widget each time it is converted.
function deviceIdOf(id) {
  const h = crypto.createHash('sha256').update(`xenon-icue-device:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

function envSource(config) {
  const lines = [
    '// Written by the Xenon iCUE import. The globals iCUE declares before a widget runs.',
    'let iCUE_initialized = false;',
    `let uniqueId = ${JSON.stringify(config.uniqueId)};`,
    // iCUE's `device` (device-object.md): the screen showing the widget, known before its scripts run.
    `window.device = { deviceId: ${JSON.stringify(deviceIdOf(config.uniqueId))} };`,
    'let icueEvents = { onDataUpdated: null, onICUEInitialized: null, onUpdateRequested: null };',
    'let tick_offset = 0;',
    'let tick_start = Date.now();',
    'function tick() { return Date.now() - tick_start + tick_offset; }',
  ];
  // The bridge is another script: it reaches these bindings only through accessors written here,
  // because a global `let` cannot be named from a string without eval.
  const vars = [
    '  iCUE_initialized: { get: () => iCUE_initialized, set: (v) => { iCUE_initialized = v; } },',
    '  icueEvents: { get: () => icueEvents },',
  ];
  for (const g of config.plugins) {
    lines.push(`let plugin${g}_initialized = false;`, `let plugin${g}Events = { onInitialized: null };`);
    vars.push(
      `  plugin${g}_initialized: { get: () => plugin${g}_initialized, set: (v) => { plugin${g}_initialized = v; } },`,
      `  plugin${g}Events: { get: () => plugin${g}Events },`,
    );
  }
  lines.push('window.__xenonIcueVars = Object.freeze({', ...vars, '});');
  lines.push(`window.__xenonIcue = ${JSON.stringify(config)};`, '');
  return lines.join('\n');
}

function readPlugins(manifest, report) {
  const globals = [];
  const streams = new Set();
  const actions = new Set();
  const files = [];
  for (const entry of Array.isArray(manifest.required_plugins) ? manifest.required_plugins : []) {
    const name = parsePlugin(entry);
    const plugin = Object.hasOwn(PLUGINS, name) ? PLUGINS[name] : null;
    if (!plugin) { report.plugins.push(String(entry)); continue; }
    globals.push(plugin.global);
    if (plugin.file) files.push(plugin.file);
    for (const s of plugin.streams) streams.add(s);
    for (const a of plugin.actions) actions.add(a);
  }
  return { globals, streams: [...streams], actions: [...actions], files };
}

// The files and folders the widget's `permissions` name, as Xenon's `files`; one Xenon cannot read
// (a path it does not understand) is left out and named in the report.
function filesOf(permissions, report) {
  const files = [];
  for (const p of Array.isArray(permissions) ? permissions : []) {
    if (!p || (p.type !== 'file' && p.type !== 'folder')) continue;
    const one = normalizeManifestFiles([{ kind: p.type, path: p.path }]);
    if (one.ok && files.length < 8) files.push(one.files[0]);
    else report.skipped.push(`${p.type}: ${String(p.path).slice(0, 80)}`);
  }
  return files;
}

function xenonManifest(icue, id, need, options, hosts, files, local) {
  const device = Array.isArray(icue.supported_devices) && icue.supported_devices[0];
  const size = device && SIZE_BY_DEVICE[device.type];
  const canvas = canvasOf(icue.supported_devices);
  const pump = pumpOf(icue.supported_devices);
  const shown = canvas.length ? withFill(options) : options;
  return {
    api: 1,
    id,
    name: String(icue.name || id).slice(0, NAME_MAX),
    version: String(icue.version || '1.0.0'),
    author: String(icue.author || ''),
    description: String(icue.description || '').slice(0, DESCRIPTION_MAX),
    entry: ENTRY,
    ...(need.streams.length ? { streams: need.streams } : {}),
    ...(need.actions.length ? { actions: need.actions } : {}),
    ...(hosts.length ? { hosts } : {}),
    ...local,
    ...(files.length ? { files } : {}),
    ...(shown.length ? { options: shown } : {}),
    ...(size ? { size } : {}),
    ...(canvas.length ? { canvas } : {}),
    ...(pump.length ? { pump } : {}),
  };
}

// The widget's own files that a browser may load, and the files of iCUE's shared `common` folder
// the page names (only those: a package holds at most 40 files).
function widgetFiles(byPath, page, shared, report) {
  const files = new Map();
  for (const [relPath, file] of byPath) {
    if (relPath === 'manifest.json' || relPath === ENTRY) continue;
    if (servable(relPath)) files.set(relPath, file.bytes);
    else report.skipped.push(relPath);
  }
  const named = new Set([...page.html.matchAll(SHARED_REF_RE)].map((m) => m[1]));
  for (const f of shared || []) {
    const rel = f.path.replace(/\\/g, '/');
    if (named.has(rel) && servable(rel)) files.set(`${SHARED_DIR}/${rel}`, f.bytes);
  }
  for (const rel of named) {
    if (!files.has(`${SHARED_DIR}/${rel}`)) report.outside.push(`../common/${rel}`);
  }
  for (const s of page.inline) files.set(s.file, Buffer.from(s.code, 'utf8'));
  files.set(ENTRY, Buffer.from(page.html, 'utf8'));
  return files;
}

// iCUE's built-in fonts swapped for the shipped open ones (fonts.js), in every page and stylesheet.
function withFonts(files, fonts, report) {
  const available = new Set(fonts.keys());
  const used = new Set();
  for (const [relPath, bytes] of files) {
    if (!/\.(css|html?)$/i.test(relPath)) continue;
    const res = rewriteFonts(bytes.toString('utf8'), relPath, available);
    if (!res.used.length && !res.unknown.length) continue;
    files.set(relPath, Buffer.from(res.text, 'utf8'));
    for (const f of res.used) used.add(f);
    report.fonts.push(...res.unknown);
  }
  for (const f of used) files.set(`${FONT_DIR}/${f}`, fonts.get(f));
}

/**
 * @param {{ files: Array<{ path: string, bytes: Buffer }>, shared?: Array<{ path: string, bytes: Buffer }>,
 *   fonts?: Map<string, Buffer>, bridge: Buffer, kit?: Buffer, plugins?: Record<string, Buffer>, net?: Buffer }}
 *   input the widget folder, iCUE's `common` folder, the open fonts (server/assets/fonts/icue), and from
 *   sdk-example/: the bridge, its kit, the plugin files by name (`media` for icue-media.js) and its network part
 */
function convertIcueWidget(input) {
  const byPath = new Map(input.files.map((f) => [f.path.replace(/\\/g, '/'), f]));
  const icue = byPath.has('manifest.json') ? jsonOf(byPath.get('manifest.json')) : null;
  if (!icue || typeof icue !== 'object' || !icue.id) return { ok: false, reason: 'bad_manifest' };
  if (!byPath.has(ENTRY)) return { ok: false, reason: 'missing_entry' };
  const id = xenonId(icue.id);
  const report = { plugins: [], settings: [], handlers: 0, outside: [], skipped: [], fonts: [], network: [], frame: null };
  const need = readPlugins(icue, report);
  const hosts = hostsOf(icue.permissions, input.files, report);
  const localPorts = localPortsOf(icue.permissions, report);
  const local = localPorts.length ? { localPorts, ...(opensSocket(input.files) ? { localAsApp: true } : {}) } : {};
  report.frame = frameOf(input.files, localPorts);
  const declared = filesOf(icue.permissions, report);

  const html = byPath.get(ENTRY).bytes.toString('utf8');
  const translationFile = byPath.get('translation.json');
  const translations = translationFile && translationFile.bytes.length <= MAX_TRANSLATION_BYTES
    ? jsonOf(translationFile) || {} : {};
  const { options, properties, kept } = toOptions(readProperties(html), readGroups(html), translations);
  report.settings = kept;
  const net = (hosts.length || localPorts.length) && input.net ? [NET_FILE] : [];
  // localStorage lives in the widget's Xenon store, read before the widget starts (icue-storage.js).
  const storage = codeHas(input.files, STORAGE_RE) && input.plugins?.storage ? ['storage'] : [];
  if (storage.length) need.files.push('storage');
  if (codeHas(input.files, READER_RE)) need.files.push('reader');
  const pluginFiles = need.files.filter((f) => input.plugins?.[f]).map((f) => `xenon-icue/${f}.js`);
  const page = rewriteHtml(html, { headScripts: [ENV_FILE, KIT_FILE, ...pluginFiles, BRIDGE_FILE, ...net] });
  report.handlers = page.handlers;
  report.outside = page.outside;

  const files = widgetFiles(byPath, page, input.shared, report);
  withFonts(files, input.fonts || new Map(), report);
  const config = { source: { id: String(icue.id), version: String(icue.version || '') }, uniqueId: id,
    plugins: need.globals, properties, translations };
  files.set(ENV_FILE, Buffer.from(envSource(config), 'utf8'));
  files.set(BRIDGE_FILE, input.bridge);
  files.set(KIT_FILE, input.kit || Buffer.from(''));
  for (const f of need.files) if (input.plugins?.[f]) files.set(`xenon-icue/${f}.js`, input.plugins[f]);
  if (net.length) files.set(NET_FILE, /** @type {Buffer} */ (input.net));
  // A place left empty is where the PC is: the widget asks for the weather, the consent that covers it.
  if (options.some((o) => o.kind === 'place') && !need.streams.includes('weather')) need.streams.push('weather');
  // Reading files needs both the list and its consent, the `files` stream.
  if (declared.length && !need.streams.includes('files')) need.streams.push('files');
  const manifest = { ...xenonManifest(icue, id, need, options, hosts, declared, local), ...(storage.length ? { storage: true } : {}) };
  files.set('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
  const out = [...files].map(([relPath, bytes]) => ({ path: relPath, data: Buffer.from(bytes).toString('base64') }));
  return { ok: true, id, manifest, files: out, report };
}

module.exports = { convertIcueWidget, xenonId, PLUGINS, ENV_FILE, BRIDGE_FILE };
