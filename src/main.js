import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CAMERA, PLOTS, graphicsPreset, RENDER } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, onKey, setLockGate } from './input.js'
import { installTouch } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn } from './player.js'
import { inCinematic, setCameraSensitivity, syncYawToPlayer, update as updateCamera } from './camera.js'
import { onModeChanged, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { buildWorld } from './world.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { applyProportions, attachEquippedAccessories } from './avatar/loader.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { S, dailyStatus, emit, load as loadSave, money, on, setCarry, tick as tickState } from './state.js'
import { setThumbRenderer } from './dinos.js'
import { setHarpoonThumbRenderer } from './harpoon.js'
import { initNet } from './net.js'
import { createFx } from './fx.js'
import { createReveal } from './reveal.js'
import { createHud } from './hud.js'
import { createWindows } from './windows.js'
import { createPlot } from './plot.js'
import { createBench } from './bench.js'
import { createDirector } from './throw.js'
import { installAudio, setMusicLevel, setSfxLevel, sfx } from './audio/index.js'
import { AUTO_PRICE } from './config.js'

// Boot order: save -> Bloxity SDK -> renderer -> Rapier -> world, lighting, player
// -> game systems (fx, reveal, HUD, windows, plot, director) -> avatar (async) -> loop.
loadSave()
let lighting = null
let renderer = null
let postfx = null
let fx = null

function applySetting(key, value) {
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'graphics_quality' && renderer) {
    const next = graphicsPreset(S.settings.graphics ?? value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    fx?.setQuality(next.particles)
    postfx?.setSize(window.innerWidth, window.innerHeight)
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(S.settings.graphics ?? bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement)
setThumbRenderer(renderer)
setHarpoonThumbRenderer(renderer)

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

// --- Physics + world ---------------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()
lighting = createLighting(scene, renderer, preset)
bloxity.loadingStep('Building the dig site')
const world = buildWorld(scene)
createPlayerBody()
syncYawToPlayer()
for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Player avatar -------------------------------------------------------------
const playerGroup = new Group()
scene.add(playerGroup)
let avatar = null
let animator = null
let generation = 0
let avatarReady = false
function setAvatar(next) {
  if (avatar) playerGroup.remove(avatar)
  const overlay = animator?.overlayFn ?? null
  disposeAnimator(animator)
  avatar = next
  playerGroup.add(avatar)
  animator = makeAnimator(avatar)
  animator?.setOverlay(overlay)
}
setAvatar(buildDefaultCharacter())
async function loadAvatar() {
  const mine = ++generation
  try {
    const group = await loadBaseCharacter()
    if (mine !== generation) return
    const equipped = bloxity.authState.user ? bloxity.getEquippedAvatar() : null
    await attachEquippedAccessories(group, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl() })
    if (mine !== generation) return
    applyProportions(group, bloxity.authState.user ? bloxity.getProportions() : null)
    setAvatar(group)
  } finally {
    if (mine === generation) avatarReady = true
  }
}
let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = !!s.user
  if (now !== signedIn) {
    signedIn = now
    loadAvatar()
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => applyProportions(avatar, bloxity.getProportions()))

// --- Game systems ---------------------------------------------------------------
fx = createFx(scene, preset.particles)
const reveal = createReveal(scene, fx)
let director = null
let windows = null
let bench = null
const busy = () => director.isBusy() || !!bench?.active
const hud = createHud({
  onTap: () => (bench?.active ? bench.tap() : director.onTap()),
  onHotbar: (uid) => {
    if (busy()) return
    setCarry(uid)
    if (uid != null) sfx.pickUp()
  },
  onLeave: () => director.leave(),
  onOffer: (id) => director.buyOffer(id),
  onOpen: (name) => windows.open(name),
  onAutoToggle: () => director.toggleAuto(),
  onSkipTutorial: () => {
    S.tutorial = 99
    emit('tutorial')
  },
  autoPrice: AUTO_PRICE,
})
const stationWheel = world.stations.find((s) => s.id === 'wheel')
windows = createWindows({
  toast: (t, c) => hud.toast(t, c),
  onHatch: (zoneId, free) => director.hatch(zoneId, free),
  setWheelSpinning: (on) => stationWheel && (stationWheel.spinning = on),
  setGraphics: (q) => applySetting('graphics_quality', q),
  onEquip: () => director.refreshEquip(),
  onGrant: (id) => director.grant(id),
})
const plot = createPlot(scene, world, fx, hud)
director = createDirector({
  scene,
  camera,
  fx,
  hud,
  reveal,
  world,
  plot,
  playerGroup,
  getAvatar: () => avatar,
  getAnimator: () => animator,
  inCinematic,
  windowsOpen: () => windows.isOpen(),
})
bench = createBench({ scene, world, fx, hud, camera, playerGroup, getAnimator: () => animator, getAvatar: () => avatar })
playerGroup.rotation.order = 'YXZ' // lying on the bench tips the body back, then turns it
// The cursor is needed while aiming, lifting and during the reveal: no pointer lock then.
setLockGate(() => !busy() && !windows.isOpen())
renderer.domElement.addEventListener('pointerdown', () => {
  if (bench.active) bench.tap()
  else if (director.isBusy()) director.onTap()
})

// Records board.
function drawRecords() {
  world.drawRecords([
    ['Furthest throw', `${Math.round(S.stats.best)} m`],
    ['Rarest pull', S.stats.bestOdds ? `1 in ${S.stats.bestOdds.toLocaleString('en-US')}` : '—'],
    ['Throws', S.stats.throws.toLocaleString('en-US')],
    ['Perfect throws', S.stats.perfect.toLocaleString('en-US')],
    ['Cash earned', money(S.stats.earned)],
    ['Dinos found', `${Object.keys(S.found).length}`],
  ])
}
drawRecords()
setInterval(drawRecords, 5000)

// Tutorial steps the director doesn't see.
on('shop', () => {
  if (S.tutorial === 4 && S.harpoons.length > 1) {
    S.tutorial = 5
    emit('tutorial')
    sfx.claim()
  }
})
// Music / sfx levels from the save.
setMusicLevel(S.settings.music)
setSfxLevel(S.settings.sfx)
installAudio()
initNet() // harpoon ladder <-> ../Pull-a-dino-backend (no-op without a server)

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player'
})
onKey('KeyV', () => !busy() && toggleMode())
onKey('KeyN', () => lighting.toggleDayNight())
onKey('KeyR', () => !busy() && respawn())
onKey('Space', () => (bench.active ? bench.tap() : director.onTap()))
// E: the interaction on screen (pick up / set down / unlock the bench). 1-9: carry a dino from the backpack.
onKey('KeyE', () => !busy() && !windows.isOpen() && hud.promptAction?.())
for (let i = 1; i <= 9; i++) onKey(`Digit${i}`, () => !busy() && !windows.isOpen() && hud.hotbarGroups()[i - 1]?.click())
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn: () => !busy() && respawn() })
bloxity.onRespawnRequest(() => !busy() && respawn())

