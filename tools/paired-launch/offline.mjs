// The installed app when the PC answers nothing (#164, server/sw.js). A PC that is off, or a
// closed port behind a firewall that drops instead of refusing (Windows does), leaves a request
// waiting minutes: the app sat on its splash screen. The door is made to answer nothing
// (rig.silence), the app is opened from its icon, and it must show its last copy of the
// dashboard within seconds; once the door answers again, the page must still be there, reach
// the PC, and keep a fresh copy. Runs after scenarios.mjs, on the profile it paired.
import path from 'node:path';

import { browse, settle } from './scenarios.mjs';

const OFFLINE_WAIT_MS = 4000;           // sw.js
const SHOWN_WITHIN_MS = OFFLINE_WAIT_MS + 8000;
const WAIT_MS = 45_000;

const onDashboard = () => !!document.querySelector('script[src*="paired/pwa.js"]') && location.pathname === '/' && document.readyState !== 'loading';

/** @param {{ pw: any, rig: any, launcher: any, work: string, state: { notes: string[] } }} o */
export function offlineScenarios({ pw, rig, launcher, work, state }) {
  const paired = path.join(work, 'paired');
  return [['when the PC answers nothing, the app shows its last copy within seconds, and goes on once it answers', async () => {
    const s = await browse(pw, rig, paired, launcher.url('link'));
    const problems = [];
    try {
      await s.page.click('#go');
      await settle(s.page);
      const ready = await s.page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration('/'))?.active && !!(await caches.match('/')), null, { timeout: WAIT_MS }).then(() => true, () => false);
      if (!ready) return ['no service worker with a copy of the dashboard to start from'];
      rig.silence(true);
      const from = rig.mark();
      await s.page.goto(launcher.url('link'));
      const started = Date.now();
      await s.page.click('#go');
      const shown = await s.page.waitForFunction(onDashboard, null, { timeout: WAIT_MS, polling: 100 }).then(() => Date.now() - started, () => -1);
      if (shown < 0) problems.push(`with the PC silent the app showed nothing in ${WAIT_MS / 1000} s`);
      else if (shown > SHOWN_WITHIN_MS) problems.push(`the copy took ${(shown / 1000).toFixed(1)} s (at most ${SHOWN_WITHIN_MS / 1000})`);
      if (rig.requests(from).length) problems.push('the door answered while it was meant to be silent');
      rig.silence(false);
      const back = await s.page.waitForFunction(async () => (await fetch('/version', { cache: 'no-store' })).ok, null, { timeout: WAIT_MS, polling: 500 }).then(() => true, () => false);
      if (!back) problems.push('the page never reached the PC once it answered again');
      const seen = await s.page.evaluate(() => ({ dashboard: !!document.querySelector('script[src*="paired/pwa.js"]'), url: location.pathname, reloadedTo: sessionStorage.getItem('xenon.versionReloadedTo') }));
      if (!seen.dashboard || seen.url !== '/') problems.push(`after the PC came back the app is on ${seen.url}`);
      if (seen.reloadedTo) problems.push(`the same version reloaded the page (${seen.reloadedTo})`);
      const answered = rig.requests(from).filter((r) => r.url === '/' || r.url.startsWith('/?'));
      if (!answered.length) problems.push('the held launch was never answered once the PC came back');
      const kept = await s.page.evaluate(async () => (await (await caches.match('/'))?.text()) || '');
      if (!kept.includes('paired/pwa.js')) problems.push('the copy is gone or is not the dashboard');
      state.notes.push(`PC silent      the last copy was on screen after ${(shown / 1000).toFixed(1)} s`, ...answered.map((r) => `PC back        ${r.method} ${r.url} ${r.status} site=${r.site} dest=${r.dest}`));
      return problems;
    } finally {
      rig.silence(false);
      await s.ctx.close();
    }
  }]];
}
