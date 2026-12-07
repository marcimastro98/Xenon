'use strict';
// How Bit says something: a card at the top that steps aside into the clock and
// waits there, and a stage over the whole screen for the big announcements. This file only draws;
// what to show and when is js/ai/bit-messages.js. Every string comes from a feed or a
// catalog, so all of it goes through textContent.
(function () {
  const FOLD_MS = 20000;    // an untouched card steps aside to Bit's face
  const THANKS_MS = 4000;
  const PLAIN_MAX = 160;    // a text this short fits the card: nothing to open
  const AGAIN_MS = 2500;    // a picture that failed is asked for again after this
  const {
    GREETING, el, button, stillNow, faceHome, seat, ask, presence, holdPage,
  } = window.BitMessageCardPieces;
  let folded = null;        // the card now waiting as Bit's face

  // The picture or clip on top of a card, the stage and the chat (js/ai/bit-told.js).
  // A picture that fails is asked for once more a moment later, past whatever the browser kept
  // of an earlier miss, then as .png (a catalog shot may exist only so). What fails after that
  // leaves the frame to `fallback` (the Store's news draws the entry's own art there), or takes
  // the frame with it, so no empty box sits above the text.
  function clip(media) {
    const still = stillNow();
    const node = document.createElement('video');
    node.src = media.url;
    node.muted = true;
    node.loop = !still;
    node.autoplay = !still;
    node.playsInline = true;
    node.preload = 'metadata';
    node.setAttribute('aria-hidden', 'true');
    if (media.poster) node.poster = media.poster;
    return node;
  }

  function lose(frame, fallback) {
    const art = fallback ? fallback() : null;
    if (art) frame.replaceChildren(art);
    else frame.remove();
  }

  function picture(media, frame, fallback) {
    const node = document.createElement('img');
    node.alt = media.alt || '';
    node.decoding = 'async';
    const tries = [media.url + (media.url.includes('?') ? '&' : '?') + 'again=1'];
    if (/\.webp(?=$|\?)/i.test(media.url)) tries.push(media.url.replace(/\.webp(?=$|\?)/i, '.png'));
    let timer = 0;
    let again = true;
    node.addEventListener('error', () => {
      clearTimeout(timer);
      const next = tries.shift();
      if (!next) { lose(frame, fallback); return; }
      // The first try again waits: a picture uploaded a moment after the news is there by then.
      timer = setTimeout(() => { if (node.isConnected) node.src = next; }, again ? AGAIN_MS : 0);
      again = false;
    });
    node.src = media.url;
    return node;
  }

  /**
   * @param {{ type: string, url: string, alt?: string, poster?: string } | null | undefined} media
   * @param {string} cls
   * @param {(() => Node | null) | undefined} [fallback]
   */
  function mediaFrame(media, cls, fallback) {
    if (!media?.url) return null;
    const frame = el('div', cls);
    if (media.type === 'video') {
      const node = clip(media);
      node.addEventListener('error', () => lose(frame, fallback), { once: true });
      frame.append(node);
    } else {
      frame.append(picture(media, frame, fallback));
    }
    return frame;
  }

  function refit() {
    if (folded) seat(folded, faceHome());
  }

  const textOf = (msg) => msg.body || msg.line || '';
  const lineOf = (msg) => msg.line || msg.body || '';
  const isPlain = (msg, h) => !msg.media && !msg.action && !h.extra && textOf(msg).length <= PLAIN_MAX;

  // ── The card ───────────────────────────────────────────────────
  // h: { tr, bit(parent, cls, clip), read(), run(), answer(option), done(),
  //      off: { label, run }, extra(body, foot, close) -> main button, openStage(),
  //      card: { open, eyebrow(), offer(msg) -> words or a node, count(), stays, quiet,
//        dress(root, msg): its own colours, art(msg): what fills a picture that did not come } } (news: js/store-catalog/catalog-drop.js;
  //      quiet: the key of the closing button's word beside an offer, js/first-run/desk-offer.js)
  function card(msg, h) {
    const look = h.card || {};
    const root = el('div', 'bm-card');
    root.setAttribute('aria-label', msg.title);
    let player = null;
    let timer = 0;
    let unseen = null;       // stops waiting for somebody to be at the screen
    let letPage = null;      // gives the page back (holdPage)

    function reset(cls) {
      clearTimeout(timer);
      if (unseen) unseen();
      unseen = null;
      if (letPage) letPage();
      letPage = null;
      if (player) player.destroy();
      player = null;
      root.replaceChildren();
      root.className = cls ? `bm-card ${cls}` : 'bm-card';
      if (folded === root) folded = null;
      seat(root, document.body);
    }

    function remove() {
      reset();
      root.remove();
    }

    function foldLater() {
      clearTimeout(timer);
      timer = setTimeout(drawFace, FOLD_MS);
    }

    function head(parent, line, overPicture) {
      const row = el('div', overPicture ? 'bm-head is-over' : 'bm-head');
      player = h.bit(row, 'bm-bit', GREETING);
      const words = el('div', 'bm-words');
      if (look.eyebrow) words.append(el('div', 'bm-eyebrow', look.eyebrow()));
      words.append(el('div', 'bm-title', msg.title));
      // A line may be a node: the price, with its spark.
      if (line && typeof line === 'object') { const box = el('div', 'bm-line'); box.append(line); words.append(box); }
      else if (line) words.append(el('div', 'bm-line', line));
      row.append(words);
      parent.append(row);
      return row;
    }

    function drawClosed() {
      reset();
      root.setAttribute('role', 'status');
      const plain = isPlain(msg, h);
      const row = head(root, plain ? textOf(msg) : lineOf(msg));
      if (plain) {
        row.append(button('bm-go', h.tr('rn_ok'), () => { remove(); h.read(); }));
      } else {
        row.append(button('bm-go', h.tr('rn_see'), () => (h.openStage ? h.openStage() : drawOpen())));
        const close = button('bm-x', '×', () => { remove(); h.read(); });
        close.setAttribute('aria-label', h.tr('bm_close'));
        row.append(close);
      }
      foldLater();
    }

    function drawOpen() {
      reset(look.open ? 'is-open is-news' : 'is-open');
      root.setAttribute('role', 'dialog');
      if (look.dress) look.dress(root, msg);
      const frame = mediaFrame(msg.media, 'bm-media', look.art && (() => look.art(msg)));
      if (frame) root.append(frame);
      const row = head(root, look.open ? look.offer?.(msg) || msg.line : '', !!frame);
      const body = el('div', 'bm-body');
      if (textOf(msg)) body.append(el('p', 'bm-text', textOf(msg)));
      root.append(body);
      const foot = el('div', 'bm-foot');
      if (h.off) foot.append(button('bm-off', h.off.label, () => { remove(); h.read(); h.off.run(); }));
      const close = () => { remove(); h.read(); };
      const main = h.extra ? h.extra(body, foot, close) : null;
      // Opened by itself: "not now" leaves it unread on Bit's face, and the cross reads it.
      const quiet = look.open ? drawFace : close;
      foot.append(button('bm-quiet', h.tr(look.open ? 'bm_not_now' : look.quiet || 'rn_ok'), quiet));
      if (msg.action) foot.append(button('bm-go', h.openStage ? h.tr('rn_see') : msg.action.label, () => { if (h.openStage) { h.openStage(); return; } remove(); h.run(); }));
      if (main) foot.append(main);
      root.append(foot);
      letPage = holdPage(root, quiet);
      if (!look.open) return;
      const cross = button('bm-x', '×', close);
      cross.setAttribute('aria-label', h.tr('bm_close'));
      row.append(cross);
      // News waits for somebody: where it may stay, it folds only after the screen was touched.
      if (look.stays) unseen = presence(() => { unseen = null; foldLater(); });
      else foldLater();
    }

    function drawPoll() {
      reset('is-poll');
      root.setAttribute('role', 'dialog');
      const frame = mediaFrame(msg.media, 'bm-media');
      if (frame) root.append(frame);
      head(root, textOf(msg), !!frame);
      const answers = el('div', 'bm-answers');
      for (const option of msg.poll.options) {
        answers.append(button('bm-answer', option.label, () => { h.answer(option); drawThanks(option); }));
      }
      const foot = el('div', 'bm-foot');
      foot.append(button('bm-quiet', h.tr('bm_not_now'), drawFace));
      root.append(answers, foot);
      foldLater();
    }

    function drawThanks(option) {
      reset('is-thanks');
      root.setAttribute('role', 'status');
      const words = el('div', 'bm-head');
      player = h.bit(words, 'bm-bit', 'happy');
      const text = el('div', 'bm-words');
      text.append(el('div', 'bm-title', h.tr('bm_thanks')), el('div', 'bm-line', h.tr('bm_noted').replace('{answer}', option.label)));
      words.append(text);
      root.append(words);
      timer = setTimeout(() => { remove(); h.done(); }, THANKS_MS);
      // A kind may follow the answer in this card (usage-marks.js): it holds the thank-you, redraws, closes.
      h.after?.(option, { el, button, root, reset, remove, hold: () => clearTimeout(timer), face: (row, mood) => { player = h.bit(row, 'bm-bit', mood); }, done: h.done, tr: h.tr });
    }

    const drawFirst = () => (msg.poll ? drawPoll() : look.open ? drawOpen() : drawClosed());

    function drawFace() {
      reset('is-face');
      root.setAttribute('role', 'status');
      const face = button('bm-face', undefined, drawFirst);
      face.setAttribute('aria-label', msg.title);
      face.title = msg.title;
      player = h.bit(face, 'bm-bit', 'idle');
      const waiting = look.count ? look.count() : 0;
      if (waiting > 0) face.append(el('span', 'bm-face-count', waiting > 9 ? '9+' : String(waiting)));
      root.append(face);
      folded = root;
      refit();
    }

    // Someone reading it is not someone ignoring it. The thank-you leaves by its own
    // timer: the card shrinks under the pointer, and a fold there would bring back a
    // poll already answered.
    const folds = () => root.classList.contains('is-news') || !['is-face', 'is-open', 'is-thanks'].some((state) => root.classList.contains(state));
    root.addEventListener('pointerenter', () => { if (folds()) clearTimeout(timer); });
    root.addEventListener('pointerleave', () => { if (folds()) foldLater(); });

    drawFirst();
    return remove;
  }

  // ── A question ─────────────────────────────────────────────────
  // ── The stage ──────────────────────────────────────────────────
  // h: { tr, bit, read(), run(), later() }. Closing it without reading leaves the
  // message as a card in the corner, so "later" never loses it.
  function stage(msg, h) {
    const root = el('div', 'bm-stage');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', msg.title);
    let player = null;
    const before = document.activeElement;

    function remove() {
      document.removeEventListener('keydown', onKey);
      if (player) player.destroy();
      root.remove();
      if (before && before.isConnected && typeof before.focus === 'function') before.focus();
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); remove(); h.later(); return; }
      if (e.key !== 'Tab') return;
      const all = [...root.querySelectorAll('button')];
      const at = all.indexOf(document.activeElement);
      e.preventDefault();
      all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
    }

    const words = el('div', 'bm-stage-words');
    words.append(el('h2', 'bm-stage-title', msg.title));
    if (textOf(msg)) words.append(el('p', 'bm-stage-text', textOf(msg)));
    const left = el('div', 'bm-stage-left');
    left.append(words);
    player = h.bit(left, 'bm-stage-bit', GREETING);
    const frame = mediaFrame(msg.media, 'bm-stage-media', h.card?.art && (() => h.card.art(msg)));
    const main = el('div', frame ? 'bm-stage-main' : 'bm-stage-main is-text');
    main.append(left);
    if (frame) main.append(frame);

    const band = el('div', 'bm-stage-band');
    const close = () => { remove(); h.read(); };
    let first;
    if (msg.action) {
      band.append(button('bm-stage-later', h.tr('bm_later'), () => { remove(); h.later(); }));
      first = button('bm-stage-go', msg.action.label, () => { remove(); h.run(); });
    } else {
      first = button('bm-stage-go', h.tr('rn_ok'), close);
    }
    band.append(first);
    root.append(main, band);
    document.body.append(root);
    document.addEventListener('keydown', onKey);
    first.focus({ focusVisible: false });   // the ring is for Tab: the stage opens by itself
    return remove;
  }

  window.XenonBitCard = Object.freeze({ card, ask, stage, mediaFrame, refit });
})();
