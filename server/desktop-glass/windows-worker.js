'use strict';
// The Windows reads behind the widgets' glass, on a thread of their own (windows.js starts one per
// read and ends it after): COM and user32 can take a moment and must never hold the engine. All in
// physical pixels: each monitor's rectangle, work area and wallpaper file; the position and the
// background colour every monitor shares; whether Windows' transparency effects are on; and the
// windows drawn over the wallpaper (an animated wallpaper app, or Xenon's own scene), whose
// monitors keep the plain sheet. Nothing here writes anything.
const { parentPort } = require('node:worker_threads');

const CLSID_DESKTOP_WALLPAPER = 'C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD';
const IID_IDESKTOP_WALLPAPER = 'B92B56A9-8B55-4E14-9A89-0199BBB6F93B';
const CLSCTX_INPROC_AND_LOCAL = 0x1 | 0x4;
const COINIT_MULTITHREADED = 0;
// IDesktopWallpaper's slots in its vtable: shobjidl_core.h order, after IUnknown's three.
const SLOT = Object.freeze({ wallpaper: 4, pathAt: 5, count: 6, rect: 7, color: 9, position: 11 });
const POSITIONS = Object.freeze(['center', 'tile', 'stretch', 'fit', 'fill', 'span']);
const MAX_MONITORS = 16;
const MAX_WINDOWS = 64;
const PER_MONITOR_AWARE_V2 = -4;
const HKCU = 0x80000001;
const RRF_RT_REG_DWORD = 0x10;
const MONITOR_DEFAULTTONULL = 0;
const ICONS_CLASS = 'SHELLDLL_DefView';

