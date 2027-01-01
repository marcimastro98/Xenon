// The iCUE widget import: the expression reader, the page rewrite, settings as options, the font
// swap and the whole conversion into a package /sdk/install accepts. The widget below is made up
// for the test; it uses the iCUE API the way the documented widgets do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseExpression, literalOf } = require('../icue-import/expressions.js');
const { readProperties, readGroups, rewriteHtml } = require('../icue-import/html.js');
const { toOptions } = require('../icue-import/options.js');
const { rewriteFonts } = require('../icue-import/fonts.js');
const { convertIcueWidget, xenonId } = require('../icue-import/convert.js');
const { frameOf } = require('../icue-import/frames.js');
const { validateWidgetPayload } = require('../sdk-widgets.js');

const PAGE = `<!DOCTYPE html>
<html>
	<head>
		<title>tr('Gauge')</title>
		<meta name="x-icue-property" content="selectedSensorId" data-label="tr('Sensor')" data-type="sensors-combobox"
			data-default="plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')">
		<meta name="x-icue-property" content="showUnits" data-label="tr('Units')" data-type="switch" data-default="true">
		<meta name="x-icue-property" content="digits" data-label="tr('Digits')" data-type="tab-buttons"
			data-values="[{'key':'0','value':'0'},{'key':'1','value':'0.0'}]" data-default="'1'">
		<meta name="x-icue-property" content="accentColor" data-label="Accent" data-type="color" data-default="'#FF8800'">
		<link rel="stylesheet" href="../common/tools/shared.css">
		<script src="../common/plugins/Wrapper.js"></script>
		<script type="application/json" id="x-icue-groups">
		[{ "title": "tr('Gauge Settings')", "properties": ["selectedSensorId", "showUnits", "digits"] }]
		</script>
		<style>
		@font-face { font-family: GaugeFont; src: url("qrc:/fonts/OpenSans-SemiBold.ttf"); font-weight: 600; }
		</style>
	</head>
	<body>
		<div id="value" onclick="x()"></div>
		<script type="module">
		icueEvents = { onICUEInitialized: () => {} };
		</script>
		<script>console.log(1)</script>
	</body>
</html>`;

const TRANSLATIONS = {
  en: { translation: { Sensor: 'Sensor', Units: 'Units', Digits: 'Digits', 'Gauge Settings': 'Gauge settings' } },
  it: { translation: { Sensor: 'Sensore', Units: 'Unità', Digits: 'Cifre', 'Gauge Settings': 'Impostazioni' } },
};

test('expressions: the forms widgets write, as descriptions the bridge resolves', () => {
  assert.deepEqual(parseExpression("'#FFFFFF'"), { v: '#FFFFFF' });
  assert.deepEqual(parseExpression('100'), { v: 100 });
  assert.deepEqual(parseExpression('-2.5'), { v: -2.5 });
  assert.deepEqual(parseExpression('true'), { v: true });
  assert.deepEqual(parseExpression("tr('Text Color')"), { tr: 'Text Color' });
  assert.deepEqual(parseExpression('iCUE.defaultTemperatureUnit()'), { fn: 'tempUnit' });
  assert.deepEqual(parseExpression("plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')"),
    { fn: 'defaultSensor', args: ['temperature', 'package'] });
  assert.deepEqual(literalOf(parseExpression("[{'key':'a','value':'A'}, {key: 'b', value: 'B'}]")),
    [{ key: 'a', value: 'A' }, { key: 'b', value: 'B' }]);
  assert.equal(parseExpression(''), null);
  assert.equal(parseExpression(undefined), null);
});

test('expressions: anything else is marked unsupported, never run', () => {
  for (const src of ['1 + 2', 'alert(1)', 'window.foo', "tr('a', 'b')", "tr(x)", "'open", 'a.b()']) {
    assert.ok('unsupported' in parseExpression(src), src);
  }
  assert.equal(literalOf(parseExpression("[tr('A')]")), undefined);
});

