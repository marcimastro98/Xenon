// The "Get beta versions" switch in Settings -> General, under "Update Xenon by itself".
// Which releases this install follows (settings.updateChannel, server/updates/update-channel.js).
// Unset follows the build: a beta build stays on betas. On: betas and every stable release.
// Off: stable releases only, so a beta build waits for the stable one after it and never
// goes back. Built from here because index.html only shrinks; one wrapper exposing
// window.BetaUpdates, read by controls.js (sync) and platform-usage.js (noteVersion).
'use strict';

(() => {
  const BETA_ROW_ID = 'settings-beta-updates';
  let _runningVersion = ''; // from /version (platform-usage.js), so an unset choice reads right

  function onBetaTrack() {
    const chosen = hubSettings.updateChannel;
    if (chosen === 'beta' || chosen === 'stable') return chosen === 'beta';
    return !!window.Xenon?.releaseOrder?.isPrerelease(_runningVersion);
  }

  function buildBetaUpdatesRow() {
    const row = makeEl('label', 'settings-toggle-row');
    row.id = BETA_ROW_ID;
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', className: 'settings-check' });
    box.addEventListener('change', () => updateBetaUpdates(box.checked));
    const line = makeEl('span', 'settings-label-line');
    for (const [cls, key] of [['', 'settings_beta_updates'], ['settings-hint', 'settings_beta_updates_hint']]) {
      const words = makeEl('span', cls, t(key));
      words.dataset.i18n = key;
      line.append(words);
    }
    row.append(box, line);
    return row;
  }

  function syncBetaUpdatesRow() {
    const autoRow = document.getElementById('settings-auto-update')?.closest('label');
    if (!autoRow) return;
    const row = document.getElementById(BETA_ROW_ID) || buildBetaUpdatesRow();
    if (autoRow.nextElementSibling !== row) autoRow.after(row);
    row.querySelector('input').checked = onBetaTrack();
  }

  function noteRunningVersion(version) {
    _runningVersion = String(version || '');
    syncBetaUpdatesRow();
  }

  // A choice either way, and kept. The engine looks on the new track at once: the
  // settings go to it first (only from a page that has merged with its copy, see
  // save.js), then the update check runs again.
  async function updateBetaUpdates(checked) {
    hubSettings = normalizeSettings({ ...hubSettings, updateChannel: checked === true ? 'beta' : 'stable' });
    saveHubSettings();
    syncSettingsControls();
    if (_hubHydratedFromServer !== true || _settingsReadOnly) return;
    try {
      await flushHubSettingsToServer();
      if (window.XenonUpdate) window.XenonUpdate.refresh();
    } catch (err) { console.warn('[updates] the track is saved here; the server gets it on the next save:', err.message); }
  }

  window.BetaUpdates = { sync: syncBetaUpdatesRow, noteVersion: noteRunningVersion };
  // The settings may have been drawn before this script loaded.
  syncBetaUpdatesRow();
})();
