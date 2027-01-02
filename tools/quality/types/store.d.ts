// The Store, share codes and supporter globals of the dashboard. Modules node also requires are typed
// from their own exports; browser-only APIs list the members the checked files use.
// Dev-only: never shipped, never loaded by the app.

/** An installed SDK package, as the server lists it (server/widget-sdk/manifest-normalize.js). */
type SdkPackage = ReturnType<typeof import('../../../server/widget-sdk/manifest-normalize.js')['normalizeManifest']>['manifest'];

/** One install receipt (ContentInstalls.normalizeContentInstalls). */
type ContentInstallRecord = ReturnType<typeof import('../../../server/js/store-catalog/content-installs.js')['normalizeContentInstalls']>[number];

/** js/store-catalog/content-installs.js */
declare var ContentInstalls: typeof import('../../../server/js/store-catalog/content-installs.js');
/** js/presets/share-link-privacy.js */
declare var ShareLinkPrivacy: typeof import('../../../server/js/presets/share-link-privacy.js');

/** js/custom-widget/custom-widget.js (window.CustomWidget). */
declare var CustomWidget: {
  /** The package list; `force` fetches it again. */
  getPackages(force?: boolean): Promise<{ packages: SdkPackage[]; invalid: Array<{ id: string; reason: string }>; skipped: number }>;
  /** The last fetched packages, without asking the server. */
  cachedPackages(): SdkPackage[];
  /** Asks the user, one dialog after the other, for what each package needs. */
  requestGrants(pkgs: Array<SdkPackage | string>): void;
  /** Drops what the user approved for a package whose code was replaced. */
  forgetGrant(pkgId: string): void;
  /** Resets a tile to "no widget chosen". */
  clearAssign(instId: string): void;
  /** Puts each named package in the custom tile a page just created; the package ids bound. */
  bindPackages(pairs: Array<{ instance: string; pkg: string }>): string[];
  /** A Store widget in a new tile on a page (the current one by default); null when it cannot be placed. */
  addToPage(pkgId: string, pageId?: string): string | null;
};

/** The options js/presets/preset-share.js gives BuySheet.mount: the import dialog's own nodes. */
interface BuySheetOptions {
  modal: HTMLElement;
  overlay: HTMLElement;
  close: () => void;
  item: { name: string; [key: string]: unknown };
  price: number;
  sparksOnly: boolean;
  box: HTMLInputElement;
  buy: HTMLButtonElement;
  more: HTMLElement;
  other: HTMLElement;
  code: HTMLElement;
  codeNote: HTMLElement;
  open: HTMLElement;
  note?: HTMLElement | null;
  joinHref: string;
  /** The Store's key that was pressed: it opens past the pass, on what the key said. */
  start?: 'only' | 'code';
  onBack: () => void;
}

/** What the import dialog tells the sheet on every change (js/store-catalog/buy-sheet.js sync). */
interface BuySheetState {
  known: boolean;
  selling: boolean;
  sparksOnly: boolean;
  opens: boolean;
  opensText: string;
  trial: boolean;
  member: boolean;
  canPay: boolean;
  typing: boolean;
  typed: string;
}

/** js/store-catalog/buy-sheet.js: buying a drop with Sparks, inside the import dialog. */
declare var BuySheet: {
  mount(o: BuySheetOptions): {
    sync(state: BuySheetState): void;
    askTick(): void;
    busy(waiting: boolean): void;
    setHeld(n: number | null): void;
    /** False when the sheet was closed meanwhile. */
    finish(r: { bought: boolean; balance: number | null; emailed: boolean }): Promise<boolean>;
    destroy(): void;
  };
};

/** js/community-gallery/community-gallery.js (the Store). */
declare var CommunityGallery: {
  /** A kind ('widget', 'ambient', ...) or a view ('__installed', '__sparks', ...). */
  open(filterKind?: string): void;
  openEntryById(id: string): Promise<void>;
  openSupporters(): Promise<void>;
  openSparks(): void;
};

/** js/store-catalog/place-installed.js */
declare var PlaceInstalled: {
  /** The toast's "put it on the screen" offer for installed widgets, or null when there is no screen to offer. */
  onScreenOption(all: string[]): Promise<{ only: boolean; message: string; action: { label: string; onClick: () => void } } | null>;
  /**
   * Puts freshly installed widgets where they belong: `link` (the Maker placed it already), `single`
   * (one widget, placed now), `theme` and `pump` (the import's choices). `fallback` gets the rest.
   */
  useInstalled(pkgs: SdkPackage[], opts?: { link?: boolean; single?: boolean; theme?: boolean; pump?: boolean },
    fallback?: (left: SdkPackage[]) => void): void;
};

