// docs/bit-square/find.js: finding a Bit without knowing its number: by name, by colour, by what it wears,
// or by all of them together, in the page's language. Needs crowd.js and words.js first.
(() => {
  'use strict';
  const S = window.BitSquare;
  const { lang, itemName } = S.words;
  // How people call the engine's hues, in this order, in each language.
  const HUES = [
    'green',
    'teal',
    'mint',
    'lime',
    'cyan',
    'sky',
    'blue',
    'indigo',
    'violet',
    'magenta',
    'rose',
    'coral',
    'red',
    'orange',
    'gold',
    'lemon',
  ];
  const COLOURS = {
    en: [
      'green',
      'teal green',
      'mint green',
      'lime green',
      'cyan light blue',
      'sky light blue',
      'blue',
      'indigo blue',
      'violet purple',
      'magenta pink fuchsia',
      'rose pink',
      'coral red orange',
      'red',
      'orange',
      'gold yellow',
      'lemon yellow',
    ],
    it: [
      'verde',
      'verde acqua petrolio',
      'menta verde acqua',
      'lime verde',
      'azzurro ciano',
      'celeste azzurro',
      'blu azzurro',
      'indaco blu',
      'viola lilla',
      'fucsia magenta rosa',
      'rosa',
      'corallo rosso arancione',
      'rosso',
      'arancione',
      'oro giallo',
      'limone giallo',
    ],
    es: [
      'verde',
      'verde azulado',
      'menta verde',
      'lima verde',
      'cian celeste',
      'celeste azul',
      'azul',
      'índigo azul',
      'violeta morado lila',
      'fucsia magenta rosa',
      'rosa',
      'coral rojo naranja',
      'rojo',
      'naranja',
      'oro dorado amarillo',
      'limón amarillo',
    ],
    fr: [
      'vert',
      'vert bleu canard',
      'menthe vert',
      'citron vert',
      'cyan bleu clair',
      'bleu ciel',
      'bleu',
      'indigo bleu',
      'violet mauve',
      'fuchsia magenta rose',
      'rose',
      'corail rouge orange',
      'rouge',
      'orange',
      'or doré jaune',
      'citron jaune',
    ],
    ja: [
      '緑 みどり グリーン',
      '青緑 緑',
      'ミント 緑',
      '黄緑 ライム 緑',
      '水色 シアン',
      '空色 水色 青',
      '青 あお ブルー',
      '藍色 青',
      '紫 むらさき',
      'マゼンタ ピンク',
      'ピンク 桃色',
      'コーラル 赤',
      '赤 あか',
      'オレンジ 橙',
      '金 黄色',
      'レモン 黄色',
    ],
    ko: [
      '초록 녹색',
      '청록',
      '민트 초록',
      '라임 연두',
      '하늘색 청록',
      '하늘색 파랑',
      '파랑 파란색',
      '남색 파랑',
      '보라 보라색',
      '자홍 분홍',
      '분홍 핑크',
      '산호 빨강',
      '빨강 빨간색',
      '주황 주황색',
      '금색 노랑',
      '레몬 노랑',
    ],
    zh: [
      '绿 绿色',
      '青绿 绿色',
      '薄荷 绿色',
      '黄绿 绿色',
      '青色 浅蓝',
      '天蓝 蓝色',
      '蓝 蓝色',
      '靛蓝 蓝色',
      '紫 紫色',
      '品红 粉色',
      '粉 粉色',
      '珊瑚 红色',
      '红 红色',
      '橙 橙色',
      '金 黄色',
      '柠檬 黄色',
    ],
  };
  const SMALL = new Set(
    'il lo la i gli le un uno una di da del e con col mio the a an of with my and el los las de y con mi un du des et avec mon ma'.split(' '),
  );
  const SPACELESS = lang === 'ja' || lang === 'zh' || lang === 'ko';

  const plain = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC');
  const wordsIn = (s) =>
    plain(s)
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
  // "gialla", "gialli" and "giallo" are the same colour.
  const stem = (w) => (w.length > 3 ? w.replace(/(es|[aeios])$/, '') : w);
  const colours = (bit) => (COLOURS[lang] || COLOURS.en)[bit.genes.palette === 'classic' ? 0 : HUES.indexOf(bit.genes.palette.split('-')[0])] || '';

  const kept = new Map();
  function known(bit) {
    if (!kept.has(bit)) {
      const things = bit.worn.filter((id) => id !== 'hut').map(itemName);
      const words = [bit.name || 'bit', String(bit.number), colours(bit), ...things].flatMap(wordsIn);
      kept.set(bit, { bit, name: plain(bit.name || 'bit'), words });
    }
    return kept.get(bit);
  }
  /** A number as people write it, and as the page does: 1284, 1.284, #1284, Bit n. 1.284; 0 when it is not one. */
  const numberIn = (text) => (/^(?:(?:bit\s*)?(?:#|n[.°º]+|no\.?)\s*)?\d[\d\s.,]*$/i.test(text.trim()) ? Number(text.replace(/\D/g, '')) : 0);

  /** The Bits that answer to what was written, the best answers first and then the last born. */
  function matches(text) {
    const whole = plain(text.trim());
    if (!whole) return [];
    const all = S.crowd.bits
      .filter((b) => !b.house)
      .map(known)
      .sort((a, b) => b.bit.number - a.bit.number);
    // A number is that one Bit, and whoever is called so: never the ones it is only a piece of.
    const number = numberIn(text);
    if (number)
      return [...all.filter((k) => k.bit.number === number), ...all.filter((k) => k.name === whole && k.bit.number !== number)].map((k) => k.bit);
    const asked = wordsIn(whole).filter((w) => !SMALL.has(w));
    const says = (k, w) => (/^\d+$/.test(w) ? k.words.includes(w) : hasWord(k, w));
    const hasWord = (k, w) => k.words.some((o) => o.startsWith(w) || stem(o) === stem(w) || (SPACELESS && (o.includes(w) || w.includes(o))));
    const named = all.filter((k) => k.name === whole);
    const like = asked.length ? all.filter((k) => !named.includes(k) && asked.every((w) => says(k, w))) : [];
    return [...named, ...like].map((k) => k.bit);
  }
  S.find = Object.freeze({ matches, numberIn });
})();
