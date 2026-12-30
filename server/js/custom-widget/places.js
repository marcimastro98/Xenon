// Where a widget comes from and stands: the examples that ship with Xenon, the tiles that hold one, the box it opens into, and the page and shape a
// new one is placed on.
'use strict';

(() => {
  const { WEATHER_VIEW_ID } = window.CustomWidgetInstances;

  // Reference widgets bundled in the app tree (server/sdk-example/), installable
  // with one tap via POST /sdk/widgets/example. The server holds the
  // authoritative id→folder allowlist (server/widget-sdk/example-widgets.js); these ids
  // must match it. They install as origin 'builtin' — usable and updatable, but
  // never re-exportable as the user's own work.
  // `desc` mirrors each package's manifest description verbatim — an installed
  // package's row shows the manifest text as-is (untranslated), so an example's
  // row reads identically before and after installing.
  const EXAMPLES = Object.freeze([
    { id: 'hello-xenon', name: 'Hello Xenon', desc: 'Reference SDK widget: live clock, CPU/GPU/RAM readout and media keys. Use it as the starting point for your own widget.' },
    { id: 'teleprompter', name: 'Teleprompter', desc: 'Write a script, play it as big auto-scrolling prompter text. Deck keys control play/pause, speed and reset; in the minimal topbar the current line appears in the dynamic island.' },
    { id: 'github-stars', name: 'GitHub Stars', desc: 'Shows a GitHub repository\'s live star count, as a tile and as a small badge next to the clock. Configure the repo once; it refreshes automatically.' },
    { id: 'ha-room', name: 'Home Assistant Room', desc: 'Reference SDK widget for Home Assistant: your lights as keys you tap, and a 24-hour trace of your first sensor. Each copy of the tile can show a different room.' },
    { id: 'my-neon', name: 'Neon sign', desc: 'Your own words as a neon sign. Tap it to switch it off and on. The letters are drawn as tubes in glyphs.js: change them, or add your own.' },
    { id: 'my-countdown', name: 'Countdown', desc: 'How long until the day you are waiting for, on cards that turn. Write what it is and its date, as 2027-06-30; with no date it counts to the next Saturday.' },
    { id: 'my-drink', name: 'PC drink', desc: 'A glass your PC drinks from: the harder it works, the emptier it gets, and it fills up again when it rests. Tap it for a refill.' },
  ]);

  const examples = () => EXAMPLES;

  // Tiles on a dashboard page, plus those a layer surface has moved into its slots.
  // A layer window shows its slots only: the dashboard pages it also boots stay
  // hidden, and mounting their widgets cost memory and ran their Deck states twice.
  function tiles() {
    const layerOnly = (window.LayerHost && window.LayerHost.active) || (typeof isSheetPage === 'function' && isSheetPage());
    const scope = layerOnly ? '.layer-slot' : '.pager-page, .layer-slot';
    // A Weather tile set to Style "Your widget" holds a .custom-widget-mount of its
    // own (js/weather/weather-look.js) and hosts a package like a custom tile does.
    const onPages = Array.from(document.querySelectorAll('[data-dashboard-widget="custom"], [data-dashboard-widget="weather"]'))
      .filter(n => n.closest(scope) && (n.getAttribute('data-dashboard-widget') === 'custom' || n.querySelector('.custom-widget-mount')));
    // The Weather window on the same style shows that widget too, in a host of its
    // own outside the grid (never a [data-dashboard-widget] the layout would claim).
    return onPages.concat(Array.from(document.querySelectorAll(`[data-cw-host="${WEATHER_VIEW_ID}"]`))
      .filter(n => n.querySelector('.custom-widget-mount')));
  }

  function expandWrapOf(entry) {
    const f = entry && entry.frame;
    return (f && typeof f.closest === 'function') ? f.closest('.cw-wrap') : null;
  }

  // A widget the assistant just made goes on the page the person is looking
  // at, in the shape it was drawn for. A new version of one already on a tile
  // only refreshes that tile.
  function currentPageId() {
    const pager = window.DashboardPager;
    return (pager && pager.getCurrentPage && pager.getCurrentPage()) || undefined;
  }

  // The shape the package was drawn for on `page`, when it names one.
  function spanOnPage(pkg, page) {
    const DG = window.DashboardGrid;
    return pkg && pkg.size && DG && typeof DG.sizeForHint === 'function' ? DG.sizeForHint(pkg.size, page) : null;
  }

  // Whether the package's tile fits on `page` as it is now, without making the
  // tiles already there smaller. No page or no grid: nothing to measure, it fits.
  function fits(pkg, page) {
    const DG = window.DashboardGrid;
    if (!page || !DG || typeof DG.fitsOnPage !== 'function') return true;
    return DG.fitsOnPage(page, spanOnPage(pkg, page) || { w: 8, h: 6 });
  }

  // A new page named after the widget: its id, or null when no page can be added
  // (the pages are at their limit), so the caller decides where it goes instead.
  function ownPage(pkg) {
    const pages = window.DashboardPages;
    if (!pkg || !pages || typeof pages.add !== 'function') return null;
    const fresh = pages.add();
    if (fresh && typeof pages.rename === 'function') pages.rename(fresh, pkg.name);
    return fresh || null;
  }

  window.CustomWidgetPlaces = {
    examples, tiles, expandWrapOf, currentPageId, spanOnPage, fits, ownPage,
  };
})();
