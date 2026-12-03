'use strict';

// ── Verified native-helper auto-refresh (the boot self-heal path) ─────────────
// The in-app self-update applies only the signed source zip; the native helper
// (xenon-helper.exe) ships as a SEPARATE release asset, so a freshly updated
// install would keep running a stale helper until the user re-ran INSTALL. The
// server heals it at boot — but, unlike the installer's TLS-only download
// (helper-update.ps1, the acknowledged first-install gap that code-signing will
// close), THIS path is cryptographically verified: it refuses to install any
// helper whose SHA-256 is not the one recorded in the release's Ed25519-SIGNED
// SHA256SUMS. Same signed manifest, same PINNED public key and same fail-closed
// discipline as self-update.js. Because this download auto-executes (the server
// spawns the exe), verifying it closes the "helper is the weakest link" gap: a
// swapped release asset or a MITM'd download no longer gets code run here.
//
// Trust chain: releases/latest (a beta build: its own tag) → SHA256SUMS (+ .sig) → verify the signature
// against the pinned key → the expected xenon-helper.exe hash → the downloaded
// exe must hash to exactly that before it can replace anything. Anything that
// does not verify fails closed and the helper simply stays on the PowerShell path.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { Readable } = require('stream');
const { UPDATE_PUBKEY_PEM, SELF_UPDATE_REPO, parseSumsEntry } = require('./self-update');
const { isBetaVersion } = require('./release-api-path.js');

const HELPER_ASSET = 'xenon-helper.exe';
// The macOS helper ships packed (release.yml: tar is the only way its executable
// bit survived a release download for install.sh), so the signed hash is the
// ARCHIVE's. Without this the updater could not ship it, and every Mac that
// updated in-app kept the helper its installer first put there.
const HELPER_ASSET_MAC = 'xenon-helper-macos.tar.gz';
// The lowest macOS helper this server works with: the twin of MIN_MAC_HELPER in
// install.sh and of helperVersion in helper-mac (a test holds the three equal).
// A Mac helper is replaced only BELOW it, never because a new build hashes
// differently: macOS ties Accessibility and Automation grants to the binary, so
// swapping it at every release would make every Mac grant them again.
const MIN_MAC_HELPER = '0.7.1';
// By full path: the system's own tar, never whichever one PATH finds first.
const TAR = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : '/usr/bin/tar';
const CAPTURE_ASSET = 'xenon-capture.exe';
// One universal (Apple silicon + Intel) binary; installed as `capture/xenon-capture`.
const CAPTURE_ASSET_MAC = 'xenon-capture-macos';
// x86-64 Linux; installed as `capture/xenon-capture`.
const CAPTURE_ASSET_LINUX = 'xenon-capture-linux-x64';
const SUMS_ASSET = 'SHA256SUMS';
const SIG_ASSET = 'SHA256SUMS.sig';

const normVer = (s) => String(s || '').trim().replace(/^v/i, '');

