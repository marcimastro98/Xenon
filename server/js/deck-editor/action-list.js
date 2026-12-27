// Every action a deck key can run, by category: which ones this PC can offer, the ones used
// lately, what each does, and the searchable menu made of them.
'use strict';

window.DeckEditorActionList = (wrapper) => {
    const { ACTION_ICONS, CATEGORY_ICONS, DA, RECENT_ICON, _ai, state, t } = wrapper;

    // Action picker categories (in display order); each maps an ACTION_CATALOG
    // `group` to a localized header. The `lighting` group carries the visible
    // whole-system light actions (the legacy hidden `lighting` reaction is
    // filtered out by its `hidden` flag). Built-in features first, then the
    // services that need an account or an app, then the advanced ones.
    const ACTION_CATEGORIES = [
      { group: 'launch', labelKey: 'deck_cat_launch' },
      { group: 'system', labelKey: 'deck_cat_system' },
      { group: 'xenon', labelKey: 'deck_cat_xenon' },
      { group: 'media', labelKey: 'deck_cat_media' },
      { group: 'audio', labelKey: 'deck_cat_audio' },
      { group: 'soundboard', labelKey: 'deck_cat_soundboard' },
      { group: 'timer', labelKey: 'deck_cat_timer' },
      { group: 'vitals', labelKey: 'deck_cat_vitals' },
      { group: 'capture', labelKey: 'deck_cat_capture' },
      { group: 'screen', labelKey: 'deck_cat_screen' },
      { group: 'perf', labelKey: 'deck_cat_perf' },
      { group: 'phone', labelKey: 'deck_cat_phone' },
      { group: 'ai', labelKey: 'deck_cat_ai' },
      { group: 'claude', labelKey: 'deck_cat_claude' },
      { group: 'lighting', labelKey: 'deck_cat_lighting' },
      { group: 'obs', labelKey: 'deck_cat_obs' },
      { group: 'stream', labelKey: 'deck_cat_stream' },
      { group: 'streamerbot', labelKey: 'deck_cat_streamerbot' },
      { group: 'discord', labelKey: 'deck_cat_discord' },
      { group: 'spotify', labelKey: 'deck_cat_spotify' },
      { group: 'homeassistant', labelKey: 'deck_cat_homeassistant' },
      { group: 'chroma', labelKey: 'deck_cat_chroma' },
      { group: 'wavelink', labelKey: 'deck_cat_wavelink' }, { group: 'sonar', labelKey: 'deck_cat_sonar' },
      { group: 'voicemeeter', labelKey: 'deck_cat_voicemeeter' },
      { group: 'remote', labelKey: 'deck_cat_remote' },
      { group: 'sdk', labelKey: 'deck_cat_sdk' },
    ];

    // A service category whose provider isn't configured/connected stays visible
    // as a single disabled "hint" row pointing to its setup, instead of vanishing
    // — so the user discovers OBS/Twitch/Streamer.bot/Remote Deck actions exist.
    const LOCKED_HINTS = {
      obs: 'deck_cat_hint_obs',
      stream: 'deck_cat_hint_stream',
      streamerbot: 'deck_cat_hint_streamerbot',
      discord: 'deck_cat_hint_discord',
      spotify: 'deck_cat_hint_spotify',
      homeassistant: 'deck_cat_hint_homeassistant',
      chroma: 'deck_cat_hint_chroma',
      wavelink: 'deck_cat_hint_wavelink', sonar: 'deck_cat_hint_sonar',
      voicemeeter: 'deck_cat_hint_voicemeeter',
      lighting: 'deck_cat_hint_lighting',
      remote: 'deck_cat_hint_remote',
    };
    const LOCK_ICON = _ai('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');

    // Whether an action is available to the current user (hidden actions and
    // unconfigured OBS/remote/stream services are filtered out of the picker).
    // From a paired phone or tablet the server refuses keys that open apps, type or call out.
    const pcOnlyActions = () => state.serverCaps?.pcOnlyActions || [];
    const actionsOf = (group) => DA.ACTION_CATALOG.filter((a) => a.group === group && !a.hidden && !pcOnlyActions().includes(a.type));

    function actionGateOk(a) {
      if (a.hidden || pcOnlyActions().includes(a.type)) return false;
      // Platform gate: an action names the server capability it depends on
      // (`requires`) and disappears when the server reports that capability
      // false — a hotkey key on macOS, a per-app volume key where the OS has no
      // per-process mixer. Unknown (before the first fetch) hides nothing, so
      // the picker never flashes a reduced list on Windows.
      if (a.requires && state.serverCaps && state.serverCaps[a.requires] === false) return false;
      if (a.group === 'obs' && state.obsConfigured === false) return false;
      if (a.group === 'remote' && state.remoteConfigured === false) return false;
      if (a.group === 'stream') {                       // mixes Twitch + YouTube
        const isYt = a.type === 'ytBroadcast';
        if (isYt && state.youtubeConnected === false) return false;
        if (!isYt && state.twitchConnected === false) return false;
      }
      if (a.group === 'streamerbot' && state.streamerbotConfigured === false) return false;
      if (a.group === 'discord' && state.discordConnected === false) return false;
      if (a.group === 'spotify' && state.spotifyConnected === false) return false;
      if (a.group === 'chroma' && state.chromaEnabled === false) return false;
      if (a.group === 'wavelink' && state.wavelinkEnabled === false) return false;
      // No opt-in flag for Voicemeeter: the DLL only exists on a machine that
      // installed it, so its presence IS the answer to "do you use this".
      if (a.group === 'voicemeeter' && state.voicemeeterAvailable === false) return false;
      // SignalRGB is a separate opt-in scene switcher: it lives in the lighting
      // group but is gated on its OWN enable flag, not the colour-rig config — so
      // it can be offered even when no iCUE/Hue/WLED rig is set up (and hidden
      // when SignalRGB is off, whatever the rest of the lighting state is).
      if (a.type === 'signalRgbEffect') return state.signalrgbEnabled === true;
      if (a.group === 'lighting' && state.lightingConfigured === false) return false;
      // Claude Code keys need the hooks: without them a run's permission prompts
      // land in a terminal nobody is watching, so the key would start work you
      // cannot see or approve.
      if (a.group === 'claude' && state.claudeLinked === false) return false;
      // Widget-SDK contributions: each action type is offered only once the
      // (lazy) package scan found matching entries. No locked-hint row — an
      // empty "Widget" category would be noise for everyone else.
      if (a.type === 'sdkMacro' && !state.sdkMacroItemsCache?.length) return false;
      if (a.type === 'sdkHandler' && !state.sdkHandlerItemsCache?.length) return false;
      if (a.group === 'homeassistant') {
        if (state.homeAssistantConfigured === false) return false;
        // Capability-aware (generic): a device-type action (haLight, haCover…) is
        // offered only when the user actually has a device of that domain. The
        // generic on/off (haToggle) and advanced call-service are always available.
        const ep = a.params?.find((p) => p.kind === 'haEntity' && p.domain);
        if (ep && state.haDomains && !state.haDomains.has(ep.domain)) return false;
      }
      return true;
    }

    // The last few actions picked in any key's editor, newest first, for the
    // "Recently used" group. Browser storage can be missing or full: then the
    // group just isn't there.
    const RECENT_ACTIONS_KEY = 'xenonDeckRecentActions';
    const RECENT_ACTIONS_MAX = 5;
    function recentActions() {
      try {
        const list = JSON.parse(localStorage.getItem(RECENT_ACTIONS_KEY) || '[]');
        return Array.isArray(list) ? list.filter((v) => typeof v === 'string').slice(0, RECENT_ACTIONS_MAX) : [];
      } catch { return []; }
    }
    function rememberRecentAction(type) {
      if (!type) return;
      try {
        const list = [type, ...recentActions().filter((v) => v !== type)].slice(0, RECENT_ACTIONS_MAX);
        localStorage.setItem(RECENT_ACTIONS_KEY, JSON.stringify(list));
      } catch { /* storage unavailable: nothing to remember */ }
    }

    // English names searched too, so "volume" or "screenshot" finds the action
    // whatever language the dashboard is in.
    function englishLabel(key) {
      try { return (typeof i18n !== 'undefined' && i18n.en && i18n.en[key]) || ''; } catch { return ''; }
    }

    // What an action does, in one or two plain sentences ('' when it has none).
    function actionInfo(type) {
      const key = 'deck_info_' + type;
      const s = t(key);
      return s && s !== key ? s : '';
    }

    function actionOption(a) {
      const o = document.createElement('option');
      o.value = a.type; o.setAttribute('data-i18n', a.labelKey); o.textContent = t(a.labelKey);
      o.dataset.csIcon = ACTION_ICONS[a.type] || CATEGORY_ICONS[a.group] || ACTION_ICONS.hotkey;
      const info = actionInfo(a.type);
      if (info) o.dataset.csInfo = info;
      return o;
    }

    function actionSelect(value) {
      const sel = document.createElement('select'); sel.className = 'deck-ed-input';
      // A long list of actions: categories that open and close, a search box
      // (any language, accents ignored, category names too) and arrow keys + Enter.
      sel.setAttribute('data-cs-search', '');
      sel.setAttribute('data-cs-collapsible', '');
      sel.setAttribute('data-cs-search-placeholder', t('deck_action_search'));
      sel.setAttribute('data-cs-empty', t('deck_action_none_found'));
      sel.setAttribute('data-cs-info-label', t('deck_info_btn'));
      const none = document.createElement('option'); none.value = ''; none.setAttribute('data-i18n', 'deck_edit_none'); none.textContent = t('deck_edit_none'); sel.appendChild(none);

      const recent = recentActions()
        .map((type) => DA.ACTION_CATALOG.find((a) => a.type === type))
        .filter((a) => a && actionGateOk(a));
      if (recent.length) {
        const og = document.createElement('optgroup'); og.label = t('deck_cat_recent');
        og.setAttribute('data-cs-key', '__recent__');
        og.setAttribute('data-cs-open', '');          // the shortcut is only useful open
        og.setAttribute('data-cs-search-skip', '');   // its actions are found in their own group
        og.dataset.csIcon = RECENT_ICON;
        og.append(...recent.map(actionOption));
        sel.appendChild(og);
      }

      // Groups with something to pick come first; a service that still needs
      // setting up keeps its place at the end with a hint saying where.
      const ready = [];
      const locked = [];
      ACTION_CATEGORIES.forEach((cat) => {
        const all = actionsOf(cat.group);
        if (!all.length) return;
        const acts = all.filter(actionGateOk);
        const og = document.createElement('optgroup'); og.label = t(cat.labelKey);
        og.setAttribute('data-cs-key', cat.group);
        if (CATEGORY_ICONS[cat.group]) og.dataset.csIcon = CATEGORY_ICONS[cat.group];
        if (!acts.length) {
          // Locked service category → one disabled hint row instead of hiding it.
          const hintKey = LOCKED_HINTS[cat.group];
          if (!hintKey) return;
          const o = document.createElement('option');
          // A sentinel value (never a real action type, and disabled so it can't be
          // chosen) — keeps it from matching the empty "None" selection and being
          // styled as selected.
          o.value = '__locked_' + cat.group + '__'; o.disabled = true;
          o.setAttribute('data-i18n', hintKey); o.textContent = t(hintKey);
          o.dataset.csIcon = LOCK_ICON;
          og.appendChild(o);
          locked.push(og);
          return;
        }
        const catEn = englishLabel(cat.labelKey);
        acts.forEach((a) => {
          const o = actionOption(a);
          // The explanation is searched too: "liked songs" finds the Spotify save.
          o.dataset.csKeywords = [englishLabel(a.labelKey), a.type, catEn, o.dataset.csInfo || ''].join(' ');
          og.appendChild(o);
        });
        ready.push(og);
      });
      sel.append(...ready, ...locked);
      sel.value = value || '';
      // A key may carry an action that isn't in the picker — a hidden/internal one
      // (e.g. `lighting`, which Genesis can configure), or a service action whose
      // provider isn't currently configured. Show it as its own trailing option so
      // the select reads its real name instead of silently falling back to "None"
      // (which made AI-built keys look broken, with stray untranslated params).
      if (value && sel.value !== value) {
        const spec = DA.actionSpec(value);
        const o = document.createElement('option');
        o.value = value;
        if (spec?.labelKey) { o.setAttribute('data-i18n', spec.labelKey); o.textContent = t(spec.labelKey); }
        else { o.textContent = value; }
        o.dataset.csIcon = ACTION_ICONS[value] || (spec && CATEGORY_ICONS[spec.group]) || ACTION_ICONS.hotkey;
        sel.appendChild(o);
        sel.value = value;
      }
      sel.addEventListener('change', () => rememberRecentAction(sel.value));
      return sel;
    }

    return {
      ACTION_CATEGORIES, LOCKED_HINTS, actionGateOk, actionsOf, pcOnlyActions, actionInfo, actionSelect,
      englishLabel, recentActions, rememberRecentAction,
    };
};