test('html: settings and groups are read from the head', () => {
  const props = readProperties(PAGE);
  assert.deepEqual(props.map((p) => [p.name, p.type]), [
    ['selectedSensorId', 'sensors-combobox'], ['showUnits', 'switch'], ['digits', 'tab-buttons'], ['accentColor', 'color'],
  ]);
  assert.deepEqual(props[0].default, { fn: 'defaultSensor', args: ['temperature', 'package'] });
  assert.deepEqual(props[3].label, { v: 'Accent' });
  assert.deepEqual(readGroups(PAGE), [{ title: { tr: 'Gauge Settings' }, properties: ['selectedSensorId', 'showUnits', 'digits'] }]);
  assert.deepEqual(readGroups('<html></html>'), []);
});

test('html: inline scripts move to files, the bridge comes first, shared files are named in the package', () => {
  const page = rewriteHtml(PAGE, { headScripts: ['xenon-icue/env.js', 'xenon-icue/bridge.js'] });
  assert.deepEqual(page.inline.map((s) => s.file), ['icue-inline-1.js', 'icue-inline-2.js']);
  assert.match(page.inline[0].code, /icueEvents = /);
  assert.match(page.html, /<script type="module" src="icue-inline-1\.js"><\/script>/);
  assert.match(page.html, /<script src="icue-inline-2\.js"><\/script>/);
  assert.match(page.html, /<head>\s*<script src="xenon-icue\/env\.js"><\/script><script src="xenon-icue\/bridge\.js"><\/script>/);
  assert.match(page.html, /id="x-icue-groups">\s*\[/, 'the settings groups stay data');
  assert.match(page.html, /href="icue-common\/tools\/shared\.css"/);
  assert.ok(page.usesShared);
  assert.equal(page.handlers, 1, 'an inline onclick is counted: the sandbox refuses it');
  assert.deepEqual(page.outside, []);
  assert.deepEqual(rewriteHtml('<img src="../../x.png">', { headScripts: [] }).outside, ['../../x.png']);
});

test('options: every iCUE setting of a known kind becomes a Xenon option, in its group', () => {
  const { options, properties, kept } = toOptions(readProperties(PAGE), readGroups(PAGE), TRANSLATIONS);
  assert.deepEqual(options.map((o) => [o.id, o.kind]),
    [['group0', 'group'], ['selectedSensorId', 'sensor'], ['showUnits', 'toggle'], ['digits', 'select'], ['accentColor', 'color']]);
  assert.deepEqual(options[0].label, { en: 'Gauge settings', it: 'Impostazioni' });
  assert.deepEqual(options.slice(1, 4).map((o) => o.group), ['group0', 'group0', 'group0']);
  assert.equal(options[1].of, 'temperature', "the sensor list offers the readings of the widget's default");
  assert.equal(options[2].default, true);
  assert.deepEqual(options[3].choices.map((c) => c.value), ['c0', 'c1']);
  assert.equal(options[3].default, 'c1');
  assert.equal(options[4].default, '#FF8800');
  assert.deepEqual(properties.find((p) => p.name === 'digits').keys, ['0', '1']);
  assert.deepEqual(kept, []);
});

test('options: a slider is a number, a text a text, and a default worked out at run time stays automatic', () => {
  const page = `<!DOCTYPE html><html><head>
    <meta name="x-icue-property" content="size" data-label="'Size'" data-type="slider" data-default="40" data-min="10" data-max="90" data-step="5" data-unit-label="'%'">
    <meta name="x-icue-property" content="brand" data-label="'Brand'" data-type="textfield" data-default="tr('Hello')">
    <meta name="x-icue-property" content="format" data-label="'Format'" data-type="tab-buttons" data-default="iCUE.default24HourFormat()"
      data-values="[{'key':'12','value':'12h'},{'key':'24','value':'24h'}]">
    <meta name="x-icue-property" content="zone" data-label="'Zone'" data-type="combobox" data-default="iCUE.defaultTimeZone()" data-values="iCUE.allTimeZones()">
  </head><body></body></html>`;
  const { options, properties, kept } = toOptions(readProperties(page), [], {});
  const [size, brand, format] = options;
  assert.deepEqual([size.kind, size.min, size.max, size.step, size.unit, size.default], ['number', 10, 90, 5, '%', 40]);
  assert.deepEqual([brand.kind, brand.default], ['text', '']);
  assert.equal(properties.find((p) => p.name === 'brand').untouched, '', 'left as it is, the bridge translates it');
  assert.deepEqual(format.choices.map((c) => c.value), ['auto', 'c0', 'c1']);
  assert.equal(format.default, 'auto');
  assert.equal(format.choices[0].label.it, 'Automatico');
  assert.deepEqual(kept, [], 'nothing left over');
  const zone = options.find((o) => o.id === 'zone');
  assert.deepEqual([zone.kind, zone.default], ['timezone', ''], "every time zone: Xenon's zone picker, the PC's by default");
});

test('fonts: an iCUE built-in font becomes the shipped open one, per subset, with a relative URL', () => {
  const available = new Set(['open-sans-600-latin.woff2', 'open-sans-600-cyrillic.woff2']);
  const css = '@font-face { font-family: Head; src: url("qrc:/fonts/OpenSans-SemiBold.ttf"); font-weight: 600; }\nh1{}';
  const res = rewriteFonts(css, 'styles/a.css', available);
  assert.deepEqual(res.used.sort(), ['open-sans-600-cyrillic.woff2', 'open-sans-600-latin.woff2']);
  assert.match(res.text, /font-family: Head; font-style: normal; font-weight: 600;/);
  assert.match(res.text, /url\("\.\.\/xenon-icue\/fonts\/open-sans-600-latin\.woff2"\) format\("woff2"\); unicode-range: U\+0000-00FF/);
  assert.match(res.text, /h1\{\}/);
  const odd = rewriteFonts('@font-face { font-family: X; src: url("qrc:/fonts/Mystery.ttf"); }', 'index.html', available);
  assert.deepEqual(odd.unknown, ['Mystery.ttf']);
  assert.match(odd.text, /qrc:\/fonts\/Mystery\.ttf/, 'an unknown font is left as it was');
});

function widget(extra = {}) {
  const manifest = {
    author: 'Someone', id: 'com.example.gauge', name: 'Gauge', description: 'A gauge.', version: '1.2.0',
    preview_icon: 'resources/icon.svg', supported_devices: [{ type: 'dashboard_lcd' }],
    required_plugins: ['widgetbuilder.sensorsdataprovider:Sensors:1.0', 'widgetbuilder.streamdeck:StreamDeck:1.2'],
    ...extra,
  };
  const b = (s) => Buffer.from(s, 'utf8');
  return {
    files: [
      { path: 'manifest.json', bytes: b(JSON.stringify(manifest)) },
      { path: 'index.html', bytes: b(PAGE) },
      { path: 'translation.json', bytes: b(JSON.stringify(TRANSLATIONS)) },
      { path: 'resources/icon.svg', bytes: b('<svg/>') },
      { path: 'resources/clip.mp4', bytes: b('not served') },
    ],
    shared: [
      { path: 'tools/shared.css', bytes: b('body{}') },
      { path: 'plugins/Wrapper.js', bytes: b('class W {}') },
      { path: 'plugins/Unused.js', bytes: b('class U {}') },
    ],
    fonts: new Map([['open-sans-600-latin.woff2', b('font')]]),
    bridge: b('// bridge'),
  };
}

test('a plugin named like a built-in of the language is one Xenon does not have, not a crash', () => {
  const res = convertIcueWidget(widget({ required_plugins: ['constructor', 'widgetbuilder.constructor:X:1.0', '__proto__'] }));
  assert.equal(res.ok, true);
  assert.equal(res.report.plugins.length, 3);
});

test('convert: a widget iCUE puts on pump screens is offered on Xenon\'s, at their sizes', () => {
  const w = widget();
  const manifest = w.files.find((f) => f.path === 'manifest.json');
  const m = JSON.parse(manifest.bytes.toString());
  m.supported_devices = [{ type: 'dashboard_lcd' }, { type: 'pump_lcd' }, { type: 'keyboard_lcd' }, { type: 'pump_dashboard_lcd' }];
  manifest.bytes = Buffer.from(JSON.stringify(m));
  const res = convertIcueWidget(w);
  assert.ok(res.ok);
  const valid = validateWidgetPayload({ id: res.id, files: res.files });
  assert.ok(valid.ok, valid.reason);
  assert.deepEqual(valid.manifest.pump, ['round', 'square', 'wide'], "a pump's own screen and the pump dashboard");
  assert.equal(valid.manifest.canvas.length, 14, 'every screen it was drawn for, none dropped');
  assert.deepEqual(valid.manifest.canvas.slice(8), [
    { width: 480, height: 480 }, { width: 248, height: 170 },
    { width: 616, height: 226 }, { width: 456, height: 304 }, { width: 616, height: 456 }, { width: 456, height: 616 },
  ]);
  const edgeOnly = convertIcueWidget(widget());
  assert.equal(validateWidgetPayload({ id: edgeOnly.id, files: edgeOnly.files }).manifest.pump.length, 0, 'an Edge-only widget stays off the pump');
});

test('convert: an iCUE widget becomes a package /sdk/install accepts', () => {
  const res = convertIcueWidget(widget());
  assert.ok(res.ok);
  assert.equal(res.id, 'icue-com-example-gauge');
  const valid = validateWidgetPayload({ id: res.id, files: res.files });
  assert.ok(valid.ok, valid.reason);
  assert.deepEqual(valid.manifest.streams, ['sensors', 'system']);
  assert.equal(valid.manifest.size, 'wide');
  assert.deepEqual(valid.manifest.canvas.slice(0, 4), [
    { width: 840, height: 344 }, { width: 840, height: 696 }, { width: 1688, height: 696 }, { width: 2536, height: 696 },
  ], "the Xeneon Edge's slots, lying first");
  assert.deepEqual(valid.manifest.canvas[4], { width: 696, height: 416 }, 'a standing small slot is not a lying one turned');
  assert.equal(valid.manifest.canvas.length, 8);
  assert.equal(valid.manifest.version, '1.2.0');
  const paths = valid.files.map((f) => f.relPath).sort();
  assert.deepEqual(paths, [
    'icue-common/plugins/Wrapper.js', 'icue-common/tools/shared.css', 'icue-inline-1.js', 'icue-inline-2.js',
    'index.html', 'manifest.json', 'resources/icon.svg', 'translation.json', 'xenon-icue/bridge.js',
    'xenon-icue/env.js', 'xenon-icue/fonts/open-sans-600-latin.woff2', 'xenon-icue/kit.js',
  ]);
  assert.deepEqual(res.report.plugins, ['widgetbuilder.streamdeck:StreamDeck:1.2']);
  assert.deepEqual(res.report.skipped, ['resources/clip.mp4']);
  assert.equal(res.report.handlers, 1);
});

// A widget folder as found online: its sources, a server script, a retina icon the page never loads.
test('convert: files a package cannot hold are left out and listed, never a failed import', () => {
  const input = widget();
  const b = (t) => Buffer.from(t, 'utf8');
  input.files.push({ path: 'icon@2x.png', bytes: b('png') }, { path: 'src/App.ts', bytes: b('let a: number;') },
    { path: '.gitignore', bytes: b('node_modules') }, { path: 'server/Start.bat', bytes: b('@echo off') });
  const res = convertIcueWidget(input);
  assert.ok(res.ok);
  assert.ok(validateWidgetPayload({ id: res.id, files: res.files }).ok, 'the installer takes what is left');
  assert.deepEqual(res.report.skipped.sort(), ['.gitignore', 'icon@2x.png', 'resources/clip.mp4', 'server/Start.bat', 'src/App.ts']);
});

test('convert: env.js declares the globals iCUE declares, with accessors for the bridge', () => {
  const res = convertIcueWidget(widget());
  const env = Buffer.from(res.files.find((f) => f.path === 'xenon-icue/env.js').data, 'base64').toString('utf8');
  assert.match(env, /window\.device = \{ deviceId: "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" \};/, "iCUE's device, a UUID without braces");
  for (const decl of ['let iCUE_initialized = false;', 'let icueEvents =', 'let pluginSensorsdataprovider_initialized = false;',
    'let pluginSensorsdataproviderEvents =', 'function tick()', 'pluginSensorsdataprovider_initialized: { get:']) {
    assert.ok(env.includes(decl), decl);
  }
  assert.ok(!env.includes('Streamdeck'), 'a plugin Xenon does not give gets no globals');
  const cfg = JSON.parse(/window\.__xenonIcue = (.*);\n$/.exec(env)[1]);
  assert.deepEqual(cfg.source, { id: 'com.example.gauge', version: '1.2.0' });
  assert.deepEqual(cfg.plugins, ['Sensorsdataprovider']);
});

test('convert: a bad widget is refused before anything is written', () => {
  const noEntry = widget();
  noEntry.files = noEntry.files.filter((f) => f.path !== 'index.html');
  assert.deepEqual(convertIcueWidget(noEntry), { ok: false, reason: 'missing_entry' });
  const noManifest = widget();
  noManifest.files[0].bytes = Buffer.from('{');
  assert.deepEqual(convertIcueWidget(noManifest), { ok: false, reason: 'bad_manifest' });
});

test('xenonId: any iCUE id becomes a valid package folder name', () => {
  assert.equal(xenonId('com.corsair.sensor'), 'icue-com-corsair-sensor');
  assert.equal(xenonId('Com.Example.My_Widget!'), 'icue-com-example-my-widget');
  assert.ok(/^[a-z0-9][a-z0-9-]{1,40}$/.test(xenonId('a.'.repeat(60))));
});

test('options: a media selector is a media option taking the kinds its filters name', () => {
  const page = `<!DOCTYPE html><html><head>
    <meta name="x-icue-property" content="bg" data-label="'Image'" data-type="media-selector" data-filters="['*.webm', '*.mp4', '*.png', '*.jpg']">
    <meta name="x-icue-property" content="pic" data-label="'Picture'" data-type="media-selector" data-filters="['*.png', '*.jpeg']">
    <meta name="x-icue-property" content="any" data-label="'Any'" data-type="media-selector">
  </head><body></body></html>`;
  const { options, kept } = toOptions(readProperties(page), [], {});
  assert.deepEqual(options.map((o) => [o.kind, o.accept]), [['media', ['image', 'video']], ['media', ['image']], ['media', ['image', 'video']]]);
  assert.deepEqual(kept, []);
});

test('hosts: the names the widget calls, granted domains first or asked about like iCUE asks at the first call', () => {
  const { hostsOf } = require('../icue-import/hosts.js');
  const code = { path: 'app.js', bytes: Buffer.from(`fetch("https://api.example.com/v1/x"); fetch('https://geo.example.com/q?a=1');
    fetch("https://elsewhere.test/track"); fetch('https://a..example.com/'); fetch('http://localhost:8080/');
    document.createElementNS('http://www.w3.org/2000/svg', 'svg');`) };
  const page = { path: 'index.html', bytes: Buffer.from(`<a href="https://author.example.net/">me</a><script>fetch('https://inline.example.com/')</script>`) };
  const report = { network: [] };
  const grant = [{ type: 'url', domain: 'example.com' }, { type: 'url', domain: 'unused.example.org' }, { type: 'url', domain: '*' }, { type: 'file' }];
  assert.deepEqual(hostsOf(grant, [code, page], report),
    ['api.example.com', 'elsewhere.test', 'geo.example.com', 'inline.example.com', 'unused.example.org'],
    'a granted domain the code never calls under stays; a link in the markup, the SVG namespace and loopback do not count');
  assert.deepEqual(report.network, ['*'], 'an address Xenon cannot grant is reported');
  assert.deepEqual(hostsOf(undefined, [code], { network: [] }), ['api.example.com', 'elsewhere.test', 'geo.example.com'],
    'no grant at all: what the code calls, asked about at install');
});

test('convert: a widget that reaches the network gets its hosts and the fetch over the host', () => {
  const page = `<!DOCTYPE html><html><head>
    <meta name="x-icue-property" content="where" data-label="'Location'" data-type="search-combobox"
      data-values="OpenMeteo.getWeatherLocations" data-default="OpenMeteo.getDefaultLocation">
  </head><body><script>fetch('https://api.example.com/forecast')</script></body></html>`;
  const manifest = { id: 'com.example.w', name: 'W', version: '1.0.0', permissions: [{ type: 'url', domain: 'example.com' }] };
  const files = [{ path: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest)) }, { path: 'index.html', bytes: Buffer.from(page) }];
  const res = convertIcueWidget({ files, bridge: Buffer.from('//b'), net: Buffer.from('//n') });
  assert.ok(res.ok);
  assert.deepEqual(res.manifest.hosts, ['api.example.com']);
  assert.deepEqual(res.manifest.options.map((o) => [o.id, o.kind, o.default]), [['where', 'place', '']]);
  assert.ok(res.manifest.streams.includes('weather'), 'a place asks for the weather, the consent that says where the PC is');
  const html = Buffer.from(res.files.find((f) => f.path === 'index.html').data, 'base64').toString('utf8');
  assert.match(html, /xenon-icue\/bridge\.js"><\/script><script src="xenon-icue\/net\.js">/);
  assert.equal(validateWidgetPayload({ id: res.id, files: res.files }).ok, true);

  const offline = convertIcueWidget({ files: [files[0], { path: 'index.html', bytes: Buffer.from('<html><head></head><body></body></html>') }].map((f, i) => (i ? f : { ...f, bytes: Buffer.from(JSON.stringify({ ...manifest, permissions: [] })) })), bridge: Buffer.from('//b'), net: Buffer.from('//n') });
  assert.equal(offline.manifest.hosts, undefined);
  assert.equal(offline.files.some((f) => f.path === 'xenon-icue/net.js'), false, 'no network, no fetch file');
});

