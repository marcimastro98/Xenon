'use strict';
// Curated per-tile decoration assets (frames + overlays). The visual manifest:
// id → display label and its served SVG url. The IDs here MUST match the id sets
// TILE_FRAME_PRESETS / TILE_OVERLAY_PRESETS in dashboard-instances.js, which are
// the validation source of truth — this module only adds the labels/urls the
// editor pickers and the xenon-creator skill need. Curated assets carry no bytes
// in a saved style (a `preset` id resolves to /assets/decor/… at render), so a
// curated look keeps a share code tiny.

// `repeat: 'round'` repeats the edge along the side (dashes, dots, stitches) so
// it does not stretch into a smear on a long tile. `ink` is the colour the art is drawn
// in: its glow takes it, and 'text' means the art itself follows the theme's text, or a
// white line would vanish on a light panel.
const TILE_DECOR_FRAMES = [
  { id: 'minimal', labelKey: 'decor_frame_minimal', label: 'Minimal', ink: 'text' },
  { id: 'double', labelKey: 'decor_frame_double', label: 'Double line', ink: 'text' },
  { id: 'dashed', labelKey: 'decor_frame_dashed', label: 'Dashed', repeat: 'round', ink: 'text' },
  { id: 'dotted', labelKey: 'decor_frame_dotted', label: 'Dotted', repeat: 'round', ink: 'text' },
  { id: 'stitch', labelKey: 'decor_frame_stitch', label: 'Stitched', repeat: 'round', ink: '#d6a77a' },
  { id: 'brackets', labelKey: 'decor_frame_brackets', label: 'Brackets', ink: 'text' },
  { id: 'hud', labelKey: 'decor_frame_hud', label: 'HUD', ink: '#38bdf8', pad: 3 },
  { id: 'circuit', labelKey: 'decor_frame_circuit', label: 'Circuit', ink: '#2dd4bf', pad: 8 },
  { id: 'pixel', labelKey: 'decor_frame_pixel', label: 'Pixel', ink: '#f472b6' },
  { id: 'neon', labelKey: 'decor_frame_neon', label: 'Neon', ink: '#22d3ee' },
  { id: 'deco', labelKey: 'decor_frame_deco', label: 'Art Deco', ink: '#e6b955', pad: 8 },
  { id: 'gold', labelKey: 'decor_frame_gold', label: 'Gold', ink: '#e8b84a', pad: 2 },
  { id: 'ornate', labelKey: 'decor_frame_ornate', label: 'Ornate', ink: '#d9a441', pad: 8 },
  { id: 'vine', labelKey: 'decor_frame_vine', label: 'Vine', repeat: 'round', ink: '#6fbf73', pad: 4 },
  { id: 'sengoku', labelKey: 'decor_frame_sengoku', label: 'Sengoku', ink: '#c8372d', pad: 4 },
  { id: 'sakura', labelKey: 'decor_frame_sakura', label: 'Sakura', ink: '#f5a3c0', pad: 4 },
];

