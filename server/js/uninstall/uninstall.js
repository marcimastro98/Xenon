'use strict';

// Settings → About → Uninstall Xenon, and the window it opens (also from the tray menu on macOS
// and Linux, monitor/reveal.rs). The engine does the removing (server/uninstall/); this page asks what to keep, then
// stays to say how it ended, since the engine that served it is gone by then.
(() => {
  const POLL_MS = 2000;
  // Two misses in a row: one can be a busy engine.
  const GONE_AFTER_MISSES = 2;
  // Long enough to type a password into the system's window (the Linux package).
  const GIVE_UP_MS = 180_000;
  let dialog = null;

  const words = (key, values) => Object.entries(values || {})
    .reduce((text, [name, value]) => text.replace(`{${name}}`, value), t(key));

  function el(tag, className, key) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (key) {
      node.dataset.i18n = key;
      node.textContent = t(key);
    }
    return node;
  }

  function button(className, key, onClick) {
    const node = el('button', className, key);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  async function readInfo() {
    try {
      const res = await fetch(SERVER + '/api/uninstall', { cache: 'no-store' });
      const info = res.ok ? await res.json() : null;
      return info?.ok ? info : null;
    } catch { return null; }
  }

  function close() {
    if (!dialog) return;
    dialog.letGo();
    dialog.overlay.remove();
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('uninstall', false);
    dialog = null;
  }

  function mount() {
    const overlay = el('div', 'preset-modal-overlay');
    const modal = el('div', 'preset-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const title = el('h3', 'preset-modal-title');
    const head = el('div', 'preset-modal-head');
    head.append(title);
    const body = el('div', 'preset-modal-body');
    body.setAttribute('aria-live', 'polite');
    modal.append(head, body);
    overlay.append(modal);
    document.body.append(overlay);
    if (typeof window.ambientFreeze === 'function') window.ambientFreeze('uninstall', true);
    dialog = { overlay, modal, title, body, closable: true, letGo: () => {} };
  }

  // One state of the window: a title, some lines, and the keys under them (the first one focused).
  function show(titleKey, lines, keys, closable) {
    const { modal, title, body } = dialog;
    dialog.closable = closable;
    title.dataset.i18n = titleKey;
    title.textContent = t(titleKey);
    modal.setAttribute('aria-label', title.textContent);
    const row = el('div', 'preset-modal-actions');
    row.append(...keys);
    body.replaceChildren(...lines, ...(keys.length ? [row] : []));
    dialog.letGo();
    modal.tabIndex = -1;
    dialog.letGo = window.DialogFocus.hold(modal, {
      start: keys[0] || modal,
      onEsc: () => { if (dialog.closable) close(); },
    });
  }

  const line = (key, values) => {
    const node = el('p', 'preset-modal-desc');
    node.textContent = words(key, values);
    return node;
  };
  const closeKey = () => button('settings-btn', 'close', close);

  function ask(info) {
    const lines = [line('uninstall_body')];
    if (info.needsPassword) lines.push(line('uninstall_password'));
    show('uninstall_title', lines, [
      // Cancel first: a window that opens on a destructive key is one press from doing it.
      button('settings-btn subtle', 'dlg_cancel', close),
      button('settings-btn primary', 'uninstall_keep', () => run(info, true)),
      button('settings-btn danger', 'uninstall_delete', () => run(info, false)),
    ], true);
  }

  async function engineAnswers() {
    try { return (await fetch(SERVER + '/ping', { cache: 'no-store' })).ok; }
    catch { return false; }
  }

  // Closed, or closed and opened again: a run started from the earlier window says nothing here.
  function watch(mine, info, log) {
    const startedAt = Date.now();
    let misses = 0;
    const poll = async () => {
      misses = (await engineAnswers()) ? 0 : misses + 1;
      const refused = info.needsPassword && !misses && (await readInfo())?.refused;
      if (dialog !== mine) return;
      if (refused) {
        show('settings_uninstall', [line('uninstall_refused')], [closeKey()], true);
        return;
      }
      if (misses >= GONE_AFTER_MISSES) {
        show('uninstall_done_title', [line('uninstall_done')], [], false);
        return;
      }
      if (Date.now() - startedAt > GIVE_UP_MS) {
        const lines = [line('uninstall_still_running'), ...(log ? [line('uninstall_log', { path: log })] : [])];
        show('settings_uninstall', lines, [closeKey()], true);
        return;
      }
      setTimeout(poll, POLL_MS);
    };
    setTimeout(poll, POLL_MS);
  }

  async function run(info, keepData) {
    const mine = dialog;
    const windows = info.platform === 'win32';
    // A system prompt may be waiting, and saying no to it leaves Xenon here: this one can be closed.
    const closable = windows || info.needsPassword;
    show('uninstall_working_title', [line(windows ? 'uninstall_windows' : 'uninstall_working')],
      closable ? [closeKey()] : [], closable);
    let answer = null;
    try {
      const res = await fetch(SERVER + '/api/uninstall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepData }),
      });
      answer = await res.json();
    } catch { /* told below */ }
    if (dialog !== mine) return;
    if (!answer?.ok && answer?.error !== 'already_started') {
      show('settings_uninstall', [line('uninstall_failed')], [closeKey()], true);
      return;
    }
    watch(mine, info, answer.log);
  }

  async function open() {
    if (dialog) return;
    const info = await readInfo();
    if (dialog) return;
    mount();
    if (info?.supported) ask(info);
    else show('settings_uninstall', [line('uninstall_unavailable')], [closeKey()], true);
  }

  // Built here rather than in index.html, which only shrinks. No row where it cannot work: a
  // paired phone, or a copy with no uninstaller.
  async function addRow() {
    const group = document.querySelector('[data-i18n="settings_about_care"]')?.closest('.settings-group');
    if (!group || document.getElementById('settings-uninstall')) return;
    const info = await readInfo();
    if (!info?.supported) return;
    const row = el('div', 'settings-row');
    row.id = 'settings-uninstall';
    const label = el('span', 'settings-label-line');
    label.append(el('span', '', 'settings_uninstall'), el('span', 'settings-hint', 'settings_uninstall_hint'));
    row.append(label, button('settings-btn danger', 'settings_uninstall_btn', open));
    group.append(row);
  }

  window.XenonUninstall = Object.freeze({ open });
  addRow();
  // The tray's way in when the window held no dashboard yet. It only opens the question, once:
  // the word leaves the address, so a reload does not ask again.
  const address = new URL(location.href);
  if (address.searchParams.get('uninstall') === '1') {
    address.searchParams.delete('uninstall');
    history.replaceState(history.state, '', address);
    open();
  }
})();
