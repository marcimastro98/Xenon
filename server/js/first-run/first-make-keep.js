'use strict';

// How the widget of js/first-run/first-make.js becomes a real one: its files with the installed ones, its
// options saved as the Widget tab would, its permission, its place on the dashboard or on the desktop.
(() => {
  // Low on the main screen, away from the starter widgets at the top right.
  const SPOT = Object.freeze({ type: 'layerPlace', surface: 'desktop', position: 'bottom-right', size: 'medium' });

  async function run(action) {
    try {
      const res = await fetch(SERVER + '/actions/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
      return res.ok && (await res.json()).ok === true;
    } catch (e) {
      console.warn('[first-make] ' + action.type, e);
      return false;
    }
  }

  /** Its page and whether it reads the PC, or null when it could not be installed. */
  async function install(id) {
    const CW = window.CustomWidget;
    try {
      await CW.installExample(id);
      const { packages = [] } = await CW.getPackages(true) || {};
      const pkg = packages.find((p) => p.id === id);
      return pkg ? { src: CW.assetBase(id) + pkg.entry, reads: pkg.streams.length > 0 } : null;
    } catch (e) {
      console.warn('[first-make] not installed: ' + id, e);
      return null;
    }
  }

  const toDesk = (id) => run({ ...SPOT, widget: id });
  // One already on a tile stays where it is: it has just taken the new words.
  const onTile = (id) => Object.values(hubSettings.sdkWidgets?.assign || {}).includes(id);
  const toDash = async (id) => onTile(id) || !!await window.CustomWidget.placeCreated(id);

  // A widget that asks for nothing has nothing to approve; any other asks, as every widget does. The host
  // decides which is which: an empty yes on one that asks for something is no yes (packageGranted).
  async function allowed(id) {
    const CW = window.CustomWidget;
    const pkg = CW.cachedPackages().find((p) => p.id === id);
    const cur = hubSettings.sdkWidgets || {};
    if (!CW.packageGranted(pkg) && !pkg.streams.length) updateSdkWidgets({ enabled: true, grants: { ...cur.grants, [id]: {} } });
    if (!CW.packageGranted(pkg)) await CW.requestGrants([pkg]);
    return CW.packageGranted(pkg);
  }

  /** The options of one, as the Widget tab saves them; words left empty for a moment are not. */
  async function save(id, values) {
    for (const [option, value] of Object.entries(values)) {
      if (value.trim() && !await run({ type: 'widgetOption', widget: id, option, value })) return false;
    }
    return true;
  }

  /** True once it is there, null when the person did not allow it or has left (`wanted`), false when it could not be placed. */
  async function keep(id, values, dash, wanted) {
    if (!await save(id, values)) return false;
    if (!wanted() || !await allowed(id)) return null;   // nobody is asked once they have left
    // The engine reads the permission from the saved settings: they are there before it draws.
    if (typeof flushHubSettingsToServer === 'function') await flushHubSettingsToServer().catch((e) => console.warn('[first-make] settings not saved yet', e));
    if (!wanted()) return null;
    return dash ? toDash(id) : toDesk(id);
  }

  // Bit's chat over the main screen, for whoever has no dashboard to open it on.
  const askBit = () => run({ type: 'xenonScreen', screen: 'chat' });

  window.FirstMakeKeep = Object.freeze({ install, save, keep, toDesk, askBit });
})();
