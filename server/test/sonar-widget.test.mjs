// The SteelSeries Sonar tile and its neighbours (phase 2): what the tile shows for each state
// of the `sonar` stream (js/audio/sonar-model.js), the actions it sends, the Deck faders that move
// a Sonar channel, Bit and a paired phone reaching the Sonar actions, and the tile wired where
// every built-in tile is, with its words in all 11 languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { readFileSync } from './browser-source.mjs';

const require = createRequire(import.meta.url);
const M = require('../js/audio/sonar-model.js');
const { validateAction, ACTION_CATALOG } = require('../js/deck/deck-actions.js');
const { checkSonarAction } = require('../actions/registry-sonar.js');
const DeckModel = require('../js/deck/deck-model.js');
const aiDeckRun = require('../ai/ai-deck-run.js');
const { remoteMayRun } = require('../paired/remote-actions.js');
const LayerTiles = require('../js/layers/layer-tiles.js');
const Tables = require('../app-strings/tables.js');
const { TOPICS } = require('../ai/knowledge-topics.js');

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const classic = {
  enabled: true, connected: true, mode: 'classic',
  channels: [
    { id: 'master', volume: 80, muted: false }, { id: 'chatCapture', volume: 70, muted: true },
    { id: 'game', volume: 62.4, muted: false }, { id: 'chatRender', volume: 40, muted: false },
  ],
  chatMix: { available: true, balance: -30, state: 'enabled' },
};
const stream = {
  enabled: true, connected: true, mode: 'stream',
  channels: [{ id: 'game', volume: 50, muted: false }],
  mixes: {
    monitoring: [{ id: 'game', volume: 50, muted: false }, { id: 'master', volume: 90, muted: false }],
    streaming: [{ id: 'game', volume: 20, muted: true }, { id: 'master', volume: 60, muted: false }],
  },
  chatMix: { available: false, balance: 0, state: 'noDeviceSelected' },
};

