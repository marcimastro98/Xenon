'use strict';

// The ring of a round piece that is turned with a finger, a mouse or the arrow keys: volume and lights.
// The same on a tile of the dashboard (tile-dial.js) and on the screen outside it (comb-desk.js).
(() => {
  const { angleOf, turned, pressed } = window.DialModel;
  const NS = 'http://www.w3.org/2000/svg';
  const SEND_MS = 120;
  const SETTLE_MS = 1500;   // readings on their way are older than what the hand just set

  const lastOf = () => window.DeckLiveData.last;
  // The screen's light page has neither the Volume nor the Lighting widget to ask.
  const post = (path, body) => fetch(SERVER + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
    .catch((err) => console.warn('[dial] not done:', path, err?.message));

  /** Lights on or off, and how bright; the reading follows at once. */
  function light(change) {
    window.DeckLiveData.take('lights', { ...lastOf().lights, ...change });
    return post('/api/lighting/effects', change).then(() => window.LightingWidget?.renderWidgets());
  }

  // What a knob holds now, 0 to 100, and what sends it.
  const KNOBS = {
    volume: {
      value: () => Number(lastOf().audio?.speaker?.volume),
      send(level) {
        if (typeof onSliderInput === 'function') onSliderInput(level); else post('/volume/set', { level });
        const speaker = lastOf().audio?.speaker;
        if (!speaker?.muted || !level) return;
        speaker.muted = false;
        if (typeof toggleSpeakerMute === 'function') toggleSpeakerMute(); else post('/speaker/mute');
      },
    },
    lights: {
      value: () => Number(lastOf().lights?.brightness) * 100,
      send: (level) => light({ brightness: level / 100, enabled: level > 0 }),
    },
  };

  /** A step up or down from a key: the new value, 0 to 100, or null when there is none to change. */
  function nudge(face, by) {
    const now = KNOBS[face].value();
    if (!Number.isFinite(now)) return null;
    const next = Math.max(0, Math.min(100, Math.round(now) + by));
    if (face === 'volume') lastOf().audio.speaker.volume = next;
    KNOBS[face].send(next);
    return next;
  }

  function svg(tag, attrs, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    parent?.append(node);
    return node;
  }

  function show(parts, value) {
    const whole = Math.round(value);
    parts.grip.style.rotate = `${value * 3.6}deg`;
    parts.knob.setAttribute('aria-valuenow', String(whole));
    parts.knob.setAttribute('aria-valuetext', whole + '%');
  }

  function set(parts, value) {
    parts.held = { value, until: Date.now() + SETTLE_MS };
    parts.big.textContent = Math.round(value) + '%';
    parts.lit.style.setProperty('--lit', value.toFixed(1));
    show(parts, value);
    clearTimeout(parts.sending);
    parts.sending = setTimeout(() => KNOBS[parts.cell.face].send(Math.round(value)), SEND_MS);
  }

  const heldBy = (parts) => {
    const value = parts.held?.until > Date.now() ? parts.held.value : KNOBS[parts.cell.face].value();
    return Number.isFinite(value) ? value : null;
  };

  // After every reading: what the hand set stays until the readings have caught up with it.
  function after(parts) {
    // Muted or switched off since: nothing of the hand's is left to hold.
    if (parts.root.matches('.is-quiet:not(.is-turning)')) parts.held = null;
    const value = heldBy(parts);
    parts.knob.toggleAttribute('hidden', value === null);
    if (value === null) return;
    if (parts.held?.until > Date.now()) {
      parts.big.textContent = Math.round(value) + '%';
      parts.lit.style.setProperty('--lit', value.toFixed(1));
    }
    show(parts, value);
  }

  /** Gives a round piece (comb-draw.js) the ring to turn, when what it shows can be turned. */
  function add(parts, name) {
    if (!Object.hasOwn(KNOBS, parts.cell.face)) return;
    const knob = svg('svg', { viewBox: '0 0 100 100', class: 'dial-knob', role: 'slider', tabindex: '0', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': name }, parts.root);
    svg('circle', { cx: '50', cy: '50', r: '40', class: 'dial-track' }, knob);
    parts.grip = svg('circle', { cx: '50', cy: '6.5', r: '5', class: 'dial-grip' }, knob);
    parts.knob = knob;
    parts.after = () => after(parts);
    const at = (e) => { const r = knob.getBoundingClientRect(); return angleOf(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); };
    let turning = null;
    knob.addEventListener('pointerdown', (e) => {
      const value = heldBy(parts);
      if (e.button !== 0 || !e.isPrimary || value === null) return;
      e.stopPropagation();   // the pager would take it for a swipe
      knob.setPointerCapture(e.pointerId);
      turning = { angle: at(e), value };
      parts.root.classList.add('is-turning');
    });
    knob.addEventListener('pointermove', (e) => {
      if (!turning) return;
      const angle = at(e);
      const value = turned(turning.value, turning.angle, angle);
      turning = { angle, value };
      set(parts, value);
    });
    const end = () => { turning = null; parts.root.classList.remove('is-turning'); };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) knob.addEventListener(type, end);
    knob.addEventListener('keydown', (e) => {
      const from = heldBy(parts);
      const value = from === null ? null : pressed(from, e.key);
      if (value === null) return;
      e.preventDefault();
      e.stopPropagation();
      set(parts, value);
    });
  }

  window.DialKnob = { add, light, nudge };
})();
