// What the Lyrics tile shows before it is unlocked: the widget at work. Four lines of a made-up song
// light up one after the other over a blurred cover, each with its translation, and the keys stand
// beside them. Everything it calls comes from the tile (js/media/lyrics-widget.js).
(() => {
  'use strict';

  const COVER = '/assets/tile-previews/lyrics.webp';
  const SONG = ['City lights are humming low', 'Every signal starts to glow', 'Run the line until it breaks', 'Hold the beat for both our sakes'];

  function renderSample(h) {
    const box = h.el('div', 'lyw-demo');
    box.setAttribute('aria-hidden', 'true');
    const translated = h.tr('lyrics_sample_lines', '').split('|');
    SONG.forEach((line, i) => {
      const row = h.el('p', 'lyw-demo-line', line);
      if (translated[i] && translated[i] !== line) row.appendChild(h.el('span', 'lyw-demo-sub', translated[i]));
      box.appendChild(row);
    });
    return box;
  }

  // The main key first: a week of the real thing is the best pitch this widget has, so the free week
  // leads while this install never had it. Joining says its price wherever it stands.
  function renderKeys(h, s) {
    const P = window.SupporterPass;
    const keys = h.el('div', 'lyw-actions');
    if (s.codeSaved) {
      keys.appendChild(P.key(h.btn('lyw-btn is-big', s.unlocking ? h.tr('devclean_unlocking', 'Sblocco…')
        : h.tr('devclean_unlock', 'Sblocca con il pass'), s.onUnlock, s.unlocking)));
    } else {
      if (s.trialAvailable) {
        keys.appendChild(P.ticket(h.btn('', h.tr('trial_try_btn', 'Prova 7 giorni gratis'), s.onTrial, s.unlocking),
          { kind: 'week', terms: h.tr('trial_try_terms', 'Senza carta, finisce da sola'), small: true }));
      }
      const join = h.el('a', s.trialAvailable ? 'lyw-btn' : '', h.tr('devclean_join', 'Diventa sostenitore'));
      join.href = s.supportUrl;
      join.dataset.supportSource = 'lyrics';
      join.target = '_blank';
      join.rel = 'noopener noreferrer';
      keys.appendChild(s.trialAvailable ? P.key(join, P.price()) : P.ticket(join, { terms: P.price(), small: true }));
    }
    keys.appendChild(h.btn('lyw-btn is-ghost', s.codeSaved ? h.tr('devclean_code_change', 'Usa un altro codice')
      : h.tr('gallery_have_code', 'Ho già un codice'), s.onOpenForm, s.unlocking));
    return keys;
  }

  // One line under the title: how things stand with a code or an ended week, else what the widget does,
  // which the song beside it says better: there it is what joining leaves (LyricsPitch.css shows one of the two).
  function lines(h, s) {
    const state = s.codeSaved ? h.tr('devclean_code_saved', 'Su questo PC c’è già un codice sostenitore: sblocca con un tocco.')
      : s.trialUsed ? h.tr('lyrics_trial_ended', 'La settimana di prova è finita. Diventa sostenitore per tenere il widget.') : '';
    if (state) return [h.el('p', 'lyw-note is-state', state)];
    const does = h.el('p', 'lyw-pitch-desc', h.tr('lyrics_pitch_desc'));
    return s.trialAvailable ? [does] : [does, h.el('p', 'lyw-note', h.tr('pass_get_keep', 'Quello che sblocchi resta tuo'))];
  }

  /** h = { el, btn, tr }; s = locked-state view model. */
  function render(h, s) {
    const words = h.el('div', 'lyw-words');
    words.append(h.el('span', 'lyw-badge', h.tr('devclean_supporters', 'Per i sostenitori')),
      h.el('p', 'lyw-pitch-lead', h.tr('lyrics_pitch_lead')), ...lines(h, s),
      s.codeFormOpen ? s.codeForm() : renderKeys(h, s));   // the field takes the keys' place, whatever room they have
    if (s.unlockError) words.appendChild(h.el('p', 'lyw-error', s.unlockError));
    const box = h.el('section', 'lyw-pitch');
    box.append(renderSample(h), words);
    return box;
  }

  window.LyricsPitch = { render, COVER };
})();
