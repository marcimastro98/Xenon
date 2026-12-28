// The first two choices of a key's form: how large it is, and what it shows while it is large.
// window.DeckEditorSize.
'use strict';

(() => {
  const t = (k) => (typeof window.t === 'function' ? window.t(k) : k);
  const SVG = 'http://www.w3.org/2000/svg';

  const SIDE = 4;            // the largest key, and the grid every size is drawn on

  // The size drawn on that grid.
  function drawing(w, h) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 34 34');
    svg.setAttribute('aria-hidden', 'true');
    const cell = (x, y, cw, ch, cls) => {
      const r = document.createElementNS(SVG, 'rect');
      for (const [name, value] of [['x', x * 8 + 1.5], ['y', y * 8 + 1.5], ['width', cw * 8 - 1.5], ['height', ch * 8 - 1.5], ['rx', 1.8]]) r.setAttribute(name, value);
      r.setAttribute('class', cls);
      svg.appendChild(r);
    };
    for (let y = 0; y < SIDE; y += 1) for (let x = 0; x < SIDE; x += 1) if (x >= w || y >= h) cell(x, y, 1, 1, 'is-free');
    cell(0, 0, w, h, 'is-key');
    return svg;
  }

  /** key: the key being edited, or null. → { el, read(out), kind(kind), follow(key) } */
  function build(key) {
    const KS = window.DeckKeySize;
    const Cards = window.DeckLiveCardsModel;
    let now = KS.spanOf(key);
    const root = document.createElement('div');
    root.className = 'deck-ed-size';

    const label = (text) => { const s = document.createElement('span'); s.className = 'deck-ed-label'; s.textContent = text; return s; };
    const sizes = document.createElement('div');
    sizes.className = 'deck-ed-sizes';
    sizes.setAttribute('role', 'group');
    sizes.setAttribute('aria-label', t('deck_key_size'));
    // A size drawn by dragging the corner stays among the choices.
    const offered = KS.PRESETS.slice();
    if (!offered.some(([w, h]) => w === now.w && h === now.h)) offered.push([now.w, now.h]);
    for (const [w, h] of offered) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'deck-ed-sizebtn';
      // In words, as the menu of a key says it; a size drawn by hand has only its measure.
      const word = 'deck_size_' + w + 'x' + h;
      const name = document.createElement('span');
      name.textContent = t(word) === word ? `${w} x ${h}` : t(word);
      b.title = `${w} x ${h}`;
      b.append(drawing(w, h), name);
      b.addEventListener('click', () => { now = { w, h }; paint(); });
      b.dataset.size = `${w}x${h}`;
      sizes.appendChild(b);
    }

    const show = document.createElement('label');
    show.className = 'deck-ed-show';
    const select = document.createElement('select');
    select.className = 'deck-ed-input';
    const option = (value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; select.appendChild(o); return o; };
    const auto = option('', '');
    option(Cards.NONE, t('deck_show_none'));
    for (const id of Cards.IDS) option(id, t('deck_show_' + id));
    select.value = key?.show || '';
    show.append(label(t('deck_show')), select);
    const note = document.createElement('p');
    note.className = 'deck-ed-hint';
    note.textContent = t('deck_show_note');
    root.append(label(t('deck_key_size')), sizes, show, note);

    const large = () => now.w > 1 || now.h > 1;
    function paint() {
      for (const b of sizes.children) b.setAttribute('aria-pressed', String(b.dataset.size === `${now.w}x${now.h}`));
      show.hidden = root.dataset.kind !== 'action' || (!large() && !select.value);
      if (show.hidden) note.hidden = true;
    }
    paint();

    return {
      el: root,
      read(out) {
        KS.setSpan(out, now.w, now.h);
        if (out.kind === 'action' && select.value) out.show = select.value;
      },
      kind(kind) { root.dataset.kind = kind; paint(); },
      // "Automatic" says what it is for this key, which changes with what the key does.
      follow(made) {
        const id = Cards.suitedTo(made);
        const card = !!Cards.cardOf(made);
        root.toggleAttribute('data-card', card);   // it has one face: the choice between two is not offered
        note.hidden = show.hidden || !card;
        const text = t('deck_show_auto').replace('{what}', t(id ? 'deck_show_' + id : 'deck_show_none'));
        if (auto.textContent !== text) auto.textContent = text;
      },
    };
  }

  // The mark of the emoji tab, beside the drawn ones of js/deck/deck-icons.js.
  const SMILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16ZM8.6 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm6.8 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM7 13.6a5.3 5.3 0 0 0 10 0Z"/></svg>';

  window.DeckEditorSize = { build, SMILE };
})();
