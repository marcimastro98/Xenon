'use strict';

// The picture of the first question: the person's real screens as they stand on the desk,
// each with what it will show. The screens are laid out live, because they have to fit any
// monitor, a 32:9 Edge and a screen turned on its side included; what they show are real
// pictures of Xenon (tools/first-run-shots), one per shape, and one per starter layout once
// that is being chosen (js/usage-ask/preset-step.js). The words are in js/usage-ask/usage-ask.js
// and the rules in js/first-run/usage-ask-plan.js. A monitor's name comes from the monitor itself, so
// it only ever goes in as text.
(function () {
  const PICTURES = 'assets/first-run/';
  const STARTERS = Object.freeze(['weather', 'media', 'system']);   // as in js/first-run/usage-ask-plan.js
  const EDGE_RATIO = 2.4;
  // The starter layouts with a picture of their own, and at which shapes (tools/first-run-shots).
  // Essentials is the default layout, so the dashboard's own pictures are its. PC monitoring has a
  // second one for a PC with no fans to read (starter-presets.js PICTURES): they are not promised.
  const PRESETS = Object.freeze(['gaming', 'work', 'streaming', 'monitoring', 'cooling', 'coding', 'study', 'music', 'news', 'football', 'home', 'monitoring-weather', 'gaming-media']);
  const PRESET_SHAPES = Object.freeze(['wide', 'edge', 'tall']);
  const WIDGET_PICTURES = Object.freeze(['weather', 'media', 'system', 'tasks', 'calendar', 'timer', 'discord', 'fans', 'lyrics', 'news', 'stocks', 'football']);

  function el(tag, className, ...kids) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    n.append(...kids);
    return n;
  }

  // Under the splash nothing decodes a picture, so it would pop in as the splash lifts.
  function pic(name, className = '') {
    const img = el('img', `ua-pic ${className}`.trim());
    img.decoding = 'sync';
    img.addEventListener('load', () => img.classList.add('is-in'), { once: true });
    img.src = `${PICTURES}${name}.webp`;
    img.alt = '';
    img.draggable = false;
    return img;
  }

  function shapeOf(ratio) {
    if (ratio < 1) return 'tall';
    return ratio >= EDGE_RATIO ? 'edge' : 'wide';
  }

  // The first widgets, top right of the desktop, as the plan places them.
  function widgetPics(names) {
    return names.filter((name) => WIDGET_PICTURES.includes(name)).map((name, i) => {
      const w = pic(`widget-${name}`, 'ua-w');
      w.style.setProperty('--i', String(i));
      return w;
    });
  }

  function widgets() {
    const layer = el('span', 'ua-layer ua-widgets', ...widgetPics(STARTERS));
    layer.dataset.names = STARTERS.join();
    return layer;
  }

  // The dashboard as a starter layout arranges it, at this shape of screen.
  function dashName(preset, shape) {
    return PRESETS.includes(preset) && PRESET_SHAPES.includes(shape) ? `preset-${preset}-${shape}` : `dash-${shape}`;
  }

  // The desktop with a window on it only suits a wide screen: cropped, the window reads as a mistake.
  // A Mac gets its own (menu bar, Dock): a taskbar there says the picture is of another computer.
  // XenonPlatform can arrive after the first drawing, so paint() looks again.
  function deskName(shape) {
    if (shape !== 'wide') return 'desk-plain';
    return window.XenonPlatform === 'darwin' ? 'desk-mac' : 'desk';
  }

  // One layout in small, for the list of them all (js/usage-ask/preset-step.js): its dashboard, or with
  // no dashboard its widgets on the desktop. `made`: the layout as this PC gets it.
  function thumb(made, widgetsOnly) {
    const n = el('span', 'ua-thumb', ...(widgetsOnly
      ? [pic('desk-plain'), el('span', 'ua-thumb-desk', ...widgetPics(made.desk))]
      : [pic(dashName(made.picture, 'wide'))]));
    n.setAttribute('aria-hidden', 'true');
    return n;
  }

  function face(shape) {
    const n = el('span', 'ua-face',
      el('span', 'ua-layer ua-desk', pic(deskName(shape))),
      widgets(),
      el('span', 'ua-layer ua-windowed', el('span', 'ua-window', el('span', 'ua-window-bar'), pic(`dash-${shape}`, 'ua-dash'))),
      el('span', 'ua-layer ua-full', pic(`dash-${shape}`, 'ua-dash')));
    n.setAttribute('aria-hidden', 'true');
    n.dataset.shape = shape;
    return n;
  }

  // ctx: { onTap(id), nameOf(display, list), tapLabel(name) }
  function create(ctx) {
    const map = el('div', 'ua-map');
    const phone = el('div', 'ua-phone-shape', pic('dash-phone'));
    phone.setAttribute('aria-hidden', 'true');
    const node = el('div', 'ua-stage', map, phone);
    let screens = [];

    function screen(display, box, list) {
      const b = el('button', 'ua-screen');
      const name = display.id ? ctx.nameOf(display, list) : '';
      b.type = 'button';
      b.dataset.id = display.id || '';
      b.setAttribute('aria-label', ctx.tapLabel(name));
      ['left', 'top', 'width', 'height'].forEach((side) => { b.style[side] = box[side] + '%'; });
      const chin = el('span', 'ua-chin');
      chin.textContent = name;
      const ratio = box.w / box.h;
      b.style.setProperty('--shape', String(ratio));
      b.append(face(shapeOf(ratio)), chin);
      b.addEventListener('click', () => ctx.onTap(b.dataset.id));
      return b;
    }

    function draw(list) {
      const shape = window.XenonMenuMap.layout(list);
      map.style.setProperty('--ratio', String(shape.ratio));
      screens = shape.screens.map((box, i) => screen(list[i] || {}, box, list));
      map.replaceChildren(...screens);
    }

    // Classes and attributes only: the nodes stay, so the change fades. `chosen`: the screen
    // that holds what a tap places now (the dashboard, or the widgets).
    // `desk`: the widgets the answer brings, when they differ from the three.
    function paint({ shows, chosen, phoneOn, movable, desk = STARTERS }) {
      const names = desk.join();
      screens.forEach((b, i) => {
        const wall = b.querySelector('.ua-desk img');
        const want = `${PICTURES}${deskName(b.querySelector('.ua-face').dataset.shape)}.webp`;
        if (wall && !wall.src.endsWith(want)) wall.src = want;
        const layer = b.querySelector('.ua-widgets');
        if (layer && layer.dataset.names !== names) { layer.replaceChildren(...widgetPics(desk)); layer.dataset.names = names; }
        const here = !!b.dataset.id && b.dataset.id === chosen && (shows[i] === 'dash' || shows[i] === 'widgets');
        b.dataset.show = shows[i] || 'plain';
        b.disabled = !movable || !b.dataset.id;
        b.classList.toggle('is-chosen', here);
        b.setAttribute('aria-pressed', here ? 'true' : 'false');
        if (b.dataset.id) b.setAttribute('aria-label', ctx.tapLabel(b.querySelector('.ua-chin').textContent));
      });
      phone.classList.toggle('is-on', phoneOn === true);
    }

    // A starter layout is being looked at: each screen shows its dashboard and its widgets.
    // The picture in place stays until the new one is decoded, so nothing blinks. `name`: the
    // layout's picture on this PC (resolve().picture).
    function preset(name, desk) {
      screens.forEach((b) => {
        const face = b.querySelector('.ua-face');
        const src = `${PICTURES}${dashName(name, face.dataset.shape)}.webp`;
        face.querySelectorAll('.ua-dash').forEach((img) => { if (!img.src.endsWith(src)) img.src = src; });
        const layer = face.querySelector('.ua-widgets');
        layer.replaceChildren(...widgetPics(desk));
        layer.dataset.names = desk.join();
      });
    }

    return { node, draw, paint, preset };
  }

  window.UsageAskPicture = { create, thumb };
})();
