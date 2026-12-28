// The choices of a Deck's look as small pictures of themselves: real keys and a real body, drawn by the
// same styles as the Deck, each with its name, and one line that says what the chosen one is like.
'use strict';

window.DeckLookCards = ({ el, tr }) => {
  const SAMPLES = [{ glyph: 'mic', accent: '#e5484d', on: true }, { glyph: 'camera', accent: '#4f8cff' }];

  function sampleKey({ glyph, accent, on }) {
    const key = el('span', 'deck-key has-accent' + (on ? ' is-on is-stateful' : ''));
    key.style.setProperty('--key-accent', accent);
    key.style.setProperty('--key-on', accent);
    const face = el('span', 'deck-ico is-builtin');
    if (window.DeckIcons.has(glyph)) face.appendChild(window.DeckIcons.el(glyph));
    key.appendChild(face);
    return key;
  }

  // One small Deck wearing `look`: two keys for what is about the keys, one on its body for a base.
  function picture(look, field) {
    const root = el('span', 'deck-root deck-look-pic');
    root.dataset.capstyle = look.capStyle;
    root.dataset.shape = look.keyShape;
    root.dataset.plate = look.plate;
    root.setAttribute('aria-hidden', 'true');
    const samples = field === 'plate' ? SAMPLES.slice(1) : SAMPLES;
    root.style.setProperty('--deck-cols', String(samples.length));
    root.style.setProperty('--deck-rows', '1');
    const device = el('span', 'deck-device');
    const well = el('span', 'deck-well');
    const grid = el('span', 'deck-grid');
    grid.append(...samples.map(sampleKey));
    well.appendChild(grid);
    device.appendChild(well);
    root.appendChild(device);
    return root;
  }

  /** choice({ title, field, values, name(value), about(value), look(), pick(value), instead(look) }) → its node, with
      redraw(). `instead` gives the line to show when the rest of the look leaves nothing to choose here. */
  function choice({ title, field, values, name, about, look, pick, instead }) {
    const group = el('div', 'deck-look');
    const head = el('div', 'deck-look-title', title);
    head.id = 'deck-look-' + field;
    const cards = el('div', 'deck-look-cards is-' + field);
    cards.setAttribute('role', 'group');
    cards.setAttribute('aria-labelledby', head.id);
    const says = about && el('p', 'deck-look-says');
    const draw = () => {
      const now = look();
      const fixed = instead?.(now) || '';
      cards.hidden = !!fixed;
      for (const card of cards.children) {
        const { value } = card.dataset;
        card.setAttribute('aria-pressed', String(now[field] === value));
        card.firstChild.replaceWith(picture({ ...now, [field]: value }, field));
      }
      if (says) says.textContent = fixed || about(now[field]);
    };
    for (const value of values) {
      const card = el('button', 'deck-look-card');
      card.type = 'button';
      card.dataset.value = value;
      card.append(el('span'), el('span', 'deck-look-name', name(value)));
      card.addEventListener('click', () => { if (look()[field] !== value) pick(value); });
      cards.appendChild(card);
    }
    draw();
    group.append(head, cards);
    if (says) group.appendChild(says);
    group.redraw = draw;
    return group;
  }

  /** The three choices of the window, each redrawn when one of them changes. `save(patch)` keeps a choice. */
  function build(look, save) {
    const M = window.DeckModel;
    const groups = [
      ['capStyle', 'deck_capstyle', M.CAP_STYLES, true],
      ['keyShape', 'deck_shape', M.KEY_SHAPES, false],
      ['plate', 'deck_plate', M.PLATE_STYLES, true],
    ].map(([field, word, values, told]) => choice({
      title: tr(word, ''), field, values, look,
      name: (value) => tr(`${word}_${value}`, value),
      about: told && ((value) => tr(`${word}_${value}_is`, '')),
      instead: (now) => (field === 'plate' && now.capStyle === 'vivid' ? tr('deck_plate_comic', '') : ''),
      pick: (value) => { save({ [field]: value }); for (const each of groups) each.redraw(); },
    }));
    return groups;
  }

  return { build };
};
