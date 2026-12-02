'use strict';

// A package's theme on this PC's lights: the import window's last choice (js/presets/bundle-extras.js),
// ticked when Xenon drives lights here and never made without the window. Every light Xenon drives keeps its effect and takes the theme's
// colours: its accent, a deeper and a lighter one. What was there is kept first and the toast's
// Undo puts it back whole, both through POST /api/lighting/effects, the path the Lighting page
// saves with. Lights Xenon does not drive are never touched; with Xenon's lights switched off the
// row says so and turns them on from there.
(() => {
  const tr = (key, fallback) => (typeof window.t === 'function' ? window.t(key, fallback) : fallback);
  const origin = () => (typeof SERVER === 'string' ? SERVER : '');
  async function getJson(path) {
    try {
      const res = await fetch(origin() + path, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }
  async function postJson(path, body) {
    try {
      const res = await fetch(origin() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      return res.ok && d?.ok !== false ? d : null;
    } catch { return null; }
  }

  const HEX = /^#[0-9a-f]{6}$/i;
  const accentOf = (theme) => (theme && typeof theme === 'object' && HEX.test(String(theme.accent)) ? String(theme.accent).toLowerCase() : null);
  const toward = (hex, to, f) => '#' + [1, 3, 5].map((i) => {
    const a = parseInt(hex.slice(i, i + 2), 16);
    return Math.round(a + (parseInt(to.slice(i, i + 2), 16) - a) * f).toString(16).padStart(2, '0');
  }).join('');

  // The lighting settings (hub settings `lighting`) with every colour in the theme's: a look keeps
  // its style and speed, a palette becomes the theme's three, one LED's colour becomes the accent.
  function themedLighting(cfg, accent) {
    const palette = [accent, toward(accent, '#000000', 0.45), toward(accent, '#ffffff', 0.35)];
    const look = (a) => (a && typeof a === 'object' ? { ...a, color: accent, ...(Array.isArray(a.palette) ? { palette } : {}) } : a);
    const leds = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, typeof v === 'string' ? accent : look(v)]));
    const deviceModes = {};
    for (const [id, m] of Object.entries(cfg.deviceModes || {})) {
      if (!m || typeof m !== 'object') continue;
      deviceModes[id] = { ...m, ...(m.color ? { color: accent } : {}), ...(m.anim ? { anim: look(m.anim) } : {}), ...(m.leds ? { leds: leds(m.leds) } : {}) };
    }
    return { animation: look(cfg.animation || {}), manualColor: cfg.manualColor ? accent : '', deviceModes };
  }

  // Whether Xenon drives lights here: 'ok', 'off' (it could: its switch is off), 'none' (on, with no
  // light chosen yet) or 'cannot'.
  function lightsState(status) {
    if (!status || status.available === false) return 'cannot';
    if (status.enabled !== true) return 'off';
    return (Array.isArray(status.devices) ? status.devices : []).some((d) => d && d.optedIn !== false) ? 'ok' : 'none';
  }

  const WORDS = {
    ok: () => tr('bundle_lights_meta', 'every light Xenon drives; Undo brings yours back'),
    off: () => tr('bundle_lights_off', 'Xenon does not drive your lights yet.'),
    none: () => tr('bundle_lights_none', 'Xenon drives no lights here yet: choose them in Settings → Lighting.'),
    cannot: () => tr('bundle_lights_cannot', 'Xenon cannot drive lights on this computer.'),
    failed: () => tr('bundle_lights_on_failed', 'The lights could not be turned on. Try in Settings → Lighting.'),
  };

  // The row ({ cb, mt, row } of bundle-extras.js choiceRow) says what is true here; with the lights'
  // switch off it offers to turn it on, there.
  function say(r, status, failed = false) {
    const state = lightsState(status);
    r.cb.disabled = state !== 'ok';
    r.cb.checked = state === 'ok';
    r.mt.textContent = WORDS[failed && state === 'off' ? 'failed' : state]();
    r.row.classList.toggle('is-offer', state === 'off');
    r.row.querySelector('.preset-check-action')?.remove();
    if (state !== 'off') return;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'settings-btn preset-check-action';
    btn.textContent = tr('bundle_lights_turn_on', 'Turn on');
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      btn.disabled = true; btn.textContent = tr('bundle_lights_turning_on', 'Turning on…');
      const on = await postJson('/api/lighting/effects', { enabled: true });
      say(r, on || await getJson('/api/lighting/status'), !on);
    });
    r.row.appendChild(btn);
  }

  async function apply(accent) {
    const was = (await getJson('/settings'))?.settings?.lighting;
    if (!was || typeof was !== 'object' || !HEX.test(String(accent))) return false;
    const before = { animation: was.animation, manualColor: was.manualColor || '', deviceModes: was.deviceModes || {} };
    const done = await postJson('/api/lighting/effects', themedLighting(before, accent));
    const toast = (o) => { if (window.XenonToast) window.XenonToast.show(o); };
    if (!done) { toast({ type: 'error', title: tr('bundle_lights_failed', 'Your lights could not be changed.') }); return false; }
    toast({ type: 'success', duration: 14000, title: tr('bundle_lights_done', "Your lights are in the theme's colours"),
      message: tr('bundle_lights_done_msg', 'Undo brings yours back, or change them in Settings → Lighting.'),
      actions: [{ label: tr('ai_undo', 'Undo'), onClick: () => { postJson('/api/lighting/effects', before); } }] });
    return true;
  }

  window.ThemeLights = Object.freeze({ accentOf, themedLighting, lightsState, say, apply });
})();
