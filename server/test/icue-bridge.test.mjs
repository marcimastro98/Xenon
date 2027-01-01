// The iCUE bridge (server/sdk-example/icue-bridge.js) run as a converted widget runs it: env.js,
// then the bridge, then the widget's own script, in one frame-like context fed SDK messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { convertIcueWidget } = require('../icue-import/convert.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const sdkFile = (f) => fs.readFileSync(path.join(here, '..', 'sdk-example', f));
const BRIDGE = sdkFile('icue-bridge.js');
const KIT = sdkFile('icue-kit.js');
const PLUGIN_FILES = Object.fromEntries(['media', 'fps', 'notifications', 'link', 'filesystem', 'storage', 'reader'].map((n) => [n, sdkFile(`icue-${n}.js`)]));

const tick = () => new Promise((r) => setTimeout(r, 5));

const SENSORS = [
  { id: '/cpu/0/temperature/1', hw: 'Test CPU', hwKind: 'cpu', type: 'temperature', name: 'Package', value: 60, unit: '°C' },
  { id: '/gpu/0/temperature/0', hw: 'Test GPU', hwKind: 'gpu', type: 'temperature', name: 'GPU Core', value: 50, unit: '°C' },
  { id: '/board/0/fan/1', hw: 'Test Board', hwKind: 'board', type: 'fan', name: 'Fan #1', value: 900, unit: 'RPM' },
  { id: '/board/0/fan/2', hw: 'Test Board', hwKind: 'board', type: 'fan', name: 'Pump', value: 2400, unit: 'RPM' },
];

function page(metas, pageCode = '/* widget */') {
  return `<!DOCTYPE html><html><head>${metas}</head><body><script>${pageCode}</script></body></html>`;
}

function frame({ plugins, metas = '', widgetCode, permissions, parsing = false, pageCode }) {
  const manifest = { id: 'com.example.t', name: 'T', version: '1.0.0', required_plugins: plugins, ...(permissions ? { permissions } : {}) };
  const res = convertIcueWidget({
    files: [
      { path: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest)) },
      { path: 'index.html', bytes: Buffer.from(page(metas, pageCode)) },
      { path: 'translation.json', bytes: Buffer.from(JSON.stringify({ it: { translation: { Hello: 'Ciao' } } })) },
    ],
    bridge: BRIDGE, kit: KIT, plugins: PLUGIN_FILES,
  });
  assert.ok(res.ok);
  const env = Buffer.from(res.files.find((f) => f.path === 'xenon-icue/env.js').data, 'base64').toString('utf8');
  const posted = [];
  const beats = [];
  const listeners = [];
  const events = [];
  const parent = { postMessage: (m) => posted.push(m) };
  const sandbox = {
    console, setTimeout, Promise, btoa, atob, Event: class { constructor(type) { this.type = type; } },
    // A beat the test plays by hand (`beats`), so no real interval keeps the run alive.
    setInterval: (fn) => { beats.push(fn); return beats.length; },
    document: {
      readyState: parsing ? 'loading' : 'complete',
      dispatchEvent: (e) => events.push(e.type),
      addEventListener: (type, fn) => events.push({ type, fn }),
    },
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    parent, log: [],
  };
  sandbox.window = sandbox;
  // No code made from text, as the widget sandbox's CSP (`script-src 'self'`).
  const ctx = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
  vm.runInContext(env, ctx);
  // The page's own order: env, the kit, the plugin files it ships, the bridge.
  const html = Buffer.from(res.files.find((f) => f.path === 'index.html').data, 'base64').toString('utf8');
  for (const [, src] of html.matchAll(/<script src="(xenon-icue\/[a-z]+\.js)"><\/script>/g)) {
    if (src === 'xenon-icue/env.js' || src === 'xenon-icue/net.js') continue;
    vm.runInContext(Buffer.from(res.files.find((f) => f.path === src).data, 'base64').toString('utf8'), ctx);
  }
  vm.runInContext(widgetCode, ctx);
  const sendFrom = (source, m) => listeners.forEach((fn) => fn({ source, data: { xenonSdk: 1, ...m } }));
  const send = (m) => sendFrom(parent, m);
  return { ctx, posted, beats, events, send, sendFrom, run: (code) => vm.runInContext(code, ctx), manifest: res.manifest };
}

const SENSOR_METAS = `
<meta name="x-icue-property" content="sensorId" data-label="tr('Sensor')" data-type="sensors-combobox"
 data-default="plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')">
<meta name="x-icue-property" content="showUnits" data-label="Units" data-type="switch" data-default="true">
<meta name="x-icue-property" content="digits" data-label="Digits" data-type="combobox" data-values="['0', '1', '2']" data-default="'1'">
<meta name="x-icue-property" content="textColor" data-label="Color" data-type="color" data-default="'#F08E33'">`;

