'use strict';
// What a tap on the person's own Bit does, in its room's drawer (room-panels.js): its pocket, the chat, its
// room, or one key of the pocket run at once (prefs.tap 'key'). With 'key' a second row picks which one,
// among the keys this PC can run (tap-key.js); until one is picked a tap opens the pocket.
(() => {
  /** A row of the keys this PC can run, the person's one pressed. */
  function keyRow(p, h, ui) {
    const title = h.say('mybit_tap_key_pick');
    const box = makeEl('div', 'bitc-choice');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', title);
    box.append(makeEl('span', 'bitc-choice-title', title));
    const row = makeEl('div', 'bitc-seg');
    box.append(row);
    const fill = (list) => {
      if (h.signal?.aborted) return;
      if (!list.length) { row.append(makeEl('p', 'bitc-line', h.say('mybit_pocket_failed'))); return; }
      for (const c of list) {
        const btn = makeEl('button', 'bitc-seg-btn', h.say(c.label));
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(c.id === p.tapKey));
        btn.dataset.value = c.id;
        btn.addEventListener('click', () => ui.setPref({ tapKey: c.id }, h), { signal: h.signal });
        row.append(btn);
      }
    };
    const list = window.BitTapKey?.choices();
    if (list) list.then(fill); else fill([]);
    return box;
  }

  /** The tap row, and with 'key' the key it runs. */
  function parts(p, h, ui) {
    const tap = p.tap || 'pocket';
    const out = [ui.choice(h.say('mybit_tap'), 'tap', ui.TAPS, tap, (v) => h.say(`mybit_tap_${v}`), h)];
    if (tap === 'key') out.push(keyRow(p, h, ui));
    return out;
  }

  window.BitRoomTap = Object.freeze({ parts });
})();
