// iCUE's File System plugin (Filesystemprovider) for a converted widget: watchPath, unwatchPath and
// clearPaths, with fileChanged, fileContentDiff, fileAdded and fileRemoved as CORSAIR documents them.
// Xenon reads only what the manifest's `files` declares and the person approved (POST /sdk/files
// through the host), on a beat. Unconfirmed against iCUE, as other iCUE-compatible hosts do it: a
// watch first reports what is there (fileChanged for a file, fileAdded for each file of a folder),
// and a folder is watched one level deep. Registered in the kit (icue-kit.js).
(function () {
  'use strict';

  const kit = window.__xenonIcueKit;
  if (!kit) return;
  const BEAT_MS = 1500;
  const ITEMS_MAX = 16;
  const ANSWER_WAIT_MS = 10000;
  const [fileChanged, changedEmit] = kit.signal();
  const [fileContentDiff, diffEmit] = kit.signal();
  const [fileAdded, addedEmit] = kit.signal();
  const [fileRemoved, removedEmit] = kit.signal();
  // asked path → { mtime, content } for a file, { entries: Map(name → mtime) } for a folder.
  const watched = new Map();
  // A file inside a watched folder, read for fileAdded: absolute path → folder's asked path.
  const pendingAdds = new Map();
  let waiting = 0;
  let asks = 0;
  let started = false;

  const plugin = {
    fileChanged, fileContentDiff, fileAdded, fileRemoved,
    watchPath(p) { if (typeof p === 'string' && p && !watched.has(p)) { watched.set(p, null); look(); } },
    unwatchPath(p) { watched.delete(p); },
    clearPaths() { watched.clear(); pendingAdds.clear(); },
  };

  const lines = (text) => text.split(/\r?\n/);
  function diff(before, after) {
    const was = new Set(lines(before));
    const now = new Set(lines(after));
    return [lines(after).filter((l) => !was.has(l)), lines(before).filter((l) => !now.has(l))];
  }

  function onFile(asked, r) {
    const prev = watched.get(asked);
    if (typeof r.content !== 'string') return;   // unchanged since `since`
    watched.set(asked, { mtime: r.mtimeMs, content: r.content });
    changedEmit(r.path, r.content);
    if (!prev) return;   // the first report has nothing to compare with
    const [added, removed] = diff(prev.content, r.content);
    if (added.length || removed.length) diffEmit(r.path, added, removed);
  }

  function onFolder(asked, r) {
    const prev = watched.get(asked);
    const entries = new Map(r.entries.map((e) => [e.name, e.mtimeMs]));
    watched.set(asked, { entries });
    for (const [name] of entries) {
      if (!prev || !prev.entries.has(name)) pendingAdds.set(`${r.path}/${name}`, asked);
    }
    // Past Xenon's cap a folder lists only its newest files: one missing from the list may still be there.
    if (!prev || r.more) return;
    for (const [name] of prev.entries) {
      if (entries.has(name)) continue;
      const gone = `${r.path}/${name}`;
      // One that went before it was ever announced is never announced at all.
      if (!pendingAdds.delete(gone)) removedEmit(gone);
    }
  }

  function onAnswer(m) {
    if (m.id !== `icue-files-${asks}`) return;
    waiting = 0;
    for (const r of Array.isArray(m.items) ? m.items : []) {
      if (!r || typeof r.asked !== 'string') continue;
      if (pendingAdds.has(r.asked)) {
        if (r.error === 'later') continue;   // the answer was full: asked again on the next beat
        pendingAdds.delete(r.asked);
        if (r.ok && typeof r.content === 'string') addedEmit(r.path, r.content);
        continue;
      }
      if (!watched.has(r.asked) || !r.ok) continue;   // not watched any more, or not readable: iCUE says nothing
      if (r.kind === 'file') onFile(r.asked, r);
      else if (r.kind === 'folder' && Array.isArray(r.entries)) onFolder(r.asked, r);
    }
  }

  function look() {
    if (!started || (waiting && Date.now() - waiting < ANSWER_WAIT_MS)) return;
    const items = [];
    for (const [p, s] of watched) items.push({ path: p, since: s && Number.isFinite(s.mtime) ? s.mtime : undefined });
    for (const p of pendingAdds.keys()) items.push({ path: p });
    if (!items.length) return;
    asks += 1;
    waiting = Date.now();
    kit.post({ type: 'fileRead', id: `icue-files-${asks}`, items: items.slice(0, ITEMS_MAX) });
  }

  window.addEventListener('message', (e) => {
    if (e.source === window.parent && e.data && e.data.xenonSdk === 1 && e.data.type === 'file_result') onAnswer(e.data);
  });

  // Called by the bridge once the widget has its plugins; reads nothing without the `files` grant.
  function start(granted) {
    if (started || !granted.includes('files')) return;
    started = true;
    look();
    setInterval(look, BEAT_MS);
  }

  // No pushed stream: `files` is read on request, so the bridge must not wait for data from it.
  kit.plugins.Filesystemprovider = { plugin, streams: [], data() {}, start };
})();
