// tools/mac-app: a local Mac app from the working tree. The engine comes from the snapshot sha
// (so uncommitted work is inside), and the app is built with that engine and no updater artifacts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engineSource, helperBuildArgs, steps, outputs, TARGETS } from '../../tools/mac-app/plan.mjs';

const SHA = 'a'.repeat(40);

const BIN = '/r/helper-mac/.build/release';

test('the helper, then the engine from the snapshot carrying it, then the app and DMG with no updater', () => {
  const [build, seal, engine, app] = steps({ repo: '/r', sha: SHA, arch: 'arm64', noUpdater: '/t/no-updater.json', helperBin: BIN });
  assert.deepEqual([build.cmd, ...build.args], ['swift', 'build', '-c', 'release', '--package-path', 'helper-mac', '--arch', 'arm64']);
  // The release signs it with the hardened runtime (release.yml native-macos); a local app is sealed the same way, ad hoc.
  assert.deepEqual(seal.args, ['--force', '--options', 'runtime', '--sign', '-', `${BIN}/xenon-helper`]);
  assert.deepEqual(engine.args, ['tools/engine-bundle/cli.mjs', '--ref', SHA, '--arch', 'arm64', '--helper', `${BIN}/xenon-helper`]);
  assert.equal(app.cwd, '/r/apps/native');
  assert.deepEqual(app.args, ['tauri', 'build', '--target', 'aarch64-apple-darwin', '--bundles', 'app,dmg',
    '--config', '/r/apps/native/src-tauri/tauri.engine.conf.json', '--config', '/t/no-updater.json']);
});

test('a wrong arch or something that is not a sha stops it', () => {
  assert.throws(() => steps({ repo: '/r', sha: SHA, arch: 'ppc', noUpdater: 'x', helperBin: BIN }), /unsupported arch/);
  assert.throws(() => steps({ repo: '/r', sha: 'HEAD', arch: 'arm64', noUpdater: 'x', helperBin: BIN }), /not a commit sha/);
  assert.throws(() => steps({ repo: '/r', sha: SHA, arch: 'arm64', noUpdater: 'x', helperBin: '' }), /where does the helper/);
  assert.deepEqual(helperBuildArgs('x64').slice(-2), ['--arch', 'x86_64']);
});

test('it says where the app lands', () => {
  assert.equal(outputs('/r', 'x64').app, `/r/apps/native/src-tauri/target/${TARGETS.x64}/release/bundle/macos/Xenon.app`);
});

test('with nothing uncommitted the engine is the commit itself, not a snapshot', () => {
  // The snapshot tool stops on a clean tree ("nothing to take"), and the build stopped with it.
  assert.equal(engineSource(''), 'head');
  assert.equal(engineSource('\n'), 'head');
  assert.equal(engineSource(' M server/server.js\n'), 'snapshot');
  assert.equal(engineSource('?? tools/new.mjs\n'), 'snapshot');
});
