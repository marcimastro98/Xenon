// 26 Dec 2026, Discord: at 130 and 150% the interface scale leaves short tiles, and they cut their text.
// A short tile drops the drawing first, then scrolls; it never cuts a number, a name or a button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = (path) => read(`components/${path}.css`);

/** The body of the first rule whose selector list holds `selector`, or ''. */
function rule(sheet, selector) {
  for (const [, sel, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (sel.split(',').some((s) => s.trim() === selector)) return body;
  }
  return '';
}

test('the tiles that were cut scroll what does not fit', () => {
  for (const [sheet, root] of [
    ['LightingWidget/LightingWidget', '.lgt-wrap'],
    ['SonarWidget/SonarWidget', '.snw-wrap'],
    ['SpotifyWidget/SpotifyWidget', '.sp-wrap'],
    ['YouTubeLiveWidget/YouTubeLiveWidget', '.ytl-wrap'],
    ['TransferWidget/TransferWidgetRows', ':root:not(.is-stacked) .transfer-panel .transfer-widget-mount'],
  ]) assert.match(rule(css(sheet), root), /overflow:\s*hidden auto/, `${root} scrolls`);
});

test('System keeps its numbers, and only off the stacked phone page', () => {
  const sheet = css('SystemPanel/SystemPanelSparkline');
  const at = sheet.indexOf('container: stat-box / size');
  assert.ok(at > 0);
  assert.equal(sheet.indexOf('container: stat-box / size', at + 1), -1);
  const scope = sheet.slice(0, at).lastIndexOf('\n:root');
  assert.match(sheet.slice(scope, at), /^\n:root:not\(\.is-stacked\)/, 'size containment would empty a phone card');
  assert.match(sheet, /@container stat-box \(max-height: \d+px\)/);
});

test('the Agenda tabs turn to icons through the row fitter, with their names kept for screen readers', () => {
  assert.match(read('index.html'), /class="cal-task-toggle"[^>]*data-fit-levels="2"/);
  const sheet = css('CalendarView/CalendarViewDays');
  const body = rule(sheet, '.cal-task-toggle[data-fit="2"] .cal-task-btn > span');
  assert.match(body, /clip-path/);
  assert.doesNotMatch(body, /display:\s*none/);
});

test("the Spotify widget's own words follow the theme's text colour", () => {
  const sheet = css('SpotifyWidget/SpotifyWidget');
  for (const cls of ['.sp-notice', '.sp-dev-chip-name']) assert.match(rule(sheet, cls), /(^|[\s;])color:[^;]*var\(--text\)/, cls);
});

// 27 Dec 2026, found by tools/fit-check in every widget at every size.
test('rows under a scrolling body keep their height instead of drawing over each other', () => {
  assert.match(rule(css('WaveLinkWidget/WaveLinkWidget'), '.wl-body > *'), /flex-shrink:\s*0/);
  assert.match(rule(css('DayModal/DayModal'), '.day-modal-events > *'), /flex-shrink:\s*0/);
  assert.match(css('YouTubeLiveWidget/YouTubeLiveWidget'), /grid-template-rows:\s*max-content max-content/);
  assert.match(read('styles/liquid-streaming-details.css'), /\.ytl-cards \{ grid-template-rows: minmax\(max-content, 1fr\) max-content; \}/);
});

test('a card never asks for more width than the smallest tile has', () => {
  for (const sheet of ['FansWidget/FansWidget', 'PowerWidget/PowerWidget', 'TwitchWatchWidget/TwitchWatchWidget', 'YouTubeWidget/YouTubeWidgetLayouts']) {
    for (const [, px] of css(sheet).matchAll(/auto-fi(?:ll|t), minmax\((\d+)px/g)) assert.ok(Number(px) <= 180, `${sheet}: minmax(min(${px}px, 100%), 1fr)`);
  }
});
