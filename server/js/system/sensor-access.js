'use strict';
// Where the person turns on what Windows protects: FPS in games, CPU temperature, fan speeds
// and watts.
//
// Since 5.1.0 Xenon itself never runs elevated, so on a new PC all four stay empty until one
// Windows prompt installs the "Xenon Sensors" service (js/system/sensor-setup.js runs it). The
// key lives in Settings → Performance (#settings-sensors-hub); the tiles say why a reading is
// missing and open that page, so the fix is one tap from wherever the user notices the problem.
(function () {
  const el = makeEl;
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  // A phone or tablet cannot answer the prompt, which opens on the PC: it reads where to go.
  const away = () => !!window.__xenonRemote;
  const onPc = () => t('setup_on_pc', 'You turn this on from the PC: Settings, Performance.');

  // The tile's key: it opens Settings → Performance, whose first row does the work. The tile
  // never runs it: the setup changes Windows for good, and a tile has no room to say how.
  function setupKey(label, cls) {
    const btn = el('button', cls || 'sa-btn', label);
    btn.type = 'button';
    btn.addEventListener('click', () => openSettingsCategory('performance'));
    return btn;
  }

  // The System tile's FPS card: while the frame rate waits for that key, it stands in for the
  // card's "N/A" (`tag`). True when it does.
  function offerFps(tag, waiting) {
    const on = waiting && !away();
    let key = tag.parentNode.querySelector('.stat-key');
    if (on && !key) {
      key = setupKey(t('sensors_turn_on', 'Turn on'), 'stat-head-value stat-na stat-key');
      key.dataset.i18n = 'sensors_turn_on';
      key.dataset.i18nAriaLabel = 'fps_turn_on';
      key.setAttribute('aria-label', t('fps_turn_on', 'Turn on FPS'));
      tag.after(key);
    }
    if (key) key.hidden = !on;
    return on;
  }

  // The Fans and Energy tiles' hint: why the reading is missing (`text`, already
  // localized: fans and CPU watts read differently) and the key.
  // `cls` ADDS the caller's placement class — it never replaces `sa-hint`, which
  // carries the layout: without it the text block (max-width, so it does not
  // self-centre) pins left while the inline button centres.
  function hintNode(text, cls) {
    const wrap = el('div', 'sa-hint' + (cls ? ' ' + cls : ''));
    wrap.appendChild(el('div', 'sa-hint-text', text));
    wrap.appendChild(away() ? el('div', 'sa-hint-text', onPc()) : setupKey(t('sensors_setup_btn', 'Set up in Settings')));
    return wrap;
  }

  // What the key changes in Windows, closed until asked for.
  function changesExpander() {
    const box = el('details', 'settings-expander sa-changes');
    const name = box.appendChild(el('summary'));
    name.appendChild(el('span', 'settings-label-line', t('sensors_changes_title', 'What changes in Windows')));
    const list = box.appendChild(el('ul', 'settings-expander-list'));
    window.SensorSetup.changes().forEach((line) => { list.appendChild(el('li', null, line)); });
    return box;
  }

  // A titled group, as every section of the page.
  function settingsGroup(title) {
    const group = el('div', 'settings-group');
    const head = el('div', 'settings-group-head');
    head.appendChild(el('span', '', title));
    group.appendChild(head);
    return group;
  }

  // The card whose key was pressed, and until when it stays. Any settings save draws the page again
  // (js/settings/hydrate-apply.js), which used to wipe "Windows is asking" away and offer the key a
  // second time: so it stays while the key works, and a moment more with how it went.
  const RESULT_MS = 60000;
  let pressed = { card: null, until: 0 };
  const keep = (host) => {
    if (!pressed.card || Date.now() >= pressed.until) return false;
    if (pressed.card.parentNode !== host) host.replaceChildren(pressed.card);
    return true;
  };

  // The reason, the key and its status, then what it changes in Windows.
  function setupCard({ title, text, label }, need) {
    const group = settingsGroup(title);
    const wrap = group.appendChild(el('div', 'sa-hint sa-hint--settings'));
    wrap.appendChild(el('div', 'sa-hint-text', text));
    const btn = wrap.appendChild(el('button', 'settings-btn primary', label));   // on this page the key looks like every other
    btn.type = 'button';
    const status = wrap.appendChild(el('div', 'sa-status'));
    status.setAttribute('role', 'status');
    const say = (line, cls) => { status.className = 'sa-status' + (cls ? ' ' + cls : ''); status.textContent = line; };
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      pressed = { card: group, until: Infinity };
      const out = await window.SensorSetup.turnOn(need, say);
      pressed.until = Date.now() + RESULT_MS;
      say(out.text, out.ok ? 'is-ok' : 'is-warn');
      btn.disabled = out.ok;   // every other outcome is worth retrying
    });
    group.appendChild(changesExpander());
    return group;
  }

  // One card with one key, worded after what is missing on this PC. Null when nothing is.
  function wordsFor(need) {
    const label = t('sensors_turn_on', 'Turn on');
    const sensors = t('sensors_admin_title', 'Hardware sensors');
    if (need.fps && need.sensors) return { label, title: t('fps_sensors_title', 'FPS and temperatures'), text: t('fps_sensors_desc', 'FPS in games, CPU temperature, fan speeds and watts stay empty until you allow them once in Windows. Press Turn on and choose Yes when Windows asks: Xenon installs what it needs.') };
    if (need.fps) return { label, title: t('fps_access_title', 'FPS in games'), text: t('fps_access_rights_desc', 'The FPS in your games stay empty until you allow them once in Windows. Press Turn on and choose Yes when Windows asks: Xenon installs what it needs.') };
    if (need.sensors) return { label, title: sensors, text: t('sensors_admin_desc', 'CPU temperature, fan speeds and watts stay empty until you allow them once in Windows. Press Turn on and choose Yes when Windows asks: Xenon installs what it needs.') };
    // The readings arrive, but the service still runs the scripts of the version before an
    // update (they sit in Program Files, which the updater cannot write).
    if (need.outdated) return { label: t('sensors_update_btn', 'Update sensors'), title: sensors, text: t('sensors_update_desc', 'Xenon was updated, but its sensor service still runs the previous version. One confirmation brings it up to date.') };
    return null;
  }

  // The permission is there and reaches Xenon at the next Windows sign-in, which no key can do.
  function signinCard() {
    const group = settingsGroup(t('fps_access_title', 'FPS in games'));
    const wrap = group.appendChild(el('div', 'sa-hint sa-hint--settings'));
    wrap.appendChild(el('div', 'sa-hint-text', t('fps_access_signin_desc', 'Sign out of Windows and back in, or restart the PC, and the FPS counter starts in your games. Windows gives Xenon this permission only from the next sign-in.')));
    return group;
  }

  // Settings → Performance. This section exists ONLY when there is something to turn on,
  // and it brings its own heading with it.
  //
  // It used to be a permanent panel in index.html with the heading baked in, so
  // the box was there whatever the answer was. Two bad outcomes, both reported:
  // on a machine where the sensors work it sat at the very top of the page —
  // above Performance Mode, which is what anyone opens that page for — saying
  // only "already on", which is a heading with nothing under it; and where
  // LibreHardwareMonitor does not exist at all, which is every macOS and Linux
  // install, it drew a titled panel that was completely empty. A section that
  // announces a subject and then has nothing to say about it reads as something
  // that failed to load.
  //
  // Note it cannot simply be hidden: settingsSetCategory() writes `hidden` on
  // every [data-settings-cat] element each time a category is opened, so any
  // hiding done here would be undone on the next visit. Building the section
  // instead of hiding it is what makes this stick.
  async function initSettings() {
    const host = document.getElementById('settings-sensors-hub');
    if (!host || keep(host)) return;
    let card = null;
    if (!away()) {
      const [sys, r] = await window.SensorSetup.state();
      const need = window.SensorSetup.needOf(sys, r);
      const words = wordsFor(need);
      card = words ? setupCard(words, need) : (r && r.fpsAccess === 'signin' ? signinCard() : null);
    }
    if (keep(host)) return;   // pressed while this was asking
    if (card) host.replaceChildren(card); else host.replaceChildren();
  }

  // ── After an update ──────────────────────────────────────────────
  // The service still on the old scripts is said once per version, in a window: the key in
  // Settings alone went unnoticed. "Not now" keeps it quiet until the next version.
  const LATER_KEY = 'xenonedge.sensorUpdateLater';
  const WAIT_MS = 5000;   // What is New and the release notes go first
  const later = (version) => { try { localStorage.setItem(LATER_KEY, version); } catch { /* asked again next time */ } };
  const askedFor = (version) => { try { return localStorage.getItem(LATER_KEY) === version; } catch { return false; } };

  async function offerUpdate() {
    const [state, news] = await Promise.all([apiJson('/api/sensor-service'), apiJson('/whatsnew')]);
    const version = String(news?.version || '');
    if (!state?.service?.outdated || askedFor(version)) return;
    const queue = window.XenonInterrupts;
    // Behind whatever is already on screen (interrupt-queue.js), and never during a game.
    const show = () => {
      if (document.hidden || document.body.classList.contains('game-running')) { setTimeout(wait, WAIT_MS); return; }
      window.XenonReleaseNotes.openSensors({
        version, tr: t, changes: window.SensorSetup.changes(), onUpdate: window.SensorSetup.updateService,
        onClose: () => later(version),
      });
    };
    const wait = () => queue.whenIdle(show, { priority: queue.PRIORITY.message, maxTries: Infinity });
    wait();
  }

  // In "widgets only" this page may stay loaded, unseen: the alerts window says it there.
  function watchForUpdate() {
    window.XenonStartupCards?.whenReady(() => setTimeout(() => {
      if (away() || window.UsageMode?.widgetsOnly(hubSettings?.usageMode)) return;
      offerUpdate().catch(() => { /* the server is restarting: asked again at the next start */ });
    }, WAIT_MS));
  }
  if (document.readyState === 'complete') watchForUpdate();
  else addEventListener('load', watchForUpdate, { once: true });

  window.SensorAccess = { away, onPc, setupKey, offerFps, hintNode, initSettings };
})();
