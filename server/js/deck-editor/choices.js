// The key editor's plain choices: a few buttons with their name, and one line under them that says in
// everyday words what the chosen one does. Read and set like a <select>, through `.value`.
// And the folded part of a form, for what most people never need. window.DeckEditorChoices.
'use strict';

(() => {
  const t = (k) => (typeof window.t === 'function' ? window.t(k) : k);

  // Small drawings, in the size of js/deck/deck-icons.js.
  const drawn = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  const DRAWINGS = {
    button: drawn('<path d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4Zm0 2a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z"/><circle cx="12" cy="12" r="3"/>'),
    switch: drawn('<path fill-rule="evenodd" d="M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6Zm8 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/>'),
    momentary: drawn('<path d="M11 3h2v7.2l2.6-2.6L17 9l-5 5-5-5 1.4-1.4L11 10.2V3ZM4 16h16v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4Z"/>'),
    cycle: drawn('<rect x="2" y="8" width="6" height="8" rx="1.5"/><rect x="9" y="8" width="6" height="8" rx="1.5" opacity=".5"/><rect x="16" y="8" width="6" height="8" rx="1.5" opacity=".25"/>'),
    slider: drawn('<path d="M11 3h2v6h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3v7h-2v-7H8a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h3V3Z"/>'),
  };

  function text(tag, cls, key) {
    const n = document.createElement(tag);
    n.className = cls;
    n.setAttribute('data-i18n', key);
    n.textContent = t(key);
    return n;
  }

  function face(icon) {
    const box = document.createElement('span');
    box.className = 'deck-ed-choice-ico';
    if (DRAWINGS[icon]) box.innerHTML = DRAWINGS[icon];
    else box.append(window.DeckIcons.el(icon));
    return box;
  }

  /**
   * values: what can be chosen; nameKey(value), aboutKey(value): their words; icon(value): a drawing;
   * onPick(value): after a press that changes the choice. → { el, value }
   */
  function build({ values, value, label, nameKey, aboutKey, icon, onPick }) {
    let now = value;
    const el = document.createElement('div');
    el.className = 'deck-ed-choices';
    const row = document.createElement('div');
    row.className = 'deck-ed-choicerow';
    row.dataset.count = String(values.length);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', t(label));
    const about = aboutKey && text('p', 'deck-ed-hint', aboutKey(now));
    if (about) about.setAttribute('aria-live', 'polite');
    const paint = () => {
      for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.value === now));
      if (!about) return;
      about.setAttribute('data-i18n', aboutKey(now));
      about.textContent = t(aboutKey(now));
    };
    for (const v of values) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'deck-ed-choice'; b.dataset.value = v;
      if (icon) b.append(face(icon(v)));
      b.append(text('span', 'deck-ed-choice-name', nameKey(v)));
      b.addEventListener('click', () => {
        const changed = now !== v;
        now = v; paint();
        if (onPick) onPick(v, changed);
      });
      row.append(b);
    }
    el.append(row);
    if (about) el.append(about);
    paint();
    return { el, get value() { return now; }, set value(v) { if (values.includes(v)) { now = v; paint(); } } };
  }

  /** A folded part: its name, one line on what is inside, and the fields. It starts open when one is in use. */
  function fold(titleKey, hintKey, fields, open) {
    const el = document.createElement('details');
    el.className = 'deck-ed-fold';
    el.open = !!open;
    const head = document.createElement('summary');
    head.append(text('span', 'deck-ed-fold-title', titleKey), text('span', 'deck-ed-fold-hint', hintKey));
    const body = document.createElement('div');
    body.className = 'deck-ed-fold-body';
    body.append(...fields.filter(Boolean));
    el.append(head, body);
    // Nothing inside applies to this key: no empty drawer.
    const sync = () => { el.hidden = [...body.children].every((n) => n.style.display === 'none'); };
    return { el, sync };
  }

  /** Plays what a press looks like on the keys of the preview. */
  function tryPress(root, effect) {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stays = window.Deck.latchClass(effect);
    const cls = stays || (effect === 'glow' ? 'is-running' : '');
    for (const key of root.querySelectorAll('.deck-key')) {
      if (!still) key.animate([{ transform: 'none' }, { transform: 'translateY(2px) scale(.92)', filter: 'brightness(.86)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      if (!cls) continue;
      key.classList.add(cls);
      setTimeout(() => key.classList.remove(cls), stays ? 1800 : 600);
    }
  }

  window.DeckEditorChoices = { build, fold, tryPress };
})();
