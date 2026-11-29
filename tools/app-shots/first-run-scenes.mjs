// The first run in the app that draws widgets, on an invented monitor and Xeneon Edge
// (tools/app-shots/scenes.mjs spreads these in). `step` says how far it goes: 'preset' is
// "What do you use it for?" (`pick` taps one of its rows), 'key' the last one, "press the
// key"; `late` waits past the 20 s after which that step offers another key; `done` is the moment after the press; `end` waits for the dialog to go, so the shot is
// the dashboard the answers made (`mode` picks the first answer). `lang` shows it in another
// language. `screens` is the desk: 'edge' (a monitor and an Edge, the default), 'one' (a
// sole monitor) or 'two' (two monitors, no Edge). Run inside
// the page, so it takes its options as the scene's `arg`, never from a closure.
/* global setLang */

async function firstRun({ step = '', pick = '', mode = '', late = false, done = false, end = false, live = false, lang = '', screens = 'edge' } = {}) {
  const MAIN = { id: 'M1', name: 'DELL U2723QE', primary: true, width: 2560, height: 1440, x: 0, y: 0 };
  const DESKS = {
    edge: [MAIN, { id: 'M2', name: 'XENEON EDGE', edge: true, width: 2560, height: 720, x: 0, y: 1440 }],
    one: [MAIN],
    two: [MAIN, { id: 'M3', name: 'LG 27GP850', width: 2560, height: 1440, x: 2560, y: 0 }],
  };
  const DISPLAYS = DESKS[screens];
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const next = async () => { document.querySelector('.ua-go').click(); await pause(900); };
  if (lang) setLang(lang);
  window.SurfacePicker.close();
  window.__XENON_NATIVE__ = true;
  window.__XENON_NATIVE_CAPS__ = { layers: true, menu: true };
  window.XenonNative = { displayState: () => ({ displays: DISPLAYS, fullscreen: false }), chooseScreen() {} };
  if (window.UsageAskKey && late) window.UsageAskKey.LATE_MS = 300;
  window.UsageAsk.maybeStart();
  await pause(1200);
  if (!step) return null;
  if (mode) { document.querySelector(`.ua-card[data-mode="${mode}"]`).click(); await pause(300); }
  await next(); // "What do you use it for?"
  if (pick) { document.querySelector(`.ua-card[data-preset="${pick}"]`).click(); await pause(600); }
  if (step === 'preset') return null;
  await next(); // the key
  if (step === 'key') await pause(late ? 1500 : 300);
  // What the server's SSE `screen_menu` says when the key opens Xenon.
  if (done) { window.UsageAskKey.onMenu({ open: true, section: 'screens' }); await pause(end ? 4500 : 400); }
  // `live`: a minute of invented system ticks, so the tiles read as on a real PC with no game running.
  if (live) {
    for (let i = 0; i < 60; i++) window.PerfWidget.onSystem({ cpu: Math.round(14 + 9 * Math.sin(i / 4) + (i % 5) * 2), gpu: Math.round(6 + 4 * Math.sin(i / 7)), gpuTemp: 41, cpuTemp: 46 });
    await pause(300);
  }
  return null;
}

// The same question where no widgets can be drawn (js/paired/surface-picker.js): in a browser,
// or in a shell too old to draw them (`shell`: a monitor and an Edge). `pick` taps a row.
async function noWidgetsFirstRun({ pick = '', shell = false } = {}) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  window.UsageAsk?.close?.();
  window.SurfacePicker.close();
  if (shell) {
    const DISPLAYS = [{ id: 'M1', name: 'DELL U2723QE', label: 'Display 1', primary: true, width: 2560, height: 1440, x: 0, y: 0 },
      { id: 'M2', name: 'XENEON EDGE', label: 'Display 2', edge: true, width: 2560, height: 720, x: 0, y: 1440 }];
    window.XenonNative = { displayState: () => ({ supported: true, displays: DISPLAYS, fullscreen: true }), chooseScreen() {} };
  }
  window.SurfacePicker.start();
  await pause(1200);
  if (pick) { document.querySelector(`.ua-card[data-mode="${pick}"]`).click(); await pause(400); }
  return null;
}

export const firstRunScenes = {
  'first-run-browser': { sizes: ['desk', 'phone', 'edge'], open: noWidgetsFirstRun, arg: {} },
  'first-run-browser-phone': { sizes: ['desk'], open: noWidgetsFirstRun, arg: { pick: 'phone' } },
  'first-run-old-shell': { sizes: ['desk'], open: noWidgetsFirstRun, arg: { shell: true } },
  'first-run': { sizes: ['desk', 'phone', 'edge'], open: firstRun, arg: {} },
  'first-run-preset': { sizes: ['desk', 'phone', 'edge', 'small-side'], open: firstRun, arg: { step: 'preset' } },
  'first-run-preset-gaming': { sizes: ['desk', 'edge'], open: firstRun, arg: { step: 'preset', pick: 'gaming' } },
  'first-run-preset-de': { sizes: ['desk', 'phone'], open: firstRun, arg: { step: 'preset', pick: 'work', lang: 'de' } },
  'first-run-key': { sizes: ['desk', 'phone', 'edge'], open: firstRun, arg: { step: 'key' } },
  'first-run-key-late': { sizes: ['desk', 'phone'], open: firstRun, arg: { step: 'key', late: true } },
  'first-run-key-done': { sizes: ['desk', 'edge'], open: firstRun, arg: { step: 'key', done: true } },
  'first-run-end-gaming': { sizes: ['monitor', 'edge'], open: firstRun, arg: { step: 'key', mode: 'dashboard', pick: 'gaming', done: true, end: true, live: true } },
  'first-run-end-work': { sizes: ['monitor', 'edge'], open: firstRun, arg: { step: 'key', mode: 'dashboard', pick: 'work', done: true, end: true } },
  'first-run-end-essentials': { sizes: ['monitor', 'edge'], open: firstRun, arg: { step: 'key', mode: 'dashboard', pick: 'essentials', done: true, end: true } },
  'first-run-end-streaming': { sizes: ['monitor', 'edge'], open: firstRun, arg: { step: 'key', mode: 'dashboard', pick: 'streaming', done: true, end: true } },
  'first-run-end-monitoring': { sizes: ['monitor', 'edge'], open: firstRun, arg: { step: 'key', mode: 'dashboard', pick: 'monitoring', done: true, end: true } },
  // Without an Edge the first run opens in a window on the main screen: one monitor, then two.
  'first-run-one': { sizes: ['desk'], open: firstRun, arg: { screens: 'one' } },
  'first-run-one-preset': { sizes: ['desk'], open: firstRun, arg: { screens: 'one', step: 'preset' } },
  'first-run-one-key': { sizes: ['desk'], open: firstRun, arg: { screens: 'one', step: 'key' } },
  'first-run-one-end': { sizes: ['monitor'], open: firstRun, arg: { screens: 'one', step: 'key', mode: 'dashboard', done: true, end: true } },
  'first-run-two': { sizes: ['desk'], open: firstRun, arg: { screens: 'two' } },
  'first-run-two-preset': { sizes: ['desk'], open: firstRun, arg: { screens: 'two', step: 'preset' } },
};
