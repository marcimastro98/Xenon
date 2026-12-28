'use strict';
// The questions Xenon itself offers to ask Bit: the chat's starters (js/ai/bit-welcome.js) and the one under the day's
// thing (js/bit-companion/day-words.js). The page sends the id with the question (`offered`), and the AI is told here
// how to answer it well. It rides on that turn only (server.js SYS_NOW), so nothing of it is paid on any other.

// How a game is offered; from a paired phone no program starts on the PC.
const START = 'If they want it, start it with run_deck_action launchSteamGame and its id. End with a [[...]] line to start it';
const ON_PHONE = 'They are on a paired phone, which cannot start a game on the PC: end with one [[...]] line that asks for something else about it';
const GAMES = 'Call get_installed_games first (tool group on_this_pc). ';
const OWN_WORK = 'Inspired by its mood, palette and shapes only, under a name of its own: never its logo, its title, its characters or its artwork. ';

const NOTES = Object.freeze({
  // The chat's starters.
  surprise: 'Do ONE thing they do not expect, now, with one tool, that a tap can undo: what fits this PC and this hour (new lights, a costume and a move for Bit, colours that suit the music playing), or tell them one odd true thing you just read from this PC. '
    + 'Do not list choices and do not ask first. Then say in one or two sentences what you did and how to put it back.',
  lights: 'Load the tool group lighting_effects and set the effect that follows the sound (set_animation). Say in one sentence which one is on, then offer two others as [[...]] lines.',
  roast_pc: 'Roast their PC. Read it first with get_system_info, and get_installed_games if it helps (tool group on_this_pc). Then three or four short jabs, each resting on a real number or name you just read. '
    + 'Affectionate, never about the person, no advice, no list of parts, no headings. End with one line that dares them to defend it.',
  tonight: GAMES + 'Pick ONE of their games for tonight and say why in one sentence that uses what you read (never opened, left for months, played yesterday). Then two others in a few words each. ' + START + ' and one for another game.',
  unopened: GAMES + 'Name the ones never opened, eight at most, each with what it is in under ten words, the best one first. Then dare them to try that one tonight. ' + START + '.',
  song: 'It is about the track playing now. Tell one true, little known story about it or who made it, in under 80 words, the surprising part first. Check it with web_search: if you find nothing sure, say what you can hear in the title and artist instead, and never invent.',
  hungry: 'Call get_top_programs first (tool group on_this_pc). Name the program that holds the most memory right now, with its size, in the first sentence. Say whether that is normal for it, then the one thing worth doing. Under 60 words.',
  dress: 'Make one complete look for the whole dashboard, colours, background and letters together, every piece under one name. ' + OWN_WORK + 'Then say in one sentence what you took from that world.',
  ship: 'Make one complete look for the whole dashboard: the cockpit of a starship on a long night watch, instruments first, readable from far, every piece under one name. Not neon on black. Then say in one sentence what they are flying.',
  minigame: 'Make one small game as a widget, with their own Bit as the hero, drawn by the Bit kit and never by hand (sdk_reference section "your own bit"). Playable in five seconds with one key or one tap, a score, a best score kept, one tap to start again. Say the rule in one sentence.',
  // The question under the day's thing: it quotes what Bit told them.
  day_roast: 'They ask to be teased about the number they quote. Two or three short, warm jabs on that number alone. Never about health, body, money, work or being alone, and no advice. End with a line they will want to read to someone.',
  day_why: 'Explain the number they quote from this PC: read what has it before answering (get_system_info, disk_insights, get_top_programs in the tool group on_this_pc, the FPS and the sensor history in the tool group games). The likely cause in the first sentence, then the one thing worth doing now. Under 90 words.',
  day_safe: 'Say plainly what those files are and what happens when they go: temporary files and the caches of browsers and tools, which programs make again; no document or photo is among them, they go to the Recycle Bin, and Xenon asks first. Under 70 words.',
  day_which: GAMES + 'Pick ONE of the games never opened and make them want it in two sentences, no spoilers. ' + START + ' and one for another game.',
  day_like: 'Say what that game is like in three sentences, no spoilers: what you do in it, who loves it, how long the first evening takes. Check with web_search if you are not sure. ' + START + '.',
  day_worth: GAMES + 'Say honestly in three sentences whether it is worth going back: what changed in it since they last played (web_search), how long it takes to get the hang again. ' + START + ' and one to let it go and free the space.',
  day_ask_me: 'You want to get to know them. Ask ONE light question, with two to four answers as [[...]] lines, about what they do at this PC, what they play or make, or what they would like you to notice. After each answer react in one sentence and ask the next, three in all. '
    + 'Keep what they tell you with remember_fact when you have it. Never ask their name, age, health, money, work place or where they live.',
});

/** What the AI is told about a question Xenon offered, or '' for any other. `phone`: asked from a paired device. */
function noteOf(id, phone = false) {
  if (typeof id !== 'string' || !Object.hasOwn(NOTES, id)) return '';
  return `The user tapped a question Xenon offered. ${phone ? NOTES[id].replace(START, ON_PHONE) : NOTES[id]} `;
}

module.exports = { NOTES, noteOf };