test('convert: a grant of this PC with a port reads that program, a refused port is reported', () => {
  const manifest = { id: 'com.example.hud', name: 'HUD', version: '1.0.0', permissions: [
    { type: 'url', domain: 'localhost', port: 8111 },
    { type: 'url', domain: '127.0.0.1', port: '16329' },
    { type: 'url', domain: 'localhost', port: 9222 },
    { type: 'url', domain: 'localhost' },
  ] };
  const page = '<!DOCTYPE html><html><head></head><body><script>fetch("http://localhost:8111/state")</script></body></html>';
  const files = [{ path: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest)) }, { path: 'index.html', bytes: Buffer.from(page) }];
  const res = convertIcueWidget({ files, bridge: Buffer.from('//b'), net: Buffer.from('//n') });
  assert.ok(res.ok);
  assert.deepEqual(res.manifest.localPorts, [8111, 16329]);
  assert.equal(res.manifest.localAsApp, undefined, 'it only fetches: nothing more to ask');
  const live = convertIcueWidget({ files: [files[0], { path: 'index.html', bytes: Buffer.from(page) }, { path: 'app.js', bytes: Buffer.from('const s = new WebSocket("ws://127.0.0.1:16329/");') }], bridge: Buffer.from('//b'), net: Buffer.from('//n') });
  assert.equal(live.manifest.localAsApp, true, 'it opens a socket: the import asks to connect as an app');
  assert.equal(res.manifest.hosts, undefined, 'this PC is never a host');
  assert.deepEqual(res.report.network, ['localhost:9222', 'localhost']);
  assert.ok(res.files.some((f) => f.path === 'xenon-icue/net.js'), 'the widget gets its fetch and WebSocket over the host');
  assert.equal(validateWidgetPayload({ id: res.id, files: res.files }).ok, true);
});

