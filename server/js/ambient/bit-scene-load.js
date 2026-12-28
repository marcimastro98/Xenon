'use strict';
// The person's own Bit as an Ambient scene (bit-scene.js), fetched the first time that scene is shown:
// most screens never show it, and the desktop scene page (scene.html) has none of Bit's files.
// window.BitSceneLoad() gives BitScene, or null when a file did not arrive (the caller shows the
// built-in scene, js/ambient/ambient-resolve.js). A failure is tried again the next time.
(() => {
  // What draws the person's own Bit, in the order the Bit tile loads it (js/layers/layer-tiles.js).
  const BIT = [
    'shared/src/bit-clips.js', 'shared/src/bit-color.js', 'shared/src/bit-genes.js', 'shared/src/bit-genome.js', 'shared/src/bit-look.js',
    'shared/src/bit-art-head.js', 'shared/src/bit-art-body.js', 'shared/src/bit-art-hand.js', 'shared/src/bit-wardrobe.js', 'shared/src/bit-props.js', 'shared/src/bit-stage-art.js',
    'shared/src/bit.js', 'shared/src/bit-clips-life.js', 'shared/src/bit-acts-kit.js', 'shared/src/bit-acts-art-head.js', 'shared/src/bit-acts-art-body.js',
    'shared/src/bit-acts-art-hand.js', 'shared/src/bit-acts-head.js', 'shared/src/bit-acts-body.js', 'shared/src/bit-acts-hand.js',
    'shared/src/bit-clips-move.js',
    'shared/src/bit-director.js', 'shared/src/bit-player.js', 'js/ai/bit-app.js', 'js/bit-companion/card-dna.js', 'js/bit-companion/room-scenery.js',
    'js/bit-companion/moments.js',
  ];
  const SCENE = ['js/ambient/bit-scene-art.js', 'js/ambient/bit-scene-walk.js', 'js/ambient/bit-scene.js'];
  const ROOM_CSS = 'components/BitCompanion/BitCompanion.css'; // where each piece of its theatre stands
  const SCENE_CSS = 'components/AmbientBit/AmbientBit.css';
  let asked = null;

  function add(name, attrs) {
    return new Promise((resolve, reject) => {
      const tag = Object.assign(document.createElement(name), attrs);
      tag.onload = resolve;
      tag.onerror = () => { tag.remove(); reject(new Error('missing ' + (attrs.src || attrs.href))); };
      document.head.append(tag);
    });
  }

  function load() {
    const here = !!window.BitApp; // the dashboard has its Bit already
    const css = here ? [SCENE_CSS] : [ROOM_CSS, SCENE_CSS];
    const scripts = here ? SCENE : [...BIT, ...SCENE];
    return Promise.all([
      ...css.map((href) => add('link', { rel: 'stylesheet', href })),
      ...scripts.map((src) => add('script', { src, async: false })), // in this order
    ]).then(() => window.BitScene || null);
  }

  window.BitSceneLoad = () => {
    if (!asked) asked = load().catch(() => { asked = null; return null; });
    return asked;
  };
})();
