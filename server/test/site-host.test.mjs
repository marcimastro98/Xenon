// The website's Cloudflare host (site-host/worker.js) must answer every address the way GitHub
// Pages did: the site's canonical URLs end in .html, the app reads /community/, and old links use
// both /faq and /faq.html. A fake ASSETS binding stands in for the uploaded docs/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { candidates, liveIsNewer, sharedPath, SECURITY_HEADERS } from '../../site-host/worker.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = new Set(['/index.html', '/faq.html', '/it/index.html', '/catalog/index.html', '/community/catalog.json', '/404.html', '/demo/js/app.js']);
const env = {
  ASSETS: {
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      return FILES.has(p) ? new Response('file ' + p, { status: 200, headers: { 'content-type': 'text/plain' } }) : new Response('', { status: 404 });
    },
  },
};
const get = (p, init) => worker.fetch(new Request('https://xenon-app.com' + p, init), env);

test('candidates: a folder is its index, a name without a dot may be an .html page', () => {
  assert.deepEqual(candidates('/'), ['/index.html']);
  assert.deepEqual(candidates('/it/'), ['/it/index.html']);
  assert.deepEqual(candidates('/faq'), ['/faq', '/faq.html']);
  assert.deepEqual(candidates('/faq.html'), ['/faq.html']);
  assert.deepEqual(candidates('/v4.2/notes'), ['/v4.2/notes', '/v4.2/notes.html']);
});

test('pages answer like GitHub Pages: .html kept, extensionless served, folders redirected', async () => {
  const faq = await get('/faq.html');
  assert.equal(faq.status, 200, '/faq.html is never redirected: it is the canonical URL');
  assert.equal(await faq.text(), 'file /faq.html');
  assert.equal(await (await get('/faq')).text(), 'file /faq.html');
  assert.equal(await (await get('/')).text(), 'file /index.html');
  const it = await get('/it?x=1');
  assert.equal(it.status, 301);
  assert.equal(it.headers.get('location'), 'https://xenon-app.com/it/?x=1');
  assert.equal(await (await get('/it/')).text(), 'file /it/index.html');
});

