// docs/bit-square/buildings.js: what is built on the square: the houses, each in the colours of a Bit,
// the stage, the cocoa stand, the station and its platform.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { GY, STAGE, STATION, CLOCK } = S.land;
  const { R, rng, mix, disc, sign, snowOn, piece } = S.pixels;
  const { palette } = globalThis.Xenon.bitGenome;

  function house({ x, w, floors, owner, seed }) {
    const base = GY + 3,
      wall = 8 + floors * 19,
      rise = Math.round(w * 0.42),
      top = base - wall - rise,
      cx = x + w / 2,
      r = rng(seed);
    const pal = palette(owner),
      roof = mix(pal.body, '#6a4a72', 0.24),
      dark = mix(pal.shadow, '#4a2742', 0.3),
      wood = ['#c39a72', '#b98d86', '#a99a8c', '#c7a06a'][seed % 4],
      plank = mix(wood, '#4a2742', 0.22);
    const door = x + (seed % 2 ? 9 : w - 21),
      chimney = seed % 2 ? x + w - 14 : x + 8;
    const panes = [];
    for (let f = 0; f < floors; f++)
      for (let px = x + 8; px < x + w - 14; px += 16) if (f || Math.abs(px + 4 - door - 6) > 12) panes.push([px + 1, base - 19 - f * 19 - 2]);
    return {
      smoke: [chimney + 3, top + 2],
      door: [door + 6, 5],
      ...piece({
        x: x - 6,
        y: top - 12,
        w: w + 12,
        h: base - top + 14,
        draw(g) {
          R(g, chimney, top + 2, 7, rise, '#8c6f78');
          R(g, chimney + 5, top + 2, 2, rise, '#6f5560');
          R(g, chimney - 1, top, 9, 3, '#6f5560');
          snowOn(g, chimney - 1, top, 9);
          R(g, x, base - wall, w, wall, wood);
          for (let y = base - wall + 5; y < base; y += 6) R(g, x, y, w, 1, plank);
          R(g, x, base - wall, 2, wall, plank);
          R(g, x + w - 3, base - wall, 3, wall, plank);
          for (let i = 0; i < rise; i++) {
            const hw = Math.round(4 + (i / rise) * (w / 2 + 1)),
              y = top + i;
            R(g, cx - hw, y, hw * 2, 1, i % 5 === 4 ? dark : roof);
            R(g, cx + Math.round(hw * 0.3), y, Math.round(hw * 0.7), 1, i % 5 === 4 ? mix(dark, '#2a1430', 0.2) : mix(roof, dark, 0.45));
          }
          R(g, cx - w / 2 - 5, base - wall, w + 10, 2, dark);
          for (let i = 0; i < rise; i++) {
            const hw = Math.round(4 + (i / rise) * (w / 2 + 1));
            if (i < rise * 0.45) R(g, cx - hw, top + i - 1, hw * 2 - Math.round(r() * 3), 1, '#ffffff');
            else {
              const lip = 4 + Math.round(r() * 5);
              R(g, cx - hw, top + i - 1, lip, 1, '#ffffff');
              R(g, cx + hw - lip + 2, top + i - 1, lip - 2, 1, '#dceaf5');
            }
          }
          R(g, door - 1, base - 19, 14, 19, '#5a3b2c');
          R(g, door, base - 18, 12, 18, '#8a5a3c');
          R(g, door + 5, base - 18, 1, 18, '#6f452d');
          R(g, door + 9, base - 10, 1, 2, '#ffd75e');
          R(g, door - 2, base - 1, 16, 2, '#cfe3f1');
          for (const [px, py] of panes) {
            R(g, px - 1, py - 1, 12, 13, '#fff3e2');
            R(g, px, py, 10, 11, '#6f93a8');
            R(g, px, py, 10, 4, '#a9cfe0');
            R(g, px + 4, py, 1, 11, '#fff3e2');
            R(g, px, py + 5, 10, 1, '#fff3e2');
            snowOn(g, px - 1, py + 13, 12);
          }
        },
        lights(g) {
          for (const [i, [px, py]] of panes.entries())
            if ((i + seed) % 4) {
              R(g, px, py, 10, 11, '#ffcf70');
              R(g, px, py, 10, 3, '#ffe7a6');
              R(g, px + 4, py, 1, 11, '#9a7a5a');
              R(g, px, py + 5, 10, 1, '#9a7a5a');
            }
          R(g, door + 9, base - 10, 1, 2, '#ffe7a6');
        },
      }),
    };
  }
  const HOUSES = [
    { x: 446, w: 46, floors: 1, owner: 'coral-vivid' },
    { x: 505, w: 40, floors: 2, owner: 'sky-pastel' },
    { x: 556, w: 52, floors: 1, owner: 'lemon-pastel' },
    { x: 620, w: 44, floors: 2, owner: 'mint-pastel' },
    { x: 676, w: 48, floors: 1, owner: 'rose-pastel' },
    { x: 736, w: 42, floors: 2, owner: 'violet-pastel' },
  ];

  function stage() {
    const { x: cx, half, high, y } = STAGE,
      front = GY + y + 5,
      top = front - high,
      L = cx - half,
      wide = half * 2;
    return piece({
      x: L - 30,
      y: GY - 106,
      w: wide + 60,
      h: 130,
      draw(g) {
        R(g, cx - 64, GY - 80, 128, top - GY + 80, '#b5304b');
        for (let x = cx - 64; x < cx + 64; x += 9) {
          R(g, x, GY - 80, 3, top - GY + 80, '#8f2140');
          R(g, x + 5, GY - 80, 1, top - GY + 80, '#cc4a5f');
        }
        for (let x = cx - 64; x < cx + 64; x += 16) {
          R(g, x, GY - 80, 16, 5, '#7a1b37');
          R(g, x + 2, GY - 75, 12, 2, '#7a1b37');
          R(g, x + 5, GY - 73, 6, 1, '#7a1b37');
        }
        for (const x of [L, L + wide - 9]) {
          R(g, x, GY - 84, 9, top - GY + 84, '#98a5bb');
          R(g, x + 2, GY - 84, 5, top - GY + 84, '#6d7a94');
          for (let yy = GY - 82; yy < top - 6; yy += 8) for (let i = 0; i < 5; i++) R(g, x + 2 + i, yy + i, 1, 2, '#c4cede');
        }
        R(g, L, GY - 86, wide, 8, '#98a5bb');
        R(g, L, GY - 84, wide, 4, '#6d7a94');
        for (let x = L + 2; x < L + wide - 6; x += 8) for (let i = 0; i < 4; i++) R(g, x + i, GY - 84 + i, 2, 1, '#c4cede');
        snowOn(g, L, GY - 86, wide);
        for (let i = 0; i < 6; i++) {
          R(g, cx - 55 + i * 21, GY - 78, 7, 5, '#2a2238');
          R(g, cx - 54 + i * 21, GY - 73, 5, 2, '#ffe99a');
        }
        R(g, L - 4, top, wide + 8, 4, '#d49a5c');
        R(g, L - 4, top, wide + 8, 1, '#eebd84');
        for (let x = L; x < L + wide; x += 13) R(g, x, top + 1, 1, 3, '#a8743a');
        R(g, L - 4, top + 4, wide + 8, high - 4, '#5b2a63');
        for (let x = L; x < L + wide - 4; x += 12) {
          R(g, x, top + 8, 8, high - 11, '#6f3a78');
          R(g, x, top + 8, 8, 1, '#8a4f94');
        }
        for (let i = 0; i < 5; i++) {
          R(g, L - 24 + i * 4, front - 4 - i * 4, 26 - i * 4, 4 + i * 4, i % 2 ? '#c98a52' : '#b97c46');
          R(g, L - 24 + i * 4, front - 4 - i * 4, 5, 1, '#eebd84');
        }
        for (const x of [L + 6, L + wide - 24]) {
          R(g, x, top - 40, 18, 40, '#221a30');
          R(g, x, top - 40, 18, 1, '#544a6b');
          disc(g, x + 9, top - 30, 5, '#544a6b');
          disc(g, x + 9, top - 30, 2, '#221a30');
          disc(g, x + 9, top - 13, 7, '#544a6b');
          disc(g, x + 9, top - 13, 3, '#221a30');
        }
        const [sx, sw] = sign(g, cx, GY - 98, 'music');
        snowOn(g, sx + 1, GY - 98, sw - 2);
        R(g, cx - 12, GY - 87, 2, 3, '#5e6b84');
        R(g, cx + 10, GY - 87, 2, 3, '#5e6b84');
      },
      lights(g) {
        sign(g, cx, GY - 98, 'music');
        for (let i = 0; i < 6; i++) R(g, cx - 54 + i * 21, GY - 73, 5, 2, '#fff6cf');
      },
    });
  }
  function kiosk() {
    const x = 1140,
      w = 66,
      base = GY + 6;
    return piece({
      x: x - 8,
      y: base - 72,
      w: w + 16,
      h: 76,
      depth: 6,
      draw(g) {
        R(g, x, base - 44, w, 44, '#7a4a3a');
        R(g, x + 3, base - 40, w - 6, 20, '#3b2230');
        for (let i = 0; i < 5; i++) {
          R(g, x + 8 + i * 10, base - 35, 6, 7, ['#fff3e2', '#e5484d', '#ffd75e', '#7ad7ff', '#fff3e2'][i]);
          R(g, x + 14 + i * 10, base - 33, 2, 3, '#fff3e2');
        }
        R(g, x + 3, base - 27, w - 6, 1, '#93573a');
        R(g, x - 3, base - 21, w + 6, 4, '#d49a5c');
        R(g, x - 3, base - 21, w + 6, 1, '#eebd84');
        R(g, x, base - 17, w, 17, '#93573a');
        for (let i = x + 6; i < x + w; i += 9) R(g, i, base - 17, 1, 17, '#7a4a3a');
        for (let i = 0; i < w + 12; i++) {
          const s = Math.floor(i / 6) % 2;
          R(g, x - 6 + i, base - 52, 1, 12 + (i % 6 === 0 || i % 6 === 5 ? -1 : 0), s ? '#fff3e2' : '#e14b4b');
        }
        snowOn(g, x - 5, base - 52, w + 10);
        const [sx, sw] = sign(g, x + w / 2, base - 68, 'cocoa');
        snowOn(g, sx + 1, base - 68, sw - 2);
      },
      lights(g) {
        R(g, x + 3, base - 40, w - 6, 13, '#c98a3f');
        for (let i = 0; i < 5; i++) {
          R(g, x + 8 + i * 10, base - 35, 6, 7, ['#fff3e2', '#e5484d', '#ffe58a', '#7ad7ff', '#fff3e2'][i]);
        }
        sign(g, x + w / 2, base - 68, 'cocoa');
      },
    });
  }

  // The station: a brick house with a clock that tells the real time, and the platform where the little train stops.
  function station() {
    const { x, w } = STATION,
      base = GY + 4,
      cx = x + w / 2,
      panes = [x + 9, x + w - 21];
    return piece({
      x: x - 8,
      y: base - 86,
      w: w + 16,
      h: 90,
      depth: 3,
      draw(g) {
        R(g, x, base - 34, w, 34, '#c2705c');
        for (let y = base - 32; y < base - 4; y += 4) for (let i = (y >> 2) & 1 ? 0 : 4; i < w; i += 8) R(g, x + i, y, 1, 3, '#a85b4b');
        for (let y = base - 29; y < base - 4; y += 4) R(g, x, y, w, 1, '#a85b4b');
        R(g, x, base - 4, w, 4, '#8c6f78');
        R(g, x, base - 34, 3, 34, '#f3dcc4');
        R(g, x + w - 3, base - 34, 3, 34, '#d9bfa8');
        for (let i = 0; i < 16; i++) {
          const hw = Math.round(w / 2 - 10 + i);
          R(g, cx - hw, base - 50 + i, hw * 2, 1, i % 4 === 3 ? '#2f4a6d' : '#3f5f86');
          if (i < 7) R(g, cx - hw, base - 51 + i, hw * 2, 1, '#ffffff');
          else R(g, cx - hw, base - 51 + i, 9 - (i % 3), 1, '#ffffff');
        }
        R(g, cx - 13, base - 62, 26, 28, '#c2705c');
        R(g, cx - 13, base - 62, 2, 28, '#f3dcc4');
        R(g, cx + 11, base - 62, 2, 28, '#d9bfa8');
        for (let i = 0; i < 13; i++) {
          R(g, cx - 3 - i, base - 75 + i, 6 + i * 2, 1, '#3f5f86');
          if (i < 6) R(g, cx - 3 - i, base - 76 + i, 6 + i * 2, 1, '#ffffff');
        }
        R(g, cx, base - 83, 1, 8, '#ffd75e');
        disc(g, CLOCK.x, CLOCK.y, 8, '#2a1430');
        disc(g, CLOCK.x, CLOCK.y, 7, '#fff3e2');
        for (const [dx, dy] of [
          [0, -6],
          [6, 0],
          [0, 6],
          [-6, 0],
        ])
          R(g, CLOCK.x + dx, CLOCK.y + dy, 1, 1, '#2a1430');
        R(g, cx - 8, base - 19, 16, 19, '#5a3b2c');
        R(g, cx - 7, base - 18, 14, 18, '#2f6b57');
        R(g, cx, base - 18, 1, 18, '#234f41');
        R(g, cx - 5, base - 16, 4, 7, '#a9cfe0');
        R(g, cx + 2, base - 16, 4, 7, '#a9cfe0');
        for (const px of panes) {
          R(g, px - 1, base - 27, 14, 18, '#f3dcc4');
          R(g, px, base - 26, 12, 16, '#6f93a8');
          R(g, px, base - 26, 12, 5, '#a9cfe0');
          R(g, px + 5, base - 26, 1, 16, '#f3dcc4');
          snowOn(g, px - 2, base - 9, 16);
        }
        sign(g, cx, base - 34, 'train');
      },
      lights(g) {
        for (const px of panes) {
          R(g, px, base - 26, 12, 16, '#ffcf70');
          R(g, px, base - 26, 12, 4, '#ffe7a6');
          R(g, px + 5, base - 26, 1, 16, '#9a7a5a');
        }
        disc(g, CLOCK.x, CLOCK.y, 7, '#fff0c2');
        R(g, cx - 5, base - 16, 4, 7, '#ffcf70');
        R(g, cx + 2, base - 16, 4, 7, '#ffcf70');
        sign(g, cx, base - 34, 'train');
      },
    });
  }
  function platform() {
    const { from, to } = STATION,
      w = to - from;
    return piece({
      x: from,
      y: GY - 5,
      w,
      h: 12,
      depth: 0,
      draw(g) {
        R(g, from, GY - 3, w, 3, '#d49a5c');
        R(g, from, GY - 3, w, 1, '#eebd84');
        R(g, from, GY, w, 5, '#93573a');
        for (let x = from; x < to; x += 14) R(g, x, GY - 3, 1, 8, '#7a4a3a');
        R(g, from, GY + 5, w, 1, '#c3d6e4');
      },
    });
  }

  /** The six houses, each in the colours of a palette. */
  const houses = () => HOUSES.map((h, i) => house({ ...h, seed: i + 1 }));
  S.buildings = Object.freeze({ houses, stage, kiosk, station, platform });
})();