/** js/store-supporters/trial-pass-ui.js */
declare var TrialPass: {
  /** A day and month in the app's language. */
  dateText(ms: number): string;
  openTry(source: string, opts?: { entry?: string; onCode?: (code: string) => void }): void;
  /** The hub's latest word on the trial. */
  refresh(): Promise<unknown>;
};

/** js/store-supporters/supporter-pass.js: the ticket every invitation to join shows. */
declare var SupporterPass: {
  /** The ticket small, as a data: image. */
  icon(): string;
  /** What joining costs, the year first, as every key says it; '' on a page without the prices. */
  price(): string;
  /** Makes a button or a link a key of an invitation, its price or its terms small under it. */
  key<T extends HTMLElement>(node: T, terms?: string): T;
  /** Makes a button or a link the supporter ticket: 'offer' to join, 'week' for the free week, 'on' once had. */
  ticket<T extends HTMLElement>(node: T, o: { kind?: 'offer' | 'week' | 'on'; terms?: string; small?: boolean; bit?: boolean }): T;
};

/** js/store-supporters/xenon-credits.js (Sparks). */
declare var XenonCredits: {
  /** The Store's Sparks tab. */
  openShop(): void;
  /** The balance again; `force` skips the short cache. */
  refresh(force?: boolean): Promise<unknown>;
};

/** Where a share code came from, as the Store, the Installed list and the AI pass it to the import dialog. */
interface PresetImportSource {
  source?: string;
  sourceId?: string;
  sourceVersion?: string;
  /** The Store's key that was pressed: 'only' buys this piece alone, 'code' opens the field. */
  /** 'review' goes on by itself to what the pack may do, once a kept code opens it. */
  start?: 'only' | 'code' | 'review';
  perfWarning?: boolean;
  official?: boolean;
  trial?: boolean;
  copyNo?: number;
  /** An AI draft: the dialog opens through the drafts tray. */
  draft?: boolean;
  /** Put an imported widget straight on the screen. */
  place?: boolean;
  owner?: { entryId: string; [key: string]: unknown } | null;
}

type PresetShareModule = typeof import('../../../server/js/presets/preset-share.js');

/** js/presets/preset-share.js: its exports plus the dialogs. */
declare var PresetShare: Pick<PresetShareModule, 'encodePreset' | 'decodePreset' | 'peekLocked' | 'themeImportPatch' | 'sanitizeDeckProfile'> & {
  exportTheme(): Promise<void>;
  exportPage(): void;
  exportCurrentPage(): void;
  exportDeck(): void;
  exportBundle(): Promise<void>;
  exportBg(): void;
  exportTopbar(): void;
  /** Opens the file picker for the icons to share. */
  exportIcons(): void;
  /** Opens the file picker for the sounds to share. */
  exportSounds(): void;
  exportWidget(): Promise<void>;
  exportAmbient(): Promise<void>;
  exportAmbientLayout(sceneId: string): Promise<void>;
  exportWidgetPkg(pkg: SdkPackage): void;
  shareDeckProfile(profileObj: object): Promise<void>;
  openExport(): void;
  openImport(prefill?: string, sourceMeta?: PresetImportSource): void;
  /** Updates something already owned: 'dialog', 'opened', 'current' or 'none'. */
  updateOwned(prefill: string, sourceMeta?: PresetImportSource): Promise<string>;
  /** Removes what one receipt installed; false when nothing was removed or the person said no. */
  uninstallContent(record: ContentInstallRecord, opts?: { skipConfirm?: boolean; keepTiles?: boolean; restoreThemeId?: string }): Promise<boolean>;
  /** "Media x3, Theme" for a receipt's resources. */
  installResourceSummary(resources: ContentInstallRecord['resources']): string;
  /** One receipt for what was imported before receipts existed, or null. */
  legacyImportRecord(records: ContentInstallRecord[], packages: SdkPackage[]): Promise<ContentInstallRecord | null>;
  buildModal(titleText: string, onClose?: () => void): { body: HTMLElement; close: () => void; overlay: HTMLElement; modal: HTMLElement };
  /** The live look, as a theme share code carries it. */
  currentTheme(): Record<string, unknown>;
  currentThemeImported(): boolean;
};

/** js/presets/share-card.js */
declare var ShareCard: {
  open(opts: { kind?: string; name?: string; code?: string; galleryId?: string; author?: string; source?: string }): Promise<void>;
};
