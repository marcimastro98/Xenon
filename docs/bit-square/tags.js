// docs/bit-square/tags.js: the names over the Bits: the person's own, the chosen one, the one under the
// pointer, who is in a scene, and the last ones shown on the site. Names come from the site: they go in as
// text, never as markup. Needs camera.js and train.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const L = S.land;
  const V = S.life;
  const cam = S.camera;
  const { say } = S.words;
  const mod = (v, n) => ((v % n) + n) % n;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = Math.round;

  const host = document.getElementById('sq-tags');
  const pool = [];
  const bar = { top: 0, bottom: 0, side: 0 }; // where the arrows are: names keep clear of them
  const at = { hover: null, chosen: null };

  const across = (a) => mod(a.x - cam.x + 40, L.W) - 40;
  /** Inside the hill, on the train. */
  const hidden = (a) => a.aboard && L.hill(a.x) > 6;

  function who() {
    const set = new Set([
      ...V.crowd.filter((a) => a.me || a.bit.guest),
      at.chosen,
      at.hover,
      ...V.events.filter((e) => e.grand && e.end === Infinity).map((e) => e.a),
      ...V.crowd.filter((a) => a.bit.fresh),
    ]);
    // Who is on the train has a name only at the station, where nothing stands in front of it.
    const named = (a) => !hidden(a) && (!a.aboard || S.train.rest || a === at.hover);
    return [...set].filter((a) => a && V.crowd.includes(a) && a.seen > 0.5 && named(a) && across(a) > -8 && across(a) < cam.vw + 8);
  }
  function write(tag, a) {
    const text = a.me ? say('tagMine', { name: a.bit.called }) : a.bit.fresh ? say('tagNew', { name: a.bit.label }) : a.bit.label;
    if (tag.textContent !== text) {
      tag.textContent = text;
      tag.wide = tag.offsetWidth;
      tag.tall = tag.offsetHeight;
    }
    tag.classList.toggle('is-mine', !!a.me || !!a.bit.guest);
    tag.classList.toggle('is-new', !a.me && a.bit.fresh);
  }
  /** Where that name goes, clear of the arrows and of the names already placed; null when it would be too far from its Bit. */
  function place(tag, a, put, width) {
    const half = tag.wide / 2 + 4;
    const tall = tag.tall + 2;
    const x0 = across(a) * cam.css;
    const own = Math.max(tall, (V.ground(a) - a.alt - 30 - cam.y) * cam.css);
    const side = own > bar.top && own - tall * 2.5 < bar.bottom ? bar.side : 0;
    const x = clamp(x0, side + half, width - side - half);
    let y = own;
    for (const o of put) if (Math.abs(o.x - x) < o.half + half && Math.abs(o.y - y) < tall) y = o.y - tall;
    const far = own - y > tall * 1.5 || Math.abs(x - x0) > half * 0.6 + 12;
    return far && !a.me && a !== at.chosen ? null : { x, y, half };
  }
  function paint(width) {
    const list = who();
    while (pool.length < list.length) {
      const tag = document.createElement('span');
      host.append(tag);
      pool.push(tag);
    }
    const put = [];
    pool.forEach((tag, i) => {
      const a = list[i];
      tag.hidden = !a;
      if (!a) return;
      write(tag, a);
      const spot = place(tag, a, put, width);
      tag.hidden = !spot;
      if (!spot) return;
      put.push(spot);
      tag.style.transform = `translate(${rnd(spot.x)}px,${rnd(spot.y)}px) translate(-50%,-100%)`;
    });
  }
  function fit(arrow) {
    if (arrow) Object.assign(bar, { top: arrow.offsetTop, bottom: arrow.offsetTop + arrow.offsetHeight, side: arrow.offsetLeft + arrow.offsetWidth });
    for (const tag of pool) tag.textContent = ''; // measured again
  }

  S.tags = Object.assign(at, { paint, fit, hidden, across });
})();
