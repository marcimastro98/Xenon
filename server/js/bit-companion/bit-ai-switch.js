'use strict';
// The one switch for Bit and the AI (settings.bitAi): a row at the top of Settings → Bit, and the way
// out on Bit's birth (birth.js). Off, every place of theirs hides by the page's class `bit-ai-off` (set from
// the first paint by js/settings/apply.js, styled in components/AIPanel/AIPanel.css), the server has no Bit
// and answers no AI request (server/bit/handlers.js, server.js /api/ai), and the chat and Bit tiles say so
// with a button that turns them on. Loaded on every page with Bit by companion.js. window.BitAiSwitch.
(() => {
  const ROW_ID = 'settings-bit-ai';
  const NOTE_CLASS = 'bit-ai-off-note';
  const tr = (key) => (typeof t === 'function' ? t(key) : key);
  const isOn = () => !(typeof hubSettings === 'object' && hubSettings && hubSettings.bitAi === false);
  // Only a page that has merged with the server's settings may push them (js/settings/save.js).
  const maySave = () => typeof _hubHydratedFromServer !== 'undefined' && _hubHydratedFromServer === true
    && !(typeof _settingsReadOnly !== 'undefined' && _settingsReadOnly);

  /** Switches Bit and the AI on or off; the page follows once the server has it. */
  async function set(on) {
    const want = on === true;
    if (isOn() === want || typeof normalizeSettings !== 'function') return;
    hubSettings = normalizeSettings({ ...hubSettings, bitAi: want, ...arranged(want) });
    saveHubSettings();
    if (maySave() && typeof window.flushHubSettingsToServer === 'function') {
      try { await window.flushHubSettingsToServer(); } catch (err) { console.warn('[bit-ai] not on the server yet, the save is retried:', err.message); }
    }
    follow();
    if (typeof applyDashboardLayout === 'function') applyDashboardLayout();
  }

  // Off: Bit's tiles leave the dashboard, each tile of its own giving its place to another; on: back
  // where they were (packages/core/src/bit-ai-layout.js). Saved with the switch, so every screen follows.
  function arranged(on) {
    const rules = window.Xenon?.bitAiLayout;
    if (!rules || typeof getDashboardLayout !== 'function') return {};
    if (on) return { dashboardLayout: rules.unpark(getDashboardLayout(), hubSettings.bitAiParked), bitAiParked: [] };
    const { layout, parked } = rules.park(getDashboardLayout());
    return { dashboardLayout: layout, bitAiParked: parked };
  }

  /** While off, a layout about to be saved keeps no Bit tile: one that came in since (a starter page, a
   *  layout from the Store) gives its place too, noted with the others. Returns the layout to save. */
  function keepOff(layout) {
    const rules = window.Xenon?.bitAiLayout;
    if (isOn() || !rules) return layout;
    const { layout: kept, parked } = rules.park(layout);
    if (!parked.length) return layout;
    hubSettings = { ...hubSettings, bitAiParked: [...(hubSettings.bitAiParked || []), ...parked] };
    return kept;
  }

  let followed = null; // the state the page last followed; null until this file has run once

  /** The page follows the switch: on a change (here, or saved on another screen) it asks for its Bit again. */
  function follow() {
    const on = isOn();
    document.documentElement.classList.toggle('bit-ai-off', !on);
    sync();
    if (followed === on) return;
    const changed = followed !== null;
    followed = on;
    if (changed) window.BitApp?.ask(); // the server answers with the Bit, or with none while off
  }

  function text(tag, cls, key) {
    const node = makeEl(tag, cls, tr(key));
    node.dataset.i18n = key;
    return node;
  }

  function buildRow() {
    const row = makeEl('label', 'settings-toggle-row settings-bit-ai');
    row.id = ROW_ID;
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', className: 'settings-check' });
    box.addEventListener('change', () => set(box.checked));
    const line = makeEl('span', 'settings-label-line');
    line.append(text('span', '', 'bitai_label'), text('span', 'settings-hint', 'bitai_hint'));
    row.append(box, line);
    return row;
  }

  // The row, made once, first in Bit's page: above its room's row (settings-room.js).
  function placeRow() {
    const grid = document.querySelector('.settings-ai-group[data-settings-cat="ai"] .settings-grid');
    if (!grid) return;
    const row = document.getElementById(ROW_ID) || buildRow();
    if (grid.firstElementChild !== row) grid.prepend(row);
    row.querySelector('input').checked = isOn();
  }

  // What the chat tile and the Bit tile say while they are off; each of them, copies too, gets one.
  function buildNote() {
    const note = makeEl('div', NOTE_CLASS);
    note.setAttribute('role', 'status');
    const words = makeEl('p', 'bit-ai-off-words');
    words.append(text('strong', '', 'bitai_off_title'), document.createTextNode(' '), text('span', '', 'bitai_off_line'));
    const on = text('button', 'bit-main-btn', 'bitai_on_btn');
    on.type = 'button';
    on.addEventListener('click', () => set(true));
    note.append(words, on);
    return note;
  }

  function placeNotes() {
    document.querySelectorAll('.chat-panel, .bit-panel').forEach((panel) => {
      if (!panel.querySelector(`:scope > .${NOTE_CLASS}`)) panel.append(buildNote());
    });
  }

  function sync() {
    placeRow();
    placeNotes();
  }

  follow();
  addEventListener('xenon-bit', placeRow); // the room's row may have just been put first

  /** Off from Bit's birth: the stage closes, and a note says where they come back. */
  async function decline() {
    await set(false);
    if (typeof showHubToast === 'function') showHubToast('Xenon', tr('bitai_label'), tr('bitai_off_toast'));
  }

  window.BitAiSwitch = Object.freeze({ set, decline, isOn, follow, keepOff });
})();