test('state: every case the stream can be in has its own words', () => {
  const kinds = [
    [null, 'loading'],
    [{ enabled: false, connected: false, installed: true }, 'off'],
    [{ enabled: false, connected: false, installed: false }, 'missing'],
    // The stream itself says GG is missing, so the first push keeps the seed's words.
    [{ enabled: true, connected: false, error: 'sonar_gg_missing' }, 'missing'],
    [{ enabled: true, connected: false, error: 'sonar_gg_not_running' }, 'gg'],
    [{ enabled: true, connected: false, error: 'sonar_not_running' }, 'sonar'],
    [{ enabled: true, connected: false, error: 'sonar_unavailable', installed: false }, 'missing'],
    [{ enabled: true, connected: false, error: 'sonar_unavailable' }, 'unavailable'],
    [classic, 'connected'],
  ];
  for (const [state, kind] of kinds) {
    assert.equal(M.statusOf(state).kind, kind, JSON.stringify(state));
    if (kind !== 'connected') assert.match(M.messageKey(kind), /^sonar_state_/);
  }
  assert.deepEqual(M.statusOf({ ...classic, error: 'sonar_not_applied' }), { kind: 'connected', notApplied: true });
  // What the person can do from the tile: turn it on in Settings, or get GG; the rest wait on GG or Sonar.
  assert.deepEqual(M.stepOf('off'), { step: 'settings', key: 'sonar_open_settings' });
  assert.deepEqual(M.stepOf('missing'), { step: 'gg', key: 'sonar_get_gg' });
  for (const kind of ['loading', 'gg', 'sonar', 'unavailable', 'connected']) assert.equal(M.stepOf(kind), null, kind);
  assert.match(M.GG_PAGE, /^https:\/\/steelseries\.com\//);
  assert.equal(M.statusOf(classic).notApplied, false);
});

test('faders: Sonar\'s channels in its order, the master apart, whole percents', () => {
  const { channels, master } = M.fadersOf(classic, '');
  assert.deepEqual(channels.map((c) => c.id), ['game', 'chatRender', 'chatCapture'], 'only what Sonar reported, in the mixer\'s order');
  assert.equal(channels[0].volume, 62);
  assert.equal(channels[2].muted, true);
  assert.deepEqual(master, { id: 'master', volume: 80, muted: false });
  assert.equal(M.mixOf(classic, 'streaming'), '', 'classic has no mix to name');
  assert.equal(M.chatMixOf(classic), -30);
});

test('streamer mode: the personal mix by default, the stream mix when picked', () => {
  assert.equal(M.mixOf(stream, ''), 'monitoring');
  assert.equal(M.mixOf(stream, 'nonsense'), 'monitoring');
  assert.equal(M.fadersOf(stream, '').master.volume, 90);
  const picked = M.fadersOf(stream, 'streaming');
  assert.deepEqual(picked.channels, [{ id: 'game', volume: 20, muted: true }]);
  assert.equal(picked.master.volume, 60);
  assert.equal(M.chatMixOf(stream), null, 'ChatMix cannot be moved while Sonar does not offer it');
});

test('ChatMix says why Sonar does not offer it, and only SteelSeries\' documented cause by name', () => {
  assert.equal(M.chatMixReasonKey(classic), '', 'offered: nothing to explain');
  const said = (state) => M.chatMixReasonKey({ ...classic, chatMix: { available: false, balance: 0, state } });
  assert.equal(said('differentDeviceSelected'), 'sonar_chatmix_different');
  for (const other of ['noDeviceSelected', 'unknown', '', 'constructor', '__proto__']) {
    assert.equal(said(other), 'sonar_chatmix_not_offered', other);
  }
  assert.equal(M.chatMixReasonKey({ ...classic, chatMix: null }), 'sonar_chatmix_not_offered');
  assert.equal(M.chatMixBalanceOf(stream), 0, 'the balance Sonar reports is still shown, dimmed');
  assert.equal(M.chatMixBalanceOf({ chatMix: { available: false, balance: 250 } }), 100);
  assert.equal(M.chatMixBalanceOf(null), 0);
});

test('the tile\'s actions are ones the catalog and the Sonar check accept', () => {
  const actions = [
    M.volumeAction('game', 42.6, ''), M.volumeAction('chatCapture', 10, 'streaming'),
    M.muteAction('master', ''), M.muteAction('aux', 'monitoring'),
    M.chatMixAction(-100), M.modeAction('stream'), M.modeAction('classic'),
  ];
  assert.deepEqual(actions[0], { type: 'sonarVolume', channel: 'game', value: '43' });
  assert.deepEqual(actions[1], { type: 'sonarVolume', channel: 'chatCapture', value: '10', mix: 'streaming' });
  for (const action of actions) {
    const valid = validateAction(action);
    assert.ok(valid, JSON.stringify(action));
    assert.equal(checkSonarAction(valid).ok, true, JSON.stringify(action));
  }
  assert.deepEqual(M.modeAction('party'), { type: 'sonarMode', mode: 'toggle' });
});

test('Deck faders: six Sonar targets, each moving one channel in the mix the person hears', () => {
  const targets = { sonarMaster: 'master', sonarGame: 'game', sonarChat: 'chatRender', sonarMedia: 'media', sonarAux: 'aux', sonarMic: 'chatCapture' };
  const box = { window: { SonarModel: M }, Object };
  vm.runInNewContext(read('../js/deck/key-actions.js'), box);
  for (const [target, channel] of Object.entries(targets)) {
    assert.equal(M.faderChannelOf(target), channel);
    assert.ok(DeckModel.SLIDER_TARGETS.includes(target), target);
    const action = box.window.DeckKeyActions.sliderAction({ target }, 35);
    assert.deepEqual({ ...action }, { type: 'sonarVolume', channel, value: '35' });
    assert.ok(validateAction(action), target);
  }
  assert.equal(box.window.DeckKeyActions.sliderAction({ target: 'toString' }, 1), null, 'only its own targets');
  // A shared profile discloses a Sonar fader as the action it drives.
  assert.ok(read('../js/presets/preset-share.js').includes("sonarMic: 'sonarVolume',"));
  // The editor offers them only where the server says Sonar is usable.
  assert.ok(read('../js/deck-editor/deck-editor.js').includes("filter((tg) => tg.startsWith('sonar')).map((tg) => [tg, () => !(state.serverCaps && state.serverCaps.sonar === false)])"));
});

test('Deck faders show the volume Sonar has, and stay put while Sonar is not connected', () => {
  const box = { window: { DeckStoreReads: { readStore: () => ({}) }, SonarModel: M }, Object, Number, Array };
  vm.runInNewContext(read('../js/deck/live-state.js'), box);
  const { stateSnapshot, sliderLiveValue } = box.window.DeckLiveState;
  assert.equal(M.channelVolumeOf(classic, 'game'), 62.4);
  for (const off of [null, { connected: false, channels: classic.channels }, { connected: true, channels: 'x' }]) {
    assert.equal(M.channelVolumeOf(off, 'game'), null, JSON.stringify(off));
  }
  assert.equal(M.faderChannelOf('toString'), null, 'only its own targets');
  // Before Sonar answers, a Sonar fader has no live value: it is left where it was, never sent.
  assert.equal(sliderLiveValue({ target: 'sonarGame' }), null);
  stateSnapshot.sonarState = classic;
  assert.equal(sliderLiveValue({ target: 'sonarGame' }), 62.4);
  assert.equal(sliderLiveValue({ target: 'sonarMic' }), 70);
  assert.equal(sliderLiveValue({ target: 'sonarAux' }), null, 'a channel Sonar did not list');
  assert.equal(sliderLiveValue({ target: 'appVolume' }), null, 'other faders unchanged');
  // The stream reaches the Deck on the dashboard and in the Deck window, which load the model too.
  assert.ok(read('../deck-popup.html').includes('<script src="js/audio/sonar-model.js"></script>\n<script src="js/deck/key-face.js"></script>'));
  const layerDeck = read('../js/layers/layer-tiles.js').split('\n').find((line) => line.includes("'js/deck/key-face.js'"));
  assert.ok(layerDeck.indexOf("'js/audio/sonar-model.js'") >= 0 && layerDeck.indexOf("'js/audio/sonar-model.js'") < layerDeck.indexOf("'js/deck/key-face.js'"));
  assert.ok(read('../js/grid/data-stream.js').includes("if (window.Deck) window.Deck.refreshStates({ sonarState: d });"));
  assert.ok(read('../js/deck/deck-feed.js').includes("on('sonar', (d) => { if (D()) D().refreshStates({ sonarState: d }); });"));
});

test('Deck keys: up and down steps, the Sonar category with its icon and locked hint', () => {
  assert.deepEqual(checkSonarAction(validateAction({ type: 'sonarVolume', channel: 'game', mode: 'down', value: '5' })).op,
    { kind: 'volume', channel: 'game', mix: null, delta: -0.05 });
  const editor = read('../js/deck-editor/deck-editor.js');
  assert.ok(editor.includes("{ group: 'sonar', labelKey: 'deck_cat_sonar' }"));
  assert.ok(editor.includes("sonar: 'deck_cat_hint_sonar'"));
  const icons = read('../js/deck-editor/action-icons.js');
  for (const type of ['sonarVolume', 'sonarMute', 'sonarChatMix', 'sonarMode']) assert.ok(icons.includes(`      ${type}: _ai(`), type);
  assert.ok(icons.includes('sonar: ACTION_ICONS.sonarVolume'));
});

test('Bit: runs the Sonar actions like a key, knows them from the catalog and its own card', async () => {
  assert.deepEqual(aiDeckRun.plan({ type: 'sonarMute', channel: 'chatCapture', mode: 'mute' }),
    { mode: 'run', action: { type: 'sonarMute', channel: 'chatCapture', mode: 'mute' } });
  assert.deepEqual(aiDeckRun.plan({ type: 'sonarChatMix', value: '-100' }).action, { type: 'sonarChatMix', value: '-100' });
  assert.equal(aiDeckRun.plan({ type: 'sonarVolume', channel: 'mic', value: '5' }).ok, false, 'a wrong channel is refused');
  const listed = ACTION_CATALOG.filter((a) => !a.hidden && a.group === 'sonar').map((a) => a.type);
  assert.deepEqual(listed, ['sonarVolume', 'sonarMute', 'sonarChatMix', 'sonarMode']);
  const en = (await Tables.read('en'));
  for (const type of listed) assert.ok(en['deck_info_' + type], type);
  assert.match(en.deck_info_sonarChatMix, /-100 is all game/);
  const card = TOPICS.find((x) => x.id === 'sonar');
  assert.ok(card, 'a knowledge card for Sonar');
  for (const said of ['{type:"sonarVolume",channel:"game",mode:"down"', '{type:"sonarMute",channel:"chatCapture",mode:"mute"}', '{type:"sonarChatMix",value:"-100"}']) {
    assert.ok(card.body.includes(said), said);
  }
});

test('paired phone: the Sonar actions run from it, like Wave Link\'s', () => {
  for (const action of [{ type: 'sonarVolume', channel: 'game', value: '20' }, { type: 'sonarMute', channel: 'chatCapture', mode: 'toggle' }, { type: 'sonarChatMix', value: '0' }, { type: 'sonarMode', mode: 'toggle' }]) {
    assert.deepEqual(remoteMayRun(action, {}), { ok: true }, action.type);
  }
});

test('wiring: the tile is placed, fed, drawn and listed like every built-in tile', () => {
  const html = read('../index.html');
  assert.ok(html.includes('data-dashboard-widget="sonar"'));
  assert.ok(html.includes('<link rel="stylesheet" href="components/SonarWidget/SonarWidget.css">'));
  const order = ['js/audio/sonar-model.js', 'js/audio/sonar-widget.js', 'js/settings/sonar-settings.js'].map((src) => html.indexOf(`<script src="${src}"></script>`));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], 'the model loads before what uses it');
  assert.deepEqual(LayerTiles.TILES.sonar.streams, { sonar: 'onSSE' });
  assert.match(read('../js/settings/allowed-values.js'), /DASHBOARD_WIDGET_IDS = Object\.freeze\(\[[^\]]*'wavelink', 'sonar',/);
  assert.ok(require('../grid/layout-defaults.js').DASHBOARD_WIDGET_IDS.includes('sonar'));
  assert.ok(read('../js/dashboard-layout/edit-mode.js').includes("step('sonarRender'"));
  assert.ok(read('../js/main.js').includes("if (window.SonarWidget) window.SonarWidget.onSSE(d);"));
  assert.ok(require('../js/look/palette-model.js').WIDGET_CATEGORIES.some((c) => c.ids.includes('sonar')));
  // The watch reads Sonar for the tile and a Deck on Sonar too, not only for a widget granted the stream.
  assert.ok(read('../audio/sonar-watch.js').includes("(_widgetPlaced('sonar') || sdkStreamGranted('sonar') || deckState.usesSonar)"));
});

