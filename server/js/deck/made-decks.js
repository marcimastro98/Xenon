// Decks and keys made for the person: by Bit (the configure_deck and genesis_setup_deck tools) and by
// a starter layout. They say what each key does and how large it is; where it goes is decided here.
'use strict';

window.DeckMadeDecks = (wrapper) => {
  const { durableConfig, getConfig, saveConfig, navOf, renderAll, showDeckToast, forgetForeground, tr } = wrapper;
  const KEYS_MAX = 32;
  const PAGES_MAX = 3;      // a grid that would need more pages than this was a mistake: the balanced one
  const AUTO_ROWS_MAX = 5;

  const instanceOf = (spec) => (typeof spec.instance === 'string' && spec.instance) || 'deck';
  const wantedDim = (v) => { const n = Math.round(Number(v)); return n >= 1 ? Math.min(window.DeckModel.DECK_MAX, n) : 0; };

  // The grid for these keys: the one asked for while it makes sense, else a balanced one (4 cells ->
  // 2x2, 6 -> 3x2, 8 -> 4x2), with rows added until the large keys share one page.
  function gridFor(keys, spec) {
    const Size = window.DeckKeySize;
    const spans = keys.map(Size.spanOf);
    const cells = spans.reduce((sum, { w, h }) => sum + w * h, 0);
    let rows = Math.max(cells <= 3 ? 1 : cells <= 8 ? 2 : 3, ...spans.map((s) => s.h));
    const cols = Math.min(window.DeckModel.DECK_MAX, Math.max(Math.ceil(cells / rows), ...spans.map((s) => s.w)));
    const wantCols = wantedDim(spec.cols) || cols;
    const wantRows = wantedDim(spec.rows) || rows;
    if (wantCols * wantRows * PAGES_MAX >= cells && (spec.cols || spec.rows)) return { cols: wantCols, rows: wantRows };
    while (rows < AUTO_ROWS_MAX && Size.lay(keys, cols, rows).length > 1) rows += 1;
    return { cols, rows };
  }

  // A new profile with these keys, shown at once. `spec.instanceId` is the Deck tile it is for (a copy
  // has its own id), so a Deck the person set up on another page is never touched. The keys are raw:
  // normalizeDeckConfig re-validates everything before it is saved.
  function applyGenesisDeck(spec) {
    const M = window.DeckModel;
    if (!M || !spec || !Array.isArray(spec.keys) || !spec.keys.length) return false;
    const instanceId = (typeof spec.instanceId === 'string' && spec.instanceId) || 'deck';
    const keys = spec.keys.slice(0, KEYS_MAX);
    const { cols, rows } = gridFor(keys, spec);
    // The durable config, never the one auto-fitted for drawing: the other profiles keep their grids.
    const cfg = durableConfig(instanceId);
    // A Deck with no key yet gets this as its only profile, not beside an empty "Profile 1".
    const empty = !cfg.profiles.some((p) => p.root.pages.some((page) => page.keys.some(Boolean)));
    let next = M.addProfile(cfg, spec.profile);
    if (empty) next = M.normalizeDeckConfig({ ...next, profiles: next.profiles.filter((p) => p.id === next.activeProfile) });
    const prof = next.profiles.find((p) => p.id === next.activeProfile);
    if (!prof) return false;
    Object.assign(prof, { cols, rows, root: { pages: window.DeckKeySize.lay(keys, cols, rows).map((page) => ({ keys: page })) } });
    if (spec.fit === false) prof.flow = true;   // a starter Deck: its keys take each screen's shape
    if (spec.look && typeof spec.look === 'object') prof.look = spec.look;
    // fit: false = a Deck that was empty keeps this grid, so the keys fill the tile.
    saveConfig(instanceId, M.normalizeDeckConfig(spec.fit === false && empty ? { ...next, autoFit: false } : next));
    showFrom(instanceId, 0, prof.name);
    return true;
  }

  function showFrom(instanceId, pageIndex, name) {
    Object.assign(navOf(instanceId), { path: [], pageIndex });
    renderAll();
    if (name) showDeckToast(tr('deck_added', '{name}').replace('{name}', name));
  }

  // ── Bit's keys ──

  // Action types the assistant may not put on a key. It can be talked into things by what it reads,
  // and a key it builds is pressed later by a person who trusts its title ("Mute" that runs a
  // script): scripts, typed text, webhooks and app links are added by the person, in the Deck editor.
  const AI_DECK_REFUSED = new Set(['runScript', 'typeText', 'webhook', 'openAppLink']);
  const AI_KEY_MODES = ['momentary', 'repeat'];
  const AI_LOOK_FIELDS = ['litRing', 'dimOff'];

  // How an AI key answers a press: a switch (tap on, `off` on the second tap),
  // a key that acts while held (press/release, or tap repeating), or one that
  // asks for a second tap first. normalizeKeyBehavior keeps only what fits.
  function aiKeyBehavior(k, key, trig, toSteps) {
    if (AI_KEY_MODES.includes(k.mode)) key.mode = k.mode;
    else if (k.toggle === true) key.toggle = true;
    if (k.confirm === true) key.confirm = true;
    const extra = { tapOff: k.off, press: k.press, release: k.release };
    for (const [slot, list] of Object.entries(extra)) {
      const steps = toSteps(list);
      if (steps.length) trig[slot] = window.DeckActions.compactTrigger(steps);
    }
  }

  // The whole profile's on/off cues (Deck style → Lit keys).
  function aiLookPatch(look) {
    const patch = {};
    for (const f of AI_LOOK_FIELDS) if (typeof look?.[f] === 'boolean') patch[f] = look[f];
    return Object.keys(patch).length ? patch : null;
  }

  // A name from the Deck's own icon library draws in the Deck's look; anything
  // else is taken as an emoji.
  function aiIcon(raw) {
    const v = String(raw || '').trim();
    if (!v) return null;
    if (window.DeckIcons?.has(v)) return { type: 'builtin', value: v };
    return { type: 'emoji', value: v.slice(0, 8) };
  }

  // Typed actions as steps, each checked; `refused` collects the types that are the person's to add.
  function aiSteps(list, refused) {
    return (Array.isArray(list) ? list : (list ? [list] : []))
      .map((a) => ({ action: window.DeckActions.validateAction(a), delayMs: a?.delayMs, when: a?.when }))
      .filter(({ action }) => {
        if (!action) return false;
        if (AI_DECK_REFUSED.has(action.type)) { refused.add(action.type); return false; }
        return true;
      });
  }

  // One key as Bit describes it → a raw Deck key, or null when it would do and show nothing.
  function aiKey(k, refused) {
    if (!k || typeof k !== 'object') return null;
    const key = { kind: k.kind === 'slider' ? 'slider' : 'action', title: String(k.title || '').slice(0, 40), w: k.w, h: k.h };
    const icon = aiIcon(k.icon);
    if (icon) key.icon = icon;
    if (k.color) key.bg = String(k.color).slice(0, 9);
    if (key.kind === 'slider') {
      key.slider = k.slider;   // normalizeSlider re-validates (invalid → key drops)
      return k.slider && typeof k.slider === 'object' ? key : null;
    }
    if (window.DeckLiveCardsModel.isShow(k.show)) key.show = k.show;
    const toSteps = (list) => aiSteps(list, refused);
    const trig = {};
    for (const [slot, list] of Object.entries({ tap: k.actions || k.action, double: k.double, hold: k.hold })) {
      const trigger = window.DeckActions.compactTrigger(toSteps(list));
      if (trigger) trig[slot] = trigger;
    }
    aiKeyBehavior(k, key, trig, toSteps);
    if (!Object.keys(trig).length && !window.DeckLiveCardsModel.cardOf(key)) return null;
    key.triggers = trig;
    if (k.state && typeof k.state === 'object') key.state = k.state;
    if (k.live && typeof k.live === 'object') key.live = k.live;
    if (k.stateStyle && typeof k.stateStyle === 'object') key.stateStyle = Object.assign({}, k.stateStyle, { icon: aiIcon(k.stateStyle.icon) || undefined });
    if (k.unlit === true) key.unlit = true;
    return key;
  }

  // "Add a key to my Deck": each key takes the next free place of the profile in use
  // (a new page when it is full); its grid, its look and its other keys stay as they are.
  function addAiKeysToCurrent(instanceId, keys) {
    const M = window.DeckModel;
    let cfg = durableConfig(instanceId);
    let spot = null;
    for (const key of keys) {
      const { w, h } = window.DeckKeySize.spanOf(key);
      spot = M.firstFreeSlot(cfg, w, h);
      cfg = M.setKeyAt(spot.config, spot.nav, spot.slot, key);
    }
    saveConfig(instanceId, cfg);
    showFrom(instanceId, spot.nav.pageIndex, cfg.profiles.find((p) => p.id === spot.nav.profileId)?.name);
    return true;
  }

  function newAiProfile(instanceId, spec, keys) {
    const M = window.DeckModel;
    const made = applyGenesisDeck({ instanceId, profile: String(spec.profileName || 'AI Deck').slice(0, 40), cols: spec.cols, rows: spec.rows, keys });
    const look = made ? aiLookPatch(spec.look) : null;
    if (look) {
      const cfg = getConfig(instanceId);
      saveConfig(instanceId, M.setProfileLook(cfg, cfg.activeProfile, look));
      renderAll();
    }
    return made;
  }

  // The configure_deck tool, with the FULL action catalog: every action re-validated through
  // DeckActions.validateAction, every key through normalizeDeckConfig. Returns { ok, ... } so that Bit
  // can say what really happened.
  function applyAiDeck(spec) {
    if (!window.DeckActions || !window.DeckModel || !spec || typeof spec !== 'object') return { ok: false, error: 'bad_spec' };
    const refusedTypes = new Set();
    const instanceId = instanceOf(spec);
    const keys = (Array.isArray(spec.keys) ? spec.keys.slice(0, KEYS_MAX) : []).map((k) => aiKey(k, refusedTypes)).filter(Boolean);
    let applied = false;
    if (keys.length && spec.addTo === 'current') {
      applied = addAiKeysToCurrent(instanceId, keys);
    } else if (keys.length) {
      applied = newAiProfile(instanceId, spec, keys);
    }
    // Optional Smart-Profiles rules ride the same call ("switch to it when OBS
    // is focused"). normalizeAutoSwitch re-validates; display-only at runtime.
    if (spec.autoSwitch && typeof spec.autoSwitch === 'object') {
      saveConfig(instanceId, window.DeckModel.normalizeDeckConfig({ ...window.DeckModel.cloneConfig(getConfig(instanceId)), autoSwitch: spec.autoSwitch }));
      forgetForeground();
      renderAll();
      applied = true;
    }
    const refused = refusedTypes.size ? { refused: [...refusedTypes], note: 'scripts, typed text and webhooks are added by the user in the Deck editor' } : {};
    return applied ? { ok: true, keys: keys.length, ...refused } : { ok: false, error: keys.length ? 'apply_failed' : 'no_valid_keys', ...refused };
  }

  return { applyGenesisDeck, applyAiDeck };
};
