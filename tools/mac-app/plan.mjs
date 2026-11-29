// The steps of a local macOS app build (build.mjs): the engine the app carries, built from a
// snapshot of the working tree (uncommitted work too), then the Tauri app and DMG with that
// engine and without updater artifacts (they need the signing key). Pure, so it is tested.
import { join } from 'node:path';

export const TARGETS = Object.freeze({ arm64: 'aarch64-apple-darwin', x64: 'x86_64-apple-darwin' });

/** @param {{ repo: string, sha: string, arch: string, noUpdater: string }} o */
export function steps({ repo, sha, arch, noUpdater }) {
  const target = TARGETS[arch];
  if (!target) throw new Error(`unsupported arch ${arch}`);
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`not a commit sha: ${sha}`);
  const native = join(repo, 'apps', 'native');
  return [
    { cwd: repo, cmd: process.execPath, args: ['tools/engine-bundle/cli.mjs', '--ref', sha, '--arch', arch] },
    {
      cwd: native,
      cmd: 'npx',
      args: ['tauri', 'build', '--target', target, '--bundles', 'app,dmg',
        '--config', join(native, 'src-tauri', 'tauri.engine.conf.json'), '--config', noUpdater],
    },
  ];
}

/** Where the build leaves the app and the DMG. */
export function outputs(repo, arch) {
  const bundle = join(repo, 'apps', 'native', 'src-tauri', 'target', TARGETS[arch], 'release', 'bundle');
  return { app: join(bundle, 'macos', 'Xenon.app'), dmgDir: join(bundle, 'dmg') };
}
