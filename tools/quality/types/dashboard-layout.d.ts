// The dashboard layout and the modules that place tiles on its pages, as the browser scripts expose
// them. A module that node can also require is typed from its own exports (`typeof import`), so the
// types follow the code. For an API defined only in a browser script the checker never reads, the
// interface lists the members the checked files use.
// Dev-only: never shipped, never loaded by the app.

/** A tile's per-tile look (DashboardInstances.normalizeTileStyle). */
type DashboardTileStyle = ReturnType<typeof import('../../../server/js/dashboard-instances.js')['normalizeTileStyle']>;

/** One built-in tile's place, in grid cells (js/settings/normalize-dashboard.js normalizeDashboardGeom). */
interface DashboardWidgetGeom {
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  page: string;
  style?: DashboardTileStyle;
}

/** A tab group: several tiles sharing one place (normalizeDashboardGroups). */
interface DashboardGroup {
  id: string;
  members: string[];
  active: string;
  x: number;
  y: number;
  w: number;
  h: number;
  page: string;
  seeded: boolean;
  autoTabByMedia: boolean;
  style?: DashboardTileStyle;
}

/** A page of the dashboard (normalizeDashboardPages); an imported page carries its receipt. */
interface DashboardPage {
  id: string;
  name: string;
  nameKey?: string;
  imported?: boolean;
  installId?: string;
  /** The rows it was arranged on by hand (js/tile-arrange/); absent, its lowest tile decides. */
  rows?: number;
  /** The rows it had before that: a phone sizes its tiles by them. */
  baseRows?: number;
}

/** The normalized layout (js/settings/normalize-dashboard.js normalizeDashboardLayout). */
interface DashboardLayout {
  widgets: Record<string, DashboardWidgetGeom>;
  cards: Record<string, Record<string, { order: number; size: string | null; visible: boolean }>>;
  pages: DashboardPage[];
  copies: ReturnType<typeof import('../../../server/js/dashboard-instances.js')['normalizeCopies']>;
  groups: Record<string, DashboardGroup>;
  tabs: { order: string[]; active: string };
  calendarTabs: { order: string[]; active: string };
  mediaView: { active: string };
  topbarHidden: boolean;
  timerAddCollapsed: boolean;
  gridCols: number;
  portrait: ReturnType<typeof import('../../../server/js/grid/dashboard-portrait.js')['normalizePortrait']>;
}

/** js/dashboard-layout/layout-store-and-dock.js */
declare function getDashboardLayout(): DashboardLayout;
/** js/dashboard-layout/layout-store-and-dock.js: `status: false` saves without the "Saved" note. */
declare function saveDashboardLayout(layout: DashboardLayout, options?: { server?: boolean; status?: boolean }): void;
/** js/dashboard-layout/edit-mode.js */
declare function applyDashboardLayout(): void;
/** js/dashboard-layout/presets-section-and-tile-decor.js */
declare function refreshDashboardLayoutEditor(): void;
/** js/dashboard-layout/dock-and-presets.js */
declare function getDashboardPresets(): HubSettings['dashboardPresets'];
/** js/dashboard-layout/dock-and-presets.js */
declare function setDashboardPresets(list: HubSettings['dashboardPresets']): void;
/** js/dashboard-layout/dock-and-presets.js: undefined when the preset is gone. */
declare function insertDashboardPreset(presetId: string): ReturnType<typeof import('../../../server/js/presets/dashboard-presets.js')['insertPreset']> | undefined;
/** js/dashboard-layout/dock-and-presets.js, also on window: save one tile (or tab group) as a preset. */
declare function saveTilePreset(gsId: string): void;
/** js/look/tile-style-editor.js: the tile style window for one tile. */
declare var openTileStyleEditor: (id: string) => void;
/** js/dashboard-pages/dashboard-pages.js: how many pages a layout may have. */
declare const DASHBOARD_PAGES_MAX: number;