// A widget that is only the frame of its own app's page (VoiceDeck Touch, Discord 26 Dec 2026): it
// installed, said everything worked and stayed a blank tile.
const file = (path, text) => ({ path, bytes: Buffer.from(text) });
const EMPTY_FRAME = file('index.html', '<html><head></head><body><iframe id="deck" hidden="hidden"></iframe><script src="scripts/voice-panel.js"></script></body></html>');

test('frames: a page its code opens is the page of the one program it may reach', () => {
  assert.deepEqual(frameOf([EMPTY_FRAME, file('scripts/voice-panel.js', "deck.src = 'http://localhost:4790/?via=icue';")], [4790]), { url: 'http://localhost:4790/' });
  const made = file('scripts/voice-panel.js', "const f = document.createElement('iframe'); f.src = APP;");
  assert.deepEqual(frameOf([file('index.html', '<html></html>'), made], [4790]), { url: 'http://localhost:4790/' });
  assert.deepEqual(frameOf([EMPTY_FRAME], [4790, 4800]), { url: '' }, 'with two programs, which one cannot be told');
  assert.deepEqual(frameOf([EMPTY_FRAME], []), { url: '' });
});

test('frames: an address in the markup is offered only when it is a granted program on this PC', () => {
  const at = (src) => frameOf([file('index.html', `<iframe title="x" src="${src}"></iframe>`)], [4790]);
  assert.deepEqual(at('http://localhost:4790/deck'), { url: 'http://localhost:4790/deck' });
  assert.deepEqual(at('about:blank'), { url: 'http://localhost:4790/' }, 'its code sets the real one');
  for (const src of ['http://localhost:3030/', 'https://example.com/', 'panel.html', 'http://localhost.example.com:4790/', 'javascript:alert(1)', 'file:///C:/x.html']) {
    assert.deepEqual(at(src), { url: '' }, src);
  }
});

