'use strict';

// Bit's honeycomb_page: the page in view, or a new one, as a honeycomb, or back to its tiles.
(() => {
  const FIRST = ['cpu', 'gpu', 'music', 'clock', 'weather', 'timer', 'volume'];   // seven: a flower
  const fail = (key) => { if (typeof showHubToast === 'function') showHubToast('Bit', t(key), ''); };

  /** Put `faces` in front on a page, each with its widget where the page has none. */
  function fill(pageId, faces) {
    const rest = window.CombFaces.cells(getDashboardLayout(), pageId).map((cell) => cell.face).filter((face) => !faces.includes(face));
    window.CombEdit.save(pageId, [...faces, ...rest]);
    for (const face of faces) window.CombEdit.needs(pageId, face);
    window.CombView.refresh();
  }

  /** @param {{ page?: string, hexagons?: string[], off?: boolean }} args */
  function run(args) {
    const here = window.DashboardPager?.getCurrentPage?.();
    if (args.off) { if (here) window.CombEdit.save(here, null); return; }
    const known = (args.hexagons || []).filter((face) => window.CombFaces.IDS.includes(face));
    if (args.page !== 'new') {
      const empty = !window.CombFaces.widgetsOn(getDashboardLayout(), here).length;
      fill(here, known.length || !empty ? known : FIRST);
      return;
    }
    const before = new Set(getDashboardLayout().pages.map((p) => p.id));
    window.DashboardPages.add();
    const made = getDashboardLayout().pages.find((p) => !before.has(p.id));
    if (!made) { fail('preset_page_limit'); return; }
    fill(made.id, known.length ? known : FIRST);
    window.DashboardPager?.goToPage(made.id);
  }

  window.CombAsk = { run, fill, FIRST };
})();
