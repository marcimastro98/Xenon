// The supporter pass on the item pages that tools/build-seo.mjs writes: the keys of an entry a pass
// opens, and the ticket at the end of its page. The home and the catalog draw the same one
// (docs/pass.css); server/test/site-pass.test.mjs holds the words and the prices of the three together.

// Both plans are sold on the membership page, not on the one-off coffee page.
export const SUPPORT = 'https://www.buymeacoffee.com/marcimastro98/membership';
const TRIAL = 'https://xenon-supporter-hub.xenonedge.workers.dev/trial';
// The Sparks a supporter's pass gets each month (MONTHLY in the app's js/store-supporters/sparks-store.js).
export const SPARKS_MONTHLY = 300;

/**
 * The two keys of a locked entry and the line under them: joining, then the free week where it opens
 * this entry, else the code.
 * @param {string} inCatalog the entry's address in the catalog
 * @param {boolean} tryIt the free week opens it (trial-covers.mjs)
 */
export function passKeys(inCatalog, tryIt) {
  const join = `<a class="pg-key two-line" href="${SUPPORT}" target="_blank" rel="noopener" data-track="coffee_click" data-track-location="catalog_item"><span>Become a supporter</span><small>50 USD a year or 5 USD a month</small></a>`;
  if (!tryIt) {
    return { buttons: join + `<a class="pg-alt" href="${inCatalog}">I have a code</a>`, note: 'Included for supporters. What you unlock stays yours.' };
  }
  return {
    buttons: join + `<a class="pg-alt two-line" href="${TRIAL}" target="_blank" rel="noopener" data-track="trial_click" data-track-location="catalog_item"><span>Try 7 days free</span><small>No card, it ends by itself</small></a>`,
    note: `Have a code? <a href="${inCatalog}">Unlock it in the catalog</a>.`,
  };
}

/** The ticket: what the pass brings, one short line each, and the ways in on its stubs. */
export function ticket(tryIt) {
  const stub = (cls, href, track, price, unit, what, go) =>
    `      <a class="tier${cls}" href="${href}" target="_blank" rel="noopener" data-track="${track}" data-track-location="catalog_item_pass">
        <span class="tier-price">${price} <small>${unit}</small></span>
        <span class="tier-what">${what}</span>
        <span class="tier-go">${go}</span>
      </a>`;
  const mark = (body) => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" ${body}</svg>`;
  const facts = [
    [mark('fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 3 8l9 5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>'), 'Supporter packs and widgets'],
    [`<img src="/images/brand/spark.svg" width="16" height="16" alt="" loading="lazy" decoding="async">`, `${SPARKS_MONTHLY} Sparks a month`],
    [mark('fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/>'), 'What you unlock stays yours'],
  ].map(([icon, words]) => `<li>${icon}<span>${words}</span></li>`).join('');
  return `<section class="pg-body pass-box" aria-label="Supporter pass">
  <div class="pass ${tryIt ? 'is-two' : 'is-one'}">
    <div class="pass-own">
      <img class="pass-stage" src="/images/brand/pass-stage.svg" width="240" height="240" alt="" loading="lazy" decoding="async">
      <div class="pass-words">
        <h2>Supporter pass</h2>
        <ul class="pass-facts">${facts}</ul>
      </div>
    </div>
    <div class="tiers">
${[stub(' pick', SUPPORT, 'coffee_click', '50 USD', 'a year', 'Or 5 USD a month. Both renew until you cancel.', 'Become a supporter'),
    tryIt ? stub('', TRIAL, 'trial_click', '7 days', 'free', 'The supporter drops, once per PC. No card, and it ends by itself.', 'Try it free') : '',
  ].filter(Boolean).join('\n')}
    </div>
  </div>
</section>`;
}