/** js/grid/dashboard-grid.js: the pure helpers node also requires, plus the GridStack runtime. */
type DashboardGridApi = Pick<typeof import('../../../server/js/grid/dashboard-grid.js'),
  'addWidgetToPage' | 'sizeForHint' | 'fitsOnPage' | 'packPageItems' | 'availableWidgets' | 'addableWidgetIds'
  | 'firstFreeSlot' | 'largestFreeRect' | 'resolveLayoutOverlaps' | 'GRID_COLUMNS'> & {
  mountPageGrid(pageId: string, gridEl: HTMLElement): GridStack | null;
  /** Destroys the grids of pages not in the list. */
  pruneGrids(validPageIds: string[]): void;
  setEditing(on: boolean): void;
  syncStatic(): void;
  serialize(): void;
  applyWidgetGeometry(grid: GridStack, el: GridItemHTMLElement, pref: { x: number; y: number; w: number; h: number }): void;
  /** Moves every tile about to be re-placed below the page, keyed by grid id. */
  parkForPlacement(targets: Record<string, { x: number; y: number; w: number; h: number }>): void;
  fitGridHeights(): void;
  refreshPageAddAffordances(): void;
  ensureTileHandles(): void;
  forEachInstance(widgetId: string, fn: (root: Element) => void): void;
  removePlacement(gsId: string): void;
  /** The page a grid element draws. */
  pageOfGrid(gridEl: Element): string | null;
  /** Draws a page's tiles, saving nothing. */
  placeTiles(pageId: string, rects: TileRects, rows?: number, before?: number): void;
  /** Draws a page as it is saved. */
  drawPage(pageId: string): void;
  /** Saves and draws a page arranged by hand; without `rows` it keeps its own. */
  arrangePage(pageId: string, rects: TileRects, rows?: number, baseRows?: number): void;
};
type TileRects = Record<string, { x: number; y: number; w: number; h: number }>;

/** js/tile-arrange/arrange-model.js and arrange-templates.js: pure, node requires them too. */
declare var ArrangeModel: typeof import('../../../server/js/tile-arrange/arrange-model.js');
declare var ArrangeTemplates: typeof import('../../../server/js/tile-arrange/arrange-templates.js');
/** js/tile-arrange/arrange-seams.js, and arrange-panel.js for the edit bar. */
/** The arranging of a page by hand (js/tile-arrange/arrange-apply.js), as the other scripts use it. */
declare var ArrangeApply: {
  /** How much of one of its rows of before a row of this page is. */
  rowShare(gridEl: Element): number;
};
/** The honeycomb (js/comb/): its faces, where they sit, what they say, how they are drawn; a page, its edit mode, Bit's request, the screen. */
declare var CombFaces: any;
declare var CombModel: any;
declare var CombRead: any;
declare var CombDraw: any;
declare var CombView: { refresh(): void; close(): void; openTile(tile: Element, from: HTMLElement): void; nameOf(face: string, member?: string): string; viewOf(pageId: string): any };
declare var CombEdit: any;
/** A tile that says one thing in its shape (js/comb/): the knob's arithmetic, the knob, and the dials on the page. */
declare var DialModel: any;
declare var DialKnob: { add(parts: any, name: string): void; light(change: { brightness?: number; enabled?: boolean }): Promise<void>; nudge(face: string, by: number): number | null };
declare var TileDial: { dress(tile: Element, style: any): void; kindOf(tile: Element | null | undefined, preset: string): string };
declare var CombAsk: { run(args: any): void; fill(pageId: string, faces: string[]): void; FIRST: string[] };
declare var CombDesk: { atom(w: any): HTMLElement; renderWidgets(): void };
declare var TileArrange: {
  /** Draws the bars between tiles again where the tiles moved. */
  refresh(options?: { anew?: boolean }): void;
  nextSize(item: Element): void;
  undo(): void;
  canUndo(): boolean;
  forget(): void;
  dockKeys(): HTMLElement[];
  editing(on: boolean): void;
};
/** js/tile-arrange/text-size.js: a widget's own text and key size. */
declare var TileTextSize: {
  /** The edit bar's "Aa" button, or null for a widget with a zoom of its own. */
  button(item: Element | null): HTMLButtonElement | null;
  close(): void;
  paint(el: HTMLElement, style: DashboardTileStyle): boolean;
  scaleAt(node: Element | null): number;
  stepFrom(now: number, by: number): number;
};
declare var DashboardGrid: DashboardGridApi;

