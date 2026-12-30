'use strict';

// What the person changes on the widget of js/first-run/first-make.js: its words, its day, its color. Each
// field says at once what it holds, and what makes no sense (no words, a day already gone) goes back to the
// last good one as the field is left.
(() => {
  function field(words, control) {
    const box = makeEl('label', 'fm-field');
    box.append(makeEl('span', '', words), control);
    return box;
  }
  const input = (props) => Object.assign(makeEl('input', 'fm-input'), props);

  const FIELDS = {
    words(about, value, change) {
      let good = value;   // as they were when the field was last left
      const box = input({ type: 'text', maxLength: window.FirstMakeKit.WORDS_MAX, value, autocomplete: 'off', spellcheck: false });
      box.addEventListener('input', () => change('words', box.value));
      box.addEventListener('focus', () => box.select());
      box.addEventListener('change', () => {
        if (box.value.trim()) { good = box.value; return; }
        box.value = good;
        change('words', good);
      });
      return field(t(about.ask), box);
    },
    day(_about, value, change) {
      let good = value;
      const box = input({ type: 'date', value, min: window.FirstMakeKit.dayOf(new Date()) });
      box.addEventListener('input', () => {
        if (box.value < box.min) return;   // an empty one too
        good = box.value;
        change('day', good);
      });
      box.addEventListener('blur', () => { box.value = good; });
      return field(t('fm_f_day'), box);
    },
    color(_about, value, change) {
      const box = makeEl('fieldset', 'fm-field fm-colors');
      box.append(makeEl('legend', '', t('fm_f_color')));
      for (const { color, name } of window.FirstMakeKit.COLORS) {
        const one = makeEl('label', 'fm-color');
        one.style.setProperty('--c', color);
        const dot = Object.assign(makeEl('input'), { type: 'radio', name: 'fm-color', value: color, checked: color === value });
        dot.setAttribute('aria-label', t(name));
        dot.addEventListener('change', () => change('color', color));
        one.append(dot);
        box.append(one);
      }
      return box;
    },
  };

  /** The fields of one kind (FirstMakeKit.KINDS), as they stand; `change(id, value)` hears each one. */
  const build = (about, values, change) => about.fields.map((id) => FIELDS[id](about, values[id], change));

  window.FirstMakeFields = Object.freeze({ build });
})();
