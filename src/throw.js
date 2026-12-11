// The director: everything that happens around a throw.
//   explore -> (step on the pad) aim -> windup -> flight -> impact -> reveal -> back to aim
//   explore -> hatch (eggs from the egg stand: one egg = the same reveal; several, Fast Hatch
//   or Auto Hatch = the quick hatch overlay, hatch.js) -> explore
// It drives the cinematic camera, the throw poses, the held/flying harpoon, the
// trail, the HUD readouts, the roll and the tutorial.
import { CircleGeometry, Euler, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { CAMERA, CANYON, DOCK, EGG_LUCKY, OFFERS, PAD, THROW, ZONES, AUTO_PRICE, INDEX_ZONE_BONUS } from './config.js'
import { S, addDino, setCarry, boostMult, dinoDef, emit, harpoonDef, indexMult, money, on, priceFor, spend, standingLuck, takeNextLuck, trailDef, zoneDef } from './state.js'
import { player, resetPlayer } from './player.js'
import { inputState } from './input.js'
import { endCinematic, setCinematic, syncYawToPlayer } from './camera.js'
import { buildHarpoon, createTrail } from './harpoon.js'
import { revealSteps, rollDino } from './roll.js'
import { distForPower } from './zones.js'
import { eggType, hatchEggs, maxHatch } from './eggs.js'
import { createHatchOverlay } from './hatch.js'
import { duckMusic, setCanyon, sfx } from './audio/index.js'

const TUTORIAL = [
  ['THROW YOUR HARPOON!', 'Go to the yellow pad • tap when the slider is at the TOP', '🎯'],
  ['PUT YOUR DINO ON YOUR PLOT!', 'Walk into the glowing spot • every dino makes 💰 every second', '🦖'],
  ['BENCH PRESS TO GET STRONGER!', 'Unlock your bench on the gold plate', '💪'],
  ['BENCH PRESS TO GET STRONGER!', 'Lie on the bench • you lift by yourself, tap for extra reps • level up = stronger throws', '🏋️'],
  ['BUY A BETTER HARPOON!', 'Better harpoons throw further • visit the HARPOONS shop', '🔱'],
]
const ROMAN = ['I', 'II', 'III']
const ease = (t) => t * t * (3 - 2 * t)
const lerp = (a, b, t) => a + (b - a) * t
const rnd = (a, b) => a + Math.random() * (b - a)

// Throw poses (character space: -x raises an arm forward/up).
const POSE = {
  hold: { ArmR1: [-2.55, 0, -0.35], ArmR2: [1.1, 0, 0], ArmL1: [-1.25, 0, 0.25], ArmL2: [0.3, 0, 0], Spine1: [-0.05, 0.3, 0], Neck1: [0, -0.25, 0] },
  windup: { ArmR1: [-3.0, 0, -0.45], ArmR2: [1.4, 0, 0], ArmL1: [-1.5, 0, 0.35], ArmL2: [0.2, 0, 0], Spine1: [-0.18, 0.6, 0], Neck1: [0.05, -0.5, 0], LegR1: [0.25, 0, 0], LegL1: [-0.3, 0, 0] },
  release: { ArmR1: [-1.15, 0, -0.1], ArmR2: [0.15, 0, 0], ArmL1: [-0.3, 0, 0.5], ArmL2: [0.5, 0, 0], Spine1: [0.32, -0.45, 0], Neck1: [-0.2, 0.35, 0], LegR1: [-0.35, 0, 0], LegL1: [0.25, 0, 0] },
}
function writePose(buf, a, b, t) {
  for (const bone of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const pa = a[bone] ?? [0, 0, 0]
    const pb = b[bone] ?? [0, 0, 0]
    buf.set(bone, lerp(pa[0], pb[0], t), lerp(pa[1], pb[1], t), lerp(pa[2], pb[2], t))
  }
}

export function createDirector(d) {
  const { scene, camera, fx, hud, reveal, playerGroup } = d
  let state = 'explore'
  let stateTime = 0
  let needExit = false
  let meterPhase = 0
  let meterV = 0
  let sessionThrows = 0
  let autoTimer = 0
  let offersActive = {}
  let quality = 0
  let shake = 0
  let zoneIdx = -1
  let tierIdx = -1

  // --- Harpoons -------------------------------------------------------------------
  let held = null
  let heldId = ''
  const flying = { mesh: null, id: '' }
  function ensureHeld() {
    if (heldId === S.harpoon && held) return
    if (held) playerGroup.remove(held)
    held = buildHarpoon(S.harpoon)
    held.scale.setScalar(0.82)
    heldId = S.harpoon
    playerGroup.add(held)
  }
  function ensureFlying() {
    if (flying.id === S.harpoon && flying.mesh) return
    if (flying.mesh) scene.remove(flying.mesh)
    flying.mesh = buildHarpoon(S.harpoon)
    flying.mesh.scale.setScalar(1.25)
    flying.mesh.visible = false
    flying.id = S.harpoon
    scene.add(flying.mesh)
  }
  ensureHeld()
  ensureFlying()
  const trail = createTrail(scene)
  const crater = new Mesh(new CircleGeometry(2.8, 24), new MeshBasicMaterial({ color: '#2c1a12', transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  crater.rotation.x = -Math.PI / 2
  crater.visible = false
  scene.add(crater)

  // Where the hand is, in player-group space (bones of the real rig, else a fixed spot).
  const vA = new Vector3()
  const vB = new Vector3()
  const vHand = new Vector3()
  const qTmp = new Quaternion()
  const eTmp = new Euler()
  function handLocal(out) {
    const av = d.getAvatar()
    const sh = av?.nodes?.ArmR1
    const el = av?.nodes?.ArmR2
    if (sh && el) {
      sh.getWorldPosition(vA)
      el.getWorldPosition(vB)
      out.copy(vB).sub(vA).multiplyScalar(0.95).add(vB)
      playerGroup.worldToLocal(out)
      return out
    }
    return out.set(-0.45, 1.7, 0.1)
  }
  function placeHeld(mode, k = 0) {
    if (!held) return
    if (mode === 'back') {
      // Diagonal across the back, tip up over the right shoulder.
      held.rotation.order = 'ZYX'
      held.position.set(0.0, 0.95, -0.4)
      held.rotation.set(-Math.PI / 2 + 0.12, 0, -0.62)
      return
    }
    held.rotation.order = 'XYZ'
    handLocal(vHand)
    held.position.copy(vHand)
    // Tilt: aim = a little up, windup = steeply up/back.
    const pitch = mode === 'windup' ? lerp(-0.45, -1.05, k) : -0.38
    held.rotation.set(pitch, 0.05, 0)
  }

  // --- Luck + distance ---------------------------------------------------------------
  const zoneAt = (dist) => ZONES.find((z) => dist < z.to) ?? ZONES[ZONES.length - 1]
  const tierAt = (zone, dist) => (dist >= zone.tiers[2] ? 2 : dist >= zone.tiers[1] ? 1 : 0)
  let throwLuck = 1 // offers + super for this throw
  let throwDist = 1
  let superThrow = false
  function luckAt(dist) {
    const zone = zoneAt(dist)
    return (1 + dist * THROW.luckPerMetre) * zone.tierLuck[tierAt(zone, dist)] * standingLuck() * throwLuck
  }
  const maxGain = () => Math.max(1, Math.round((THROW.gainBase + S.power * THROW.gainK) * harpoonDef().power))

  // --- Flight data ---
  const start = new Vector3()
  const end = new Vector3()
  const pos = new Vector3()
  const ahead = new Vector3()
  let flightT = 0
  let flightDur = 1
  let apex = 10
  let finalLuck = 1
  function pathAt(u, out) {
    const s = 1 - Math.pow(1 - u, 1.35)
    out.set(lerp(start.x, end.x, s), lerp(start.y, end.y, s) + apex * 4 * s * (1 - s), lerp(start.z, end.z, s))
    return out
  }

  // --- Camera ----------------------------------------------------------------------
  const camPos = new Vector3()
  const camLook = new Vector3()
  const wantPos = new Vector3()
  const wantLook = new Vector3()
  let camRate = 5
  let fov = CAMERA.fov
  function cine(cam, dt) {
    switch (state) {
      case 'aim':
      case 'windup':
      case 'return':
        {
          // Narrow (portrait) screens see less sideways: pull back and up.
          const k = cam.aspect < 1 ? 1.7 : 1
          wantPos.set(PAD.x + 0.8, DOCK.y + 3.0 * k, PAD.z + 5.4 * k)
          wantLook.set(PAD.x - 0.4, DOCK.y + 0.2, PAD.z - 30)
        }
        camRate = state === 'return' ? 3.5 : 5
        break
      case 'flight':
        wantPos.set(pos.x * 0.85, pos.y + 3.6, pos.z + 10)
        wantLook.set(pos.x, pos.y - 0.6, pos.z - 12)
        camRate = 7
        break
      case 'impact':
        wantPos.set(end.x * 0.7, end.y + 6, end.z + 12)
        wantLook.set(end.x, end.y + 1.2, end.z)
        camRate = 3
        break
      case 'reveal':
      case 'hatch':
        reveal.cameraPose(wantPos, wantLook, cam.aspect)
        camRate = 3
        break
    }
    const k = 1 - Math.exp(-camRate * dt)
    camPos.lerp(wantPos, k)
    camLook.lerp(wantLook, k)
    const wantFov = state === 'flight' ? CAMERA.fov + 10 : CAMERA.fov
    fov += (wantFov - fov) * (1 - Math.exp(-3 * dt))
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    cam.position.copy(camPos)
    if (shake > 0) {
      cam.position.x += (Math.random() - 0.5) * shake
      cam.position.y += (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 2.5)
    }
    cam.lookAt(camLook)
  }
  function startCine() {
    camPos.copy(camera.position)
    camera.getWorldDirection(camLook)
    camLook.multiplyScalar(10).add(camera.position)
    fov = camera.fov
    setCinematic(cine)
  }
  function stopCine() {
    endCinematic(camera, 0.8)
  }

  function setState(s) {
    state = s
    stateTime = 0
  }

  // --- Overlay pose ---------------------------------------------------------------
  function poseFn(buf) {
    if (state === 'aim' || state === 'return') writePose(buf, POSE.hold, POSE.hold, 0)
    else if (state === 'windup') {
      const t = stateTime
      if (t < 0.3) writePose(buf, POSE.hold, POSE.windup, ease(t / 0.3))
      else writePose(buf, POSE.windup, POSE.release, ease(Math.min(1, (t - 0.3) / 0.12)))
    } else writePose(buf, POSE.release, POSE.release, 0)
  }

  // --- Tutorial ---------------------------------------------------------------------
  function showTutorial() {
    if (S.tutorial >= TUTORIAL.length) {
      hud.tutorial(-1)
      d.world.arrow.visible = false
      return
    }
    const [t, s, icon] = TUTORIAL[S.tutorial]
    hud.tutorial(S.tutorial, TUTORIAL.length, t, s, icon)
    d.world.arrow.visible = S.tutorial === 0
  }
  function advanceTutorial(step) {
    if (S.tutorial !== step) return
    S.tutorial++
    emit('tutorial')
    sfx.claim()
  }

  // --- Aim ----------------------------------------------------------------------------
  function enterAim() {
    setState('aim')
    resetPlayer({ x: PAD.x, y: DOCK.y + 0.02, z: PAD.z }, Math.PI)
    syncYawToPlayer()
    player.frozen = true
    meterPhase = 0
    autoTimer = 0
    offersActive = {}
    hud.setMode('aim')
    hud.aimInfo({ gain: maxGain() })
    hud.refreshOffers(offersActive)
    hud.hint('')
    d.getAnimator()?.setOverlay(poseFn)
    if (!d.inCinematic()) startCine()
    sfx.aimIn()
  }
  function leave() {
    if (state !== 'aim') return
    setState('explore')
    player.frozen = false
    needExit = true
    hud.setMode('explore')
    d.getAnimator()?.setOverlay(null)
    stopCine()
    showTutorial()
  }

  function release() {
    const v = meterV
    const r = THROW.ratings.find((x) => v >= x.min)
    const ri = THROW.ratings.indexOf(r)
    quality = r.q * (0.92 + v * 0.08)
    const gain = Math.max(1, Math.round(maxGain() * v))
    S.power += gain
    if (ri === 0) S.stats.perfect++
    emit('power')
    hud.rating(r.text, r.color, gain)
    sfx.meterStop(ri)
    sfx.powerUp()
    sfx.windup()
    setState('windup')
  }

  function launch() {
    // Luck and distance multipliers for this throw.
    throwLuck = 1
    throwDist = 1
    for (const o of OFFERS) {
      if (!offersActive[o.id]) continue
      if (o.luck) throwLuck *= o.luck
      if (o.distance) throwDist *= o.distance
    }
    // Wheel / daily prizes: 100x luck saved for this throw, timed throw-range boosts.
    const saved = takeNextLuck()
    if (saved > 1) {
      throwLuck *= saved
      hud.toast(`🍀 ${saved}x LUCK on this throw!`, '#ff86e0')
    }
    throwDist *= boostMult('dist')
    superThrow = S.superReady
    if (superThrow) {
      throwLuck *= THROW.superLuck
      throwDist *= THROW.superPower
      S.superReady = false
      S.superCount = 0
      sfx.superRelease()
      hud.zoneBanner('SUPER THROW!', '#ffd23f')
    } else {
      S.superCount++
      if (S.superCount >= THROW.superEvery) {
        S.superReady = true
        S.superCount = 0
        hud.toast('⭐ Super Throw ready! Next throw: x3 luck', '#ffd23f')
      }
    }
    emit('super')
    S.stats.throws++
    sessionThrows++
    // Range boosts (Lava Launch, wheel range, super throw) multiply the power the zone
    // thresholds see, so a boost carries you about a zone further at any stage.
    let dist = distForPower(S.power * throwDist) * quality
    dist *= 1 + (Math.random() * 2 - 1) * THROW.jitter
    dist = Math.min(THROW.maxDistance, Math.max(12, dist))
    if (dist > S.stats.best) S.stats.best = dist
    // From the hand to the mud.
    held.getWorldPosition(start)
    end.set(PAD.x + rnd(-3, 3) * (1.2 - quality), CANYON.floorY, PAD.z - dist)
    flightT = 0
    flightDur = Math.min(THROW.flightMax, THROW.flightBase + dist / THROW.flightRate)
    apex = Math.min(THROW.apexMax, THROW.apexBase + dist * THROW.apexK)
    held.visible = false
    ensureFlying()
    flying.mesh.visible = true
    flying.mesh.position.copy(start)
    const tr = trailDef()
    trail.start(start, superThrow ? ['#fffbe0', '#ffd23f'] : tr.colors, superThrow ? 1.5 : 1)
    sfx.release(0.7 + quality * 0.4)
    sfx.flightStart()
    zoneIdx = 0
    tierIdx = 0
    offersActive = {}
    setState('flight')
    hud.flight({ luck: luckAt(0), zone: ZONES[0], tier: 0, dist: 0, progress: 0 })
    hud.setMode('flight')
  }

  function land() {
    const zone = zoneAt(PAD.z - end.z)
    flying.mesh.position.copy(end)
    // Stuck in the mud at the angle it came in.
    pathAt(0.985, ahead)
    flying.mesh.lookAt(ahead.set(end.x * 2 - ahead.x, end.y * 2 - ahead.y, end.z * 2 - ahead.z))
    flying.mesh.position.y += 0.9
    trail.stop()
    sfx.flightStop()
    const palette = { colors: zone.look.chunks, dustColor: zone.look.dust }
    fx.impact(end.x, end.y, end.z, { ...palette, power: 1 + Math.min(1, finalLuck / 30) })
    fx.clovers(end.x, end.y, end.z, 30)
    shake = 0.9
    sfx.impact(1, zone.id)
    sfx.clovers()
    crater.position.set(end.x, end.y + 0.04, end.z)
    crater.visible = true
    setState('impact')
  }

  // Finishing a zone's index page: +10% cash for good.
  function zoneDoneToast(zone) {
    setTimeout(() => {
      sfx.claim()
      hud.toast(`📖 ${zone.name} index complete! +${Math.round(INDEX_ZONE_BONUS * 100)}% money (now x${indexMult().toFixed(1)})`, '#ffe066')
    }, 900)
  }

  function startReveal(def, mode, at, extra = {}) {
    // After the placing step of the tutorial, new dinos drop onto a free spot by themselves.
    const firstPull = S.tutorial === 0 && mode === 'box'
    const { rec, first, count, completed } = extra.added ?? addDino(def.id)
    duckMusic(true)
    hud.setMode('reveal')
    reveal
      .play({ def, steps: revealSteps(def), at, mode, count, first, auto: S.autoOn && S.autoOwned && mode === 'box', ...extra })
      .then(() => {
        duckMusic(false)
        if (firstPull) {
          // Tutorial: off to your plot with the new dino in your arms.
          flying.mesh.visible = false
          held.visible = true
          crater.visible = false
          playerGroup.visible = true
          d.getAnimator()?.setOverlay(null)
          const a = d.plot.arrival()
          resetPlayer({ x: a.x, y: 0.05, z: a.z }, a.facing)
          syncYawToPlayer()
          endCinematic(camera, 0.01)
          setState('explore')
          player.frozen = false
          needExit = true
          hud.setMode('explore')
          setCarry(rec.uid)
          S.tutorial = 1
          emit('tutorial')
          sfx.claim()
          hud.toast(`${def.name} added to your Dinos! 🦖`, '#7dff6a')
          return
        }
        hud.toast(`${def.name} added to your hotbar • select it and set it down on your plot`, '#7fd3ff')
        if (completed) zoneDoneToast(completed)
        if (mode === 'egg') {
          playerGroup.visible = true
          setState('explore')
          player.frozen = false
          hud.setMode('explore')
          stopCine()
          showTutorial()
          afterHatch()
        } else {
          flying.mesh.visible = false
          held.visible = true
          setState('return')
          hud.setMode('aim')
          hud.aimInfo({ gain: maxGain() })
          hud.refreshOffers(offersActive)
        }
      })
  }

  // Auto Hatch: the same eggs again once the last hatch has finished, while the switch is on,
  // no window is open and the cash lasts.
  const hatchUi = createHatchOverlay()
  let lastHatch = null // [zoneId, typeId, count] of the last hatch
  function afterHatch() {
    if (!lastHatch || !S.eggs.auto || !S.eggs.autoOn) return
    const args = lastHatch
    setTimeout(() => {
      if (state !== 'explore' || d.windowsOpen?.() || !S.eggs.autoOn) return
      api.hatch(...args)
    }, 250)
  }

  showTutorial()
  on('tutorial', showTutorial)

  // =====================================================================================
  const api = {
    get state() {
      return state
    },
    isBusy: () => state !== 'explore',
    onTap() {
      if (reveal.active) {
        reveal.tryContinue()
        return
      }
      if (state === 'aim' && stateTime > 0.25) release()
    },
    leave,
    buyOffer(id) {
      if (state !== 'aim' && state !== 'return') return
      const o = OFFERS.find((x) => x.id === id)
      if (!o || offersActive[id]) return
      if (!spend(priceFor(o.min, o.secs))) {
        sfx.deny()
        hud.toast('Not enough cash!', '#ff7a7a')
        return
      }
      offersActive[id] = true
      sfx.purchase()
      hud.refreshOffers(offersActive)
      hud.toast(`${o.name} active for this throw!`, o.color ?? '#ff86e0')
    },
    toggleAuto() {
      if (!S.autoOwned) {
        if (state === 'aim' && spend(AUTO_PRICE)) {
          S.autoOwned = true
          S.autoOn = true
          sfx.purchase()
          emit('shop')
          hud.refreshOffers(offersActive)
          return
        }
        sfx.deny()
        hud.toast(`Auto Throw costs $${AUTO_PRICE.toLocaleString('en-US')}`, '#ff7a7a')
        return
      }
      S.autoOn = !S.autoOn
      emit('shop')
      hud.toast(S.autoOn ? 'Auto Throw ON' : 'Auto Throw OFF', '#ffd23f')
    },
    // Eggs from the egg stand (eggs.js buys and rolls them). One egg without Fast Hatch plays
    // the full reveal in front of the player; anything else uses the quick hatch overlay.
    // Returns false when it could not start (busy, locked, or not enough cash).
    hatch(zoneId, typeId = 'basic', count = 1) {
      if (state !== 'explore') return false
      const zone = zoneDef(zoneId)
      const type = eggType(typeId)
      count = Math.min(count, maxHatch())
      const auto = S.eggs.auto && S.eggs.autoOn
      const res = hatchEggs(zoneId, typeId, count)
      if (!res) {
        sfx.deny()
        hud.toast(auto && lastHatch ? 'Auto hatch stopped: not enough cash' : 'Not enough cash!', '#ff7a7a')
        lastHatch = null
        return false
      }
      lastHatch = [zoneId, typeId, count]
      sfx.purchase()
      setState('hatch')
      player.frozen = true
      const quick = count > 1 || auto || (S.eggs.fast && S.eggs.fastOn) || res[0].deleted
      if (!quick) {
        const f = player.facing
        const at = new Vector3(player.position.x + Math.sin(f) * 7, 0, player.position.z + Math.cos(f) * 7)
        playerGroup.visible = false // the reveal camera sits where the player stands
        startCine()
        sfx.boxRise()
        if (res[0].lucky) hud.toast(`🍀 LUCKY HATCH! x${EGG_LUCKY.mult} luck`, '#7dff6a')
        startReveal(res[0].def, 'egg', at, { eggColor: type.color ?? zone.color, added: res[0].added })
        return true
      }
      hud.setMode('reveal')
      duckMusic(true)
      hatchUi
        .play(res, {
          type,
          color: zone.color,
          zoneName: zone.title,
          fast: S.eggs.fast && S.eggs.fastOn,
          auto,
          stopAuto: () => {
            S.eggs.autoOn = false
            emit('eggs')
          },
        })
        .then(() => {
          duckMusic(false)
          setState('explore')
          player.frozen = false
          hud.setMode('explore')
          const kept = res.filter((r) => !r.deleted)
          const sold = res.reduce((n, r) => n + r.sold, 0)
          if (kept.length) hud.toast(`${kept.length} dino${kept.length > 1 ? 's' : ''} added to your hotbar${sold ? ` • auto-sold for ${money(sold)}` : ''}`, '#7fd3ff')
          else if (sold) hud.toast(`Auto-sold for ${money(sold)}`, '#7dff6a')
          for (const r of res) if (r.added.completed) zoneDoneToast(r.added.completed)
          showTutorial()
          afterHatch()
        })
      return true
    },
    // A dino won from the wheel or the daily rewards: same reveal as an egg. Outside the
    // hub (mid-throw) it just joins your collection.
    grant(id) {
      const def = dinoDef(id)
      if (!def) return
      if (state !== 'explore') {
        const { completed } = addDino(id)
        hud.toast(`${def.name} added to your hotbar!`, '#7dff6a')
        if (completed) zoneDoneToast(completed)
        return
      }
      const f = player.facing
      const at = new Vector3(player.position.x + Math.sin(f) * 7, 0, player.position.z + Math.cos(f) * 7)
      setState('hatch')
      player.frozen = true
      playerGroup.visible = false
      startCine()
      sfx.boxRise()
      lastHatch = null
      startReveal(def, 'egg', at, { eggColor: '#7a3cff' })
    },
    refreshEquip() {
      ensureHeld()
    },
    update(dt) {
      stateTime += dt
      ensureHeld()
      reveal.update(dt)
      setCanyon(state === 'explore' ? Math.max(0, Math.min(1, (20 - player.position.z) / 20)) : 1)

      d.world.arrow.visible = S.tutorial === 0 && state === 'explore'
      d.world.throwHere.visible = state === 'explore'
      switch (state) {
        case 'explore': {
          placeHeld('back')
          held.visible = true
          const dx = player.position.x - PAD.x
          const dz = player.position.z - PAD.z
          const r = Math.hypot(dx, dz)
          if (needExit && r > PAD.radius + 0.6) needExit = false
          if (!needExit && r < PAD.radius && player.position.y > DOCK.y - 0.3 && !d.windowsOpen()) enterAim()
          break
        }
        case 'aim': {
          placeHeld('aim')
          const speed = THROW.meterSpeed + Math.min(0.6, sessionThrows * THROW.meterSpeedUp)
          const prev = meterPhase % 2
          meterPhase += dt * speed
          const ph = meterPhase % 2
          meterV = 1 - Math.abs(ph - 1)
          if (prev < 1 && ph >= 1) sfx.meterTop()
          hud.meter(meterV)
          // Walking off with the keys leaves the pad.
          if (Math.hypot(inputState.move.x, inputState.move.z) > 0.4 && stateTime > 0.3) leave()
          if (S.autoOn && S.autoOwned) {
            autoTimer += dt
            const [lo, hi] = THROW.autoQuality
            if (autoTimer > 0.8 && meterV >= lo && meterV <= hi && Math.random() < 0.25) release()
          }
          break
        }
        case 'windup': {
          placeHeld('windup', Math.min(1, stateTime / 0.3))
          if (stateTime >= 0.36) launch()
          break
        }
        case 'flight': {
          flightT += dt
          const u = Math.min(1, flightT / flightDur)
          pathAt(u, pos)
          pathAt(Math.min(1, u + 0.01), ahead)
          if (ahead.distanceToSquared(pos) < 1e-6) ahead.set(pos.x, pos.y - 0.1, pos.z - 0.1)
          flying.mesh.position.copy(pos)
          flying.mesh.lookAt(ahead)
          trail.push(pos)
          if (Math.random() < 0.6) fx.trailPuff(pos.x, pos.y, pos.z, superThrow ? '#ffd23f' : trailDef().colors[1] === 'rainbow' ? '#ff7ad9' : trailDef().colors[1])
          const dist = Math.max(0, PAD.z - pos.z)
          finalLuck = luckAt(dist)
          const zone = zoneAt(dist)
          const tier = tierAt(zone, dist)
          const zi = ZONES.indexOf(zone)
          if (zi !== zoneIdx) {
            zoneIdx = zi
            tierIdx = tier
            hud.zoneBanner(`${zone.title.toUpperCase()}!`, zone.color)
            sfx.zoneEnter()
            fx.sparkles(pos.x, pos.y, pos.z, 16, zone.color, 2)
          } else if (tier !== tierIdx) {
            tierIdx = tier
            sfx.revealTick(tier * 3, 0)
          }
          hud.flight({ luck: finalLuck, zone, tier, dist, progress: dist / THROW.maxDistance })
          const speed = 1 - u * 0.4
          sfx.flightSet(speed, Math.min(1, (pos.y - CANYON.floorY) / (apex + 6)))
          if (u >= 1) land()
          break
        }
        case 'impact': {
          if (stateTime > 1.0) {
            const zone = zoneAt(PAD.z - end.z)
            const def = rollDino(zone.id, finalLuck)
            setState('reveal')
            startReveal(def, 'box', end.clone())
          }
          break
        }
        case 'return': {
          placeHeld('aim')
          if (stateTime > 0.7) {
            setState('aim')
            hud.hint('')
            meterPhase = 0
            autoTimer = 0
          }
          break
        }
      }
      trail.update(dt)
    },
  }
  return api
}
