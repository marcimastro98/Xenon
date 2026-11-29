// The memory one page holds in the engine the Windows app draws with. WebView2 is Edge's own
// engine at the same version, so the page is opened in a real Edge window on the real graphics
// card, one page per browser, and every process of that browser is read: the page's own, the
// graphics process, and the memory on the card (the layers' pictures live there, not in the page).
// The window is placed off the screens and told it is never covered, so it draws and hides nothing;
// `--show` puts it on the main screen. Each row ends with the frames drawn in a second: 0 means
// the window was not drawing and the row is worth nothing.
//   node tools/perf/win-page-cost.mjs <port> [--size 2560x720[@1.5]] [--settle 10] [--runs 1] [--show] name=/path [name@shell=/path ...]
// `@shell` loads the page as a window of the app's desktop layer does (the widgets, the alerts).
// Only a side copy (tools/restructure/side-copy.mjs) is opened, never the engine in daily use, and
// the page may only read: every write is answered here with nothing. Playwright is borrowed like
// the other browser tools (XENON_PLAYWRIGHT), CHROME_EXE picks another browser. Windows.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { mustBeSideCopy } from '../restructure/side-copy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;
const LOAD_TIMEOUT_MS = 60000;
const FRAME_COUNT_MS = 1000;
// Past every screen: where Windows keeps minimized windows.
const OFF_SCREEN = -32000;
// Without these a window nobody can see stops drawing and lets its pictures go.
const KEEP_DRAWING = ['--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];
const AS_SHELL = 'window.__XENON_LAYER_SHELL__ = true; window.__xenonSignal = () => "javascript:void 0";';
const USAGE = 'usage: node tools/perf/win-page-cost.mjs <port> [--size WxH[@scale]] [--settle s] [--runs n] [--show] name=/path [name@shell=/path ...]';

/** @param {string[]} argv */
export function parseArgs(argv) {
  const out = { port: 0, width: 2560, height: 720, scale: 1, settle: 10, runs: 1, show: false, pages: [] };
  const rest = [...argv];
  out.port = Number(rest.shift());
  if (!Number.isInteger(out.port) || out.port <= 0) throw new Error(USAGE);
  while (rest.length) {
    const arg = rest.shift();
    if (arg === '--show') out.show = true;
    else if (arg === '--settle' || arg === '--runs') {
      const n = Number(rest.shift());
      if (!(n > 0)) throw new Error(`${arg} needs a number above 0`);
      out[arg.slice(2)] = n;
    } else if (arg === '--size') {
      const size = /^(\d+)x(\d+)(?:@(\d+(?:\.\d+)?))?$/.exec(rest.shift() || '');
      if (!size) throw new Error('--size is WIDTHxHEIGHT, or WIDTHxHEIGHT@scale');
      Object.assign(out, { width: Number(size[1]), height: Number(size[2]), scale: Number(size[3] || 1) });
    } else {
      const page = /^([^=@]+)(@shell)?=(\/.*)$/.exec(arg);
      if (!page) throw new Error(`"${arg}" is not name=/path\n${USAGE}`);
      out.pages.push({ name: page[1], shell: Boolean(page[2]), path: page[3] });
    }
  }
  if (!out.pages.length) throw new Error(USAGE);
  return out;
}

/**
 * What a request of the page gets: the copy answers its reads, a write is answered here with
 * nothing (a page that opens can save settings and register a logon task), the rest never leaves.
 * @param {{ method: string, url: string }} asked @param {number} port @returns {'go' | 'empty' | 'stop'}
 */
export function mayPass(asked, port) {
  let url;
  try { url = new URL(asked.url); } catch { return 'stop'; }
  if (url.protocol === 'data:' || url.protocol === 'blob:') return 'go';
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.port !== String(port)) return 'stop';
  return asked.method === 'GET' ? 'go' : 'empty';
}

/**
 * @param {{ id: number, type: string }[]} processes the browser's own list
 * @param {{ Id: number, PrivateMemorySize64: number }[]} memory
 * @param {{ Name: string, DedicatedUsage: number, SharedUsage: number }[]} card rows named `pid_<id>_luid_...`, one per graphics card
 */
