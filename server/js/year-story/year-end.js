'use strict';
// The last screen of the story of the year: a thank-you from who makes Xenon, the picture to post (the
// person's own Bit in front of the crowd, or the heart for who has none), and one request to support it. The request takes the place of
// this December's note (js/store-supporters/support-appeal.js), so nobody is asked twice; a supporter is
// thanked instead, and when the answer cannot be read nothing is asked.
(() => {
  const CROWD_ROW = 62;
  const CROWD = Object.freeze({ top: 470, bottom: 1130, k: 4 });
  const YOU = Object.freeze({ size: 470, middle: 800, room: 250 });
  const HEART = Object.freeze({ cell: 20, room: 300 }); // where there is no Bit
  const SOURCE = 'app-appeal'; // the hub counts this label as the December request

  async function supporter() {
    try {
      const res = await fetch(`${typeof SERVER === 'string' ? SERVER : ''}/api/community/supporter`, { cache: 'no-store' });
      const out = await res.json();
      return out?.ok ? out.saved === true : null;
    } catch { return null; }
  }

  function drawCrowd(ctx, W, ink, room) {
    const { BOX, stranger } = window.YearCrowd;
    let i = 0;
    for (let row = 0, y = CROWD.top; y < CROWD.bottom - BOX.side * CROWD.k * 0.7; row++, y += CROWD_ROW * 0.92) {
      for (let x = row % 2 ? -CROWD_ROW / 2 : 0; x < W; x += CROWD_ROW) {
        if (Math.hypot(x + CROWD_ROW / 2 - W / 2, y + CROWD_ROW / 2 - YOU.middle) < room) continue;
        for (const [cx, cy, c] of stranger(i++, ink)) {
          ctx.fillStyle = c;
          ctx.fillRect(Math.round(x) + cx * CROWD.k, Math.round(y) + cy * CROWD.k, CROWD.k, CROWD.k);
        }
      }
    }
  }

  // Two lines as even as the words allow, so none stands alone below.
  function even(ctx, text, lines) {
    const words = text.split(' ');
    const wide = (pair) => Math.max(...pair.map((line) => ctx.measureText(line).width));
    return words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
      .reduce((best, pair) => (wide(pair) < wide(best) ? pair : best), lines);
  }

  const altOf = (say, you) => [say('year_card_h'), you?.caption].filter(Boolean).join('. ');

  /** The picture to post, on the birth card's plain ground (js/bit-companion/card.js). */
  async function card(bit, you, say) {
    const P = window.BitCard.paint;
    const [mine, { canvas, ctx }] = await Promise.all([bit && P.bitPicture(bit, YOU.size, P.PLAIN.ink), P.ground(say('mybit_share_tagline'), P.SITE)]);
    ctx.textAlign = 'center';
    ctx.fillStyle = P.PLAIN.text;
    const title = P.fitLines(ctx, say('year_card_h'), P.W - 128, 2, 800, [84, 72, 62, 54]);
    if (title.lines.length === 2) title.lines = even(ctx, say('year_card_h'), title.lines);
    title.lines.forEach((line, i) => { ctx.fillText(line, P.W / 2, 232 + i * (title.size + 6)); });
    ctx.fillStyle = P.PLAIN.muted;
    const under = P.fitLines(ctx, you?.caption || '', P.W - 128, 1, 500, [38, 34, 30, 26]);
    ctx.fillText(under.lines[0] || '', P.W / 2, 232 + (title.lines.length - 1) * (title.size + 6) + 66);
    ctx.textAlign = 'start';
    drawCrowd(ctx, P.W, P.PLAIN.ink, bit ? YOU.room : HEART.room);
    if (mine) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mine, (P.W - mine.width) / 2, YOU.middle - mine.height * 0.56);
    } else if (!bit) window.YearHeart.draw(ctx, P.W / 2, YOU.middle, HEART.cell);
    return canvas;
  }

  /** What the last screen shows once `leave` is there to close the story. */
  function build({ bit, you, say, signal, leave }) {
    const { el, scene, copy } = window.YearScenes;
    const words = copy(say('year_end_h'), say('year_end_p'));
    const ask = el('div', 'ys-ask');
    const note = el('p', 'ys-note');
    note.setAttribute('role', 'status');
    words.append(ask, note);
    const frame = el('div', 'ys-card');
    const node = scene('ys-end', 'green', words, frame);

    async function support() {
      const saved = await supporter();
      if (signal.aborted) return;
      if (saved === null) return;
      if (saved) { ask.append(el('p', 'ys-kept', say('year_supporter'))); return; }
      const goal = await window.XenonSupportGoal?.load();
      if (signal.aborted) return;
      const go = window.SupporterPass.key(el('button', 'ys-key is-main', say('trial_support')), window.SupporterPass.monthly());
      go.type = 'button';
      go.addEventListener('click', () => {
        leave();
        window.SupportSheet?.open(SOURCE, { plan: 'monthly' });
      }, { signal });
      const count = el('div', 'ys-goal', el('p', 'support-goal-line'), el('progress'));
      window.XenonSupportGoal?.render(count, goal || null);
      ask.append(el('p', '', say('year_ask')), count, go);
    }

    async function picture() {
      if (!window.BitCard?.paint) { frame.remove(); node.classList.add('is-plain'); return; }
      try {
        const canvas = await card(bit, you, say);
        if (signal.aborted) return;
        const img = el('img');
        img.src = canvas.toDataURL('image/png');
        img.alt = altOf(say, you);
        frame.append(img, window.BitCard.paint.actions(canvas, { say, signal, note: (text) => { note.textContent = text; } }, 'xenon-2026.png'));
      } catch (err) {
        console.warn('[year] the picture to post was not made:', err.message);
        frame.remove();
        node.classList.add('is-plain');
      }
    }

    let begun = false;
    return {
      node,
      /** Asked for when the story is under way, so the screen is whole when it is reached. */
      prepare() { if (!begun) { begun = true; support(); picture(); } },
      /** Reached: this December's request is made. */
      seen() { window.XenonStartupCards?.rememberSupportAppeal?.(new Date().getFullYear()); },
    };
  }

  window.YearEnd = Object.freeze({ build });
})();