const SENSOR_WIDGET = `
log.push('load:' + textColor + ':' + showUnits);
icueEvents = {
  onICUEInitialized: () => log.push('icue:' + sensorId),
  onDataUpdated: () => log.push('data:' + showUnits + ':' + digits),
};
pluginSensorsdataproviderEvents = {
  onInitialized: () => {
    log.push('plugin:' + pluginSensorsdataprovider_initialized + ':' + iCUE_initialized);
    plugins.Sensorsdataprovider.sensorValueChanged.connect((id, v) => log.push('value:' + id + '=' + v));
    plugins.Sensorsdataprovider.sensorRemoved.connect((id) => log.push('removed:' + id));
  },
};`;

test('bridge: hello first, settings in place before the widget runs, then iCUE start order', async () => {
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas: SENSOR_METAS, widgetCode: SENSOR_WIDGET });
  assert.deepEqual(JSON.parse(JSON.stringify(f.posted)), [{ xenonSdk: 1, type: 'hello' }]);
  assert.deepEqual(f.run('log'), ['load:#F08E33:true'], 'defaults exist at load, as in iCUE');
  f.send({ type: 'init', lang: 'it', streams: ['sensors'], options: {} });
  assert.equal(f.run('iCUE_initialized'), false, 'waits for the first sensors before starting');
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  assert.deepEqual(f.run('log').slice(1), ['plugin:true:false', 'icue:/cpu/0/temperature/1', 'data:true:1'], 'iCUE calls onDataUpdated once after the start');
  assert.equal(f.run('iCUE_initialized'), true);
  assert.equal(f.run('iCUE.iCUELanguage'), 'it');
  assert.deepEqual(f.events, ['icue-channel-ready']);
});

// A widget may set icueEvents in a `type="module"` script, which runs once the page is parsed.
test('bridge: a start that comes while the page is still parsing waits for it, as iCUE\'s channel does', () => {
  const f = frame({ plugins: [], widgetCode: 'log.push("parsed");', parsing: true });
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.run('iCUE_initialized'), false);
  f.run('icueEvents = { onICUEInitialized: () => log.push("icue") }; document.readyState = "interactive";');
  const waiting = f.events.find((e) => e.type === 'DOMContentLoaded');
  assert.ok(waiting, 'listens for the end of parsing');
  waiting.fn();
  assert.equal(f.run('iCUE_initialized'), true);
  assert.deepEqual(f.run('log'), ['parsed', 'icue']);
});

test('bridge: sensor getters answer on asyncResponse, the blocking default at once', async () => {
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas: SENSOR_METAS, widgetCode: SENSOR_WIDGET });
  f.send({ type: 'init', lang: 'en', streams: ['sensors'], options: {} });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  f.run(`
    window.answers = {};
    const p = plugins.Sensorsdataprovider;
    p.asyncResponse.connect((rid, v) => { answers[rid] = v; });
    p.getSensorValue(1, '/cpu/0/temperature/1'); p.getSensorUnits(2, '/cpu/0/temperature/1');
    p.sensorIsConnected(3, '/nope'); p.getSensorType(4, '/board/0/fan/2'); p.getSensorKind(5, '/gpu/0/temperature/0');
    p.getAllSensorIds(6); p.getSensorName(7, '/cpu/0/temperature/1'); p.getSensorValue(8, '/nope');`);
  await tick();
  const a = f.run('answers');
  assert.equal(a[1], '60');
  assert.equal(a[2], '°C');
  assert.equal(a[3], false);
  assert.equal(a[4], 'pump');
  assert.equal(a[5], 'gpu-temp');
  assert.deepEqual([...a[6]], SENSORS.map((s) => s.id));
  assert.equal(a[7], 'Package');
  assert.equal(a[8], '-1', 'an unknown sensor reads as iCUE says it: -1');
  assert.equal(f.run("plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'gpu-temp')"), '/gpu/0/temperature/0');
  assert.equal(f.run("plugins.Sensorsdataprovider.getDefaultSensorIdBlock('fan', '')"), '/board/0/fan/1');
});

test('bridge: later readings become iCUE signals, in the user\'s temperature unit', async () => {
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas: SENSOR_METAS, widgetCode: SENSOR_WIDGET });
  f.send({ type: 'init', lang: 'en', streams: ['sensors'], options: {}, hwTempUnit: 'f' });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: [{ ...SENSORS[0], value: 70 }, SENSORS[1]] } });
  const log = f.run('log');
  assert.ok(log.includes('value:/cpu/0/temperature/1=158'), log.join(' '));
  assert.ok(log.includes('removed:/board/0/fan/1'));
  assert.equal(f.run('iCUE.defaultTemperatureUnit()'), '°F');
});

