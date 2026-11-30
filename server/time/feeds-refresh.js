// Reads the calendar feeds the user added and keeps their events and the state of each feed.

const icsFeeds = require('./ics-feeds.js');
const { readHubSettings } = require('../settings/read.js');
const { agendaState } = require('./agenda-state.js');
const { feedsRefresh } = require('./feeds-refresh-state.js');
const { agendaPayload, externalForWidgets } = require('./agenda-payload.js');
const { readEvents } = require('./store-read.js');
const { broadcastSSE } = require('../http/sse-clients.js');

// What widgets last got of the subscribed calendars. A refresh that changed it sends the
// `agenda` event again, so a widget sees a new meeting without waiting for an edit in Xenon.
let _lastSent = null;

async function _tellWidgets() {
  const sent = JSON.stringify(externalForWidgets(agendaState.externalFeeds.events));
  if (sent === _lastSent) return;
  const first = _lastSent === null && agendaState.externalFeeds.events.length === 0;
  _lastSent = sent;
  if (first) return;   // nothing subscribed: the replay on connect already said so
  const seq = agendaState.eventsSeq;
  broadcastSSE('agenda', agendaPayload(await readEvents(), seq));
}

async function refreshExternalFeeds() {
  if (feedsRefresh.refreshing) return agendaState.externalFeeds;
  feedsRefresh.refreshing = true;
  try {
    const settings = await readHubSettings().catch(() => null);
    const feeds = (settings && Array.isArray(settings.calendarFeeds)) ? settings.calendarFeeds : [];
    const results = await Promise.all(feeds.map(f => icsFeeds.loadFeed(f)));
    const events = [];
    const status = [];
    for (let i = 0; i < feeds.length; i++) {
      const r = results[i];
      status.push({ id: feeds[i].id, name: feeds[i].name, status: r.status, error: r.error, count: r.count, reminders: feeds[i].reminders });
      if (r.events && r.events.length) events.push(...r.events);
    }
    agendaState.externalFeeds = { feeds: status, events, refreshedAt: Date.now() };
    await _tellWidgets();
  } catch (e) {
    // Keep last good cache; record nothing sensitive.
  } finally {
    feedsRefresh.refreshing = false;
  }
  return agendaState.externalFeeds;
}

module.exports = { refreshExternalFeeds };