// --- Stations (walk into the dashed circle) ----------------------------------------
const inside = new Set()
function checkStations() {
  if (busy()) return
  for (const s of world.stations) {
    const d = Math.hypot(player.position.x - s.tx, player.position.z - s.tz)
    if (d < s.radius) {
      if (!inside.has(s.id) && !windows.isOpen()) {
        inside.add(s.id)
        windows.open(s.id)
      }
    } else if (d > s.radius + 1) inside.delete(s.id)
  }
}

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let shownLoading = true
let readySince = 0
let hintTimer = 0

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1)
  const elapsed = clock.elapsedTime

  tickState(dt)
  stepPhysics(dt)
  interpolatePlayer()
  const p = player.renderPosition
  const lie = bench.bodyPose
  if (lie.active) playerGroup.position.set(lie.x, lie.y, lie.z)
  else playerGroup.position.set(p.x, p.y, p.z)
  playerGroup.rotation.set(lie.active ? lie.rotX : 0, player.facing, 0)
  animator?.update(dt, {
    grounded: player.grounded,
    speed: player.frozen ? 0 : Math.hypot(player.velocity.x, player.velocity.z),
    verticalVelocity: player.velocity.y,
    turn: 0,
  })
  director.update(dt)
  if (busy() && document.pointerLockElement) document.exitPointerLock?.()
  checkStations()
  plot.update(dt, p, playerGroup, S.tutorial, busy())
  bench.update(dt, p, busy() || windows.isOpen())
  hud.prompt(busy() || windows.isOpen() ? null : (bench.promptFor(p) ?? plot.promptFor(p, playerGroup)))

  hintTimer += dt
  if (hintTimer > 0.5) {
    hintTimer = 0
    hud.hint(director.state === 'explore' && S.tutorial >= 5 && S.stats.throws > 0 ? 'Throw again to pull more dinos!' : '')
  }

  updateCamera(camera, dt)
  world.update(dt, elapsed)
  lighting.update(dt, busy() ? camera.position : playerGroup.position)
  fx.update(dt, camera, renderer.domElement.height)
  postfx.render()

  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
      // Returning players see their daily reward as soon as the game is up.
      setTimeout(() => {
        if (S.stats.throws > 0 && !dailyStatus().claimed && director.state === 'explore' && !windows.isOpen()) windows.open('daily')
      }, 1200)
    }
  }
})

window.addEventListener('beforeunload', bloxity.teardown)

if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, S, director, windows, hud, emit, plot, bench }
}
