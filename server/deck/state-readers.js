'use strict';
// Where each state a Deck step can wait on is read on this PC (state-now.js). OBS and Discord are asked
// when the key runs: with no dashboard open nobody watches them.
const { getAudioInfo } = require('../audio/info-read.js');
const { deckObs } = require('../streaming/deck-clients.js');
const { discordLink } = require('../discord/link.js');
const { timerState } = require('../time/timer-list.js');
const { createStateNow } = require('./state-now.js');

const obsIsOn = async (requestType) => !!(await deckObs.request(requestType, {})).outputActive;

/**
 * @param {{ isGameRunning(): boolean, getMediaInfo(): Promise<any>, recorder(): any, replay(): any }} d the
 *   parts server.js holds
 */
function createDeckStates(d) {
  return createStateNow({
    gameRunning: () => !!d.isGameRunning(),
    micMuted: async () => { const { mic } = await getAudioInfo(); return mic ? !!mic.muted : null; },
    speakerMuted: async () => { const { speaker } = await getAudioInfo(); return speaker ? !!speaker.muted : null; },
    mediaPlaying: async () => { const media = await d.getMediaInfo(); return !!media?.active && media.playbackStatus === 'Playing'; },
    obsStreaming: () => obsIsOn('GetStreamStatus'),
    obsRecording: () => obsIsOn('GetRecordStatus'),
    recordingOn: () => { const now = d.recorder().status(); return !!now.on && !now.every; },
    replayOn: () => !!d.replay().status().on,
    discordMuted: async () => { const voice = await discordLink.rpc.voiceState(); return voice?.ok ? !!voice.mute : null; },
    timerRunning: () => timerState.list.some((timer) => timer.status === 'running'),
  });
}

module.exports = { createDeckStates };
