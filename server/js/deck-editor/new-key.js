// A new Deck key in two steps: what it does, then the one thing that action needs (which app,
// which address). It names itself and picks its icon. The whole editor stays behind More options.
// window.DeckNewKey.mount(modal, ctx) covers the editor's own form (DeckPanelNewKey.css).
'use strict';

(() => {
  const { FIRST, LIVE, LIVE_FIRST, liveKey, SETUP_IN, SLIDER_ASKS, autoTitle, autoIcon, missingParam } = window.DeckNewKeyModel;
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (cls, text) => { const b = node('button', cls, text); b.type = 'button'; return b; };
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function mount(modal, ctx) {
    const { t, DA, list, look, stepParams, enhance } = ctx;
    const root = node('div', 'deck-new');
    const head = node('div', 'deck-new-head');
    const back = button('deck-new-back'); back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
    back.setAttribute('aria-label', t('xmenu_back'));
    const title = node('h3', 'deck-new-title');
    const close = button('deck-ed-close'); close.innerHTML = window.DeckIcons.CLOSE_MARK; close.setAttribute('aria-label', t('deck_edit_cancel'));
    close.addEventListener('click', ctx.close);
    const body = node('div', 'deck-new-body');
    head.append(back, title, close); root.append(head, body);
    modal.classList.add('is-new'); modal.appendChild(root);

    let goBack = null;
    back.addEventListener('click', () => goBack?.());
    function page(text, onBack, ...parts) {
      modal.classList.toggle('is-short', parts[0].classList.contains('deck-new-step'));
      title.textContent = text; modal.setAttribute('aria-label', text);
      goBack = onBack; back.hidden = !onBack;
      body.replaceChildren(...parts);
    }

    function searchBox(placeholder, onType) {
      const box = node('input', 'deck-new-search'); box.type = 'search'; box.placeholder = placeholder;
      box.setAttribute('aria-label', placeholder); box.autocomplete = 'off'; box.spellcheck = false;
      box.addEventListener('input', () => onType(fold(box.value).trim()));
      return box;
    }
    // A finger should not get a keyboard over the list it is about to read.
    const focusIfMouse = (el) => { if (!window.matchMedia('(any-pointer: coarse)').matches) el.focus({ preventScroll: true }); };

    const card = (icon, text, onPick) => {
      const b = button('deck-new-card');
      const i = node('span', 'deck-new-ico');
      if (typeof icon === 'string') i.innerHTML = icon; else if (icon) i.appendChild(icon);
      b.append(i, node('span', 'deck-new-name', text));
      b.addEventListener('click', onPick);
      return b;
    };
    const actionIcon = (a) => list.ACTION_ICONS[a.type] || list.CATEGORY_ICONS[a.group];
    const actionCard = (a, label, params) => card(actionIcon(a), label || t(a.labelKey), () => pick(a, params));

    // ── Step 1: what it does ──
    const byType = (type) => DA.ACTION_CATALOG.find((a) => a.type === type);
    const groups = () => {
      const first = FIRST.map((f) => {
        if (f.kind) return card(window.DeckIcons.el(f.icon), t(f.labelKey), () => (f.kind === 'slider' ? chooseSlider() : ctx.folder()));
        const a = byType(f.type);
        return a && list.actionGateOk(a) ? actionCard(a, f.labelKey && t(f.labelKey), f.params) : null;
      }).filter(Boolean);
      const live = (id) => card(window.DeckIcons.el(window.DeckLiveCardsModel.CARDS[id].icon), t('deck_show_' + id), () => ctx.save(liveKey(id, t)));
      first.push(...LIVE_FIRST.map(live));
      if (list.pcOnlyActions().length) first.push(node('p', 'deck-new-note is-start', t('deck_needs_pc')));
      const out = [{ id: 'first', name: t('deck_new_first'), cards: first }, { id: 'live', name: t('deck_new_live'), cards: LIVE.map(live) }];
      const recent = list.recentActions().map(byType).filter((a) => a && list.actionGateOk(a));
      if (recent.length) out.push({ id: 'recent', name: t('deck_cat_recent'), cards: recent.map((a) => actionCard(a)) });
      const presets = window.Deck?.listKeyPresets?.() || [];
      if (presets.length) out.push({ id: 'saved', name: t('deck_key_presets'), cards: presets.map((p) => card(window.DeckIcons.el('star'), p.name, () => ctx.save({ ...p.key }))) });
      const locked = [];
      for (const cat of list.ACTION_CATEGORIES) {
        const all = list.actionsOf(cat.group);
        const open = all.filter(list.actionGateOk);
        if (open.length) out.push({ id: cat.group, name: t(cat.labelKey), actions: open });
        else if (all.length && list.LOCKED_HINTS[cat.group]) locked.push({ id: cat.group, name: t(cat.labelKey), hint: t(list.LOCKED_HINTS[cat.group]) });
      }
      return out.concat(locked);
    };

    // A service that is not set up yet: what to do, and the way there.
    function setUp(g) {
      const go = button('deck-ed-btn deck-new-go', t('capg_open_settings'));
      go.addEventListener('click', () => { ctx.close(); window.openSettings(SETUP_IN[g.id]); });
      return [node('p', 'deck-new-note', g.hint), go];
    }

    // ── A slider: what it moves ──
    function chooseSlider() {
      const grid = node('div', 'deck-new-grid');
      grid.append(...ctx.sliderTargets().map((target) => {
        const name = t('deck_slider_' + target);
        const icon = target === 'haLight' ? 'brightness' : /mic|input$/i.test(target) && target !== 'obsInput' ? 'mic' : 'volUp';
        const key = { kind: 'slider', title: name.slice(0, 40), icon: { type: 'builtin', value: icon }, slider: { target, orient: 'v' } };
        return card(window.DeckIcons.el(icon), name, () => (SLIDER_ASKS.has(target) ? ctx.full(key) : ctx.save(key)));
      }));
      page(t('deck_new_which_slider'), choose, grid);
    }

    let shownGroup = 'first';
    function choose() {
      const all = groups();
      const rail = node('div', 'deck-new-rail'); rail.setAttribute('role', 'tablist');
      const grid = node('div', 'deck-new-grid');
      const show = (g) => {
        shownGroup = g.id; box.value = '';
        for (const b of rail.children) b.setAttribute('aria-selected', String(b.dataset.group === g.id));
        grid.replaceChildren(...(g.hint ? setUp(g) : g.cards || g.actions.map((a) => actionCard(a))));
        grid.scrollTop = 0;
      };
      for (const g of all) {
        const b = button('deck-new-cat' + (g.hint ? ' is-locked' : ''), g.name.replace('/', '/\u200b'));   // a long pair of words breaks at its slash
        b.setAttribute('role', 'tab'); b.dataset.group = g.id;
        b.addEventListener('click', () => show(g));
        rail.appendChild(b);
      }
      // The live keys answer the search too, by the name on their card.
      const lives = LIVE.map((id) => ({ card: () => all.find((g) => g.id === 'live').cards[LIVE.indexOf(id)], text: fold([t('deck_show_' + id), list.englishLabel('deck_show_' + id), t('deck_new_live')].join(' ')) }));
      const found = all.flatMap((g) => (g.actions || []).map((a) => ({
        a, text: fold([t(a.labelKey), list.englishLabel(a.labelKey), a.type, g.name, list.actionInfo(a.type)].join(' ')), name: fold(t(a.labelKey)),
      })));
      const box = searchBox(t('deck_action_search'), (q) => {
        if (!q) { show(all.find((g) => g.id === shownGroup) || all[0]); return; }
        for (const b of rail.children) b.setAttribute('aria-selected', 'false');
        const words = q.split(/\s+/);
        const hits = found.filter((f) => words.every((w) => f.text.includes(w)))
          .sort((m, n) => Number(n.name.includes(q)) - Number(m.name.includes(q)));
        const shown = lives.filter((l) => words.every((w) => l.text.includes(w))).map((l) => l.card());
        grid.replaceChildren(...(shown.length + hits.length ? shown.concat(hits.map((f) => actionCard(f.a))) : [node('p', 'deck-new-note', t('deck_action_none_found'))]));
      });
      const main = node('div', 'deck-new-main'); main.append(rail, grid);
      page(t('deck_new_title'), null, box, main);
      show(all.find((g) => g.id === shownGroup) || all[0]);
      focusIfMouse(box);
    }

    function pick(spec, params) {
      list.rememberRecentAction(spec.type);
      if (spec.type === 'openApp') { chooseApp(spec); return; }
      const step = { type: spec.type, params: { ...params }, delayMs: 0 };
      if (params || !spec.params.some((p) => p.kind !== 'hidden')) ctx.save(keyFor(spec, step, '', ''));
      else details(spec, step);
    }

    function keyFor(spec, step, typed, picked, appIcon) {
      return {
        kind: 'action', title: typed || autoTitle(spec, step.params, picked, t).slice(0, 40), icon: autoIcon(spec, step.params, appIcon),
        triggers: { tap: DA.compactTrigger([{ action: { type: step.type, ...step.params }, delayMs: 0 }]) },
      };
    }

    // ── Which app: the ones installed, by name ──
    function chooseApp(spec) {
      const grid = node('div', 'deck-new-grid is-apps');
      const typed = button('deck-new-link', t('deck_new_app_path'));
      typed.addEventListener('click', () => details(spec, { type: 'openApp', params: {}, delayMs: 0 }, () => chooseApp(spec)));
      let apps = null;
      let failed = false;
      const paint = (q) => {
        if (failed) {
          const again = button('deck-ed-btn deck-new-go', t('gallery_retry'));
          again.addEventListener('click', load);
          grid.replaceChildren(node('p', 'deck-new-note', t('remote.try_again')), again);
          return;
        }
        if (!apps) { grid.replaceChildren(node('p', 'deck-new-note', t('xmenu_loading'))); return; }
        const hits = apps.filter((a) => fold(a.name).includes(q));
        grid.replaceChildren(...(hits.length ? hits.map(appCard) : [node('p', 'deck-new-note', t('deck_new_no_app'))]));
      };
      const appCard = (app) => {
        const b = card(node('b', '', app.name.trim().charAt(0).toUpperCase()), app.name, async () => {
          if (grid.classList.contains('is-busy')) return;
          grid.classList.add('is-busy'); b.classList.add('is-picked');
          const got = await fetch(SERVER + '/deck/app-pick?id=' + encodeURIComponent(app.id)).then((r) => r.json()).catch(() => null);
          if (!grid.isConnected) return;   // they went back meanwhile
          grid.classList.remove('is-busy'); b.classList.remove('is-picked');
          if (!got?.ok) { ctx.toast('error', t(got?.error === 'not_found' ? 'deck_new_app_gone' : 'remote.try_again')); return; }
          const { type, ...params } = got.action;
          ctx.save(keyFor(DA.actionSpec(type), { type, params }, '', got.name, got.icon));
        });
        return b;
      };
      const box = searchBox(t('deck_new_app_search'), paint);
      page(t('deck_new_which_app'), choose, box, grid, typed);
      async function load() {
        failed = false; paint('');
        const got = await fetch(SERVER + '/deck/apps').then((r) => r.json()).catch(() => null);
        if (got?.ok) apps = got.apps; else failed = true;
        if (box.isConnected) paint(fold(box.value).trim());
      }
      load();
      focusIfMouse(box);
    }

    // ── Step 2: the one thing the action needs ──
    function details(spec, step, onBack) {
      const form = node('div', 'deck-new-form');
      const info = list.actionInfo(spec.type);
      if (info) form.appendChild(node('p', 'deck-new-info', info));
      const params = node('div', 'deck-ed-params');
      stepParams(params, step); form.appendChild(params);
      const missing = node('p', 'deck-new-missing', t('deck_new_missing')); missing.setAttribute('role', 'alert');
      const name = ctx.field('deck_edit_name');
      const nameIn = ctx.input('text', ''); nameIn.maxLength = 40; name.appendChild(nameIn); form.appendChild(name);
      const cap = node('div', 'deck-new-cap');
      // A thing picked from a list (a scene, a device) names the key better than the action does.
      const lead = spec.params.find((p) => p.kind !== 'hidden');
      const picked = () => {
        const sel = lead && !['select', 'text', 'url', 'path', 'color'].includes(lead.kind) ? params.querySelector('select') : null;
        return sel?.value ? sel.selectedOptions[0]?.textContent || '' : '';
      };
      const made = () => keyFor(spec, step, nameIn.value.trim(), picked());
      const paint = () => {
        const key = made();
        nameIn.placeholder = keyFor(spec, step, '', picked()).title;
        const shown = window.Deck?.renderKeyPreview?.(key, look);
        if (shown) cap.replaceChildren(shown);
        if (!missingParam(spec, step.params)) missing.remove();
      };
      // The lists arrive a moment after the form: the key follows what they put in it.
      const later = new MutationObserver(paint); later.observe(params, { childList: true, subtree: true });
      for (const type of ['input', 'change', 'click']) form.addEventListener(type, () => requestAnimationFrame(paint));

      const more = button('deck-ed-btn deck-new-more', t('deck_edit_more'));
      more.addEventListener('click', () => { const key = made(); if (!nameIn.value.trim()) key.title = nameIn.placeholder; ctx.full(key); });
      const add = button('deck-ed-btn primary', t('deck_new_add'));
      add.addEventListener('click', () => {
        const miss = missingParam(spec, step.params);
        if (!miss) { ctx.save(made()); return; }
        // Said under the field it is about: the fields stand in the order of the action's own list.
        const asked = params.children[spec.params.filter((p) => p.kind !== 'hidden').findIndex((p) => p.name === miss)] || params;
        asked.appendChild(missing);
        asked.querySelector('input, textarea, .cs-trigger, button')?.focus();
        missing.scrollIntoView({ block: 'nearest' });
      });
      form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input') && !e.target.classList.contains('deck-ed-hotkey-input')) { e.preventDefault(); add.click(); } });
      const foot = node('div', 'deck-new-foot'); foot.append(more, add);
      const row = node('div', 'deck-new-step'); row.append(cap, form);
      page(t(spec.labelKey), onBack || choose, row, foot);
      enhance(form); paint();
      const firstField = params.querySelector('input, textarea');
      if (firstField) focusIfMouse(firstField);
    }

    choose();
    // What this PC can do arrives a moment after the first opening: the list follows, search included.
    return {
      refresh() {
        if (!root.isConnected || goBack) return;
        const typed = body.querySelector('.deck-new-search').value;
        choose();
        if (!typed) return;
        const box = body.querySelector('.deck-new-search');
        box.value = typed; box.dispatchEvent(new Event('input'));
      },
    };
  }

  window.DeckNewKey = { mount };
})();
