// Saving the events of the calendar and telling every dashboard.

const { _nextListSeq } = require('./list-seq.js');
const { broadcastSSE } = require('../http/sse-clients.js');
const { EVENTS_FILE } = require('./store-files.js');
const { writeFileAtomic } = require('../files/atomic-write.js');
const { agendaState } = require('./agenda-state.js');
const { agendaPayload } = require('./agenda-payload.js');

async function _saveEvents(safe) {
  await writeFileAtomic(EVENTS_FILE, JSON.stringify(safe));
  agendaState.eventsSeq = _nextListSeq(agendaState.eventsSeq);
  // Every dashboard repaints its calendar from this, and so does the SDK
  // `agenda` stream: the whole list, never the Upcoming tile's slice.
  broadcastSSE('agenda', agendaPayload(safe));
  return safe;
}

module.exports = { _saveEvents };
