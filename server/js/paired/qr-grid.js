// A QR code for a phone to open, drawn as a grid of cells: the step that brings a phone in
// (js/usage-ask/phone-step.js). The code is short (~40 characters, so few and big modules) and the
// panel has a fixed size: cells stay crisp at any pixel ratio with no scaling arithmetic of ours.
(() => {
  'use strict';

  const SRC = 'js/vendor/qrcode.js';   // the generator the share card uses too: no asset of its own
  let lib = null;

  function load() {
    if (window.qrcode) return Promise.resolve(window.qrcode);
    lib ||= new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = SRC;
      tag.onload = () => resolve(window.qrcode || null);
      tag.onerror = () => { lib = null; reject(new Error('qr lib failed to load')); };
      document.head.append(tag);
    });
    return lib;
  }

  function gridOf(make, text) {
    const qr = make(0, 'M');   // version 0 = the smallest that fits
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const grid = document.createElement('div');
    grid.className = 'ra-qr-grid';
    grid.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
    for (let i = 0; i < n * n; i += 1) {
      const cell = document.createElement('i');
      if (qr.isDark(Math.floor(i / n), i % n)) cell.className = 'on';
      grid.append(cell);
    }
    return grid;
  }

  /**
   * Draws `text` in `box`. With no code to draw it says `failed` there: the code to type is always
   * beside it, so an empty square with no explanation never is.
   * @returns {Promise<boolean>} whether the code is there to scan
   */
  async function draw(box, text, failed) {
    box.textContent = '';
    try {
      const make = await load();
      if (!make) throw new Error('no qr lib');
      box.replaceChildren(gridOf(make, text));
      return true;
    } catch (err) {
      console.warn('[qr] not drawn:', err.message);
      const said = document.createElement('div');
      said.className = 'ra-qr-fail';
      said.textContent = failed;
      box.replaceChildren(said);
      return false;
    }
  }

  window.QrGrid = Object.freeze({ load, draw });
})();