test('bridge: with no sensor catalog (a Mac), the system readings stand in, and the catalog wins once it comes', () => {
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas: SENSOR_METAS, widgetCode: SENSOR_WIDGET });
  f.send({ type: 'init', lang: 'en', streams: ['sensors', 'system'], options: {} });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: [] } });
  assert.equal(f.run('iCUE_initialized'), false, 'waits for system too');
  f.send({ type: 'data', stream: 'system', data: { cpuTemp: 48, gpuTemp: null, cpu: 12, memory: { percent: 61 },
    power: { cpu: 20 }, fans: [{ name: 'Pump', kind: 'ctrl', rpm: 2600 }] } });
  assert.deepEqual(f.run('log').slice(1), ['plugin:true:false', 'icue:xenon/cpu/temperature', 'data:true:1']);
  assert.equal(f.run("plugins.Sensorsdataprovider.getDefaultSensorIdBlock('pump', '')"), 'xenon/fan/0');
  assert.equal(f.run("plugins.Sensorsdataprovider.getDefaultSensorIdBlock('load', '')"), 'xenon/cpu/load');
  f.send({ type: 'data', stream: 'system', data: { cpuTemp: 51 } });
  assert.ok(f.run('log').includes('value:xenon/cpu/temperature=51'));
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  assert.ok(f.run('log').includes('removed:xenon/cpu/temperature'), 'the real catalog replaces the stand-ins');
  assert.equal(f.run("plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')"), '/cpu/0/temperature/1');
});

test('bridge: a change in Xenon\'s options reaches the widget as iCUE data', () => {
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas: SENSOR_METAS, widgetCode: SENSOR_WIDGET });
  f.send({ type: 'init', lang: 'en', streams: ['sensors'], options: { showUnits: true, digits: 'c1' } });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  assert.equal(f.run('digits'), '1');
  f.send({ type: 'options', values: { showUnits: false, digits: 'c2' } });
  assert.equal(f.run('log').at(-1), 'data:false:2');
});

test('bridge: Automatic, an untouched text and a sensor left to the widget get iCUE\'s own default', () => {
  const metas = `
    <meta name="x-icue-property" content="fmt" data-label="'F'" data-type="tab-buttons" data-default="iCUE.default24HourFormat() ? '24' : '12'"
      data-values="[{'key':'12','value':'12h'},{'key':'24','value':'24h'}]">
    <meta name="x-icue-property" content="brand" data-label="'B'" data-type="textfield" data-default="tr('Hello')">
    <meta name="x-icue-property" content="tint" data-label="'T'" data-type="color" data-default="'#FF8800'">
    <meta name="x-icue-property" content="size" data-label="'S'" data-type="slider" data-default="40" data-min="10" data-max="90">
    <meta name="x-icue-property" content="probe" data-label="'P'" data-type="sensors-combobox"
      data-default="plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')">`;
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas, widgetCode: 'icueEvents = { onDataUpdated: () => {} };' });
  f.send({ type: 'init', lang: 'it', streams: ['sensors'], options: { fmt: 'auto', brand: '', tint: '#FF8800', size: 40, probe: '' } });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  assert.match(f.run('fmt'), /^(12|24)$/, 'Automatic: worked out from the PC');
  assert.equal(f.run('brand'), 'Ciao', 'untouched: translated as in iCUE');
  assert.equal(f.run('tint'), '#FF8800');
  assert.equal(f.run('size'), 40);
  assert.equal(f.run('probe'), '/cpu/0/temperature/1', "the widget's own pick");
  f.send({ type: 'options', values: { fmt: 'c0', brand: 'Mine', tint: '#00ff00', size: 75, probe: '/board/0/fan/1' } });
  assert.deepEqual(['fmt', 'brand', 'tint', 'size', 'probe'].map((n) => f.run(n)), ['12', 'Mine', '#00ff00', 75, '/board/0/fan/1']);
});

test('bridge: starts anyway when the sensors grant was not given', async () => {
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas: SENSOR_METAS, widgetCode: SENSOR_WIDGET });
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.run('iCUE_initialized'), true);
  assert.equal(f.run('sensorId'), '', 'no sensor to default to');
});

test('bridge: tr answers from the widget\'s translations, in the user\'s language', async () => {
  const f = frame({ plugins: [], widgetCode: 'window.said = []; tr("Hello").then((t) => said.push(t)); tr("Other").then((t) => said.push(t));' });
  await tick();
  assert.deepEqual([...f.run('said')], [], 'waits for the language');
  f.send({ type: 'init', lang: 'it', streams: [], options: {} });
  await tick();
  assert.deepEqual([...f.run('said')], ['Ciao', 'Other']);
});

const MEDIA_WIDGET = `
pluginMediadataproviderEvents = { onInitialized: () => {
  plugins.Mediadataprovider.songNameChanged.connect(() => log.push('song:' + plugins.Mediadataprovider.songName));
  plugins.Mediadataprovider.isPlayingChanged.connect(() => log.push('playing:' + plugins.Mediadataprovider.isPlaying));
} };`;