test('words: every key the tile, Settings and the Deck use is in all 11 languages', async () => {
  const keys = [
    ...['loading', 'off', 'missing', 'gg', 'sonar', 'unavailable', 'not_applied', 'connected_classic', 'connected_stream'].map((k) => 'sonar_state_' + k),
    ...['master', ...M.CHANNELS].map((c) => 'sonar_ch_' + c), ...M.MODES.map((m) => 'sonar_mode_' + m), ...M.MIXES.map((m) => 'sonar_mix_' + m),
    'sonar_mode_label', 'sonar_mix_label', 'sonar_chatmix', 'sonar_mute_ch', 'sonar_unmute_ch', 'sonar_open_settings', 'sonar_get_gg',
    'sonar_settings_title', 'sonar_settings_hint', 'sonar_settings_enable', 'sonar_settings_enable_hint', 'sonar_settings_check',
    'layout_widget_sonar', 'layout_widget_sonar_desc', 'palette_kw_sonar', 'deck_cat_sonar', 'deck_cat_hint_sonar', 'deck_param_sonar_balance',
    ...DeckModel.SLIDER_TARGETS.filter((tg) => tg.startsWith('sonar')).map((tg) => 'deck_slider_' + tg),
  ];
  for (const lang of Tables.LANGS) {
    const table = await Tables.read(lang);
    for (const key of keys) {
      assert.equal(typeof table[key], 'string', `${lang} ${key}`);
      assert.ok(!/[—–]/.test(table[key]), `${lang} ${key}: no dashes`);
    }
    assert.ok(table.sonar_mute_ch.includes('{name}') && table.sonar_unmute_ch.includes('{name}'), lang);
  }
});