// Overlay groups, in picker order.
const TILE_DECOR_OVERLAY_CATS = [
  { id: 'nature', labelKey: 'decor_cat_nature', label: 'Nature' },
  { id: 'sky', labelKey: 'decor_cat_sky', label: 'Sky' },
  { id: 'play', labelKey: 'decor_cat_play', label: 'Play' },
  { id: 'cute', labelKey: 'decor_cat_cute', label: 'Cute' },
  { id: 'paper', labelKey: 'decor_cat_paper', label: 'Paper' },
  { id: 'season', labelKey: 'decor_cat_season', label: 'Seasons' },
  { id: 'japan', labelKey: 'decor_cat_japan', label: 'Japan' },
];
const TILE_DECOR_OVERLAYS = [
  { id: 'leaf', cat: 'nature', labelKey: 'decor_overlay_leaf', label: 'Leaf' },
  { id: 'flower', cat: 'nature', labelKey: 'decor_overlay_flower', label: 'Flower' },
  { id: 'mushroom', cat: 'nature', labelKey: 'decor_overlay_mushroom', label: 'Mushroom' },
  { id: 'butterfly', cat: 'nature', labelKey: 'decor_overlay_butterfly', label: 'Butterfly' },
  { id: 'cloud', cat: 'sky', labelKey: 'decor_overlay_cloud', label: 'Cloud' },
  { id: 'sun', cat: 'sky', labelKey: 'decor_overlay_sun', label: 'Sun' },
  { id: 'moon', cat: 'sky', labelKey: 'decor_overlay_moon', label: 'Moon' },
  { id: 'star', cat: 'sky', labelKey: 'decor_overlay_star', label: 'Star' },
  { id: 'sparkles', cat: 'sky', labelKey: 'decor_overlay_sparkles', label: 'Sparkles' },
  { id: 'umbrella', cat: 'sky', labelKey: 'decor_overlay_umbrella', label: 'Umbrella' },
  { id: 'planet', cat: 'sky', labelKey: 'decor_overlay_planet', label: 'Planet' },
  { id: 'rocket', cat: 'sky', labelKey: 'decor_overlay_rocket', label: 'Rocket' },
  { id: 'controller', cat: 'play', labelKey: 'decor_overlay_controller', label: 'Controller' },
  { id: 'pixel-heart', cat: 'play', labelKey: 'decor_overlay_pixel_heart', label: 'Pixel heart' },
  { id: 'bolt', cat: 'play', labelKey: 'decor_overlay_bolt', label: 'Bolt' },
  { id: 'flame', cat: 'play', labelKey: 'decor_overlay_flame', label: 'Flame' },
  { id: 'headphones', cat: 'play', labelKey: 'decor_overlay_headphones', label: 'Headphones' },
  { id: 'music', cat: 'play', labelKey: 'decor_overlay_music', label: 'Music' },
  { id: 'skull', cat: 'play', labelKey: 'decor_overlay_skull', label: 'Skull' },
  { id: 'heart', cat: 'cute', labelKey: 'decor_overlay_heart', label: 'Heart' },
  { id: 'cat', cat: 'cute', labelKey: 'decor_overlay_cat', label: 'Cat' },
  { id: 'paw', cat: 'cute', labelKey: 'decor_overlay_paw', label: 'Paw' },
  { id: 'crown', cat: 'cute', labelKey: 'decor_overlay_crown', label: 'Crown' },
  { id: 'coffee', cat: 'cute', labelKey: 'decor_overlay_coffee', label: 'Coffee' },
  { id: 'tape', cat: 'paper', labelKey: 'decor_overlay_tape', label: 'Tape' },
  { id: 'pin', cat: 'paper', labelKey: 'decor_overlay_pin', label: 'Pin' },
  { id: 'ribbon', cat: 'paper', labelKey: 'decor_overlay_ribbon', label: 'Ribbon' },
  { id: 'snowflake', cat: 'season', labelKey: 'decor_overlay_snowflake', label: 'Snowflake' },
  { id: 'gift', cat: 'season', labelKey: 'decor_overlay_gift', label: 'Gift' },
  { id: 'pumpkin', cat: 'season', labelKey: 'decor_overlay_pumpkin', label: 'Pumpkin' },
  { id: 'ghost', cat: 'season', labelKey: 'decor_overlay_ghost', label: 'Ghost' },
  { id: 'bat', cat: 'season', labelKey: 'decor_overlay_bat', label: 'Bat' },
  { id: 'dragon', cat: 'japan', labelKey: 'decor_overlay_dragon', label: 'Dragon' },
  { id: 'sakura-branch', cat: 'japan', labelKey: 'decor_overlay_sakura', label: 'Sakura' },
  { id: 'koi', cat: 'japan', labelKey: 'decor_overlay_koi', label: 'Koi' },
  { id: 'wave', cat: 'japan', labelKey: 'decor_overlay_wave', label: 'Wave' },
];

