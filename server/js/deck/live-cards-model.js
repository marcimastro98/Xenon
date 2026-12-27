'use strict';
// What a large Deck key shows besides its icon: the player, the scene on air, who is in the call...
// A key picks its card by what it does, so making a Spotify key larger is all it takes; key.show
// chooses another card, or none. A key can also do nothing and only show (a clock, the weather).
//
// Pure and requireable: the Deck model on the page (window.DeckLiveCardsModel) and on the server, the
// Maker, Bit's checks and the tests. The drawing is js/deck/live-cards.js.
(() => {
  // size: the cells a key gets when the card is picked first. does: what a tap runs when the key
  // has no action of its own.
  const CARDS = {
    music: { icon: 'music', size: [2, 2], does: { type: 'media', cmd: 'playpause' } },
    pc: { icon: 'gauge', size: [2, 1] },
    clock: { icon: 'timelapse', size: [2, 1] },
    weather: { icon: 'cloud', size: [2, 1] },
    agenda: { icon: 'check', size: [2, 1] },
    timer: { icon: 'timelapse', size: [2, 1] },
    obs: { icon: 'broadcast', size: [2, 2] },
    discord: { icon: 'headset', size: [2, 2] },
    home: { icon: 'home', size: [2, 1] },
    claude: { icon: 'chat', size: [2, 1] },
  };
  const IDS = Object.keys(CARDS);
  const NONE = 'none';
  /** @type {Array<[RegExp, string]>} */
  const BY_ACTION = [
    [/^(media|mediaSeek|spotify\w*)$/, 'music'],
    [/^obs[A-Z]/, 'obs'],
    [/^discord[A-Z]/, 'discord'],
    [/^(timer|stopwatch)[A-Z]/, 'timer'],
    [/^ha[A-Z]/, 'home'],
    [/^claude[A-Z]/, 'claude'],
  ];
  const BY_LIVE = { sensor: 'pc', timer: 'timer' };

  const isShow = (v) => v === NONE || (typeof v === 'string' && Object.hasOwn(CARDS, v));

  function firstAction(trigger) {
    if (!trigger || typeof trigger !== 'object') return null;
    return Array.isArray(trigger.steps) ? trigger.steps[0]?.action || null : trigger;
  }

  /** The card that suits what a key does, whatever its size; '' when none does. */
  function suitedTo(key) {
    if (key?.kind !== 'action') return '';
    if (BY_LIVE[key.live?.source]) return BY_LIVE[key.live.source];
    const type = String((firstAction(key.triggers?.tap) || firstAction(key.triggers?.press))?.type || '');
    return BY_ACTION.find(([rule]) => rule.test(type))?.[1] || '';
  }

  /** The card a key shows now: the one it asks for, or, when large, the one that suits it. */
  function cardOf(key) {
    if (key?.kind !== 'action' || key.show === NONE) return '';
    if (isShow(key.show)) return key.show;
    return (key.w > 1 || key.h > 1) ? suitedTo(key) : '';
  }

  const api = { CARDS, IDS, NONE, isShow, suitedTo, cardOf };
  if (typeof window !== 'undefined') window.DeckLiveCardsModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
