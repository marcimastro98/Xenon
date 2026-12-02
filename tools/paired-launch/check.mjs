// Does the installed app on Android open the dashboard, and does nothing else get in by the
// same way? (GitHub #164, server/paired/app-launch.js.) Chrome opens an installed web app as a
// navigation from another site, and the paired-device HTTPS door refuses those. This starts a
// side copy with that door (rig.mjs), then tries the app's launch and everything another site
// could do with the same shape in a real Chromium, and checks the launch page in WebKit and
// Firefox. It prints one line per scenario and the requests the door saw, and exits 1 when
// anything is wrong. Nothing of the installed app is touched; the browsers are headless.
//
//   node tools/paired-launch/check.mjs [--port 3058] [--door-port 3544] [--base <commit>] [--keep]
//
// Run it from Git Bash on Windows (it needs openssl). `--base` tries server/ as it was at that
// commit (before the fix, the app scenarios must fail). `--keep` leaves the copy's folder.
import { rmSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadPlaywright } from '../toast-gallery/shoot.mjs';
import { TLS_NAME, rigPorts, startCopy } from './rig.mjs';
import { offlineScenarios } from './offline.mjs';
import { scenarios, startLauncher, workFolder } from './scenarios.mjs';

const LAUNCH_HEADERS = { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', Accept: 'text/html' };

export function parseArgs(argv) {
  const o = { port: 3058, doorPort: 3544, keep: false, base: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--keep') o.keep = true;
    else if (a === '--port') o.port = argv[++i];
    else if (a === '--door-port') o.doorPort = argv[++i];
    else if (a === '--base') o.base = argv[++i];
    else throw new Error(`usage: check.mjs [--port N] [--door-port N] [--base commit] [--keep] (not ${a})`);
  }
  return { ...o, ports: rigPorts(o.port, o.doorPort) };
}

/** The launch page as the door sends it, served again from 127.0.0.1 with the same headers. */
function serveCopy(page) {
  const kept = ['content-type', 'content-security-policy', 'cross-origin-opener-policy', 'referrer-policy', 'x-content-type-options', 'cache-control'];
  const headers = Object.fromEntries(kept.map((k) => [k, page.headers[k]]).filter(([, v]) => v));
  const server = http.createServer((_req, res) => { res.writeHead(page.status, headers); res.end(page.text); });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}/`, stop: () => new Promise((c) => server.close(() => c())) })));
}

// WebKit (Safari, the macOS app) and Firefox: the page draws its refusal under its own CSP and
// does not move in a browser tab. Neither can stand in for an installed Android app.
async function otherEngines(pw, rig) {
  const page = await rig.door({ headers: LAUNCH_HEADERS });
  if (page?.status !== 403) return [`the door answered the launch with ${page?.status}`];
  const copy = await serveCopy(page);
  const problems = [];
  try {
    for (const name of ['webkit', 'firefox']) {
      const browser = await pw[name].launch();
      try {
        const tab = await browser.newPage({ locale: 'en-US' });
        const csp = [];
        tab.on('console', (m) => { if (/Content Security Policy|Refused|CSP/i.test(m.text())) csp.push(m.text().slice(0, 160)); });
        await tab.goto(copy.url);
        await tab.waitForTimeout(1500);
        const seen = await tab.evaluate(() => ({ url: location.href, heading: document.getElementById('h')?.textContent || '', shown: getComputedStyle(document.documentElement).visibility }));
        if (seen.url !== copy.url || !/somewhere else/i.test(seen.heading) || seen.shown !== 'visible') problems.push(`${name}: ${JSON.stringify(seen)}`);
        problems.push(...csp.map((m) => `${name} CSP: ${m}`));
      } finally { await browser.close(); }
    }
  } finally { await copy.stop(); }
  return problems;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const pw = loadPlaywright();
  const work = workFolder();
  console.log(`building a side copy${o.base ? ` of server/ at ${o.base}` : ''} on ${o.ports.plain}, its HTTPS door on ${o.ports.door} as ${TLS_NAME}`);
  const rig = await startCopy({ ports: o.ports, keep: o.keep, base: o.base });
  const launcher = await startLauncher(rig.origin);
  const state = { cookie: '', notes: [] };
  let failed = 0;
  try {
    const pair = await rig.plain({ method: 'POST', pathname: '/api/remote-access/pair', body: {} });
    const code = JSON.parse(pair?.text || '{}').code;
    if (!code) throw new Error(`no pairing code: ${pair?.status} ${pair?.text?.slice(0, 120)}`);
    const list = [...scenarios({ pw, rig, launcher, code, work, state }), ...offlineScenarios({ pw, rig, launcher, work, state }),
      ['WebKit and Firefox draw the launch page and stay on it', () => otherEngines(pw, rig)]];
    for (const [name, run] of list) {
      let problems;
      try { problems = await run(); } catch (e) { problems = [`threw: ${e.message.split('\n')[0]}`]; }
      if (problems.length) failed++;
      console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}${problems.map((p) => `\n       ${p}`).join('')}`);
    }
    console.log(`\nwhat the door saw for /:\n${state.notes.map((n) => `  ${n}`).join('\n')}`);
  } finally {
    await launcher.stop();
    await rig.stop();
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
  console.log(failed ? `\n${failed} scenario(s) failed` : '\nevery scenario passed');
  if (o.keep) console.log(`copy kept in ${rig.folder}`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
