// Paired-device access (R1.1) — Settings → Telefono (its own category since
// v4.11.0: this is not the Sunshine wizard and never was).
// Renders into #settings-remote-access: the key that brings a device in (its
// window is js/usage-ask/phone-step.js), the opt-in, the device list and the
// kill switch.
//
// Everything this page talks to is loopback-only by construction — none of
// /api/remote-access/{status,enable,pair,rename,revoke,revoke-all} is on the
// paired-device allowlist in server/paired/remote-access.js — so a phone can never
// enrol another phone or revoke the device that would kick it off.
//
// Mirrors remote-control.js / lighting-page.js: IIFE, one global, no framework.
(function () {
  'use strict';

  const MOUNT_ID = 'settings-remote-access';
  // Nothing on this page polls but the secure door while it is being set up: the device
  // list changes when the user acts on it, or in the window that pairs one, which
  // refreshes this page as it closes.
  const TICK_MS = 1000;

  let _state = null;
  let _tick = null;
  let _busy = false;
  // Push is per BROWSER, so it is not part of the server state above: it is
  // read from this device (permission + the live subscription) and refreshed
  // asynchronously, because reading it touches the service worker registration.
  let _push = null;

  const {
    api, SETUP_STEP, SETUP_ERR, setupErrCommand, HTTPS_WHY, fmtSeen, NOTIF_ERR,
  } = window.RemoteAccessPageSetupWords;

  const {
    el, section, switchRow, keyRow, addressRow, TAILNET_ADMIN, howToSetUp, appendLimits,
    appendInstalledApp,
  } = window.RemoteAccessPageRows;

  // The base URL to hand a device. When the HTTPS door is up it is the ONLY one
  // offered: it reaches this PC at home and away, it is a secure context (so the
  // phone can install it as an app and use its microphone), and its name does
  // not change with the DHCP lease. Cookies are scoped per host, so offering
  // both would mean pairing the same phone twice for no gain.
  function baseUrl(st) {
    const tls = st && st.https;
    if (tls && tls.running && tls.url) return tls.url;
    return 'http://' + st.addresses[0] + ':' + st.port;
  }

  // The live step. `wait_certs` is the one that needs the user somewhere else,
  // so it is the only step that carries a button — everything else is Xenon
  // working and the honest thing to show is what it is doing.
  function setupProgress(setup) {
    const box = el('div', 'ra-setup');
    box.appendChild(el('p', 'ra-setup-step', t(SETUP_STEP[setup.step] || 'ra_https_step_installing')));
    if (setup.step === 'wait_certs') {
      const a = el('a', 'settings-btn primary', t('ra_https_open_admin'));
      a.href = TAILNET_ADMIN;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      box.appendChild(a);
      box.appendChild(el('p', 'settings-note', t('ra_https_wait_certs_note')));
    }
    // The sign-in link, while we are waiting for it to be used. Xenon already
    // tried to open it in a browser; this is what makes the step actionable when
    // that did not work — on a machine with no default browser, or a dashboard
    // being driven from a phone, where the page opened on the wrong screen.
    // Only ever a https://login.tailscale.com URL (validated server-side).
    if (setup.step === 'wait_login' && setup.authUrl) {
      const a = el('a', 'settings-btn primary', t('ra_https_open_login'));
      a.href = setup.authUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      box.appendChild(a);
      box.appendChild(el('p', 'settings-note', t('ra_https_wait_login_note')));
    }
    const stop = el('button', 'settings-btn', t('ra_cancel'));
    stop.type = 'button';
    stop.addEventListener('click', () => act('/api/remote-access/https/setup', { cancel: true }));
    box.appendChild(stop);
    return box;
  }

  /** Asked for and not up: the reason, the button, the command, the procedure. */
  function httpsFailure(st) {
    const tls = st.https || {};
    const setup = st.httpsSetup || {};
    const box = el('div', 'ra-https-down');
    // Name the one thing in the way — never a bare "failed", because each of these is a
    // different action by the user and one of them is not on this machine at all.
    const why = el('p', 'settings-note settings-note-warn');
    why.textContent = t(HTTPS_WHY[tls.reason] || 'ra_https_why_failed');
    box.appendChild(why);
    // The button that does everything it can: installs Tailscale, opens the
    // sign-in, then waits for the one switch that is not on this machine.
    const go = el('button', 'settings-btn primary', t('ra_https_setup'));
    go.type = 'button';
    go.addEventListener('click', () => act('/api/remote-access/https/setup'));
    box.appendChild(go);
    if (setup.error) {
      const err = el('p', 'settings-note settings-note-warn');
      err.textContent = t(SETUP_ERR[setup.error] || 'ra_https_setup_err_failed');
      box.appendChild(err);
    }
    // "Install Tailscale" is not instructions. Where we know the exact line,
    // it goes on screen to be copied — the whole point of naming the reason is
    // that the user can act on it without leaving the panel to search.
    //
    // Shown from the READINESS too, not only after a failed attempt: where
    // Xenon cannot install Tailscale itself, pressing the button can only ever
    // come back asking for it, so making them press it first would be theatre.
    const cmd = setupErrCommand(setup.error)
      || (st.httpsAutoInstall === false && tls.reason === 'not_installed' ? setupErrCommand('needs_manual_install') : '')
      || (tls.reason === 'needs_operator' ? setupErrCommand('needs_operator') : '');
    if (cmd) {
      const pre = el('pre', 'ra-cmd');
      pre.textContent = cmd;
      box.appendChild(pre);
    }
    // …and the manual procedure underneath, for anyone who would rather do it
    // themselves or whose machine has no winget.
    box.appendChild(howToSetUp());
    return box;
  }

  // Where a device already in finds Xenon again. The other addresses only count while the secure
  // door is down: with it up, that one name is the answer everywhere.
  function whereItIs(st) {
    const box = addressRow(t('ra_address'), baseUrl(st));
    if (!(st.https && st.https.running) && st.addresses.length > 1) {
      box.appendChild(el('p', 'settings-hint', t('ra_address_alt') + ' ' + st.addresses.slice(1).join(', ')));
    }
    return box;
  }

  /** The paired devices, with rename and revoke. */
  function appendDevices(page, st) {
    const devices = Array.isArray(st.devices) ? st.devices : [];
    const listBox = section(t('ra_devices') + ' (' + devices.length + '/' + (st.maxDevices || 16) + ')');

    if (!devices.length) {
      listBox.appendChild(el('p', 'settings-note', t('ra_no_devices')));
    } else {
      for (const d of devices) {
        const item = el('div', 'settings-row ra-device');

        const name = document.createElement('input');
        name.className = 'ra-device-name';
        name.value = d.name;
        name.maxLength = 40;
        name.addEventListener('change', () => {
          const next = name.value.trim();
          if (!next || next === d.name) { name.value = d.name; return; }
          act('/api/remote-access/rename', { id: d.id, name: next });
        });
        item.appendChild(name);

        const meta = el('div', 'ra-device-meta');
        meta.appendChild(el('span', null, t('ra_last_seen') + ' ' + fmtSeen(d.lastSeenAt)));
        if (d.lastIp) meta.appendChild(el('span', 'ra-device-ip', d.lastIp));
        item.appendChild(meta);

        const kill = el('button', 'settings-btn danger', t('ra_revoke'));
        kill.type = 'button';
        kill.addEventListener('click', () => act('/api/remote-access/revoke', { id: d.id }));
        item.appendChild(kill);

        listBox.appendChild(item);
      }
      if (devices.length > 1) {
        const killAll = el('button', 'settings-btn danger', t('ra_revoke_all'));
        killAll.type = 'button';
        killAll.addEventListener('click', () => act('/api/remote-access/revoke-all'));
        listBox.appendChild(keyRow(killAll));
      }
      listBox.appendChild(whereItIs(st));
    }
    page.appendChild(listBox);
  }

  async function refresh() {
    // A paired device is refused this endpoint by design (it is absent from the
    // remote allowlist, not blocked by a handler check). Asking anyway would
    // spend a request to be told no and surface it as an error — so answer it
    // locally and let render() draw the rule instead.
    // Push state is read from the browser, not the server, so it is fetched
    // alongside rather than inside the status call. render() draws a "checking"
    // line until it lands — see appendNotifications for why it must not guess.
    const push = refreshPush();
    if (typeof window !== 'undefined' && window.__xenonRemote) {
      _state = { remote: true };
      render();
      await push; render();
      return;
    }
    _state = await api('/api/remote-access/status');
    render();
    await push; render();
  }

  async function act(path, body) {
    if (_busy) return;
    _busy = true;
    try { await api(path, 'POST', body || {}); await refresh(); }
    finally { _busy = false; }
  }

  function syncTick() {
    // Two reasons to tick: a running setup job (steps that change on the server,
    // not here), and a secure door that is asked for and down, because the server
    // keeps retrying it on its own. Without that last one the panel prints the reason
    // it was given when it opened, and goes on printing it after the door came up.
    const running = () => !!(_state && _state.httpsSetup && _state.httpsSetup.running);
    const httpsDown = () => !!(_state && _state.httpsEnabled && !(_state.https && _state.https.running));
    const wantTick = running() || httpsDown();
    if (wantTick && !_tick) {
      let n = 0;
      _tick = setInterval(() => {
        if (!document.getElementById(MOUNT_ID)) { stopTick(); return; }
        n++;
        // A setup advances on the SERVER, so only a re-read can see it — but
        // every third second, because a job parked on the certificate switch
        // waits up to ten minutes and that must not be 600 requests.
        if (running()) { if (n % 3 === 0) refresh(); return; }
        // Every five seconds, not every one: each read probes Tailscale on the
        // server, and nothing here is a countdown.
        if (httpsDown()) { if (n % 5 === 0) refresh(); return; }
        stopTick();
      }, TICK_MS);
    } else if (!wantTick) {
      stopTick();
    }
  }

  function stopTick() {
    if (!_tick) return;
    clearInterval(_tick);
    _tick = null;
  }

  // ── Notifications (T2c) ────────────────────────────────────────────────────

  /**
   * The push row, in whatever state this browser is actually in.
   *
   * Everything here is per DEVICE, which is why it is not a server setting: the
   * permission belongs to the browser, and the subscription belongs to the
   * browser's own push service registration. The PC only stores the address.
   *
   * The states are drawn separately rather than folded into a disabled toggle,
   * because each one has a different thing the user has to do, and three of
   * them cannot be fixed from inside this page at all.
   */
  function appendNotifications(page) {
    const box = section(t('ra_notif_title'));
    const p = _push;

    // Still reading this device's state. Draw the heading and nothing that
    // could be wrong — a row that says "off" and then flips to "on" a moment
    // later reads as the switch having done something.
    if (!p) {
      box.appendChild(el('p', 'settings-note', t('ra_notif_checking')));
      page.appendChild(box);
      return;
    }
    if (!p.secure) { box.appendChild(el('p', 'settings-note', t('ra_notif_insecure'))); page.appendChild(box); return; }
    if (!p.supported) { box.appendChild(el('p', 'settings-note', t('ra_notif_unsupported'))); page.appendChild(box); return; }
    if (p.permission === 'denied') {
      // Nothing on this page can undo a denial: the browser will not ask again
      // and there is no API to reopen the prompt. Say where it lives instead of
      // showing a switch that silently does nothing.
      box.appendChild(el('p', 'settings-note settings-note-warn', t('ra_notif_denied')));
      page.appendChild(box);
      return;
    }

    box.appendChild(switchRow(t('ra_notif'), t('ra_notif_hint'), p.subscribed === true, async (toggle) => {
      const want = toggle.checked;
      toggle.disabled = true;
      // The permission prompt must be raised inside this handler, so enable()
      // is called directly and not behind an await of anything else.
      const r = want ? await window.Pwa.enable() : await window.Pwa.disable();
      if (want && !(r && r.ok)) toast(t(NOTIF_ERR[r && r.reason] || 'ra_notif_err_failed'));
      await refreshPush();
      render();
    }));

    if (p.subscribed) {
      // The only way to find out it works without waiting for something to
      // happen at three in the morning.
      const test = el('button', 'settings-btn', t('ra_notif_test'));
      test.type = 'button';
      test.addEventListener('click', async () => {
        test.disabled = true;
        const r = await window.Pwa.test(t('ra_notif_test_title'), t('ra_notif_test_body'));
        toast(r && r.sent ? t('ra_notif_test_sent') : t('ra_notif_test_failed'));
        test.disabled = false;
      });
      box.appendChild(keyRow(test));
    }

    // Said once, plainly, and not buried: this is the only part of Xenon that
    // hands anything to a company that is not the user.
    box.appendChild(el('p', 'settings-note', t('ra_notif_third_party')));
    page.appendChild(box);
  }

  async function refreshPush() {
    try {
      _push = (window.Pwa && window.Pwa.pushState) ? await window.Pwa.pushState() : { supported: false, secure: true };
    } catch { _push = { supported: false, secure: true }; }
  }

  /** Every failure above has something the user must do about it — say it. */
  function toast(message) {
    if (window.XenonToast) window.XenonToast.show({ type: 'info', title: t('ra_notif_title'), message, duration: 6000 });
  }

  function render() {
    const mount = document.getElementById(MOUNT_ID);
    if (!mount) { stopTick(); return; }
    const st = _state || {};
    mount.textContent = '';

    const page = el('div', 'ra-page');

    // ── What this is, and the switch ──
    const title = el('div', 'settings-section-title');
    title.append(el('span', null, t('ra_title')), el('span', 'ra-beta', t('ra_beta')));
    const access = section(title);
    access.appendChild(el('p', 'settings-note', t('ra_sub')));
    page.appendChild(access);
    // With pictures, and with the setup away from home, whose one manual step lives on someone
    // else's website. Also there when access is off and on a paired phone, where the panel says least.
    const guide = el('a', 'settings-btn', t('ra_guide_link'));
    guide.href = 'https://xenon-app.com/phone.html';
    guide.target = '_blank';
    guide.rel = 'noopener noreferrer';
    const keys = keyRow(guide);

    // On a paired device this whole panel is out of reach, and deliberately so:
    // a phone must not be able to enrol another phone or revoke the device that
    // would kick it off. Say that, here, as a designed state. Calling the
    // endpoint anyway (see init) produced a refusal toast, which reads as a
    // fault rather than as a rule — the panel looked broken instead of closed.
    if (st.remote) {
      access.append(keys, el('p', 'settings-note', t('ra_pc_only')));
      // The ONE thing this panel can still offer a phone, and the right place
      // for it: notifications are a property of THIS browser, not of the PC, so
      // they can only be switched on from the device that will receive them.
      // Without this the phone would have a settings page that says "not here"
      // and nothing else.
      appendNotifications(page);
      mount.appendChild(page);
      stopTick();
      return;
    }

    // ── A new device, and the opt-in ──
    // The page's main action until a first device is in; after that, one key among others.
    const devices = Array.isArray(st.devices) ? st.devices : [];
    const add = el('button', 'settings-btn' + (devices.length ? '' : ' primary'), t('usage_phone_title'));
    add.type = 'button';
    add.disabled = devices.length >= (st.maxDevices || 16);
    add.addEventListener('click', () => window.UsageAskWalk.openPhone());
    keys.prepend(add);
    access.appendChild(keys);
    access.appendChild(switchRow(t('ra_enable'), t('ra_enable_hint'), st.enabled === true, (toggle) => {
      const value = toggle.checked;
      toggle.disabled = true;
      act('/api/remote-access/enable', { value });
    }));

    if (st.enabled !== true) {
      // Off is the resting state, and the page says what turning it on means
      // rather than hiding the consequence behind the switch.
      appendLimits(page, st);
      mount.appendChild(page);
      stopTick();
      return;
    }

    // ── No usable address ──
    if (!Array.isArray(st.addresses) || !st.addresses.length) {
      access.appendChild(el('p', 'settings-note settings-note-warn', t('ra_no_network')));
      mount.appendChild(page);
      stopTick();
      return;
    }

    appendDevices(page, st);

    appendAwayFromHome(page, st);
    appendInstalledApp(page, st, act);
    // Notifications sit under the HTTPS block because that is what unlocks
    // them: on the plain-HTTP door the browser will not deliver one whatever
    // this panel says. On the PC itself the door is loopback, which browsers
    // treat as secure, so it works here too.
    appendNotifications(page);

    appendLimits(page, st);

    mount.appendChild(page);
    syncTick();
  }

  // The secure door (T2). A second switch rather than a replacement: it can fail
  // for reasons that have nothing to do with pairing, and turning it off must
  // never take the LAN door down with it. Skipped, not refused, on a platform
  // that cannot run it: the plain-HTTP door above is what those pair on.
  function appendAwayFromHome(page, st) {
    if (st.httpsSupported === false) return;
    const tls = st.https || {};
    const setup = st.httpsSetup || {};
    const box = section(t('ra_guide_group_away'));
    box.appendChild(switchRow(t('ra_https'), t('ra_https_hint'), st.httpsEnabled === true, (toggle) => {
      toggle.disabled = true;
      act('/api/remote-access/https', { value: toggle.checked });
    }));
    if (setup.running) {
      // A setup is under way. Show the step it is on and nothing else: while the
      // job is driving, offering the manual instructions as well would be two
      // sets of directions at once.
      box.appendChild(setupProgress(setup));
    } else if (st.httpsEnabled === true && !tls.running) {
      box.appendChild(httpsFailure(st));
    } else if (tls.running) {
      box.appendChild(addressRow(t('ra_https_url'), tls.url));
      box.appendChild(el('p', 'settings-note', t('ra_https_pair_note')));
      // Up on this PC is only half of it — the phone still needs the same app,
      // the same account and its VPN switch on, or the address does not resolve
      // there at all. That is the step people get stuck on, so it is stated
      // exactly where they are about to hit it.
      box.appendChild(el('p', 'settings-note', t('ra_https_phone_note')));
    }
    page.appendChild(box);
  }

  function init() {
    if (!document.getElementById(MOUNT_ID)) return;
    refresh();
  }

  window.RemoteAccessPage = { init, refresh, render };
})();
