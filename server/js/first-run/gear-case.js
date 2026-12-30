'use strict';

// What stands where inside the PC of js/first-run/gear-picture.js: the parts of
// js/light-fx/pump-art.js placed in a square of SIDE units, for the hardware that was found. The
// board, the memory and the graphics card are there in every PC, so they are drawn unlit when
// Xenon found no lights; a pump and the fans only when found.
(() => {
  const SIDE = 1000;
  const FANS_MAX = 3;
  // Each pump's cap: its half width beside a fan of 120 mm, its screen's half side for a cap of half 1,
  // and the pixels its screen has, which its page is drawn at.
  const HEADS = Object.freeze({
    corsairLink: { half: 100, screen: 0.785, px: 480 },
    krakenElite: { half: 122, screen: 0.8, px: 640 },
    krakenPlus: { half: 97, screen: 0.4, px: 240 },
  });

  const headOf = (pump) => (pump.brand !== 'nzxt' ? 'corsairLink' : pump.shape === 'square' ? 'krakenPlus' : 'krakenElite');

  function rect(ctx, paint, x, y, w, h, corner = 6) {
    ctx.fillStyle = paint;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, corner);
    ctx.fill();
  }
  function shade(ctx, y, h, ...colours) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    colours.forEach((c, i) => { g.addColorStop(i / (colours.length - 1), c); });
    return g;
  }

  // The board behind everything: its sheet, the finned heatsinks beside the processor, the round
  // capacitors and the slots. Barely lighter than the case, as behind glass.
  const board = {
    body(ctx, b) {
      rect(ctx, shade(ctx, 36, 928, '#1b1e24', '#101217'), 36, 36, SIDE - 72, SIDE - 72, 14);
      for (const [x, y, w, h] of b.fins) {
        rect(ctx, shade(ctx, y, h, '#383c45', '#22252b'), x, y, w, h);
        const upright = h > w;
        const n = Math.floor((upright ? w : h) / 15);
        for (let i = 1; i < n; i++) rect(ctx, 'rgba(0,0,0,.5)', upright ? x + i * 15 : x + 6, upright ? y + 6 : y + i * 15, upright ? 5 : w - 12, upright ? h - 12 : 5, 2);
      }
      for (const [x, y, n, across] of b.caps) {
        for (let i = 0; i < n; i++) {
          const cx = x + (across ? i * 27 : 0);
          const cy = y + (across ? 0 : i * 27);
          ctx.fillStyle = '#07080a'; ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = shade(ctx, cy - 9, 18, '#7d828d', '#3c3f47'); ctx.beginPath(); ctx.arc(cx, cy, 8.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      for (const y of b.slots) rect(ctx, '#2c3037', b.card.x + 30, y, b.card.w * 0.62, 13, 3);
    },
  };
  // The graphics card, seen from its long edge.
  const card = {
    body(ctx, c) {
      rect(ctx, 'rgba(0,0,0,.6)', c.x - 6, c.y + 8, c.w + 12, c.h, 16);
      rect(ctx, shade(ctx, c.y, c.h, '#3a3d44', '#1f2126', '#131418'), c.x, c.y, c.w, c.h, 12);
      rect(ctx, 'rgba(255,255,255,.1)', c.x + 10, c.y + 2, c.w - 20, 1.5, 1);
    },
  };

  const cardAt = (x, y, w, h) => ({ card: { x, y, w, h }, strip: { x0: x + 46, x1: x + w - 46, y: y + h / 2, w: 13 } });
  const sticks = (xs, top, bottom, w = 11) => xs.map((x) => ({ x, top, bottom, w }));

  // Everything is to one scale, a fan of 120 mm the measure; a pump's cap a tenth larger, for its screen
  // to be read. With no fans in the picture the rest comes nearer, ALONE times.
  const FAN = 145;
  const ALONE = 1.45;
  const TUBE = 32;

  // Where the fans stand: a radiator across the top beside a pump, the front of the case without one.
  function fansAt(count, pump) {
    const n = Math.min(FANS_MAX, count);
    return Array.from({ length: n }, (_, i) => {
      const off = (i - (n - 1) / 2) * FAN * 2;
      return pump ? { x: 500 + off, y: 205, r: FAN } : { x: 925 - FAN, y: 500 + off, r: FAN };
    });
  }

  // The two tubes from a cap's right side up to `top`, side by side.
  const tubesUp = (head, x, top, apart = 60) => [[-0.34, 0], [0.34, apart]].map(([side, right]) => {
    const from = [head.x + head.half * 1.17, head.y + head.half * side];
    return [from, [x + right, from[1]], [x + right, from[1] - (from[1] - top) * 0.35], [x + right, top]];
  });

  function layout(gear, half) {
    if (gear.pump && gear.fans) {
      const head = { x: 330, y: 595, half };
      return {
        head, tube: TUBE, tubes: tubesUp(head, 592, 325), ram: sticks([778, 811, 844, 877], 425, 750), ...cardAt(80, 836, 760, 92),
        fins: [[90, 385, 62, 370], [196, 372, 330, 34]], caps: [], slots: [796],
      };
    }
    if (gear.pump) {
      const head = { x: 385, y: 475, half: half * ALONE };
      return {
        head, tube: TUBE * ALONE, tubes: tubesUp(head, 660, -40, 86), ram: sticks([826, 870, 914], 170, 636, 15), ...cardAt(80, 790, 840, 104),
        fins: [[90, 90, 62, 600], [196, 90, 400, 90]], caps: [[212, 214, 14, true]], slots: [738],
      };
    }
    if (gear.fans) {
      return {
        ram: sticks([420, 456, 492, 528], 150, 520, 12), ...cardAt(80, 640, 500, 96),
        fins: [[90, 150, 90, 370], [90, 806, 500, 90]], caps: [[215, 170, 13, false]], slots: [596, 768],
      };
    }
    return {
      ram: sticks([690, 738, 786, 834], 130, 596, 15), ...cardAt(80, 700, 840, 110),
      fins: [[90, 130, 70, 466], [300, 220, 270, 270]], caps: [[212, 150, 16, false]], slots: [650, 850],
    };
  }

  // The parts to draw, back to front, each named by what it belongs to ('pump', 'lights', 'fans' or
  // ''), and where the pump's screen is.
  function partsOf(gear) {
    const Art = window.XenonPumpArt;
    const kind = gear.pump ? headOf(gear.pump) : '';
    const at = layout(gear, HEADS[kind]?.half);
    const head = kind ? { ...at.head, screen: at.head.half * HEADS[kind].screen } : null;
    const fans = gear.fans ? fansAt(gear.fans.count, !!head) : [];
    return {
      parts: [
        { art: board, spec: at, of: '' },
        ...at.ram.map((spec) => ({ art: Art.ram, spec, of: 'lights', shape: 'line' })),
        { art: card, spec: at.card, of: '' },
        { art: Art.strip, spec: at.strip, of: 'lights', shape: 'line' },
        ...(head ? at.tubes.map((points) => ({ art: Art.tube, spec: { points, w: at.tube }, of: '' })) : []),
        ...fans.map((spec) => ({ art: Art.fan, spec, of: 'fans', shape: 'ring' })),
        ...(head ? [{ art: Art[kind], spec: head, of: 'pump', shape: 'ring' }] : []),
      ],
      screen: head && { x: head.x, y: head.y, side: head.screen * 2, px: HEADS[kind].px },
    };
  }

  const pixelsOf = (pump) => HEADS[headOf(pump)].px;

  window.XenonGearCase = { SIDE, FANS_MAX, partsOf, headOf, pixelsOf };
})();
