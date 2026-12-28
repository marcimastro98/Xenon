// docs/bit-square/card.js: the card of the Bit somebody touched, on a ground of its own hue as the card the
// app makes of it: who it is, its character, what it wears and what each thing does (a press shows it), how
// rare it looks, how grown it is and what it learned. Names come from the hub: text, never markup.
// Needs rarity.js, solo.js and words.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bit: B, bitColor, bitGenome, bitLook, bitPlayer, bitWardrobe } = globalThis.Xenon;
  const { say, num, date, act, itemName, numbered } = S.words;
  const { STAGES } = S.hub;
  const { actOf } = S.sprites;
  const { CALM } = S.life;

  const TRAITS = ['gamer', 'nightOwl', 'musicLover', 'coder', 'overclocker', 'earlyBird']; // server/bit/traits.js
  const AGAIN_MS = 9000; // its best act comes back on the card
  const THING_CELLS = 8; // how much of the Bit is in the picture of a thing
  const PLAIN = { ink: '#1d2420', text: '#f4f7f5', muted: '#b9c4bd', line: '#37423b' };

  const $ = (id) => document.getElementById(id);
  const card = $('sq-card');
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const button = (text, cls, press) => {
    const node = el('button', cls, text);
    node.type = 'button';
    node.addEventListener('click', press);
    return node;
  };
  const link = (text, cls, href, track) => {
    const node = el('a', cls, text);
    node.href = href;
    if (track) Object.assign(node.dataset, { track, trackLocation: 'bit_square' });
    return node;
  };

  // ── the ground, in the Bit's own hue, deep enough for light text on every palette ──
  function colours(genes) {
    const pal = bitGenome.palette(genes.palette);
    if (!pal) return PLAIN;
    const [, chroma, h] = bitColor.toOklch(pal.body);
    const c = Math.min(chroma, 0.12);
    const tone = (l, k) => bitColor.oklch(l, c * k, h);
    return { ink: tone(0.24, 0.5), text: tone(0.97, 0.12), muted: tone(0.83, 0.35), line: tone(0.36, 0.55) };
  }

  // ── its face, alive ──
  let look = null;
  let best = '';
  let player = null;
  function perform(clip) {
    if (clip && B.clip(clip)) player.play(clip);
  }
  function face(bit, worn, clip, ground) {
    look = bitLook.lookOf(bit.genes, { worn: bitWardrobe.outfit(worn), background: ground });
    player ||= bitPlayer.mount($('sq-face'), { look: () => look, fidgets: false });
    player.refresh();
    best = clip;
    if (!CALM) perform(clip || 'hello');
  }
  setInterval(() => {
    if (best && !card.hidden && !document.hidden && !CALM) perform(best);
  }, AGAIN_MS);

  // ── what it wears ──
  let drawn = 0;
  function picture(bit, id) {
    const pic = el('span', 'sq-thing-pic');
    const it = bitWardrobe.item(id);
    if (!it || it.slot === 'move') return pic;
    const dressed = bitLook.lookOf(bit.genes, { worn: bitWardrobe.outfit([id]), background: '#101010' });
    const [x, y, w, h] = bitWardrobe.closeUp(it, THING_CELLS);
    const clip = B.clip('idle');
    const code = B.frameSvg(clip, bitPlayer.stillIndex(clip), { size: 96, look: dressed, home: true, clipId: `sqt${drawn++}` });
    const img = new Image(96, 96);
    img.alt = '';
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.replace(/ viewBox="[^"]*"/, ` viewBox="${x} ${y} ${w} ${h}"`))}`;
    pic.append(img);
    return pic;
  }
  function price(id) {
    const it = bitWardrobe.item(id);
    if (it.source === 'supporter') return say('forSupporters', { month: date(`${it.month}-15`, { month: 'long' }) });
    return say('sparks', { n: num(it.price) });
  }
  function thing(bit, id, tryOn) {
    const li = el('li', 'sq-thing');
    const show = button('', 'sq-thing-show', () => perform(actOf(id) || 'pose'));
    const words = el('span', 'sq-thing-words');
    words.append(el('b', '', itemName(id)), el('span', '', act(id)));
    show.append(picture(bit, id), words);
    li.append(show);
    if (!S.crowd.isPaid(id)) return li;
    const buy = el('div', 'sq-thing-buy');
    buy.append(el('span', '', price(id)));
    if (tryOn) buy.append(button(say('tryOn'), 'sq-key is-gold', () => tryOn(id)));
    li.append(buy);
    return li;
  }
  function wardrobe(bit, tryOn) {
    const paid = (id) => (S.crowd.isPaid(id) ? 1 : 0);
    const worn = bit.worn.filter((id) => bitWardrobe.item(id) && itemName(id)).sort((a, b) => paid(b) - paid(a));
    if (!worn.length) return null;
    const box = el('section', 'sq-wears');
    const list = el('ul', 'sq-things');
    list.append(...worn.map((id) => thing(bit, id, tryOn)));
    box.append(el('h3', '', say('wears')), list);
    return box;
  }

  // ── its character, how grown it is, what it learned ──
  function character(g) {
    const box = el('section', 'sq-character');
    const temper = el('p', 'sq-temper');
    temper.append(el('b', '', say(`t_${g.temperament}`)), say(`d_${g.temperament}`));
    const list = el('dl', 'sq-facts');
    const move = el('dd');
    move.append(button(say(`q_${g.quirk}`), 'sq-play', () => perform(g.quirk)));
    list.append(el('dt', '', say('move')), move, el('dt', '', say('voice')), el('dd', '', say(`v_${g.voice}`)));
    box.append(el('h3', '', say('character')), temper, list);
    return box;
  }
  function growth(bit) {
    const box = el('section', 'sq-growth');
    const steps = el('ol', 'sq-stages');
    const at = STAGES.indexOf(bit.stage);
    STAGES.forEach((id, i) => {
      const li = el('li', i <= at ? 'is-done' : '', say(id));
      if (i === at) li.setAttribute('aria-current', 'step');
      steps.append(li);
    });
    box.append(el('h3', '', say('grow')), steps);
    return box;
  }
  function learned(bit) {
    const have = TRAITS.filter((id) => bit.traits?.includes(id));
    if (!have.length) return null;
    const box = el('section', 'sq-learned');
    const list = el('ul');
    for (const id of have) {
      const li = el('li');
      li.append(el('b', '', say(id)), el('span', '', say(`h_${id}`)));
      list.append(li);
    }
    box.append(el('h3', '', say('picked')), list);
    return box;
  }

  // ── the card ──
  const sentences = (...list) => list.filter(Boolean).join(['ja', 'zh'].includes(S.words.lang) ? '' : ' ');
  function whose(bit) {
    if (bit.house) return say('houseLine');
    const day = date(bit.born);
    const born = !day ? '' : bit.name ? say('bornOf', { number: numbered(bit), date: day }) : say('born', { date: day });
    return sentences(born, bit.founder ? say('founder') : '');
  }
  function open(bit, worn, clip) {
    const c = colours(bit.genes);
    for (const [k, v] of Object.entries(c)) card.style.setProperty(`--bit-${k}`, v);
    card.classList.toggle('is-house', !!bit.house);
    card.hidden = false;
    face(bit, worn, clip, c.ink);
    return c;
  }
  const fill = (id, ...nodes) => $(id).replaceChildren(...nodes.filter(Boolean));

  /** The card of that Bit. acts: buttons under its name; tryOn(id): what "try it on my Bit" does; found: it was in the cave. */
  function show(a, { acts = [], tryOn = null, found = false } = {}) {
    const { bit } = a;
    const star = bit.worn.find(S.crowd.isPaid) || bit.worn.find((id) => id !== 'hut' && actOf(id));
    const c = open(bit, a.worn, star ? actOf(star) : '');
    $('sq-name').textContent = a.me ? say('tagMine', { name: bit.called }) : bit.called;
    $('sq-sub').textContent = sentences(found ? say('cave') : '', whose(bit));
    fill('sq-acts', ...acts);
    if (bit.house) {
      fill('sq-look');
      fill('sq-self', wardrobe(bit, tryOn));
      return;
    }
    fill('sq-look', S.rarity.block(bit, c.ink), character(bit.genes));
    fill('sq-self', wardrobe(bit, tryOn), growth(bit), learned(bit));
  }
  /** The card while that Bit tries a thing on: what it does, what it costs, where it is. */
  function trying(a, id, again) {
    const it = bitWardrobe.item(id);
    open(a.bit, a.worn, actOf(id));
    $('sq-name').textContent = itemName(id);
    $('sq-sub').textContent = sentences(say('trying', { name: a.bit.called }), act(id));
    const buy = el('p', 'sq-price', price(id));
    const supporter = it.source === 'supporter';
    const listed = document.querySelector(`.bitp-item[data-item="${CSS.escape(id)}"]`);
    const go = supporter
      ? link(say('support'), 'sq-key is-gold', '/#support', 'support_section')
      : link(say('toShop'), 'sq-key is-gold', listed ? '#shop' : '#wardrobe');
    if (listed) go.addEventListener('click', () => listed.click());
    fill('sq-acts', buy, go, button(say('tryOther'), 'sq-key', again));
  }
  /** What the person can put on their own Bit. */
  function closet(tryOn) {
    const box = el('div', 'sq-closet');
    const list = el('div', 'sq-closet-list');
    list.append(...S.house.things().map((id) => button(itemName(id), 'sq-key', () => tryOn(id))));
    box.append(el('h3', '', say('tryAny')), list);
    return box;
  }
  S.card = Object.freeze({ show, trying, closet, button, link, el });
})();
