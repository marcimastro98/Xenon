'use strict';

// The honeycomb as a widget on the screen, outside the dashboard: one box, as many hexagons as the
// person ticked (`faces` of the layer widget), laid out again whenever the box changes size. Drawn by
// every layer page, light or full (js/layers/layer-host.js). There is no dashboard under it to open a
// widget from, so only the keys of music and volume do something.
(() => {
  const boards = new Set();   // { root, parts: Map(face -> parts) }

  const shown = () => (document.hidden ? [] : [...boards].filter((b) => b.root.isConnected).flatMap((b) => [...b.parts.values()]));
  const { repaint, follow } = window.CombDraw.live('comb-desk', shown);

  function place(board) {
    const { clientWidth: width, clientHeight: height } = board.root;
    if (width && height) window.CombDraw.place(board.root, [...board.parts.values()].map((parts) => parts.root), { width, height });
  }

  function fill(board, faces) {
    const next = new Map();
    for (const face of faces) {
      const parts = board.parts.get(face) || window.CombDraw.make({ face }, board.root);
      parts.cell = { face };
      board.root.append(parts.root);   // in the order they are saved
      next.set(face, parts);
      window.CombDraw.paint(parts);
    }
    for (const [face, parts] of board.parts) if (!next.has(face)) parts.root.remove();
    board.parts = next;
    place(board);
  }

  /** The node of the layer widget `w`, kept by its id. */
  function atom(w) {
    let board = [...boards].find((b) => b.root.dataset.layerComb === w.id);
    if (!board) {
      const root = document.createElement('section');
      root.className = 'comb comb-desk';
      root.dataset.dashboardWidget = 'comb';
      root.dataset.layerComb = w.id;
      board = { root, parts: new Map() };
      boards.add(board);
      const sized = board;
      new ResizeObserver(() => place(sized)).observe(root);
    }
    const faces = w.faces.filter((face) => window.CombFaces.IDS.includes(face));
    if ([...board.parts.keys()].join() !== faces.join()) fill(board, faces);
    requestAnimationFrame(follow);   // once the page has taken it in
    return board.root;
  }

  window.CombDesk = { atom, renderWidgets: () => { repaint(); follow(); } };
})();
