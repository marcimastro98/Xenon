// docs/bit-shop.js: the shop on the Bit page (bit.html#shop). A made-up Bit wears the item tapped
// and does its act, and every item's card shows it on that same Bit from close by, as the app's room does; "Another Bit"
// draws a new one at random, since every Bit is its own. The list is written in the page (tools/bit-shop-site.mjs), so names
// and prices read without this script. Needs /create/bit-kit.js first. The cards' pictures are
// <img> of an SVG the engine wrote, never markup.
(() => {
  'use strict';
  const X = globalThis.Xenon;
  const list = document.getElementById('bit-items');
  const fit = document.getElementById('bit-fit');
  if (!list || !fit || !X || !X.bit || !X.bitGenome || !X.bitLook || !X.bitWardrobe || !X.bitDirector || !X.bitPlayer) return;
  const W = X.bitWardrobe;
  const GROUND = '#15191c'; // the pictures' own ground (.bitp-item-pic)
  const SMALL = 160;
  const CARD_CELLS = 8; // a card shows at least this much of the Bit, in cells, with a cell around it
  const nameEl = document.getElementById('bit-fit-name');
  const priceEl = document.getElementById('bit-fit-price');
  const other = document.getElementById('bit-fit-other');
  const buttons = [...list.querySelectorAll('.bitp-item[data-item]')].filter((b) => W.item(b.dataset.item));
  if (!buttons.length) return;
  let seed = 'ec38915b111329bd'; // invented, so it is nobody's Bit; one colour, so the item stands out
  let drawn = 0;

  // Standing still: its open smile would cover what it wears at the neck. `box` is the part shown, all of it by default.
  function picture(id, size, box) {
    const look = X.bitLook.lookOf(X.bitGenome.decode(seed), { worn: W.outfit([id]), background: GROUND });
    const clip = X.bit.clip('idle');
    let svg = X.bit.frameSvg(clip, X.bitPlayer.stillIndex(clip), { size, look, clipId: 'bits' + drawn++ });
    if (box) svg = svg.replace(/ viewBox="[^"]*" width="[^"]*" height="[^"]*"/, ` viewBox="${box.join(' ')}" width="${size}" height="${size}"`);
    const img = new Image(size, size);
    img.alt = '';
    img.decoding = 'async';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return img;
  }

  function draw(host, id, size, box) {
    try { host.replaceChildren(picture(id, size, box)); } catch { /* an item the engine cannot draw keeps its last picture */ }
  }

  // The big Bit is alive: it wears the item tapped and does with it what it does in the app (bitDirector.actOf).
  let look = null;
  let big = null;
  function dress(id, act) {
    look = X.bitLook.lookOf(X.bitGenome.decode(seed), { worn: W.outfit([id]), background: GROUND });
    if (!big) { fit.replaceChildren(); big = X.bitPlayer.mount(fit, { look: () => look, fidgets: false }); }
    big.refresh();
    const clip = act && X.bitDirector.actOf(id);
    if (clip) big.play(clip.id); else big.setMood('idle');
  }

  let chosen = buttons[0];
  function choose(btn, act = false) {
    chosen = btn;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === btn));
    dress(btn.dataset.item, act);
    nameEl.textContent = btn.querySelector('b')?.textContent || '';
    const price = btn.querySelector('.bitp-price');
    priceEl.replaceChildren(...(price ? [...price.childNodes].map((node) => node.cloneNode(true)) : []));
  }

  function drawAll() {
    for (const b of buttons) draw(b.querySelector('.bitp-item-pic'), b.dataset.item, SMALL, W.closeUp(W.item(b.dataset.item), CARD_CELLS));
    choose(chosen);
  }

  list.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.bitp-item') : null;
    if (btn && buttons.includes(btn)) choose(btn, true);
  });
  if (other && globalThis.crypto && crypto.getRandomValues) {
    other.hidden = false;
    other.addEventListener('click', () => {
      seed = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
      drawAll();
    });
  }
  drawAll();
})();
