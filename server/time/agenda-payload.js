// What the `agenda` event carries. `events` is the list saved in Xenon, the one every dashboard
// edits; `external` holds the events of the calendars the user subscribed to (read-only, kept in
// memory), which the widget host joins to `events` for widgets (custom-widget/stream-readers.js).
// They travel apart so a dashboard never takes a subscribed event for one of its own.

const { agendaState } = require('./agenda-state.js');

const DAY_MS = 86400000;
const EXTERNAL_PAST_DAYS = 7;     // a week back: enough for "last meeting" and a week view
const EXTERNAL_MAX = 1000;        // the feeds keep up to 5000 each; a widget needs far fewer

function _endOf(ev) {
  const end = Date.parse(ev.endsAt);
  return Number.isFinite(end) ? end : Date.parse(ev.startsAt);
}

// The subscribed events a widget may see: from a week ago on (the feeds already stop 90 days
// ahead), soonest first, capped.
function externalForWidgets(list, now = Date.now()) {
  const from = now - EXTERNAL_PAST_DAYS * DAY_MS;
  return (Array.isArray(list) ? list : [])
    .filter((ev) => ev && Number.isFinite(Date.parse(ev.startsAt)) && _endOf(ev) >= from)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, EXTERNAL_MAX);
}

// `seq` is the one taken before the list was read, when the caller read it first.
function agendaPayload(events, seq = agendaState.eventsSeq) {
  return { events, seq, external: externalForWidgets(agendaState.externalFeeds.events) };
}

module.exports = { agendaPayload, externalForWidgets, EXTERNAL_PAST_DAYS, EXTERNAL_MAX };