test('bridge: media follows the media stream and its controls are Xenon media actions', async () => {
  const f = frame({ plugins: ['widgetbuilder.mediadataprovider:Media:1.1'], widgetCode: MEDIA_WIDGET });
  assert.deepEqual(f.manifest.actions, ['media']);
  f.send({ type: 'init', lang: 'en', streams: ['media'], actions: ['media'], options: {} });
  f.send({ type: 'data', stream: 'media', data: { title: 'One', artist: 'A', playbackStatus: 'Playing', thumbnail: 'https://x/y.jpg' } });
  assert.equal(f.run('plugins.Mediadataprovider.songName'), 'One');
  assert.equal(f.run('plugins.Mediadataprovider.thumbnail'), '', 'only a picture the frame can load');
  f.send({ type: 'data', stream: 'media', data: { title: 'Two', artist: 'A', playbackStatus: 'Paused' } });
  assert.deepEqual([...f.run('log')], ['song:Two', 'playing:false']);
  f.run('plugins.Mediadataprovider.triggerPlayPause(); plugins.Mediadataprovider.triggerNextTrack();');
  assert.deepEqual(JSON.parse(JSON.stringify(f.posted.slice(1).map((m) => m.action))), [{ type: 'media', cmd: 'playpause' }, { type: 'media', cmd: 'next' }]);
  f.run("plugins.Mediadataprovider.asyncResponse.connect((id, v) => log.push(id + ':' + v)); plugins.Mediadataprovider.getArtist(9);");
  await tick();
  assert.equal(f.run('log').at(-1), '9:A');
});

test("bridge: a clock gets the PC's time zone and hour format, as iCUE gives them", async () => {
  const metas = `
<meta name="x-icue-property" content="timeZone" data-label="Zone" data-type="search-combobox"
 data-values="iCUE.allTimeZones()" data-default="iCUE.defaultTimeZone()">
<meta name="x-icue-property" content="timeFormat" data-label="Time Format" data-type="tab-buttons"
 data-values="[{'key':'12h','value':'12h'},{'key':'24h','value':'24h'}]" data-default="iCUE.default24HourFormat()">`;
  const f = frame({ plugins: [], metas, widgetCode: "log.push('load:' + timeZone + ':' + timeFormat);" });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // The clocks compare the key ('12h' or '24h'), never a true or false.
  assert.match(f.run('log')[0], new RegExp(`^load:${zone.replace('+', '\\+')}:(12h|24h)$`));
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.run('iCUE.default24HourFormat()'), '12h', 'English counts in 12 hours, like Xenon\'s automatic clock');
  const it = frame({ plugins: [], metas, widgetCode: '' });
  it.send({ type: 'init', lang: 'it', streams: [], options: {} });
  assert.equal(it.run('iCUE.default24HourFormat()'), '24h');
  assert.equal(f.run('iCUE.defaultTimeZone()'), zone);
  assert.ok(f.run('iCUE.allTimeZones()').includes(zone));
  // A PC set to UTC: the canonical list has no 'UTC', yet the PC's zone is still one of the choices.
  const utc = frame({ plugins: [], metas, widgetCode: '' });
  utc.run("const real = Intl; Intl = { ...real, supportedValuesOf: real.supportedValuesOf, DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: 'UTC' }) }) };");
  utc.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.ok(utc.run('iCUE.allTimeZones()').includes('UTC'));
  const date = await f.run("iCUE.formatUserLocaleDate('UTC', 'en-GB')");
  assert.equal(date, new Date().toLocaleDateString('en-GB', { timeZone: 'UTC' }));
});

test('bridge: ignores messages that do not come from the host', () => {
  const f = frame({ plugins: [], widgetCode: '' });
  f.sendFrom({ postMessage() {} }, { type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.run('iCUE_initialized'), false);
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.run('iCUE_initialized'), true);
});

test('bridge: a picked picture reaches an iCUE widget as MediaViewer reads it, filling the widget', () => {
  const metas = `<meta name="x-icue-property" content="bg" data-label="'Image'" data-type="media-selector"
      data-filters="['*.png', '*.mp4']">`;
  const f = frame({ plugins: [], metas, widgetCode: 'icueEvents = { onDataUpdated: () => {} };' });
  f.run('innerWidth = 840; innerHeight = 344;');
  f.send({ type: 'init', lang: 'en', streams: [], options: { bg: null } });
  assert.equal(f.run('typeof bg'), 'undefined', 'none picked: undefined, as iCUE leaves it');
  f.send({ type: 'options', values: { bg: { url: 'http://127.0.0.1:3030/sdk/widget/x/__xenon-media/bg.0a1b2c3d.1920x1080.png', type: 'image', width: 1920, height: 1080 } } });
  const m = JSON.parse(f.run('JSON.stringify(bg)'));
  assert.equal(m.pathToAsset, 'http://127.0.0.1:3030/sdk/widget/x/__xenon-media/bg.0a1b2c3d.1920x1080.png');
  assert.equal(m.baseWidth, 840);
  assert.equal(m.baseHeight, 344);
  assert.equal(m.angle, 0);
  assert.ok(1920 * m.scale >= 840 && 1080 * m.scale >= 344, 'covers the widget');
  assert.equal(Math.round(m.positionX + (1920 * m.scale) / 2), 420, 'centered across');
  assert.equal(Math.round(m.positionY + (1080 * m.scale) / 2), 172, 'centered down');
  f.send({ type: 'options', values: { bg: null } });
  assert.equal(f.run('typeof bg'), 'undefined', 'removed');
});