// Ready-made looks: a whole decor in one tap, then every part stays editable.
// Each `decor` is a normal stored decor and goes through normalizeTileDecor like
// any other, so a look can never carry something a user could not set by hand.
// What stands on the widget stays out of its way: stickers go behind the content or in
// the lower corners, where no widget keeps a button.
const TILE_DECOR_LOOKS = [
  // These three say something: they follow the PC (decor-live.js).
  { id: 'timer-edge', labelKey: 'decor_look_timer_edge', label: 'Timer on the edge', decor: {
    bar: { side: 'around', follow: 'timer', size: 5 },
  } },
  { id: 'heat-alarm', labelKey: 'decor_look_heat_alarm', label: 'Heat warning', decor: {
    bar: { side: 'around', follow: 'gpu', size: 5 },
    glow: { color: '#ffb454', inner: 30, outer: 18, when: 'hot' },
  } },
  { id: 'rain-umbrella', labelKey: 'decor_look_rain_umbrella', label: 'Umbrella if it rains', decor: {
    overlays: [{ preset: 'umbrella', anchor: 'top', size: 9, anim: 'sway', when: 'rain' }],
  } },
  { id: 'neon-hud', labelKey: 'decor_look_neon_hud', label: 'Neon HUD', decor: {
    frame: { preset: 'hud', width: 16, tint: 'accent', glow: 10 },
    glow: { color: 'accent', inner: 22 },
  } },
  { id: 'cyber-circuit', labelKey: 'decor_look_cyber_circuit', label: 'Circuit board', decor: {
    frame: { preset: 'circuit', width: 17, tint: '#22d3ee', tint2: '#a855f7', glow: 8 },
    pattern: { kind: 'dots', color: '#22d3ee', opacity: 16, size: 14, weight: 1, fade: 'edges' },
  } },
  { id: 'retro-arcade', labelKey: 'decor_look_retro_arcade', label: 'Retro arcade', decor: {
    frame: { preset: 'pixel', width: 16, tint: '#f472b6' },
    overlays: [{ preset: 'pixel-heart', x: 90, y: 88, size: 11, anim: 'pulse' }],
    pattern: { kind: 'scanlines', color: '#f472b6', opacity: 7, weight: 1 },
  } },
  { id: 'gilded', labelKey: 'decor_look_gilded', label: 'Gilded', decor: {
    frame: { preset: 'deco', width: 17, tint: '#f7d382', tint2: '#b8862b' },
    glow: { color: '#f5c56b', inner: 14 },
  } },
  { id: 'sakura-dream', labelKey: 'decor_look_sakura_dream', label: 'Sakura dream', decor: {
    frame: { preset: 'sakura', width: 16 },
    overlays: [{ preset: 'sakura-branch', x: 83, y: 84, size: 32, opacity: 60, flip: true, layer: 'behind' }],
    glow: { color: '#f9a8d4', inner: 20 },
  } },
  { id: 'cozy-paper', labelKey: 'decor_look_cozy_paper', label: 'Cozy paper', decor: {
    frame: { preset: 'stitch', width: 16, tint: '#d6a77a' },
    overlays: [{ preset: 'tape', x: 50, y: 1, size: 18, rotate: 10, shadow: 3 }],
    pattern: { kind: 'noise', color: '#d6a77a', opacity: 16 },
  } },
  { id: 'blueprint', labelKey: 'decor_look_blueprint', label: 'Blueprint', decor: {
    frame: { preset: 'brackets', width: 16, tint: '#93c5fd' },
    pattern: { kind: 'grid', color: '#93c5fd', opacity: 9, size: 20 },
  } },
  { id: 'night-sky', labelKey: 'decor_look_night_sky', label: 'Night sky', decor: {
    overlays: [
      { preset: 'moon', x: 86, y: 82, size: 20, opacity: 90, glow: 10, layer: 'behind' },
      { preset: 'sparkles', x: 66, y: 90, size: 9, anim: 'twinkle', layer: 'behind' },
    ],
    pattern: { kind: 'dots', color: '#e0e7ff', opacity: 24, size: 26, weight: 1, fade: 'top' },
    glow: { color: '#818cf8', inner: 26 },
  } },
  { id: 'garden', labelKey: 'decor_look_garden', label: 'Garden', decor: {
    frame: { preset: 'vine', width: 16 },
    overlays: [{ preset: 'butterfly', x: 86, y: 85, size: 13, anim: 'float' }],
  } },
  { id: 'spooky', labelKey: 'decor_look_spooky', label: 'Spooky', decor: {
    frame: { preset: 'ornate', width: 16, tint: '#fb923c', glow: 8 },
    overlays: [
      { preset: 'pumpkin', x: 87, y: 84, size: 17, shadow: 6 },
      { preset: 'bat', x: 68, y: 78, size: 11, anim: 'float', layer: 'behind' },
    ],
    glow: { color: '#f97316', inner: 18 },
  } },
  { id: 'minimal-accent', labelKey: 'decor_look_minimal_accent', label: 'Accent line', decor: {
    glow: { color: 'accent', inner: 10, outer: 16 },
  } },
];

function tileFramePresetUrl(id) { return `/assets/decor/frame-${id}.svg`; }
function tileOverlayPresetUrl(id) { return `/assets/decor/overlay-${id}.svg`; }

const _tileDecorPresets = {
  TILE_DECOR_FRAMES, TILE_DECOR_OVERLAY_CATS, TILE_DECOR_OVERLAYS, TILE_DECOR_LOOKS,
  tileFramePresetUrl, tileOverlayPresetUrl,
};
if (typeof window !== 'undefined') window.TileDecorPresets = _tileDecorPresets;
if (typeof module !== 'undefined' && module.exports) module.exports = _tileDecorPresets;
