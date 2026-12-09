// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'dino-harpoon' // slug registered on bloxity.io
export const GAME_TITLE = 'Dino Harpoon'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
// The hub is a walled, checker-grass plaza (+Z). An orange path runs north from
// spawn to the arch, then a wooden dock juts out over a long canyon of mud that
// runs north (-Z). The throw pad sits at the end of the dock.
export const GROUND_Y = 0
export const HUB = { front: -2, back: 104, halfWidth: 52, wall: 9, gap: 9, tile: 4 }
export const PATH = { halfWidth: 4, spur: 2.6 } // main path half-width; side paths to plots/stations
export const ARCH_Z = 12
export const DOCK = { from: 5, to: -10, halfWidth: 4.6, y: 0.3 } // z range of the planks
export const PAD = { x: 0, z: -5.5, radius: 2.6 } // throw pad on the dock (y = DOCK.y)
export const CANYON = { floorY: -7, start: -2, end: -770, halfWidth: 34, wallRun: 18, wallTop: 14 }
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
export const PLOTS = [
  { x: -31, z: 78, w: 26, d: 20, mine: true },
  { x: -31, z: 54, w: 26, d: 20 },
  { x: -31, z: 30, w: 26, d: 20 },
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
}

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
  // distance (m) = (base + k * sqrt(power)) * stop quality * boosts, +-jitter
  distBase: 25,
  distK: 14,
  jitter: 0.06,
  maxDistance: 700,
  // flight: seconds = flightBase + distance / flightRate (capped), apex height = apexBase + distance * apexK
  flightBase: 1.25,
  flightRate: 150,
  flightMax: 5.2,
  apexBase: 9,
  apexK: 0.16,
  // power gain at a perfect stop = (gainBase + power * gainK) * harpoon power multiplier
  gainBase: 10,
  gainK: 0.02,
  luckPerMetre: 0.045, // luck = 1 + distance * this, times the multipliers
  superEvery: 15, // throws to fill the Super Throw bar
  superLuck: 3,
  superDistance: 1.4,
  autoQuality: [0.74, 0.97], // AUTO throws stop the slider somewhere in this band
}

