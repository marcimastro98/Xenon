'use strict';
// Bit's room from Settings → Bit: one row at the top of its page, with a button that opens the room
// (companion.js `room`), over Settings, which is still there when the room closes. Shown once Bit has
// hatched: before that its room is its birth, which Bit itself offers. Loaded by companion.js.
(() => {
  const ROW_ID = 'settings-bit-room';

  function build() {
    const row = makeEl('div', 'settings-row full');
    row.id = ROW_ID;
    row.hidden = true;
    const line = makeEl('span', 'settings-label-line');
    const label = makeEl('span', '', typeof t === 'function' ? t('mybit_settings_room') : '');
    label.dataset.i18n = 'mybit_settings_room';
    const hint = makeEl('span', 'settings-hint', typeof t === 'function' ? t('mybit_settings_room_hint') : '');
    hint.dataset.i18n = 'mybit_settings_room_hint';
    line.append(label, hint);
    const btn = makeEl('button', 'settings-btn', typeof t === 'function' ? t('mybit_settings_room_btn') : '');
    btn.type = 'button';
    btn.dataset.i18n = 'mybit_settings_room_btn';
    btn.addEventListener('click', () => window.BitCompanion?.room());
    row.append(line, btn);
    return row;
  }

  /** The row, made once, first in Bit's page; shown while Bit has hatched. */
  function place(bit) {
    const grid = document.querySelector('.settings-ai-group[data-settings-cat="ai"] .settings-grid');
    if (!grid) return;
    let row = document.getElementById(ROW_ID);
    if (!row) { row = build(); grid.prepend(row); }
    row.hidden = !(bit && bit.ok === true && bit.hatched);
  }

  place(window.BitCompanion?.state());
  addEventListener('xenon-bit', (e) => place(/** @type {CustomEvent} */ (e).detail));
})();
