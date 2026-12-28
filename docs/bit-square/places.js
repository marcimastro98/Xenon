// docs/bit-square/places.js: where everything stands in the square's landscape. x runs along it, the
// depth goes from the back (0) to the front (DEPTH), and the hill lifts both. At W it begins again:
// the far side of the hill is where the walk started.
(() => {
  'use strict';
  const S = window.BitSquare;
  const W = 2360;
  const H = 286;
  const GY = 188; // where the ground starts at the back
  const DEPTH = 76;
  const FACE = GY + DEPTH + 4; // where the snow ends and the soil starts

  const HILL = { top: 70, from: 130, to: 400, bump: 336, back: 2150 }; // it goes down from `from` to `to`, and up again from `back`
  const smooth = (v) => {
    const t = Math.min(1, Math.max(0, v));
    return t * t * (3 - 2 * t);
  };
  const slope = (x) => HILL.top * (x < W / 2 ? 1 - smooth((x - HILL.from) / (HILL.to - HILL.from)) : smooth((x - HILL.back) / (W - HILL.back)));
  const hill = (x) => slope(x) + 7 * Math.exp(-(((x - HILL.bump) / 13) ** 2));
  const PLAZA = { x: 960, y: 42, rx: 150, ry: 29 },
    POND = { x: 1366, y: 42, rx: 134, ry: 26 };
  const STAGE = { x: 960, half: 76, high: 24, y: 8, stairs: 866 };
  const CAVE = { x: 78, y: FACE - 1, w: 38, h: 36 };
  const STATION = { x: 1660, w: 84, from: 1756, to: 1926 },
    CLOCK = { x: 1702, y: GY - 47 }; // the house, and the platform beside it
  const FIRE = { x: 2010, y: 42 };
  const TREE = { x: 826, depth: 10, tall: 100 };
  const LAMPS = [
    [438, 14],
    [606, 12],
    [796, 16],
    [1104, 14],
    [1222, 12],
    [1512, 16],
    [1646, 14],
    [1936, 14],
    [2132, 12],
  ];
  const inside = (o, x, y) => ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2;

  S.land = { W, H, GY, DEPTH, FACE, HILL, PLAZA, POND, STAGE, CAVE, STATION, CLOCK, FIRE, TREE, LAMPS, slope, hill, inside };
})();
