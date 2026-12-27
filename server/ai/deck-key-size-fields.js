// How large a Deck key is and what it shows, as the assistant's tools ask for it: the same words in
// configure_deck and genesis_setup_deck.
'use strict';

const { CARDS } = require('../js/deck/live-cards-model.js');

const LIVE_CARDS = Object.keys(CARDS).join(', ');

const DECK_KEY_SIZE_FIELDS = Object.freeze({
  w: { type: 'NUMBER', description: 'How many cells wide the key is, 1 (default) to 4' },
  h: { type: 'NUMBER', description: 'How many cells tall, 1 (default) to 4' },
  show: { type: 'STRING', description: 'What a large key shows, live, in place of its icon: ' + LIVE_CARDS + '. A large key already picks the card that suits its action (Spotify or media: music; OBS: obs; Discord: discord; Home Assistant: home; timers: timer), so give this for a key that only shows, which needs no actions, or "none" for a large plain key. Good sizes: music, obs, discord 2x2; the others 2x1' },
});

module.exports = { DECK_KEY_SIZE_FIELDS };
