// What a Store entry is FOR: the topic the hub files each entry under (`kind` says what it IS).
// It gives the chips over a list, Discover's shelves and a topic's own list. The ids are shared
// with the hub, the website catalog and the Discord catalog forum.
'use strict';

(() => {
  // Its own words and elements: it loads before the rest of the Store, which reads it.
  const t = (k, fb) => { const v = (typeof window.t === 'function') ? window.t(k) : k; return (v === k && fb != null) ? fb : v; };
  const el = makeEl; // shared DOM factory from utils.js

  // Display order. A new topic needs its words in every language and the hub's list.
  const TOPICS = [
    { id: 'pc', fallback: 'PC & hardware' },
    { id: 'everyday', fallback: 'Everyday' },
    { id: 'music-video', fallback: 'Music & video' },
    { id: 'games', fallback: 'Games' },
    { id: 'sports-news', fallback: 'Sports & news' },
    { id: 'weather', fallback: 'Weather' },
    { id: 'looks', fallback: 'Looks' },
  ];
  const IDS = new Set(TOPICS.map((x) => x.id));

  // What a search finds a topic by, whatever language the app is in: its name in each of the 11
  // (a test holds them to the language files) and the words people type for it.
  const WORDS = {
    pc: ['pc & hardware', 'pc e hardware', 'pc y hardware', 'pc et matériel', 'pcとハードウェア', 'pc와 하드웨어', 'пк и железо',
      '电脑与硬件', 'computer', 'hardware', 'system', 'sistema', 'ordenador', 'ordinateur', 'rechner', 'computador', 'компьютер', 'パソコン', '컴퓨터'],
    everyday: ['everyday', 'ogni giorno', 'alltag', 'día a día', 'au quotidien', '毎日', '일상', 'dagelijks', 'dia a dia', 'на каждый день',
      '日常', 'daily', 'quotidiano', 'productivity', 'produttività', 'productividad', 'productivité', 'produktivität', 'produtividade'],
    'music-video': ['music & video', 'musica e video', 'musik & video', 'música y vídeo', 'musique et vidéo', '音楽と動画', '음악과 영상',
      'muziek & video', 'música e vídeo', 'музыка и видео', '音乐与视频', 'music', 'musica', 'música', 'musique', 'musik', 'muziek', 'музыка', 'video', 'vídeo', 'vidéo', 'видео', '動画', '视频', '영상'],
    games: ['games', 'giochi', 'spiele', 'juegos', 'jeux', 'ゲーム', '게임', 'jogos', 'игры', '游戏', 'game', 'gaming', 'gioco', 'videogiochi',
      'videogame', 'juego', 'jeu', 'spiel', 'jogo', 'игра'],
    'sports-news': ['sports & news', 'sport e notizie', 'sport & news', 'deportes y noticias', 'sport et actus', 'スポーツとニュース', '스포츠와 뉴스',
      'sport & nieuws', 'esportes e notícias', 'спорт и новости', '体育与新闻', 'sport', 'notizie', 'deportes', 'noticias', 'actualités', 'nachrichten',
      'nieuws', 'esportes', 'notícias', 'новости', 'スポーツ', 'ニュース', '体育', '新闻', '스포츠', '뉴스', 'calcio', 'football', 'fútbol'],
    weather: ['weather', 'meteo', 'wetter', 'tiempo', 'météo', '天気', '날씨', 'weer', 'clima', 'погода', '天气', 'forecast', 'previsioni', 'pronóstico', 'prévisions'],
    looks: ['looks', 'look', 'estilo', '見た目', '꾸미기', 'uiterlijk', 'visual', 'оформление', '外观', 'theme', 'tema', 'temi', 'thème', 'style', 'stile',
      'aspetto', 'wallpaper', 'sfondo', 'sfondi', 'fondo', 'fond', 'hintergrund', 'achtergrond', 'fundo', 'фон', '背景', '배경'],
  };

  // A small picture per topic on its chip, drawn with the DOM (24px, filled, holes by even-odd).
  const GLYPHS = {
    pc: 'M7 5h1V2h2v3h4V2h2v3h1a2 2 0 0 1 2 2v1h3v2h-3v4h3v2h-3v1a2 2 0 0 1-2 2h-1v3h-2v-3h-4v3H8v-3H7a2 2 0 0 1-2-2v-1H2v-2h3v-4H2V8h3V7a2 2 0 0 1 2-2Zm2 4v6h6V9H9Z',
    everyday: 'M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V2ZM5 9v10h14V9H5Zm5.6 8.2L7.4 14l1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4-6 6Z',
    'music-video': 'M9 3h11v12.5a3.5 3.5 0 1 1-2-3.16V7h-7v10.5a3.5 3.5 0 1 1-2-3.16V3Z',
    games: 'M7 6h10a5 5 0 0 1 5 5v4.5a3.5 3.5 0 0 1-6.2 2.2L14.3 16H9.7l-1.5 1.7A3.5 3.5 0 0 1 2 15.5V11a5 5 0 0 1 5-5Zm1 3v2H6v2h2v2h2v-2h2v-2h-2V9H8Zm8 .3a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm2 2.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z',
    'sports-news': 'M6 3h12v2h3v3a4 4 0 0 1-3.9 4 6 6 0 0 1-4.1 3.9V18h3v3H8v-3h3v-2.1A6 6 0 0 1 6.9 12 4 4 0 0 1 3 8V5h3V3Zm0 4H5v1a2 2 0 0 0 1.3 1.9A6 6 0 0 1 6 8V7Zm12 0v1a6 6 0 0 1-.3 1.9A2 2 0 0 0 19 8V7h-1Z',
    weather: 'M7 19a4 4 0 0 1-.6-7.96A6 6 0 0 1 17.7 11a4 4 0 0 1 .3 8H7Z',
    looks: 'M20.7 3.3a1 1 0 0 0-1.4 0l-8.6 8.6 2.4 2.4 8.6-8.6a1 1 0 0 0 0-1.4l-1-1ZM9.3 13.3A3.5 3.5 0 0 0 4.5 16c0 1.6-1 2.6-2 3 1 1.3 2.6 2 4.5 2a4.5 4.5 0 0 0 4.7-5.3l-2.4-2.4Z',
  };
  function glyph(id) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', GLYPHS[id]);
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(path);
    return svg;
  }
  const VIEW = '__topic:';

  // Catalog data: anything but a known id counts as no topic.
  const topicOf = (entry) => (entry && IDS.has(entry.topic) ? entry.topic : '');
  function label(id) {
    const topic = TOPICS.find((x) => x.id === id);
    return topic ? t('gallery_topic_' + id.replace('-', '_'), topic.fallback) : '';
  }
  const viewId = (id) => VIEW + id;
  // The topic a Store view lists, or '' when the view is not a topic's.
  function viewTopic(view) {
    const id = typeof view === 'string' && view.startsWith(VIEW) ? view.slice(VIEW.length) : '';
    return IDS.has(id) ? id : '';
  }
  // A catalog published before topics has none: Discover keeps its shelves by kind then.
  const covered = (list) => list.some((e) => topicOf(e));

  // Discover's shelves: one per topic, or per kind (in `kinds` order) for a catalog without
  // topics. One with fewer than `min` cards would leave most of its row empty: those share `rest`.
  function shelves(pool, { min, kinds, kindLabel }) {
    const byTopic = covered(pool);
    const keys = byTopic ? TOPICS.map((x) => x.id) : kinds;
    const keyOf = byTopic ? topicOf : (e) => e.kind;
    const sets = [];
    const rest = [];
    keys.forEach((key) => {
      const items = pool.filter((e) => keyOf(e) === key);
      if (items.length >= min) sets.push({ title: byTopic ? label(key) : kindLabel(key), more: byTopic ? viewId(key) : key, items });
      else rest.push(...items);
    });
    if (byTopic) rest.push(...pool.filter((e) => !topicOf(e)));
    return { sets, rest };
  }

  // The chips over a list: All, then each topic the list holds with its count. A list with
  // fewer than two topics offers no choice, so it gets no chips (null).
  function chips(list, active, pick) {
    const present = TOPICS.map(({ id }) => ({ id, n: list.filter((e) => topicOf(e) === id).length })).filter((x) => x.n);
    if (present.length < 2) return null;
    const row = el('div', 'cst-topics');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', t('gallery_topic_filter', 'What it is for'));
    const chip = (id, text, n) => {
      const b = el('button', 'cst-topic' + (active === id ? ' on' : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(active === id));
      if (GLYPHS[id]) b.appendChild(glyph(id));
      b.appendChild(el('span', null, text));
      b.appendChild(el('b', null, String(n)));
      b.addEventListener('click', () => pick(id));
      return b;
    };
    row.appendChild(chip('', t('gallery_all', 'All'), list.length));
    present.forEach(({ id, n }) => { row.appendChild(chip(id, label(id), n)); });
    return row;
  }

  // A search for "weather", "meteo" or "天气" also finds what is filed under Weather.
  const searchText = (entry) => { const id = topicOf(entry); return id ? [label(id), ...WORDS[id]].join(' ') : ''; };

  // "More like this" on an entry's page: the same kind for the same thing first, then other things
  // for it, then more of the kind. Steam's own row holds 12.
  function related(entry, all, max) {
    const topic = topicOf(entry);
    const score = (e) => (topic && topicOf(e) === topic ? 2 : 0) + (e.kind === entry.kind ? 1 : 0);
    const list = all.filter((e) => e && e.id !== entry.id && score(e) > 0);
    return list.map((e, i) => ({ e, i, s: score(e) })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, max).map((x) => x.e);
  }

  window.CommunityGalleryTopics = { TOPICS, WORDS, topicOf, label, viewId, viewTopic, covered, shelves, chips, searchText, related };
})();
