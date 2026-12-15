'use strict';
// Settings → Streaming: the SteelSeries Sonar switch, under Wave Link's, and a
// line that says what is true on this computer (GG missing, GG or Sonar not
// running, connected and in which mode, changes not applied). Built here rather
// than written into index.html; settingsSetCategory() shows and hides it with
// the rest of its page by its data-settings-cat. The words for each state are
// the Sonar tile's (sonar-model.js).
(() => {
  const M = window.SonarModel;
  const t = (k, fb) => (typeof window.t === 'function' ? window.t(k) : (fb != null ? fb : k));
  const el = makeEl;          // shared DOM factory from utils.js
  // A request that never answers would keep `reading` set for good (utils fetchWithDeadline).
  const STATE_DEADLINE_MS = 10 * 1000;
  let checking = null;
  let reading = null;
  let readingOn = false;      // the switch position `reading` was asked with
  let last = null;            // the last state painted, kept through a redraw of Settings
  const switchOn = () => hubSettings?.sonar?.enabled === true;

  // A node with its words under an i18n key, so a change of language reaches it.
  function said(tag, cls, key) {
    const n = el(tag, cls, t(key));
    n.setAttribute('data-i18n', key);
    return n;
  }

  function build() {
    const group = el('div', 'settings-group settings-sonar-group');
    group.dataset.settingsCat = 'streaming';
    const head = el('div', 'settings-group-head');
    const title = el('span', 'settings-sonar-title');
    title.append(said('span', '', 'sonar_settings_title'), said('span', 'xm-beta-chip', 'settings_platform_beta'));
    head.append(title, said('span', 'settings-hint', 'sonar_settings_hint'));
    const row = el('label', 'settings-toggle-row');
    const box = el('input', 'settings-check');
    box.type = 'checkbox'; box.id = 'settings-sonar-enabled';
    box.addEventListener('change', () => setEnabled(box.checked));
    const words = el('span', 'settings-label-line');
    words.append(said('span', '', 'sonar_settings_enable'), said('span', 'settings-hint', 'sonar_settings_enable_hint'));
    row.append(box, words);
    const statusRow = el('div', 'settings-row full'); statusRow.dataset.role = 'sonar-status-row';
    const again = said('button', 'settings-btn', 'sonar_settings_check');
    again.type = 'button'; again.dataset.role = 'sonar-check';
    again.addEventListener('click', () => check());
    // Without GG the one step left is installing it: its page, never a dead end.
    const getGg = said('button', 'settings-btn', 'sonar_get_gg');
    getGg.type = 'button'; getGg.dataset.role = 'sonar-get-gg'; getGg.hidden = true;
    getGg.addEventListener('click', () => window.open(M.GG_PAGE, '_blank', 'noopener'));
    const status = el('p', 'settings-note'); status.id = 'settings-sonar-status';
    status.setAttribute('role', 'status');
    statusRow.append(again, getGg, status);
    group.append(head, row, statusRow);
    return group;
  }

  // Next to Wave Link's group, once, taking its visibility: the page may be open.
  function ensureGroup() {
    const existing = document.querySelector('.settings-sonar-group');
    if (existing) return existing;
    const wavelink = document.getElementById('settings-wavelink-enabled');
    const anchor = wavelink?.closest('.settings-group');
    if (!anchor) return null;
    const group = build();
    group.hidden = anchor.hidden;
    anchor.after(group);
    return group;
  }

  // What the status line says for a state from GET /api/sonar/state. Waiting for one with
  // the switch off says nothing: "Connecting" would not be true.
  function statusText(state, on) {
    if (!state && !on) return { cls: '', text: '' };
    const s = M.statusOf(state);
    if (s.kind === 'off') return { cls: '', text: '' };
    if (s.notApplied) return { cls: 'is-err', text: t(M.messageKey('notApplied')) };
    if (s.kind === 'connected') return { cls: 'is-ok', text: t(M.modeOf(state) === 'stream' ? 'sonar_state_connected_stream' : 'sonar_state_connected_classic') };
    return { cls: s.kind === 'loading' ? 'is-busy' : 'is-err', text: t(M.messageKey(s.kind)) };
  }

  function paint(state) {
    if (state) last = state;
    const status = document.getElementById('settings-sonar-status');
    const box = document.getElementById('settings-sonar-enabled');
    if (!status || !box) return;
    const on = switchOn();
    box.checked = on;
    // Without GG on this computer the switch could never do anything: say so and
    // keep it off. One that is already on can always be turned off.
    box.disabled = !on && !!state && state.installed === false;
    const row = status.parentElement;
    row.querySelector('[data-role="sonar-check"]').hidden = !on;
    row.querySelector('[data-role="sonar-get-gg"]').hidden = !(state && state.installed === false);
    const line = statusText(state, on);
    status.className = 'settings-note' + (line.cls ? ' ' + line.cls : '');
    status.textContent = line.text;
    status.hidden = !line.text;
    // Off and nothing to say: the row goes with the switch, no empty band under it.
    row.hidden = [...row.children].every((n) => n.hidden);
  }

  // GET /api/sonar/state and paint it, only if the switch is still where it was when asked and
  // the answer is for that position: a slow answer from before the switch moved says nothing true. No answer (the engine
  // restarting, a phone that lost the link) is "not answering" only while the switch is on.
  async function ask() {
    const on = switchOn();
    let state = null;
    try {
      const res = await fetchWithDeadline('/api/sonar/state', STATE_DEADLINE_MS);
      state = await res.json();
    } catch { state = null; }
    // Also an answer for the other position (the engine may not have the latest save yet).
    if (switchOn() !== on || (state && (state.enabled === true) !== on)) return;
    paint(state || (on ? { enabled: true, connected: false, error: 'sonar_unavailable' } : null));
  }

  // The switch and "Check again": send the settings first, so the engine reads the new value.
  async function check() {
    if (checking) return checking;
    paint(null);
    checking = (async () => {
      await flushHubSettingsToServer().catch(() => {});
      await ask();
    })().finally(() => { checking = null; });
    return checking;
  }

  function setEnabled(checked) {
    const cur = hubSettings?.sonar || {};
    hubSettings = normalizeSettings({ ...hubSettings, sonar: { ...cur, enabled: checked === true } });
    saveHubSettings();
    check();
  }

  // Only read: saving here came back as a settings push, which draws Settings again, which
  // called this again, twice a second while Settings was open.
  function read() {
    if (reading && readingOn === switchOn()) return reading;
    readingOn = switchOn();
    const mine = ask().finally(() => { if (reading === mine) reading = null; });
    reading = mine;
    return mine;
  }

  // Called each time Settings draws its values (ai-providers.js). The line it has stays while
  // the answer comes, unless the switch changed since.
  function sync() {
    if (!M || !ensureGroup()) return;
    const on = switchOn();
    paint(last && (last.enabled === true) === on ? last : null);
    read();
  }

  window.SonarSettings = { sync };
})();
