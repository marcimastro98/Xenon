#!/usr/bin/env node
// The engine handoff end to end on real Linux, in a throwaway container. An engine
// installed from a release tag (default v5.3.1) runs on a spare port; the app's own
// handoff code (apps/native/src-tauri/src/engine_install/handoff.rs, through its
// ignored e2e test) hands it this working tree as a carried engine: first a broken
// copy, which the engine's updater must roll back, then the real one, which it must
// take while keeping the user's data. Needs Docker and the xenon-linux-scene image
// (Rust and the app's Linux libraries). Cargo's downloads and build stay in two
// Docker volumes, so a second run takes minutes, not half an hour.
//   node tools/engine-handoff-e2e.mjs [--from v5.3.1|HEAD] [--no-rsync]
// --from HEAD runs this branch's own updater (the carried engine then counts one
// version up); --no-rsync leaves rsync out, as on a minimal Arch: an updater from
// before copy_tree must then be left alone, a newer one copies with find and tar.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE = 'xenon-linux-scene:latest';
const PORT = 4130;

// Runs as an ordinary user: root passes every permission check the updater makes.
const TESTER = String.raw`set -euo pipefail
export PATH=/usr/local/cargo/bin:$PATH CARGO_HOME=/cache/cargo CARGO_TARGET_DIR=/cache/target RUSTUP_HOME=/usr/local/rustup
cd ~
mkdir -p old src bundle/app bundle/node-runtime
tar -xf /e2e/old.tar -C old
tar -xf /e2e/new.tar -C src
tar -xf /e2e/new.tar -C bundle/app
echo "== installing the old engine's dependencies"
(cd old && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
mkdir -p old/server/data && echo kept > old/server/data/e2e-mark.txt
node -e '
const fs = require("fs");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const old = read("old/package.json").version;
const file = "bundle/app/package.json";
const pkg = read(file);
if (pkg.version === old) pkg.version = old.replace(/(\d+)$/, (n) => String(Number(n) + 1));
fs.writeFileSync(file, JSON.stringify(pkg, null, 2));
fs.writeFileSync("bundle/bundle.json", JSON.stringify({ version: pkg.version, files: ["server/server.js"] }));
'
cp -r bundle broken && echo 'this is not javascript (' >> broken/app/server/server.js
start_engine() {
  # By its full path, as install.sh and the app start it.
  (cd ~/old && XENON_PORT=__PORT__ nohup node "$HOME/old/server/server.js" >> ~/engine.log 2>&1 &)
  for i in $(seq 60); do curl -s -o /dev/null http://127.0.0.1:__PORT__/ping && break; sleep 1; done
  echo "== engine: $(curl -s http://127.0.0.1:__PORT__/version)"
}
updater_said() {
  echo "-- update-result.json: $(cat ~/old/server/data/update-result.json 2>/dev/null)"
  echo "-- the updater's log:"; tail -n 30 ~/old/server/data/update/update.log 2>/dev/null | sed 's/^/   /'
}
start_engine
cd src/apps/native/src-tauri
echo "== building the app's tests"
cargo test --lib --no-run -q 2>&1 | tail -3
run() {
  echo "== handoff of $1, expected: $2"
  XENON_E2E_ROOT=~/old XENON_E2E_BUNDLE=$1 XENON_E2E_PORT=__PORT__ XENON_E2E_EXPECT=$2 \
    cargo test --lib -q e2e_a_real_engine -- --ignored --nocapture 2>&1 | grep -E 'test result|panicked|assert|left|right|Facts' || true
}
if ! command -v rsync >/dev/null && [ ! -f ~/old/server/updates/copy-tree.sh ]; then
  run ~/bundle left
  echo "== engine now: $(curl -s http://127.0.0.1:__PORT__/version)"
  exit 0
fi
run ~/broken rolled_back
updater_said
# The engine refuses a second apply for a few minutes after one; the app tries
# again only at a later start, so start the engine again as that start would.
pkill -f "$HOME/old/server/server.js" || true; sleep 2; start_engine
run ~/bundle updated
# The updater ends a moment after the new engine answers.
for i in $(seq 30); do grep -q 'apply OK' ~/old/server/data/update/update.log && break; sleep 1; done
updater_said
# The app starts the updater told to open no browser tab: it says so.
if grep -q 'quiet: not opening the dashboard' ~/old/server/data/update/update.log; then echo "== browser: not opened"; else echo "== browser: OPENED"; fi
echo "== engine now: $(curl -s http://127.0.0.1:__PORT__/version)"
echo "== user data: $(cat ~/old/server/data/e2e-mark.txt 2>/dev/null || echo LOST)"
`;

// The engine's updater on Linux copies with rsync and finds the engine with ss,
// as a desktop has them.
const SETUP = (rsync) => `set -e
apt-get update -qq >/dev/null && apt-get install -y -qq ${rsync ? 'rsync ' : ''}iproute2 >/dev/null
useradd -m tester
mkdir -p /cache/cargo /cache/target && chown -R tester /cache
su tester -c 'bash /e2e/tester.sh'`;

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(' ')} failed (${r.status})`);
}

function workingTree() {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`);
  return r.stdout.split('\0').filter((f) => f && existsSync(path.join(ROOT, f)));
}

function main() {
  const at = process.argv.indexOf('--from');
  const from = at > 0 ? process.argv[at + 1] : 'v5.3.1';
  const rsync = !process.argv.includes('--no-rsync');
  const dir = mkdtempSync(path.join(tmpdir(), 'xenon-handoff-e2e-'));
  chmodSync(dir, 0o755); // the container's user is not this one
  try {
    run('git', ['archive', '--format=tar', '-o', path.join(dir, 'old.tar'), from === 'HEAD' ? 'HEAD' : `refs/tags/${from}`]);
    const list = path.join(dir, 'files.txt');
    writeFileSync(list, workingTree().join('\n'));
    run('tar', ['-cf', path.join(dir, 'new.tar'), '--no-xattrs', '-T', list], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
    writeFileSync(path.join(dir, 'tester.sh'), TESTER.replaceAll('__PORT__', String(PORT)));
    console.log(`handoff e2e: ${from} -> this working tree, in ${IMAGE}${rsync ? '' : ', no rsync'}`);
    run('docker', ['run', '--rm', '-v', `${dir}:/e2e:ro`, '-v', 'xenon-handoff-cargo:/cache/cargo',
      '-v', 'xenon-handoff-target:/cache/target', IMAGE, 'bash', '-c', SETUP(rsync)]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main();
