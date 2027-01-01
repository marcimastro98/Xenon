'use strict';

// What Xenon can do, told by Bit over a new install's first weeks: one thing at a time, days apart,
// and only what this PC can use and the person has not found yet. The first run used to say it all
// at once and people left; nobody reads a tour (Dec 2026).
//
// A tip is a message in Bit's inbox (js/ai/bit-messages.js), under anything else waiting for the
// day, with one button that does it. The inbox holds one tip not yet shown: which one is worked out
// again at each load and every hour, so one that stopped being true (the phone was paired) is taken back.
// Shown and ignored, it does not come back. "No more tips" ends them; Settings, About brings every
// hint back (js/xenon-hints.js, which keeps `tips-off` and `tip-store` with the others).
//
// Only on an install whose first run had the guide (`editGuide`): an update never starts them.
// On the PC's own dashboard only: "widgets only" has no dashboard for Bit to stand on, and a phone
// is not where these are done. Loaded by js/bit-companion/companion.js.
(() => {
  const DAY = 86400000;
  const LAST_DAY = 21;         // since the first run: later than this it is their Xenon
  const DAYS_BETWEEN = 2;
  const WAITS_DAYS = 3;        // not shown by then (other messages took the days): worked out again
  const LOOK_EVERY_MS = 3600000;   // a dashboard on a screen of its own stays open for weeks
  const OFF = 'tips-off';
  const STORE_KNOWN = 'tip-store';

  const settings = () => (typeof hubSettings === 'object' && hubSettings ? hubSettings : null);
  const base = () => (typeof SERVER === 'string' ? SERVER : '');
  const native = () => window.__XENON_NATIVE__ === true;

  async function getJson(path) {
    try {
      const res = await fetch(base() + path, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }

  // ── The tips, in the order they come ───────────────────────────
  // Each answers null when it is not for this PC or already done, else its words and what its button does.
  // No prototype: a message's id names one of these, and an id is not trusted.
  const TIPS = {
    __proto__: null,
    // The guide of the first run was closed before the first widget (js/first-run/first-widget.js).
    widget: async () => (window.EditDashboard?.guiding() && (await window.XenonHints.seen())?.includes('edit')
      ? { title: 'tip_widget_title', text: t('tip_widget_text'), label: t('tip_widget_go'), run: () => window.FirstWidget?.show() } : null),
    phone: async () => {
      const use = await window.XenonUsageMarks?.uses.phone();
      return use ? { title: 'tip_phone_title', text: t('tip_phone_text'), ...use, label: t('tip_widget_go') } : null;
    },
    store: async () => ((await window.XenonHints.seen())?.includes(STORE_KNOWN) || !window.CommunityGallery ? null
      : { title: 'tip_store_title', text: t('tip_store_text'), label: t('settings_store_open'), run: () => window.CommunityGallery.open() }),
    fps: async () => {
      const use = await window.XenonUsageMarks?.uses.fps();
      return use ? { title: 'tip_fps_title', text: t('tip_fps_text'), ...use, label: t('tip_fps_go') } : null;
    },
    // Its room: the bar, the screens and the walk are no longer asked at its birth (bit-companion/birth-talk.js).
    bit: () => {
      const bit = window.BitApp?.state();
      const prefs = bit?.prefs;
      // `desk` alone says nothing: "only on the dashboard" is an answer given at its birth.
      const found = prefs && (prefs.place !== 'topbar' || prefs.roam !== 'mix');
      if (!bit?.hatched || found || window.BitAiSwitch?.isOn() === false || !window.BitSheet) return null;
      const outside = native() && window.__XENON_NATIVE_CAPS__?.bitDesk === true && prefs?.desk !== 'off';
      return { title: 'tip_bit_title', text: t('tip_bit_text') + (outside ? ' ' + t('tip_bit_desk') : ''), label: t('tip_bit_go'), run: () => window.BitSheet.open() };
    },
    // Xenon over any app: only the app can draw it there.
    key: async () => {
      const key = native() ? (await getJson('/xenon-menu'))?.menuKey : '';
      return key ? { title: 'tip_key_title', text: t('tip_key_text').replace('{key}', key), label: t('tip_key_go'), run: openOver } : null;
    },
  };

  async function openOver() {
    const res = await fetch(base() + '/screen-menu', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"open":true}' }).catch(() => null);
    return res?.ok ? null : { failed: true };
  }

  // ── When ───────────────────────────────────────────────────────
  const idOf = (name) => 'tip:' + name;

  // From the day after the first run, while they are still finding their way: when that ends, or 0 when
  // it is not the time.
  function lastMoment() {
    if (settings()?.usageMode === 'widgets' || !settings()?.editGuide) return 0;
    const start = Date.parse(`${window.XenonStartupCards?.usageHistory()?.firstRunDay}T00:00:00`);
    const end = start + (LAST_DAY + 1) * DAY;
    return Date.now() >= start + DAY && Date.now() < end ? end : 0;
  }

  /** The next one for this PC, or null: `told` are the tips it has already shown. */
  async function next(told) {
    for (const [name, make] of Object.entries(TIPS)) {
      if (told.some((msg) => msg.id === idOf(name))) continue;
      const tip = await make();
      if (tip) return { name, ...tip };
    }
    return null;
  }

  async function fileNext() {
    const M = window.BitMessages;
    const end = lastMoment();
    if (!end) return;
    const known = await window.XenonHints.seen(true);   // another dashboard may have turned them off
    if (!known || known.includes(OFF)) return;
    const told = (await M.told())?.filter((msg) => msg.kind === 'tip');
    if (!told) return;
    if (told.some((msg) => Date.now() - (msg.readAt || msg.shownAt) < DAYS_BETWEEN * DAY)) return;
    const tip = await next(told);
    const message = tip && {
      id: idOf(tip.name), kind: 'tip', surface: 'dashboard', expires: Math.min(Date.now() + WAITS_DAYS * DAY, end),
      title: t(tip.title), line: M.firstLine(tip.text), body: tip.text,
    };
    // `live` keeps the ones already shown and takes back one still waiting, so there is never a second.
    await M.file(message ? [message] : [], { tip: told.map((msg) => msg.id) });
  }

  // ── Its button ─────────────────────────────────────────────────
  async function run(tip) {
    const res = await tip.run();
    if (res?.failed) {
      window.XenonToast?.show({ type: 'error', title: t('checkin_use_failed_title'), message: t('checkin_use_failed') });
    } else if (res?.done) {
      window.XenonToast?.show({ type: 'success', title: t('checkin_use_done_title'), message: res.done, actions: res.undo ? [{ label: t('checkin_use_undo'), onClick: res.undo }] : [] });
    }
  }

  const tipOf = async (msg) => TIPS[msg.id.slice(idOf('').length)]?.();

  function draw(_body, _foot, close, msg) {
    const go = makeEl('button', 'bm-go');
    go.type = 'button';
    go.hidden = true;
    // Worked out again now: the card may have waited, and what it offers may be done already.
    tipOf(msg).then((tip) => {
      if (!tip) return;
      go.textContent = tip.label;
      go.hidden = false;
      go.addEventListener('click', () => { close(); run(tip); });
    });
    return go;
  }

  // One already waiting goes too, on this screen and on the others.
  async function stop() {
    await window.XenonHints.once(OFF, () => true);
    await window.BitMessages.file([], { tip: [] });
  }

  function init() {
    window.BitMessages.kind('tip', { extra: draw, again: async (msg) => !!await tipOf(msg), card: { quiet: 'bm_not_now' }, off: () => ({ label: t('tip_off'), run: stop }) });
    // Somebody who opened the Store needs nobody to tell them about it (usage-marks/usage-marks.js).
    addEventListener('xenon-usage-mark', async (e) => {
      if (e.detail === 'start.store' && await window.XenonHints.once(STORE_KNOWN, () => true)) fileNext();
    });
    window.XenonStartupCards.whenReady(() => {
      fileNext();
      setInterval(fileNext, LOOK_EVERY_MS);
    });
  }

  if (document.readyState === 'complete') init();
  else addEventListener('load', init, { once: true });
})();
