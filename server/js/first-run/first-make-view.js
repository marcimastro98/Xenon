'use strict';

// The window of "make your own widget" (js/first-run/first-make.js), as it stands before a way fills it:
// its title, one tab for each way, the place where that way works, and under it what it takes and the keys.
(() => {
  const button = (className, words, press) => {
    const b = Object.assign(makeEl('button', className, words), { type: 'button' });
    b.addEventListener('click', press);
    return b;
  };

  // One radio button for each way, drawn as a row of tabs: the arrows go through them by themselves.
  function tabs(ways, pick) {
    const row = makeEl('fieldset', 'fm-tabs');
    row.append(makeEl('legend', '', t('fm_title')));
    for (const way of ways) {
      const { name } = window.FirstMakeKit.WAYS[way];
      const one = makeEl('label', 'fm-tab');
      const input = Object.assign(makeEl('input'), { type: 'radio', name: 'fm-way', value: way });
      input.addEventListener('change', () => pick(way));
      one.append(input, makeEl('span', '', name || t('fm_code')));
      row.append(one);
    }
    return row;
  }

  /** @param {{ ways: string[], pick: (way: string) => void, leave: () => void }} how */
  function build({ ways, pick, leave: onLeave }) {
    const root = makeEl('div', 'sp-overlay ua-overlay fm-overlay');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'fm-title');
    const box = makeEl('div', 'ua-right fm-box');
    const head = makeEl('div', 'fm-head');
    const words = makeEl('div', 'ua-titles');
    words.append(Object.assign(makeEl('h2', '', t('fm_title')), { id: 'fm-title' }), makeEl('p', 'fm-line', t('fm_sub')));
    const leave = button('fm-leave', t('bm_not_now'), onLeave);
    head.append(words, leave);
    const row = tabs(ways, pick);
    const body = makeEl('div', 'fm-body');
    const note = makeEl('p', 'fm-note');
    const said = makeEl('p', 'fm-said');
    said.setAttribute('role', 'status');
    const acts = makeEl('div', 'ua-acts');
    const end = makeEl('div', 'fm-foot');
    end.append(note, said, acts);
    box.append(head, row, body, end);
    root.append(box);
    return { root, body, note, said, acts, leave, first: row.querySelector('input') };
  }

  window.FirstMakeView = Object.freeze({ build });
})();