// --- Zones (canyon, by distance from the pad) -------------------------------------------
// tiers: sub-zone start distances (I, II, III) and their luck multipliers.
export const ZONES = [
  { id: 'mud', name: 'MUD', title: 'Mud Flats', from: 0, to: 250, tiers: [0, 85, 170], tierLuck: [1, 1.2, 1.4], cash: 1, color: '#c8703f', floor: ['#bf6a42', '#a2553a'], egg: { price: 750, luck: 1.5 } },
  { id: 'swamp', name: 'SWAMP', title: 'Sludge Swamp', from: 250, to: 430, tiers: [250, 310, 370], tierLuck: [1.5, 1.7, 1.9], cash: 1.8, color: '#5f9a3a', floor: ['#6f7d3c', '#56632e'], egg: { price: 40000, luck: 1.5 } },
  { id: 'tar', name: 'TAR', title: 'Tar Pits', from: 430, to: 760, tiers: [430, 530, 630], tierLuck: [2, 2.3, 2.6], cash: 3.2, color: '#4a3550', floor: ['#3b3140', '#2a222e'], egg: { price: 1500000, luck: 1.5 } },
]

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
// species: raptor | rex | spino | trike | stego | ankylo | brachio | ptero | parasaur | dilo
// c: [body, belly, accent, eye-ring]; hat: none | crown | party | top | shades | halo | horns | bandana | flower
// glow: an aura colour for the rarest ones. size scales the model.
export const DINOS = {
  mud: [
    { id: 'mud-runner', name: 'Mud Runner', species: 'raptor', odds: 3, c: ['#9a6b45', '#e1c9a2', '#5e3f28'] },
    { id: 'pebble-stego', name: 'Pebble Stego', species: 'stego', odds: 6, c: ['#8d9a5a', '#dfd7a8', '#c46f3f'] },
    { id: 'puddle-trike', name: 'Puddle Trike', species: 'trike', odds: 14, c: ['#6aa0b8', '#e6e0c6', '#f0b050'] },
    { id: 'lanky-lou', name: 'Lanky Lou', species: 'brachio', odds: 35, c: ['#78b85c', '#e6e3b4', '#4f7d3b'] },
    { id: 'clay-knocker', name: 'Clay Knocker', species: 'ankylo', odds: 61, c: ['#c07a4a', '#ead2a8', '#6e4330'], hat: 'bandana' },
    { id: 'dusty-glider', name: 'Dusty Glider', species: 'ptero', odds: 211, c: ['#d59b5b', '#f4e1bd', '#8c4a2e'] },
    { id: 'honker', name: 'Honker', species: 'parasaur', odds: 640, c: ['#5aa3d9', '#f2ead0', '#ff7a3d'], hat: 'party' },
    { id: 'frill-flicker', name: 'Frill Flicker', species: 'dilo', odds: 1190, c: ['#7ccf5a', '#f6efc8', '#ff4f6a'] },
    { id: 'boss-chomper', name: 'Boss Chomper', species: 'rex', odds: 4800, c: ['#4f8f3c', '#e8dca8', '#2e5a26'], hat: 'crown', size: 1.15 },
    { id: 'moonclaw', name: 'Moonclaw', species: 'raptor', odds: 12000, c: ['#3c4a8f', '#c9d4ff', '#9ad0ff'], hat: 'halo', glow: '#8fb4ff', size: 1.1 },
    { id: 'disco-sailback', name: 'Disco Sailback', species: 'spino', odds: 45000, c: ['#2f54d9', '#e9ecf7', '#ff3fae'], hat: 'shades', glow: '#5ff7ff', size: 1.25 },
  ],
  swamp: [
    { id: 'lily-hopper', name: 'Lily Hopper', species: 'raptor', odds: 4, c: ['#5c9a4a', '#dbe7b0', '#e86a9c'] },
    { id: 'mossback', name: 'Mossback', species: 'stego', odds: 9, c: ['#5f7a3a', '#c9cf98', '#8cc63f'] },
    { id: 'lilypad-trike', name: 'Lilypad Trike', species: 'trike', odds: 28, c: ['#3f8f7a', '#dfe9c0', '#ff9ec7'], hat: 'flower' },
    { id: 'reed-neck', name: 'Reed Neck', species: 'brachio', odds: 90, c: ['#7f9a52', '#ecebc2', '#4a6a2e'] },
    { id: 'bog-basher', name: 'Bog Basher', species: 'ankylo', odds: 330, c: ['#4d6b55', '#c8d3b0', '#2f3f33'] },
    { id: 'fogwing', name: 'Fogwing', species: 'ptero', odds: 950, c: ['#9fb4c4', '#eef3f6', '#5f7f99'] },
    { id: 'toxic-frill', name: 'Toxic Frill', species: 'dilo', odds: 2600, c: ['#9be33a', '#f1ffc8', '#b03cff'], glow: '#b8ff5a' },
    { id: 'swamp-monarch', name: 'Swamp Monarch', species: 'rex', odds: 9500, c: ['#2f6b4f', '#d8e6b8', '#ffcf3f'], hat: 'crown', size: 1.15 },
    { id: 'lotus-sailback', name: 'Lotus Sailback', species: 'spino', odds: 30000, c: ['#e66fa6', '#fff0f6', '#7fe0a0'], hat: 'flower', glow: '#ffb0d6', size: 1.2 },
    { id: 'bayou-titan', name: 'Bayou Titan', species: 'brachio', odds: 120000, c: ['#1f8f7f', '#cff7ec', '#7dffcf'], hat: 'crown', glow: '#5fffe0', size: 1.3 },
  ],
  tar: [
    { id: 'tar-dasher', name: 'Tar Dasher', species: 'raptor', odds: 6, c: ['#3c3440', '#8f8796', '#ff7a2e'] },
    { id: 'obsidian-plates', name: 'Obsidian Plates', species: 'stego', odds: 15, c: ['#2a2733', '#77708a', '#7b5cff'] },
    { id: 'magma-horn', name: 'Magma Horn', species: 'trike', odds: 55, c: ['#5a2f2a', '#c7a08a', '#ff6a1f'] },
    { id: 'smokestack', name: 'Smokestack', species: 'brachio', odds: 220, c: ['#59565e', '#bdb8c4', '#2c2a30'], hat: 'top' },
    { id: 'cinder-club', name: 'Cinder Club', species: 'ankylo', odds: 780, c: ['#3e3033', '#a8857a', '#ff8a3a'] },
    { id: 'ash-wing', name: 'Ash Wing', species: 'ptero', odds: 2400, c: ['#6e6a72', '#d8d3dc', '#ff4f2e'], glow: '#ff9a5a' },
    { id: 'volcano-honker', name: 'Volcano Honker', species: 'parasaur', odds: 7000, c: ['#8f2f22', '#ffcfa0', '#ffb02e'], hat: 'horns' },
    { id: 'lava-rex', name: 'Lava Rex', species: 'rex', odds: 16000, c: ['#2b1d1f', '#ff9a3d', '#ff4a1a'], hat: 'horns', glow: '#ff6a2a', size: 1.2 },
    { id: 'molten-sailback', name: 'Molten Sailback', species: 'spino', odds: 60000, c: ['#3a1f2a', '#ffd27a', '#ff3d1f'], hat: 'crown', glow: '#ff8a3a', size: 1.3 },
    { id: 'void-emperor', name: 'Void Emperor', species: 'rex', odds: 300000, c: ['#14121f', '#6b4fd9', '#d2a8ff'], hat: 'halo', glow: '#a77bff', size: 1.4 },
  ],
}
// Cash per second a dino earns = odds * this * zone cash multiplier (rounded, min 1).
export const INCOME_PER_ODDS = 0.38