test("bridge: a time zone left to the PC is iCUE's default zone, a picked one is handed as it is", () => {
  const metas = `<meta name="x-icue-property" content="timeZone" data-label="'Zone'" data-type="combobox"
      data-values="iCUE.allTimeZones()" data-default="iCUE.defaultTimeZone()">`;
  const f = frame({ plugins: [], metas, widgetCode: 'icueEvents = { onDataUpdated: () => {} };' });
  f.send({ type: 'init', lang: 'en', streams: [], options: { timeZone: '' } });
  assert.equal(f.run('timeZone'), Intl.DateTimeFormat().resolvedOptions().timeZone);
  f.send({ type: 'options', values: { timeZone: 'Asia/Tokyo' } });
  assert.equal(f.run('timeZone'), 'Asia/Tokyo');
});

test('bridge: a place reaches an iCUE weather widget as its Open-Meteo id', () => {
  const metas = `<meta name="x-icue-property" content="weatherLocation" data-label="'Location'" data-type="search-combobox"
      data-values="OpenMeteo.getWeatherLocations" data-default="OpenMeteo.getDefaultLocation">`;
  const f = frame({ plugins: [], metas, widgetCode: 'icueEvents = { onDataUpdated: () => {} };' });
  f.send({ type: 'init', lang: 'en', streams: [], options: { weatherLocation: { id: 100001, name: 'Milan', lat: 45.46, lon: 9.19 } } });
  assert.equal(f.run('weatherLocation'), '100001');
  f.send({ type: 'options', values: { weatherLocation: null } });
  assert.ok(!f.run('weatherLocation'), 'no place known: the widget asks for one, as in iCUE');
});

test('bridge: a sensor list is the sensors picked with their colors, else iCUE\'s default as a list of one', () => {
  const metas = `<meta name="x-icue-property" content="sensorsFactoryValues" data-label="'Add Sensor'" data-type="sensors-factory"
      data-default="plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')">`;
  const f = frame({ plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0'], metas, widgetCode: 'icueEvents = { onDataUpdated: () => {} };' });
  assert.equal(f.manifest.options[0].kind, 'sensors');
  f.send({ type: 'init', lang: 'en', streams: ['sensors'], options: { sensorsFactoryValues: null } });
  f.send({ type: 'data', stream: 'sensors', data: { sensors: SENSORS } });
  const def = JSON.parse(JSON.stringify(f.run('sensorsFactoryValues')));
  assert.equal(def.length, 1);
  assert.equal(typeof def[0].sensorId, 'string');
  assert.equal(def[0].color, undefined, 'the widget\'s own default color');
  f.send({ type: 'options', values: { sensorsFactoryValues: [{ sensor: '/gpu/0/temperature/0', color: '#ff0000' }] } });
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('sensorsFactoryValues'))), [{ sensorId: '/gpu/0/temperature/0', color: '#ff0000' }]);
});

test('bridge: FPS follows the perf stream, with the game\'s process, as iCUE\'s Fps plugin gives them', async () => {
  const f = frame({ plugins: ['widgetbuilder.fpsdataprovider:Fps:1.0'], widgetCode: `
    var seen = [];
    pluginFpsdataproviderEvents = { onInitialized: () => {
      plugins.Fpsdataprovider.fpsUpdated.connect((v) => seen.push(['fps', v]));
      plugins.Fpsdataprovider.fpsAvailabilityChanged.connect((v) => seen.push(['available', v]));
      plugins.Fpsdataprovider.processChanged.connect((v) => seen.push(['process', v]));
      plugins.Fpsdataprovider.asyncResponse.connect((rid, v) => seen.push(['answer', rid, v]));
    } };` });
  assert.deepEqual(f.manifest.streams, ['perf']);
  f.send({ type: 'init', lang: 'en', streams: ['perf'], options: {} });
  f.send({ type: 'data', stream: 'perf', data: { active: false } });
  await tick();
  f.send({ type: 'data', stream: 'perf', data: { active: true, fps: 144.2, process: 'Game.exe' } });
  f.run('plugins.Fpsdataprovider.getCurrentProcess(7)');
  await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('seen'))), [['available', true], ['process', 'Game'], ['fps', 144], ['answer', 7, 'Game']]);
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('[plugins.Fpsdataprovider.currentFps, plugins.Fpsdataprovider.fpsAvailable, plugins.Fpsdataprovider.currentProcess]'))), [144, true, 'Game']);
});

