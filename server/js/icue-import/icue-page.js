'use strict';
// An iCUE widget that is only the frame of a page its own app serves on this PC (the engine's
// icue-import/frames.js finds it). As a widget it would stay a blank tile, so the import review says
// so in plain words and puts that page in a Browser tile, where it can be seen and tapped.
(() => {
  const el = makeEl; // shared DOM factory from utils.js
  const t = (k, fb) => {
    const v = (typeof window.t === 'function') ? window.t(k) : k;
    return v === k ? fb : v;
  };
  const named = (key, fb, name) => t(key, fb).replaceAll('{name}', () => name);

  /** The address of the page to show in place of the widget, or '' when it runs as a widget. */
  const urlOf = (res) => res.report.frame?.url || '';

  // These pages are drawn for the Edge's wide screen. On this page when it has room, else on the next
  // one with room or on a new one, and in view: the import is opened from Settings or the Store.
  function put(url) {
    const size = window.DashboardGrid.sizeForHint('wide', window.DashboardPager?.getCurrentPage?.());
    if (!window.BrowserTileAdd.add(url, { page: window.EditDashboard.pageWithRoom(size || undefined), size })) return false;
    if (document.querySelector('.cgal-overlay')) window.CommunityGallery?.close();
    if (typeof closeSettings === 'function') closeSettings();
    return true;
  }

  function add(url, name) {
    window.XenonToast?.show(put(url)
      ? { type: 'success', important: true, duration: 8000, title: named('icue_import_page_done', '{name} is on your dashboard', name),
        message: t('icue_import_page_done_msg', 'If it cannot be reached, open its app on this PC and it appears by itself.') }
      : { type: 'error', title: t('icue_import_err_generic', 'The widget could not be imported.'), message: '' });
  }

  /**
   * The rest of the import review, for such a widget.
   * @param {{ name: string, report: { frame: { url: string } } }} res
   * @param {{ body: HTMLElement, close: () => void, by: string, installed: boolean }} view `installed`: it was
   *   imported as a widget before Xenon knew, and is a blank tile
   */
  function review(res, { body, close, by, installed }) {
    const name = String(res.name);
    const lines = [by, named('icue_import_page', '{name} shows a page of its own app on this PC. Xenon opens that page in a Browser tile, and you use it as usual. Keep the app open.', name)];
    if (installed) lines.push(named('icue_import_page_old', 'You can remove the {name} tile you added before: it stays empty.', name));
    for (const line of lines.filter(Boolean)) body.appendChild(el('p', 'preset-modal-desc', line));

    const row = el('div', 'preset-modal-actions');
    const cancel = el('button', 'settings-btn', t('preset_cancel', 'Cancel'));
    const go = el('button', 'settings-btn primary', t('icue_import_page_add', 'Add to the dashboard'));
    cancel.type = 'button';
    go.type = 'button';
    cancel.addEventListener('click', close);
    go.addEventListener('click', () => { close(); add(urlOf(res), name); });
    row.append(cancel, go);
    body.appendChild(row);
    go.focus();
  }

  window.IcuePage = { urlOf, review };
})();
