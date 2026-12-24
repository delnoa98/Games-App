/** What the app stores for each game, and where real vibration gets added to games that never had any. */
export type Game = { id: string; path: string; name: string; tag: string; color: string; emoji: string; files: string[]; patches?: string[][]; locked?: boolean };

const three128 = '_ext/cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const font = (q: string) => `_ext/fonts.googleapis.com/css2?${q}`;
const each = (dir: string, ext: string, names: string) => names.split(' ').map((n) => `${dir}${n}${ext}`);
const jsm = '_ext/cdn.jsdelivr.net/npm/three@0.160.0/';

export const GAMES: Game[] = [
  { id: 'duo', path: 'duo-arcade/', name: 'Duo Arcade', tag: '21 two-player games', color: '#ff2bd6', emoji: '🕹️', files: [] },
  { id: 'siege', path: 'dead-siege/', name: 'Dead Siege', tag: 'Round-based zombies', color: '#b3261e', emoji: '🧟',
    files: [
      font('family=Creepster&family=Special+Elite&display=swap'), `${jsm}build/three.module.min.js`,
      ...each(`${jsm}examples/jsm/`, '.js', 'utils/BufferGeometryUtils loaders/GLTFLoader libs/meshopt_decoder.module utils/SkeletonUtils environments/RoomEnvironment geometries/RoundedBoxGeometry'),
      ...each('dead-siege/m/', '.glb', 'arms_hands boss_buffed boss_mutant char_survivor char_swat gun_ak47 gun_deagle gun_m16 gun_m4 gun_m40a3 gun_mr133 gun_python gun_sawedoff gun_smg gun_stg44 zombie_burnt zombie_crawler zombie_hazmat zombie_walkers zombie_warrior'),
    ],
    patches: [
      ['/dead-siege/', 'sfx={shot(e,t){', 'sfx={shot(e,t){window.__hap&&__hap("gun");'],
      ['/dead-siege/', 'hurt(){tn(', 'hurt(){window.__hap&&__hap("hurt");tn('],
      ['/dead-siege/', 'explode(){nz(', 'explode(){window.__hap&&__hap("boom");nz('],
      ['/dead-siege/', 'knife(){nz(', 'knife(){window.__hap&&__hap("tick");nz('],
    ] },
  { id: 'mq', path: 'midnight-quarter/', name: 'Midnight Quarter', tag: 'Drag racing', color: '#7c5cff', emoji: '🏁', locked: true,
    files: [three128, font('family=Rajdhani:wght@500;600;700&display=swap'),
      '_ext/cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js', '_ext/cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/meshopt_decoder.js',
      ...each('midnight-quarter/models/', '.json', 'camaro chiron civic f40 f5 fordgt grcorolla gt3 gt350 gtr hellcat huayra huracan jesko m3t m4 m720 nsx p1 p918 r34 r8 revuelto rx7 sf90 supra z z06 zr1')] },
  { id: 'bikes', path: 'light-bikes/', name: 'Light Bikes', tag: 'Neon grid racing', color: '#19e6ff', emoji: '🏍️', files: [three128] },
  { id: 'sideways', path: 'sideways-club/', name: 'Sideways Club', tag: '3D drifting', color: '#ff4d6d', emoji: '🚗', files: [font('family=Chakra+Petch:wght@400;600;700&family=Racing+Sans+One&display=swap')] },
  { id: 'gridiron', path: 'gridiron-mobile/', name: 'Gridiron Mobile', tag: 'Football', color: '#2fa84f', emoji: '🏈',
    files: [three128, font('family=Big+Shoulders+Display:wght@700;800;900&family=Barlow+Condensed:wght@500;600;700&display=swap')],
    patches: [
      ['/gridiron-mobile/', 'thud() { this', 'thud() { window.__hap&&__hap("thud"); this'],
      ['/gridiron-mobile/', 'cheer() { this', 'cheer() { window.__hap&&__hap("win"); this'],
      ['/gridiron-mobile/', 'groan() { this', 'groan() { window.__hap&&__hap("hurt"); this'],
      ['/gridiron-mobile/', 'whistle() { if', 'whistle() { window.__hap&&__hap("tick"); if'],
    ] },
  { id: 'qso', path: 'quickscope-ops/play.html', name: 'QuickScope Ops', tag: 'Sniper waves', color: '#c6ff3d', emoji: '🎯',
    files: [font('family=Russo+One&family=Rajdhani:wght@500;700&display=swap'), 'quickscope-ops/lib/three.min.js', 'quickscope-ops/lib/GLTFLoader.js',
      ...each('quickscope-ops/models/', '.json', 'intervention m40 m110 l115 svd wa2000 barrett scope bipod enemy_rifle'),
      ...each('quickscope-ops/audio/', '.mp3', 'shot_intervention shot_m40 shot_m110 shot_l115 shot_svd shot_wa2000 shot_barrett shot_intervention_sup shot_m40_sup shot_m110_sup shot_l115_sup shot_svd_sup shot_wa2000_sup shot_barrett_sup bolt casing charge reload_mag reload_heavy dry enemy_shot crack impact_body impact_dirt impact_metal')] },
  { id: 'aces', path: 'skyward-aces/', name: 'Skyward Aces', tag: 'WWII dogfights', color: '#d9a441', emoji: '✈️',
    files: [three128, font('family=Stardos+Stencil:wght@400;700&family=Special+Elite&display=swap')],
    patches: [
      ['/skyward-aces/', 'function sfxGun(cannon){', 'function sfxGun(cannon){window.__hap&&__hap(cannon?"gun":"tick");'],
      ['/skyward-aces/', 'function sfxHit(){', 'function sfxHit(){window.__hap&&__hap("hurt");'],
      ['/skyward-aces/', 'function sfxRocket(v){', 'function sfxRocket(v){window.__hap&&__hap("shot");'],
      ['/skyward-aces/', 'function sfxRelease(){', 'function sfxRelease(){window.__hap&&__hap("thud");'],
    ] },
  { id: 'orbit', path: 'night-orbit/', name: 'Night Orbit', tag: 'Gunship thermal cam', color: '#9aa7b0', emoji: '🛩️', files: [font('family=Saira+Stencil+One&family=Share+Tech+Mono&display=swap')] },
  { id: 'pitcher', path: 'pocket-pitcher/', name: 'Pocket Pitcher', tag: 'Bat and pitch', color: '#4a90ff', emoji: '⚾',
    files: [
      ...['kiara_8_sunset', 'rogland_clear_night', 'stadium_01'].flatMap((n) => [`pocket-pitcher/assets/env/${n}_bg.webp`, `pocket-pitcher/assets/env/${n}_env.hdr`]),
      ...each('pocket-pitcher/assets/models/', '.glb', 'remy remy-lite'), ...each('pocket-pitcher/assets/tex/', '.webp', 'clay_diff clay_nor grass_diff grass_nor'),
      ...each('pocket-pitcher/assets/sfx/', '.mp3', 'bat1 bat2 boo charge cheer-hr cheer crowd-loop glove1 glove2 groan organ ump-k ump-out ump-safe ump-walk')],
    patches: [
      ['.js', 'crack(e=1){', 'crack(e=1){window.__hap&&__hap(e>.55?"bat":"tick");'],
      ['.js', 'pop(){$m()', 'pop(){window.__hap&&__hap("tick");$m()'],
    ] },
  { id: 'rack', path: 'money-rack/', name: 'Money Rack', tag: '3-point shootout', color: '#ff9f1c', emoji: '🏀', files: [],
    patches: [
      ['.js', 'clank(e=1){', 'clank(e=1){window.__hap&&__hap("thud");'],
      ['.js', 'swish(){', 'swish(){window.__hap&&__hap("tick");'],
    ] },
  { id: 'tower', path: 'scrap-tower/', name: 'Scrap Tower', tag: 'Arcade climber', color: '#ff7a1a', emoji: '🪜', files: [],
    patches: [
      ['/scrap-tower/', "function die(){if(game.state!=='play')return;", "function die(){if(game.state!=='play')return;window.__hap&&__hap('boom');"],
      ['/scrap-tower/', "txt:'SHIELD!'});", "txt:'SHIELD!'});window.__hap&&__hap('thud');"],
    ] },
];
