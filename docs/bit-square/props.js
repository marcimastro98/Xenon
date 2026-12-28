// docs/bit-square/props.js: the smaller things of the square (pines, the lit tree, lamps, a snowman, the
// camp and its fire, the flag on the hill), and the list of all that stands on its ground.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const { GY, FIRE, STATION, TREE, LAMPS, hill } = L;
  const { R, rng, mix, disc, snowOn, piece } = S.pixels;
  const { houses, stage, kiosk, station, platform } = S.buildings;

  function pine(x, depth, tall, seed) {
    const base = Math.round(GY - hill(x)) + depth,
      half = Math.round(tall * 0.3),
      r = rng(seed);
    return piece({
      x: x - half - 3,
      y: base - tall - 3,
      w: half * 2 + 7,
      h: tall + 5,
      depth,
      draw(g) {
        R(g, x - 2, base - 7, 5, 8, '#6e4b35');
        R(g, x + 1, base - 7, 2, 8, '#573a28');
        const tiers = 3 + Math.floor(tall / 22),
          step = (tall - 6) / tiers;
        for (let k = 0; k < tiers; k++) {
          const y0 = Math.round(base - tall + k * step),
            h = Math.round(step * 1.35),
            most = Math.round(half * ((k + 1.1) / (tiers + 0.1)));
          for (let i = 0; i < h && y0 + i < base - 5; i++) {
            const hw = Math.round((i / h) * most) + 1;
            R(g, x - hw, y0 + i, hw * 2 + 1, 1, '#2f8f66');
            R(g, x + Math.round(hw * 0.25), y0 + i, Math.round(hw * 0.75) + 1, 1, '#237552');
            if (i > h - 4 || (i < 4 && k === 0)) {
              R(g, x - hw, y0 + i, Math.max(2, Math.round(hw * (0.5 + r() * 0.3))), 1, '#ffffff');
              R(g, x + hw - 2, y0 + i, 2, 1, '#cfe3f1');
            }
          }
        }
      },
    });
  }
  const TREE_LIGHTS = [
    [-4, 84],
    [5, 78],
    [-9, 69],
    [2, 66],
    [10, 60],
    [-13, 52],
    [-3, 50],
    [8, 46],
    [16, 42],
    [-19, 35],
    [-8, 32],
    [3, 30],
    [13, 27],
    [22, 24],
    [-24, 17],
    [-13, 15],
    [0, 14],
    [11, 12],
    [24, 10],
  ].map(([x, up]) => [TREE.x + x, GY + TREE.depth - up]);
  function star(g) {
    const x = TREE.x,
      y = GY + TREE.depth - TREE.tall - 4;
    R(g, x, y - 6, 1, 12, '#ffd75e');
    R(g, x - 5, y, 11, 1, '#ffd75e');
    R(g, x - 2, y - 2, 5, 5, '#ffe99a');
  }

  const lamp = ([x, depth]) => {
    const base = GY + depth;
    return piece({
      x: x - 7,
      y: base - 50,
      w: 15,
      h: 52,
      depth,
      draw(g) {
        R(g, x - 1, base - 36, 3, 36, '#3b4a63');
        R(g, x + 1, base - 36, 1, 36, '#2c384d');
        R(g, x - 3, base - 2, 7, 3, '#2c384d');
        R(g, x - 4, base - 46, 9, 10, '#e9f3f7');
        R(g, x - 4, base - 46, 2, 10, '#ffffff');
        R(g, x - 5, base - 48, 11, 3, '#3b4a63');
        snowOn(g, x - 5, base - 48, 11);
      },
      lights(g) {
        R(g, x - 4, base - 45, 9, 9, '#ffe7a6');
        R(g, x - 2, base - 43, 5, 5, '#fffbe8');
      },
    });
  };
  function snowman(x, depth) {
    const base = GY + depth;
    return piece({
      x: x - 13,
      y: base - 36,
      w: 27,
      h: 38,
      depth,
      draw(g) {
        for (const [y, r] of [
          [8, 9],
          [21, 6],
        ]) {
          disc(g, x, base - y, r + 1, '#a9c8df');
          disc(g, x, base - y - 1, r, '#ffffff');
        }
        R(g, x - 3, base - 23, 2, 2, '#2a1430');
        R(g, x + 2, base - 23, 2, 2, '#2a1430');
        R(g, x, base - 21, 5, 2, '#ff9433');
        R(g, x - 7, base - 16, 14, 3, '#3f8fd1');
        R(g, x + 4, base - 14, 3, 6, '#3f8fd1');
        R(g, x - 6, base - 29, 13, 2, '#2a1430');
        R(g, x - 4, base - 35, 9, 6, '#2a1430');
        R(g, x - 4, base - 31, 9, 1, '#e14b4b');
        R(g, x - 13, base - 15, 6, 1, '#6e4b35');
        R(g, x + 8, base - 15, 5, 1, '#6e4b35');
        for (const y of [9, 5]) R(g, x, base - y, 1, 1, '#2a1430');
      },
    });
  }
  function camp() {
    const { x, y } = FIRE,
      base = GY + y;
    const log = (g, lx, ly) => {
      R(g, lx, ly - 7, 26, 7, '#7a4a3a');
      R(g, lx, ly - 7, 26, 2, '#ffffff');
      R(g, lx + 1, ly - 2, 24, 1, '#5a3b2c');
      disc(g, lx + 25, ly - 4, 3, '#d49a5c');
      R(g, lx + 24, ly - 4, 3, 1, '#93573a');
    };
    const tent = piece({
      x: x + 44,
      y: GY - 38,
      w: 64,
      h: 44,
      depth: 4,
      draw(g) {
        const tx = x + 76;
        for (let i = 0; i < 38; i++) {
          const hw = Math.round(2 + i * 0.74);
          R(g, tx - hw, GY - 34 + i, hw * 2, 1, i % 9 === 8 ? '#c96b2c' : '#ee8a3c');
          R(g, tx + Math.round(hw * 0.3), GY - 34 + i, Math.round(hw * 0.7), 1, i % 9 === 8 ? '#a85524' : '#d97530');
          if (i < 9) R(g, tx - hw, GY - 35 + i, hw * 2 - 1, 1, '#ffffff');
          if (i > 12) R(g, tx - Math.round((i - 12) * 0.4), GY - 34 + i, Math.round((i - 12) * 0.8), 1, '#3b2230');
        }
        R(g, tx, GY - 38, 1, 5, '#6e4b35');
      },
      lights(g) {
        const tx = x + 76;
        for (let i = 14; i < 38; i++) R(g, tx - Math.round((i - 12) * 0.4), GY - 34 + i, Math.round((i - 12) * 0.8), 1, '#ffcf70');
      },
    });
    const hearth = piece({
      x: x - 64,
      y: base - 16,
      w: 130,
      h: 22,
      depth: y,
      draw(g) {
        disc(g, x, base, 17, '#b9a6a0', 4);
        disc(g, x, base, 13, '#6d5a63', 3);
        for (const [dx, dy] of [
          [-15, 0],
          [-9, 3],
          [0, 4],
          [9, 3],
          [15, 0],
        ]) {
          R(g, x + dx - 3, base + dy - 3, 6, 4, '#8c8296');
          R(g, x + dx - 3, base + dy - 3, 6, 1, '#c4bccb');
        }
        R(g, x - 9, base - 3, 18, 3, '#6e4b35');
        R(g, x - 5, base - 5, 11, 2, '#573a28');
        log(g, x - 62, base + 3);
        log(g, x + 34, base + 3);
      },
    });
    return [tent, { ...hearth, fire: true }];
  }
  function flag() {
    const x = 112,
      base = Math.round(GY - hill(x)) + 14;
    return piece({
      x: x - 2,
      y: base - 44,
      w: 24,
      h: 46,
      depth: 14,
      draw(g) {
        R(g, x, base - 42, 2, 42, '#e9e4d4');
        R(g, x + 1, base - 42, 1, 42, '#b8b09c');
        for (let i = 0; i < 18; i++) R(g, x + 2 + i, base - 41 + Math.round(i * 0.35), 1, 11 - Math.round(i * 0.7), '#e14b4b');
      },
    });
  }

  // x, depth and height of each pine.
  const PINES = [
    [14, 2, 29],
    [46, 6, 33],
    [150, 2, 30],
    [186, 4, 36],
    [236, 0, 48],
    [284, 2, 46],
    [326, 0, 54],
    [380, 2, 64],
    [412, 4, 50],
    [790, 0, 58],
    [1100, 0, 66],
    [1126, 2, 52],
    [1232, 0, 62],
    [1262, 2, 48],
    [1300, 0, 70],
    [1340, 2, 54],
    [1384, 0, 64],
    [1424, 2, 50],
    [1462, 0, 72],
    [1500, 4, 56],
    [1536, 8, 74],
    [1572, 2, 60],
    [1612, 0, 52],
    [1954, 0, 66],
    [1984, 3, 50],
    [2030, 0, 58],
    [2128, 0, 70],
    [2160, 4, 52],
    [2196, 0, 58],
    [2234, 6, 44],
    [2276, 2, 40],
    [2320, 6, 34],
    [2346, 12, 38],
  ];

  /** All that stands on the ground, from the back to the front, and the doors a Bit can go in by. */
  function standing() {
    const homes = houses();
    const back = [
      ...PINES.map(([x, d, t], i) => pine(x, d, t, 20 + i)),
      ...homes,
      { ...stage(), stage: true },
      kiosk(),
      flag(),
      { ...station(), clock: true },
      platform(),
      ...camp(),
      { ...pine(TREE.x, TREE.depth, TREE.tall, 9), tree: true },
      ...LAMPS.map(lamp),
      snowman(1204, 30),
    ];
    return {
      houses: homes,
      doors: [...homes.map((h) => h.door), [STATION.x + STATION.w / 2, 6], [FIRE.x + 76, 6]],
      things: back.sort((a, b) => a.depth - b.depth),
    };
  }

  Object.assign(L, { TREE_LIGHTS, star, standing });
})();
