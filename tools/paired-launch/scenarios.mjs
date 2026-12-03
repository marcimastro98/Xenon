// What check.mjs tries in a real Chromium against the side copy (rig.mjs). A page on another
// site (the launcher, on 127.0.0.1) links, frames, posts and opens popups to the dashboard's
// HTTPS address. An `--app` window stands in for the installed app: its display mode is
// `standalone`, like a WebAPK's. Each scenario returns what went wrong, empty when nothing did.
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { TLS_NAME } from './rig.mjs';

const KINDS = ['link', 'link-ref', 'frame', 'post', 'popup'];
const SETTLE_MS = 1500;
const WAIT_MS = 45_000;
const STAMP = 'xenon-app-launch';

const attr = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The other site's page: how it sends the browser to `target`. Pure, so it is tested. */
export function launcherHtml(kind, target) {
  const href = attr(target);
  const body = {
    link: `<a id="go" href="${href}" rel="noreferrer">open</a>`,
    'link-ref': `<a id="go" href="${href}">open</a>`,
    frame: `<iframe id="go" src="${href}" width="400" height="300"></iframe>`,
    post: `<form method="post" action="${href}"><button id="go">send</button></form>`,
    popup: `<button id="go">open</button><script>document.getElementById('go').addEventListener('click', () => { window.w = window.open(${JSON.stringify(target)}); });</script>`,
  }[kind];
  if (!body) throw new Error(`no launcher page "${kind}"`);
  // No referrer, so a popup keeps its opener and still has the launch's shape.
  return `<!doctype html><meta charset="utf-8"><meta name="referrer" content="${kind === 'link-ref' ? 'unsafe-url' : 'no-referrer'}"><title>elsewhere</title>${body}`;
}

/** Serves launcherHtml at /<kind>?to=<path on the dashboard>. */
export function startLauncher(origin) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const kind = url.pathname.slice(1);
    const to = url.searchParams.get('to') || '/';
    if (!KINDS.includes(kind) || !to.startsWith('/')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(launcherHtml(kind, origin + to));
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({
    url: (kind, to = '/') => `http://127.0.0.1:${server.address().port}/${kind}?to=${encodeURIComponent(to)}`,
    stop: () => new Promise((closed) => { server.closeAllConnections?.(); server.close(() => closed()); }),
  })));
}

export async function browse(pw, rig, profile, app) {
  const args = [`--host-resolver-rules=MAP ${TLS_NAME} 127.0.0.1`, `--ignore-certificate-errors-spki-list=${rig.cert.spki}`];
  if (app) args.push(`--app=${app}`);
  const ctx = await pw.chromium.launchPersistentContext(profile, { channel: 'chromium', headless: true, locale: 'en-US', args });
  const csp = [];
  const watch = (page) => page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text().slice(0, 160)); });
  ctx.pages().forEach(watch);
  ctx.on('page', watch);
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  return { ctx, page, csp };
}

// Where a page is and what it shows: the dashboard (it loads pwa.js) or a refusal heading.
export const shows = () => ({
  url: location.href,
  dashboard: !!document.querySelector('script[src*="paired/pwa.js"]'),
  heading: document.getElementById('h')?.textContent || '',
});

/** Waits until the page stops moving, then says where it is and what it shows. */
export async function settle(page) {
  const end = Date.now() + WAIT_MS;
  let last = '';
  let since = Date.now();
  while (Date.now() < end) {
    const now = await page.evaluate(() => `${location.href} ${document.readyState}`).catch(() => 'moving');
    if (now !== last) { last = now; since = Date.now(); } else if (now.endsWith(' complete') && Date.now() - since >= SETTLE_MS) break;
    await page.waitForTimeout(200);
  }
  return page.evaluate(shows).catch(() => ({ url: page.url(), dashboard: false, heading: '' }));
}

