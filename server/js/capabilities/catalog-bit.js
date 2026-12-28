'use strict';
// The person's own Bit (server/bit/): Bit in the chat, a Deck key and a paired phone
// reach it through these entries, so server/bit/actions.js runs the same steps as
// its routes and every rule (what it owns and wears) holds once. Same shape as
// capability-catalog.js, which appends them; the page loads this file just before it.
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CapabilityCatalogBit = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  // Moves anyone may ask for: clips of the engine that read well on any Bit.
  // "surprise" picks one of the others.
  const MOVES = ['surprise', 'wave', 'dance', 'hop', 'spin', 'moonwalk', 'juggle', 'bow', 'wink', 'airGuitar', 'cheer'];
  // Same lists as server/bit/model.js PLACES, DESKS, DESK_SIZES and WARPS (a test keeps them equal).
  const PLACES = ['topbar', 'off'];
  const DESKS = ['main', 'all', 'off'];
  const DESK_SIZES = ['small', 'medium', 'large'];
  const NOTCH = ['on', 'off']; // prefs.deskNotch, prefs.daily
  const WARPS = ['any', 'crumble', 'beam', 'packet', 'glitch'];
  const WEAR = ['toggle', 'on', 'off'];
  const keys = (list, prefix) => Object.fromEntries(list.map((v) => [v, prefix + v]));
  const snake = (id) => id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

  const CAPABILITIES = [
    {
      type: 'bitReact', group: 'xenon', labelKey: 'deck_act_bitReact',
      params: [{ name: 'move', kind: 'select', options: MOVES, optionKeys: Object.fromEntries(MOVES.map((m) => [m, `bit_move_${snake(m)}`])) }],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'bit_move',
          description: 'Make the user\'s own Bit (the little companion in their dashboard\'s top bar, on its widget or on the desktop) play a move now, on every screen: wave, dance, hop, spin, moonwalk, juggle, bow, wink, airGuitar, cheer, or surprise (one of them). Error "egg": it has not hatched yet. Use it for "make my Bit dance", "say hi, Bit", "do a trick".',
          params: { move: 'surprise, wave, dance, hop, spin, moonwalk, juggle, bow, wink, airGuitar or cheer' },
        },
      },
    },
    {
      type: 'bitPlace', group: 'xenon', labelKey: 'deck_act_bitPlace',
      params: [{ name: 'place', kind: 'select', options: PLACES, optionKeys: keys(PLACES, 'mybit_place_') }],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'place_bit',
          description: 'Whether the user\'s own Bit stands in the dashboard\'s top bar, by the clock (topbar), or is hidden there (off; its Bit widget, if placed, and the desktop Bit stay). The dashboard has no corner Bit any more: for "put Bit in the corner" say it lives in the top bar, and on the desktop with place_bit_desktop. Use it for "hide my Bit", "put Bit by the clock", "bring Bit back".',
          params: { place: 'topbar or off' },
        },
      },
    },
    {
      type: 'bitDesk', group: 'xenon', labelKey: 'deck_act_bitDesk',
      // Either may be left out: "make Bit bigger" keeps where it is, "Bit on every screen" keeps its size.
      params: [
        { name: 'desk', kind: 'select', optional: true, strict: true, labelKey: 'mybit_desk', options: DESKS, optionKeys: keys(DESKS, 'mybit_desk_') },
        { name: 'size', kind: 'select', optional: true, strict: true, labelKey: 'mybit_desk_size', options: DESK_SIZES, optionKeys: keys(DESK_SIZES, 'mybit_desk_size_') },
        { name: 'notch', kind: 'select', optional: true, strict: true, labelKey: 'mybit_desk_notch', options: NOTCH, optionKeys: keys(NOTCH, 'mybit_desk_notch_') },
      ],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'place_bit_desktop',
          description: 'Whether the user\'s own Bit also stands on the desktop, on the taskbar (only in the Xenon app; on Windows, on Linux, and on macOS over the Dock or, on a Mac with a notch, in the notch): main (the main screen), all (one Bit that travels to every screen in turn, never the dashboard\'s own), or off. size: small, medium (the usual one) or large; the person can also turn the mouse wheel over it. notch: on (the usual: on a Mac with a notch it lives in the black around the camera at the top) or off (over the Dock there too); it changes nothing on a screen without a notch. Leave out what the user did not mention. Use it for "put Bit on my desktop", "Bit on every screen", "take Bit off the taskbar", "make Bit bigger on the desktop", "put Bit in the notch", "take Bit out of the notch". Error "locked": every screen is an extra its author keeps for supporters; it opens with a supporter pass from Bit\'s room, under On the other screens.',
          params: { desk: 'optional: main, all or off', size: 'optional: small, medium or large', notch: 'optional: on or off' },
        },
      },
    },
    {
      type: 'bitWarp', group: 'xenon', labelKey: 'deck_act_bitWarp',
      params: [{ name: 'warp', kind: 'select', labelKey: 'mybit_warp', options: WARPS, optionKeys: keys(WARPS, 'mybit_warp_') }],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'bit_teleport_style',
          description: 'How the user\'s own Bit teleports when it moves on the desktop: any (a different way each time), crumble (it crumbles into its bits and comes together again), beam (a beam of light), packet (it runs off as a packet of data), or glitch. Use it for "make Bit teleport with a beam", "Bit should crumble into bits".',
          params: { warp: 'any, crumble, beam, packet or glitch' },
        },
      },
    },
    // Bit's own changes: one item at a time, or a name. Never a Deck key.
    {
      type: 'bitWear', group: 'xenon', hidden: true, labelKey: 'deck_act_bitWear',
      params: [
        { name: 'item', kind: 'text', maxLen: 24 },
        { name: 'wear', kind: 'select', options: WEAR, optionKeys: keys(WEAR, 'bit_wear_') },
      ],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'dress_bit',
          description: 'Put on or take off one item the user\'s own Bit owns (get_my_bit lists owned and worn; one item per slot, the new one replaces the old). wear: on, off or toggle. Error "not_owned": it does not have it yet; items come from traits, seasons, supporters\' months, or the shop on its sheet and in the Store for Sparks. Use it for "put the scarf on my Bit", "take Bit\'s hat off".',
          params: { item: 'The item id, from get_my_bit owned', wear: 'on, off or toggle' },
        },
      },
    },
    {
      type: 'bitRename', group: 'xenon', hidden: true, labelKey: 'deck_act_bitRename',
      params: [{ name: 'name', kind: 'text', maxLen: 24 }],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'rename_bit',
          description: 'Give the user\'s own Bit a name (up to 24 characters, shown on its sheet and card), or "" to clear it. Only when the user asks for a name: never pick one yourself. Error "bad_name": letters, numbers, spaces and simple marks only.',
          params: { name: 'The name the user chose' },
        },
      },
    },
    {
      type: 'bitDaily', group: 'xenon', hidden: true, labelKey: 'deck_act_bitDaily',
      params: [{ name: 'daily', kind: 'select', options: NOTCH, optionKeys: { on: 'mybit_daily_on', off: 'mybit_daily_off' } }],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'bit_daily_note',
          description: 'Whether the user\'s own Bit tells one thing about this PC a day (a game never opened or left for months, a picture of this day years ago, the oldest file, hours played, a hotter day, space to free): on or off. Off also deletes the hours it counted for it. Use it for "stop telling me these things", "tell me something about my PC every day again". The switch is in Bit\'s room too.',
          params: { daily: 'on or off' },
        },
      },
    },
    {
      type: 'bitGet', group: 'xenon', hidden: true, labelKey: 'deck_act_bitGet', params: [],
      capability: {
        domain: 'ai', risk: 'safe', requires: 'bit',
        ai: {
          name: 'get_my_bit',
          description: 'How the user\'s own Bit is: hatched (false = still an egg, tapping it hatches it), name, number (its place among every Bit born; local = born offline, no number yet), founder (had Xenon before Bit came), stage and days (days of use: baby, young, adult, veteran, legend), lookOneIn (how many Bits it takes to find its whole look once; about a third of Bits share the most common value, so it says little alone), rarerThan (how many Bits in a hundred have a more common look: the fair answer to "how rare is it", 0 = one of the most common looks; every common part has the same odds as the other common ones), traits (habits it is learning, progress 0-1, each earns an item), worn and owned (item ids), shown and page (whether it is on its own page at xenon-app.com, and that page\'s address: only the person turns it on or off, with the switch at the top of its sheet), place and reactions (how many moves an hour it makes by itself), desk (on the desktop: main, all or off) and warp (how it teleports), cards (recap cards ready on its sheet: "2026-11" a month, "2026" the year; what they count stays on the PC), daily (whether it tells one thing about this PC a day) and toldToday (the kind it told today, null none yet; its numbers are in its pocket, on the PC). Use it for "how is my Bit?", "what does Bit have?", "how rare is my Bit?".',
          params: {},
        },
      },
    },
  ];

  return { CAPABILITIES, MOVES, PLACES, DESKS, DESK_SIZES, WARPS };
});
