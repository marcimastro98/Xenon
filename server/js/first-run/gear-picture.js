'use strict';

// The picture of what this PC can do (js/first-run/gear.js): the inside of a PC behind its glass,
// with the pump, the fans and the lights that were found in it (js/first-run/gear-case.js), drawn
// after the real ones (js/light-fx/pump-art.js, pump-scene.js). The pump shows the real face page (pump-face.html,
// the same one a pump gets) with the face picked for it; the lights move with the one effect engine
// (js/light-fx/), in the look picked for them, the one the real ones take when tried; the fans turn. Where the only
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
  const rgb = (hex) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
  const colours = () => window.XenonGear.choice('lights').palette.map(rgb);
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function make(tag, className, ...kids) {
    const n = document.createElement(tag);
    n.className = className;
    n.append(...kids);
    return n;
  }

  // The pump's own page in a screen of its shape: drawn at the screen's own pixels and shown smaller, so
  // its words keep their size against the glass (FirstRunGear.css). It follows what is picked (gear.js).
  function glassOf(pump, px) {
    const round = pump.shape !== 'square';
    const frame = document.createElement('iframe');
    frame.tabIndex = -1;
    frame.title = '';
    frame.src = `${typeof SERVER === 'string' ? SERVER : ''}/pump-face?${new URLSearchParams({ screen: 'first-look', shape: round ? 'round' : 'square', preview: '1' })}`;
    frame.width = String(px);
    frame.height = String(px);
    const glass = make('span', 'fg-glass' + (round ? ' is-round' : ''), frame);
    glass.setAttribute('aria-hidden', 'true');
    const dress = () => { try { frame.contentWindow.PumpFace.tryFace(window.XenonGear.choice('pump')); } catch { /* still loading: said again once it is in */ } };
    frame.addEventListener('load', () => { dress(); glass.classList.add('is-in'); });
    new ResizeObserver(() => { if (glass.clientWidth) glass.style.setProperty('--fit', String(glass.clientWidth / px)); }).observe(glass);
    return { glass, dress };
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
    const pump = screen ? glassOf(gear.pump, screen.px) : null;
    if (pump) {
      for (const [name, value] of Object.entries({ '--x': screen.x, '--y': screen.y, '--w': screen.side })) pump.glass.style.setProperty(name, `${(value / SIDE) * 100}%`);
      box.append(pump.glass);
    }
    const scene = window.XenonPumpScene.create(canvas);
    const switches = createSwitches(gear);

    function lightOf(part, i, now) {
      const lit = part.of === 'pump' || (part.of && gear.lights);
      const turn = part.of === 'fans' && !still() ? (now % FAN_TURN_MS) / FAN_TURN_MS * Math.PI * 2 : 0;
      if (!lit) return part.of === 'fans' ? { colours: null, turn } : null;
      const look = window.XenonGear.choice('lights');
      const leds = window.LightFx.frame(look.style, { shape: part.shape, count: LEDS[part.shape], colours: colours(), speed: look.speed, phase: i / parts.length, now });
      return { colours: switches.paint(part.of, leds, now), turn };
    }
    const tick = (now) => scene.frame((i) => lightOf(parts[i], i, now));
    let drawn = 0;   // not canvas.width: an untouched canvas already says 300
    // Drawn as sharp as the screen shows it, and again when its box changes.
    const sized = new ResizeObserver(() => {
      const px = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      if (!px || px === drawn) return;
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
    const switches = createSwitches(gear);
    window.LightFxPreview?.run(box, (now) => rows.forEach((row, r) => {
      const look = window.XenonGear.choice('lights');
      const leds = window.LightFx.frame(look.style, { shape: 'line', count: row.children.length, colours: colours(), speed: look.speed, phase: r / 12, now });
      switches.paint('lights', leds, now).forEach((c, i) => { row.children[i].style.setProperty('--key', `rgb(${c.r} ${c.g} ${c.b})`); });
    }));
    return { box, pump: null, switched: switches.set, stop() { window.LightFxPreview?.run(box, null); } };
  }

  /**
   * @param {{ pump: any, lights: any, fans: any }} gear only what is to be shown
   * @returns {{ node: HTMLElement, pick: (ids: string[]) => void, stop: () => void }}
   */
  function create(gear) {
    const desk = gear.lights?.place === 'desk' && !gear.pump && !gear.fans;
    const { box, pump, switched, stop } = desk ? deskPicture(gear) : casePicture(gear);
    const node = make('div', 'fg-pic', box);
    node.setAttribute('aria-hidden', 'true');
    let picked = [];
    return {
      node,
      // Called at every change of the switches and of what was picked (js/first-run/gear-rows.js).
      pick(ids) {
        for (const id of window.XenonGear.PARTS) if (ids.includes(id) !== picked.includes(id)) switched(id, ids.includes(id));
        picked = [...ids];
        pump?.dress();
      },
      stop() { stop(); node.remove(); },
    };
  }

  window.XenonGearPicture = { create, glassOf };
})();
