'use strict';
// The disk screen in a window over the page, for who asks for it by name: Bit's thing of the day
// (bit-companion/pocket-now.js), on the dashboard and in the Xenon menu's window. Loaded by grid/dashboard-open.js the
// first time. The same view as the tile: DiskWidget draws in every .disk-widget-mount it finds.
(() => {
  const FREEZE = 'disk-window';
  let up = null; // { overlay, letGo }

  function close() {
    if (!up) return;
    const { overlay, letGo } = up;
    up = null;
    letGo();
    overlay.remove();
    window.ambientFreeze?.(FREEZE, false);
  }

  function open() {
    if (up) return;
    const overlay = makeEl('div', 'preset-modal-overlay');
    const modal = makeEl('div', 'preset-modal diskw-window');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', t('layout_widget_disk'));
    modal.tabIndex = -1;
    const head = makeEl('div', 'preset-modal-head');
    const shut = makeEl('button', 'preset-modal-close', '✕');
    shut.type = 'button';
    shut.setAttribute('aria-label', t('close'));
    shut.addEventListener('click', close);
    head.append(makeEl('h3', 'preset-modal-title', t('layout_widget_disk')), shut);
    const panel = makeEl('div', 'disk-panel');
    panel.append(makeEl('div', 'disk-widget-mount'));
    modal.append(head, panel);
    overlay.append(modal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.body.append(overlay);
    window.ambientFreeze?.(FREEZE, true);
    up = { overlay, letGo: window.DialogFocus.hold(modal, { onEsc: close }) };
    window.DiskWidget.reload(); // on its first view, with the drive as it is now and not as this page read it when it loaded
  }

  window.DiskWindow = Object.freeze({ open, close });
})();
