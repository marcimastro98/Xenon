// The Deck's windows for census.mjs: a new key, the key editor's tabs, the mixer, the look, the smart profiles.
export const DECK_TARGETS = {
  'deck-editor': `(DeckEditor.open({ key: null, look: {}, onSave() {}, onDelete() {} }), 0)`,
  'deck-new': `(DeckEditor.open({ key: null, start: true, look: {}, onSave() {}, onDelete() {} }), 0)`,
  'deck-new-details': `(DeckEditor.open({ key: null, start: true, look: {}, onSave() {}, onDelete() {} }), setTimeout(() => { const box = document.querySelector('.deck-new-search'); box.value = 'airflowMode'; box.dispatchEvent(new Event('input')); document.querySelector('.deck-new-card').click(); }, 300), 0)`,
  'deck-editor-simple': `(DeckEditor.open({ key: null, look: {}, simple: true, needsShortcut: true, onSave() {} }), 0)`,
  'deck-mix': `(__mixer(), 0)`,
  'deck-editor-presets': `(() => { const list = [{ id: 'p1', name: 'Stream start', key: { title: 'Go', icon: 'mic' } }, { id: 'p2', name: 'A preset with a very long name that cannot fit', key: {} }, { id: 'p3', name: 'Mute all', key: {} }]; window.Deck.listKeyPresets = () => list; DeckEditor.open({ key: { id: 'k1', title: 'Stream on', action: { type: 'hotkey', keys: 'ctrl+shift+m' } }, look: {}, onSave() {}, onDelete() {}, onApplyStyle() {} }); return window.Deck.listKeyPresets === undefined; })()`,
  'deck-editor-multi': `(() => { DeckEditor.open({ key: null, look: {}, onSave() {}, onDelete() {} }); const add = () => [...document.querySelectorAll('.deck-ed-modal .deck-ed-addstep')].filter((n) => n.offsetParent)[0]; add().click(); add().click(); const pane = [...document.querySelectorAll('.deck-ed-pane')].find((n) => n.offsetParent); pane.scrollTop = pane.scrollHeight; return document.querySelectorAll('.deck-ed-step').length; })()`,
  'deck-asw-rules': `(() => { __deckAsw(document.body, 'deck'); const add = document.querySelector('.deck-asw .deck-ed-addstep'); add.click(); document.querySelector('.deck-asw .deck-ed-addstep').click(); document.querySelector('.deck-asw .deck-ed-addstep').click(); return document.querySelectorAll('.deck-asw-rule').length; })()`,
  'deck-editor-state': `(DeckEditor.open({ key: null, tab: 'state', look: {}, onSave() {}, onDelete() {} }), 0)`,
  'deck-editor-look': `(DeckEditor.open({ key: null, tab: 'look', look: {}, onSave() {}, onDelete() {} }), 0)`,
  'deck-editor-fx': `(DeckEditor.open({ key: null, tab: 'fx', look: {}, onSave() {}, onDelete() {} }), 0)`,
  'deck-editor-full': `(DeckEditor.open({ key: { id: 'k1', title: 'Stream on', icon: 'mic', color: '#3b82f6', action: { type: 'hotkey', keys: 'ctrl+shift+m' } }, look: {}, onSave() {}, onDelete() {}, onApplyStyle() {} }), 0)`,
  'deck-look': `(() => { const tile = document.querySelector('[data-tile-id^="deck"], .deck-tile, [data-tile="deck"]'); const id = tile && (tile.dataset.instanceId || tile.dataset.tileId || 'deck'); return __deckLook(tile || document.body, id, null), !!tile; })()`,
  'deck-asw': `(() => { const tile = document.querySelector('[data-tile-id^="deck"], .deck-tile, [data-tile="deck"]'); const id = tile && (tile.dataset.instanceId || tile.dataset.tileId || 'deck'); return __deckAsw(tile || document.body, id), !!tile; })()`,
};
