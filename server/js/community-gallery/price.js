// What an entry costs or where it stands, in a few words: the card's price line, the supporter tier
// mark with its Sparks price, the meter of a numbered drop, and the facts on its page.
'use strict';

window.CommunityGalleryPrice = (wrapper) => {
  const {
    entryInstallState, dropUnavailable, dropSoldOut, sparksOnly, icon, installsText, insideWords,
  } = wrapper;

  const { t, el, limitedLeftText, sparksPriceText, blockedText } = window.CommunityGalleryWords;

  function limitedMeter(entry) {
    const { total, left } = limitedStock(entry.limited);
    const meter = el('div', 'cst-meter');
    const bar = el('div', 'cst-meter-bar'); const fill = el('div', 'cst-meter-fill');
    fill.style.width = Math.round(((total - left) / total) * 100) + '%'; bar.appendChild(fill); meter.appendChild(bar);
    meter.appendChild(el('span', 'cst-meter-left', limitedLeftText(entry)));
    return meter;
  }

  function detailFacts(entry) {
    const facts = el('dl', 'cst-facts');
    const fact = (label, value) => {
      const row = el('div', 'cst-fact');
      row.appendChild(el('dt', null, label)); row.appendChild(value);
      facts.appendChild(row);
    };
    // A package names everything it holds, on a row of its own above the rest.
    const inside = insideWords(entry);
    if (inside.length) fact(t('gallery_fact_inside', 'Inside'), el('dd', 'cst-fact-inside', inside.join(', ')));
    if (entry.version) fact(t('gallery_fact_version', 'Version'), el('dd', null, entry.version));
    const installs = el('dd', 'cgal-installs', installsText(entry.id));
    installs.dataset.id = entry.id;
    fact(t('gallery_fact_installs', 'Installs'), installs);
    // What it is for; an entry the hub has not filed under a topic still shows its old category.
    const topic = window.CommunityGalleryTopics.label(entry.topic);
    if (topic) fact(t('gallery_fact_category', 'Category'), el('dd', null, topic));
    else if (entry.category) fact(t('gallery_fact_category', 'Category'), el('dd', null, t('gallery_cat_' + entry.category.replace('-', '_'), entry.category)));
    return facts;
  }

  // What an entry costs or where it stands, in a few words, for the card's line.
  function priceInto(node, entry, quiet) {
    const state = entryInstallState(entry);
    const says = (text) => { node.textContent = text; };
    if (state === 'current') return says(t('gallery_installed', 'Installed'));
    if (state === 'update') return says(t('gallery_update', 'Update…').replace(/\s*(…|\.\.\.)$/, ''));
    if (blockedText(entry)) return says(blockedText(entry));
    if (entry.limited) {
      if (dropUnavailable(entry)) return says(dropSoldOut(entry) ? t('gallery_limited_soldout', 'Sold out') : t('gallery_limited_closed', 'Claims closed'));
      return says(limitedLeftText(entry));
    }
    if (sparksOnly(entry)) {
      if (window.XenonCredits) node.appendChild(window.XenonCredits.spark({ still: true }));
      // The unit too: a bare "300" beside the spark said nothing to someone new to Sparks.
      node.appendChild(document.createTextNode(sparksPriceText(entry.sparks)));
      return undefined;
    }
    if (entry.locked || entry.supportersOnly) return quiet ? undefined : says(t('gallery_locked_badge', 'Supporters'));
    return says(t('gallery_price_free', 'Free'));
  }

  // The supporter-tier mark; a Sparks-only drop shows its price instead.
  // A drop also sold for Sparks names that second way in next to the first.
  function lockedTierInto(node, entry, label, withUsd) {
    if (sparksOnly(entry) && window.XenonCredits) {
      node.appendChild(window.XenonCredits.offerMark());
      node.appendChild(el('span', null, sparksPriceText(entry.sparks, withUsd)));
      return;
    }
    node.appendChild(icon('supporters'));
    node.appendChild(el('span', null, label));
    if (!entry.limited && entry.sparks > 0) {
      node.appendChild(el('span', null, t('gallery_or_sparks', 'or {price}').replace('{price}', sparksPriceText(entry.sparks, withUsd))));
    }
  }

  // The hero's word on the price, above its key: the copies a numbered drop has left, the
  // supporter tier with its Sparks price, or Free. Nothing once it is installed, and nothing
  // for a Sparks-only drop, whose key already names its price.
  function heroOffer(entry) {
    if (entry.limited) return dropUnavailable(entry) ? null : limitedMeter(entry);
    if (entryInstallState(entry) !== 'none' || sparksOnly(entry)) return null;
    const line = el('p', 'cst-hero-offer');
    if (entry.locked || entry.supportersOnly) lockedTierInto(line, entry, t('gallery_hero_supporters', 'Included for supporters'), true);
    else line.textContent = t('gallery_price_free', 'Free');
    return line;
  }

  return { limitedMeter, detailFacts, priceInto, lockedTierInto, heroOffer };
};
