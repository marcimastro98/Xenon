'use strict';
// The screens of the story of the year (year-story.js), built once each time it opens: words from the
// app's strings, pictures from assets/year/, numbers and names from year-data.js.
(() => {
  const PICTURES = 'assets/year/';

  function el(tag, cls, ...inside) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.append(...inside);
    return node;
  }

  function picture(name, alt = '') {
    const img = el('img');
    img.src = `${typeof SERVER === 'string' && SERVER ? `${SERVER}/` : ''}${PICTURES}${name}.webp`;
    img.alt = alt;
    img.decoding = 'async';
    img.draggable = false;
    return img;
  }

  const copy = (title, ...lines) => el('div', 'ys-copy', el('h2', '', title), ...lines.map((line) => el('p', '', line)));

  function scene(cls, sheet, ...inside) {
    const node = el('section', `ys-s ${cls}`, ...inside);
    node.dataset.sheet = sheet;
    return node;
  }

  function first(say) {
    const said = el('span', 'ys-said', say('mic_active'));
    const node = scene('ys-first', 'black', copy(say('year_first_h'), say('year_first_p')), el('div', 'ys-stand', el('span', 'ys-seat'), said));
    node.dataset.press = '';
    return { node, heard: (muted) => { said.textContent = say(muted ? 'mic_muted' : 'mic_active'); said.classList.toggle('is-muted', muted); } };
  }

  function may(say) {
    const pan = el('div', 'ys-pan', picture('may', say('year_may_alt')), el('span', 'ys-seat'));
    return scene('ys-may', 'night', copy(say('year_may_h'), say('year_may_p')), el('div', 'ys-shot', pan));
  }

  function grow(say, date) {
    const list = el('ol', 'ys-steps', ...window.YearData.STEPS.map(([version, day, key], i) => {
      const time = el('time', '', date(day));
      time.dateTime = day;
      const li = el('li', '', version, el('div', '', time, el('span', '', say(key))));
      li.style.setProperty('--i', String(i));
      return li;
    }));
    return scene('ys-grow', 'yellow', copy(say('year_grow_h'), say('year_grow_p')), list);
  }

  // A long name may break where it is marked, never in the middle of a word.
  const by = (name) => el('span', 'ys-by', ...name.split('|').flatMap((part, i) => (i ? [document.createElement('wbr'), part] : [part])));

  function made(say) {
    const wall = el('ul', 'ys-tiles', ...window.YearData.MADE.map(([file, shape, item, name], i) => {
      const li = el('li', shape, picture(file, item), by(name));
      li.style.setProperty('--i', String(i));
      return li;
    }));
    return scene('ys-made', 'blue', copy(say('year_made_h'), say('year_made_p')), wall);
  }

  /** The heart, then the names on it: one screen, two steps (data-step). */
  function names(say) {
    const canvas = el('canvas', 'ys-heart');
    canvas.setAttribute('aria-hidden', 'true');
    const press = el('button', 'ys-heart-press');
    press.type = 'button';
    press.setAttribute('aria-label', say('year_heart'));
    const word = el('h2', 'ys-heart-word', say('year_names_h'));
    const list = el('ul', 'ys-names', ...window.YearData.NAMES.map((name, i) => {
      const li = el('li', '', name);
      li.style.setProperty('--i', String(i));
      return li;
    }));
    list.setAttribute('aria-label', say('year_names_list'));
    list.translate = false;
    return { node: scene('ys-thanks', 'black', canvas, press, word, copy(say('year_names_h'), say('year_names_p')), list), list, canvas, press, word };
  }

  /** The crowd, then the own Bit in front of it: one screen, two steps (data-step). */
  function crowd(say, you, off) {
    const canvas = el('canvas', 'ys-crowd');
    canvas.setAttribute('aria-hidden', 'true');
    const number = el('span', 'ys-count');
    const [before, after] = say('year_crowd_h').split('{n}');
    const words = el('div', 'ys-words', el('h2', '', before, number, after), el('p', '', say('year_crowd_p')));
    const figure = el('button', 'ys-you-bit');
    figure.type = 'button';
    figure.setAttribute('aria-label', say('year_you_tap'));
    const room = you
      ? el('div', 'ys-you', figure, copy(you.title, you.line, say('year_you_tap')))
      : el('div', 'ys-you is-none', copy(say('year_none_h'), say(off ? 'year_none_off_p' : 'year_none_p')));
    return { node: scene('ys-crowded', 'black', canvas, words, room), canvas, number, words, room, figure: you ? figure : null };
  }

  window.YearScenes = Object.freeze({ el, scene, copy, first, may, grow, made, names, crowd });
})();