// opts (deps injectable for tests): helperExe (abs path), helperDir, appVersion,
// repo, fetchImpl, fsImpl, publicKeyPem, now, platform. `asset` names another binary the
// same release ships and the same signed SHA256SUMS covers (CAPTURE_ASSET, the
// capture engine): the trust chain is the same, only the file differs.
function createHelperUpdate(opts) {
  const o = opts || {};
  const helperExe = o.helperExe;
  const helperDir = o.helperDir || path.dirname(helperExe);
  const asset = o.asset || HELPER_ASSET;
  // Leftovers are named after the file on disk, which on macOS is not the asset's name.
  const local = path.basename(helperExe);
  const stem = local.replace(/\.exe$/i, '');
  const appVersion = normVer(o.appVersion);
  const repo = o.repo || SELF_UPDATE_REPO;
  const fetchImpl = o.fetchImpl || globalThis.fetch;
  const f = o.fsImpl || fs;
  const publicKeyPem = o.publicKeyPem || UPDATE_PUBKEY_PEM;
  const now = o.now || Date.now;
  const platform = o.platform || process.platform;
  const execFileImpl = o.execFileImpl || execFile;
  // A packed asset holds one file named like the one on disk; the signed hash
  // is the archive's, so the file is checked before, and unpacked after.
  const packed = /\.tar\.gz$/i.test(asset);
  // A minimum version replaces the hash test: the helper is current when it
  // says it is at least this (o.minVersion; the macOS helper, see above).
  const minVersion = normVer(o.minVersion);
  const stageDir = path.join(helperDir, local + '.stage');

  async function _json(url) {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'XenonEdgeHub', 'Accept': 'application/vnd.github+json' },
      signal: AbortSignal.timeout(25000),
    });
    if (!res || !res.ok) return null;
    return await res.json();
  }

  async function _text(url) {
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'XenonEdgeHub' }, signal: AbortSignal.timeout(25000) });
    if (!res || !res.ok) return null;
    return await res.text();
  }

  function _sha256File(p) {
    return new Promise((resolve, reject) => {
      const h = crypto.createHash('sha256');
      const rs = f.createReadStream(p);
      rs.on('data', (c) => h.update(c));
      rs.on('error', reject);
      rs.on('end', () => resolve(h.digest('hex')));
    });
  }

  function _assetUrl(rel, name) {
    const a = ((rel && rel.assets) || []).find((x) => x && x.name === name);
    return a ? a.browser_download_url : '';
  }

  // Drop temp/rename leftovers from a previous refresh (a .download that never
  // completed, or a .old-<ts> image released once the old server restarted).
  // BOTH spellings: the swap below names them `xenon-helper.exe.old-<ts>` (it
  // appends to the full filename) while older tooling wrote `xenon-helper.old-`.
  // This used to match only the second, so it could never clean up what it made
  // itself, and the orphans accumulated at ~12 MB each until someone noticed.
  function _cleanupLeftovers() {
    try {
      for (const n of f.readdirSync(helperDir)) {
        if (n.startsWith(stem + '.exe.old-') || n.startsWith(stem + '.old-') || n === local + '.download'
          || n === local + '.stage') {
          try { f.rmSync(path.join(helperDir, n), { force: true, recursive: true }); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }
  }

  const _run = (file, args) => new Promise((resolve) => {
    execFileImpl(file, args, { timeout: 10000, windowsHide: true },
      (err, stdout) => resolve(err ? null : String(stdout || '')));
  });

  // Whether the installed helper is below minVersion. One that cannot say
  // (broken, or too old to know --version) counts as below, as in install.sh.
  async function _belowMin() {
    const have = normVer(await _run(helperExe, ['--version']));
    if (!/^\d+(\.\d+)*$/.test(have)) return true;
    const a = have.split('.').map(Number), b = minVersion.split('.').map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
    }
    return false;
  }

  // The one member of a verified archive, extracted into a folder of its own.
  // Only a regular file counts: a link in its place would let the swap below
  // install whatever it pointed at.
  async function _unpack(archive) {
    f.rmSync(stageDir, { recursive: true, force: true });
    f.mkdirSync(stageDir, { recursive: true });
    await /** @type {Promise<void>} */ (new Promise((resolve, reject) => {
      execFileImpl(TAR, ['-xzf', archive, '-C', stageDir, local], { timeout: 60000, windowsHide: true },
        (err) => (err ? reject(err) : resolve()));
    }));
    const out = path.join(stageDir, local);
    if (!f.lstatSync(out).isFile()) throw new Error('not a file');
    return out;
  }

  // Returns a status string; never throws. See updates/helper-up-to-date.js ensureHelperUpToDate for
  // how each status maps to "done" vs "retry":
  //   up-to-date | installed | skip-not-latest | no-helper  → terminal (record)
  //   not-ready | signature-invalid | mismatch | error      → retry
  async function refresh() {
    return _fetchAndPlace(false);
  }

  // The same verified download, asked for by the user from Settings. refresh()
  // is an updater and never an installer, so a helper that never arrived (an
  // installer whose download was blocked, an antivirus that removed the exe)
  // stayed missing until someone re-ran the setup, and on the setup .exe that
  // is a folder they have never seen. Reported on Discord by someone who
  // reinstalled several times and still had no wave. Two differences only:
  // a missing exe is the case to fill, not a reason to stop, and the helper
  // comes from THIS version's release rather than latest, so an install that
  // is behind still gets the helper it was built against.
  async function install() {
    return _fetchAndPlace(true);
  }

  async function _fetchAndPlace(installing) {
    try {
      if (installing) {
        try { f.mkdirSync(helperDir, { recursive: true }); } catch { /* the write below says so */ }
      } else if (!f.existsSync(helperExe)) {
        return 'no-helper';
      }
      _cleanupLeftovers();
      // Asked first and offline: a current Mac helper costs no network at all.
      if (minVersion && !installing && !(await _belowMin())) return 'up-to-date';

      // A beta build heals from its own release: "latest" is the stable one.
      const rel = ((installing && appVersion) || isBetaVersion(appVersion))
        ? await _json(`https://api.github.com/repos/${repo}/releases/tags/v${appVersion}`)
        : await _json(`https://api.github.com/repos/${repo}/releases/latest`);
      if (!rel) return 'not-ready';

      // Only heal the helper to the version the running app expects. If the app
      // isn't on the latest release, latest's helper could pair a newer helper with
      // an older server — leave it until the app itself updates (which re-triggers).
      if (appVersion && normVer(rel.tag_name) !== appVersion) return 'skip-not-latest';

      const sumsUrl = _assetUrl(rel, SUMS_ASSET);
      const sigUrl = _assetUrl(rel, SIG_ASSET);
      const exeUrl = _assetUrl(rel, asset);
      if (!sumsUrl || !sigUrl || !exeUrl) return 'not-ready'; // CI still attaching assets

      const [sums, sigB64] = await Promise.all([_text(sumsUrl), _text(sigUrl)]);
      if (!sums || !sigB64) return 'not-ready';

      let sigOk = false;
      try {
        const key = crypto.createPublicKey(publicKeyPem);
        sigOk = crypto.verify(null, Buffer.from(sums, 'utf8'), key, Buffer.from(sigB64.trim(), 'base64'));
      } catch { sigOk = false; }
      if (!sigOk) return 'signature-invalid';

      const expected = parseSumsEntry(sums, asset);
      if (!expected) return 'not-ready'; // this release's signed sums don't cover the helper yet

      // Already the exact signed helper? Nothing to download.
      let installed = '';
      try { installed = await _sha256File(helperExe); } catch { /* re-download below */ }
      if (installed && installed === expected) return 'up-to-date';

      // Download to a temp file, hashing as it streams, and verify against the
      // signed hash BEFORE it can replace the running exe.
      const dl = helperExe + '.download';
      try { f.rmSync(dl, { force: true }); } catch { /* ignore */ }
      const res = await fetchImpl(exeUrl, { headers: { 'User-Agent': 'XenonEdgeHub' }, signal: AbortSignal.timeout(180000) });
      if (!res || !res.ok || !res.body) return 'not-ready';
      const h = crypto.createHash('sha256');
      await new Promise((resolve, reject) => {
        const ws = f.createWriteStream(dl);
        const rs = Readable.fromWeb(res.body);
        rs.on('data', (c) => h.update(c));
        rs.on('error', reject);
        ws.on('error', reject);
        ws.on('finish', resolve);
        rs.pipe(ws);
      });
      if (h.digest('hex') !== expected) {
        try { f.rmSync(dl, { force: true }); } catch { /* ignore */ }
        return 'mismatch';
      }
      let src = dl;
      if (packed) {
        try { src = await _unpack(dl); } catch { _cleanupLeftovers(); return 'error'; }
        try { f.rmSync(dl, { force: true }); } catch { /* cleaned next run */ }
      }

      // Install. A running server may hold the old exe mapped: deleting is blocked,
      // but RENAMING a running image is allowed — the fresh exe is picked up on the
      // next restart and the .old leftover is cleaned next run. rename() can't
      // overwrite an existing target on Windows, so the old exe must move first.
      //
      // It moves ASIDE rather than away, and only after the new one is in place is
      // the aside copy dropped. The previous shape deleted the old exe and then
      // renamed the download over it, so a failure of that second step left the
      // machine with NO helper at all — silently, since the catch below just
      // returns 'error'. Nothing heals that: refresh() opens with a
      // `no-helper` early return, because it is an updater and never an installer,
      // so the exe stays missing until someone re-runs the setup by hand. Observed
      // in the wild, with only a `xenon-helper.exe.old-<ts>` orphan left behind.
      // A download is not executable on macOS and Linux until it is made so.
      if (platform !== 'win32') f.chmodSync(src, 0o755);
      const aside = helperExe + '.old-' + now();
      let moved = false;
      try { f.renameSync(helperExe, aside); moved = true; }
      catch { try { f.rmSync(helperExe, { force: true }); } catch { /* gone already */ } }
      try {
        f.renameSync(src, helperExe);
      } catch {
        // Put the working helper back before giving up: a retry later is fine,
        // a machine with no helper is not.
        if (moved) { try { f.renameSync(aside, helperExe); } catch { /* ignore */ } }
        try { f.rmSync(src, { force: true }); } catch { /* ignore */ }
        if (packed) _cleanupLeftovers();
        return 'error';
      }
      if (packed) _cleanupLeftovers();
      // A quarantined unsigned binary never runs (install.sh strips it too).
      // Node's own downloads carry no flag; this covers a shell that adds one.
      if (platform === 'darwin') await _run('/usr/bin/xattr', ['-d', 'com.apple.quarantine', helperExe]);
      // Best effort: still mapped by a running child → cleaned on the next run.
      if (moved) { try { f.rmSync(aside, { force: true }); } catch { /* ignore */ } }
      return 'installed';
    } catch {
      return 'error';
    }
  }

  return { refresh, install };
}

module.exports = { createHelperUpdate, HELPER_ASSET, HELPER_ASSET_MAC, MIN_MAC_HELPER, CAPTURE_ASSET, CAPTURE_ASSET_MAC, CAPTURE_ASSET_LINUX };
