// A tile on a new install's first page is never one line over an empty box (28 Nov 2026, the
// first-run presets measured with tools/first-run-journey/look.mjs): OBS, Twitch and YouTube
// Live not linked yet, the disk before its index is ready, the fans and the tasks in a tall
// column, the Volume and Mic tiles at their own size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readFileSync } from './browser-source.mjs';
import { appStringsSource } from './i18n-source.mjs';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const i18n = appStringsSource();
const inEveryLanguage = (key) => assert.equal((i18n.match(new RegExp(`\\b${key}:`, 'g')) || []).length, 11, key);

test('OBS not answering shows what to do in place of a black preview', () => {
  const js = read('../js/streaming/obs-widget.js');
  const css = read('../components/ObsWidget/ObsWidget.css');
  assert.match(js, /wrap\.append\(cards, setupCard\(\)\);/);
  assert.match(js, /const down = scenesLoaded && !reachable;/, 'only once OBS was asked, never while it loads');
  assert.match(js, /wrap\.classList\.toggle\('obs-disconnected', down\);/);
  assert.match(js, /go\.addEventListener\('click', \(\) => openSettingsCategory\('streaming'\)\);/);
  assert.doesNotMatch(js, /obs_not_configured/);
  assert.match(css, /^\.obs-setup \{ display: none; \}$/m);
  assert.match(css, /\.obs-wrap\.obs-disconnected \{ container: obsw \/ size; \}/);
  assert.match(css, /\.obs-wrap\.obs-disconnected \.obs-cards \{ display: none; \}/);
  for (const k of ['obs_setup_title', 'obs_setup_line', 'obs_setup_step1', 'obs_setup_step2', 'obs_setup_step3',
    'obs_setup_open', 'obs_closed_title', 'obs_closed_line']) inEveryLanguage(k);
  assert.doesNotMatch(i18n, /\bobs_not_configured:/);
});

