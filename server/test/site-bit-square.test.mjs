// The life of the Bit square (docs/bit-square/), without a screen and with invented Bits: ten minutes of it,
// the train, one's own Bit trying things on, the search, Xenon's own Bits, and what is read from the hub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { LANGS, aBit, read, search, square, words } from './bit-square-fake.mjs';

const STEP = 0.05;
const STUCK_AFTER = 75; // seconds in the same scene
const steps = (seconds) => Math.round(seconds / STEP);

test('ten minutes of square: every paid thing makes its scene, nobody gets stuck, the others take turns', () => {
  for (const seed of [1, 2, 3]) {
    const { life, crowd } = square({ seed });
    const told = new Set();
    const since = new Map();
    const seen = new Set();
    for (let i = 0; i < steps(600); i++) {
      life.step(STEP);
      for (const e of life.events) told.add(e.say);
      for (const a of life.crowd) {
        seen.add(a.bit.number);
        assert.ok(Number.isFinite(a.x + a.y + a.alt), `${a.bit.label} has a place`);
        const last = since.get(a);
        if (!last || last.task !== a.task) since.set(a, { task: a.task, at: life.t });
        else if (a.task) assert.ok(life.t - last.at < STUCK_AFTER, `${a.bit.label} is stuck in ${a.task}`);
      }
    }
    for (const what of ['act:guitar', 'act:topHat', 'act:sled', 'box', 'parade', 'balloon', 'snowflakes', 'act:cap']) assert.ok(told.has(what), `${what}, seed ${seed}`);
    assert.ok(life.crowd.length <= crowd.CROWD);
    assert.ok(seen.size > crowd.CROWD + 30, `only ${seen.size} Bits came out`);
  }
});

test('the newest are always out; the train brings them round and somebody asked for gets off', () => {
  const S = square({ seed: 6 });
  const { life, crowd, train } = S;
  const fresh = crowd.bits.filter((b) => b.fresh);
  const rode = new Set();
  let stops = 0;
  let resting = false;
  assert.equal(fresh.length, 12);
  for (let i = 0; i < steps(240); i++) {
    life.step(STEP);
    const out = new Set(life.crowd.map((a) => a.bit));
    assert.ok(fresh.every((b) => out.has(b)), 'every new Bit is out'); // prettier-ignore
    for (const a of life.crowd) if (a.aboard) rode.add(a.bit);
    if (train.rest > 0 && !resting) stops++;
    resting = train.rest > 0;
  }
  assert.ok(stops >= 4, `the train stopped ${stops} times`);
  assert.ok(rode.size >= 8, `only ${rode.size} of the new ones took the train`);
  let rider = null;
  while (!rider) {
    life.step(STEP);
    rider = train.rest ? null : life.crowd.find((a) => a.aboard);
  }
  assert.equal(crowd.out(rider.bit), rider);
  for (let i = 0; i < steps(50); i++) {
    life.step(STEP);
    assert.ok(!rider.aboard);
  }
});

test('wherever one looks something is always going on, and not always the same', () => {
  const { life } = square({ seed: 7 });
  const told = new Set();
  for (const [x, half] of [[640, 200], [960, 200], [1362, 200], [1720, 200], [2010, 120]]) { // prettier-ignore
    let quiet = 0;
    let longest = 0;
    for (let i = 0; i < steps(120); i++) {
      life.eye = { x, half };
      life.step(STEP);
      const here = life.events.filter((e) => e.grand && e.end > life.t && Math.abs(e.a.x - x) < half);
      for (const e of here) told.add(e.say);
      quiet = here.length ? 0 : quiet + STEP;
      longest = Math.max(longest, quiet);
    }
    assert.ok(longest < 12, `nothing happened around ${x} for ${longest.toFixed(1)} s`);
  }
  for (const what of ['snowballs', 'ring', 'line', 'ice', 'fire', 'meet']) assert.ok(told.has(what), what);
});

test('a thing tried on one\'s own Bit makes its scene at once, one at a time on the stage', () => {
  const { life, crowd, director } = square({ seed: 5 });
  assert.equal(crowd.claim(9999), null);
  const mine = crowd.claim(100);
  assert.ok(mine.me && life.crowd.includes(mine));
  const scenes = { guitar: 'act:guitar', sled: 'act:sled', balloon: 'balloon', snowflakes: 'snowflakes', topHat: 'act:topHat', crown: 'parade', beret: 'act:beret' };
  for (const id of [...Object.keys(scenes), 'guitar']) {
    director.tryOn(mine, id); // the scene before it is still going on
    let took = 0;
    while (!life.doing(mine) && took < 30) {
      life.step(STEP);
      took += STEP;
    }
    assert.equal(life.doing(mine)?.say, scenes[id]);
    assert.ok(took < 6, `${id} took ${took.toFixed(1)} seconds`);
    for (let i = 0; i < steps(2); i++) life.step(STEP);
    assert.ok(life.crowd.filter((a) => a.task === 'stage').length <= 1, 'one at a time on the stage');
  }
});