test('bridge: the notification count is asked for on its beat and reaches iCUE\'s Notifications plugin', async () => {
  const f = frame({ plugins: ['widgetbuilder.notificationsprovider:Notifications:1.0'], widgetCode: `
    var seen = [];
    pluginNotificationsproviderEvents = { onInitialized: () => {
      plugins.Notificationsprovider.notificationCountChanged.connect(() => plugins.Notificationsprovider.getNotificationCount(seen.length + 1));
      plugins.Notificationsprovider.asyncResponse.connect((rid, v) => seen.push([rid, v]));
    } };` });
  assert.deepEqual(f.manifest.streams, ['notificationCount']);
  f.send({ type: 'init', lang: 'en', streams: ['notificationCount'], options: {} });
  const asks = () => f.posted.filter((m) => m.type === 'refresh').map((m) => m.stream);
  assert.deepEqual(asks(), ['notificationCount'], 'asked at once');
  f.send({ type: 'data', stream: 'notificationCount', data: { ok: true, state: 'allowed', count: 0 } });
  await tick();
  f.send({ type: 'data', stream: 'notificationCount', data: { ok: true, state: 'allowed', count: 4 } });
  await tick();
  f.send({ type: 'data', stream: 'notificationCount', data: { ok: true, state: 'off', count: null } });
  await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('seen'))), [[1, 4], [2, 0]], 'unknown reads as none');
  f.beats.forEach((beat) => beat());
  assert.deepEqual(asks(), ['notificationCount', 'notificationCount'], 'asked again on the beat');
});

test('bridge: a pull stream the person did not grant is never asked for', () => {
  const f = frame({ plugins: ['widgetbuilder.notificationsprovider:Notifications:1.0'] });
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.posted.filter((m) => m.type === 'refresh').length, 0);
  assert.equal(f.beats.length, 0);
});

test('bridge: iCUE\'s Link plugin opens an http(s) address through openUrl, and nothing else', () => {
  const f = frame({ plugins: ['widgetbuilder.linkprovider:Url:1.0'] });
  assert.deepEqual(f.manifest.actions, ['url']);
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  f.run(`plugins.Linkprovider.open('https://www.example.com/a'); plugins.Linkprovider.open('javascript:alert(1)');
    plugins.Linkprovider.open('file:///C:/x'); plugins.Linkprovider.open(42)`);
  const opened = f.posted.filter((m) => m.type === 'action').map((m) => m.action);
  assert.deepEqual(JSON.parse(JSON.stringify(opened)), [{ type: 'openUrl', url: 'https://www.example.com/a' }]);
});

test('bridge: iCUE\'s File System plugin reports a watched file, its changes as lines, and a folder\'s files', async () => {
  const f = frame({
    plugins: ['widgetbuilder.filesystemprovider:FileSystem:1.0'],
    permissions: [{ type: 'file', path: '<Documents>/w/a.txt' }, { type: 'folder', path: '<Documents>/w/logs' }, { type: 'file', path: '../x' }],
    widgetCode: `
    var seen = [];
    pluginFilesystemproviderEvents = { onInitialized: () => {
      const fs = plugins.Filesystemprovider;
      fs.fileChanged.connect((p, c) => seen.push(['changed', p, c]));
      fs.fileContentDiff.connect((p, a, r) => seen.push(['diff', p, a, r]));
      fs.fileAdded.connect((p, c) => seen.push(['added', p, c]));
      fs.fileRemoved.connect((p) => seen.push(['removed', p]));
      fs.watchPath('{Documents}/w/a.txt');
      fs.watchPath('{Documents}/w/logs');
    } };` });
  assert.deepEqual(f.manifest.streams, ['files']);
  assert.deepEqual(f.manifest.files, [{ kind: 'file', path: '<Documents>/w/a.txt' }, { kind: 'folder', path: '<Documents>/w/logs' }]);
  f.send({ type: 'init', lang: 'en', streams: ['files'], options: {} });
  const asks = () => f.posted.filter((m) => m.type === 'fileRead');
  const last = () => asks().at(-1);
  const answer = (items) => f.send({ type: 'file_result', id: last().id, ok: true, items });
  assert.deepEqual(JSON.parse(JSON.stringify(last().items)), [{ path: '{Documents}/w/a.txt' }, { path: '{Documents}/w/logs' }]);
  answer([
    { asked: '{Documents}/w/a.txt', ok: true, kind: 'file', path: 'C:/U/w/a.txt', mtimeMs: 1, content: 'one\ntwo' },
    { asked: '{Documents}/w/logs', ok: true, kind: 'folder', path: 'C:/U/w/logs', entries: [{ name: 'x.log', mtimeMs: 1 }] },
  ]);
  f.beats.forEach((b) => b());
  assert.deepEqual(JSON.parse(JSON.stringify(last().items)), [{ path: '{Documents}/w/a.txt', since: 1 }, { path: '{Documents}/w/logs' }, { path: 'C:/U/w/logs/x.log' }]);
  answer([
    { asked: '{Documents}/w/a.txt', ok: true, kind: 'file', path: 'C:/U/w/a.txt', mtimeMs: 2, content: 'one\nthree' },
    { asked: '{Documents}/w/logs', ok: true, kind: 'folder', path: 'C:/U/w/logs', entries: [{ name: 'x.log', mtimeMs: 1 }, { name: 'y.log', mtimeMs: 2 }] },
    { asked: 'C:/U/w/logs/x.log', ok: true, kind: 'file', path: 'C:/U/w/logs/x.log', mtimeMs: 1, content: 'hello' },
  ]);
  f.beats.forEach((b) => b());
  answer([
    { asked: '{Documents}/w/a.txt', ok: true, kind: 'file', path: 'C:/U/w/a.txt', mtimeMs: 2 },
    { asked: '{Documents}/w/logs', ok: true, kind: 'folder', path: 'C:/U/w/logs', entries: [] },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('seen'))), [
    ['changed', 'C:/U/w/a.txt', 'one\ntwo'],
    ['changed', 'C:/U/w/a.txt', 'one\nthree'], ['diff', 'C:/U/w/a.txt', ['three'], ['two']],
    ['added', 'C:/U/w/logs/x.log', 'hello'],
    ['removed', 'C:/U/w/logs/x.log'],
  ], 'y.log went before it was announced: never announced, never removed');
});

