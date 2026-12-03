'use strict';

// The top bar's look put on the page: TopbarLook.apply(look) writes the :root attributes and
// custom properties of TopbarLook.tokens() and each button's own icon, label and colours. The
// rules live in js/topbar/topbar-look.js, which the server reads too; this half only touches
// the document, so it loads right after that file and adds apply and buttonEl to TopbarLook.
((root, factory) => {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory(inNode ? require('./topbar-look.js') : root.TopbarLook);
  if (inNode) module.exports = api;
  else Object.assign(root.TopbarLook, api);
})(typeof window !== 'undefined' ? window : globalThis, (Look) => {
  // The visible label of a bar button: its first plain <span> (the update dot
  // and the Store dot carry classes and are left alone).
  function labelSpan(el) {
    for (const child of el.children) {
      if (child.tagName === 'SPAN' && !child.className) return child;
    }
    return null;
  }

  function applyLabel(el, text) {
    const span = labelSpan(el);
    if (!span) return;
    if (text) {
      // Keep the translation key aside so a reset gets the translated word back,
      // and drop it so a language change does not overwrite the user's label.
      if (!span.hasAttribute('data-tb-key')) {
        span.setAttribute('data-tb-key', span.getAttribute('data-i18n') || '');
        span.setAttribute('data-tb-text', span.textContent);
      }
      span.removeAttribute('data-i18n');
      span.textContent = text;
      return;
    }
    if (!span.hasAttribute('data-tb-key')) return;
    const key = span.getAttribute('data-tb-key');
    const text0 = span.getAttribute('data-tb-text') || '';
    if (key) span.setAttribute('data-i18n', key);
    span.textContent = key && typeof window.t === 'function' ? window.t(key) : text0;
    span.removeAttribute('data-tb-key');
    span.removeAttribute('data-tb-text');
  }

  function applyIcon(el, icon) {
    const own = el.querySelector(':scope > svg:not(.tb-icon)');
    const prev = el.querySelector(':scope > svg.tb-icon');
    const lib = typeof window.DeckIcons === 'object' && window.DeckIcons;
    const wanted = icon && lib?.has(icon) ? icon : '';
    if (prev && prev.getAttribute('data-icon') === wanted) return;
    if (prev) prev.remove();
    // A class, not `hidden`: the hidden property does nothing on an SVG element.
    if (own) own.classList.toggle('tb-icon-off', !!wanted);
    if (!wanted) return;
    const svg = lib.el(wanted);
    svg.classList.add('tb-icon');
    svg.setAttribute('data-icon', wanted);
    el.insertBefore(svg, el.firstChild);
  }

  function applyButton(el, b) {
    const o = b || { icon: '', label: '', labelMode: 'auto', color: '', bg: '' };
    if (o.color) el.style.setProperty('--tb-btn-fg', o.color); else el.style.removeProperty('--tb-btn-fg');
    if (o.bg) el.style.setProperty('--tb-btn-bg', o.bg); else el.style.removeProperty('--tb-btn-bg');
    el.classList.toggle('tb-btn-fg', !!o.color);
    el.classList.toggle('tb-btn-bg', !!o.bg);
    el.classList.toggle('tb-label-always', o.labelMode === 'always');
    el.classList.toggle('tb-label-never', o.labelMode === 'never');
    applyLabel(el, o.label);
    applyIcon(el, o.icon);
  }

  // The element of a button id: a built-in one by its selector, a widget's by
  // its data-tb-id (set where the widget button is created).
  function buttonEl(doc, id) {
    if (Look.BUTTON_SELECTORS[id]) return doc.querySelector(Look.BUTTON_SELECTORS[id]);
    return Look.isButtonId(id) ? doc.querySelector('[data-tb-id="' + id + '"]') : null;
  }

  function apply(value, doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d?.documentElement) return;
    const rootEl = d.documentElement;
    const look = Look.normalize(value);
    const { attrs, vars } = Look.tokens(look);
    const toastBefore = rootEl.getAttribute(Look.attrName('toastPlace'));
    for (const key of Object.keys(attrs)) {
      if (attrs[key] === null) rootEl.removeAttribute(Look.attrName(key));
      else rootEl.setAttribute(Look.attrName(key), attrs[key]);
    }
    for (const name of Object.keys(vars)) {
      if (vars[name] === null) rootEl.style.removeProperty(name);
      else rootEl.style.setProperty(name, vars[name]);
    }
    for (const id of Look.BUTTON_IDS) {
      const el = buttonEl(d, id);
      if (!el) continue;
      el.classList.toggle('tb-accent', look.accent === id && id !== Look.DEFAULTS.accent);
      applyButton(el, look.buttons[id]);
    }
    for (const el of d.querySelectorAll('[data-tb-id]')) {
      applyButton(el, look.buttons[el.getAttribute('data-tb-id')]);
    }
    // The capsule's size and corners shape the cutout in the tile beneath it,
    // which is measured, not derived: measure again.
    const minimal = typeof window !== 'undefined' && window.TopbarMinimal;
    if (minimal && typeof minimal.reflowIsland === 'function') minimal.reflowIsland();
    // A toast already on screen moves out of (or back into) the capsule at once.
    const toast = typeof window !== 'undefined' && window.XenonToast;
    if (toastBefore !== attrs.toastPlace && toast && typeof toast.refresh === 'function') toast.refresh();
  }

  return { apply, buttonEl };
});
