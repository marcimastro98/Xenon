// A widget reading the files its manifest declares (`files`): the host checks the person's `files`
// grant and the pace, then asks POST /sdk/files (widget-sdk/routes-files.js), which checks both again
// against the manifest and reads. The answer goes back to the frame as `file_result`. The consent
// dialog lists every declared path (label()).
(() => {
  'use strict';

  const MIN_INTERVAL_MS = 500;   // per widget: a watcher's beat is about a second and a half
  const ITEMS_MAX = 16;

  async function relay(entry, grant, msg, post, api) {
    const id = (typeof msg.id === 'string' || typeof msg.id === 'number') ? msg.id : null;
    const reply = (extra) => post(entry, Object.assign({ type: 'file_result', id }, extra));
    if (!grant.streams.includes('files')) { reply({ ok: false, error: 'not_allowed' }); return; }
    const now = Date.now();
    if (now - (entry.lastFileRead || 0) < MIN_INTERVAL_MS) { reply({ ok: false, error: 'rate_limited' }); return; }
    entry.lastFileRead = now;
    const items = (Array.isArray(msg.items) ? msg.items : []).slice(0, ITEMS_MAX)
      .filter((it) => it && typeof it.path === 'string' && it.path.length <= 300)
      .map((it) => ({ path: it.path, since: Number.isFinite(it.since) ? it.since : undefined }));
    const d = await api('/sdk/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pkg: entry.pkgId, items }),
    });
    if (!d) { reply({ ok: false, error: 'offline' }); return; }
    reply({ ok: !!d.ok, items: Array.isArray(d.items) ? d.items : [], error: d.error });
  }

  // A declared entry in the consent dialog: the path as the manifest names it, a folder marked.
  // `<Documents>/notes` reads as "Documents/notes": the person's own folder, without the manifest's brackets.
  const label = (f) => {
    const shown = String(f?.path || '').replace(/^<([A-Za-z]+)>/, '$1');
    return f?.kind === 'folder' ? `${shown}/` : shown;
  };

  window.CustomWidgetFileRelay = { relay, label };
})();
