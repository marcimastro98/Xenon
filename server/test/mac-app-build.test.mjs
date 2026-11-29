// tools/mac-app: a local Mac app from the working tree. The engine comes from the snapshot sha
// (so uncommitted work is inside), and the app is built with that engine and no updater artifacts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { steps, outputs, TARGETS } from '../../tools/mac-app/plan.mjs';

const SHA = 'a'.repeat(40);

test('the engine from the snapshot, then the app and DMG with the engine overlay and no updater', () => {
  const [engine, app] = steps({ repo: '/r', sha: SHA, arch: 'arm64', noUpdater: '/t/no-updater.json' });
  assert.deepEqual(engine.args, ['tools/engine-bundle/cli.mjs', '--ref', SHA, '--arch', 'arm64']);
  assert.equal(app.cwd, '/r/apps/native');
  assert.deepEqual(app.args, ['tauri', 'build', '--target', 'aarch64-apple-darwin', '--bundles', 'app,dmg',
    '--config', '/r/apps/native/src-tauri/tauri.engine.conf.json', '--config', '/t/no-updater.json']);
});

test('a wrong arch or something that is not a sha stops it', () => {
  assert.throws(() => steps({ repo: '/r', sha: SHA, arch: 'ppc', noUpdater: 'x' }), /unsupported arch/);
  assert.throws(() => steps({ repo: '/r', sha: 'HEAD', arch: 'arm64', noUpdater: 'x' }), /not a commit sha/);
});

test('it says where the app lands', () => {
  assert.equal(outputs('/r', 'x64').app, `/r/apps/native/src-tauri/target/${TARGETS.x64}/release/bundle/macos/Xenon.app`);
});
