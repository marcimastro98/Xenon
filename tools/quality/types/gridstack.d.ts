// GridStack, the vendored grid engine (server/vendor/gridstack/gridstack-all.js, a global script).
// Only the part of its API that js/grid/dashboard-grid.js uses is declared here.
// Dev-only: never shipped, never loaded by the app.

/** One placed item, as the engine tracks it. */
interface GridStackNode {
  el?: GridItemHTMLElement;
  grid?: GridStack;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  minH?: number;
}

/** A grid item element: the engine hangs its node on it. */
type GridItemHTMLElement = HTMLElement & { gridstackNode?: GridStackNode };

/** The options js/grid/dashboard-grid.js passes to GridStack.init. */
interface GridStackOptions {
  column?: number;
  cellHeight?: number;
  margin?: number;
  float?: boolean;
  staticGrid?: boolean;
  disableDrag?: boolean;
  disableResize?: boolean;
  animate?: boolean;
  disableOneColumnMode?: boolean;
}

/** The geometry GridStack.update applies to one item. */
interface GridStackWidget {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  minH?: number;
}

interface GridStack {
  el: HTMLElement & { gridstack?: GridStack };
  engine: { nodes: GridStackNode[] };
  on(name: 'change' | 'added' | 'removed', callback: (event: Event, nodes: GridStackNode[]) => void): GridStack;
  on(name: 'drag' | 'dragstart' | 'dragstop' | 'resize' | 'resizestart' | 'resizestop', callback: (event: Event, el: GridItemHTMLElement) => void): GridStack;
  destroy(removeDOM?: boolean): GridStack;
  setStatic(val: boolean): GridStack;
  getGridItems(): GridItemHTMLElement[];
  makeWidget(el: HTMLElement): GridItemHTMLElement;
  update(el: HTMLElement, opt: GridStackWidget): GridStack;
  getRow(): number;
  getCellHeight(): number;
  cellHeight(val: number): GridStack;
}

declare var GridStack: {
  init(options?: GridStackOptions, elOrString?: HTMLElement | string): GridStack;
};
