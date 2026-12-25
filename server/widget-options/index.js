'use strict';
// The values a person chose for each Store widget's own options (options.js), kept in
// DATA_DIR/widget-options.json and handed to the widget in `init.options`. Read once at
// start, then kept in memory: the package list and the menu ask for them synchronously.
// A change is written atomically, then announced (`sdk_options`), and every surface
// mounts that widget again with the new values.

const path = require('path');
const fsp = require('fs').promises;
const { writeFileAtomic } = require('../files/atomic-write');
const Options = require('./options.js');
const WidgetMedia = require('../widget-media/store.js');
const Places = require('./places.js');

// deps: { dataDir, packages() → Promise<[{ id, name, options }]>, announce(pkgId), lang() → the app's
// language }
const HERE_RECHECK_MS = 2 * 60 * 1000;   // how often the PC's place is asked again (places.js keeps it)

function createWidgetOptions({ dataDir, packages, announce, lang = () => 'en' }) {
  const file = path.join(dataDir, 'widget-options.json');
  let stored = {};
  let loaded = null;

  function load() {
    if (!loaded) {
      loaded = fsp.readFile(file, 'utf8')
        .then((raw) => { stored = Options.normalizeStored(JSON.parse(raw)); })
        .catch(() => { stored = {}; });   // missing or unreadable: every widget on its defaults
    }
    return loaded;
  }

  // What a widget is told: its declared options, the chosen values where still valid.
  function valuesFor(pkg) {
    if (!pkg || !Array.isArray(pkg.options) || !pkg.options.length) return {};
    return Options.resolve(pkg.options, stored[pkg.id]);
  }

  // One change from the menu or Bit: `value` is 'on'/'off' for a switch, the choice for a list.
  // One at a time, so two quick taps never write over each other.
  let queue = /** @type {Promise<unknown>} */ (Promise.resolve());
  function set(pkgId, optionId, value) {
    const run = queue.then(() => change(pkgId, optionId, value));
    queue = run.catch(() => {});
    return run;
  }

  // The widget was removed, its picked files with it: installed again, it must not be told their names.
  function forgetMedia(pkgId) {
    const run = queue.then(async () => {
      await load();
      if (!Object.hasOwn(stored, pkgId)) return;
      const all = { ...stored, [pkgId]: Options.withoutMedia(stored[pkgId]) };
      await writeFileAtomic(file, JSON.stringify(all));
      stored = all;
    });
    queue = run.catch(() => {});
    return run;
  }

  async function change(pkgId, optionId, value) {
    await load();
    const pkg = ((await packages()) || []).find((p) => p && p.id === pkgId);
    if (!pkg) return { ok: false, error: 'unknown_widget' };
    const media = (pkg.options || []).some((o) => o.id === optionId && o.kind === 'media');
    if (media && value !== '' && !(await WidgetMedia.exists(pkgId, value))) return { ok: false, error: 'bad_option' };
    const before = stored[pkgId]?.[optionId];
    const next = Options.applyChange(pkg.options || [], stored[pkgId], optionId, value);
    if (!next) return { ok: false, error: 'bad_option' };
    const all = { ...stored, [pkgId]: next };
    await writeFileAtomic(file, JSON.stringify(all));
    stored = all;
    try { announce(pkgId); } catch { /* the value is saved; surfaces read it at their next mount */ }
    // The picture this change replaced or cleared is not kept.
    if (media && before !== next[optionId]) {
      WidgetMedia.drop(pkgId, before).catch((e) => console.warn('[widget-media] drop', e.message));
    }
    return { ok: true, values: next };
  }

  // Every installed widget that offers options, as Bit reads them: whatever surface it
  // is on, a dashboard tile included.
  async function list() {
    await load();
    return ((await packages()) || [])
      .filter((p) => p && Array.isArray(p.options) && p.options.length)
      .map((p) => ({ id: p.id, name: p.name || p.id, options: Options.describe(p.options, valuesFor(p)) }));
  }

  // What a `place` option left empty stands for: this PC's place, worked out in the background
  // (places.js, which keeps the answer and asks again after a failure or a new weather city). Until
  // it is known the option is empty; once known or changed, the widgets that offer one are told, as
  // for a change. The list goes to the dashboard only; it hands the place to a widget allowed the
  // weather, the consent that covers where the PC is (js/custom-widget/option-values.js).
  let here = { lang: null, value: '', asking: false, at: 0 };   // lang null: not asked yet
  function refreshHere() {
    const want = lang() || 'en';
    if (here.asking || (here.lang === want && Date.now() - here.at < HERE_RECHECK_MS)) return;
    here.asking = true;
    Places.herePlace(want).then((value) => {
      const changed = value !== here.value;
      here = { lang: want, value, asking: false, at: Date.now() };
      if (changed) packages().then((all) => (all || []).forEach((p) => { if ((p.options || []).some((o) => o.kind === 'place')) announce(p.id); }));
    }, () => { here = { ...here, asking: false, at: Date.now() }; });
  }

  function autoFor(pkg) {
    const places = (pkg && Array.isArray(pkg.options) ? pkg.options : []).filter((o) => o.kind === 'place');
    if (!places.length) return {};
    refreshHere();
    return Object.fromEntries(places.map((o) => [o.id, here.value]));
  }

  load();
  return { load, valuesFor, autoFor, set, list, forgetMedia };
}

module.exports = { createWidgetOptions };
