// "My presets" where people add things: the rows in the Add tile / Add as tab
// panel, adding one as a tab, and the Browser tile's address on save and insert.
'use strict';

(() => {
  const SAVE_ICON = 'M2.5 1.5h5v7L5 6.8 2.5 8.5z';

  const find = (id) => (typeof getDashboardPresets === 'function' ? getDashboardPresets() : []).find((p) => p.id === id);

  // A Browser tile is its address: a preset of one that kept only the size would
  // add an empty browser.
  function withBrowserSetup(data, layout, instanceId) {
    if (data.widget !== 'browser' || !window.BrowserTile) return data;
    const groupId = window.DashboardTabGroups?.widgetGroupOf(layout.groups, instanceId);
    return window.PresetTileData.keepBrowser(data, window.BrowserTile.getTabsConfig(instanceId, groupId));
  }

  // Must run before the layout is saved and drawn: a Browser tile reads its
  // address only when it first appears.
  function seed(preset, layout, instanceId) {
    const setup = preset.data?.browser;
    if (!setup || !instanceId) return;
    hubSettings.browserTiles = window.PresetTileData.seedBrowser(hubSettings.browserTiles, layout, instanceId, setup);
  }

  function addAsTab(preset, targetMember) {
    const tabs = window.DashboardTabGroups;
    if (!tabs) return null;
    // A saved Browser is always a new tile of its own, even next to another one.
    const opts = preset.data.browser ? { seed: (layout, id) => seed(preset, layout, id) } : {};
    return tabs.addAsTab(preset.data.widget, targetMember, opts);
  }

  // Which presets this panel can add. As a tab only a single tile fits; a tile
  // with no setup of its own is offered only while its widget is.
  function fits(preset, tabTarget, offered) {
    if (preset.kind !== 'widget') return !tabTarget;
    return !!preset.data.browser || offered.has(preset.data.widget);
  }

  function baseOf(preset) {
    const data = preset.data;
    if (preset.kind === 'widget') return data.widget;
    if (preset.kind === 'group') return data.members[0];
    const first = data.items[0];
    return first.widget || first.members[0];
  }

  function pickerItems({ tabTarget, pageFor, builtins, close }) {
    if (typeof getDashboardPresets !== 'function') return [];
    const offered = new Set(builtins.map((b) => b.id));
    return getDashboardPresets().filter((p) => p?.data && fits(p, tabTarget, offered)).map((preset) => {
      const host = window.PresetTileData.browserHost(preset.data.browser);
      const label = preset.name || t('preset_kind_' + preset.kind);
      return {
        base: baseOf(preset), label, sub: host || t('preset_kind_' + preset.kind), row: true, group: 'preset_my',
        fields: [{ text: label, weight: 1, fuzzy: true }, { text: host, weight: 0.5 }],
        pick: () => {
          const chosen = find(preset.id);
          close();
          if (!chosen) return;
          if (tabTarget) addAsTab(chosen, tabTarget);
          else insertDashboardPreset(chosen.id, chosen.kind === 'page' ? null : pageFor());   // a page brings its own
        },
      };
    });
  }

  // Layout mode's bookmark on a Browser tab: the tile's own "Save preset" button
  // saves the whole group, and one tab of it has no other way to be saved.
  function tabButton(base, memberId) {
    if (base !== 'browser') return null;
    const button = document.createElement('span');
    button.className = 'tabgroup-remove tabgroup-save';
    button.setAttribute('role', 'button');
    // Inside the tab's own <button>, so a span: tabindex and the keys make it one.
    button.tabIndex = 0;
    button.title = t('preset_save_tab');
    button.setAttribute('aria-label', button.title);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 10 10');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', SAVE_ICON);
    svg.appendChild(path);
    button.appendChild(svg);
    const save = (e) => { e.preventDefault(); e.stopPropagation(); window.saveTilePreset(memberId); };
    button.addEventListener('click', save);
    button.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') save(e); });
    return button;
  }

  window.MyPresets = { withBrowserSetup, seed, addAsTab, pickerItems, tabButton };
})();