test('the Bit of the cave comes out and joins the others', () => {
  const { life, director } = square({ seed: 5 });
  const found = director.openCave();
  assert.ok(life.ground(found) - found.alt > life.ground(found), 'it starts at the mouth, under the hill');
  for (let i = 0; i < steps(8) && (!i || found.task === 'cave'); i++) life.step(STEP);
  assert.notEqual(found.task, 'cave');
  assert.equal(found.alt, 0);
  assert.equal(director.openCave(), null);
});

test('Xenon\'s own Bits show a thing only while no person\'s Bit here wears it, and count for nobody', () => {
  const { crowd, house, find } = square();
  const own = house.bits();
  const seen = new Set(crowd.bits.flatMap((b) => b.worn));
  assert.ok(own.length && own.every((b) => b.house && b.worn.length === 1 && !seen.has(b.worn[0])));
  crowd.join(own);
  const waiting = crowd.waiting();
  crowd.join([aBit(500, { worn: [own[0].worn[0]] })]);
  assert.ok(!crowd.bits.some((b) => b.house && b.worn[0] === own[0].worn[0]), 'it goes home for good');
  assert.equal(crowd.waiting(), waiting + 1);
  assert.ok(find.matches('xenon').every((b) => !b.house));
});

test('a Bit is found without its number, by name, colour and what it wears', () => {
  const { find } = square({ seed: 8, lang: 'it' });
  const numbers = (text) => Array.from(find.matches(text), (b) => b.number);
  assert.deepEqual(numbers('bit 41'), [42, 41], 'the name first, then the number');
  for (const text of ['42', '#42', 'Bit n. 42', 'n° 42']) assert.deepEqual(numbers(text), [42], text);
  for (const text of ['', '  ', 'elefante', '9999']) assert.deepEqual(numbers(text), [], text);
  for (const text of ['200', '#200']) assert.deepEqual(numbers(text), [], `${text}: never the Bits it is a piece of`);
  const allAre = (text, is) => {
    const found = find.matches(text);
    assert.ok(found.length && found.every(is), text);
  };
  allAre('Il mio è corallo', (b) => b.genes.palette.startsWith('coral'));
  allAre('petrolio', (b) => b.genes.palette.startsWith('teal'));
  allAre('coralli, cappellini', (b) => b.genes.palette.startsWith('coral') && b.worn.includes('cap'));
  assert.equal(numbers('rosa').length, 0, 'pink is not red');
});

test('who is searched for is shown; it becomes one\'s own only when a thing was to be tried on', async () => {
  const { seek, field, submit, portraits } = search();
  const heard = [];
  seek.on.visit = (bit) => heard.push(['shown', bit.number]);
  seek.on.take = (bit, item) => heard.push(['own', bit.number, item]);
  const enter = async (text) => {
    field.value = text;
    await submit();
    return heard.splice(0);
  };
  assert.deepEqual(await enter('42'), [['shown', 42]]);
  assert.deepEqual(await enter('pip'), [['shown', 500]]);
  assert.deepEqual(await enter('verde'), [], 'many: one of them is to be chosen');
  assert.deepEqual(await enter('9999'), []);
  assert.ok(field.getAttribute('aria-invalid'));
  seek.askFor('guitar');
  assert.deepEqual(await enter('42'), [['own', 42, 'guitar']]);
  assert.deepEqual(await enter('42'), [['shown', 42]], 'asked once');
  field.value = 'verde';
  await submit();
  portraits()[0].press();
  assert.equal(heard.pop()[0], 'shown', 'pressing an answer only shows it');
});

test('in every language a colour and a thing are found by the words of that language', () => {
  for (const lang of LANGS) {
    const { find, itemNames } = square({ lang });
    const green = { en: 'green', es: 'verde', fr: 'vert', it: 'verde', ja: '緑', ko: '초록', zh: '绿色' }[lang];
    const all = find.matches(green);
    assert.ok(all.length && all.some((b) => b.genes.palette.startsWith('green')) && all.every((b) => !b.genes.palette.startsWith('coral')), lang);
    const capped = find.matches(itemNames[lang].cap);
    assert.ok(capped.length && capped.every((b) => b.worn.includes('cap')), `${lang}: ${itemNames[lang].cap}`);
  }
});

