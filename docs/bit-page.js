// docs/bit-page.js: the Bit page (bit.html). With #<number> it draws that person's Bit as
// their own Xenon does, from the hub's public answer (GET /bit/<n>: its look, number, name,
// stage, what it wears, its badges and the traits it earned), with its profile under the sheet
// (bit-profile.js). Without one, the last Bits shown
// stand on the sheet, each alive with its own rhythm (GET /bit/stats), or the classic Bit while
// fewer than CROWD_MIN are shown. A Bit is here only while its owner shows it (server/bit/publish.js).
// window.BitPage hands the page's words, a Bit's colours and the hub reader to /bit-wall.js (every Bit).
// Needs /create/bit-kit.js first (the engine). Every name from the hub goes in as text, never markup.
(() => {
  'use strict';
  const X = globalThis.Xenon;
  const HUB = 'https://xenon-supporter-hub.xenonedge.workers.dev';
  const HASH = /^#([1-9]\d{0,8})$/;
  const STAGES = ['baby', 'young', 'adult', 'veteran', 'legend'];
  const NAME_MAX = 24;
  const CROWD_MIN = 3;
  const CROWD_MAX = 6;
  const TIMEOUT_MS = 10000;

  const WORDS = {
    en: { next: 'Next to hatch', crowd: 'The last Bits shown', number: 'Bit #{n}', bornOf: '{number}, hatched on {date}.', born: 'Hatched on {date}.', stageOf: '{stage}, stage {i} of 5.', founder: 'One of the Founders: its Xenon was there before Bits hatched.', shiny: 'Shiny, as 1 Bit in {n} is.', classic: 'Classic green, as 1 Bit in {n} is.', trait: 'Its rarest trait shows up on 1 Bit in {n}.', looking: 'Looking for Bit #{n}.', missing: 'Bit #{n} is not on the site. Its owner may have taken it down.', offline: 'The page could not reach Xenon. Try again in a minute.', count: '{born} Bits hatched, {shown} shown here.', none: 'No Bit is shown here yet.', peekOpen: 'Open its profile', peekPicked: 'Picked up', baby: 'Baby', young: 'Young', adult: 'Adult', veteran: 'Veteran', legend: 'Legend' },
    it: { next: 'Il prossimo a nascere', crowd: 'Gli ultimi Bit mostrati', number: 'Bit n. {n}', bornOf: '{number}, nato il {date}.', born: 'Nato il {date}.', stageOf: '{stage}, stadio {i} di 5.', founder: 'Uno dei Fondatori: il suo Xenon c’era già prima che nascessero i Bit.', shiny: 'Brillante, come 1 Bit su {n}.', classic: 'Verde classico, come 1 Bit su {n}.', trait: 'Il suo tratto più raro ce l’ha 1 Bit su {n}.', looking: 'Cerco il Bit n. {n}.', missing: 'Il Bit n. {n} non è sul sito. Forse chi lo ha lo ha tolto.', offline: 'La pagina non raggiunge Xenon. Riprova tra un minuto.', count: '{born} Bit nati, {shown} mostrati qui.', none: 'Qui non è ancora mostrato nessun Bit.', peekOpen: 'Apri la sua scheda', peekPicked: 'Ha imparato', baby: 'Cucciolo', young: 'Giovane', adult: 'Adulto', veteran: 'Veterano', legend: 'Leggenda' },
    es: { next: 'El próximo en nacer', crowd: 'Los últimos Bits mostrados', number: 'Bit n.º {n}', bornOf: '{number}, nacido el {date}.', born: 'Nacido el {date}.', stageOf: '{stage}, etapa {i} de 5.', founder: 'Uno de los Fundadores: su Xenon ya estaba antes de que nacieran los Bits.', shiny: 'Brillante, como 1 Bit de cada {n}.', classic: 'Verde clásico, como 1 Bit de cada {n}.', trait: 'Su rasgo más raro lo tiene 1 Bit de cada {n}.', looking: 'Buscando el Bit n.º {n}.', missing: 'El Bit n.º {n} no está en el sitio. Puede que su dueño lo haya quitado.', offline: 'La página no pudo conectar con Xenon. Inténtalo de nuevo en un minuto.', count: '{born} Bits nacidos, {shown} mostrados aquí.', none: 'Aún no se muestra ningún Bit aquí.', peekOpen: 'Abrir su perfil', peekPicked: 'Ha aprendido', baby: 'Cría', young: 'Joven', adult: 'Adulto', veteran: 'Veterano', legend: 'Leyenda' },
    fr: { next: 'Le prochain à éclore', crowd: 'Les derniers Bits montrés', number: 'Bit n° {n}', bornOf: '{number}, éclos le {date}.', born: 'Éclos le {date}.', stageOf: '{stage}, stade {i} sur 5.', founder: 'Un des Fondateurs : son Xenon était là avant l’éclosion des Bits.', shiny: 'Chromatique, comme 1 Bit sur {n}.', classic: 'Vert classique, comme 1 Bit sur {n}.', trait: 'Son trait le plus rare ne se voit que sur 1 Bit sur {n}.', looking: 'Recherche du Bit n° {n}.', missing: 'Le Bit n° {n} n’est pas sur le site. Son propriétaire l’a peut-être retiré.', offline: 'La page n’a pas pu joindre Xenon. Réessayez dans une minute.', count: '{born} Bits éclos, {shown} montrés ici.', none: 'Aucun Bit n’est encore montré ici.', peekOpen: 'Ouvrir son profil', peekPicked: 'A appris', baby: 'Bébé', young: 'Jeune', adult: 'Adulte', veteran: 'Vétéran', legend: 'Légende' },
    ja: { next: '次に生まれる Bit', crowd: '最近公開された Bit', number: 'Bit #{n}', bornOf: '{number}、{date}に誕生。', born: '{date}に誕生。', stageOf: '{stage}（5段階中{i}段階目）。', founder: 'Bit が生まれる前からある Xenon で生まれた、ファウンダーの Bit です。', shiny: '色違いで、{n}体に1体です。', classic: 'クラシックグリーンで、{n}体に1体です。', trait: 'いちばん珍しい特徴は{n}体に1体です。', looking: 'Bit #{n} を探しています。', missing: 'Bit #{n} はサイトにありません。持ち主が取り下げた可能性があります。', offline: 'Xenon に接続できませんでした。少し待ってからもう一度お試しください。', count: '誕生した Bit は {born} 体、ここで公開中は {shown} 体です。', none: 'まだ公開されている Bit はありません。', peekOpen: 'プロフィールを開く', peekPicked: '身についたこと', baby: 'ベビー', young: 'ヤング', adult: 'アダルト', veteran: 'ベテラン', legend: 'レジェンド' },
    ko: { next: '다음에 태어날 Bit', crowd: '최근 공개된 Bit', number: 'Bit #{n}', bornOf: '{number}, {date}에 태어났어요.', born: '{date}에 태어났어요.', stageOf: '{stage}, 5단계 중 {i}단계예요.', founder: 'Bit가 태어나기 전부터 있던 Xenon에서 태어난 창립 멤버예요.', shiny: '이로치예요. {n}마리 중 1마리꼴이에요.', classic: '클래식 그린이에요. {n}마리 중 1마리꼴이에요.', trait: '가장 희귀한 특징은 {n}마리 중 1마리만 가져요.', looking: 'Bit #{n}을(를) 찾는 중이에요.', missing: 'Bit #{n}은(는) 사이트에 없어요. 주인이 내렸을 수 있어요.', offline: 'Xenon에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', count: '태어난 Bit {born}마리, 여기 공개된 Bit {shown}마리.', none: '아직 공개된 Bit가 없어요.', peekOpen: '프로필 열기', peekPicked: '배운 것', baby: '아기', young: '청소년', adult: '어른', veteran: '베테랑', legend: '전설' },
    zh: { next: '下一个孵化', crowd: '最近展示的 Bit', number: 'Bit #{n}', bornOf: '{number}，{date} 孵化。', born: '{date} 孵化。', stageOf: '{stage}，五个阶段中的第 {i} 个。', founder: '创始成员：它的 Xenon 在 Bit 出现之前就已经在了。', shiny: '闪光，{n} 个 Bit 中才有 1 个。', classic: '经典绿，{n} 个 Bit 中才有 1 个。', trait: '它最稀有的特征，{n} 个 Bit 中才有 1 个。', looking: '正在查找 Bit #{n}。', missing: 'Bit #{n} 不在网站上，可能已被主人撤下。', offline: '无法连接 Xenon，请稍后再试。', count: '已孵化 {born} 个 Bit，这里展示 {shown} 个。', none: '这里还没有展示任何 Bit。', peekOpen: '打开它的资料', peekPicked: '学到的', baby: '幼崽', young: '少年', adult: '成年', veteran: '老兵', legend: '传奇' },
  };
  const lang = (document.documentElement.lang || 'en').slice(0, 2);
  const W = WORDS[lang] || WORDS.en;
  const say = (key, vars = {}) => String(W[key] || WORDS.en[key]).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const num = (n) => new Intl.NumberFormat(lang).format(n);
  const date = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const $ = (id) => document.getElementById(id);
  const title = $('pg-h');
  const stage = $('bit-stage');
  const caption = $('bit-caption');
  const note = $('bit-note');
  const NAME = title.textContent.trim();
  const ready = !!(X && X.bit && X.bitLook && X.bitWardrobe && X.bitPlayer && globalThis.XenonBit);

  const profile = () => window.BitProfile || { show() {}, hide() {} };

  // The ground and the words in the Bit's own hue, deep enough for light text on every palette
  // (as the app's card, server/js/bit-companion/card-dna.js).
  function colors(genes) {
    const C = X && X.bitColor;
    const pal = C && X.bitGenome && X.bitGenome.palette(genes.palette);
    if (!pal) return null;
    const [, chroma, h] = C.toOklch(pal.body);
    const c = Math.min(chroma, 0.12);
    return { ink: C.oklch(0.22, c * 0.45, h), text: C.oklch(0.97, c * 0.12, h), muted: C.oklch(0.8, c * 0.35, h), line: C.oklch(0.34, c * 0.5, h) };
  }

  // Its rarest part from its own genes (bitGenome.rarity), only past common: every common part has
  // the same odds, so on most Bits it would say the same number.
  function rarest(genes) {
    let top = null;
    try { top = X?.bitGenome ? X.bitGenome.rarity(genes)[0] : null; } catch { top = null; }
    if (!top || top.tier === 'c' || !Number.isFinite(top.oneIn) || top.oneIn < 2) return null;
    return { gene: String(top.gene), id: String(top.id), oneIn: top.oneIn };
  }

  // The hub's answer of one Bit, checked here: anything off and it is not drawn.
  // traits: the ids its Xenon said it earned, or null when it does not say (bit-profile.js).
  function clean(b) {
    if (!b || typeof b !== 'object' || !Number.isSafeInteger(b.number) || b.number < 1) return null;
    if (!b.genes || typeof b.genes !== 'object') return null;
    const name = typeof b.name === 'string' ? [...b.name.replace(/[\p{C}]/gu, '').trim()].slice(0, NAME_MAX).join('') : '';
    const rare = rarest(b.genes);
    return {
      number: b.number,
      name,
      stage: STAGES.includes(b.stage) ? b.stage : 'baby',
      worn: Array.isArray(b.worn) ? b.worn.filter((id) => typeof id === 'string').slice(0, 16) : [],
      founder: b.founder === true,
      born: typeof b.born === 'string' ? b.born : '',
      genes: b.genes,
      traits: Array.isArray(b.traits) ? b.traits.filter((id) => typeof id === 'string').slice(0, 12) : null,
      rare,
    };
  }

  async function getJson(path) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(HUB + path, { credentials: 'omit', signal: ctl.signal });
      const body = await res.json().catch(() => null);
      // The drawings of the things made on the hub that its Bits wear, each checked by the wardrobe.
      if (ready && Array.isArray(body?.items)) X.bitWardrobe.addItems(body.items);
      return { status: res.status, body };
    } finally { clearTimeout(timer); }
  }

  // The hub's count and the last Bits shown, asked once for the sheet and the wall.
  let statsAsk = null;
  function stats() {
    if (!statsAsk) {
      statsAsk = getJson('/bit/stats').then((out) => {
        const body = out && out.body;
        if (!body || body.ok !== true || !Number.isSafeInteger(body.born) || !Number.isSafeInteger(body.shown)) return null;
        return { born: body.born, shown: body.shown, recent: (Array.isArray(body.recent) ? body.recent : []).map(clean).filter(Boolean) };
      }, () => null);
    }
    return statsAsk;
  }

  // What stands on the sheet: the person's own Bit, the egg while it is looked for, the last Bits
  // shown, or the classic one. `players` are what gets stopped when it changes.
  let big = null; // { key, players }
  function onSheet(key, build) {
    if (big && big.key === key) return big.players;
    if (big) for (const p of big.players) p.destroy();
    stage.replaceChildren();
    stage.classList.toggle('is-crowd', key === 'crowd');
    big = { key, players: build() };
    return big.players;
  }

  function bigBit(key, label) {
    const [api] = onSheet(key, () => [key === 'classic' ? X.bitPlayer.mount(stage, { label, mood: 'idle' }) : globalThis.XenonBit.mount(stage, { label })]);
    const svg = stage.querySelector('svg[role="img"]');
    if (svg) svg.setAttribute('aria-label', label);
    return api;
  }

  // The last Bits shown, side by side, each with its own rhythm; a tap opens its page.
  function crowd(bits) {
    onSheet('crowd', () => {
      const list = document.createElement('ul');
      list.className = 'bitp-crowd';
      list.setAttribute('aria-label', say('crowd'));
      stage.append(list);
      return bits.slice(0, CROWD_MAX).map((bit) => {
        const number = say('number', { n: num(bit.number) });
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = '#' + bit.number;
        a.setAttribute('aria-label', bit.name ? `${bit.name}, ${number}` : number);
        const spot = document.createElement('span');
        spot.className = 'bitp-crowd-bit';
        const name = document.createElement('b');
        name.textContent = bit.name || '#' + num(bit.number);
        a.append(spot, name);
        li.append(a);
        list.append(li);
        const api = globalThis.XenonBit.mount(spot, {});
        api.set({ ok: true, hatched: true, genes: bit.genes, worn: bit.worn });
        return api;
      });
    });
  }

  function rareText(r) {
    if (!r) return '';
    const key = r.gene === 'shiny' ? 'shiny' : r.id === 'classic' ? 'classic' : 'trait';
    return say(key, { n: num(r.oneIn) });
  }

  // What the page says of a Bit, as sentences: its number and hatch day, its stage, then
  // what makes it rare. Japanese and Chinese sentences follow each other with no space.
  function facts(bit, number) {
    const day = bit.born ? date(bit.born) : '';
    const born = day ? say(bit.name ? 'bornOf' : 'born', { number, date: day }) : (bit.name ? number + '.' : '');
    const stage = say('stageOf', { stage: say(bit.stage), i: STAGES.indexOf(bit.stage) + 1 });
    return [born, stage, bit.founder ? say('founder') : '', rareText(bit.rare)]
      .filter(Boolean).join(lang === 'ja' || lang === 'zh' ? '' : ' ');
  }

  function setLine(el, text) {
    el.textContent = text;
    el.hidden = !text;
  }

  let asked = 0;
  function showClassic(message) {
    profile().hide();
    title.textContent = NAME;
    setLine(caption, '');
    setLine(note, message || '');
    if (!ready) return;
    if (message) { bigBit('classic', NAME); return; }
    const ask = ++asked;
    stats().then((s) => {
      if (ask !== asked) return;
      if (s && s.recent.length >= CROWD_MIN) crowd(s.recent);
      else bigBit('classic', NAME);
    });
  }

  async function showOne(n) {
    const ask = ++asked;
    const number = say('number', { n: num(n) });
    profile().hide();
    title.textContent = number;
    setLine(caption, '');
    setLine(note, say('looking', { n: num(n) }));
    bigBit('bit:' + n, number).set({ ok: true, hatched: false });
    let out = null;
    try { out = await getJson('/bit/' + n); } catch { out = null; }
    if (ask !== asked) return;
    const bit = out && out.body && out.body.ok === true ? clean(out.body.bit) : null;
    if (!bit || bit.number !== n) {
      showClassic(out && out.status === 404 ? say('missing', { n: num(n) }) : say('offline'));
      return;
    }
    title.textContent = bit.name || number;
    setLine(caption, facts(bit, number));
    setLine(note, '');
    bigBit('bit:' + n, bit.name || number).set({ ok: true, hatched: true, genes: bit.genes, worn: bit.worn });
    profile().show(bit, { colors: colors(bit.genes), title: bit.name || number, stageNames: STAGES.map((id) => [id, say(id)]) });
  }

  function route() {
    const m = HASH.exec(location.hash);
    if (m) showOne(Number(m[1]));
    else showClassic('');
  }

  window.BitPage = Object.freeze({ ready, say, num, date, clean, colors, getJson, stats, STAGES });
  if (!ready) {
    setLine(note, say('offline'));
    return;
  }
  window.addEventListener('hashchange', () => {
    if (location.hash && !HASH.test(location.hash)) return; // an anchor on the page (#wardrobe): the browser scrolls there
    route();
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
    title.focus({ preventScroll: true });
  });
  route();
})();