/** js/grid/dashboard-portrait.js: its exports plus the two that read the screen. */
declare var PageRoom: typeof import('../../../server/js/grid/page-room.js');
declare var DashboardPortrait: typeof import('../../../server/js/grid/dashboard-portrait.js') & {
  isActive(): boolean;
  /** The plan for this screen, or null when the screen is not vertical. */
  activePlan(layout: DashboardLayout): ReturnType<typeof import('../../../server/js/grid/dashboard-portrait.js')['planPortrait']> | null;
};

/** js/dashboard-instances.js */
declare var DashboardInstances: typeof import('../../../server/js/dashboard-instances.js');
/** js/presets/dashboard-presets.js */
declare var DashboardPresets: typeof import('../../../server/js/presets/dashboard-presets.js');
/** js/presets/preset-tile-data.js */
declare var PresetTileData: typeof import('../../../server/js/presets/preset-tile-data.js');

/** js/phone/phone-view.js: the stacked phone and tablet layouts. */
declare var PhoneView: Pick<typeof import('../../../server/js/phone/phone-view.js'), 'readingOrder'> & {
  init(): void;
  sync(): void;
  enable(mode: 'phone' | 'tablet' | 'column'): void;
  disable(): void;
  /** True for both stacked modes. */
  isActive(): boolean;
  mode(): 'phone' | 'tablet' | 'column' | null;
  /** True while the vertical layout is drawn. */
  isPortrait(): boolean;
  /** A dock button for a feature with no top bar button; `remove: true` takes it away. */
  addDockAction(spec: { id: string; glyph: string; key: string; run: () => void; icon?: string; short?: string; remove?: boolean }): void;
  setPreference(v: 'auto' | 'on' | 'off'): void;
  getPreference(): 'auto' | 'on' | 'off';
};

/** js/grid/dashboard-pager.js (browser part). */
declare var DashboardPager: {
  /** The page on screen, or null before the pager has pages. */
  getCurrentPage(): string | null;
  goToPage(id: string): void;
};

/** js/dashboard-pages/pager.js through js/dashboard-pages/dashboard-pages.js. */
declare var DashboardPages: {
  rebuild(): void;
  /** false when the page is not removed (asked and refused, or not this receipt's page). */
  remove(id: string, options?: { skipConfirm?: boolean; replaceLast?: boolean; legacy?: boolean; installId?: string; skipReceipt?: boolean }): boolean;
};

/** js/grid/dashboard-palette.js */
declare var DashboardPalette: {
  /** `tabTargetMember` adds the chosen tile as a tab of that tile instead of on the page. */
  open(pageId: string | null, anchorEl: HTMLElement, opts?: { tabTargetMember?: string }): void;
};

/** js/dashboard-tabgroups/group-tile.js through js/dashboard-tabgroups/dashboard-tabgroups.js. */
declare var DashboardTabGroups: {
  /** Merges a dragged tile onto a target tile as a tab; false when nothing merged. */
  mergeOnDrop(draggedWidgetId: string, targetWidgetId: string): boolean;
  /** The id of the group holding the tile, or null. */
  widgetGroupOf(groups: DashboardLayout['groups'], widgetId: string): string | null;
  /** Takes one tile out of its group; a group left with one tile dissolves. */
  extractMember(layout: DashboardLayout, gid: string, memberId: string): { extracted: boolean; dissolved: boolean };
};

/** js/topbar/topbar-minimal.js */
declare var TopbarMinimal: {
  apply(): void;
  /** Re-tags the tiles under the floating island. */
  reflowIsland(): void;
};
