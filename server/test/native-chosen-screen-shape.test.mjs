// Why Xenon opened as a small window on the main screen after a restart.
//
// Reported on Discord: after starting the computer the app did not seem to start,
// and when it opened it was a window on the main screen instead of full screen on
// the Xeneon Edge. On Windows the saved screen id is `\\.\DISPLAYn`, numbered in
// the order the screens come up, and after a restart the Edge often comes up
// last, so the saved "Display 2" can be the main screen. The shape saved with the
// choice was only read when NO screen had the id, which is never the case after
// a renumbering. The Rust side has unit tests for the rule (`pick_tests`); this
// keeps the wiring, since `npm test` does not build the native crate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from './native-source.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MON = read('../../apps/native/src-tauri/src/monitor.rs');
const LIB = read('../../apps/native/src-tauri/src/lib.rs');

function fnBody(src, name) {
  const start = src.indexOf(`fn ${name}(`);
  assert.ok(start >= 0, `fn ${name} exists`);
  const rest = src.slice(start);
  return rest.slice(0, rest.search(/\n}\n/) + 2);
}

test('the saved id has to agree with the saved shape, and the shape wins', () => {
  const pick = fnBody(MON, 'pick_chosen');
  assert.match(pick, /fp_size\(s\) == fp_size\(saved\)/, 'the id is checked against the shape');
  assert.match(pick, /Pick::Shape \{ index, moved: by_name\.is_some\(\) \}/);
  assert.match(pick, /fp_is_edge\(saved\) => Pick::Waiting/, 'a missing Edge is waited for, never replaced');
});

test('the first frame and every later placement use the same rule', () => {
  assert.match(fnBody(MON, 'chosen_monitor'), /pick_in\(/);
  assert.match(fnBody(MON, 'initial_target'), /pick_in\(/);
  assert.match(fnBody(MON, 'initial_window'), /initial_target\(app, prefs\)/);
  assert.match(fnBody(MON, 'initial_screen_name'), /initial_target\(app, prefs\)/,
    'the GPU pin asks about the same screen the first frame opens on');
  assert.doesNotMatch(MON, /fn monitor_by_fingerprint\(/, 'the id-first lookup is gone');
});

test('a choice found by its shape is saved again under its current id', () => {
  const chosen = fnBody(MON, 'chosen_monitor');
  assert.match(chosen, /heal_saved_id\(/);
  const heal = fnBody(MON, 'heal_saved_id');
  assert.match(heal, /p\.monitor == old/, 'only if the choice did not change in the meantime');
  assert.match(heal, /set_placement_cache\(/);
});

test('a window hidden at login in Auto mode is shown once a screen can be read', () => {
  const wd = fnBody(MON, 'start_watchdog');
  const hidden = wd.indexOf('if NO_SCREEN.load(Ordering::SeqCst) {');
  const edge = wd.indexOf('if let Some(edge) = find_edge(&window)');
  assert.ok(hidden > 0 && edge > hidden, 'checked before the Edge branch, which only moves the window');
  // Placed by the same rule as a launch, without taking the focus: it is a wake or a
  // monitor coming back, often mid-game.
  assert.match(wd.slice(hidden, edge), /reveal_when_placeable\(&window, &cache\)/);
  const reveal = fnBody(MON, 'reveal_when_placeable');
  assert.match(reveal, /let target = resolve\(window, cache\);/);
  assert.match(reveal, /apply_target\(window, target, false\)/);
});

test('opening Xenon again places it, and a second login launch changes nothing', () => {
  const si = LIB.slice(LIB.indexOf('tauri_plugin_single_instance::init('));
  const body = si.slice(0, si.indexOf('}))'));
  assert.match(body, /args\.iter\(\)\.any\(\|a\| a == "--autostart"\)/);
  assert.match(body, /monitor::reveal\(app\)/);
  assert.match(fnBody(MON, 'reveal'), /show_now\(app\)/);
});

test('the Windows login entry is written with the path in quotes', () => {
  const sync = fnBody(LIB, 'sync_autostart');
  assert.match(sync, /adopt_system_switch\(app\);\s*if let Err\(reason\) = apply\(app\) \{/, 'the system switch is read before anything is written');
  const from = LIB.indexOf('fn apply(app: &tauri::AppHandle)');
  assert.ok(from >= 0, 'fn apply exists');
  const apply = LIB.slice(from, from + LIB.slice(from).search(/\n}\n/) + 2);
  assert.match(apply, /#\[cfg\(windows\)\]\s*quote_login_entry\(app\)/);
  const quote = fnBody(LIB, 'quote_login_entry');
  assert.match(quote, /format!\("\\"\{\}\\" --autostart", exe\.display\(\)\)/);
  assert.match(quote, /CurrentVersion\\Run/);
});

test('every launch writes where the window went to the crash log', () => {
  assert.match(LIB, /monitor::place_now\(&window\);\n\s*monitor::note_startup\(&window, autostarted\);/);
  const note = fnBody(MON, 'note_startup');
  assert.match(note, /started \{\}; show on: \{asked\}; screens: \{\}; placed: \{placed\}/);
  assert.match(fnBody(MON, 'note_pick'), /LAST_PICK_NOTE/, 'said once, not every 3 seconds');
});

// GitHub #186, the second half: the dashboard keeps its own copy of the choice (so a
// paired phone can change it), and that copy kept the old number after the shell
// renumbered its own. Relayed, the old "Display 2" put the dashboard on the main screen.
test('a choice the dashboard relays carries its size, and the shell finds the screen by it', () => {
  const SIGNAL = read('../../apps/native/src-tauri/src/display_signal.rs');
  assert.match(SIGNAL, /let shape = param\("shape"\)\.filter\(\|s\| is_shape\(s\)\);\n\s*monitor::move_to_named_monitor\(app, &id, shape\.as_deref\(\)\);/);
  const move = fnBody(MON, 'move_to_named_monitor');
  assert.match(move, /Some\(shape\) => relayed_monitor\(&window, name, shape\)/);
  assert.match(move, /None => monitor_by_id\(&window, name\)/, 'a pick from a live list keeps its id');
  assert.match(fnBody(MON, 'relayed_monitor'), /pick_in\(&monitors, Some\(id\), Some\(shape\)\)/, 'the rule of the saved choice');
});

test('the size the shell writes in a screen\'s label is the one the dashboard reads back', () => {
  assert.match(MON, /label: format!\("Display \{\} — \{\}×\{\}", i \+ 1, s\.width, s\.height\)/,
    'surface-picker.js shapeOf reads this label: change both together');
});