// --- Shop (cash only: nothing in this game costs premium currency) --------------------------
export const HARPOONS = [
  { id: 'wood', name: 'Wooden Harpoon', price: 0, power: 1, luck: 1, trail: '#ffe066', shaft: '#8a5a32', tip: '#d8792f' },
  { id: 'bone', name: 'Bone Spear', price: 1500, power: 1.5, luck: 1.15, trail: '#ffffff', shaft: '#efe6d2', tip: '#f8f4ea' },
  { id: 'iron', name: 'Iron Harpoon', price: 20000, power: 2.2, luck: 1.35, trail: '#7fd3ff', shaft: '#5d4a3a', tip: '#b8c4cf' },
  { id: 'gold', name: 'Golden Harpoon', price: 250000, power: 3.5, luck: 1.6, trail: '#ffd23f', shaft: '#7a4a1f', tip: '#ffd23f' },
  { id: 'crystal', name: 'Crystal Harpoon', price: 3000000, power: 5, luck: 2, trail: '#c77dff', shaft: '#4a3a7a', tip: '#d9b8ff' },
  { id: 'volcano', name: 'Volcano Harpoon', price: 40000000, power: 8, luck: 2.6, trail: '#ff6b2b', shaft: '#2b1d1f', tip: '#ff5a1f' },
]
// Per-throw offers next to the meter. Price = max(min, income per second * secs).
export const OFFERS = [
  { id: 'luck100', name: '100x LUCK', sub: 'this throw', luck: 100, min: 2500, secs: 300, big: true },
  { id: 'clover', name: 'CLOVER CHARM', sub: 'x5 luck', luck: 5, min: 400, secs: 45, color: '#3fbf6a' },
  { id: 'lava', name: 'LAVA LAUNCH', sub: '+60% distance', distance: 1.6, min: 600, secs: 60, color: '#ff8a2e' },
  { id: 'rainbow', name: 'RAINBOW BOARD', sub: 'x10 luck', luck: 10, min: 900, secs: 90, color: '#4fb6ff' },
]
export const AUTO_PRICE = 75000 // permanent auto-throw
export const PENS = { start: 3, max: 10, price: 2500, growth: 2.6 } // plot slot n costs price * growth^(n - start)
export const SELL_SECS = 45 // a dino sells for this many seconds of its income
// Trails (cosmetic + luck), bought at the Trails stand.
export const TRAILS = [
  { id: 'basic', name: 'Basic Trail', price: 0, luck: 1, colors: ['#ffffff', '#ffe066'] },
  { id: 'spark', name: 'Spark Trail', price: 2500, luck: 1.07, colors: ['#fff6a8', '#ffb02e'] },
  { id: 'comet', name: 'Comet Trail', price: 40000, luck: 1.15, colors: ['#e6f6ff', '#5fb8ff'] },
  { id: 'bubble', name: 'Bubble Trail', price: 600000, luck: 1.3, colors: ['#ffe8fb', '#ff7ad9'] },
  { id: 'thunder', name: 'Storm Trail', price: 8000000, luck: 1.4, colors: ['#ffffff', '#b37bff'] },
  { id: 'prism', name: 'Prism Trail', price: 90000000, luck: 1.55, colors: ['#ffffff', 'rainbow'] },
]
// Lucky wheel: one free spin every `freeEvery` s (stored up to `cap`), extra spins cost cash.
export const WHEEL = {
  freeEvery: 900,
  cap: 3,
  price: { min: 1500, secs: 120 },
  seconds: 4.6,
  prizes: [
    { id: 'cash', label: 'CASH', color: '#4fd16a', weight: 30 },
    { id: 'luck', label: 'x2 LUCK', color: '#3fbf6a', weight: 22 },
    { id: 'power', label: 'POWER', color: '#ff9a2e', weight: 18 },
    { id: 'super', label: 'SUPER', color: '#c26cff', weight: 10 },
    { id: 'bigcash', label: 'JACKPOT', color: '#ffd23f', weight: 6 },
    { id: 'egg', label: 'FREE EGG', color: '#4fb6ff', weight: 8 },
    { id: 'luck3', label: 'x3 LUCK', color: '#ff4f8f', weight: 6 },
  ],
}
export const BEGINNER = { minutes: 15, luck: 2 }
export const GIFT = { every: 300, potionMinutes: 3, potionLuck: 2 } // s between free gifts
export const CHEST = { every: 7200, min: 5000, secs: 900 } // early open = max(min, income * secs)
export const SAVE_KEY = 'dino-harpoon.save.v1'
