// A widget drawn for fixed screens (`canvas` in its manifest, such as an imported iCUE widget, made
// for the slots of a Xeneon Edge): its frame is laid out at the size of the slot whose shape is
// nearest the tile's, and scaled to fit inside the tile, centered. The page then sees the exact
// size and aspect ratio it was written for (its own media queries pick the right layout), and the
// whole of it stays in view at any tile size. Pointer input follows the transform in the browser.
'use strict';

(() => {
  // Nearest in shape: the ratio compared on a log scale, so 2:1 and 1:2 are as far from 1:1. Sizes of
  // about the same shape (the Edge's small and large slots) go to the one nearest the tile's size.
  const SAME_SHAPE = 0.03;
  function nearest(canvas, width, height) {
    const shapeGap = (c) => Math.abs(Math.log(c.width / c.height) - Math.log(width / height));
    const scaleGap = (c) => Math.abs(Math.log(Math.min(width / c.width, height / c.height)));
    const best = Math.min(...canvas.map(shapeGap));
    const alike = canvas.filter((c) => shapeGap(c) - best <= SAME_SHAPE);
    return alike.reduce((a, c) => (scaleGap(c) < scaleGap(a) ? c : a));
  }

  function layout(box, frame, canvas) {
    const width = box.clientWidth;
    const height = box.clientHeight;
    if (!width || !height) return;
    const c = nearest(canvas, width, height);
    const scale = Math.min(width / c.width, height / c.height);
    frame.style.width = `${c.width}px`;
    frame.style.height = `${c.height}px`;
    frame.style.transform = `translate(${(width - c.width * scale) / 2}px, ${(height - c.height * scale) / 2}px) scale(${scale})`;
  }

  // Called for every mounted frame: a body that held a canvas widget before gives the class back.
  /** @param {HTMLElement} box the tile body the frame fills @param {HTMLIFrameElement} frame */
  function attach(box, frame, canvas) {
    const fixed = Array.isArray(canvas) && canvas.length > 0 && typeof ResizeObserver !== 'undefined';
    box.classList.toggle('cw-canvas', fixed);
    if (!fixed) return;
    frame.classList.add('cw-frame--canvas');
    const ro = new ResizeObserver(() => {
      if (!frame.isConnected) { ro.disconnect(); return; }
      layout(box, frame, canvas);
    });
    ro.observe(box);
    layout(box, frame, canvas);
  }

  window.CustomWidgetCanvasFit = { attach, nearest };
})();
