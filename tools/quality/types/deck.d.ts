// The Deck's browser globals (js/deck/*.js) and the action catalogs it shares with the server.
// The modules node also requires are typed from their own exports; window.Deck is defined only in
// browser scripts the checker never reads, so its interface lists the members the checked files use.
// Dev-only: never shipped, never loaded by the app.

/** js/deck/deck-model.js */
declare var DeckModel: typeof import('../../../server/js/deck/deck-model.js');
/** js/deck/deck-actions.js */
declare var DeckKeySize: typeof import('../../../server/js/deck/key-size.js');

declare var DeckLiveCardsModel: typeof import('../../../server/js/deck/live-cards-model.js');

declare var DeckPageEdits: typeof import('../../../server/js/deck/page-edits.js');

declare var DeckTriggerSteps: typeof import('../../../server/js/deck/trigger-steps.js');

declare var DeckActions: typeof import('../../../server/js/deck/deck-actions.js');
/** js/deck/deck-shortcuts.js */
declare var DeckShortcuts: typeof import('../../../server/js/deck/deck-shortcuts.js');
/** js/deck/record-scope.js */
declare var DeckRecordScope: typeof import('../../../server/js/deck/record-scope.js');
/** js/deck/deck-icons.js */
declare var DeckIcons: typeof import('../../../server/js/deck/deck-icons.js');
/** js/store-catalog/deck-store.js */
declare var DeckStore: typeof import('../../../server/js/store-catalog/deck-store.js');
/** js/performance/performance-actions.js */
declare var PerfActions: typeof import('../../../server/js/performance/performance-actions.js');
/** js/performance/game-ignore.js */
declare var GameIgnore: typeof import('../../../server/js/performance/game-ignore.js');
/** js/capabilities/capability-catalog.js */
declare var CapabilityCatalog: typeof import('../../../server/js/capabilities/capability-catalog.js');

/** A Deck profile (DeckModel.getProfile). */
type DeckProfile = ReturnType<typeof import('../../../server/js/deck/deck-model.js')['getProfile']>;

/** One Deck slot to edit, as js/grid/dashboard-open.js reads it from the Xenon menu. */
interface DeckSlotRequest {
  deck: string;
  profile: string;
  /** Folder key ids from the root, joined by '.'. */
  path: string;
  page: string;
  slot: string;
}

/** js/deck/deck.js: runs one client-side action of a key claimed on the server (main.js). */
declare var DeckClientRun: (action: Parameters<typeof import('../../../server/js/deck/deck-actions.js')['validateAction']>[0]) => Promise<boolean>;

/** js/deck/deck.js (window.Deck), with the reads of js/deck/store-reads.js. */
declare var Deck: {
  /** Opens the editor on a key of the `keys` Deck (a key made from the Xenon menu). */
  openMacro(keyId?: string): Promise<void>;
  /** Opens the editor on one slot of a Deck on the screen. */
  openSlot(req: DeckSlotRequest): Promise<void>;
  /** Drops a removed copy's stored config; never the base Deck. */
  forgetInstance(instanceId: string): void;
  /** The Deck tiles on the dashboard, as import targets. */
  listDeckTargets(): Array<{ instanceId: string; label: string; profiles: number }>;
  /** Every non-empty profile across every stored Deck (the share picker). */
  listAllDeckProfiles(): Array<{ instanceId: string; profileId: string; name: string; keys: number; imported: boolean; installId: string }>;
  /** A deep copy of a profile for export, with its effective look; null when it is gone. */
  getProfileTemplate(instanceId: string, profileId: string): DeckProfile | null;
  /** Lands a shared profile on a Deck, or in the profile library when no Deck is on the dashboard. */
  importSharedProfile(instanceId: string, profile: object, installId?: string): {
    ok: boolean;
    /** Added to the Deck `instanceId` as its active profile. */
    added?: boolean;
    instanceId?: string;
    profileId?: string;
    /** No Deck on the dashboard: saved in the profile library as `presetId`. */
    savedAsPreset?: boolean;
    presetId?: string;
  };
  /** The imported profiles and library presets, for the content manager. */
  listImportedResources(): {
    profiles: Array<{ instanceId: string; profileId: string; installId: string }>;
    presets: Array<{ presetId: string; installId: string }>;
  };
  /** Removes what one receipt installed (or, `legacy`, entries imported before receipts); the count removed. */
  removeImportedResources(
    resources: { deckProfiles?: Array<{ instanceId: string; profileId: string }>; deckPresetIds?: string[] },
    installId: string, legacy?: boolean): number;
};
