// The look for LED lights the first run asks for (server/lights/look-around.js): it opens an iCUE
// session only when iCUE runs, never keeps one nobody asked for, and changes no colour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// The module with everything it reaches replaced: what the PC has is the test's to say.
function load({ available = true, apps = ['iCUE.exe'], devices = [], boards = 0, enabled = false, wanted = false, provided = [], installed = false }) {
  const calls = [];
  const bridge = { config: { enabled }, connected: false, enumerating: false, devices: [] };
  const fakes = {
    '../lights/bridge-state.js': { bridge },
    '../lights/session.js': { connect() { calls.push('connect'); bridge.connected = true; bridge.devices = devices; } },
    '../lights/icue-here.js': { icueHere: () => installed },
    '../lights/sdk-load.js': { disconnect() { calls.push('disconnect'); } },
    '../lights/paint-rules.js': { shouldConnect: () => wanted },
    '../lights/sdk-write.js': { getDevices: () => bridge.devices },
    '../lights/sdk-dll.js': { isAvailable: () => available },
    '../lights/lighting-external.js': { getStatus: () => ({ providers: [{ devices: provided }] }) },
    '../lighting-native/board-probe.js': { probe: { refresh: async () => boards } },
    '../airflow/link-busy.js': { createLinkBusy: () => async () => apps },
  };
  const target = require.resolve('../lights/look-around.js');
  const kept = new Map();
  for (const [path, exports] of Object.entries(fakes)) {
    const id = require.resolve(path);
    kept.set(id, require.cache[id]);
    require.cache[id] = { id, filename: id, loaded: true, exports };
  }
  delete require.cache[target];
  const look = require(target);
  const restore = () => {
    delete require.cache[target];
    for (const [id, was] of kept) { if (was) require.cache[id] = was; else delete require.cache[id]; }
  };
  return { look, calls, restore };
}

const KEYBOARD = { model: 'K70 RGB PRO', type: 0x1, ledCount: 110 };

test('with iCUE open it reads the lights, then lets the session go because nobody asked for it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { look, calls, restore } = load({ devices: [KEYBOARD] });
  try {
    assert.deepEqual(await look.lookAround(), { count: 1, names: ['K70 RGB PRO'], place: 'desk', ready: true, on: false });
    assert.deepEqual(calls, ['connect']);
    t.mock.timers.tick(look.HOLD_MS);
    assert.deepEqual(calls, ['connect', 'disconnect']);
  } finally { restore(); }
});

test('a session the person started to use meanwhile is kept', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { look, calls, restore } = load({ devices: [KEYBOARD], wanted: true });
  try {
    await look.lookAround();
    t.mock.timers.tick(look.HOLD_MS);
    assert.deepEqual(calls, ['connect']);
  } finally { restore(); }
});

test('no session is asked for with iCUE closed, without its library, or when the lights are known already', async () => {
  for (const pc of [{ apps: [] }, { available: false }, { provided: [KEYBOARD] }]) {
    const { look, calls, restore } = load({ devices: [KEYBOARD], ...pc });
    try {
      const found = await look.lookAround();
      assert.deepEqual(calls, []);
      assert.equal(found?.count ?? 0, pc.provided ? 1 : 0);
    } finally { restore(); }
  }
});

test('a board Xenon could drive but was not told to is found and not ready', async () => {
  const { look, restore } = load({ apps: [], boards: 1 });
  try {
    assert.deepEqual(await look.lookAround(), { count: 1, names: [], place: 'case', ready: false, on: false });
  } finally { restore(); }
});

test('iCUE installed and closed is said beside the board, since its lights stay unseen', async () => {
  for (const [installed, apps, said] of [[true, [], 'closed'], [false, [], undefined]]) {
    const { look, calls, restore } = load({ installed, apps, boards: 1 });
    try {
      const found = await look.lookAround();
      assert.deepEqual([found.ready, found.icue, calls], [false, said, []]);
    } finally { restore(); }
  }
});