export function tally(processes, memory, card) {
  const held = new Map(memory.map((row) => [row.Id, row.PrivateMemorySize64 / MB]));
  const roles = {};
  for (const { id, type } of processes) {
    const role = type === 'renderer' ? 'page' : type === 'GPU' ? 'graphics' : type === 'browser' ? 'browser' : 'other';
    roles[role] = (roles[role] || 0) + (held.get(id) || 0);
  }
  const ours = new Set(processes.map((p) => p.id));
  const onCard = card.filter((row) => ours.has(Number(/^pid_(\d+)_/.exec(row.Name)?.[1])));
  const sum = (key) => onCard.reduce((total, row) => total + Number(row[key]) / MB, 0);
  return { roles, total: Object.values(roles).reduce((a, b) => a + b, 0), cardOwn: sum('DedicatedUsage'), cardShared: sum('SharedUsage') };
}

export function line(name, t, drawn) {
  const mb = (n) => `${Math.round(n || 0)}`.padStart(4);
  return `${name.padEnd(22)} total ${mb(t.total)} MB | page ${mb(t.roles.page)} | graphics ${mb(t.roles.graphics)} | browser ${mb(t.roles.browser)} | other ${mb(t.roles.other)} | on the card ${mb(t.cardOwn)} + shared ${mb(t.cardShared)} | ${drawn} frames/s`;
}

function readMemory(ids) {
  const script = `$ids = @(${ids.join(',')}); @{ memory = @(Get-Process -Id $ids -ErrorAction SilentlyContinue | Select-Object Id, PrivateMemorySize64); `
    + 'card = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory | Select-Object Name, DedicatedUsage, SharedUsage) } | ConvertTo-Json -Compress -Depth 3';
  return JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}

function countFrames(ms) {
  return new Promise((done) => {
    let frames = 0;
    const until = performance.now() + ms;
    const step = () => { frames += 1; if (performance.now() < until) requestAnimationFrame(step); else done(frames); };
    requestAnimationFrame(step);
    // A window that does not draw never answers the first request.
    setTimeout(() => done(frames), ms + 500);
  });
}

async function measure(chromium, opts, page) {
  const at = opts.show ? 0 : OFF_SCREEN;
  const browser = await chromium.launch({
    headless: false,
    channel: process.env.CHROME_EXE ? undefined : 'msedge',
    executablePath: process.env.CHROME_EXE || undefined,
    args: [`--window-position=${at},${at}`, ...KEEP_DRAWING],
  });
  try {
    const context = await browser.newContext({ viewport: { width: opts.width, height: opts.height }, deviceScaleFactor: opts.scale, serviceWorkers: 'block' });
    await context.route('**/*', (route) => {
      const verdict = mayPass({ method: route.request().method(), url: route.request().url() }, opts.port);
      if (verdict === 'go') return route.continue();
      return verdict === 'empty' ? route.fulfill({ status: 204, body: '' }) : route.abort();
    });
    if (page.shell) await context.addInitScript(AS_SHELL);
    const tab = await context.newPage();
    await tab.goto(`http://127.0.0.1:${opts.port}${page.path}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
    await tab.waitForTimeout(opts.settle * 1000);
    const session = await browser.newBrowserCDPSession();
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const read = readMemory(processInfo.map((p) => p.id));
    const drawn = await tab.evaluate(countFrames, FRAME_COUNT_MS);
    const state = await tab.evaluate(() => `${document.visibilityState}, ${innerWidth}x${innerHeight}@${devicePixelRatio}, body "${document.body.className.slice(0, 160)}"`);
    await context.close();
    return { tally: tally(processInfo, read.memory, read.card), drawn, state };
  } finally {
    await browser.close();
  }
}

async function main() {
  if (process.platform !== 'win32') throw new Error('Windows only: on a Mac use tools/perf/mac-webview-cost.swift');
  const opts = parseArgs(process.argv.slice(2));
  await mustBeSideCopy(opts.port, 5000);
  const from = process.env.XENON_PLAYWRIGHT || path.resolve(HERE, '..', '..', '..', 'xenon-maker', 'node_modules', 'playwright');
  const { chromium } = createRequire(import.meta.url)(from);
  console.log(`${opts.width}x${opts.height}@${opts.scale}, settle ${opts.settle} s, MB of private memory per process kind`);
  for (const page of opts.pages) {
    for (let run = 1; run <= opts.runs; run += 1) {
      const got = await measure(chromium, opts, page);
      console.log(line(opts.runs > 1 ? `${page.name} #${run}` : page.name, got.tally, got.drawn));
      if (run === 1) console.log(`  ${got.state}`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
