// One picture breaks into pixels and the pixels put another together: a wave of tiles over the box, from the
// point where it starts. For the home's screen when it goes to the Bit square and back (home-square.js).
(() => {
  'use strict';
  const TILE = 20; // screen pixels, about
  const WAVE = 850; // ms from the first tile to the last
  const EACH = 620; // ms a tile takes
  const RAGGED = 0.16; // how uneven the edge of the wave is, as a share of it
  const SMALL = 0.3; // how small a tile gets on the way

  function sheet(w, h) {
    const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
    return [cv, cv.getContext('2d')];
  }
  /** How wide a tile is at p (0 to 1) of its way: whole, small, whole again. */
  const width = (p) => (p < 0.2 ? 1 : 1 - (1 - SMALL) * Math.sin(((p - 0.2) / 0.8) * Math.PI));

  /** Over `box`, from the picture `from` to `to` (images or canvases, as big as the box). at: where it starts, 0 to 1. */
  function run(box, from, to, at) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(box.clientWidth * dpr), Math.round(box.clientHeight * dpr)];
    const cols = Math.max(1, Math.round(box.clientWidth / TILE));
    const rows = Math.max(1, Math.round((h / w) * cols));
    const [cv, g] = sheet(w, h);
    cv.className = 'mosaic';
    g.drawImage(from, 0, 0, w, h);
    const [before, b] = sheet(cols, rows);
    const [after, a] = sheet(cols, rows);
    b.drawImage(cv, 0, 0, cols, rows);
    a.drawImage(to, 0, 0, cols, rows);

    const far = Math.hypot(Math.max(at.x, 1 - at.x) * cols, Math.max(at.y, 1 - at.y) * rows);
    const tiles = [];
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const way = Math.hypot(x - at.x * cols, y - at.y * rows) / far;
        tiles.push({ x, y, wait: WAVE * (way * (1 - RAGGED) + Math.random() * RAGGED) });
      }
    const [tw, th] = [w / cols, h / rows];
    g.imageSmoothingEnabled = false;
    box.append(cv);

    return new Promise((done) => {
      let began = 0;
      let left = tiles;
      const frame = (now) => {
        began ||= now;
        left = left.filter((t) => {
          const p = (now - began - t.wait) / EACH;
          if (p < 0) return true;
          const [x, y] = [Math.floor(t.x * tw), Math.floor(t.y * th)];
          const [x2, y2] = [Math.floor((t.x + 1) * tw), Math.floor((t.y + 1) * th)];
          if (p >= 1) {
            g.clearRect(x, y, x2 - x, y2 - y);
            return false;
          }
          g.fillStyle = '#05070a';
          g.fillRect(x, y, x2 - x, y2 - y);
          const k = width(p);
          const [dw, dh] = [(x2 - x) * k, (y2 - y) * k];
          g.drawImage(p < 0.6 ? before : after, t.x, t.y, 1, 1, x + (x2 - x - dw) / 2, y + (y2 - y - dh) / 2, dw, dh);
          return true;
        });
        if (left.length) requestAnimationFrame(frame);
        else {
          cv.remove();
          done();
        }
      };
      requestAnimationFrame(frame);
    });
  }
  window.HomeMosaic = Object.freeze({ run });
})();