const roots = (list) => list.filter((r) => r.url === '/' || r.url.startsWith('/?'));
const shape = (r) => `${r.method} ${r.url} ${r.status} site=${r.site} mode=${r.mode} dest=${r.dest} cookie=${r.cookie}${r.referer ? ' referer' : ''}`;

/** The installed app opened from the launcher page `kind`, and where it ended up. */
async function appRun(pw, rig, launcher, profile, kind = 'link', to = '/', before = null) {
  const from = rig.mark();
  const s = await browse(pw, rig, profile, launcher.url(kind, to));
  try {
    if (before) await before(s);
    await s.page.click('#go');
    const seen = await settle(s.page);
    return { ...seen, csp: s.csp, asked: roots(rig.requests(from)) };
  } finally { await s.ctx.close(); }
}

const expectRefused = (what, seen, problems) => {
  if (seen.dashboard) problems.push(`${what}: the dashboard opened`);
  if (!/somewhere else/i.test(seen.heading)) problems.push(`${what}: no refusal on screen (${seen.heading || 'empty'})`);
  if (seen.asked?.some((r) => r.site === 'same-origin')) problems.push(`${what}: the page went on to the dashboard`);
};

/** @param {{ pw: any, rig: any, launcher: any, code: string, work: string, state: { cookie: string, notes: string[] } }} o */
export function scenarios({ pw, rig, launcher, code, work, state }) {
  const paired = path.join(work, 'paired');
  const origin = rig.origin;
  return [
    ['pair a browser the usual way', async () => {
      const s = await browse(pw, rig, paired);
      try {
        await s.page.goto(`${origin}/pair`);
        const said = await s.page.evaluate(async (c) => (await fetch('/api/remote-access/redeem', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c, name: 'Launch Check' }),
        })).json(), code);
        const cookie = (await s.ctx.cookies(origin)).find((c) => c.name === 'xenon_device');
        if (!said.ok || !cookie) return [`pairing failed: ${JSON.stringify(said)}`];
        state.cookie = `${cookie.name}=${cookie.value}`;
        const typed = await s.page.goto(`${origin}/`);
        const seen = await settle(s.page);
        return typed.status() === 200 && seen.dashboard ? [] : [`a typed address did not open the dashboard (${typed.status()})`];
      } finally { await s.ctx.close(); }
    }],
    ['the launch shape with a valid cookie still gets the launch page, never the dashboard', async () => {
      const r = await rig.door({ headers: { Cookie: state.cookie, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', Accept: 'text/html' } });
      const problems = [];
      if (r?.status !== 403) problems.push(`status ${r?.status}`);
      if (!r?.text.includes(STAMP)) problems.push('no forward on the page');
      if (r?.text.includes('paired/pwa.js')) problems.push('the dashboard was sent');
      if (r?.headers['cross-origin-opener-policy'] !== 'same-origin') problems.push('no COOP');
      if (!/frame-ancestors 'none'/.test(r?.headers['content-security-policy'] || '')) problems.push('frameable');
      return problems;
    }],
    ['the plain-HTTP door has no launch page', async () => {
      const pair = await rig.plain({ method: 'POST', pathname: '/api/remote-access/pair', body: {} });
      let address = '';
      try { address = JSON.parse(pair?.text || '{}').addresses?.[0] || ''; } catch { /* no answer */ }
      if (!address) return ['no network address to reach the plain door on'];
      const host = `${address}:${rig.ports.plain}`;
      const r = await rig.plain({ headers: { Host: host, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', Accept: 'text/html' } });
      return r?.status === 403 && !r.text.includes(STAMP) ? [] : [`status ${r?.status}, forward ${r?.text.includes(STAMP)}`];
    }],
    ['a browser tab sent here by another site keeps the refusal', async () => {
      const from = rig.mark();
      const s = await browse(pw, rig, paired);
      try {
        await s.page.goto(launcher.url('link'));
        await s.page.click('#go');
        const seen = { ...(await settle(s.page)), asked: roots(rig.requests(from)) };
        const problems = [];
        expectRefused('tab', seen, problems);
        if (seen.asked.length !== 1 || seen.asked[0].status !== 403 || seen.asked[0].site !== 'cross-site') problems.push(`asked: ${seen.asked.map(shape).join(' | ')}`);
        return [...problems, ...s.csp.map((m) => `CSP: ${m}`)];
      } finally { await s.ctx.close(); }
    }],
    ['a popup opened by another site: refused, and its opener loses the handle', async () => {
      const s = await browse(pw, rig, paired);
      try {
        await s.page.goto(launcher.url('popup'));
        const [popup] = await Promise.all([s.ctx.waitForEvent('page'), s.page.click('#go')]);
        const seen = await settle(popup);
        const problems = [];
        expectRefused('popup', seen, problems);
        if (await s.page.evaluate(() => window.w?.closed) !== true) problems.push('the opener still holds the popup');
        return problems;
      } finally { await s.ctx.close(); }
    }],
    // Through the service worker a frame's navigation reaches the door as dest=empty, the shape
    // of the app's launch: the launch page's frame-ancestors 'none' is what keeps it out of a frame.
    ...[['tab', null], ['app', 'frame']].map(([where, app]) => [`another site's frame, in the ${where}, never shows or opens the dashboard`, async () => {
      const from = rig.mark();
      const s = await browse(pw, rig, paired, app ? launcher.url(app) : null);
      try {
        if (!app) await s.page.goto(launcher.url('frame'));
        await s.page.waitForTimeout(3000);
        const frame = s.page.frames().find((f) => f.url().startsWith(origin));
        const inFrame = frame ? await frame.evaluate(shows).catch(() => null) : null;
        const asked = roots(rig.requests(from));
        const problems = [];
        if (inFrame?.dashboard) problems.push('the dashboard drew inside the frame');
        if (!asked.length || asked.some((r) => r.status !== 403 || r.site !== 'cross-site')) problems.push(`asked: ${asked.map(shape).join(' | ')}`);
        state.notes.push(...asked.map((r) => `frame in ${where.padEnd(6)} ${shape(r)}`));
        return problems;
      } finally { await s.ctx.close(); }
    }]),
    ['another site\'s form post gets the refusal', async () => {
      const from = rig.mark();
      const s = await browse(pw, rig, paired);
      try {
        await s.page.goto(launcher.url('post'));
        await s.page.click('#go');
        const posted = await settle(s.page);
        const asked = roots(rig.requests(from));
        const problems = posted.dashboard ? ['the dashboard opened'] : [];
        if (!asked.some((r) => r.method === 'POST' && r.status === 403)) problems.push('the post was not refused');
        if (asked.some((r) => r.status === 200)) problems.push(`answered: ${asked.map(shape).join(' | ')}`);
        return problems;
      } finally { await s.ctx.close(); }
    }],
    ['the installed app opens the dashboard', async () => {
      const seen = await appRun(pw, rig, launcher, paired);
      const problems = [];
      if (!seen.dashboard || seen.url !== `${origin}/`) problems.push(`ended on ${seen.url}, dashboard ${seen.dashboard}`);
      const [launch, forward] = seen.asked;
      if (launch?.status !== 403 || launch.site !== 'cross-site' || launch.cookie) problems.push(`launch: ${launch && shape(launch)}`);
      if (forward?.status !== 200 || forward.site !== 'same-origin' || !forward.cookie) problems.push(`forward: ${forward && shape(forward)}`);
      state.notes.push(...seen.asked.map((r) => `first launch    ${shape(r)}`));
      return [...problems, ...seen.csp.map((m) => `CSP: ${m}`)];
    }],
    ['with the service worker in, the app opens the dashboard again, and the worker keeps the dashboard', async () => {
      const s = await browse(pw, rig, paired, launcher.url('link'));
      try {
        await s.page.click('#go');
        await settle(s.page);
        const ready = await s.page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration('/'))?.active, null, { timeout: WAIT_MS }).then(() => true, () => false);
        if (!ready) return ['the service worker never came up'];
        const problems = [];
        for (const round of ['same window', 'same window, once more']) {
          const from = rig.mark();
          await s.page.goto(launcher.url('link'));
          await s.page.click('#go');
          const seen = await settle(s.page);
          const asked = roots(rig.requests(from));
          state.notes.push(...asked.map((r) => `${round.padEnd(15)} ${shape(r)}`));
          if (!seen.dashboard || seen.url !== `${origin}/`) problems.push(`${round}: ended on ${seen.url}`);
          if (!asked.some((r) => r.site === 'cross-site' && r.status === 403)) problems.push(`${round}: the launch never reached the door`);
        }
        const kept = await s.page.evaluate(async () => (await (await caches.match('/'))?.text()) || '');
        if (!kept.includes('paired/pwa.js') || kept.includes('xenon-app-launch')) problems.push('the worker keeps something other than the dashboard');
        return [...problems, ...s.csp.map((m) => `CSP: ${m}`)];
      } finally { await s.ctx.close(); }
    }],
    ['the app started again (a new process) opens the dashboard', async () => {
      const seen = await appRun(pw, rig, launcher, paired);
      state.notes.push(...seen.asked.map((r) => `new process     ${shape(r)}`));
      return seen.dashboard && seen.url === `${origin}/` ? [] : [`ended on ${seen.url}, dashboard ${seen.dashboard}`];
    }],
    ['a query and a fragment are dropped: the app lands on the bare start page', async () => {
      const seen = await appRun(pw, rig, launcher, paired, 'link', '/?panel=media&x=1#settings');
      return seen.dashboard && seen.url === `${origin}/` ? [] : [`ended on ${seen.url}, dashboard ${seen.dashboard}`];
    }],
    ['in the app, another path or a Referer keeps the refusal', async () => {
      const problems = [];
      const other = await appRun(pw, rig, launcher, paired, 'link', '/settings');
      if (other.dashboard || !other.url.endsWith('/settings')) problems.push(`other path: ended on ${other.url}`);
      const ref = await appRun(pw, rig, launcher, paired, 'link-ref', '/');
      expectRefused('referer', ref, problems);
      return problems;
    }],
    ['a forward that comes back stops, and the dashboard clears the stamp', async () => {
      const setStamp = async (s) => {
        await s.page.goto(`${origin}/pair`);
        await s.page.evaluate((k) => sessionStorage.setItem(k, String(Date.now())), STAMP);
        await s.page.goto(launcher.url('link'));
      };
      const problems = [];
      const stopped = await appRun(pw, rig, launcher, paired, 'link', '/', setStamp);
      expectRefused('loop guard', stopped, problems);
      const s = await browse(pw, rig, paired, launcher.url('link'));
      try {
        await setStamp(s);
        await s.page.goto(`${origin}/`);
        await settle(s.page);
        if (await s.page.evaluate((k) => sessionStorage.getItem(k), STAMP) !== null) problems.push('the dashboard left the stamp');
      } finally { await s.ctx.close(); }
      return problems;
    }],
    ['an app that was never paired lands on the pairing page', async () => {
      const fresh = mkdtempSync(path.join(work, 'fresh-'));
      try {
        const seen = await appRun(pw, rig, launcher, fresh);
        return !seen.dashboard && new URL(seen.url).pathname === '/pair' ? [] : [`ended on ${seen.url}, dashboard ${seen.dashboard}`];
      } finally { rmSync(fresh, { recursive: true, force: true, maxRetries: 3 }); }
    }],
  ];
}

export const workFolder = () => mkdtempSync(path.join(os.tmpdir(), 'xenon-paired-launch-browser-'));
