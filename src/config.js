// Every tunable constant lives here; the rest of src/ holds no theme values.

import { CAL, CANYON_LENGTH, DINOS as ZONE_DINOS, ECON, ZONES as ZONE_LIST } from './zones.js'

// --- Identity -------------------------------------------------------------
// The game's id on Boxity (bloxity.io/g/pull-a-dino, hosting id = LEGION_GAME_ID): the matchmaker,
// leaderboards, emotes, ads and the room directory are all keyed by it. Storage keys below keep
// their old 'dino-harpoon.' prefix so existing saves still load.
export const GAME_SLUG = 'pull-a-dino'
export const GAME_TITLE = 'Dino Harpoon'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// Game server (../Pull-a-dino-backend, net.js). Local development (VITE_DEV_MODE, no SDK):
// VITE_SERVER_URL_DEV or a local `npm start`. Everywhere else, including the dev channel's
// `build:dev` bundle, the endpoint comes from the Boxity matchmaker (Legion.SDK.net.resolveEndpoint).
export const SERVER_URL = import.meta.env.VITE_SERVER_URL_DEV || (DEV_MODE ? 'ws://localhost:2567' : '')
export const NET = {
  retry: 2, retryMax: 30, rejoin: 1, requestTimeout: 6, // s
  saveEvery: 5, // s: cloud-save uploads at most this often
  evictedCode: 4100, // = backend EVICTED_CLOSE_CODE
  poseHz: 10, // presence updates per second
  maxRemotes: 16, // other players drawn at once (nearest first)
  remoteFade: 140, // m: further players are not drawn
  remoteLerp: 12, // 1/s: how fast a remote eases toward its last relayed pose
  giveUpAfter: 60, // s: stop resolving after a cold start this long (then retry slowly)
}

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
// The hub is a walled, checker-grass plaza (+Z). An orange path runs north from
// spawn to the arch, then a wooden dock juts out over a long canyon of mud that
// runs north (-Z). The throw pad sits at the end of the dock.
export const GROUND_Y = 0
export const HUB = { front: -2, back: 176, halfWidth: 52, wall: 9, gap: 9, tile: 4 }
export const PATH = { halfWidth: 4, spur: 2.6 } // main path half-width; side paths to plots/stations
export const ARCH_Z = 12
export const DOCK = { from: 5, to: -10, halfWidth: 4.6, y: 0.3 } // z range of the planks
export const PAD = { x: 0, z: -5.5, radius: 2.6 } // throw pad on the dock (y = DOCK.y)
// The canyon runs 30 zones long (zones.js ZONE_LEN each) past the pad, plus a little run-out.
export const CANYON = { floorY: -7, start: -2, end: -(CANYON_LENGTH + 30), halfWidth: 34, wallRun: 18, wallTop: 14 }
export const SPAWN = { x: 0, y: 0.05, z: 90 }
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)
// Hub stations: walking into the dashed circle in front of one opens its window.
export const STATIONS = [
  { id: 'trails', x: -16, z: 16, yaw: Math.PI / 2, title: 'TRAILS' },
  { id: 'wheel', x: 16, z: 16, yaw: -Math.PI / 2, title: 'LUCKY WHEEL' },
  { id: 'harpoons', x: 27, z: 30, yaw: -Math.PI / 2, title: 'HARPOONS' },
  { id: 'sell', x: 27, z: 54, yaw: -Math.PI / 2, title: 'SELL' },
  { id: 'eggs', x: 27, z: 78, yaw: -Math.PI / 2, title: 'EGGS' },
]
// Plots on the west side; the first is yours, the others stay empty (single player).
// The hub runs south past spawn (HUB.back) to fit the three plots behind it.
export const PLOTS = [
  { x: -31, z: 78, w: 26, d: 20, mine: true },
  { x: -31, z: 54, w: 26, d: 20 },
  { x: -31, z: 30, w: 26, d: 20 },
  { x: -31, z: 102, w: 26, d: 20 },
  { x: -31, z: 126, w: 26, d: 20 },
  { x: -31, z: 150, w: 26, d: 20 },
]

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 120, far: 560 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  day: {
    zenith: '#1f7fe8',
    horizon: '#b8e6ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#050b22',
    horizon: '#24345e',
    sunColor: '#9fb4ff', // the moon
    sunIntensity: 0.55,
    sunElevation: 38,
    sunAzimuth: -60,
    hemiSky: '#3a4c80',
    hemiGround: '#1a1a22',
    hemiIntensity: 0.35,
    envIntensity: 0.25,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.15,
  },
}
export const LIGHT = {
  shadowRange: 34, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.1,
  far: 1200,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
  master_volume: { def: '80', type: 'number', min: 0, max: 100 },
  music_volume: { def: '80', type: 'number', min: 0, max: 100 },
  enable_chat: { def: 'true', type: 'bool' },
}

