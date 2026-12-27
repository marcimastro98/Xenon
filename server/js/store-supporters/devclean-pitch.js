// What the Developer cleanup tile shows before it is unlocked. The numbers are
// this PC's own (the names-free summary the SDK's devStorage stream also
// carries), so the pitch never shows an invented figure: no data, no number.
(function () {
  'use strict';

  const SOURCES = [
    ['docker', 'devclean_src_docker', 'Docker'],
    ['ollama', 'devclean_src_ollama', 'Modelli Ollama'],
    ['vscode', 'devclean_src_vscode', 'Cartelle degli editor'],
    ['vhdx', 'devclean_src_vhdx', 'Dischi virtuali WSL'],
  ];

  function renderHero(h, s) {
    const { preview } = s;
    const hero = el(h, 'div', 'devclean-pitch-hero');
    hero.appendChild(el(h, 'span', 'devclean-pass', h.tr('devclean_supporters', 'Per i sostenitori')));
    const total = preview && preview.ok ? Number(preview.reclaimable) || 0 : 0;
    if (total > 0) {
      hero.appendChild(el(h, 'p', 'devclean-pitch-num', h.fmtSize(total)));
      hero.appendChild(el(h, 'p', 'devclean-pitch-title', h.tr('devclean_pitch_free', 'che puoi liberare su questo PC')));
    } else {
      hero.appendChild(el(h, 'p', 'devclean-pitch-title is-lead',
        h.tr('devclean_pitch_none', 'Lo spazio che il disco non ti mostra')));
    }
    // One line under it: the code kept here, else what the widget does; beside the numbers, which show
    // that, it is what joining leaves (DevCleanPitch.css shows one of the two).
    if (s.codeSaved) {
      hero.appendChild(el(h, 'p', 'devclean-pitch-note is-state', h.tr('devclean_code_saved', 'Su questo PC c’è già un codice sostenitore: sblocca con un tocco.')));
      return hero;
    }
    hero.appendChild(el(h, 'p', 'devclean-pitch-desc', h.tr('devclean_locked_desc',
      'Trova i gigabyte di Docker, Ollama, VS Code e WSL e li libera in sicurezza.')));
    hero.appendChild(el(h, 'p', 'devclean-pitch-note', h.tr('devclean_perk_forever', 'Sbloccato per sempre su questo PC')));
    return hero;
  }

  // One bar per source, scaled to the largest, so the eye lands on the big one.
  function renderPreview(h, preview) {
    const box = el(h, 'div', 'devclean-pitch-preview');
    const list = el(h, 'ul', 'devclean-pitch-bars');
    const ready = preview && preview.ok;
    const max = ready
      ? Math.max(1, ...SOURCES.map(([k]) => (preview[k] && preview[k].reclaimable) || 0))
      : 1;
    for (const [key, labelKey, fallback] of SOURCES) {
      const src = ready ? preview[key] : null;
      const off = ready && !(src && src.available);
      const li = el(h, 'li', 'devclean-pitch-row' + (off ? ' is-off' : ''));
      li.appendChild(el(h, 'span', 'devclean-pitch-name', h.tr(labelKey, fallback)));
      li.appendChild(el(h, 'span', 'devclean-pitch-val', !ready ? '…'
        : off ? h.reasonText(src || {}) : h.fmtSize(src.reclaimable || 0)));
      const track = el(h, 'span', 'devclean-pitch-track');
      const fill = el(h, 'span', 'devclean-pitch-fill');
      const pct = ready && !off ? Math.round(((src.reclaimable || 0) / max) * 100) : 0;
      fill.style.setProperty('--fill', pct + '%');
      track.appendChild(fill);
      li.appendChild(track);
      list.appendChild(li);
    }
    box.appendChild(list);
    if (ready) box.appendChild(el(h, 'p', 'devclean-pitch-foot', h.tr('devclean_pitch_real', 'Numeri veri, letti adesso da questo PC.')));
    return box;
  }

  function renderKeys(h, s) {
    const P = window.SupporterPass;
    const keys = el(h, 'div', 'devclean-actions');
    if (s.codeSaved) {
      keys.appendChild(P.key(h.btn('devclean-btn devclean-btn-big', s.unlocking
        ? h.tr('devclean_unlocking', 'Sblocco…') : h.tr('devclean_unlock', 'Sblocca con il pass'), s.onUnlock, s.unlocking)));
    } else {
      const join = el(h, 'a', 'devclean-btn devclean-btn-big', h.tr('devclean_join', 'Diventa sostenitore'));
      join.href = s.supportUrl;
      join.dataset.supportSource = 'devclean';
      join.dataset.supportPlan = 'monthly';
      join.target = '_blank';
      join.rel = 'noopener noreferrer';
      keys.appendChild(P.key(join, P.monthly()));
    }
    keys.appendChild(h.btn('devclean-btn devclean-btn-ghost', s.codeSaved
      ? h.tr('devclean_code_change', 'Usa un altro codice') : h.tr('gallery_have_code', 'Ho già un codice'), s.onOpenForm, s.unlocking));
    return keys;
  }

  // The field takes the keys' place, whatever room they have.
  function renderCta(h, s) {
    const cta = el(h, 'div', 'devclean-pitch-cta');
    cta.appendChild(s.codeFormOpen ? s.codeForm() : renderKeys(h, s));
    if (s.unlockError) cta.appendChild(el(h, 'p', 'devclean-error', s.unlockError));
    return cta;
  }

  function el(h, tag, cls, text) { return h.el(tag, cls, text); }

  /** h = { el, btn, tr, fmtSize, reasonText }; s = locked-state view model. */
  function render(h, s) {
    const box = el(h, 'section', 'devclean-pitch');
    const main = el(h, 'div', 'devclean-pitch-main');
    main.appendChild(renderHero(h, s));
    main.appendChild(renderCta(h, s));
    box.appendChild(main);
    box.appendChild(renderPreview(h, s.preview));
    return box;
  }

  window.DevCleanPitch = { render };
})();