test('the hub: only its public answers, no cookies, page after page once round, and nothing that is off', async () => {
  const asked = [];
  const wall = { 120: { more: true, bits: [aBit(130), aBit(140)] }, 140: { more: false, bits: [aBit(150)] }, 0: { more: true, bits: [aBit(3), aBit(121)] } };
  const answer = (url, how) => {
    assert.equal(how.credentials, 'omit');
    const { pathname, searchParams } = new URL(url);
    asked.push(pathname + (searchParams.has('after') ? `?${searchParams.get('after')}` : ''));
    if (pathname === '/bit/wall') return { status: 200, body: { ok: true, ...wall[searchParams.get('after')] } };
    if (pathname === '/bit/7') return { status: 200, body: { ok: true, bit: aBit(7, { name: ' Pip\u0007 ', stage: 'king', worn: ['cap', 5] }) } };
    if (pathname === '/bit/8') return { status: 200, body: { ok: true, bit: aBit(9) } };
    if (pathname === '/bit/stats') return { status: 200, body: { ok: true, born: 150, shown: 6, recent: [aBit(150), { number: 'x' }, { number: 4, genes: { palette: 'nope' } }, null] } };
    return { status: pathname === '/bit/10' ? 0 : 404, body: { ok: false } };
  };
  const { hub } = words({ answer }).BitSquare;
  const { recent, ...counts } = await hub.stats();
  assert.deepEqual({ ...counts }, { born: 150, shown: 6 });
  assert.deepEqual(Array.from(recent, (b) => b.number), [150], 'what cannot be drawn is left out');
  hub.from(120);
  const read = [];
  while (!hub.isDone()) read.push(...(await hub.more()).map((b) => b.number));
  assert.deepEqual(read, [130, 140, 150, 3, 121]);
  assert.deepEqual(asked.slice(1), ['/bit/wall?120', '/bit/wall?140', '/bit/wall?0']);
  const { bit } = await hub.one(7);
  assert.deepEqual([bit.name, bit.stage, bit.worn.join()], ['Pip', 'baby', 'cap']);
  assert.ok(!(await hub.one(8)).bit, 'an answer for another Bit is not shown');
  assert.equal((await hub.one(9)).missing, true);
  assert.deepEqual({ ...(await hub.one(10)) }, {}, 'the hub does not answer: nobody is said to be missing');
});

test('every word of the square, and what every thing does, in the seven languages', () => {
  const said = new Set();
  for (const lang of LANGS) {
    const { BitSquare: S, Xenon } = words({ lang });
    assert.equal(S.words.lang, lang);
    for (const { id } of Xenon.bitWardrobe.ITEMS) {
      assert.ok(S.words.itemName(id), `${lang}: the name of ${id}`);
      assert.ok(S.actWords[lang][id], `${lang}: what ${id} does (docs/bit-square/act-words.js)`);
      const line = S.words.now(`act:${id}`);
      assert.ok(line[0].name === 'name' && line.length > 1, `${lang}: ${id} is told`);
    }
    said.add(S.words.act('guitar'));
  }
  assert.equal(said.size, LANGS.length);
});

test('every word has its translation: the square\'s, and the card\'s', () => {
  const table = (file) => runInNewContext(`(${/(?:const WORDS = |Object\.freeze\()(\{[\s\S]*?\n {2}\})/.exec(read('docs', ...file))[1]})`);
  for (const file of [['bit-square', 'words.js'], ['bit-profile-words.js']]) {
    const all = table(file);
    const keys = Object.keys(all.en).sort();
    for (const lang of LANGS) {
      assert.deepEqual(Object.keys(all[lang]).sort(), keys, `${file.at(-1)}: ${lang}`);
      for (const key of keys) {
        const holes = (text) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
        assert.deepEqual(holes(all[lang][key]), holes(all.en[key]), `${lang}: ${key}`);
      }
    }
  }
});

test('the sky goes by on the screen\'s own pixels, and who is in the balloon clears the roofs', () => {
  const S = square({ seed: 3 });
  const drawn = [];
  const g = new Proxy({ drawImage: (img, x, y) => drawn.push([img.width, img.height, x, y]) }, { get: (o, k) => o[k] || (() => {}), set: () => true });
  const size = (width, height) => ({ width, height });
  S.land = { ...S.land, ridge: size, tint: (mask) => mask, cloud: () => size(50, 20), sky: () => size(16, 115), skyAt: () => ['#3aa2e6'] };
  S.pixels = { ...S.pixels, piece: ({ w, h }) => ({ day: size(w, h) }) };
  S.sprites = { ...S.sprites, dress: () => ({}), sprite: () => ({ img: size(8, 8), x: 0, y: 0 }) };
  for (const file of ['sky-things.js', 'heavens.js']) S.page.load({}, file);
  const cell = 5;
  const fine = (v) => Math.round(v * cell) / cell;
  const far = [];
  for (let x = 0; x < 40; x += 0.4) {
    drawn.length = 0;
    S.heavens.paint(g, { t: 1, dt: 0.016, n: 0, x, cy: 73, rest: 73, w: 500, h: 115, fine, onsky: null });
    far.push(drawn.find(([w]) => w === 620)[2]);
  }
  for (let i = 1; i < far.length; i++) assert.ok(far[i] <= far[i - 1] && far[i - 1] - far[i] <= 0.2 + 1e-9, `from ${far[i - 1]} to ${far[i]}`);
  const ship = drawn.find(([w, h]) => w === 46 && h === 75);
  assert.ok(ship[3] + 62 + 73 <= 124, 'the edge of the basket is over the roofs');
});
