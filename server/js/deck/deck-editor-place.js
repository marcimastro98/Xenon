'use strict';
// A Deck key on the screen as a small button that stays there (js/layers/layer-key.js).
//
// The key editor's On the screen card (What it does tab): one button places this key.
// The person pressing it here is their agreement to what the key does now, so it
// answers to the first tap; an edit saved later asks again (server/deck/deck-press.js).
// Never on a phone: the button is pressed at the PC.
//
// placeMade(spec): keys Bit just made with configure_deck and was asked to put on the
// screen too (`onScreen`). A new key reaches the server a moment after it is made
// (deck.js outbox), and the server only places keys it has, so these wait for the
// Deck to be saved. Bit placed them, so their first tap asks the person.
// window.DeckEditorPlace.
(function () {
  const base = () => (typeof SERVER !== 'undefined' ? SERVER : '');
  const SAVE_WAIT_MS = 10000;
  const SURFACES = ['desktop', 'overlay'];

  function post(path, body) {
    return fetch(base() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(r => r.json()).catch(() => null);
  }

  async function place(id) {
    const res = await post('/actions/run', { type: 'layerKey', key: id, surface: 'overlay', position: 'top-right' });
    if (!res?.ok) return res || { ok: false };
    return post('/deck/press', { id: res.id, accept: res.fp });
  }

  function failText(t, res) {
    if (res && res.error === 'too_many') return t('layer_edit_add_full');
    if (res && res.error === 'no_action') return t('deck_place_no_action');
    return t('layer_edit_add_failed');
  }

  // Whether a key does something when tapped: the button on the screen is a tap.
  function tapsToSomething(key) {
    const A = window.DeckActions, S = window.DeckShortcuts;
    if (!A || !S || typeof A.triggerSteps !== 'function') return true;   // the server still says
    return A.triggerSteps(S.shortcutTrigger(key)).length > 0;
  }

  // The card, or null where a key cannot go on the screen: one not saved yet has no
  // id to point at, a phone has no screen of the PC's, and the shell may have no layers.
  // A key that does nothing on a tap says so instead of offering a button that fails.
  function buildCard({ t, section }, existing, caps) {
    const id = existing?.id;
    if (typeof id !== 'string' || !id || window.__xenonRemote) return null;
    if (caps && caps.layers === false) return null;
    const el = section('deck_place_title');
    const line = document.createElement('div');
    line.className = 'deck-ed-hint';
    line.setAttribute('aria-live', 'polite');
    if (!tapsToSomething(existing)) {
      line.textContent = t('deck_place_no_action');
      el.append(line);
      return el;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'deck-ed-btn';
    btn.textContent = t('deck_place_button');
    line.textContent = t('deck_place_hint');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const res = await place(id);
      btn.disabled = false;
      const ok = !!res && res.ok === true;
      line.textContent = ok ? t('deck_place_done') : failText(t, res);
      line.classList.toggle('is-bad', !ok);
    });
    el.append(btn, line);
    return el;
  }

  // Resolves true once the Deck's outbox is empty on the server, false after SAVE_WAIT_MS.
  function savedOnServer() {
    return new Promise((resolve) => {
      const done = (ok) => {
        clearTimeout(timer);
        window.removeEventListener('xenon-deck-saved', onSaved);
        resolve(ok);
      };
      const onSaved = () => done(true);
      const timer = setTimeout(() => done(false), SAVE_WAIT_MS);
      window.addEventListener('xenon-deck-saved', onSaved);
    });
  }

  function wanted(spec) {
    const keys = spec && Array.isArray(spec.keys) ? spec.keys.slice(0, 32) : [];
    return keys
      .filter((k) => k && SURFACES.includes(k.onScreen) && typeof k.title === 'string' && k.title.trim())
      .map((k) => ({ title: k.title.trim().slice(0, 40), surface: k.onScreen }));
  }

  function sayFailed(res) {
    const t = (k) => (typeof window.t === 'function' ? window.t(k) : k);
    if (typeof showHubToast === 'function') showHubToast('Xenon', t('deck_place_title'), failText(t, res));
  }

  async function placeMade(spec) {
    const list = window.__xenonRemote ? [] : wanted(spec);
    if (!list.length) return;
    if (!(await savedOnServer())) { sayFailed(null); return; }
    for (const k of list) {
      const res = await post('/actions/run', { type: 'layerKey', key: k.title, surface: k.surface, position: 'top-right' });
      if (!res?.ok) sayFailed(res);
    }
  }

  window.DeckEditorPlace = Object.freeze({ buildCard, placeMade });
})();
