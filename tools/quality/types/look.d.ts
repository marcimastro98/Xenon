// Look, ambient and small shared-model globals of the dashboard. Most are browser + node modules,
// typed from their own exports; the rest are browser-only and list the members the checked files use.
// Dev-only: never shipped, never loaded by the app.

/** js/look/bg-guard.js */
declare var BgGuard: typeof import('../../../server/js/look/bg-guard.js');
/** js/look/bg-bit.js: the person's Bit for a code background that reads it. */
declare var BgBit: Pick<typeof import('../../../server/js/look/bg-bit.js'), 'wants'> & {
  /** A frame just loaded: it gets the Bit now and whenever the Bit changes. */
  attach(frame: HTMLIFrameElement, code: string): void;
};
/** What js/look/bg-bit.js reads of the Bit engine (window.Xenon). */
interface BgBitEngine {
  bit?: {
    clip(id: string): { id: string; frames: { ms: number }[] } | null;
    renderFrame(clip: object, i: number, opts: { look?: object }): { layers: object[] };
  };
  bitCells?: {
    FINE: number;
    cells(layers: object[], per?: number): Map<string, string>;
    grid(maps: Map<string, string>[], box: object): { palette: string[]; frames: string[][] } | null;
  };
  bitLook?: { lookOf(genes: object, opts: { worn: object[] }): object };
  bitGenome?: { decode(seed: string): object };
  bitWardrobe?: { addItems(items: object[]): void; outfit(worn: string[]): object[] };
}
/** What js/look/bg-bit.js reads of the person's Bit (BitApp.state()). */
interface BgBitState { hatched?: boolean; everywhere?: boolean; seed?: string; worn?: string[]; items?: { id?: string }[] }
/** js/look/tile-decor-presets.js */
declare var TileDecorPresets: typeof import('../../../server/js/look/tile-decor-presets.js');
declare var TileDecorLight: typeof import('../../../server/js/look/tile-decor-light.js');
/** js/look/tile-decor-schema.js */
declare var TileDecorSchema: typeof import('../../../server/js/look/tile-decor-schema.js');
/** js/look/tile-material.js */
declare var TileMaterial: typeof import('../../../server/js/look/tile-material.js');
/** js/look/tile-shape-presets.js */
declare var TileShapePresets: typeof import('../../../server/js/look/tile-shape-presets.js');
declare var TileShapeFrame: typeof import('../../../server/js/look/tile-shape-frame.js');
declare var TileAsk: typeof import('../../../server/js/look/tile-ask.js');
/** js/look/palette-model.js */
declare var PaletteModel: typeof import('../../../server/js/look/palette-model.js');
/** js/topbar/topbar-look.js */
declare var TopbarLook: typeof import('../../../server/js/topbar/topbar-look.js');
/** js/presets/topbar-share.js */
declare var TopbarShare: typeof import('../../../server/js/presets/topbar-share.js');
/** js/ambient-scene.js */
declare var AmbientScene: typeof import('../../../server/js/ambient-scene.js');
/** js/system/sensor-history.js */
declare var SensorHistory: typeof import('../../../server/js/system/sensor-history.js');
/** js/system/sensor-sources.js */
declare var SensorSources: typeof import('../../../server/js/system/sensor-sources.js');
/** js/vitals/vitals-pet-core.js */
declare var VitalsPetCore: typeof import('../../../server/js/vitals/vitals-pet-core.js');
/** js/smart-home/smart-home-order.js */
declare var SmartHomeOrder: typeof import('../../../server/js/smart-home/smart-home-order.js');
/** js/grid/page-target.js */
declare var PageTarget: typeof import('../../../server/js/grid/page-target.js');

/** js/windows-tiles/slideshow-widget.js: its exports plus the tile's runtime. */
declare var SlideshowWidget: typeof import('../../../server/js/windows-tiles/slideshow-widget.js') & {
  renderWidgets(): void;
  /** Re-reads the folder after its save reached the server. */
  refreshFolderNow(): void;
};

/** The options of CustomBg.buildSrcdoc and makeFrame. */
interface CustomBgFrameOptions {
  /** 'back' (default), 'front' or 'both'. */
  layer?: string;
  /** Time zero shared by a background and its front layer. */
  epoch?: number | null;
}

/** js/custom-bg.js: its exports plus the runtime that mounts the sandboxed frame. */
declare var CustomBg: Pick<typeof import('../../../server/js/custom-bg.js'),
  'buildSrcdoc' | 'sanitizeBgAssets' | 'sanitizeBgFps' | 'hasFront' | 'ASSET_MAX_COUNT' | 'ASSET_MAX_CHARS'
  | 'ASSETS_TOTAL_MAX' | 'FPS_MIN' | 'FPS_MAX' | 'FPS_DEFAULT'> & {
  /** Mounts `code` as the animated background, or clears it when empty. */
  apply(code: string, assets?: Record<string, string>, fps?: number, guard?: boolean, lay?: 'back' | 'both'): void;
  /** Asks the frame for one fresh paint. */
  repaint(): void;
  /** One sandboxed backdrop frame; `onLoad` gets null when the snippet replaced its own document. */
  makeFrame(code: string, assets: Record<string, string>, fps: number, guard: boolean, opts: CustomBgFrameOptions,
    onLoad: (frame: HTMLIFrameElement | null) => void): HTMLIFrameElement;
  /** True while the host keeps the backdrop still (game, performance, idle, frozen overlay). */
  hostPaused(): boolean;
  /** Tells the settings editor a frame's status: null when clean, else `{ k, m }`. */
  relayStatus(err: { k?: string; m?: string } | null, where: 'front' | 'back'): void;
  slowLevel(): number;
  epoch(): number | null;
  ASSET_DATA_RE: RegExp;
};

/** js/ambient/ambient-canvas.js: the import preview builds a scene with the screensaver's own code. */
declare var AmbientCanvas: {
  preview: {
    /** One positioned component, or null for an unknown kind. */
    buildItem(comp: object, opts?: { noSdkFrame?: boolean }): { el: HTMLElement; [key: string]: unknown } | null;
    /** The scene's background layer, never playing a video. */
    buildBg(bg: object): HTMLElement;
    /** One update pass for a dynamic component. */
    update<T>(item: T): T;
  };
};

/** js/ambient/ambient-freeze.js: holds the animated backdrops still while an overlay is up. */
declare var ambientFreeze: ((token: string, on: boolean) => void) & {
  /** Who holds the freeze. */
  tokens(): string[];
  reportScreens(): void;
};