// --- Boxity (bloxity.js) ----------------------------------------------------
// Screens the ads layer knows (Legion.SDK.ads.declareScreens): the game's full-screen windows
// are 'panel', walking the hub / throwing is 'gameplay'. No menu, lobby or results screens: the
// game starts straight in the hub. Gameplay banners stay OFF: nothing ever covers the world view.
// Windows get skyscrapers only, beside the window (never over it), and bloxity.adScreen skips a
// side that has no room for one (narrow screens, Boxity's toolbar/chat corner).
export const AD_SIDE_SIZE = '160x600'
export const AD_SCREENS = {
  panel: {
    show: true,
    slots: [
      { position: 'middle-left', sizes: [AD_SIDE_SIZE] },
      { position: 'middle-right', sizes: [AD_SIDE_SIZE] },
    ],
  },
  gameplay: { show: false },
}
// Every banner position the SDK knows (Legion.SDK.ads.screen skip list).
export const AD_POSITIONS = ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right']
// Leaderboards shown by Boxity (trophy button + game page). The server reports the scores
// (backend boxity/reports.ts BOARDS: same ids); define() here is what shows the trophy button.
export const LEADERBOARDS = [
  { id: 'furthest-throw', label: 'Furthest throw (m)', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
  { id: 'rarest-pull', label: 'Rarest pull (1 in N)', order: 'desc', mode: 'best', format: 'compact', reset: 'none' },
  { id: 'cash-earned', label: 'Cash earned', order: 'desc', mode: 'best', format: 'compact', reset: 'none' },
  { id: 'dinos-found', label: 'Dinos found', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
]
// Rewarded ad placements (lowercase, digits, hyphens).
export const AD_PLACEMENTS = { wheelSpin: 'free-spin' }

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// =============================================================================
// Dino Harpoon game data
// =============================================================================

// --- Audio (audio/*) -----------------------------------------------------------
export const AUDIO = {
  volume: 0.8,
  storageKey: 'dino-harpoon.sound',
  buses: { ui: 0.75, sfx: 0.9, amb: 0.5, music: 0.42 }, // per-bus levels before the master
  duck: 0.5, // world level (ambience) while a window is open
  musicDuck: 0.35, // music level during a big reveal (the reveal has its own score)
  maxVoices: 44, // one-shot sounds at once before low-priority ones are skipped
  maxVoicesTouch: 22,
  latency: 0.04, // AudioContext latencyHint (s): headroom against main-thread stalls
  latencyTouch: 0.07,
  lead: 0.02, // s every one-shot is scheduled ahead
  reverb: { seconds: 2.0, preDelay: 0.015, early: [[23, 0.45], [37, 0.32], [59, 0.24], [83, 0.16], [117, 0.1]], decay: 1.6, tail: 0.16, darken: 1.5, send: 0.8 },
  music: { bpm: 104, lookahead: 0.25, tick: 0.09 },
  ambience: { tick: 0.3, bird: 0.05, birdEvery: [6, 16], wind: 0.07, insects: 0.016 },
}

// --- The throw ---------------------------------------------------------------------
export const THROW = {
  meterSpeed: 1.25, // slider sweeps per second (bottom->top->bottom = 2 sweeps)
  meterSpeedUp: 0.04, // extra sweeps/s per throw this session (caps at +0.6)
  ratings: [
    { min: 0.9, text: 'PERFECT!', color: '#5cff5c', q: 1 },
    { min: 0.72, text: 'GREAT!', color: '#c8ff3a', q: 0.86 },
    { min: 0.45, text: 'GOOD', color: '#ffb02e', q: 0.68 },
    { min: 0, text: 'WEAK', color: '#ff5a4a', q: 0.45 },
  ],
  // distance (m) = zones.js distForPower(power x boosts) * stop quality, +-jitter. Each zone has
  // a power threshold (ZONES[n].power), fitted by tools/econ-sim.mjs for a ~5 h run to zone 30.
  jitter: 0.06,
  maxDistance: CANYON_LENGTH - 1,
  // flight: seconds = flightBase + distance / flightRate (capped), apex = min(apexMax, apexBase + distance * apexK)
  flightBase: 1.25,
  flightRate: 400,
  flightMax: 6.5,
  apexBase: 9,
  apexK: 0.16,
  apexMax: 80,
  // power gain at a perfect stop = gainBase * harpoon power multiplier (no compounding:
  // power comes from throws, harpoons, the bench and % gifts)
  gainBase: ECON.gainBase,
  gainK: 0,
  luckPerMetre: 0.045, // luck = 1 + distance * this, times the multipliers
  superEvery: 15, // throws to fill the Super Throw bar
  superLuck: 3,
  superPower: 1.5, // the super throw multiplies power for its distance
  autoQuality: [0.74, 0.97], // AUTO throws stop the slider somewhere in this band
}

// --- Zones (canyon, by distance from the pad) -------------------------------------------
// 30 themed zones, built in zones.js: { id, name, title, color, floor, look (canyon dressing),
// from, to, tiers (I/II/III start distances), tierLuck, power (threshold), cash, scale, egg }.
export const ZONES = ZONE_LIST

// --- Rarity tiers (by odds 1 in N) ------------------------------------------------------
export const RARITIES = [
  { id: 'common', name: 'COMMON', below: 10, color: '#e4ebf2', glow: '#ffffff' },
  { id: 'uncommon', name: 'UNCOMMON', below: 50, color: '#62e35c', glow: '#8bff7a' },
  { id: 'rare', name: 'RARE', below: 300, color: '#4fb6ff', glow: '#79c9ff' },
  { id: 'epic', name: 'EPIC', below: 2000, color: '#c26cff', glow: '#d79bff' },
  { id: 'legendary', name: 'LEGENDARY', below: 10000, color: '#ffc63a', glow: '#ffe07a' },
  { id: 'mythic', name: 'MYTHIC', below: 40000, color: '#ff4f8f', glow: '#ff86b2' },
  { id: 'exotic', name: 'EXOTIC', below: 200000, color: '#3ff0c2', glow: '#7dfff0' },
  { id: 'secret', name: 'SECRET', below: Infinity, color: '#b37bff', glow: '#e3c4ff' },
]

// Reveal headline by the odds on screen.
export const LUCK_LABELS = [
  { min: 0, text: 'CHANCE', colors: ['#ffffff', '#e8eef5'] },
  { min: 50, text: 'SUPER LUCKY!', colors: ['#ffe2c9', '#ff9aa8'] },
  { min: 1000, text: 'CRAZY LUCK!', colors: ['#a5f3ff', '#5fd0ff'] },
  { min: 10000, text: 'INSANE LUCK!!', colors: ['#f0b8ff', '#a77bff'] },
  { min: 100000, text: 'GODLY LUCK!!!', colors: ['#fff4a0', '#ff8a3d'] },
]

// --- Dinos ---------------------------------------------------------------------------------
// Per zone id (zones.js): the hand-made Mud / Swamp / Tar pools plus 8 generated dinos for every
// other zone. species: raptor | rex | spino | trike | stego | ankylo | brachio | ptero | parasaur | dilo
// c: [body, belly, accent]; hat; glow (aura); size; rarity = index into RARITIES within its zone.
export const DINOS = ZONE_DINOS
// Cash per second = zones.js incomeFor(odds, zone cash): odds^ECON.incomeExp x zone cash.

// --- Shop (cash only: nothing in this game costs premium currency) --------------------------
// Harpoons: 70 tiers bought in order at the HARPOONS stand (cash only, never premium currency).
// luck = +pct% luck (multiplier 1 + pct / 100); power = the throw-power gain multiplier.
// Look: shaft / tip / wrap colours, card background (bg top -> bottom), tip `style`
// (barbed | leaf | hook | star | crystal | bolt | blade | trident | bident | drill | axe | scythe |
// arrow) and an optional `deco` near the tip (vines | gem | spikeball | ring | sun | wings | horns |
// halo | flame | orbs). The ids are mirrored by
// the backend (Pull-a-dino-backend src/constants.ts HARPOON_IDS): keep the order in step.
const HARPOON_TABLE = [
  // id, name, +luck %, price, shaft, tip, wrap, bg top, bg bottom, style, deco
  ['rusty', 'Rusty Harpoon', 0, 0, '#7a4a2a', '#a0522d', '#c9a36a', '#f6ebe0', '#d9b8a0', 'barbed'],
  ['wooden', 'Wooden Harpoon', 8, 12, '#a0703c', '#8a5a2c', '#6aa84f', '#eef5dc', '#b8cc90', 'leaf', 'vines'],
  ['bone', 'Bone Harpoon', 15, 30, '#f4eee0', '#ece6d6', '#b07a50', '#ffffff', '#efeae0', 'hook'],
  ['stone', 'Stone Harpoon', 25, 70, '#6b4a2e', '#727884', '#d8b870', '#eef1f6', '#b0b8c4', 'leaf'],
  ['iron', 'Iron Harpoon', 35, 200, '#59606b', '#c8d4e0', '#3a4048', '#e6f0ff', '#9ab8e0', 'barbed'],
  ['gold', 'Gold Harpoon', 50, 700, '#fff4d8', '#ffd23f', '#ff9a2e', '#fff4c8', '#ffc85a', 'leaf'],
  ['obsidian', 'Obsidian Harpoon', 70, 2500, '#2a2236', '#3a2a5a', '#c26cff', '#dcc6ff', '#8a5ac8', 'star'],
  ['crystal', 'Crystal Harpoon', 95, 15000, '#b8c4d8', '#9af0ff', '#c08aff', '#ecfdff', '#7fe0f8', 'crystal'],
  ['amber', 'Amber Harpoon', 120, 75000, '#8a5a2a', '#ffb02e', '#3a2a14', '#ffe6bc', '#f0a050', 'leaf', 'gem'],
  ['lava', 'Lava Harpoon', 160, 600000, '#2a1a1a', '#ff5a1f', '#ff9a2e', '#ffbc9a', '#f07050', 'barbed'],
  ['meteor', 'Meteor Harpoon', 200, 5e6, '#2a2a3a', '#e0a060', '#ffb02e', '#ffc8aa', '#f08060', 'leaf', 'spikeball'],
  ['thunder', 'Thunder Harpoon', 270, 7e7, '#2a3a9a', '#ffe040', '#ffffff', '#d8f0ff', '#d8f0a0', 'bolt'],
  ['cosmic', 'Cosmic Harpoon', 350, 2.5e9, '#3a2a7a', '#ffe066', '#ff7ad9', '#e4d6ff', '#9a7aff', 'star', 'ring'],
  ['frost', 'Frost Harpoon', 450, 1e11, '#cfe8ff', '#7fd3ff', '#ffffff', '#f2fbff', '#a8dcff', 'crystal'],
  ['rainbow', 'Rainbow Harpoon', 550, 4e12, '#ffffff', '#e0e8ff', '#ff7ad9', '#ffffff', '#ffc8f0', 'leaf', 'ring'],
  ['void', 'Void Harpoon', 700, 3e13, '#1a1424', '#2a1a3a', '#ff4fd8', '#dcb0ff', '#8a4ad0', 'leaf'],
  ['sun', 'Sun Harpoon', 900, 2.5e14, '#fff8e0', '#ffe066', '#ffb02e', '#fff8d6', '#ffd070', 'leaf', 'sun'],
  ['dragon', 'Dragon Harpoon', 1150, 2e15, '#a01a2a', '#ff3a3a', '#5a0a14', '#ffbcae', '#e06050', 'barbed', 'wings'],
  ['shark', 'Shark Harpoon', 1400, 1.5e16, '#3a7ad0', '#e0f0ff', '#ff4a4a', '#e4f6ff', '#7ab8f0', 'hook'],
  ['galaxy', 'Galaxy Harpoon', 1800, 1.2e17, '#1a1a4a', '#a77bff', '#5fd0ff', '#d0c8ff', '#5a4ad0', 'star', 'ring'],
  ['angel', 'Angel Harpoon', 2300, 1e18, '#ffffff', '#ffd23f', '#ffe9a0', '#fffcec', '#fff0c0', 'leaf', 'wings'],
  ['omega', 'Omega Harpoon', 2900, 1e19, '#2a2a3a', '#ff4a3a', '#5fff9a', '#ffe0fa', '#ff9ae8', 'barbed', 'ring'],
  ['aurora', 'Aurora Harpoon', 3500, 4e19, '#e8f4ff', '#b8f0ff', '#a0ffd8', '#e6ecff', '#a8c8f8', 'crystal', 'gem'],
  ['atlantis', 'Atlantis Harpoon', 4200, 1.4e20, '#2a7a8a', '#ffd23f', '#1a4a5a', '#d0f6fa', '#6acfd8', 'trident'],
  ['nebula', 'Nebula Harpoon', 5000, 4e20, '#4a2a8a', '#ff7ad9', '#7fe0ff', '#f4d0ff', '#b07ae8', 'star', 'ring'],
  ['royal', 'Royal Harpoon', 6000, 1e21, '#2a3ab0', '#e8f0ff', '#ffd23f', '#eceff8', '#a8b0d0', 'leaf', 'gem'],
  ['samurai', 'Samurai Harpoon', 7100, 2.4e21, '#1a1a1a', '#e8e8f0', '#c02a3a', '#ffdce4', '#e88a9a', 'blade'],
  ['phoenix', 'Phoenix Harpoon', 8400, 5e21, '#ff8a2e', '#ffd23f', '#c02a1a', '#ffd6aa', '#ff9050', 'barbed', 'wings'],
  ['sovereign', 'Sovereign Harpoon', 9900, 1e22, '#e8e0f0', '#fff0c0', '#a77bff', '#fffaec', '#ffe0b8', 'leaf', 'ring'],
  ['celestial', 'Celestial Harpoon', 11800, 2.5e22, '#e0e8ff', '#ffffff', '#7fb8ff', '#eef4ff', '#b0c8ff', 'crystal', 'sun'],
  ['eclipse', 'Eclipse Harpoon', 13900, 5e22, '#1a1424', '#ffb02e', '#ff6a2e', '#ffd6b8', '#7a4a8a', 'leaf', 'ring'],
  ['seraph', 'Seraph Harpoon', 16300, 1.1e23, '#fff8e0', '#fff4c0', '#ffd23f', '#fffcec', '#fff0c0', 'leaf', 'sun'],
  ['rift', 'Rift Harpoon', 19300, 2.5e23, '#4a4a5a', '#2a1a3a', '#ff7ad9', '#f4bcff', '#c060e0', 'star', 'spikeball'],
  ['genesis', 'Genesis Harpoon', 22800, 5.5e23, '#d0e8ff', '#ffd8a0', '#ff7ad9', '#e6fcff', '#90e8f0', 'crystal', 'ring'],
  ['infinity', 'Infinity Harpoon', 26900, 1.2e24, '#8a8ab0', '#fff0d0', '#ffd23f', '#fffae6', '#ffd8a0', 'leaf', 'gem'],
  ['worldroot', 'Worldroot Spear', 31900, 2.6e24, '#2a5a2a', '#e0d0a0', '#7fff6a', '#d8ffe6', '#70e0a0', 'leaf', 'vines'],
  ['thunderbolt', 'Thunderbolt Spear', 37700, 5.7e24, '#e8e8f0', '#ffd23f', '#a0c8ff', '#fafaff', '#e0e0f0', 'bolt', 'wings'],
  ['hades', 'Hades Bident', 44500, 1.25e25, '#c8c8e0', '#5a3a8a', '#a77bff', '#dedcff', '#9a8ae0', 'bident', 'ring'],
  ['kraken', 'Kraken Harpoon', 50000, 2.8e25, '#1a4a5a', '#5fe0d0', '#8a3ab0', '#d6fbf6', '#5ab8c0', 'hook', 'orbs'],
  ['emerald', 'Emerald Harpoon', 56000, 6.16e25, '#2a5a3a', '#3fff8a', '#ffd23f', '#e0ffe8', '#6ae09a', 'crystal', 'gem'],
  ['magma', 'Magma Drill', 63000, 1.36e26, '#3a1a14', '#ff6a1f', '#ffd23f', '#ffd8bc', '#ff8050', 'drill', 'flame'],
  ['glacier', 'Glacier Lance', 71000, 2.98e26, '#e8f6ff', '#9ae8ff', '#4a8ad0', '#f4fcff', '#b8e4ff', 'arrow', 'ring'],
  ['storm', 'Stormcaller Spear', 80000, 6.56e26, '#3a3a6a', '#c8f0ff', '#ffe040', '#e0e8ff', '#8a9ae0', 'bolt', 'orbs'],
  ['venom', 'Venom Harpoon', 90000, 1.44e27, '#2a3a1a', '#9aff3a', '#7a2ab0', '#eaffd0', '#a0e060', 'barbed', 'horns'],
  ['jungle', 'Jungle King Spear', 101000, 3.17e27, '#5a3a1a', '#6aff6a', '#ffb02e', '#e8ffd8', '#80d070', 'leaf', 'vines'],
  ['pharaoh', 'Pharaoh Harpoon', 113000, 6.98e27, '#2a4ab0', '#ffd23f', '#3fd0ff', '#fff4d0', '#e8c070', 'axe', 'sun'],
  ['viking', 'Viking Harpoon', 127000, 1.54e28, '#6a4a2a', '#d8e0ea', '#c02a2a', '#f0f0f4', '#b8a890', 'axe', 'horns'],
  ['ninja', 'Ninja Harpoon', 142000, 3.38e28, '#1a1a24', '#c8c8d8', '#ff3a5a', '#e4e4f0', '#6a6a80', 'blade', 'ring'],
  ['pirate', 'Pirate Harpoon', 159000, 7.44e28, '#4a2a1a', '#e8e8e8', '#ffd23f', '#ffe8c8', '#c09060', 'hook', 'spikeball'],
  ['sakura', 'Sakura Spear', 178000, 1.64e29, '#5a2a3a', '#ffb8d8', '#ffffff', '#fff0f6', '#ffb0d0', 'leaf', 'vines'],
  ['candy', 'Candy Harpoon', 199000, 3.6e29, '#ffffff', '#ff6ab0', '#6ad8ff', '#fff0fa', '#ffc0e8', 'arrow', 'orbs'],
  ['toxic', 'Toxic Harpoon', 223000, 7.92e29, '#2a2a1a', '#b8ff2a', '#5a2a8a', '#f0ffc8', '#a8e040', 'drill', 'spikeball'],
  ['reaper', 'Reaper Scythe', 250000, 1.74e30, '#1a1a1a', '#c8d0e0', '#6a2aff', '#dcd8ec', '#5a5070', 'scythe', 'horns'],
  ['prism', 'Prism Harpoon', 280000, 3.83e30, '#f0f0ff', '#ffffff', '#ff7ad9', '#ffffff', '#d8e8ff', 'crystal', 'halo'],
  ['inferno', 'Inferno Harpoon', 314000, 8.43e30, '#2a0a0a', '#ff3a1a', '#ffb02e', '#ffd0b8', '#ff6040', 'barbed', 'flame'],
  ['titan', 'Titan Harpoon', 352000, 1.85e31, '#4a4a5a', '#a8b8d0', '#ffd23f', '#eef2f8', '#98a8c0', 'axe', 'gem'],
  ['lunar', 'Lunar Harpoon', 394000, 4.08e31, '#2a2a5a', '#e8f0ff', '#a0b8ff', '#e8ecff', '#7a88d0', 'scythe', 'halo'],
  ['solarflare', 'Solar Flare Spear', 441000, 8.98e31, '#ff8a1f', '#fff4a0', '#ff3a1a', '#fff8d0', '#ffb050', 'star', 'sun'],
  ['abyss', 'Abyss Harpoon', 494000, 1.98e32, '#0a1a2a', '#3a8aff', '#5fffe0', '#c8e0ff', '#2a4a8a', 'hook', 'orbs'],
  ['diamond', 'Diamond Harpoon', 553000, 4.35e32, '#c8d8f0', '#e8ffff', '#5fd0ff', '#f4ffff', '#b8f0ff', 'crystal', 'gem'],
  ['chrono', 'Chrono Harpoon', 619000, 9.56e32, '#5a4a2a', '#ffd23f', '#3ab0b0', '#fff6dc', '#d8c080', 'drill', 'ring'],
  ['cyber', 'Cyber Harpoon', 693000, 2.1e33, '#1a1a2a', '#3afff0', '#ff3ad8', '#d8fffc', '#4ac0d0', 'arrow', 'ring'],
  ['plasma', 'Plasma Lance', 776000, 4.63e33, '#2a1a4a', '#ff5aff', '#5ad8ff', '#fad0ff', '#b060f0', 'bolt', 'orbs'],
  ['demon', 'Demon Harpoon', 869000, 1.02e34, '#2a0a14', '#ff2a3a', '#1a1a1a', '#ffc8cc', '#c03040', 'scythe', 'horns'],
  ['archangel', 'Archangel Spear', 973000, 2.24e34, '#ffffff', '#fff0a0', '#ffd23f', '#fffef4', '#fff0c8', 'leaf', 'halo'],
  ['quasar', 'Quasar Harpoon', 1090000, 4.93e34, '#1a1a3a', '#ffffff', '#5fd0ff', '#d8e8ff', '#4a5ac0', 'star', 'ring'],
  ['leviathan', 'Leviathan Trident', 1220000, 1.08e35, '#0a3a4a', '#5fffd0', '#ffd23f', '#d0fff4', '#3ab0a0', 'trident', 'orbs'],
  ['starforge', 'Starforge Spear', 1370000, 2.38e35, '#3a2a1a', '#ffe066', '#ff6a1f', '#fff0c8', '#f0a040', 'drill', 'flame'],
  ['primordial', 'Primordial Bident', 1530000, 5.25e35, '#2a3a1a', '#c0ff6a', '#ffb02e', '#ecffd8', '#90c060', 'bident', 'vines'],
  ['omniverse', 'Omniverse Harpoon', 1720000, 1.15e36, '#2a1a4a', '#ffffff', '#ff7ad9', '#f8e8ff', '#a080ff', 'star', 'halo'],
]
export const HARPOONS = HARPOON_TABLE.map(([id, name, pct, price, shaft, tip, wrap, bgTop, bgBottom, style, deco = ''], i) => ({
  id, name, tier: i + 1, pct, shaft, tip, wrap, style, deco,
  luck: 1 + pct / 100,
  power: +Math.pow(ECON.harpoonPowerGrowth, i).toPrecision(3), // power gain x this
  price: CAL.harpoon?.[i] ?? price, // fitted by tools/econ-sim.mjs
  trail: tip,
  bg: [bgTop, bgBottom],
}))
// Per-throw offers next to the meter. Price = max(min, income per second * secs).
export const OFFERS = [
  { id: 'luck100', name: '100x LUCK', sub: 'x100 luck', luck: 100, min: 2500, secs: 300, big: true },
  { id: 'clover', name: 'CLOVER CHARM', sub: 'x5 luck', luck: 5, min: 400, secs: 45, color: '#3fbf6a' },
  { id: 'lava', name: 'LAVA LAUNCH', sub: '+60% power', distance: 1.6, min: 600, secs: 60, color: '#ff8a2e' },
  { id: 'rainbow', name: 'RAINBOW BOARD', sub: 'x10 luck', luck: 10, min: 900, secs: 90, color: '#4fb6ff' },
]
export const AUTO_PRICE = 75000 // permanent auto-throw
// Plot upgrade: level 1 holds `start` dinos, every level adds one spot up to `max` (the 5 x 3
// grid in world.js). Level L -> L+1 costs price * growth^(L - 1), cash only.
export const PENS = { start: 3, max: 15, price: 2500, growth: 2.6 }
export const SELL_SECS = 45 // a dino sells for this many seconds of its income
// Trails (cosmetic + luck), bought at the Trails stand.
export const TRAILS = [
  { id: 'basic', name: 'Basic Trail', price: 0, luck: 1, colors: ['#ffffff', '#ffe066'] },
  { id: 'spark', name: 'Spark Trail', price: 2500, luck: 1.07, colors: ['#fff6a8', '#ffb02e'] },
  { id: 'comet', name: 'Comet Trail', price: 40000, luck: 1.15, colors: ['#e6f6ff', '#5fb8ff'] },
  { id: 'bubble', name: 'Bubble Trail', price: 600000, luck: 1.3, colors: ['#ffe8fb', '#ff7ad9'] },
  { id: 'thunder', name: 'Storm Trail', price: 8000000, luck: 1.4, colors: ['#ffffff', '#b37bff'] },
  { id: 'prism', name: 'Prism Trail', price: 90000000, luck: 1.55, colors: ['#ffffff', 'rainbow'] },
].map((t, i) => ({ ...t, price: CAL.trail?.[i] ?? t.price })) // prices fitted by tools/econ-sim.mjs
// Lucky wheel: one free spin every `freeEvery` s (stored up to `cap`), extra spins cost cash
// (the reference charges premium currency; here it is a fair, slightly high cash price).
// chance = % (they add up to 100). Segments go clockwise from the top in this order.
export const WHEEL = {
  freeEvery: 900,
  cap: 3,
  price: { min: 20000, secs: 240 }, // max(min, income per second * secs)
  seconds: 4.6,
  prizes: [
    { id: 'phantom', icon: '🦖', name: '??? (Shade Rex)', won: 'SHADE REX', sub: 'A wheel-only EXOTIC dino!', color: '#7a3cff', chance: 4 },
    { id: 'cash', icon: '💵', name: 'Cash: 15 min of income', won: 'CASH', minutes: 15, minCash: 1500, color: '#3fbf3a', chance: 16 },
    { id: 'training', icon: '🏋️', name: '2x Training for 10 min', won: '2X TRAINING', sub: '2x training for 10 min!', mult: 2, minutes: 10, color: '#2f8fff', chance: 17 },
    { id: 'luck100', icon: '🍀', name: '100x Luck on your next throw', won: '100X LUCK', sub: '100x luck on your next throw!', color: '#ffc21f', chance: 9 },
    { id: 'luck', icon: '🧲', name: '+50% Luck for 5 min', won: '+50% LUCK', sub: '+50% LUCK for 5 min!', mult: 1.5, minutes: 5, color: '#2fbf5a', chance: 17 },
    { id: 'strength', icon: '💪', name: '+25% Strength', won: '+25% STRENGTH', pct: 25, color: '#ff8a1f', chance: 16 },
    { id: 'range', icon: '🏹', name: '+50% Throw Range for 5 min', won: '+50% RANGE', sub: '+50% throw range for 5 min!', mult: 1.5, minutes: 5, color: '#ff3f4f', chance: 17 },
    { id: 'server', icon: '🌍', name: '2x Luck for the whole server for 15 min', won: 'SERVER LUCK', sub: '2x luck for everyone for 15 min!', mult: 2, minutes: 15, color: '#1f9fe0', chance: 4 },
  ],
}
// Wheel-only dinos: never rolled from a zone pool. zone = where its income multiplier comes from.
export const EXCLUSIVE_DINOS = [
  { id: 'shade-rex', zone: 'mud', name: 'Shade Rex', species: 'rex', odds: 50000, c: ['#2a1f4a', '#a98bff', '#ff5ad1'], hat: 'horns', glow: '#a77bff', size: 1.25 },
]
// --- Eggs (egg stand, windows.js eggs(), eggs.js) ---------------------------------------
// Every zone sells three eggs. Price and luck multiply the zone's base egg (zones.js
// zone.egg). Golden and Rainbow unlock after hatching `unlock` eggs of that zone (any type).
// Rainbow eggs can also hatch the zone's egg-only PRISMATIC dino.
export const EGG_TYPES = [
  { id: 'basic', name: 'Egg', price: 1, luck: 1, unlock: 0, color: null, icon: '🥚' },
  { id: 'golden', name: 'Golden Egg', price: 6, luck: 3, unlock: 10, color: '#ffc63a', icon: '✨' },
  { id: 'rainbow', name: 'Rainbow Egg', price: 25, luck: 10, unlock: 40, color: '#ff5ad1', icon: '🌈', prism: true },
]
// One-time hatch upgrades. The reference sells these as premium passes; here they cost cash
// (project rule: nothing costs premium currency).
export const EGG_PERKS = [
  { id: 'triple', icon: '🥚', name: 'Triple Hatch', sub: 'Open 3 eggs at once', price: 100000 },
  { id: 'octo', icon: '🧺', name: 'Octo Hatch', sub: 'Open 8 eggs at once', price: 25000000, needs: 'triple' },
  { id: 'fast', icon: '⚡', name: 'Fast Hatch', sub: 'Skip the long reveal', price: 40000 },
  { id: 'auto', icon: '🔁', name: 'Auto Hatch', sub: 'Keep hatching while you have cash', price: 2500000 },
]
// Lucky meter: every `every` eggs hatched, the next one rolls with `mult` x luck.
export const EGG_LUCKY = { every: 50, mult: 5 }
// Auto-delete may only be set for these rarities (RARITIES indices); a first find is always kept.
export const EGG_DELETE_MAX = 5
// Prismatic dinos: one per zone, only from that zone's Rainbow egg. A rainbow-painted copy of
// the zone's secret, x PRISM_ODDS rarer (and so it earns more).
export const PRISM_ODDS = 6
const PRISM_COLORS = ['#ff5ad1', '#7dfff0', '#ffe04a', '#8f7bff', '#5effa0', '#ff8a3d']
export const PRISM_DINOS = ZONE_LIST.map((z, i) => {
  const top = ZONE_DINOS[z.id].reduce((a, b) => (b.odds > a.odds ? b : a))
  const p = Math.pow(10, Math.floor(Math.log10(top.odds * PRISM_ODDS)) - 1)
  return {
    id: `${z.id}-prism`,
    zone: z.id,
    name: `Prismatic ${top.name}`,
    species: top.species,
    odds: Math.round((top.odds * PRISM_ODDS) / p) * p,
    rarity: 7,
    prism: true,
    c: [PRISM_COLORS[i % 6], '#ffffff', PRISM_COLORS[(i + 2) % 6]],
    hat: 'halo',
    glow: PRISM_COLORS[(i + 1) % 6],
    size: 1.35,
  }
})
// Daily login rewards: a 7-day streak (miss a day and it starts over; after day 7 it loops).
export const DAILY = [
  { day: 1, icon: '💵', name: 'CASH', sub: '10 min of income', kind: 'cash', minutes: 10, minCash: 500 },
  { day: 2, icon: '💪', name: 'STRENGTH', sub: '+5% power', kind: 'strength', pct: 5 },
  { day: 3, icon: '⭐', name: 'SUPER THROW', sub: '+10 meter', kind: 'super', n: 10 },
  { day: 4, icon: '🧲', name: '+50% LUCK', sub: 'for 15 min', kind: 'luck', mult: 1.5, minutes: 15 },
  { day: 5, icon: '💰', name: 'BIG CASH', sub: '30 min of income', kind: 'cash', minutes: 30, minCash: 2500 },
  { day: 6, icon: '🍀', name: '100X LUCK', sub: 'next throw', kind: 'luck100' },
  { day: 7, icon: '🦖', name: 'EXOTIC!', sub: 'a guaranteed EXOTIC dino!', kind: 'exotic' },
]
export const NEXT_THROW_LUCK = 100 // the "100x luck on your next throw" prize
// Dino Index: every zone whose whole pool you have found adds this much to all cash income.
export const INDEX_ZONE_BONUS = 0.1
export const BEGINNER = { minutes: 15, luck: 2 }
export const GIFT = { every: 300, potionMinutes: 3, potionLuck: 2 } // s between free gifts
export const CHEST = { every: 7200, min: 5000, secs: 900 } // early open = max(min, income * secs)
export const SAVE_KEY = 'dino-harpoon.save.v1'

// --- Your plot: placing dinos, the bench press ------------------------------------------
// Dinos you own sit in your backpack (hotbar) until you carry one into your plot and set
// it down on a free spot. Only placed dinos earn. After the tutorial, a new pull drops
// straight onto a free spot if there is one.
export const PLACE = {
  reach: 2.4, // m from a placed dino to pick it up
  spotRadius: 1.5, // m: walking into the glowing spot sets the carried dino down
  starterCash: 200, // gift after placing your first dino
}
// The bench in the corner of your plot. Its "weights" are dinos: unlock the bench on the
// gold plate, then upgrade the weights there. Every rep gives XP (x the weight); a full
// bar is a level, and every level is +THROW power. Reps are automatic. Prices are cash only.
export const BENCH = {
  weights: [
    { name: 'Mud Runner', dino: 'mud-runner', price: 5, xp: 1 },
    { name: 'Pebble Stego', dino: 'pebble-stego', price: 60, xp: 2 },
    { name: 'Puddle Trike', dino: 'puddle-trike', price: 900, xp: 4 },
    { name: 'Lanky Lou', dino: 'lanky-lou', price: 12000, xp: 8 },
    { name: 'Clay Knocker', dino: 'clay-knocker', price: 150000, xp: 16 },
    { name: 'Honker', dino: 'honker', price: 2000000, xp: 32 },
    { name: 'Boss Chomper', dino: 'boss-chomper', price: 30000000, xp: 64 },
  ],
  xpBase: 5, // XP for level 1 -> 2; each level needs x xpGrowth more (5, 7, 8, 11, 14, ...)
  xpGrowth: 1.3,
  powerPerLevel: 5, // throw power for every level
  repTime: 0.42, // s for one press (down + up)
  autoRate: 1.2, // reps per second: lying on the bench lifts by itself; taps add extra reps
  fastPrice: 25000, // FAST LIFT upgrade (cash, permanent): auto reps x fastMult
  fastMult: 2,
  x2Every: [9, 15], // s between x2 bubbles
  x2Life: 3.2, // s a bubble stays up
  x2Seconds: 10, // s of x2 training after tapping one
  shouts: ['NICE!', 'COME ON!', 'TOO EASY!', 'BEAST!', 'ONE MORE!', 'FEEL THE BURN!', 'LIGHT WEIGHT!'],
}