test('bridge: without the files grant the File System plugin never asks', () => {
  const f = frame({ plugins: ['widgetbuilder.filesystemprovider:FileSystem:1.0'], permissions: [{ type: 'file', path: '<Documents>/a.txt' }],
    widgetCode: 'pluginFilesystemproviderEvents = { onInitialized: () => plugins.Filesystemprovider.watchPath("{Documents}/a.txt") };' });
  f.send({ type: 'init', lang: 'en', streams: [], options: {} });
  assert.equal(f.posted.filter((m) => m.type === 'fileRead').length, 0);
});

test('bridge: a file Xenon answers "later" is still announced, and a capped folder removes nothing', () => {
  const f = frame({ plugins: ['widgetbuilder.filesystemprovider:FileSystem:1.0'], permissions: [{ type: 'folder', path: '<Documents>/w' }],
    widgetCode: `var seen = [];
    pluginFilesystemproviderEvents = { onInitialized: () => {
      const fs = plugins.Filesystemprovider;
      fs.fileAdded.connect((p) => seen.push(['added', p]));
      fs.fileRemoved.connect((p) => seen.push(['removed', p]));
      fs.watchPath('{Documents}/w');
    } };` });
  f.send({ type: 'init', lang: 'en', streams: ['files'], options: {} });
  const last = () => f.posted.filter((m) => m.type === 'fileRead').at(-1);
  const answer = (items) => f.send({ type: 'file_result', id: last().id, ok: true, items });
  const folder = (names, more = false) => ({ asked: '{Documents}/w', ok: true, kind: 'folder', path: 'C:/U/w', more, entries: names.map((name) => ({ name, mtimeMs: 1 })) });
  answer([folder(['a'])]);
  f.beats.forEach((b) => b());
  answer([folder(['a', 'b'])]);
  f.beats.forEach((b) => b());
  answer([folder(['a', 'b']), { asked: 'C:/U/w/b', ok: false, error: 'later' }]);
  f.beats.forEach((b) => b());
  assert.ok(last().items.some((i) => i.path === 'C:/U/w/b'), 'asked again');
  answer([folder(['b'], true), { asked: 'C:/U/w/b', ok: true, kind: 'file', path: 'C:/U/w/b', mtimeMs: 1, content: 'x' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(f.run('seen'))), [['added', 'C:/U/w/b']], 'a fell past the cap: not removed');
});

const plain = (v) => JSON.parse(JSON.stringify(v));   // a value from the frame's realm, compared as data

test('storage: a widget that keeps state in local storage gets it from its Xenon store, read before it starts', async () => {
  const f = frame({
    plugins: [], pageCode: 'localStorage.getItem("x")',
    widgetCode: 'icueEvents = { onICUEInitialized: () => { log.push("init:" + localStorage.getItem("best score")); localStorage.setItem("best score", "42"); } };',
  });
  assert.equal(f.manifest.storage, true, 'the manifest asks for the store');
  const key = `ls.${Buffer.from('best score').toString('base64url')}`;   // the store key a page key becomes
  await tick();
  assert.equal(f.posted.find((m) => m.type === 'store'), undefined, 'nothing before init: the host drops a store request that comes before hello');
  f.send({ type: 'init', lang: 'en', streams: [] });
  await tick();
  const keys = f.posted.find((m) => m.type === 'store');
  assert.deepEqual(plain(keys.op), { op: 'keys' });
  assert.deepEqual(plain(f.run('log')), [], 'the widget waits for its saved state');
  f.send({ type: 'store_result', id: keys.id, ok: true, keys: [key, 'other'] });
  await tick();
  const get = f.posted.filter((m) => m.type === 'store').pop();
  assert.deepEqual(plain(get.op), { op: 'get', key }, 'keys the widget did not write are not read');
  f.send({ type: 'store_result', id: get.id, ok: true, value: '7' });
  await tick();
  await tick();
  assert.deepEqual(plain(f.run('log')), ['init:7']);
  const set = f.posted.filter((m) => m.type === 'store').pop();
  assert.deepEqual(plain(set.op), { op: 'set', key, value: '42' });
  assert.equal(f.run('localStorage.length'), 1);
  assert.equal(f.run('sessionStorage.getItem("a")'), null);
});

test('storage: what the page saves while it loads is written once the host answers, and wins over the saved value', async () => {
  const f = frame({
    plugins: [], pageCode: 'localStorage.setItem("n", "2")',
    widgetCode: 'localStorage.setItem("n", "2"); icueEvents = { onICUEInitialized: () => log.push(localStorage.getItem("n")) };',
  });
  const asked = () => f.posted.filter((m) => m.type === 'store');
  await tick();
  assert.equal(asked().length, 0);
  f.send({ type: 'init', lang: 'en', streams: [] });
  await tick();
  const key = `ls.${Buffer.from('n').toString('base64url')}`;
  assert.deepEqual(plain(asked().map((m) => m.op)), [{ op: 'keys' }, { op: 'set', key, value: '2' }]);
  f.send({ type: 'store_result', id: asked()[0].id, ok: true, keys: [key] });
  await tick();
  f.send({ type: 'store_result', id: asked().at(-1).id, ok: true, value: '1' });
  await tick();
  await tick();
  assert.deepEqual(plain(f.run('log')), ['2']);
});

test('storage: a widget that never names it gets no store', () => {
  assert.equal(frame({ plugins: [], widgetCode: '' }).manifest.storage, undefined);
});

// Real widgets read a setting by name with generated code, which the sandbox refuses (Flow for Discord).
const THEME = '<meta name="x-icue-property" content="theme" data-label="Theme" data-type="textfield" data-default="\'dark\'">';
const READ = (body) => `try { out = new Function(${body})(); } catch (e) { out = 'refused: ' + e.name; }`;

test('a setting read by name through new Function has the chosen value, and follows a change', async () => {
  const code = `var out; var name = 'theme'; function readIt() { ${READ(`'return typeof ' + name + " !== 'undefined' ? " + name + ' : undefined'`)} return out; }
    var kept = new Function('return typeof ' + name + " !== 'undefined' ? " + name + ' : (window.' + name + ')');`;
  const f = frame({ plugins: [], metas: THEME, widgetCode: code, pageCode: code });
  f.send({ type: 'init', options: { theme: 'light' }, streams: [] });
  await tick();
  assert.equal(f.run('readIt()'), 'light');
  f.send({ type: 'options', values: { theme: 'blue' } });
  assert.equal(f.run('readIt()'), 'blue');
  assert.equal(f.run('kept()'), 'blue', 'a reader made once answers with the value as it is now');
});

test('the reader knows the plain ways of reading, and nothing that runs code', async () => {
  const code = 'var out; var calls = 0; function hit() { calls += 1; } // new Function(';
  const f = frame({ plugins: [], metas: THEME, widgetCode: code, pageCode: code });
  f.send({ type: 'init', options: { theme: 'light' }, streams: [] });
  await tick();
  const read = (body) => { f.run(READ(JSON.stringify(body))); return f.ctx.out; };
  assert.equal(read('return theme'), 'light');
  assert.equal(read('"use strict"; return (theme);'), 'light');
  assert.equal(read("return window['theme'] || null;"), 'light');
  assert.equal(read('try { return nothere; } catch (e) { return undefined; }'), undefined);
  assert.equal(read("return typeof nothere === 'undefined' ? null : nothere"), null);
  assert.equal(read('return nothere'), 'refused: ReferenceError');
  assert.equal(read('return iCUE_initialized'), true, "iCUE's own top-level bindings");
  for (const body of ['hit()', 'return hit()', 'theme = 1', 'return theme = 1', 'return `x`', 'return theme; hit()', 'return new Date', 'return this']) {
    assert.equal(read(body), 'refused: EvalError', body);
  }
  assert.equal(f.ctx.calls, 0);
  assert.equal(f.run('hit instanceof Function && Function.prototype === hit.__proto__'), true);
});
