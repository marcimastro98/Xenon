// docs/bit-square/shop.js: the fitting room of the shop under the square. A Bit puts on what is taken off the
// shelves, one thing a place, and does what it does with it; the counter adds up the Sparks and sends it out in
// the square dressed like that. It is the visitor's own Bit once the page knows it, a made-up one until then.
// Needs goods.js, card.js and rarity.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { bit: B, bitGenome, bitPlayer, bitWardrobe: W } = globalThis.Xenon;
  const { say, num, act, itemName } = S.words;
  const { button } = S.card;
  const { actOf } = S.sprites;
  const { CALM } = S.life;
  const MONTHLY = 300; // the Sparks every supporter plan brings a month
  const MIRROR = '#cfe6ee';
  const FIRST = ['beret', 'guitar']; // what it wears when one walks in
  const PLACES = ['head', 'neck', 'hand', 'feet']; // where a look drawn by lot puts something
  const $ = (id) => document.getElementById(id);
  const room = $('shop');
  const on = { out: null }; // what the page listens to: it goes out in the square

  const other = button(say('stranger'), 'sq-key', () => change());
  const send = button(say('sendOut'), 'sq-key is-gold', () => on.out?.({ genes: bit.genes, mine: bit.mine, worn: [...worn] }, star()));

  let bit = { genes: bitGenome.decode(S.goods.MODEL), called: '', mine: false, own: [] };
  let worn = [...FIRST];
  let last = 'guitar'; // the thing talked about
  let look = null;
  let player = null;

  const items = () => worn.map((id) => W.item(id)).filter(Boolean);
  const dress = () => {
    look = S.sprites.look(bit.genes, worn, MIRROR);
    player ||= bitPlayer.mount($('sq-fit'), { look: () => look, fidgets: false });
    player.refresh();
    S.under.portray(bit.genes, worn);
  };
  const perform = (clip) => clip && B.clip(clip) && player.play(clip);

  // ── the counter ──
  function why(total, all) {
    if (total) return say(total <= MONTHLY ? 'billEnough' : 'billMore', { n: num(MONTHLY), m: num(Math.ceil(total / MONTHLY)) });
    if (all.some((it) => it.source === 'supporter')) return say('billSupporter');
    return say(all.length ? 'billFree' : 'billEmpty');
  }
  function count() {
    const all = items().filter((it) => !bit.own.includes(it.id));
    const total = all.reduce((sum, it) => sum + (it.source === 'shop' ? it.price : 0), 0);
    $('sq-bill-n').textContent = num(total);
    $('sq-bill-why').textContent = why(total, all);
    send.disabled = !worn.length;
  }
  function tell() {
    const id = worn.includes(last) ? last : '';
    $('sq-fit-name').textContent = id ? itemName(id) : say(bit.mine ? 'tagMine' : 'fitName', { name: bit.called });
    $('sq-fit-does').textContent = id ? act(id) : say('fitTap');
    for (const b of room.querySelectorAll('.rm-item')) b.setAttribute('aria-pressed', String(worn.includes(b.dataset.item)));
    count();
  }
  function show(clip) {
    dress();
    tell();
    if (clip) perform(clip);
  }

  // ── on and off ──
  function put(id) {
    const it = W.item(id);
    if (!it) return;
    worn = [...worn.filter((w) => W.item(w)?.slot !== it.slot), id];
    last = id;
    show(it.slot === 'move' ? 'cheer' : actOf(id) || 'pose');
  }
  function off(id) {
    worn = worn.filter((w) => w !== id);
    last = '';
    show('hello');
  }
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  /** A whole look by lot: something in most places, from the shelves. */
  function byLot() {
    const there = W.ITEMS.filter((it) => it.source !== 'founder' && S.goods.isOut(it) && room.querySelector(`[data-item="${CSS.escape(it.id)}"]`));
    const places = PLACES.filter(() => Math.random() < 0.75);
    worn = (places.length ? places : PLACES).map((slot) => pick(there.filter((it) => it.slot === slot)).id);
    last = pick(worn);
    show(actOf(last) || 'pose');
  }
  let own = null; // the visitor's own Bit, to come back to: [who, its things]
  /** Somebody else in the fitting room: { genes, called, mine }, and what it already has. */
  function enter(who, things = []) {
    bit = { called: '', mine: false, ...who, own: things };
    if (bit.mine) own = [who, things];
    worn = [...things];
    last = '';
    other.textContent = say(own && !bit.mine ? 'backToMine' : 'stranger');
    show('hello');
  }
  /** Another Bit tries the same things on; the visitor's own comes back when it was sent away. */
  function change() {
    const [who, things] = own && !bit.mine ? own : [{ genes: bitGenome.decode(S.nest.seed()) }, []];
    const kept = worn.filter((id) => !bit.own.includes(id));
    enter(who, things);
    for (const id of kept) put(id);
  }

  room.addEventListener('click', (e) => {
    const b = e.target instanceof Element && e.target.closest('.rm-item');
    if (!b) return;
    if (b.getAttribute('aria-pressed') === 'true') off(b.dataset.item);
    else put(b.dataset.item);
  });
  $('sq-fit').addEventListener('click', () => player.poke());

  /** The scene it goes out with: the thing talked about, or the dearest it wears. */
  function star() {
    const dear = items().sort((p, q) => (q.price || 0) - (p.price || 0))[0]?.id;
    return worn.includes(last) ? last : dear || '';
  }
  $('sq-fit-acts').append(button(say('byLot'), 'sq-key', byLot), other);
  $('sq-bill-acts').append(send);
  S.goods.fill();
  show(CALM ? '' : actOf(last));
  S.shop = Object.freeze({
    on,
    enter,
    put,
    /** The hub's things are here: they take their place on the shelves. */
    restock() {
      S.goods.fill();
      tell();
    },
  });
})();
