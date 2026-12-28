// Edits to the keys of a Deck page: set, size, move, carry to another page, add and remove pages.
// Made by js/deck/deck-model.js, which exports each of these as its own (DeckModel.setKeyAt...).
// Every one takes a config and gives back a NEW normalized one. How keys of several sizes share a
// page is js/deck/key-size.js.
'use strict';

(() => {
  const make = (base) => {
    const { KeySize, clampInt, cloneConfig, normalizeDeckConfig, reshapeDeckConfig, profileOf, folderAtPath, emptyPage, eachFolderPage } = base;

    // The page a cloned config's nav points at, with its profile (which owns the grid).
    function pageAt(cfg, nav) {
      const profile = profileOf(cfg, nav?.profileId);
      const folder = folderAtPath(cfg, profile.id, nav?.path);
      const pageIndex = clampInt(nav?.pageIndex, 0, folder.pages.length - 1, 0);
      return { profile, folder, pageIndex, page: folder.pages[pageIndex] };
    }

    // A page as KeySize leaves it: a row it added is a row of the whole profile, and the keys it has
    // no room for go to the next page with a place, or to a new one.
    function takePage(at, out) {
      const { profile, folder, pageIndex } = at;
      at.page.keys = out.keys;
      if (out.rows > profile.rows) growRows(profile, out.rows);
      for (const key of out.spill) {
        const { w, h } = KeySize.spanOf(key);
        let index = folder.pages.findIndex((page, i) => i > pageIndex && KeySize.freeSlot(page.keys, profile.cols, profile.rows, w, h) >= 0);
        if (index < 0) index = folder.pages.push(emptyPage(profile.cols * profile.rows)) - 1;
        const keys = folder.pages[index].keys;
        keys[KeySize.freeSlot(keys, profile.cols, profile.rows, w, h)] = key;
      }
    }

    function growRows(profile, rows) {
      const slots = profile.cols * rows;
      const grow = (folder) => folder.pages.forEach((page) => {
        while (page.keys.length < slots) page.keys.push(null);
        page.keys.forEach((key) => { if (key?.kind === 'folder' && key.folder) grow(key.folder); });
      });
      grow(profile.root);
      profile.rows = rows;
    }

    // Set (rawKey) or clear (rawKey=null) the slot at the resolved folder+page.
    // Returns a NEW normalized config; the input is not mutated.
    function setKeyAt(config, nav, slotIndex, rawKey) {
      const cfg = cloneConfig(normalizeDeckConfig(config));
      const folder = folderAtPath(cfg, nav?.profileId || cfg.activeProfile, nav?.path);
      const pageIndex = clampInt(nav?.pageIndex, 0, folder.pages.length - 1, 0);
      const keys = folder.pages[pageIndex].keys;
      if (slotIndex >= 0 && slotIndex < keys.length) keys[slotIndex] = rawKey || null;
      return normalizeDeckConfig(cfg);
    }

    // Save an edited or new key at slotIndex, at the size it asks for: the keys it grows over move, as
    // when its corner is dragged. Returns a NEW normalized config.
    function putKeyAt(config, nav, slotIndex, rawKey) {
      const { w, h } = KeySize.spanOf(rawKey);
      const before = slotSpot(config, nav, slotIndex)?.key;
      const was = KeySize.spanOf(before);
      if (!rawKey || (w === was.w && h === was.h)) return setKeyAt(config, nav, slotIndex, rawKey);
      const placed = setKeyAt(config, nav, slotIndex, { ...rawKey, w: was.w, h: was.h });
      return setKeySize(placed, nav, slotIndex, w, h).config;
    }

    // A slot named by another page (the Xenon menu's window edits a key of a Deck placed
    // on the screen) → { config, key }, or null when its profile, a folder on the way or
    // its page is gone: setKeyAt would fall back to another page and change the wrong
    // key. An auto-fitted tile can show more slots than the stored grid, where setKeyAt
    // would drop the edit: the rows grow and every key keeps its index. Never mutates.
    function slotSpot(config, nav, slotIndex) {
      let cfg = normalizeDeckConfig(config);
      const profile = cfg.profiles.find((p) => p.id === nav?.profileId);
      if (!profile || !Number.isInteger(slotIndex) || slotIndex < 0) return null;
      if (slotIndex >= profile.cols * profile.rows) {
        cfg = reshapeDeckConfig(cfg, profile.cols, Math.ceil((slotIndex + 1) / profile.cols), { preserve: true, profileId: profile.id });
      }
      let folder = profileOf(cfg, profile.id).root;
      for (const id of (Array.isArray(nav.path) ? nav.path : [])) {
        const holder = folder.pages.flatMap((page) => page.keys).find((key) => key && key.kind === 'folder' && key.id === id);
        if (!holder) return null;
        folder = holder.folder;
      }
      const page = folder.pages[nav.pageIndex];
      if (!page || slotIndex >= page.keys.length) return null;
      return { config: cfg, key: page.keys[slotIndex] || null };
    }

    // Carry the key at indexA to indexB (edit-mode drag). What it lands on takes its place, as a swap;
    // with keys of several sizes, js/deck/key-size.js says who goes where. No-op out of range.
    function swapKeysAt(config, nav, indexA, indexB) {
      const cfg = cloneConfig(normalizeDeckConfig(config));
      const at = pageAt(cfg, nav);
      const { keys } = at.page;
      if (indexA === indexB || !(indexA >= 0 && indexA < keys.length && indexB >= 0 && indexB < keys.length)) return normalizeDeckConfig(cfg);
      const from = keys[indexA] ? indexA : indexB;
      const to = from === indexA ? indexB : indexA;
      takePage(at, KeySize.move(keys, at.profile.cols, at.profile.rows, from, to));
      return normalizeDeckConfig(cfg);
    }

    // The key at slotIndex takes w x h cells. The ones it covers move, never go: a free place, a new
    // row, then another page. → { config, slot }: its corner may have moved back inside the grid.
    function setKeySize(config, nav, slotIndex, w, h) {
      const cfg = cloneConfig(normalizeDeckConfig(config));
      const at = pageAt(cfg, nav);
      if (!at.page.keys[slotIndex]) return { config: normalizeDeckConfig(cfg), slot: slotIndex };
      delete at.profile.flow;   // arranged by hand from here on
      const out = KeySize.resize(at.page.keys, at.profile.cols, at.profile.rows, slotIndex, w, h);
      takePage(at, out);
      return { config: normalizeDeckConfig(cfg), slot: out.slot };
    }

    // A page drawn in this tile's shape (KeySize.drawn) becomes the saved one, with the shape it is for:
    // what is edited is then what is on screen. The profile's other pages go on the same columns.
    // The same config back when it is so already, or when a page would not fit.
    function ownDrawing(config, nav, box) {
      const now = pageAt(config, nav);
      const { cols, rows, madeFor } = now.profile;
      const open = KeySize.freeCells(KeySize.rectsOf(now.page.keys, cols), cols, rows).length;
      const drawing = KeySize.drawn(now.page.keys, cols, rows, box, open, madeFor);
      if (KeySize.suits(box, madeFor)) return config;
      const cfg = cloneConfig(config);
      const { profile, page } = pageAt(cfg, nav);
      profile.madeFor = box.w / box.h;
      if (drawing.saved) return normalizeDeckConfig(cfg);
      const pages = [];
      eachFolderPage(profile.root, (each) => pages.push(each));
      page.keys = KeySize.toKeys(KeySize.drawn(page.keys, cols, rows, box, open).rects.filter((r) => r.key), drawing.cols, drawing.rows);
      const others = pages.filter((each) => each !== page).map((each) => ({ each, laid: KeySize.regrid(each.keys, cols, drawing.cols, drawing.rows) }));
      if (others.some(({ laid }) => laid.spill.length)) return config;
      const height = Math.max(drawing.rows, ...others.map(({ laid }) => laid.rows));
      for (const { each, laid } of others) each.keys = laid.keys;
      profile.cols = drawing.cols;
      profile.rows = height;
      return normalizeDeckConfig(cfg);
    }

    // Resolve a cross-page move to { folder, sourcePage, targetSlot }, or null when it
    // cannot happen: no key in the source slot, target page missing or the same one, or
    // the target page already full. Shared by canMoveKeyToPage and moveKeyToPage so the
    // answer the view offers and the mutation it triggers can never disagree.
    // A full target page is REFUSED rather than grown: appending past the page's slots
    // would make normalizeProfile grow the shape to fit, silently reshaping every page
    // of the profile (a 3x2 deck becomes 3x3) to accommodate one dropped key.
    function planPageMove(cfg, nav, slotIndex, targetPageIndex) {
      const folder = folderAtPath(cfg, nav?.profileId, nav?.path);
      const sourcePage = clampInt(nav?.pageIndex, 0, folder.pages.length - 1, 0);
      if (!Number.isInteger(targetPageIndex) || targetPageIndex < 0 || targetPageIndex >= folder.pages.length) return null;
      if (targetPageIndex === sourcePage) return null;
      const keys = folder.pages[sourcePage].keys;
      if (!(slotIndex >= 0 && slotIndex < keys.length) || !keys[slotIndex]) return null;
      const { cols, rows } = profileOf(cfg, nav?.profileId);
      const { w, h } = KeySize.spanOf(keys[slotIndex]);
      const targetSlot = KeySize.freeSlot(folder.pages[targetPageIndex].keys, cols, rows, w, h);
      if (targetSlot < 0) return null;
      return { folder, sourcePage, targetSlot };
    }

    // Whether dragging the key at slotIndex onto targetPageIndex would move it. The
    // view asks BEFORE offering the drop, so a page with no room never lights up as a
    // target and the drag falls back to a plain in-page reorder.
    function canMoveKeyToPage(config, nav, slotIndex, targetPageIndex) {
      return planPageMove(normalizeDeckConfig(config), nav, slotIndex, targetPageIndex) != null;
    }

    // Move the key at slotIndex to the first free slot of another page in the same
    // folder (edit-mode drag onto a pager arrow). No-op when the move is refused —
    // see planPageMove. Returns a NEW normalized config; the input is not mutated.
    function moveKeyToPage(config, nav, slotIndex, targetPageIndex) {
      const cfg = cloneConfig(normalizeDeckConfig(config));
      const plan = planPageMove(cfg, nav, slotIndex, targetPageIndex);
      if (plan) {
        const source = plan.folder.pages[plan.sourcePage].keys;
        plan.folder.pages[targetPageIndex].keys[plan.targetSlot] = source[slotIndex];
        source[slotIndex] = null;
      }
      return normalizeDeckConfig(cfg);
    }

    // Append an empty page to the resolved folder, sized to the OWNING profile's
    // grid. Returns a NEW normalized config.
    function addPageAt(config, nav) {
      const cfg = cloneConfig(normalizeDeckConfig(config));
      const profile = profileOf(cfg, nav?.profileId);
      const folder = folderAtPath(cfg, profile.id, nav?.path);
      folder.pages.push(emptyPage(profile.cols * profile.rows));
      return normalizeDeckConfig(cfg);
    }

    // The first empty slot of the active profile's top pages, for a key made outside
    // a grid (the Xenon menu's keys): a full grid gets a new page, so a key always
    // has a place. → { config, nav, slot }; `config` is new only when it grew.
    function firstFreeSlot(config, w = 1, h = 1) {
      const cfg = normalizeDeckConfig(config);
      const profileId = cfg.activeProfile;
      const nav = (pageIndex) => ({ profileId, path: [], pageIndex });
      const { cols, rows } = profileOf(cfg, profileId);
      const pages = folderAtPath(cfg, profileId, []).pages;
      for (let i = 0; i < pages.length; i++) {
        const slot = KeySize.freeSlot(pages[i].keys, cols, rows, w, h);
        if (slot >= 0) return { config: cfg, nav: nav(i), slot };
      }
      return { config: addPageAt(cfg, nav(0)), nav: nav(pages.length), slot: 0 };
    }

    // Where a key sits among the top pages of a profile. → { nav, slot } or null.
    function findTopKey(config, keyId) {
      const cfg = normalizeDeckConfig(config);
      for (const profile of cfg.profiles) {
        const pages = profile.root.pages;
        for (let i = 0; i < pages.length; i++) {
          const slot = pages[i].keys.findIndex((key) => key && key.id === keyId);
          if (slot >= 0) return { nav: { profileId: profile.id, path: [], pageIndex: i }, slot };
        }
      }
      return null;
    }

    // Remove the page at pageIndex from the resolved folder, keeping at least one.
    // Returns a NEW normalized config.
    function removePageAt(config, nav, pageIndex) {
      const cfg = cloneConfig(normalizeDeckConfig(config));
      const folder = folderAtPath(cfg, nav?.profileId || cfg.activeProfile, nav?.path);
      if (folder.pages.length > 1 && pageIndex >= 0 && pageIndex < folder.pages.length) {
        folder.pages.splice(pageIndex, 1);
      }
      return normalizeDeckConfig(cfg);
    }

    return { ownDrawing, setKeyAt, putKeyAt, slotSpot, setKeySize, swapKeysAt, canMoveKeyToPage, moveKeyToPage, addPageAt, firstFreeSlot, findTopKey, removePageAt };
  };

  if (typeof window !== 'undefined') window.DeckPageEdits = make;
  if (typeof module !== 'undefined' && module.exports) module.exports = make;
})();
