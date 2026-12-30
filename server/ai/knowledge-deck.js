// What Bit knows about the Deck, in cards of the size ai-knowledge.js reads (knowledge-topics.js lists them).
'use strict';

const TOPICS = [
  {
    id: 'deck',
    title: 'Deck (stream-deck keys): profiles, actions, sliders, icon & sound packs',
    keywords: ['deck', 'stream deck', 'tasti', 'keys', 'profile', 'profilo', 'macro', 'slider', 'fader', 'smart profiles', 'virtual deck', 'soundboard', 'suoni', 'icone tasti', 'hold', 'double tap', 'hotkey'],
    body: 'The Deck widget is a programmable touch key grid (up to 8×8 per profile). Keys support tap / double-tap / hold actions from a large typed catalog (apps, links into other apps such as obsidian:// or shortcuts://, media, audio mixer, OBS, Twitch, Spotify, Home Assistant, hotkeys, webhooks…), live state bindings (a key lights while e.g. Discord is muted), live value badges (timers, sensors), and touch sliders for volumes and lights. Smart Profiles auto-switch the visible profile when a chosen app gains focus. Virtual Deck opens the grid as an always-on-top window on the main PC monitor. Icon packs installed from the marketplace appear in the key icon picker; sound packs add clips to the Soundboard action category and survive profile export/import. The AI can build full profiles on request: configure_deck edits a profile directly or, with addTo "current", adds keys to the profile the user is using, and a bigger profile with folders and its own look can arrive as a code that opens in the import window for review.',
  },
  {
    id: 'deck-live-keys',
    title: 'Deck: large keys, live keys, the Now strip and keys that decide',
    keywords: ['deck', 'large key', 'key size', 'live key', 'now strip', 'condition', 'only if', 'ready-made deck', 'tasto grande', 'tasto dal vivo', 'striscia adesso', 'deck pronto', 'condizione'],
    body: 'A key can be made larger by dragging its corner in edit mode (up to 4x4 cells), and a large key shows something live by itself: the player with its buttons, the OBS scene on air, who is in the Discord call, PC readings, the clock, the weather, the next events, a timer, a light, Claude Code; the choice is under Look, "What it shows". The Now strip under the keys has the music and what is going on (live, recording, the call, a timer, the next event); it is switched in edit mode. Every step of a key can run always or only while something is on or off (a game runs, the mic is muted, the stream is live...), so one key can start the stream when off air and end it when live. Ready-made Decks (Gaming, Streaming, Desk, Music) are offered on an empty Deck and in the list of profiles: one tap adds one, sized to the tile, and every key can be changed.',
  },
];

module.exports = { TOPICS };
