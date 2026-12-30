'use strict';
// What the one key of Settings, Performance does on Windows (js/system/sensor-access.js draws
// it): FPS in games, CPU temperature, fan speeds and watts, turned on in one go.
//
// First the frame reader (PresentMon), when it is missing: a download into Xenon's own folder,
// with no prompt. Then the one Windows prompt (POST /system/enable-sensors) for the rest: the
// sensor reader, the "Xenon Sensors" service, which reads both from Program Files, and the
// permission to read frame rates. In this order because the elevated step hands the service the
// frame reader only when it is already here (enable-sensors.ps1).
(() => {
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const VERIFY_TRIES = 25;   // the service writes its first readings within a few seconds

  // What this PC still lacks, from GET /system and GET /api/sensor-service. `prompt` is false
  // when only the download is missing: then Windows is asked only if it turns out to be needed.
  function needOf(sys, r) {
    const access = sys?.sensorAccess;
    const reader = !!r && r.fpsReader === false;
    const sensors = access === 'needs_admin' || access === 'missing';
    const rights = !!r && r.fpsAccess === 'rights';
    return {
      reader, sensors,
      fps: reader || rights,
      install: access === 'missing',   // the same prompt also installs the sensor reader: minutes, not seconds
      outdated: !!r?.service?.outdated,
      prompt: sensors || rights,
    };
  }

  const state = () => Promise.all([apiJson('/system'), apiJson('/api/sensor-service')]);

  const post = async (url) => {
    const r = await fetch(url, { method: 'POST' });
    return r.json();
  };

  // Message per outcome the server reports. Anything unknown falls back to the
  // generic failure rather than claiming success.
  function failure(status) {
    if (status === 'declined') return t('sensors_enable_declined', 'You cancelled the Windows prompt, so nothing changed. You can try again any time.');
    if (status === 'raised_no_restart') return granted();
    // The task was raised either way; only the sensor reader is missing.
    if (status === 'no_winget' || status === 'install_failed') return t('sensors_install_failed', 'The sensor reader could not be installed. Check the internet connection and try again.');
    return t('sensors_enable_failed', 'That didn’t work. Restart your computer and try once more.');
  }

  function doneText(need) {
    if (need.fps && need.sensors) return t('fps_sensors_done', 'Done! FPS in games, CPU temperature, fan speeds and watts are on.');
    if (need.fps) return t('fps_done', 'Done! Start a game and its FPS appear.');
    return t('sensors_enable_done', 'Done! Fan speeds, CPU watts and CPU temperature are reading now.');
  }

  const ok = (text) => ({ ok: true, text });
  const no = (text) => ({ ok: false, text });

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

  // Never claim success from a status string alone: the whole point of this key is that the
  // readings arrive, so ask until they do. Returns what is still missing after that.
  async function verify(need, tries) {
    let left = need;
    for (let i = 0; i < tries; i++) {
      if (i) await sleep(1000);
      const [sys, r] = await state();
      left = needOf(sys, r);
      left.signin = !!r && r.fpsAccess === 'signin';
      const sensorsRead = !need.sensors || (!!sys && sys.sensorAccess === 'ok');
      // `ok: false`: the engine could not look, and its nulls are not "nothing missing".
      const framesRead = !need.fps || (r?.ok === true && !left.fps && !left.signin);
      // An update is done when the service answers again, on the new scripts.
      const serviceNew = !need.outdated || (!!r?.service && !r.service.outdated);
      if (sensorsRead && framesRead && serviceNew) return null;
    }
    return left;
  }

  // `unread`: what to say when the readings did not arrive. Never a "done", and the key stays.
  const granted = () => t('sensors_enable_no_restart', 'Permission granted! Just one step left: restart your computer and the sensors will switch on by themselves.');

  async function outcome(need, { tries = VERIFY_TRIES, unread = granted() } = {}) {
    const left = await verify(need, tries);
    if (!left) return ok(doneText(need));
    if (left.signin && !left.sensors) return ok(t('fps_access_signin_desc', 'Sign out of Windows and back in, or restart the PC, and the FPS counter starts in your games. Windows gives Xenon this permission only from the next sign-in.'));
    return no(unread);
  }

  async function downloadReader(say) {
    say(t('fps_reader_busy', 'Downloading the FPS reader…'));
    try { return (await post('/api/gamemode/install-presentmon')).ok === true; } catch { return false; }
  }

  // An engine that was still elevated (enabled before 5.1.0) is restarted by the setup.
  async function afterRestart(need, status, say) {
    say(t('sensors_enable_restarting', 'Restarting Xenon…'));
    if (status === 'raised') await waitForDown(8000);
    if (!(await waitForServer(45000))) return no(t('sensors_enable_slow', 'Xenon is taking a while to come back. Reload the page in a few seconds.'));
    return outcome(need);
  }

  // Runs what `need` asks for. `say(text)` shows the step under way; resolves to { ok, text }.
  async function turnOn(need, say) {
    if (need.reader) {
      if (!(await downloadReader(say))) return no(t('fps_reader_failed', 'The FPS reader could not be downloaded. Check the internet connection and try again.'));
      // With the reader here, only now is it known whether Windows has to be asked: a PC whose
      // service or account already reads frame rates needs nothing else.
      const now = needOf(...(await state()));
      need = { ...need, prompt: need.prompt || now.prompt || now.outdated };
    }
    if (!need.prompt && !need.outdated) return outcome(need, { tries: 3, unread: failure() });
    say(need.install
      ? t('sensors_install_busy', 'Windows is asking for your permission: choose Yes. Then it takes a few minutes. No question on screen? Click the blinking shield on the taskbar.')
      : t('sensors_enable_busy', 'Windows is asking for your permission: choose Yes. No question on screen? Click the blinking shield on the taskbar.'));
    let status;
    try {
      // No keepalive: this waits on a prompt the person may take a while to answer, and the
      // reply carries an outcome we must not guess at.
      status = (await post('/system/enable-sensors')).status;
    } catch {
      // Expected on SUCCESS with an engine that ran elevated: the helper stops this very server
      // to restart it, so the reply can never arrive. A dead socket means the restart began.
      status = 'restarting';
    }
    if (status === 'service') return outcome(need);
    if (status === 'restarting' || status === 'raised') return afterRestart(need, status, say);
    return no(failure(status));
  }

  // Everything the setup changes in Windows, one line each: shown beside every key that runs it.
  // Facts from enable-sensors.ps1, uninstall.ps1 and the app's uninstaller (engine_install/uninstall.rs).
  const changes = () => t('sensors_changes_note', 'The sensor service is a task named “Xenon Sensors”. It starts each time you sign in and reads the sensors and the FPS in games for Xenon.\nLibreHardwareMonitor, the PawnIO driver and PresentMon, which reads the FPS, are installed only if they are missing.\nSo FPS can also be read without the service, Xenon adds you to the Windows group that may record performance data, called Performance Log Users in English.\nUninstalling Xenon removes the sensor service and PresentMon. LibreHardwareMonitor, PawnIO and your place in the group stay unless you remove them.')
    .split('\n').map((line) => line.trim()).filter(Boolean);

  // After an app update: the service on the new scripts. No answer about it is not "nothing
  // to do", so there is never a Done for a setup that did not run.
  async function updateService(say) {
    const [sys, r] = await state();
    return r?.service ? turnOn(needOf(sys, r), say) : no(failure());
  }

  window.SensorSetup = { needOf, state, turnOn, changes, updateService };
})();
