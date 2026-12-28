'use strict';
// What is on this PC, read when Bit is asked: the games Steam installed (server/steam/) and the programs running now
// (server/performance/processes-read.js). For the AI only, never a Deck key. Same shape as capability-catalog.js,
// which appends them; the page loads this file just before it.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CapabilityCatalogPc = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const CAPABILITIES = [
    {
      type: 'gameLibrary', group: 'xenon', hidden: true, labelKey: 'deck_act_gameLibrary', params: [],
      capability: {
        domain: 'perf', risk: 'safe', requires: 'pcLists',
        ai: {
          name: 'get_installed_games',
          description: 'The games Steam has installed on this PC, from its own files: neverOpened (the largest first) and played (the last opened first, lastPlayed as a date), each with name, id and gb on the drive; total is how many there are. To start one: run_deck_action launchSteamGame with its id. Error "no_steam": no Steam here. undated true: Steam does not say when they were opened, so never claim one was never played. Other launchers are not read. Use it for "what should I play?", "which games have I never opened?", "what can I uninstall?".',
          params: {},
        },
      },
    },
    {
      type: 'topPrograms', group: 'xenon', hidden: true, labelKey: 'deck_act_topPrograms', params: [],
      capability: {
        domain: 'perf', risk: 'safe', requires: 'pcLists',
        ai: {
          name: 'get_top_programs',
          description: 'The programs running now that use the most: byMemory (gb, and pct of all the memory in the PC) and byCpu (cpu, percent of the whole processor), each program with every one of its processes added up, plus totalGb and usedGb. A name is the process\'s own ("msedge" is Microsoft Edge). Error "unavailable": this PC could not say. Use it for "what is eating my memory?", "why is my PC slow?", "what is using the CPU?".',
          params: {},
        },
      },
    },
  ];

  return { CAPABILITIES };
});
