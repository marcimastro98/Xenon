'use strict';
// What the story of Xenon's 2026 tells (year-story.js), as plain data: the versions it stops at, what
// people made for the Store, and the names it thanks. Counted on 24 December 2026 and not updated
// after that: it is a year that closed. The names are the ones each person uses in public, from the
// supporters' page, GitHub and the Store.
(() => {
  const STEPS = Object.freeze([
    ['2.0', '2026-05-28', 'year_v2'], ['3.0', '2026-06-11', 'year_v3'], ['4.0', '2026-07-06', 'year_v4'],
    ['4.11', '2026-08-05', 'year_v411'], ['5.0', '2026-11-10', 'year_v5'],
  ]);
  // Picture, its shape on the wall, the item, who made it ('|' is where a long name may break).
  const MADE = Object.freeze([
    ['sonar-dials', '', 'Sonar Dials', 'fanatic789'],
    ['radar-europe', 'tall', 'Radar Europe', 'Fenrir|DuHof'],
    ['cats', 'mid', 'Cats', 'Domi'],
    ['frag-report', '', 'Frag Report', 'rlseafor'],
    ['battery-level', '', 'TGK Battery Level', 'The.|Gotham|Knight'],
    ['docker', '', 'Docker Container Stats', 'Swiv'],
    ['sports', 'tall', 'Sports', 'halluci293'],
    ['weather-radar', '', 'DGM weather radar', 'Daniel|Garcia|Morato'],
    ['frieren', '', 'Frieren inspired Bundle', 'Clarette'],
    ['prayer-times', '', 'Prayer Times', 'aabdelghani'],
  ]);
  const NAMES = Object.freeze([
    '22tdcvhm9w-pixel', '@alexwhughes', 'aabdelghani', 'aacebedo', 'aacero', 'Adrian', 'AHughes', 'AliciaAster', 'ANDREACTION', 'appkleegg',
    'Arcyhetyr', 'arthurcruz1', 'Bjørn', 'blAcksAndmAn96', 'cassoce', 'Chase', 'Chris', 'Clarette', 'CMTriX', 'ColReg', 'daftMOOSE', 'damienfarrar',
    'DanielGarciaMorato', 'DarkPhoenix3', 'DaveVilleneuve', 'DavisProject22', 'DeathFPV_LAPS', 'dolple', 'Domi', 'Dominik', 'driahva', 'DrSupra',
    'fabioluissilva', 'fanatic789', 'FenrirDuHof', 'FlipBandit', 'Forlin-77', 'Gary', 'Ghxstfaceee', 'giorgosperi', 'halluci293', 'intersecato',
    'isthatdrenyce', 'jarnix', 'Jedjed', 'Jenri', 'Justin', 'Justin', 'kariim.____', 'Lars', 'Leguna', 'lunetics', 'M4dM4x', 'madsen353',
    'mckinney-bryan', 'Mr.Elektric', 'Mriya35K', 'Mully-1', 'Nachan', 'Neluuu', 'Niakayandri', 'Nienor', 'nineteeneleven', 'Pe3t', 'Phin',
    'PointlessFTW', 'Pouyan', 'PsychDA', 'pumo2019', 'rayman9595', 'rhbk-dev', 'rlseafor', 'Rob', 'Simone', 'SIN', 'Sweygg', 'Swiv', 'Tech127x',
    'teo', 'The.GothamKnight', 'TheBlatrix', 'trippo', 'Vox', 'wadejtopp-pixel', 'Wayfinder', 'wesleyericksonpmp', 'Xaglos', 'xgibsonx', 'zabuzo5654',
    'ZAXjz',
  ]);
  window.YearData = Object.freeze({ STEPS, MADE, NAMES, BORN: 1115 });
})();