test('the catalog the app reads is there, readable from any origin', async () => {
  const res = await get('/community/catalog.json');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('a missing page is the site 404 page with a 404 status', async () => {
  const res = await get('/nope');
  assert.equal(res.status, 404);
  assert.equal(await res.text(), 'file /404.html');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('sharedPath: a language prefix falls back to the shared page, /creators/ to the catalog', () => {
  assert.equal(sharedPath('/zh/catalog/'), '/catalog/');
  assert.equal(sharedPath('/ja/create/'), '/create/');
  assert.equal(sharedPath('/creators/'), '/catalog/');
  assert.equal(sharedPath('/it/'), null, 'a language home is never moved');
  assert.equal(sharedPath('/de/catalog/'), null, 'not a language of the site');
  assert.equal(sharedPath('/nope'), null);
});

test('a localized address with no page of its own goes to the shared page (Search Console 404s)', async () => {
  const res = await get('/zh/catalog/?q=1');
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://xenon-app.com/catalog/?q=1');
  assert.equal((await get('/creators/')).headers.get('location'), 'https://xenon-app.com/catalog/');
  // Only when the shared page exists: anything else stays an honest 404.
  assert.equal((await get('/zh/nope.html')).status, 404);
  // A language page that exists is served, never redirected.
  assert.equal(await (await get('/it/')).text(), 'file /it/index.html');
});

test('www goes to the bare domain, and only reads are served', async () => {
  const res = await worker.fetch(new Request('https://www.xenon-app.com/faq.html?a=1'), env);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://xenon-app.com/faq.html?a=1');
  assert.equal((await get('/faq.html', { method: 'POST', body: 'x' })).status, 405);
});

test('the host serves the built docs/ untouched, and the workflow deploys it after the build', () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'site-host/wrangler.jsonc'), 'utf8');
  assert.match(cfg, /"directory": "\.\.\/docs"/);
  assert.match(cfg, /"html_handling": "none"/, 'the automatic modes redirect /faq.html to /faq');
  assert.ok(workerFirst().includes('/*'), 'every address not excluded runs the Worker');
  assert.doesNotMatch(cfg, /account_id/, 'the account comes from the CI secret');
  const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8').replace(/\r\n/g, '\n');
  const deploy = yml.indexOf('wrangler@');
  assert.ok(deploy > yml.indexOf('node tools/build-seo.mjs'), 'deployed after the last builder');
  assert.match(yml, /- 'site-host\/\*\*'/);
  assert.match(fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8'), /^site-host\/\s+export-ignore/m, 'never in the update zip');
});

// The supporter hub's live copy of /community/ (its src/site-live.js writes it on each publish).
function fakeLive(items) {
  return {
    get: async (key) => {
      const o = items[key];
      if (!o) return null;
      return { body: o.body, httpEtag: '"e-' + key + '"', httpMetadata: { contentType: o.type || 'application/json' }, customMetadata: o.meta };
    },
  };
}
const liveEnv = (items, built = 1000) => ({ ...env, LIVE: fakeLive(items), SITE_COMMIT_TIME: String(built) });
const getLive = (p, e, init) => worker.fetch(new Request('https://xenon-app.com' + p, init), e);

test('liveIsNewer compares the copy with the build, and a missing build time means none', () => {
  assert.equal(liveIsNewer({ committedAt: '1001' }, '1000'), true);
  assert.equal(liveIsNewer({ committedAt: '1000' }, '1000'), false, 'the same commit: the build has it');
  assert.equal(liveIsNewer({ committedAt: '999' }, '1000'), false);
  assert.equal(liveIsNewer({}, '1000'), false);
  assert.equal(liveIsNewer({ committedAt: '5' }, undefined), true);
});

test('a publish newer than the build is served at once, with CORS and an etag', async () => {
  const e = liveEnv({ 'community/catalog.json': { body: '{"live":1}', meta: { committedAt: '1005' } } });
  const res = await getLive('/community/catalog.json', e);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), '{"live":1}');
  assert.equal(res.headers.get('content-type'), 'application/json');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const again = await getLive('/community/catalog.json', e, { headers: { 'if-none-match': res.headers.get('etag') } });
  assert.equal(again.status, 304);
  const head = await getLive('/community/catalog.json', e, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('once the deploy has caught up, the built file wins again', async () => {
  const e = liveEnv({ 'community/catalog.json': { body: '{"live":1}', meta: { committedAt: '1000' } } }, 1000);
  assert.equal(await (await getLive('/community/catalog.json', e)).text(), 'file /community/catalog.json');
});

test('a removed file answers 404 until the deploy drops it; other paths never read the copy', async () => {
  const e = liveEnv({
    'community/codes/gone.txt': { body: '', meta: { committedAt: '1005', deleted: '1' } },
    'faq.html': { body: 'not from the copy', meta: { committedAt: '9999' } },
  });
  const gone = await getLive('/community/codes/gone.txt', e);
  assert.equal(gone.status, 404);
  assert.equal(await gone.text(), 'file /404.html');
  assert.equal(await (await getLive('/faq.html', e)).text(), 'file /faq.html');
});

test('a failing bucket leaves the site on its build', async () => {
  const log = console.log; console.log = () => {};
  try {
    const e = { ...env, LIVE: { get: async () => { throw new Error('r2 down'); } }, SITE_COMMIT_TIME: '1' };
    assert.equal(await (await getLive('/community/catalog.json', e)).text(), 'file /community/catalog.json');
  } finally { console.log = log; }
});

test('every answer carries the security headers, a 404 and a redirect target included', async () => {
  for (const p of ['/faq.html', '/community/catalog.json', '/nope']) {
    const res = await get(p);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.equal(res.headers.get(k), v, p + ' ' + k);
  }
  assert.match(SECURITY_HEADERS['content-security-policy'], /object-src 'none'/);
  assert.doesNotMatch(SECURITY_HEADERS['content-security-policy'], /script-src|default-src/, 'a script allowlist would break inline scripts');
  assert.doesNotMatch(SECURITY_HEADERS['content-security-policy'], /upgrade-insecure/, 'the Maker calls http://127.0.0.1:3030');
});

/** The run_worker_first patterns of site-host/wrangler.jsonc. */
function workerFirst() {
  const cfg = fs.readFileSync(path.join(ROOT, 'site-host/wrangler.jsonc'), 'utf8');
  const m = /"run_worker_first": (\[[^\]]*\])/.exec(cfg);
  assert.ok(m, 'run_worker_first is a list of patterns');
  return JSON.parse(m[1]);
}

/** Every file under a folder of docs/, as paths relative to it. */
function filesUnder(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
}

/** docs/_headers as { '/demo/*': { 'header-name': 'value' } }. */
function headerRules() {
  const rules = {};
  let current = null;
  for (const line of fs.readFileSync(path.join(ROOT, 'docs/_headers'), 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) { current = rules[line.trim()] = {}; continue; }
    const at = line.indexOf(':');
    current[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
  }
  return rules;
}

test('the folders served without the Worker hold no page, and get the headers the Worker gives', () => {
  const skipped = workerFirst().filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  assert.ok(skipped.includes('/demo/js/*'), 'opening the demo alone is ~1000 requests');
  const rules = headerRules();
  for (const [rule, headers] of Object.entries(rules)) {
    assert.deepEqual(headers, { 'access-control-allow-origin': '*', ...SECURITY_HEADERS }, 'docs/_headers for ' + rule);
  }
  for (const p of skipped) {
    assert.match(p, /^(\/[\w-]+)+\/\*$/, 'a folder, never a page pattern: ' + p);
    assert.ok(!/^\/(community|\.well-known)\//.test(p), p + ' needs the Worker (live copy, security.txt)');
    const folder = p.slice(0, -1);
    assert.ok(Object.keys(rules).some((r) => folder.startsWith(r.slice(0, -1))), 'docs/_headers covers ' + p);
    // A skipped path never reaches the Worker: a folder there would not answer with its index.html.
    const dir = path.join(ROOT, 'docs', folder);
    if (fs.existsSync(dir)) assert.deepEqual(filesUnder(dir).filter((f) => f.endsWith('.html')), [], 'no page under ' + p);
  }
  // docs/demo/ is git-ignored, built only by the deploy, so its folders come from the build script:
  // the ones it copies, plus shared/ and the demo runtime it writes.
  assert.ok(!skipped.includes('/demo/*'), '/demo/ itself needs the Worker to answer with its index.html');
  const build = fs.readFileSync(path.join(ROOT, 'tools/build-demo.mjs'), 'utf8');
  const copied = JSON.parse(/export const COPY_ALLOWLIST = (\[[^\]]+\])/.exec(build)[1].replace(/'/g, '"'));
  const demo = path.join(ROOT, 'docs/demo');
  const built = fs.existsSync(demo) ? fs.readdirSync(demo, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];
  for (const d of new Set([...copied, 'shared', 'demo', ...built])) {
    assert.ok(skipped.includes('/demo/' + d + '/*'), 'docs/demo/' + d + '/ served without the Worker');
  }
});

test('security.txt (RFC 9116) names a contact and an Expires date still in the future', async () => {
  const res = await get('/.well-known/security.txt');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/plain/);
  const body = await res.text();
  assert.match(body, /^Contact: mailto:support@xenon-app\.com$/m);
  const exp = /^Expires: (.+)$/m.exec(body);
  assert.ok(exp && Date.parse(exp[1]) > Date.now(), 'Expires must be renewed');
  assert.equal((await get('/security.txt')).status, 200);
});
