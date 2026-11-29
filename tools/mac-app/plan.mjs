// The steps of a local macOS app build (build.mjs): Xenon Helper (helper-mac/) for the one
// arch, sealed ad hoc with the hardened runtime the release signs it with; the engine the app
// carries, built from a snapshot of the working tree (uncommitted work too) with that helper
// inside; then the Tauri app and DMG without updater artifacts (they need the signing key).
// Pure, so it is tested.
import { join } from 'node:path/posix';   // Mac paths, also when the tests run on Windows

export const TARGETS = Object.freeze({ arm64: 'aarch64-apple-darwin', x64: 'x86_64-apple-darwin' });
const SWIFT_ARCH = Object.freeze({ arm64: 'arm64', x64: 'x86_64' });

/** The `swift build` arguments for the helper; with --show-bin-path it says where it lands. */
export function helperBuildArgs(arch) {
  if (!SWIFT_ARCH[arch]) throw new Error(`unsupported arch ${arch}`);
  return ['build', '-c', 'release', '--package-path', 'helper-mac', '--arch', SWIFT_ARCH[arch]];
}

/** @param {{ repo: string, sha: string, arch: string, noUpdater: string, helperBin: string }} o */
export function steps({ repo, sha, arch, noUpdater, helperBin }) {
  const target = TARGETS[arch];
  if (!target) throw new Error(`unsupported arch ${arch}`);
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`not a commit sha: ${sha}`);
  if (!helperBin) throw new Error('where does the helper build land?');
  const native = join(repo, 'apps', 'native');
  const helper = join(helperBin, 'xenon-helper');
  return [
    { cwd: repo, cmd: 'swift', args: helperBuildArgs(arch) },
    { cwd: repo, cmd: '/usr/bin/codesign', args: ['--force', '--options', 'runtime', '--sign', '-', helper] },
    { cwd: repo, cmd: process.execPath, args: ['tools/engine-bundle/cli.mjs', '--ref', sha, '--arch', arch, '--helper', helper] },
    {
      cwd: native,
      cmd: 'npx',
      args: ['tauri', 'build', '--target', target, '--bundles', 'app,dmg',
        '--config', join(native, 'src-tauri', 'tauri.engine.conf.json'), '--config', noUpdater],
    },
  ];
}

/**
 * Where the engine comes from: a snapshot of the uncommitted work, or with a clean tree
 * (`git status --porcelain` says nothing) the commit itself, which the snapshot tool refuses.
 * @param {string} status
 * @returns {'snapshot' | 'head'}
 */
export function engineSource(status) {
  return status.trim() ? 'snapshot' : 'head';
}

/** Where the build leaves the app and the DMG. */
export function outputs(repo, arch) {
  const bundle = join(repo, 'apps', 'native', 'src-tauri', 'target', TARGETS[arch], 'release', 'bundle');
  return { app: join(bundle, 'macos', 'Xenon.app'), dmgDir: join(bundle, 'dmg') };
}
