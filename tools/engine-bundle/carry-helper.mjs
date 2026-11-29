#!/usr/bin/env node
// Puts Xenon Helper in the engine the installer carries, so a new install has it
// before its first start: the global shortcuts, the sound meters and the disk index
// work at once instead of after a download some seconds in. The release runs it
// right after signing the helper (release.yml `native` and `native-macos`), so
// only a signed copy travels; the shell copies it only where no helper is yet (engine_install/copy.rs),
// and the first-start download (server/updates/helper-first-install.js) stays for a
// setup that carries none.
//
//   node tools/engine-bundle/carry-helper.mjs <xenon-helper(.exe)> [--engine dir]
import { chmodSync, copyFileSync, existsSync, mkdirSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

// Linux has no helper. A Mac one is universal (a fat Mach-O), or one slice of a local build.
const MACH_O = ['cafebabe', 'cffaedfe'];   // fat header, 64-bit thin (little-endian)
const HELPERS = {
  win32: { name: 'xenon-helper.exe', looksRight: (head) => head[0] === 0x4d && head[1] === 0x5a },   // "MZ"
  darwin: { name: 'xenon-helper', looksRight: (head) => MACH_O.includes(head.toString('hex')) },
};

function firstBytes(file, count) {
  const fd = openSync(file, 'r');
  try {
    const head = Buffer.alloc(count);
    readSync(fd, head, 0, count, 0);
    return head;
  } finally {
    closeSync(fd);
  }
}

/**
 * Copies `exe` to `<engineDir>/app/server/helper/<name>`, the path the engine runs it from
 * (server/engine/paths.js HELPER_EXE). Throws on anything that is not a built engine and a
 * real helper program, so a broken release step fails the build instead of shipping.
 */
export function carryHelper({ exe, engineDir, platform = process.platform }) {
  const kind = HELPERS[platform];
  if (!kind) throw new Error(`no helper to carry on ${platform}`);
  if (!existsSync(join(engineDir, 'bundle.json'))) throw new Error(`no engine built at ${engineDir}`);
  if (!existsSync(exe) || !statSync(exe).isFile()) throw new Error(`no helper at ${exe}`);
  if (statSync(exe).size < 1024 || !kind.looksRight(firstBytes(exe, 4))) throw new Error(`${exe} is not a helper program`);
  const dest = join(engineDir, 'app', 'server', 'helper', kind.name);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(exe, dest);
  if (platform !== 'win32') chmodSync(dest, 0o755);   // the engine spawns it as it lies
  return dest;
}

export function parseCarryArgs(argv) {
  const opts = { exe: '', engineDir: join(repoRoot, 'apps', 'native', 'src-tauri', 'engine') };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--engine') {
      if (!argv[i + 1]) throw new Error('--engine needs a value');
      opts.engineDir = resolve(argv[++i]);
    } else if (!opts.exe && !argv[i].startsWith('--')) {
      opts.exe = resolve(argv[i]);
    } else {
      throw new Error(`unknown option ${argv[i]}`);
    }
  }
  if (!opts.exe) throw new Error('which helper? node tools/engine-bundle/carry-helper.mjs <xenon-helper(.exe)>');
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const dest = carryHelper(parseCarryArgs(process.argv.slice(2)));
    console.log(`[engine-bundle] helper carried: ${dest}`);
  } catch (err) {
    console.error(`[engine-bundle] ${err.message}`);
    process.exit(1);
  }
}