test('frames: a widget that shows no page has none', () => {
  assert.equal(frameOf([file('index.html', '<!-- <iframe src="x"></iframe> --><div data-src="x"></div>'), file('scripts/voice-panel.js', "fetch('http://localhost:8111/state')"), file('readme.txt', '<iframe>')], [8111]), null);
});

test('convert: the report carries the page of the program a widget frames, never one of Xenon\'s own', () => {
  const manifest = (port) => file('manifest.json', JSON.stringify({ id: 'com.example.deck', name: 'Deck', version: '1.0', permissions: [{ type: 'url', domain: 'localhost', port }] }));
  const frame = (port) => convertIcueWidget({ files: [manifest(port), EMPTY_FRAME], bridge: Buffer.from('//b'), net: Buffer.from('//n') }).report.frame;
  assert.deepEqual(frame(4790), { url: 'http://localhost:4790/' });
  assert.deepEqual(frame(3030), { url: '' }, 'the engine\'s own port is refused');
  assert.deepEqual(frame(9222), { url: '' }, 'so is a debugger\'s');
});

test('a widget drawn for fixed screens gets the Fill switch, off; the settings reader ships only where used', () => {
  const convert = (code, devices) => convertIcueWidget({
    files: [
      { path: 'manifest.json', bytes: Buffer.from(JSON.stringify({ id: 'com.example.fill', name: 'F', version: '1.0.0', supported_devices: devices })) },
      { path: 'index.html', bytes: Buffer.from(`<!DOCTYPE html><html><head></head><body><script>${code}</script></body></html>`) },
    ],
    bridge: Buffer.from(''), kit: Buffer.from(''), plugins: { reader: Buffer.from('/* reader */') },
  });
  const edge = convert("new Function('return theme')()", [{ type: 'dashboard_lcd' }]);
  const fill = edge.manifest.options.find((o) => o.id === 'xenon-fill');
  assert.equal(fill.kind, 'toggle');
  assert.equal(fill.default, false);
  assert.equal(Object.keys(fill.label).length, 11, 'named in every language of the app');
  assert.ok(edge.files.some((f) => f.path === 'xenon-icue/reader.js'));
  const plain = convert('function draw() {}', []);
  assert.equal((plain.manifest.options || []).length, 0);
  assert.equal(plain.files.some((f) => f.path === 'xenon-icue/reader.js'), false);
});
