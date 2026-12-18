'use strict';
// Shared "sensors need administrator rights" affordance.
//
// LibreHardwareMonitor reads CPU temperature, fan RPM and CPU watts through a
// kernel driver it can only load elevated. Since 5.1.0 Xenon itself never runs
// elevated: one UAC prompt (POST /system/enable-sensors) installs the "Xenon
// Sensors" service, which reads them from Program Files and leaves the readings
// where the engine can read them. The repair lives in Settings → Performance
// ("Hardware sensors", #settings-sensors-hub); the Fans and Energy widgets say
// why their reading is missing and open that page, so the fix is one tap from
// wherever the user notices the problem.
(function () {
  const el = makeEl;
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));

  // Message per outcome the server reports. Anything unknown falls back to the
  // generic failure rather than claiming success.
  function resultText(res) {
    const status = res && res.status;
    if (status === 'declined') return { cls: 'is-warn', text: t('sensors_enable_declined', 'You cancelled the Windows prompt, so nothing changed. You can try again any time.') };
    if (status === 'raised_no_restart') return { cls: 'is-warn', text: t('sensors_enable_no_restart', 'Permission granted! Just one step left: restart your computer and the sensors will switch on by themselves.') };
    // The task was raised either way; only the sensor reader is missing.
    if (status === 'no_winget' || status === 'install_failed') return { cls: 'is-warn', text: t('sensors_install_failed', 'The sensor reader could not be installed. Check the internet connection and try again.') };
    return { cls: 'is-warn', text: t('sensors_enable_failed', 'That didn’t work. Restart your computer and try once more.') };
  }

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // Wait for the restarted backend to answer again. GET /version is the smallest
  // endpoint that proves the server is up (the updater polls the same one).
  async function waitForServer(timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(700);
      try {
        const r = await fetch('/version', { cache: 'no-store' });
        if (r.ok) return true;
      } catch { /* still down */ }
    }
    return false;
  }

  // The answer now arrives a moment BEFORE the elevated helper stops this
  // server (it has to, to be sent at all), so wait for the old one to go away
  // first; asking it about the sensors would describe the state before the fix.
  async function waitForDown(timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try { await fetch('/version', { cache: 'no-store' }); } catch { return true; }
      await sleep(400);
    }
    return false;
  }

  // Never claim success from a status string alone: the whole point of this
  // button is that the sensors read, so ask the new server whether they do. A
  // server that just started has not read them yet (null): ask again briefly.
  async function verifyAccess() {
    for (let i = 0; i < 12; i++) {
      const sys = await apiJson('/system');
      if (sys && sys.sensorAccess) return sys.sensorAccess;
      await sleep(1000);
    }
    return null;
  }

  // After a 'service' answer the old reading ('needs_admin'/'missing') can
  // linger until the next poll: wait for 'ok' rather than taking the first one.
  async function verifyServiceAccess() {
    for (let i = 0; i < 25; i++) {
      const sys = await apiJson('/system');
      if (sys && sys.sensorAccess === 'ok') return 'ok';
      await sleep(1000);
    }
    return null;
  }

  // The Fans and Energy tiles' hint: why the reading is missing (`text`, already
  // localized: fans and CPU watts read differently) and a key that opens
  // Settings → Performance, whose first row is the repair. The tile never runs it:
  // the repair changes Windows for good, and a tile has no room to say how.
  // `cls` ADDS the caller's placement class — it never replaces `sa-hint`, which
  // carries the layout: without it the text block (max-width, so it does not
  // self-centre) pins left while the inline button centres.
  function hintNode(text, cls) {
    const wrap = el('div', 'sa-hint' + (cls ? ' ' + cls : ''));
    wrap.appendChild(el('div', 'sa-hint-text', text));
    const btn = wrap.appendChild(el('button', 'sa-btn'));
    btn.type = 'button';
    btn.textContent = t('sensors_setup_btn', 'Set up in Settings');
    btn.addEventListener('click', () => openSettingsCategory('performance'));
    return wrap;
  }

  // The repair on the Settings page: the reason, the key and its status; what the
  // key changes in Windows waits in the expander beside it (changesExpander). `install`: the sensor reader itself is
  // missing ('missing'), so the same prompt also installs it and the wait is
  // longer; the label says so. `label` overrides the key's text.
  function repairNode(text, install, label) {
    const wrap = el('div', 'sa-hint sa-hint--settings');
    const words = wrap.appendChild(el('div'));
    words.append(el('div', 'sa-hint-text', text));

    // On this page the key looks like every other key.
    const btn = el('button', 'settings-btn primary');
    btn.type = 'button';
    btn.textContent = label || (install ? t('sensors_install_btn', 'Install sensors') : t('sensors_enable_btn', 'Enable sensors'));
    const status = el('div', 'sa-status');

    const say = (cls, text) => { status.className = 'sa-status' + (cls ? ' ' + cls : ''); status.textContent = text; };

    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      say('', install
        ? t('sensors_install_busy', 'Confirm the Windows prompt. Installing can take a few minutes…')
        : t('sensors_enable_busy', 'Confirm the Windows prompt…'));

      let res = null;
      try {
        // No keepalive: this waits on a UAC prompt the user may take a while to
        // answer, and the reply carries an outcome we must not guess at.
        const r = await fetch('/system/enable-sensors', { method: 'POST' });
        res = await r.json();
      } catch {
        // Expected on SUCCESS: the elevated helper stops this very server to
        // restart it through the (now elevated) task, so the reply can never
        // arrive. A dead socket here means the restart began — it is not a
        // failure, and reporting one would be wrong exactly when it worked.
        res = { status: 'restarting' };
      }

      // The service is in place and this engine was never elevated: nothing
      // restarts, the readings arrive within a few seconds. Ask, never assume.
      if (res.status === 'service') {
        const access = await verifyServiceAccess();
        say('is-ok', access === 'ok'
          ? t('sensors_enable_service_done', 'Done! Fan speeds, CPU watts and CPU temperature are reading now. The FPS counter in games starts after your next sign-in.')
          : t('sensors_enable_ok', 'Done! Restart your computer and the sensors will switch on by themselves.'));
        return;
      }

      if (res.status !== 'restarting' && res.status !== 'raised') {
        const out = resultText(res);
        say(out.cls, out.text);
        btn.disabled = false;   // every other outcome is worth retrying
        return;
      }

      say('', t('sensors_enable_restarting', 'Restarting Xenon…'));
      if (res.status === 'raised') await waitForDown(8000);
      const back = await waitForServer(45000);
      if (!back) {
        say('is-warn', t('sensors_enable_slow', 'Xenon is taking a while to come back. Reload the page in a few seconds.'));
        return;
      }
      // The task now runs elevated, but that only helps a backend STARTED by it.
      // Ask the new server what it can actually read rather than assuming.
      const access = await verifyAccess();
      if (access === 'ok') say('is-ok', t('sensors_enable_done', 'Done! Fan speeds, CPU watts and CPU temperature are reading now.'));
      else if (access === 'needs_admin') say('is-warn', t('sensors_enable_still_limited', 'Permission granted! Just one step left: restart your computer and the sensors will switch on by themselves.'));
      else { say('is-ok', t('sensors_enable_ok', 'Done! Restart your computer and the sensors will switch on by themselves.')); }
    });

    wrap.append(btn, status);
    return wrap;
  }

  // Everything the key changes in Windows, closed until asked for: what is
  // installed, the group's English name (Windows in another language translates
  // it) and what uninstalling Xenon removes. Facts from enable-sensors.ps1,
  // uninstall.ps1 and the app's uninstaller (engine_install/uninstall.rs).
  function changesExpander() {
    const box = el('details', 'settings-expander sa-changes');
    const name = box.appendChild(el('summary'));
    name.appendChild(el('span', 'settings-label-line', t('sensors_changes_title', 'What changes in Windows')));
    const list = box.appendChild(el('ul', 'settings-expander-list'));
    t('sensors_changes_note', 'The sensor service is a task named “Xenon Sensors”. It starts each time you sign in and reads the sensors for Xenon.\nLibreHardwareMonitor and the PawnIO driver are installed only if they are missing.\nTo read FPS, Xenon adds you to the Windows group that may record performance data, called Performance Log Users in English.\nUninstalling Xenon removes the sensor service. LibreHardwareMonitor, PawnIO and your place in the group stay unless you remove them.')
      .split('\n').forEach((line) => { if (line.trim()) list.appendChild(el('li', null, line.trim())); });
    return box;
  }

  // A repair row and what it changes, under the group's title.
  function appendRepair(group, text, install, label) {
    group.append(repairNode(text, install, label), changesExpander());
  }

  // Settings → Performance. The same repair, findable by a user who never added
  // the Fans/Energy widgets and only knows their CPU temperature is missing.
  // Reads /system rather than taking a param: Settings opens independently of the
  // widgets, so it must resolve sensorAccess itself.
  // Settings → Performance. This section exists ONLY when there is something to
  // repair, and it brings its own heading with it.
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
    if (!host) return;
    const sys = await apiJson('/system');
    // 'ok' — nothing to fix, and the Fans and Energy widgets showing real
    // numbers is a better confirmation than a line of text here.
    // 'missing' — no LibreHardwareMonitor (5.1 installs no longer add it at
    // setup): the same prompt installs it. Only Windows reports it.
    // Unknown — nothing to offer.
    const access = sys && sys.sensorAccess;
    if (access !== 'needs_admin' && access !== 'missing') {
      const r = await apiJson('/api/sensor-service');
      const card = outdatedServiceCard(r) || fpsAccessCard(r);
      if (card) host.replaceChildren(card); else host.replaceChildren();
      return;
    }
    const install = access === 'missing';
    // The same prompt grants the FPS permission (the group), but this card only
    // spoke of sensors: someone who had just installed PresentMon read nothing
    // here about the frame rate they were missing.
    const fps = (await apiJson('/api/sensor-service'))?.fpsAccess === 'rights';

    const group = el('div', 'settings-group');
    const head = el('div', 'settings-group-head');
    head.appendChild(el('span', '', t('sensors_admin_title', 'Hardware sensors')));
    group.appendChild(head);
    const desc = install
      ? t('sensors_missing_desc', 'CPU temperature, fan speeds and watts need a small free sensor reader (LibreHardwareMonitor) and Windows’ permission to use it. One click installs both.')
      : t('sensors_admin_desc', 'CPU temperature, fan speeds and watts come from your PC’s sensors, which Windows protects: without your permission they stay empty forever. One click and one confirmation.');
    appendRepair(group, fps ? desc + ' ' + t('sensors_fps_too', 'The same confirmation lets Xenon read the FPS in your games.') : desc, install);
    host.replaceChildren(group);
  }

  // A titled group, as every section of the page.
  function settingsGroup(title) {
    const group = el('div', 'settings-group');
    const head = el('div', 'settings-group-head');
    head.appendChild(el('span', '', title));
    group.appendChild(head);
    return group;
  }

  // The sensors read, but the service still runs the scripts of the version
  // before an update (they sit in Program Files, which the updater cannot
  // write): the same prompt brings it up to date. Null when nothing is to do.
  function outdatedServiceCard(r) {
    if (!r || !r.service || !r.service.outdated) return null;
    const group = settingsGroup(t('sensors_admin_title', 'Hardware sensors'));
    appendRepair(group,
      t('sensors_update_desc', 'Xenon was updated, but its sensor service still runs the previous version. One confirmation brings it up to date.'),
      false, t('sensors_update_btn', 'Update sensors'));
    return group;
  }

  // PresentMon is installed, but Windows does not let Xenon read frame rates
  // (/api/sensor-service `fpsAccess`, fps-access.js). 'signin': the permission
  // is there and reaches Xenon at the next Windows sign-in, which no button can
  // do. 'rights': the sensor prompt grants it. Null when nothing is to do.
  function fpsAccessCard(r) {
    const state = r && r.fpsAccess;
    if (state !== 'signin' && state !== 'rights') return null;
    const group = settingsGroup(t('fps_access_title', 'FPS in games'));
    if (state === 'signin') {
      const wrap = group.appendChild(el('div', 'sa-hint sa-hint--settings'));
      wrap.appendChild(el('div', 'sa-hint-text', t('fps_access_signin_desc', 'Sign out of Windows and back in, or restart the PC, and the FPS counter starts in your games. Windows gives Xenon the permission only from the next sign-in.')));
      return group;
    }
    appendRepair(group,
      t('fps_access_rights_desc', 'To read the frame rate of your games, Xenon needs Windows’ permission. One confirmation gives it, together with the hardware sensors.'),
      false, t('fps_access_btn', 'Allow FPS'));
    return group;
  }

  window.SensorAccess = { hintNode, initSettings };
})();
