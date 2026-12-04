// The dashboard's settings globals, as the browser scripts define them (js/settings/*.js, js/i18n.js,
// js/utils/*.js: classic scripts, one shared global scope). The type checker reads only the files the
// server or a test requires, so these declarations tell it what those files may use.
// Dev-only: never shipped, never loaded by the app.

/** A custom UI font (js/settings/normalize-look.js sanitizeUiFont). */
interface HubUiFont {
  url: string;
  name: string;
  version: string;
}

/** A picture or video wallpaper (js/settings/normalize-look.js sanitizeBackgroundMedia). */
interface HubBackgroundMedia {
  url: string;
  name: string;
  type: string;
  version: string;
  imported?: boolean;
  installId?: string;
}

/** The code-drawn background (js/settings/normalize-look.js normalizeBgCustom). */
interface HubBgCustom {
  enabled: boolean;
  name: string;
  code: string;
  assets: ReturnType<typeof import('../../../server/js/custom-bg.js')['sanitizeBgAssets']>;
  fps: number;
  imported?: boolean;
  installId?: string;
}

/** The screensaver and animated wallpaper (js/settings/normalize-ambient-weather.js normalizeAmbientMode). */
interface HubAmbientMode {
  enabled: boolean;
  idleMinutes: number;
  /** 'builtin', an SDK package id, "canvas:<id>" or "theme:<id>". */
  sceneId: string;
  wallpaper: boolean;
  saverMinutes: number;
  screens: ReturnType<typeof import('../../../server/js/ambient/screen-scene-model.js')['normalizeScreens']>;
  byScreen: ReturnType<typeof import('../../../server/js/ambient/screen-scene-model.js')['normalizeByScreen']>;
  openOnStartup: boolean;
}

/** One saved look in the theme gallery (js/settings/normalize-look.js normalizeCustomThemes). */
interface HubThemeCard {
  id: string;
  name: string;
  styleMode?: string;
  uiFont?: HubUiFont | null;
  backgroundMedia?: HubBackgroundMedia | null;
  bgCustom?: HubBgCustom;
  topbarLook?: ReturnType<typeof import('../../../server/js/topbar/topbar-look.js')['themePart']>;
  /** Set when the look came in someone else's share code (ContentInstalls.themeCardMark). */
  imported?: boolean;
  installId?: string;
  /** The rest of THEME_SETTING_KEYS (js/settings/default-look.js), read key by key. */
  [key: string]: unknown;
}

/** A built-in style card (js/settings/settings.js BUILTIN_THEMES). */
interface HubBuiltinTheme {
  readonly id: string;
  readonly nameKey: string;
  readonly skin: string;
  readonly accent: string;
  readonly background: string;
  readonly text: string;
}

/** What one SDK package was granted (js/settings/normalize-widgets-feeds.js normalizeSdkWidgets). */
interface HubSdkGrant {
  streams: string[];
  actions: string[];
  hosts: string[];
  hooks: string[];
  handlers: string[];
  [key: string]: unknown;
}

/**
 * The normalized settings (js/settings/normalize-settings.js normalizeSettings): the fields the
 * checked files read are named; every other one is read key by key.
 */
interface HubSettings {
  rev?: number;
  styleMode?: string;
  uiFont?: HubUiFont | null;
  backgroundMedia?: HubBackgroundMedia | null;
  bgCustom?: HubBgCustom;
  ambientMode?: HubAmbientMode;
  ambientScenes?: ReturnType<typeof import('../../../server/js/ambient-scene.js')['normalizeScenes']>;
  catalogStats?: boolean;
  dashboardLayout?: DashboardLayout;
  dashboardPresets?: ReturnType<typeof import('../../../server/js/presets/dashboard-presets.js')['normalizePresets']>;
  customThemes?: HubThemeCard[];
  contentInstalls?: ReturnType<typeof import('../../../server/js/store-catalog/content-installs.js')['normalizeContentInstalls']>;
  sdkWidgets?: { assign: Record<string, string>; grants: Record<string, HubSdkGrant>; [key: string]: unknown };
  slideshow?: ReturnType<typeof import('../../../server/js/windows-tiles/slideshow-widget.js')['sanitizeSlideshow']>;
  topbarLook?: ReturnType<typeof import('../../../server/js/topbar/topbar-look.js')['normalize']>;
  topbarClock?: { actions?: Array<{ id: string; [key: string]: unknown }>; [key: string]: unknown };
  [key: string]: unknown;
}

