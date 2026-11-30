// The `agenda` stream carries the calendars the user subscribed to (Google, Outlook, iCloud by an
// .ics link), not only the events saved in Xenon: the server sends them apart (`external`), the
// widget host joins them into `events`, and a refresh that changed them sends the event again.
// Every calendar here is invented; nothing is fetched and nothing under server/data is touched.

import assert from 'node:assert/strict';
import { readFileSync } from './browser-source.mjs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const DAY = 86400000;
const NOW = Date.parse('2026-12-02T09:00:00Z');
const at = (ms) => new Date(ms).toISOString();
const ext = (id, start, hours = 1, extra = {}) => ({
  id: `ext:f1:${id}:${at(start)}`, title: `Meeting ${id}`, notes: '', startsAt: at(start), endsAt: at(start + hours * 3600000),
  source: 'f1', color: '#3b82f6', readOnly: true, ...extra,
});

// Stand-ins for what the refresh reads and sends, set before it loads.
const sent = [];
const stub = (rel, exports) => {
  const file = require.resolve(rel);
  require(rel);
  require.cache[file].exports = { ...require.cache[file].exports, ...exports };
};
let feedEvents = [];
stub('../http/sse-clients.js', { broadcastSSE: (event, data) => sent.push({ event, data }) });
stub('../settings/read.js', { readHubSettings: async () => ({ calendarFeeds: [{ id: 'f1', name: 'Work', enabled: true }] }) });
stub('../time/store-read.js', { readEvents: async () => [{ id: 'own1', title: 'Dentist', startsAt: at(NOW + DAY) }] });
stub('../time/ics-feeds.js', { loadFeed: async () => ({ status: 'ok', error: '', events: feedEvents, count: feedEvents.length }) });

const { agendaPayload, externalForWidgets, EXTERNAL_PAST_DAYS, EXTERNAL_MAX } = require('../time/agenda-payload.js');
const { agendaState } = require('../time/agenda-state.js');
const { refreshExternalFeeds } = require('../time/feeds-refresh.js');

test('widgets get the subscribed events from a week back, soonest first, capped', () => {
  const old = ext('old', NOW - (EXTERNAL_PAST_DAYS + 1) * DAY);
  const lastWeek = ext('week', NOW - 3 * DAY);
  const later = ext('later', NOW + 5 * DAY);
  const soon = ext('soon', NOW + DAY);
  const ids = externalForWidgets([later, old, soon, lastWeek, null, { startsAt: 'nope' }], NOW).map((e) => e.id);
  assert.deepEqual(ids, [lastWeek.id, soon.id, later.id]);
  const many = Array.from({ length: EXTERNAL_MAX + 50 }, (_, i) => ext(`m${i}`, NOW + i * 60000));
  assert.equal(externalForWidgets(many, NOW).length, EXTERNAL_MAX);
});

test('the payload keeps Xenon\'s own list as it was and the subscribed events apart', () => {
  agendaState.externalFeeds = { feeds: [], events: [ext('a', Date.now() + DAY)], refreshedAt: 1 };
  const own = [{ id: 'own1', title: 'Dentist' }];
  const p = agendaPayload(own, 42);
  assert.equal(p.events, own, 'a dashboard edits this list: a subscribed event must never land in it');
  assert.equal(p.seq, 42);
  assert.deepEqual(p.external.map((e) => e.title), ['Meeting a']);
  assert.equal(agendaPayload(own).seq, agendaState.eventsSeq);
});

test('a refresh that changed the subscribed events sends agenda again, an unchanged one does not', async () => {
  sent.length = 0;
  feedEvents = [ext('x', Date.now() + DAY)];
  await refreshExternalFeeds();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].event, 'agenda');
  assert.deepEqual(sent[0].data.events.map((e) => e.id), ['own1']);
  assert.deepEqual(sent[0].data.external.map((e) => e.title), ['Meeting x']);
  await refreshExternalFeeds();
  assert.equal(sent.length, 1, 'the same calendars twice is no news');
  feedEvents = [];
  await refreshExternalFeeds();
  assert.equal(sent.length, 2, 'a calendar emptied or removed is news too');
  assert.deepEqual(sent[1].data.external, []);
});

function agendaReader() {
  const window = {};
  vm.runInNewContext(readFileSync(new URL('../js/custom-widget/stream-readers.js', import.meta.url), 'utf8'), { window });
  return (d) => JSON.parse(JSON.stringify(window.CustomWidgetStreamReaders.agenda(d)));
}

test('the widget host hands widgets one list: own events first, then the subscribed ones, read-only', () => {
  const read = agendaReader();
  const own = { id: 'own1', title: 'Dentist', notes: '', startsAt: at(NOW), endsAt: '', reminderAt: '', notifiedAt: '', createdAt: at(NOW) };
  const sub = ext('s', NOW + DAY, 24, { allDay: true, extra: 'never reaches a widget', color: 'red; x' });
  const out = read({ events: [own], seq: 7, external: [sub, 5] });
  assert.equal(out.seq, 7);
  assert.deepEqual(out.events[0], own, 'Xenon\'s own events reach widgets exactly as before');
  assert.deepEqual(out.events[1], {
    id: sub.id, title: 'Meeting s', notes: '', startsAt: sub.startsAt, endsAt: sub.endsAt, allDay: true,
    source: 'f1', color: '', readOnly: true,
  });
  assert.equal(out.events.length, 2);
  assert.ok(!('external' in out));
  assert.deepEqual(read({ events: [own] }).events, [own], 'an engine that sends no external list still works');
  assert.deepEqual(read(null), { events: [] });
});

test('every way the agenda reaches a widget goes through that reader, and the guide says so', () => {
  const host = readFileSync(new URL('../js/custom-widget/custom-widget.js', import.meta.url), 'utf8');
  assert.match(host, /stream === 'agenda'\) payload = Readers\.agenda\(payload\)/);
  const doc = readFileSync(new URL('../../docs/WIDGET_SDK.md', import.meta.url), 'utf8');
  assert.match(doc, /subscribed/);
  assert.match(doc, /readOnly: true/);
});
