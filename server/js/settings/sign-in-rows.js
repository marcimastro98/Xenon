'use strict';

// Settings → General → This PC, in the app only: what starts with the PC. The first switch
// opens Xenon; with it off a second one says whether the engine still starts in the
// background, for a phone or a browser, or waits for Xenon to be opened.
//
// Neither is a hubSettings value: the system holds them (Task Manager, the desktop's startup
// apps), so the shell is asked at every opening of Settings, and every change is answered
// with what stands afterwards (apps/native/src-tauri/src/sign_in_choice.rs). Built here
// because index.html only shrinks. A browser, a paired device and an older app show nothing.
(() => {
  const caps = window.__XENON_NATIVE_CAPS__;
  const offered = window.top === window && window.__XENON_NATIVE__ === true && !window.__xenonRemote
    && !!caps && caps.signInSwitch === true;
  const overlay = document.getElementById('settings-overlay');
  if (!offered || !overlay) return;

  const ROWS = Object.freeze([
    { verb: 'open', key: 'settings_sign_in_open', label: 'Open Xenon when the PC starts',
      hint: 'If it is off, you open Xenon yourself' },
    { verb: 'engine', key: 'settings_sign_in_engine', label: 'Keep Xenon ready in the background',
      hint: 'Your phone and browser can connect as soon as the PC is on. If it is off, Xenon starts only when you open it' },
  ]);
  const checks = {};
  // A change sent and not answered yet: Windows may be asking for permission.
  let waiting = false;

  const tr = (key, fallback) => {
    const said = typeof window.t === 'function' ? window.t(key) : key;
    return said && said !== key ? said : fallback;
  };

  function words(key, fallback, className) {
    const node = document.createElement('span');
    if (className) node.className = className;
    node.dataset.i18n = key;
    node.textContent = tr(key, fallback);
    return node;
  }

  function send(path) {
    window.XenonNative.afterLoad(() => {
      window.location.href = (window.__xenonSignal || String)('xenon-app:' + path);
    });
  }

  function change(verb) {
    waiting = true;
    for (const { check } of Object.values(checks)) check.disabled = true;
    send('sign-in-' + verb + '?on=' + (checks[verb].check.checked ? '1' : '0'));
  }

  function build({ verb, key, label, hint }) {
    const row = document.createElement('label');
    row.className = 'settings-toggle-row';
    row.id = 'settings-sign-in-' + verb + '-row';
    row.dataset.searchKw = 'settings_sign_in_kw';
    const check = document.createElement('input');
    check.className = 'settings-check';
    check.type = 'checkbox';
    check.id = 'settings-sign-in-' + verb;
    check.addEventListener('change', () => change(verb));
    const text = document.createElement('span');
    text.className = 'settings-label-line';
    text.append(words(key, label), words(key + '_hint', hint, 'settings-hint'));
    row.append(check, text);
    checks[verb] = { row, check };
    return row;
  }

  function mount() {
    const next = document.getElementById('settings-auto-open-row');
    if (checks.open || !next) return;
    for (const row of ROWS) next.before(build(row));
  }

  // display, not `hidden`: the category switcher owns `hidden`.
  function show(verb, visible, on) {
    const { row, check } = checks[verb];
    row.style.display = visible ? '' : 'none';
    if (visible) delete row.dataset.unavailable; else row.dataset.unavailable = '1';
    check.checked = on;
    check.disabled = false;
  }

  // `engine` is null where the PC has no engine entry to switch. With the phone as its only
  // screen Xenon opens no window here, so only the second switch means something.
  function onState(state) {
    mount();
    if (!checks.open) return;
    show('open', state.phone !== true, state.open === true);
    show('engine', state.open !== true && typeof state.engine === 'boolean', state.engine === true);
    if (waiting || state.failed) setSettingsStatus(state.failed ? 'settings_sign_in_failed' : 'settings_saved', state.failed ? 'error' : 'ok');
    waiting = false;
  }

  const ask = () => { if (!overlay.hidden && !waiting) send('sign-in-ask'); };
  new MutationObserver(ask).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
  ask();
  window.XenonSignIn = Object.freeze({ onState });
})();
