// The same question as widgets.mjs, for everything that is not a widget: every page of Xenon's one place
// (Settings), the Store, Bit's screens, every window and sheet the app opens, the top bar and the dashboard
// being edited. Each is opened on the site's demo at the three interface scales on the Edge, on a monitor and
// on a phone. The lists are the ones of tools/user-tour (pages) and tools/modal-census (windows): a new page
// or a new window goes there, and this check looks at it from then on.
//
//   node tools/build-demo.mjs        (after every CSS or JS change)
//   node tools/fit-check/screens.mjs [name ...] [--langs en,de] [--looks liquid,glass] [--shots | --every-shot] [--out dir] [--part 1/3]
//
// Exits 1 on anything that is not in known.json. The Gallery's video windows need ffmpeg on PATH.

import { existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { BIT } from '../app-shots/store-bit-scenes.mjs';
import { TARGETS, answerCaptures, patchScripts } from '../modal-census/census.mjs';
import { DOCS_DIR, startSite } from '../site-shots/serve.mjs';
import { launchBrowser } from '../toast-gallery/shoot.mjs';
import { BIT_STOPS, STORE_STOPS, placeStops } from '../user-tour/stops.mjs';
import { readLists } from './lists.mjs';
import { markLayers, readBox } from './probe.mjs';
import { LOOKS, PHONE, SCALES, edgeAt, inTurns, tell } from './report.mjs';

const { PAGES } = createRequire(import.meta.url)('../../server/js/menu/xenon-pages.js');
const MONITOR = { width: 1920, height: 1080 };
const JOBS = 4;
const SETTLE_MS = 2400;
const OPEN_MS = 1100;
const DRAW_MS = 450;
const HIDE = '#demo-badge,#demo-convert,.demo-na{display:none!important}*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}.cst-overlay,.settings-overlay,.xm-frame{--cst-page:var(--cst-solid)!important}';
const FIRST = "try{localStorage.setItem('xeneonedge.bootLook.v1','{\"off\":true}');localStorage.setItem('xenon.site.consent','denied')}catch{}";

// The demo has no Bit of its own: its room opens with the made-up one of the app's pictures.
const BIT_ROOM = { id: 'bit-room', code: `(BitApp.state = () => (${JSON.stringify({ ok: true, ...BIT })}), BitSheet.open())` };
/** What's New needs a server's answers: tools/whats-new-check opens it at every size and in every language. */
const OPENED_OTHERWISE = ['bit-room', 'whats-new'];

/** The panels a person opens while editing the dashboard, each from its own button. */
const EDITING = 'setDashboardLayoutEditMode(true)';
const press = (selector) => `setTimeout(() => document.querySelector('${selector}').click(), 300)`;
const EDIT_PANELS = Object.fromEntries(Object.entries({
  arrange: '.layout-dock-arrange', options: '.layout-dock-toggle', tab: '.gs-add-tab', preset: '.gs-save-preset',
  style: '.gs-tile-style', text: '.gs-text-size', rename: '.pager-page-rename',
}).map(([name, button]) => [`edit-${name}`, `(${EDITING}, ${press(button)})`]));

/** These open no window: the chat's own tile takes the cursor, and Bit's face waits in the bar. */
const ON_THE_PAGE = ['bit-chat', 'msg-face'];

/** Closed by a change of size, so opened again at each. */
const CLOSED_BY_RESIZE = ['edit-text'];

/** The bar's panel, folded and with each of its parts open: five in Minimal, four in Full (no side rails). */
const barPanel = (style, part) => `(updateTopbarStyle('${style}'), ${EDITING}, TopbarLayoutPanel.open()${part ? `, ${press(`.tbp-sec:nth-of-type(${part}) > summary`)}` : ''})`;
const BAR_PANELS = Object.fromEntries([['minimal', 5], ['full', 4]].flatMap(([style, parts]) => Array.from({ length: parts + 1 }, (_, part) => [`bar-panel-${style}${part ? `-${part}` : ''}`, barPanel(style, part)])));

/** The first run's second question, after Continue, and the step that brings a phone in, as Settings opens it. */
const FIRST_RUN = { 'surface-use': `(SurfacePicker.start(), ${press('.ua-go')})`, 'phone-connect': 'void UsageAskWalk.openPhone()' };

/** The editor is out of reach on a phone (PhoneViewDock.css). */
const NOT_ON_A_PHONE = ['home-edit', 'home-edit-minimal', ...Object.keys(EDIT_PANELS), ...Object.keys(BAR_PANELS)];

/** The dashboard around its tiles, in the states a person leaves it in. */
const HOME = {
  'home-bar-full': "updateTopbarStyle('full')",
  'home-bar-minimal': "updateTopbarStyle('minimal')",
  'home-edit': 'setDashboardLayoutEditMode(true)',
  'home-edit-minimal': "(updateTopbarStyle('minimal'), setDashboardLayoutEditMode(true))",
};

/** Everything there is to look at. @returns {{ id: string, code?: string, stop?: import('../user-tour/stops.mjs').Stop, page?: boolean }[]} */
export function screens() {
  return [
    ...Object.entries(HOME).map(([id, code]) => ({ id, code, page: true })),
    ...[...placeStops(PAGES), ...STORE_STOPS, ...BIT_STOPS].filter((stop) => !OPENED_OTHERWISE.includes(stop.id)).map((stop) => ({ id: stop.id, stop })),
    BIT_ROOM,
    ...Object.entries({ ...EDIT_PANELS, ...BAR_PANELS, ...TARGETS, ...FIRST_RUN }).map(([id, code]) => ({ id, code })),
  ];
}

export function parseArgs(argv, all = screens()) {
  const o = { pick: [], langs: ['en'], looks: ['liquid'], shots: false, part: [1, 1], out: path.join(os.tmpdir(), 'xenon-fit-check') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--shots') o.shots = true;
    else if (a === '--every-shot') o.shots = 'all';
    else if (a === '--langs' || a === '--looks') o[a.slice(2)] = String(argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--out') o.out = path.resolve(String(argv[++i] || ''));
    else if (a === '--part') o.part = String(argv[++i] || '').split('/').map(Number);
    else if (all.some((s) => s.id === a)) o.pick.push(a);
    else throw new Error(`not a screen or an option: ${a}`);
  }
  const [n, of] = o.part;
  if (!(n >= 1 && of >= n)) throw new Error('--part wants n/of, like 1/3');
  if (!o.langs.length || !o.looks.length || o.looks.some((l) => !LOOKS.includes(l))) throw new Error(`--looks takes some of ${LOOKS.join(',')}`);
  o.screens = all.filter((s) => !o.pick.length || o.pick.includes(s.id)).filter((_, i) => i % of === n - 1);
  return o;
}

async function checkScreen(browser, base, screen, { lang, look, phone }, o) {
  const ctx = await browser.newContext({ viewport: phone ? PHONE : edgeAt(1), deviceScaleFactor: 1, isMobile: phone, hasTouch: phone, locale: 'en-US', timezoneId: 'Europe/Rome' });
  const out = [];
  try {
    await ctx.addInitScript({ content: FIRST });
    await patchScripts(ctx);
    await answerCaptures(ctx, o.out);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
    await page.goto(`${base}demo/`, { waitUntil: 'load' });
    await page.addStyleTag({ content: HIDE });
    await page.waitForTimeout(SETTLE_MS);
    await page.evaluate(([l, s]) => { if (l !== 'en') window.setLang(l); if (hubSettings.styleMode !== s) setStyleMode(s); }, [lang, look]);
    await page.evaluate(markLayers);
    const threw = await (screen.stop ? page.evaluate(screen.stop.open, screen.stop.arg) : page.evaluate(screen.code)).then(() => '', (e) => String(e.message).slice(0, 160));
    await page.waitForTimeout(OPEN_MS);
    const views = phone ? [['phone', PHONE]] : [...SCALES.map((s) => [`edge ${s * 100}%`, edgeAt(s)]), ['monitor', MONITOR]];
    for (const [view, size] of views) {
      await page.setViewportSize(size);
      await page.waitForTimeout(DRAW_MS);
      if (CLOSED_BY_RESIZE.includes(screen.id) && view !== views[0][0]) { await page.evaluate(press('.gs-text-size')); await page.waitForTimeout(DRAW_MS); }
      const read = await page.evaluate(readBox, screen.page || ON_THE_PAGE.includes(screen.id) ? { page: true } : { layers: true });
      read.found.push(...await page.evaluate(readLists, {}));
      const where = [view, lang !== 'en' && lang, look !== 'liquid' && look].filter(Boolean).join(' ');
      out.push({ id: screen.id, where, ...read });
      if (o.shots === 'all' || (o.shots && read.found.length)) await page.screenshot({ path: path.join(o.out, `${screen.id}-${where.replace(/%/g, '').replace(/ +/g, '-')}.png`) });
    }
    for (const e of [threw, ...errors].filter(Boolean).slice(0, 1)) out.push({ id: screen.id, where: 'page', found: [`error "${e}"`] });
  } finally {
    await ctx.unrouteAll({ behavior: 'ignoreErrors' }); // an answer still on its way when the page closes would end the whole run
    await ctx.close();
  }
  return out;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!existsSync(path.join(DOCS_DIR, 'demo', 'index.html'))) throw new Error('docs/demo is missing: run node tools/build-demo.mjs first');
  mkdirSync(o.out, { recursive: true });
  const browser = await launchBrowser(); // first: when it is missing, no open server keeps this process alive
  const site = await startSite(0);
  const jobs = o.screens.flatMap((screen) => o.langs.flatMap((lang) => o.looks.flatMap((look) => (NOT_ON_A_PHONE.includes(screen.id) ? [false] : [false, true]).map((phone) => ({ id: screen.id, screen, setup: { lang, look, phone } })))));
  let report;
  try {
    report = await inTurns(jobs, JOBS, ({ screen, setup }) => checkScreen(browser, `http://127.0.0.1:${site.port}/`, screen, setup, o));
  } finally {
    await browser.close();
    await site.stop();
  }
  tell(report, { out: o.out, name: ['screens', o.part.join('of'), ...o.langs, ...o.looks].join('-'), what: `${o.screens.length} screens` });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