/** settingsPrompt() options (js/settings/modal.js). */
interface SettingsPromptOptions {
  type?: 'text' | 'confirm';
  title?: string;
  message?: string;
  /** Lines under the message, each written as text. */
  lines?: string[];
  value?: string;
  placeholder?: string;
  maxLength?: number;
  okLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  cautious?: boolean;
}

/** The live settings (js/settings/settings.js, a top-level `let`: not on window). */
declare let hubSettings: HubSettings;
/** js/settings/settings.js */
declare const BUILTIN_THEMES: readonly HubBuiltinTheme[];
/** Every built-in tile id (js/settings/allowed-values.js). */
declare const DASHBOARD_WIDGET_IDS: readonly string[];

/** js/settings/normalize-settings.js */
declare function normalizeSettings(source: unknown): HubSettings;
/** js/settings/save.js: `server: false` keeps the save on this device. */
declare function saveHubSettings(options?: { server?: boolean }): void;
/** js/settings/apply.js */
declare function applyHubSettings(): void;
/** js/settings/controls.js */
declare function syncSettingsControls(): void;
/** js/settings/background-effects.js */
declare function syncBgFxControls(): void;
/** js/settings/modal.js: the entered text, true for a confirm, null when cancelled. */
declare function settingsPrompt(opts: SettingsPromptOptions): Promise<string | true | null>;
/** js/settings/modal.js */
declare function openSettings(category?: string): void;
/** js/utils/page-and-text.js */
declare function openSettingsCategory(cat: string): void;
/** js/utils/page-and-text.js: this page is the Xenon menu's own window (`/?panel=sheet`). */
declare function isSheetPage(): boolean;
/** js/utils/time-and-format.js */
declare function moveNode<T extends Node>(parent: Node, node: T, ref?: Node | null): T;
/** js/settings/background-media.js: the font's url with its cache-busting version. */
declare function getFontSource(font: HubUiFont): string;
/** js/settings/ambient.js */
declare function updateAmbientSetting(key: string, value: unknown): void;
/** js/settings/ambient-scenes.js */
declare function onAmbientScenesChanged(): void;
/** js/settings/topbar-order.js: the two keys to merge, without the removed packages' buttons. */
declare function withoutSdkTopbarButtons(settings: HubSettings, pkgIds: string[]): { topbarClock: HubSettings['topbarClock']; topbarLook: HubSettings['topbarLook'] };
/** js/settings/topbar-clock.js: `share` comes from TopbarShare.read(). */
declare function applyTopbarSetup(share: ReturnType<typeof import('../../../server/js/presets/topbar-share.js')['read']>): void;
/** js/settings/theme-gallery.js */
declare function getCustomThemes(): HubThemeCard[];
/** js/settings/theme-gallery.js */
declare function findActiveThemeId(): string;
/** js/settings/theme-gallery.js: a gallery id, or a whole look snapshotCurrentTheme() took. */
declare function applyThemeById(id: string | Partial<HubSettings>): void;
/** js/settings/theme-gallery.js: the live look, every THEME_SETTING_KEYS field and the bar's style. */
declare function snapshotCurrentTheme(): Partial<HubSettings>;
/** js/settings/theme-gallery.js: the new card, or null when the same look is saved already. */
declare function saveImportedThemeCard(name: string, installId?: string): HubThemeCard | null;
/** js/i18n.js: the text for `key` in the chosen language, English, or the key itself. */
declare function t(key: string): string;
