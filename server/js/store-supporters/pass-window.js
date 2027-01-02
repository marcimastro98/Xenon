'use strict';
// The one window of the supporter pass: the free week, joining, the end of the week and the thank-you
// all open in it. On top the screen with what the pass opens (pass-show.js), under it the words and
// the ticket (supporter-pass.js) with the Bit standing over the screen. What has to be written or
// waited for (an email, a code) is a step: the same window, narrow, with nothing to look at but that.
// Everything shown is built with textContent.
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const NS = 'http://www.w3.org/2000/svg';
  const LYRICS = 'feature-lyrics';
  const t = (key) => window.t(key);
  let seq = 0;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.append(text);
    return node;
  }
  function button(cls, label, onClick) {
    const b = el('button', cls, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  /** A way on beside the ticket, in words: a code, not now. */
  const quiet = (label, onClick) => button('pwin-quiet', label, onClick);

  function closeKey(onClick) {
    const shut = button('support-sheet-close', null, onClick);
    shut.setAttribute('aria-label', t('close'));
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of [['viewBox', '0 0 24 24'], ['aria-hidden', 'true'], ['class', 'support-sheet-x']]) svg.setAttribute(k, v);
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
    svg.append(path);
    shut.append(svg);
    return shut;
  }

  /**
   * Opens the window. `o`: { cls, source, show (what PassShow.make takes), onClose }.
   * Returns { overlay, sheet, show, signal, view, step, close }:
   *   view({ title, words, ticket, pick, more })  the screen over the words, the ticket with what is picked under it, and the quiet ways on
   *   step(title, nodes)                    one thing to do, without the screen
   */
  function open(o) {
    const life = new AbortController();
    const overlay = el('div', `support-sheet-overlay ${o.cls}-overlay`);
    const sheet = el('section', `support-sheet ${o.cls}`);
    const title = el('h2', 'support-sheet-title');
    title.id = `pass-window-${++seq}`;
    for (const [k, v] of [['role', 'dialog'], ['aria-modal', 'true'], ['aria-labelledby', title.id]]) sheet.setAttribute(k, v);
    sheet.tabIndex = -1;
    sheet.dataset.source = o.source;
    const words = el('div', 'pwin-words');
    const key = el('div', 'pwin-key');
    const pick = el('div', 'pwin-pick');
    const more = el('div', 'pwin-more');
    const foot = el('div', 'pwin-foot');
    const side = el('div', 'pwin-side');
    side.append(key, pick);
    foot.append(title, words, side, more);
    const win = { overlay, sheet, signal: life.signal, onPick: null };
    win.show = window.PassShow.make({
      source: o.source, ...o.show,
      onPick(row, first) {
        if (!first && key.firstChild) window.SupporterPass.play(key.firstChild, 'hop');
        win.onPick?.(row);
      },
    });
    const shut = closeKey(() => win.close());
    sheet.append(win.show.root, foot, shut);
    overlay.append(sheet);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) win.close(); });
    document.body.append(overlay);
    const token = title.id;
    window.ambientFreeze?.(token, true);
    const letGo = window.DialogFocus.hold(sheet, { start: shut, onEsc: () => win.close() });

    win.view = (v) => {
      sheet.classList.remove('is-step');
      win.onPick = null;
      title.textContent = v.title;
      words.replaceChildren(...v.words);
      key.replaceChildren(...(v.ticket ? [v.ticket] : []));
      pick.replaceChildren(...(v.pick || []));
      more.replaceChildren(...(v.more || []));
    };
    win.step = (text, nodes) => {
      sheet.classList.add('is-step');
      win.onPick = null;
      title.textContent = text;
      words.replaceChildren(...nodes);
      key.replaceChildren();
      pick.replaceChildren();
      more.replaceChildren();
      sheet.scrollTop = 0;
    };
    win.close = () => {
      if (life.signal.aborted) return;
      life.abort();
      letGo();
      overlay.remove();
      window.ambientFreeze?.(token, false);
      o.onClose?.();
    };
    return win;
  }

  // ── Putting a pack on the screen ───────────────────────────────────
  const onDashboard = () => typeof getDashboardLayout === 'function' && !!window.DashboardGrid && !!window.DashboardPager;
  function placeLyrics() {
    const layout = getDashboardLayout();
    const there = layout.widgets.lyrics?.visible || (layout.copies || []).some((c) => c.widget === 'lyrics');
    return !!there || !!window.DashboardGrid.addWidgetToPage('lyrics', window.DashboardPager.getCurrentPage());
  }

  /**
   * The window as a choice: each pack of its screen can be put on this PC, one after the other.
   * `v`: { title, lead, ticket, verb } with `verb` the key's words, '{name}' in them. A pack goes
   * through its usual review (what it may do is asked there), then it says it is on.
   */
  function choose(win, v) {
    const on = new Set();
    const go = button('support-sheet-go spass-key', null, () => add(win.show.picked()));
    const paint = (row) => {
      const name = window.PassShow.nameOf(row);
      go.hidden = row.id === LYRICS && !onDashboard();
      go.disabled = on.has(row.id);
      go.textContent = t(on.has(row.id) ? 'pass_added_name' : v.verb).replace('{name}', () => name);
    };
    const added = (id) => {
      if (on.has(id)) return;
      on.add(id);
      win.show.mark(id, t('pass_added'));
      paint(win.show.picked());
      window.SupporterPass.play(v.ticket, 'leap');
    };
    async function add(row) {
      go.disabled = true;
      const done = row.id === LYRICS ? placeLyrics() : await window.CommunityGallery.addEntry(row.id) === 'current';
      if (done) added(row.id);
      else paint(win.show.picked());
    }
    window.addEventListener('xenon-content-installed', (e) => { if (e.detail?.sourceId) added(e.detail.sourceId); }, { signal: win.signal });
    win.overlay.classList.add('is-choosing'); // the review of a pack opens over this window
    win.view({ title: v.title, words: [el('p', 'support-sheet-lead', v.lead), go], ticket: v.ticket, more: v.more });
    win.onPick = paint;
    paint(win.show.picked());
    go.focus({ focusVisible: false });
  }

  window.PassWindow = Object.freeze({ open, choose, quiet });
})();
