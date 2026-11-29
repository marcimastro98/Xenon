'use strict';

// ── macOS: Xenon lost Full Disk Access ──────────────────────────────────────
// One notice, once per dashboard load, when macOS took away a permission this
// Mac had given: the user turned it off, or a build signed differently from
// the last one lost it (every build did, while Xenon was ad-hoc signed, before
// October 2026). Without the notice the only symptom is silence: the server
// keeps the index out of the home folder while the grant is missing (walking
// it meant a macOS dialog per protected folder, on every pass), so search
// stops finding anything and the Disk widget's map goes empty, without a word.
//
// A permission never given is not news: on a new install the Disk widget and
// Settings, Search say what it is for, in place. A sticky warning about it
// over the first run would read as something broken.
(function () {
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : fb);
  const HAD = 'xenonMacFdaHad';   // this Mac once gave Xenon the permission
  let notified = false;

  function remember() {
    try { localStorage.setItem(HAD, '1'); } catch { /* storage off: it never warns */ }
  }
  function hadIt() {
    try { return localStorage.getItem(HAD) === '1'; } catch { return false; }
  }

  function openSettingsPane() {
    // Fixed path, no input: the server refuses it off macOS and builds the URL
    // itself (nothing from here reaches a command line).
    fetch('/macos/fda-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }).catch(() => { /* the toast stays; the user can open it by hand */ });
  }

  async function check() {
    if (notified) return true;
    let st = null;
    try {
      st = await (await fetch('/index/status', { cache: 'no-store' })).json();
    } catch {
      return false;
    }
    // The server sets these flags ONLY on macOS (fdaBlocked only when it
    // actually withheld a root), so there is no platform test to get wrong here.
    if (st?.fdaGranted) remember();
    if (!st?.fdaBlocked) return false;
    notified = true;
    if (!hadIt()) return true;
    if (!window.XenonToast) return true;
    window.XenonToast.show({
      type: 'warning',
      kicker: 'macOS',
      // Short on purpose: the title is one line with an ellipsis and the
      // message is clamped to two, so anything longer is cut mid-sentence. The
      // full explanation lives in the Disk widget card and in Settings.
      title: t('fda_toast_title', 'Xenon ha perso un permesso'),
      message: t('fda_toast_msg', 'macOS non gli dà più l’Accesso completo al disco: ricerca e mappa del disco restano vuote finché non lo riattivi.'),
      duration: 0,   // sticky: it is actionable and it does not fix itself
      actions: [{
        label: t('fda_toast_open', 'Apri le impostazioni'),
        primary: true,
        onClick: openSettingsPane,
      }],
    });
    return true;
  }

  // Two attempts, then stop. The first is late enough not to compete with boot;
  // the second covers the case where the page loaded before the server had
  // finished asking macOS (it probes a few seconds after it starts listening,
  // then once a minute). A permission granted later needs no further polling
  // here — the server picks it up within a minute and the widgets refill on
  // their own.
  function schedule() {
    setTimeout(() => {
      check().then((done) => {
        if (done) return;
        setTimeout(() => { check(); }, 75000);
      });
    }, 12000);
  }

  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
})();