function bind() {
  const koffi = require('koffi');
  // Anonymous types: every read is a new thread, and a named type is declared once per process.
  const RECT = koffi.struct({ left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
  const GUID = koffi.struct({ a: 'uint32', b: 'uint16', c: 'uint16', d: koffi.array('uint8', 8) });
  const MONITORINFO = koffi.struct({ size: 'uint32', monitor: RECT, work: RECT, flags: 'uint32' });
  const ole = koffi.load('ole32.dll');
  const user = koffi.load('user32.dll');
  const adv = koffi.load('advapi32.dll');
  return {
    koffi,
    init: ole.func('int __stdcall CoInitializeEx(void *reserved, uint32 model)'),
    uninit: ole.func('void __stdcall CoUninitialize()'),
    create: ole.func('CoCreateInstance', 'int', [koffi.pointer(GUID), 'void *', 'uint32', koffi.pointer(GUID), koffi.out(koffi.pointer('void *'))]),
    free: ole.func('void __stdcall CoTaskMemFree(void *p)'),
    dpi: user.func('intptr __stdcall SetThreadDpiAwarenessContext(intptr ctx)'),
    monitorAt: user.func('MonitorFromRect', 'intptr', [koffi.pointer(RECT), 'uint32']),
    monitorInfo: user.func('GetMonitorInfoW', 'int', ['intptr', koffi.inout(koffi.pointer(MONITORINFO))]),
    find: user.func('intptr __stdcall FindWindowExW(intptr parent, intptr after, str16 cls, str16 title)'),
    visible: user.func('int __stdcall IsWindowVisible(intptr h)'),
    windowRect: user.func('GetWindowRect', 'int', ['intptr', koffi.out(koffi.pointer(RECT))]),
    className: user.func('int __stdcall GetClassNameW(intptr h, void *buf, int max)'),
    regDword: adv.func('RegGetValueW', 'long', ['intptr', 'str16', 'str16', 'uint32', 'void *', koffi.out(koffi.pointer('uint32')), koffi.inout(koffi.pointer('uint32'))]),
    vt: {
      count: koffi.proto('XenonGlassCount', 'int', ['void *', koffi.out(koffi.pointer('uint32'))]),
      pathAt: koffi.proto('XenonGlassPathAt', 'int', ['void *', 'uint32', koffi.out(koffi.pointer('void *'))]),
      rect: koffi.proto('XenonGlassRect', 'int', ['void *', 'str16', koffi.out(koffi.pointer(RECT))]),
      wallpaper: koffi.proto('XenonGlassWallpaper', 'int', ['void *', 'str16', koffi.out(koffi.pointer('void *'))]),
      release: koffi.proto('XenonGlassRelease', 'uint32', ['void *']),
      dword: koffi.proto('XenonGlassDword', 'int', ['void *', koffi.out(koffi.pointer('uint32'))]),
    },
  };
}

function guid(text) {
  const h = text.replace(/-/g, '');
  return { a: parseInt(h.slice(0, 8), 16), b: parseInt(h.slice(8, 12), 16), c: parseInt(h.slice(12, 16), 16), d: [...Buffer.from(h.slice(16), 'hex')] };
}

const box = (r) => [r.left, r.top, r.right, r.bottom];

// One IDesktopWallpaper method, by its slot in the object's vtable.
function method(api, obj, slot, proto, ...args) {
  const table = api.koffi.decode(obj, 'void *');
  const fn = api.koffi.decode(table, slot * 8, 'void *');
  return api.koffi.call(fn, proto, obj, ...args);
}

// A string COM handed over, read and given back.
function taken(api, ptr) {
  if (!ptr) return '';
  try { return api.koffi.decode(ptr, 'char16_t', -1); } finally { api.free(ptr); }
}

function workArea(api, rect) {
  const at = { left: rect[0], top: rect[1], right: rect[2], bottom: rect[3] };
  const handle = api.monitorAt(at, MONITOR_DEFAULTTONULL);
  if (!handle) return null;
  const info = { size: 40, monitor: at, work: at, flags: 0 };
  return api.monitorInfo(handle, info) ? box(info.work) : null;
}

function monitors(api, obj) {
  const count = [0];
  if (method(api, obj, SLOT.count, api.vt.count, count) !== 0) return [];
  const out = [];
  for (let i = 0; i < Math.min(count[0], MAX_MONITORS); i++) {
    const id = [null];
    if (method(api, obj, SLOT.pathAt, api.vt.pathAt, i, id) !== 0) continue;
    const monitorId = taken(api, id[0]);
    const rect = {};
    // S_FALSE (1): a monitor Windows remembers but is not attached now.
    if (!monitorId || method(api, obj, SLOT.rect, api.vt.rect, monitorId, rect) !== 0) continue;
    const file = [null];
    const hr = method(api, obj, SLOT.wallpaper, api.vt.wallpaper, monitorId, file);
    const path = taken(api, file[0]);
    out.push({ rect: box(rect), work: workArea(api, box(rect)), file: hr === 0 ? path : '' });
  }
  return out;
}

function shared(api, obj) {
  const position = [0];
  const color = [0];
  const p = method(api, obj, SLOT.position, api.vt.dword, position) === 0 ? POSITIONS[position[0]] || 'fill' : 'fill';
  const c = method(api, obj, SLOT.color, api.vt.dword, color) === 0 ? color[0] : 0;
  return { position: p, color: c };
}

// Windows' "Transparency effects" switch; on when it cannot be read, as Windows' own default.
function transparency(api) {
  const value = [1];
  const size = [4];
  const rc = api.regDword(HKCU, 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency', RRF_RT_REG_DWORD, null, value, size);
  return rc !== 0 || value[0] !== 0;
}

function classOf(api, h) {
  const buf = Buffer.alloc(256 * 2);
  const n = api.className(h, buf, 256);
  return n > 0 ? buf.toString('utf16le', 0, n * 2) : '';
}

// The visible windows hosted where the wallpaper is drawn (WorkerW, a top-level window before
// Windows 11 24H2 and a child of Progman since), but for the desktop icons' own.
function drawnOver(api) {
  const hosts = [];
  const progman = api.find(0, 0, 'Progman', null);
  for (const parent of [0, progman].filter((p, i) => i === 0 || p)) {
    for (let w = api.find(parent, 0, 'WorkerW', null); w && hosts.length < MAX_WINDOWS; w = api.find(parent, w, 'WorkerW', null)) hosts.push(w);
  }
  const over = [];
  for (const host of hosts) {
    let n = 0;
    for (let c = api.find(host, 0, null, null); c && n < MAX_WINDOWS; c = api.find(host, c, null, null), n++) {
      if (!api.visible(c) || classOf(api, c) === ICONS_CLASS) continue;
      const r = {};
      if (api.windowRect(c, r)) over.push(box(r));
    }
  }
  return over;
}

function read() {
  const api = bind();
  // Physical pixels for GetMonitorInfoW and GetWindowRect, as IDesktopWallpaper gives.
  api.dpi(PER_MONITOR_AWARE_V2);
  const started = api.init(null, COINIT_MULTITHREADED);
  try {
    const out = [null];
    const hr = api.create(guid(CLSID_DESKTOP_WALLPAPER), null, CLSCTX_INPROC_AND_LOCAL, guid(IID_IDESKTOP_WALLPAPER), out);
    if (hr !== 0 || !out[0]) return { ok: false, error: 'no_wallpaper_api' };
    const obj = out[0];
    try {
      return { ok: true, monitors: monitors(api, obj), ...shared(api, obj), transparency: transparency(api), over: drawnOver(api) };
    } finally {
      method(api, obj, 2, api.vt.release);
    }
  } finally {
    if (started === 0 || started === 1) api.uninit();
  }
}

if (parentPort) {
  let answer;
  try { answer = read(); } catch { answer = { ok: false, error: 'read_failed' }; }
  parentPort.postMessage(answer);
}

module.exports = { POSITIONS, SLOT };
