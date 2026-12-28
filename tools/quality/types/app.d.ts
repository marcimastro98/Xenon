// App-wide browser globals: toasts, saving a file, dialogs, updates, the AI entry points and the
// values the native shell puts on the page. All are defined in browser scripts the checker never
// reads, so each interface lists the members the checked files use.
// Dev-only: never shipped, never loaded by the app.

/** A toast (js/alerts/toast.js show). */
interface XenonToastOptions {
  /** 'info' (default), 'success', 'warning' or 'error'. */
  type?: string;
  title?: string;
  message?: string;
  duration?: number;
  rgb?: string;
  image?: string;
  iconUrl?: string;
  /** At most two buttons under the message. */
  actions?: Array<{ label: string; onClick: () => void; primary?: boolean; keepOpen?: boolean }>;
}

/** js/alerts/toast.js */
declare var XenonToast: {
  /** The toast's id, 0 when it is not shown (a layer page, a quiet hour). */
  show(opts: XenonToastOptions): number;
};

/** A file type offered by the save dialog (js/save-file.js). */
interface XenonSaveFileType {
  description: string;
  accept: Record<string, string[]>;
}

/** js/save-file.js */
declare var XenonSaveFile: {
  /** Where the person chose, a download where the browser has no picker, or cancelled. */
  save(opts: { name: string; types: XenonSaveFileType[]; make: () => Promise<Blob> }): Promise<'saved' | 'downloaded' | 'cancelled'>;
  JSON_TYPE: XenonSaveFileType;
  TEXT_TYPE: XenonSaveFileType;
};

/** js/dialog-focus.js */
declare var DialogFocus: {
  /** Keeps the focus inside `root` and answers Esc; returns what lets go. */
  hold(root: HTMLElement, opts: { start?: HTMLElement; onEsc?: () => void; leavesEsc?: () => boolean; leavesKeys?: () => boolean }): () => void;
  /** Where the reader and the keyboard are in a part about to be drawn again; what comes back puts both there. */
  placeOf(part: HTMLElement, scroller?: string): () => void;
};

/** js/capture-gallery/capture-gallery.js */
declare var CaptureGallery: {
  /** `id` opens the viewer on that capture; `filter` is '', 'video' or 'screenshot'. */
  open(opts?: { id?: string; filter?: string }): Promise<void>;
};

/** js/update/update.js */
declare var XenonUpdate: {
  /** The update server's answer, null when it could not be asked. */
  check(force?: boolean): Promise<{ updateAvailable?: boolean; [key: string]: unknown } | null>;
  /** The native app's update flow for a found update. */
  nativeOrchestrate(info: { updateAvailable?: boolean; [key: string]: unknown }): Promise<void>;
  /** An update for the dashboard, or for the native app left behind it. */
  hasUpdate(info: { updateAvailable?: boolean; [key: string]: unknown } | null): boolean;
};

/** js/update/update.js */
declare var XenonWhatsNew: {
  /** What's New of the running build, once it has been seen. */
  reopen(): Promise<void>;
};

/** js/ai/sheet-chat.js: the chat in the Xenon menu's own window. */
declare var SheetChat: {
  focus(): void;
  /** Asks the question a Deck key left on the server. */
  askWaiting(): Promise<void>;
};

/** js/ai/turns.js: asks Bit a question as a typed chat message. */
declare var aiAsk: (text: string) => void;
/** js/ai/panel.js */
declare var openAiPanel: () => void;
/** js/media/chat-and-album-color.js: the Chat tile, or Bit's card when no page shows it. */
declare var openMediaChat: () => void;

interface Window {
  /**
   * The core modules a page loaded (packages/core/src, `root.Xenon.<name>`). Declared on window only:
   * the core files build it through `globalThis`, each checked against its own exports.
   */
  Xenon?: {
    constants?: typeof import('../../../packages/core/src/constants.js');
  };
}

/** What the native shell can do, set by apps/native/src-tauri before the page loads; absent in a browser. */
declare var __XENON_NATIVE_CAPS__: {
  homeGestureToggle?: boolean;
  rdpToggle?: boolean;
  lowPowerGpu?: boolean;
  seeThroughWanted?: boolean;
  [key: string]: unknown;
} | undefined;

interface Window {
  /** js/settings-search/settings-search.js: only what the menu's open request uses. */
  SettingsSearch?: { revealId(id: string): void };
  /** js/bit-companion/companion.js: only what the menu's open request uses. */
  BitCompanion?: { pocket(o?: { sheet?: boolean }): void; room(): void };
  /** js/disk-widget/disk-window.js: loaded the first time it is asked for. */
  DiskWindow?: { open(): void; close(): void };
  /** js/grid/page-zoom.js: the window and media queries as the page lays out under the interface scale. */
  XenonPageZoom?: {
    measure(z: number): number;
    viewport(): { width: number; height: number };
    media(query: string): MediaQueryList;
    screenPerLayoutPx(): number;
  };
}
