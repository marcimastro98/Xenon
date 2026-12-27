// What each built-in widget costs while it sits on screen: one at a time, full of invented data on the
// site's demo. CPU of the browser's processes against the same page with no widget, requestAnimationFrame
// calls and timers that fire per second, and the animations that never end (each one asks for a new
// picture on every refresh of the screen).
//   node tools/build-demo.mjs        (after every CSS or JS change)
//   node tools/perf/tiles.mjs [widget ...] [--ms 5000] [--settle 5000] [--jobs 4] [--json out.json]
//     [--css '.x{animation:none}']  a rule on top of the page, to try a fix before writing it
// Headless Chromium, not the real WebView2: compare widgets and before/after, never quote as the app's cost.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { startSite } from '../site-shots/serve.mjs';
import { initScript } from '../site-shots/scenes.mjs';
import { answerRequest, moreDataFor, soloLayout } from '../site-shots/widgets.mjs';
import { fixtureFor, fixtureScript } from '../tile-previews/fixtures.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { browserCpu, keepLockScreenAway } from './browser.mjs';

const VIEWPORT = { width: 2560, height: 720 };
const CELLS = [8, 16];
const NONE = 'none';

export function widgetIds() {
  const source = readFileSync(new URL('../../server/js/settings/allowed-values.js', import.meta.url), 'utf8');
  const list = /const DASHBOARD_WIDGET_IDS = Object\.freeze\(\[([^\]]*)\]\)/.exec(source);
  if (!list) throw new Error('DASHBOARD_WIDGET_IDS not found in server/js/settings/allowed-values.js');
  return [...list[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
}

export function parseArgs(argv, ids) {
  const options = { tiles: [], ms: 5000, settle: 5000, jobs: 4, json: '', css: '' };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (argv[i] === '--json' || argv[i] === '--css') options[name] = String(argv[++i] || '');
    else if (argv[i].startsWith('--') && typeof options[name] === 'number') {
      options[name] = Number(argv[++i]);
      if (!(options[name] > 0)) throw new Error(`--${name} wants a number`);
    } else if (ids.includes(argv[i])) options.tiles.push(argv[i]);
    else throw new Error(`not a widget or an option: ${argv[i]}`);
  }
  if (!options.tiles.length) options.tiles = ids;
  return options;
}

// Runs in the page, ahead of its own scripts.
function countWakeUps() {
  const wake = { raf: 0, loops: {}, timers: {} };
  // Who asked for the frame: the first line of the stack outside this script.
  const caller = () => {
    const line = (new Error().stack || '').split('\n').slice(3).find((text) => /\.js/.test(text)) || '';
    return line.replace(/^\s*at\s+/, '').replace(/\(?https?:\/\/[^/]+\//, '(').replace(/\?[^:]*:/, ':');
  };
  window.__wake = wake;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    wake.raf += 1;
    const from = caller();
    wake.loops[from] = (wake.loops[from] || 0) + 1;
    return raf(callback);
  };
  for (const name of ['setTimeout', 'setInterval']) {
    const real = window[name].bind(window);
    window[name] = (callback, ms, ...args) => {
      if (typeof callback !== 'function') return real(callback, ms);
      const key = `${name} ${callback.name || 'unnamed'} ${ms || 0}`;
      return real((...given) => { wake.timers[key] = (wake.timers[key] || 0) + 1; return callback(...given); }, ms, ...args);
    };
  }
}

function readWakeUps() {
  const target = (animation) => {
    const node = animation.effect.target;
    const kind = typeof node?.className === 'string' && node.className ? `.${node.className.trim().split(/\s+/)[0]}` : node?.tagName.toLowerCase();
    return `${animation.animationName || 'script'} on ${kind}`;
  };
  const endless = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity);
  return { raf: window.__wake.raf, loops: { ...window.__wake.loops }, timers: { ...window.__wake.timers }, endless: endless.map(target) };
}

const total = (cpu) => Object.values(cpu).reduce((sum, share) => sum + share, 0);

async function measureTile(site, id, { ms, settle, css }) {
  const origin = `http://127.0.0.1:${site.port}`;
  const browser = await launchBrowser(); // one browser each: CPU is read per process, and pages would share them
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-US', serviceWorkers: 'block' });
    const fixture = id === NONE ? null : fixtureFor(id);
    const more = id === NONE ? null : moreDataFor(id, Date.now(), origin);
    await context.route('**/*', (route) => answerRequest(route, origin, { ...fixture, ...more }));
    await context.addInitScript(countWakeUps);
    await context.addInitScript({ content: initScript({ layout: soloLayout(id === NONE ? 'notes' : id, fixture, CELLS) }) });
    for (const data of [fixture, more]) if (data) await context.addInitScript({ content: fixtureScript(data) });
    const page = await context.newPage();
    await page.goto(`${origin}/demo/`, { waitUntil: 'load' });
    await page.addStyleTag({ content: '.demo-na,.xtoast-stack,#demo-badge,#demo-convert{display:none!important}' });
    if (id === NONE) await page.addStyleTag({ content: '.grid-stack-item{display:none!important}' });
    if (css) await page.addStyleTag({ content: css });
    if (fixture?.stage) await page.evaluate(fixture.stage);
    await keepLockScreenAway(page);
    await page.waitForTimeout(settle);
    const before = await page.evaluate(readWakeUps);
    const cpu = await browserCpu(browser, page, ms);
    const after = await page.evaluate(readWakeUps);
    const perSecond = (count) => Math.round((count / ms) * 10000) / 10;
    const rates = (kind) => Object.entries(after[kind]).map(([name, count]) => [name, perSecond(count - (before[kind][name] || 0))])
      .filter(([, rate]) => rate >= 0.5).sort((a, b) => b[1] - a[1]);
    return { id, cpu: total(cpu), page: cpu.renderer || 0, gpu: cpu.GPU || 0, raf: perSecond(after.raf - before.raf), loops: rates('loops'), timers: rates('timers'), endless: after.endless };
  } finally {
    await browser.close();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2), widgetIds());
  const site = await startSite(0);
  const queue = [NONE, ...options.tiles];
  const rows = [];
  const work = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      rows.push(await measureTile(site, id, options).catch((error) => ({ id, error: String(error.message).split('\n')[0] })));
    }
  };
  try { await Promise.all(Array.from({ length: options.jobs }, work)); } finally { await site.stop(); }
  rows.sort((a, b) => (b.cpu || 0) - (a.cpu || 0));
  for (const row of rows) {
    if (row.error) { console.log(`${row.id}: ${row.error}`); continue; }
    const list = (rates) => rates.slice(0, 4).map(([name, rate]) => `${name} x${rate}`).join(', ');
    console.log(`${row.id.padEnd(16)} cpu ${row.cpu.toFixed(1)}% (page ${row.page.toFixed(1)}, gpu ${row.gpu.toFixed(1)})  rAF ${row.raf}/s  endless ${row.endless.length}${row.endless.length ? ` [${[...new Set(row.endless)].slice(0, 5).join('; ')}]` : ''}  loops: ${list(row.loops)}  timers: ${list(row.timers)}`);
  }
  if (options.json) writeFileSync(options.json, JSON.stringify(rows, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