test('Twitch and YouTube Live not linked fill their tile with a card that says what linking brings', () => {
  const twitch = read('../components/TwitchPanel/TwitchPanel.css');
  assert.match(twitch, /^\.twitch-notice-title, \.twitch-notice-line \{ display: none; \}$/m);
  assert.match(twitch, /body:not\(\.layout-editing\) \.twitch-wrap:has\(> \.twitch-notice:not\(\[hidden\]\)\) \.twitch-card--chat \{ display: none; \}/);
  assert.match(read('../js/streaming-page/streaming-page.js'), /el\('span', 'twitch-notice-title', t\('twitch_link_title'/);
  const ytl = read('../components/YouTubeLiveWidget/YouTubeLiveWidget.css');
  assert.match(ytl, /\.ytl-setup:not\(\[hidden\]\) \{[^}]*container: ytls \/ size;/);
  assert.match(ytl, /@container ytls \(max-height: 220px\) \{ \.ytl-setup-line, \.ytl-setup-ico \{ display: none; \} \}/);
  assert.match(read('../js/streaming/youtubelive-widget.js'), /el\('span', 'ytl-setup-title', t\('youtube_link_title'/);
  for (const k of ['twitch_link_title', 'twitch_link_line', 'youtube_link_title', 'youtube_link_line']) inEveryLanguage(k);
});

test('the Volume and Mic tiles stand their faders up at their own size', () => {
  // The widgets are 440 wide at their default size; at 480 they stayed bars over an empty tile.
  // An upright Edge and a tablet's column are under 360 wide: from 240 the strips fit there too.
  assert.ok(read('../components/AudioSection/LiquidMixerMicrophone.css').includes('@container syspane (min-width: 240px) and (min-height: 300px) {'));
  // Shorter than that the bars stay, and the device's own control takes the free height: the
  // same size test negated, so the two never apply together.
  const bars = read('../components/AudioSection/LiquidMixer.css');
  assert.ok(bars.includes('@container syspane not ((min-width: 240px) and (min-height: 300px)) {'));
  assert.match(bars, /\.volume-wrap:not\(:has\(> \.speaker-apps:not\(\[hidden\]\)\)\) \{\s*grid-template-rows: minmax\(44px, clamp\(44px, 100cqh - 66px, 160px\)\);/);
  assert.match(bars, /\.mic-mixer:not\(:has\(> \.mic-apps:not\(\[hidden\]\)\)\) \{\s*flex: 1 1 auto;/, 'the mic button grows only with no app listed');
});

test('a drive is measured without the index, and a missing or hung one answers nothing', async () => {
  const { volumeOf } = require('../disk-space/volume.js');
  const here = await volumeOf(os.tmpdir());
  assert.ok(here && here.capacity > 0 && here.free >= 0 && here.used === here.capacity - here.free);
  assert.equal(await volumeOf(path.join(os.tmpdir(), 'no-such-folder-' + process.pid)), null);
  const real = fs.promises.statfs;
  fs.promises.statfs = () => new Promise(() => {});   // an offline network drive
  try {
    const at = Date.now();
    assert.equal(await volumeOf(os.tmpdir(), 30), null);
    assert.ok(Date.now() - at < 1000, 'it does not wait for the drive');
  } finally {
    fs.promises.statfs = real;
  }
});

test('before its index is ready the disk tile shows every drive\'s free space', () => {
  const status = read('../disk-space/status.js');
  assert.match(status, /return \{ i, path: rootPath, \.\.\.annotate\(rootPath\), volume: await volumeOf\(rootPath\) \};/);
  assert.match(status, /out\.driveDetails = await Promise\.all\(volumes\.map\(async \(v\) => \(\{ \.\.\.v, volume: await volumeOf\(v\.path\) \}\)\)\);/);
  assert.match(read('../disk-space/overview.js'), /const volume = await volumeOf\(root\);/, 'one reader for both');
  const widget = read('../js/disk-widget/disk-widget.js');
  assert.match(widget, /if \(!diskState\.overview\) \{\n\s*mount\.appendChild\(renderWaiting\(diskState\.status\.index \|\| \{\}\)\);/);
  // Which drives, and what is said over them: disk-drives.test.mjs.
  const css = read('../components/DiskWidget/DiskWidgetExplorer.css');
  assert.match(css, /\.diskw-drive \{[^}]*flex: 1 1 0;/);
  assert.match(css, /\.diskw-drive:only-child \{ max-height: none;/, 'a drive alone takes the rest of the tile');
  assert.match(css, /@container \(min-height: 620px\) \{[^@]*\.diskw-drive:only-child \.diskw-drive-ring \{/, 'its bar is a ring in a tall tile');
});

test('in a tall tile the fans are one a row, larger, and the tasks\' empty state fills the list', () => {
  const fans = read('../components/FansWidget/FansWidget.css');
  assert.match(fans, /\.fans-widget-mount \{[^}]*container: fanw \/ size; \}/);
  const tall = fans.slice(fans.indexOf('@container fanw (min-height: 600px) {'));
  assert.match(tall, /\.fanw-grid \{ grid-template-columns: 1fr;/);
  assert.match(tall, /\.fanw-row \{[^}]*min-height: clamp\(64px, 11cqh, 120px\);/);
  // Few fans take more of a tall tile each; many never grow past 120px, so they never scroll more.
  assert.match(read('../js/fans-widget/fans-widget.js'), /body\.dataset\.fans = shown > 6 \? 'many' : shown > 3 \? 'some' : 'few';/);
  assert.ok(tall.includes('.fanw-scroll[data-fans="few"] .fanw-row { min-height: clamp(64px, 18cqh, 220px); }'));
  assert.ok(tall.includes('.fanw-scroll[data-fans="some"] .fanw-row { min-height: clamp(64px, 14cqh, 180px); }'));
  assert.ok(fans.includes('@container fanw (min-height: 420px) and (max-height: 599.98px) {'), "the Edge's height: rows take a share too");
  // Growing the scroller would put a void between the fans and their notes, which was undone before.
  assert.match(fans, /\.fanw-scroll \{ flex: 0 1 auto;/);
  const list = read('../js/tasks/list.js');
  assert.match(list, /if \(empty && !empty\.hidden\) fillTasksEmpty\(empty\);/);
  assert.match(list, /title\.textContent = t\('tasks_empty_title'\);/);
  assert.match(read('../index.html'), /<p class="tasks-empty" id="tasks-empty" data-taskf="empty"><\/p>/, 'drawn by list.js, so a language change redraws it');
  const tasks = read('../components/TasksPanel/TasksPanelList.css');
  assert.match(tasks, /\.tasks-scroll:has\(> \.tasks-empty:not\(\[hidden\]\)\) \{ container: tasksl \/ size; \}/);
  assert.match(tasks, /\.tasks-empty\[hidden\] \{ display: none; \}/);
  assert.ok(tasks.includes('.tasks-empty svg { width: clamp(36px, 30cqh, 320px);'), "a monitor's full-height tile: the picture grows with it");
  for (const k of ['tasks_empty_title', 'tasks_empty_line']) inEveryLanguage(k);
});

// 28 Nov 2026: on an upright tablet (820x1180) the system and agenda tiles are 788px tall and
// their content stopped at its natural height, leaving an empty half. On a phone or a tablet the
// cards and the month never go under their content (the tile scrolls the rest) and take what is
// left over.
test('on a phone or tablet the system cards and the month take the tile\'s spare height', () => {
  const css = read('../components/PhoneView/PhoneViewWidgets.css');
  // In the column and on a phone on its side alike: there the page does not scroll, the tile does,
  // and a card cut at its share hid its number (8 Dec 2026).
  assert.match(css, /\n\.is-stacked \.system-grid \{\s*grid-auto-rows: minmax\(min-content, 1fr\);/);
  assert.ok(css.includes('\n.is-stacked .system-block { flex: 1 0 auto; min-height: min-content; }'));
  assert.ok(css.includes('\n.is-stacked .stat-box { min-height: min-content; }'));
  assert.ok(css.includes('\n.is-stacked body:not([data-panel]) .side-panel {'), 'the tile scrolls the rest');
  assert.ok(css.includes('.is-stacked .cal-pane .calendar-card { flex: 1 0 auto; }'));
  assert.ok(css.includes('.is-stacked .upcoming-block { flex: 0 0 auto; }'), 'the events list stays its own size under the month');
});
