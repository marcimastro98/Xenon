'use strict';

// The picture of what this PC can do (js/first-run/gear.js): the inside of a PC behind its glass,
// with the pump, the fans and the lights that were found in it (js/first-run/gear-case.js), drawn
// after the real ones (js/light-fx/pump-art.js, pump-scene.js). The pump shows the real face page (pump-face.html,
// the same one a pump gets), changing by itself; the lights move with the one effect engine
// (js/light-fx/), in the very look the real ones take when tried; the fans turn. Where the only
// lights are on the desk it is a keyboard instead. A part the person switches on lights up brighter. Drawn for the eye alone: the rows
// beside it say the same in words.
(() => {
  const LEDS = Object.freeze({ ring: 24, line: 12 });
  const FAN_TURN_MS = 1400;   // one turn, slow enough to see the blades
  const FLASH_MS = 700;       // how long a part just switched on stays brighter
  // A keyboard's keys, row by row: [width in keys, what is printed on it].
  const KEYS = Object.freeze([
    [...'`1234567890-='].map((c) => [1, c]).concat([[2, '']]),
    [[1.5, ''], ...[...'QWERTYUIOP[]'].map((c) => [1, c]), [1.5, '\\']],
    [[1.8, ''], ...[...'ASDFGHJKL;\''].map((c) => [1, c]), [2.2, '']],
    [[2.3, ''], ...[...'ZXCVBNM,./'].map((c) => [1, c]), [2.7, '']],
    [[1.25, ''], [1.25, ''], [1.25, ''], [6.25, ''], [1.25, ''], [1.25, ''], [1.25, ''], [1.25, '']],
  ]);
  const FACE_MS = 4200;
  // What the pump shows in turn, each with the line under the picture. Load and memory, not
  // temperatures: every PC gives them before anything is set up, so no face says "no reading".
  const FACES = Object.freeze([
    { show: { face: 'picture', items: ['art:orbit'] }, key: 'gear_face_picture', words: 'Your own GIF, a photo or a moving picture' },
    { show: { face: 'sensors', style: 'rings', readings: ['cpu', 'ram'], colors: 'fire', size: 'big' }, key: 'gear_face_sensors', words: 'Temperatures and load while you play' },
    { show: { face: 'picture', items: ['art:tide'] }, key: 'gear_face_picture', words: 'Your own GIF, a photo or a moving picture' },
    { show: { face: 'clock', style: 'digital', seconds: false, date: true, weather: false, colors: 'violet', size: 'big' }, key: 'gear_face_clock', words: 'The time, when nothing is going on' },
  ]);

  const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
  const colours = () => window.XenonGear.LOOK.palette.map(rgb);
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function make(tag, className, ...kids) {
    const n = document.createElement(tag);
    n.className = className;
    n.append(...kids);
    return n;
  }

  // The pump's own page in its screen, over the drawing: drawn at the screen's own pixels and shown
  // smaller, so its words keep their size against the glass (FirstRunGear.css).
  function screenOf(pump, at, side) {
    const round = pump.shape !== 'square';
    const frame = document.createElement('iframe');
    frame.tabIndex = -1;
    frame.title = '';
    frame.src = `${typeof SERVER === 'string' ? SERVER : ''}/pump-face?${new URLSearchParams({ screen: 'first-look', shape: round ? 'round' : 'square', preview: '1' })}`;
    const glass = make('span', 'fg-glass' + (round ? ' is-round' : ''), frame);
    frame.width = String(at.px);
    frame.height = String(at.px);
    for (const [name, value] of Object.entries({ '--x': at.x, '--y': at.y, '--w': at.side })) glass.style.setProperty(name, `${(value / side) * 100}%`);
    return { frame, glass, fit() { glass.style.setProperty('--fit', String(glass.clientWidth / at.px)); } };
  }

  const DIM = 0.68;           // a part not switched on yet
  const RISE_MS = 500;        // and how long it takes to come up
  const dimmer = (c, by) => ({ r: c.r * by, g: c.g * by, b: c.b * by });
  const whiter = (c, by) => ({ r: c.r + (255 - c.r) * by, g: c.g + (255 - c.g) * by, b: c.b + (255 - c.b) * by });

  // What the switches do to the lights drawn: dim until the part is on, up when it is switched on with a
  // flash of white, down when it is switched off. The rings of the fans are lights too; a pump's ring
  // is lit by either.
  function createSwitches(gear) {
    const at = new Map();   // part -> { on, since }
    const level = (id, now) => {
      const is = at.get(id);
      const share = is ? Math.min(1, (now - is.since) / RISE_MS) : 1;
      const up = is?.on ? share : 1 - share;
      return DIM + (1 - DIM) * (is ? up : 0);
    };
    const by = { pump: ['pump', 'lights'], lights: ['lights'], fans: gear.lights ? ['lights'] : ['fans'] };
    return {
      set(id, on) { at.set(id, { on, since: Date.now() }); },
      paint(of, leds, now) {
        const ids = by[of];
        const lit = Math.max(...ids.map((id) => level(id, now)));
        const flash = Math.max(0, ...ids.map((id) => (at.get(id)?.on ? 1 - (now - at.get(id).since) / FLASH_MS : 0)));
        return leds.map((c) => whiter(dimmer(c, lit), flash * 0.45));
      },
    };
  }

  function casePicture(gear) {
    const { SIDE, partsOf } = window.XenonGearCase;
    const { parts, screen } = partsOf(gear);
    const canvas = document.createElement('canvas');
    canvas.className = 'fg-canvas';
    const box = make('div', 'fg-case', canvas);
    const pump = screen ? screenOf(gear.pump, screen, SIDE) : null;
    if (pump) box.append(pump.glass);
    const scene = window.XenonPumpScene.create(canvas);
    const list = colours();
    const { style, speed } = window.XenonGear.LOOK;
    const switches = createSwitches(gear);

    function lightOf(part, i, now) {
      const lit = part.of === 'pump' || (part.of && gear.lights);
      const turn = part.of === 'fans' && !still() ? (now % FAN_TURN_MS) / FAN_TURN_MS * Math.PI * 2 : 0;
      if (!lit) return part.of === 'fans' ? { colours: null, turn } : null;
      const leds = window.LightFx.frame(style, { shape: part.shape, count: LEDS[part.shape], colours: list, speed, phase: i / parts.length, now });
      return { colours: switches.paint(part.of, leds, now), turn };
    }
    const tick = (now) => scene.frame((i) => lightOf(parts[i], i, now));
    let drawn = 0;   // not canvas.width: an untouched canvas already says 300
    // Drawn as sharp as the screen shows it, and again when its box changes.
    const sized = new ResizeObserver(() => {
      const px = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (!px || px === drawn) return;
      pump?.fit();
      drawn = px;
      canvas.width = px;
      canvas.height = px;
      scene.set(parts, px / SIDE);
      window.LightFxPreview.run(canvas, tick);
    });
    sized.observe(canvas);
    return {
      box, pump,
      switched: switches.set,
      stop() { sized.disconnect(); window.LightFxPreview.run(canvas, null); },
    };
  }

  // The lights are all on the desk (a keyboard, a mouse): keys, coloured column by column.
  function deskPicture(gear) {
    const box = make('div', 'fg-keys');
    const rows = KEYS.map((keys) => make('span', 'fg-keyrow', ...keys.map(([wide, print]) => {
      const key = make('i', 'fg-key', print);
      key.style.setProperty('--wide', String(wide));
      return key;
    })));
    box.append(...rows);
    const list = colours();
    const switches = createSwitches(gear);
    window.LightFxPreview?.run(box, (now) => rows.forEach((row, r) => {
      const leds = window.LightFx.frame(window.XenonGear.LOOK.style, { shape: 'line', count: row.children.length, colours: list, speed: window.XenonGear.LOOK.speed, phase: r / 12, now });
      switches.paint('lights', leds, now).forEach((c, i) => { row.children[i].style.setProperty('--key', `rgb(${c.r} ${c.g} ${c.b})`); });
    }));
    return { box, pump: null, switched: switches.set, stop() { window.LightFxPreview?.run(box, null); } };
  }

  /**
   * @param {{ pump: any, lights: any, fans: any }} gear only what is to be shown
   * @param {(key: string, words: string) => string} tr
   * @returns {{ node: HTMLElement, pick: (ids: string[]) => void, stop: () => void }}
   */
  function create(gear, tr) {
    const desk = gear.lights?.place === 'desk' && !gear.pump && !gear.fans;
    const { box, pump, switched, stop } = desk ? deskPicture(gear) : casePicture(gear);
    // Every line is there from the start, one shown: the box never changes height under a finger.
    const lines = [...new Map(FACES.map((f) => [f.key, make('span', 'fg-face', tr(f.key, f.words))]))];
    const caption = make('p', 'fg-caption', make('b', 'fg-face-label', tr('gear_face_label', 'On your pump')), ...lines.map(([, line]) => line));
    const node = make('div', 'fg-pic', box, ...(pump ? [caption] : []));
    node.setAttribute('aria-hidden', 'true');
    let timer = 0;
    let at = 0;
    let picked = [];

    function face() {
      for (const [key, line] of lines) line.classList.toggle('is-on', key === FACES[at].key);
      try { pump.frame.contentWindow.PumpFace.tryFace(FACES[at].show); } catch { /* still loading: said again once it is in */ }
    }
    if (pump) {
      pump.frame.addEventListener('load', () => { face(); pump.glass.classList.add('is-in'); });
      face();
      if (!still()) {
        timer = setInterval(() => {
          if (!node.isConnected) { clearInterval(timer); stop(); return; }   // its card was closed
          at = (at + 1) % FACES.length;
          face();
        }, FACE_MS);
      }
    }
    return {
      node,
      pick(ids) {
        for (const id of window.XenonGear.PARTS) if (ids.includes(id) !== picked.includes(id)) switched(id, ids.includes(id));
        picked = [...ids];
      },
      stop() { clearInterval(timer); stop(); node.remove(); },
    };
  }

  window.XenonGearPicture = { create, FACES };
})();
