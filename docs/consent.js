// Cookie consent banner for the Xenon site (xenon-app.com).
//
// Pairs with the inline Consent Mode v2 block in each page's <head>. That block
// is what actually gates the tags — it must run before gtag.js, so it cannot
// live here. This file only owns the UI and the user's choice:
//
//   1. render the banner when no choice is stored, a low bar along the bottom edge: as a box it
//      covered the page's first button or the install steps;
//   2. push `consent: update` to gtag the moment the user picks;
//   3. persist the pick so the inline block can replay it on the next page.
//
// The banner is shown everywhere, but the *default* differs by region (see the
// inline block): denied in the EEA/UK/CH where prior consent is required, and
// granted elsewhere. So for a visitor outside the EEA the banner is a courtesy
// they can dismiss — for one inside it, nothing is measured until they accept.
//
// Self-contained on purpose: the site's i18n dictionary lives inside index.html
// only, and this script also runs on /get, /catalog, /create and /submit. It
// carries its own strings for the site's seven languages and follows the page's
// own language (<html lang>), then the one the site persists under
// `xenon.site.lang`, then the browser's.
(function () {
  'use strict';

  var STORE_KEY = 'xenon.site.consent';
  var LANG_KEY = 'xenon.site.lang';
  // Xenon Maker's "already counted today" marker (same origin), kept only with a yes.
  var MAKER_SEEN_KEY = 'xenon.maker.usage.seen';
  var LANGS = ['en', 'it', 'ko', 'ja', 'zh', 'es', 'fr'];

  var STR = {
    en: {
      title: 'Cookies on this site',
      body: 'This site uses Google Analytics cookies to see which pages and downloads people use. This is about the site, not the app.',
      accept: 'Accept',
      reject: 'Reject',
      more: 'Privacy policy',
    },
    fr: {
      title: 'Cookies sur ce site',
      body: 'Ce site utilise les cookies de Google Analytics pour voir quelles pages et quels téléchargements servent. Cela concerne le site, pas l’application.',
      accept: 'Accepter',
      reject: 'Rejeter',
      more: 'Politique de confidentialité',
    },
    it: {
      title: 'Cookie su questo sito',
      body: 'Questo sito usa i cookie di Google Analytics per vedere quali pagine e download si usano. Riguarda il sito, non l’app.',
      accept: 'Accetta',
      reject: 'Rifiuta',
      more: 'Informativa privacy',
    },
    ko: {
      title: '이 사이트의 쿠키',
      body: '이 사이트는 어떤 페이지와 다운로드가 쓰이는지 알기 위해 Google Analytics 쿠키를 사용합니다. 앱과는 관계없습니다.',
      accept: '동의',
      reject: '거부',
      more: '개인정보 처리방침',
    },
    ja: {
      title: 'このサイトの Cookie',
      body: 'このサイトは、どのページとダウンロードが使われているかを知るために Google Analytics の Cookie を使います。アプリには関係しません。',
      accept: '同意する',
      reject: '拒否する',
      more: 'プライバシーポリシー',
    },
    zh: {
      title: '本网站的 Cookie',
      body: '本网站使用 Google Analytics 的 Cookie 了解哪些页面和下载有人使用。这只关系到网站，与应用无关。',
      accept: '接受',
      reject: '拒绝',
      more: '隐私政策',
    },
    es: {
      title: 'Cookies en este sitio',
      body: 'Este sitio usa cookies de Google Analytics para ver qué páginas y descargas se usan. Esto afecta al sitio, no a la app.',
      accept: 'Aceptar',
      reject: 'Rechazar',
      more: 'Política de privacidad',
    },
  };

  function lang() {
    // The page's own language first: an English page shows an English box, whatever the browser
    // is set to. Only a page that says nothing falls back to the visitor's pick and the browser.
    var p = String(window.XLANG || document.documentElement.lang || window.__XENON_SITE_LANG || '').slice(0, 2).toLowerCase();
    if (LANGS.indexOf(p) !== -1) return p;
    var l = null;
    try { l = localStorage.getItem(LANG_KEY); } catch (e) { /* private mode */ }
    if (LANGS.indexOf(l) !== -1) return l;
    var wanted = (navigator.languages || [navigator.language || 'en']);
    for (var i = 0; i < wanted.length; i++) {
      var s = String(wanted[i]).slice(0, 2).toLowerCase();
      if (LANGS.indexOf(s) !== -1) return s;
    }
    return 'en';
  }

  function t(key) {
    var d = STR[lang()] || STR.en;
    return d[key] != null ? d[key] : STR.en[key];
  }

  // gtag may be missing entirely (adblocker stripped the tag). Storing the
  // choice still matters — it keeps the banner from reappearing every visit.
  function pushConsent(granted) {
    var v = granted ? 'granted' : 'denied';
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('consent', 'update', {
          ad_storage: v,
          ad_user_data: v,
          ad_personalization: v,
          analytics_storage: v,
        });
      }
    } catch (e) { /* consent is best-effort, never fatal */ }
  }

  function stored() {
    try {
      var v = localStorage.getItem(STORE_KEY);
      return v === 'granted' || v === 'denied' ? v : null;
    } catch (e) { return null; }
  }

  function remember(v) {
    try {
      localStorage.setItem(STORE_KEY, v);
      if (v !== 'granted') localStorage.removeItem(MAKER_SEEN_KEY);
    } catch (e) { /* private mode */ }
  }

  var STYLE = [
    '#xc-consent{position:fixed;inset:auto 0 0;z-index:9000;box-sizing:border-box;display:grid;gap:10px;',
    'padding:12px 18px calc(12px + env(safe-area-inset-bottom));',
    'background:var(--g-1);border-top:1px solid var(--rule-2);color:var(--text);',
    "font-family:var(--sans),system-ui,-apple-system,sans-serif}",
    // The words start at the header's edge, in a column of 1440. A percentage and not 100vw: a page
    // with a scrollbar is centred in what the bar leaves.
    '@media (min-width:701px){#xc-consent{grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:32px;',
    'padding-left:max(32px,calc(50% - 688px));padding-right:max(32px,calc(50% - 688px))}}',
    '#xc-consent[hidden]{display:none}',
    '#xc-consent p{margin:0;font-size:15px;line-height:1.4;color:var(--muted);text-wrap:pretty}',
    '#xc-consent a{padding:15px 0;color:var(--text);text-decoration:underline;text-underline-offset:3px;white-space:nowrap}',
    '#xc-consent .xc-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '#xc-consent button{min-height:48px;padding:0 22px;border-radius:6px;font-family:inherit;',
    'font-size:16px;font-weight:600;line-height:1.1;cursor:pointer}',
    '#xc-consent .xc-yes{background:none;border:1.5px solid var(--rule-2);color:var(--text)}',
    '#xc-consent .xc-yes:hover{border-color:var(--text)}',
    '#xc-consent .xc-no{background:none;border:1.5px solid var(--rule-2);color:var(--text)}',
    '#xc-consent .xc-no:hover{border-color:var(--text)}',
    // While it is there, what the keyboard reaches stops above it and the footer can be read to its end.
    'html:has(#xc-consent:not([hidden])){scroll-padding-bottom:calc(var(--xc-h,170px) + 24px)}html:has(#xc-consent:not([hidden])) .xf{padding-bottom:calc(var(--xc-h,170px) + 24px)}',
  ].join('');

  // On a short screen the bar would lie over the keys the page is there for (Download, on a phone).
  // There it comes once a scroll has taken them from under its place. `tall`: how much it covers.
  function coversKey(tall) {
    var top = window.innerHeight - tall;
    if (document.documentElement.scrollHeight <= window.innerHeight) return false;
    return Array.prototype.some.call(document.querySelectorAll('.pg-key, .pg-alt, [data-track="download_click"]'), function (key) {
      var r = key.getBoundingClientRect();
      return r.height > 0 && r.top < window.innerHeight && r.bottom > top;
    });
  }

  // `from` is what held the keyboard when a visitor asked for the box again: the box is first in
  // the page and they may be far below it, so it takes the focus and gives it back afterwards.
  function render(from) {
    var open = document.getElementById('xc-consent');
    if (open) {
      if (from) open.focus();
      return;
    }

    // Injected once per page, not once per render — the privacy page can call
    // xenonConsentReset() repeatedly, and re-appending would stack dead <style>
    // nodes in <head> for the life of the document.
    if (!document.getElementById('xc-consent-style')) {
      var style = document.createElement('style');
      style.id = 'xc-consent-style';
      style.textContent = STYLE;
      document.head.appendChild(style);
    }

    var box = document.createElement('div');
    box.id = 'xc-consent';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-label', t('title'));
    box.tabIndex = -1;

    var p = document.createElement('p');
    var words = document.createElement('span');
    words.textContent = t('body') + ' ';

    var row = document.createElement('div');
    row.className = 'xc-row';

    // Reject sits first and matches Accept in size: refusing must never be the
    // harder path, which is both the legal bar in the EEA and the honest one.
    var no = document.createElement('button');
    no.type = 'button';
    no.className = 'xc-no';
    no.textContent = t('reject');

    var yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'xc-yes';
    yes.textContent = t('accept');

    var link = document.createElement('a');
    link.href = '/privacy.html';
    link.textContent = t('more');

    // Its height, for what else stands on the bottom edge: the demo's badge lay over its words.
    var root = document.documentElement.style;
    var sized = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { root.setProperty('--xc-h', box.offsetHeight + 'px'); }) : null;

    function close(granted) {
      pushConsent(granted);
      remember(granted ? 'granted' : 'denied');
      if (sized) { sized.disconnect(); root.removeProperty('--xc-h'); }
      box.remove();
      if (from && from.isConnected) from.focus();
      // Anything waiting for the choice (the promo banners in promo.js) can start now, instead of
      // polling for it or opening on top of this box.
      try { document.dispatchEvent(new CustomEvent('xenon:consent', { detail: { granted: !!granted } })); } catch (e) { /* old engines */ }
    }

    no.addEventListener('click', function () { close(false); });
    yes.addEventListener('click', function () { close(true); });

    row.appendChild(no);
    row.appendChild(yes);
    p.appendChild(words);
    p.appendChild(link);
    box.appendChild(p);
    box.appendChild(row);
    // First in the page: the box is fixed, so this only decides the keyboard's order, where it
    // would otherwise be the last stop after the whole page.
    document.body.insertBefore(box, document.body.firstChild);
    if (sized) sized.observe(box);
    var tall = box.offsetHeight;
    if (from) box.focus();
    else if (coversKey(tall)) {
      box.hidden = true;
      window.addEventListener('scroll', function free() {
        if (coversKey(tall)) return;
        box.hidden = false;
        window.removeEventListener('scroll', free);
      }, { passive: true });
    }

    // Re-translate live if the visitor switches language while it is open.
    document.addEventListener('xenon:lang', function () {
      box.setAttribute('aria-label', t('title'));
      words.textContent = t('body') + ' ';
      no.textContent = t('reject');
      yes.textContent = t('accept');
      link.textContent = t('more');
    });
  }

  function boot() {
    if (stored()) return; // already chosen — the inline block replayed it
    // Not inside a layout preview (the hub admin frames the catalog page to show
    // an arrangement). Two reasons, and either alone is enough: the dialog covers
    // the very thing being previewed, and a consent decision must be made by a
    // visitor on the real page — not tapped through inside somebody's admin panel,
    // where it would silently store an answer for a choice never really presented.
    if (/(?:^|[#&])sf-preview=/.test(location.hash || '')) return;
    // Same for the hub's banner preview (promo.js), which frames the home page.
    if (/[?&]promo-preview=1(?:&|$)/.test(location.search || '') && window.parent !== window) return;
    // The live demo framed in the home page: the page around it already asked.
    if (/^\/demo(\/|$)/.test(location.pathname) && window.parent !== window) return;
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Lets the privacy page offer a "change your choice" affordance.
  window.xenonConsentReset = function () {
    try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(MAKER_SEEN_KEY); } catch (e) { /* private mode */ }
    render(document.activeElement);
  };
})();
