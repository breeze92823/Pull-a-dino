// Your plot. Dinos you set down stand on their spots, idling and shuffling about, with a
// nameplate and a "+$" pop every time they pay out. The dino you carry rides over your
// head; while you carry one the free spot glows, and in the tutorial red chevrons on the
// ground lead you to it. Walking into the glowing spot sets the dino down.
import { AdditiveBlending, CircleGeometry, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three'
import { PLACE } from './config.js'
import { S, addMoney, dinoByUid, dinoDef, emit, freeSlot, income, incomeOf, money, on, pickUp, placeDino, plotDinos, rarityOf } from './state.js'
import { animateDino, buildDino, roar } from './dinos.js'
import { label } from './propkit.js'
import { sfx } from './audio/index.js'

const ease = (t) => t * t * (3 - 2 * t)

export function createPlot(scene, world, fx, hud) {
  const spots = world.plot.slots
  const rect = world.plot.rect
  const shown = new Map() // uid -> { group, tag, pop, spot, tx, tz, timer, drop }
  const inPlot = (p, pad = 0) => p.x > rect.x0 - pad && p.x < rect.x1 + pad && p.z > rect.z0 - pad && p.z < rect.z1 + pad

  // --- Placed dinos -------------------------------------------------------------------
  function nameTag(def) {
    const r = rarityOf(def)
    const g = new Group()
    const name = label(def.name, 0.42, { color: r.color, outline: '#10233f' })
    const cash = label(`${money(incomeOf(def))}/s`, 0.4, { color: '#ffe14a', outline: '#4a2a00' })
    name.position.y = 0.42
    g.add(name, cash)
    return g
  }
  function sync() {
    const want = plotDinos()
    const keep = new Set(want.map((d) => d.uid))
    for (const [uid, e] of shown) {
      if (keep.has(uid)) continue
      scene.remove(e.group, e.tag, e.pop)
      shown.delete(uid)
    }
    for (const d of want) {
      const spot = spots[d.slot]
      let e = shown.get(d.uid)
      if (!e) {
        const def = dinoDef(d.id)
        const group = buildDino(def)
        group.rotation.y = Math.PI / 2 + (Math.random() - 0.5) * 0.8
        group.position.set(spot.x, 0, spot.z)
        const tag = nameTag(def)
        const pop = label(`+${money(incomeOf(def))}`, 0.55, { color: '#7dff6a', outline: '#0b3a10' })
        pop.visible = false
        pop.userData.t = 1
        scene.add(group, tag, pop)
        e = { group, tag, pop, timer: 1 + Math.random() * 4, tx: spot.x, tz: spot.z, drop: null }
        shown.set(d.uid, e)
      }
      e.spot = spot
    }
    world.setPlotScreen(`${money(income())}/s\n${want.length}/${S.slots}`)
  }
  on('dinos', sync)
  on('shop', sync)
  // A completed index zone raises every dino's income: redraw the cash labels.
  on('zoneComplete', () => {
    for (const [uid, e] of shown) {
      const def = dinoDef(dinoByUid(uid).id)
      const tag = nameTag(def)
      const pop = label(`+${money(incomeOf(def))}`, 0.55, { color: '#7dff6a', outline: '#0b3a10' })
      tag.position.copy(e.tag.position)
      pop.visible = false
      pop.userData.t = 1
      scene.remove(e.tag, e.pop)
      scene.add(tag, pop)
      Object.assign(e, { tag, pop })
    }
    sync()
  })
  sync()
  // Every payout: a "+$" pops over each dino.
  on('income', () => {
    for (const e of shown.values()) {
      e.pop.visible = true
      e.pop.userData.t = 0
    }
  })

  // --- Carrying -------------------------------------------------------------------------
  let carried = null // { uid, group }
  let carryBob = 0
  function syncCarry(playerGroup) {
    const uid = S.carry
    if (carried?.uid === uid) return
    if (carried) playerGroup.remove(carried.group)
    carried = null
    if (uid == null) return
    const d = dinoByUid(uid)
    if (!d) return
    const group = buildDino(dinoDef(d.id))
    const h = group.userData.dino.height
    const s = Math.min(0.8, 1.6 / Math.max(1, h)) // big dinos shrink a bit so they fit overhead
    group.scale.setScalar(s)
    group.rotation.y = Math.PI / 2
    group.userData.baseY = 2.05
    playerGroup.add(group)
    carried = { uid, group, scale: s }
    carryBob = 0
  }

  // --- Target spot: glowing disc + ring, bouncing arrow, chevrons on the ground -----------
  const glowMat = new MeshBasicMaterial({ color: '#7dff6a', transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide })
  const disc = new Mesh(new CircleGeometry(PLACE.spotRadius, 40), glowMat)
  disc.rotation.x = -Math.PI / 2
  const ring = new Mesh(new RingGeometry(PLACE.spotRadius * 0.92, PLACE.spotRadius, 48), new MeshBasicMaterial({ color: '#d8ffd0', transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
  ring.rotation.x = -Math.PI / 2
  const target = new Group()
  target.add(disc, ring)
  target.visible = false
  scene.add(target)
  const red = new MeshBasicMaterial({ color: '#ff3b2f' })
  const arrow = new Group()
  {
    const body = new Mesh(new ConeGeometry(0.7, 1.1, 4), red)
    body.rotation.x = Math.PI
    body.rotation.y = Math.PI / 4
    const stem = new Mesh(new ConeGeometry(0.32, 1.2, 4, 1, true), red)
    stem.rotation.y = Math.PI / 4
    stem.position.y = 0.9
    arrow.add(body, stem)
  }
  arrow.visible = false
  scene.add(arrow)
  // Chevrons: flat arrowheads on the ground, sliding toward the target.
  const chevMat = new MeshBasicMaterial({ color: '#ff3b2f', transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide })
  const chevGeo = new ConeGeometry(0.55, 0.8, 3)
  chevGeo.rotateX(Math.PI / 2) // tip along +Z
  chevGeo.scale(1, 0.12, 1)
  const chevrons = []
  for (let i = 0; i < 7; i++) {
    const m = new Mesh(chevGeo, chevMat)
    m.visible = false
    scene.add(m)
    chevrons.push(m)
  }
  let chevT = 0
  const tmp = new Vector3()
  function showGuide(from, to, dt) {
    const dx = to.x - from.x
    const dz = to.z - from.z
    const dist = Math.hypot(dx, dz)
    chevT = (chevT + dt * 1.6) % 1
    const yaw = Math.atan2(dx, dz)
    const n = Math.min(chevrons.length, Math.max(0, Math.floor((dist - 2) / 1.6)))
    chevrons.forEach((m, i) => {
      m.visible = i < n
      if (!m.visible) return
      const u = (1.2 + (i + chevT) * 1.6) / dist
      m.position.set(from.x + dx * u, 0.08, from.z + dz * u)
      m.rotation.y = yaw
      const fade = Math.min(1, (i + chevT) / 1.2) * Math.min(1, (n - i - chevT) / 1.2)
      m.scale.setScalar(0.6 + 0.4 * Math.max(0, fade))
    })
  }
  function hideGuide() {
    for (const m of chevrons) m.visible = false
  }
  // The spot to set the carried dino on: the free one nearest the player.
  function targetSlot(p) {
    const used = new Set(plotDinos().map((d) => d.slot))
    let best = -1
    let bd = Infinity
    for (let i = 0; i < S.slots; i++) {
      if (used.has(i)) continue
      const d = Math.hypot(spots[i].x - p.x, spots[i].z - p.z)
      if (d < bd) {
        bd = d
        best = i
      }
    }
    return best
  }

  // --- Place / pick up ------------------------------------------------------------------
  function place(slot, playerGroup) {
    const uid = S.carry
    if (uid == null || slot < 0) return false
    // The carried model flies from overhead to the spot, then lands with a thump.
    const from = new Vector3()
    carried.group.getWorldPosition(from)
    if (!placeDino(uid, slot)) return false
    syncCarry(playerGroup)
    const e = shown.get(uid)
    const spot = spots[slot]
    if (e) {
      e.drop = { t: 0, from: from.clone(), to: new Vector3(spot.x, 0, spot.z) }
      e.group.position.copy(from)
      e.group.scale.setScalar(0.7)
    }
    sfx.pickUp()
    const first = S.tutorial === 1
    if (first) {
      S.tutorial = 2
      emit('tutorial')
    }
    return { first, def: dinoDef(dinoByUid(uid).id), spot }
  }
  function landed(e, info) {
    const { x, z } = e.drop.to
    fx.shards?.(x, 0.3, z, ['#6bd36a', '#4fb84a', '#8a5a32'], 16, 0.5)
    fx.ring(x, 0.15, z, 5, '#b8ff9a', 0.6)
    fx.sparkles(x, 1.2, z, 18, '#ffe14a', 1.6)
    sfx.placeDown()
    roar(e.group)
    sfx.roar(Math.max(0.8, e.group.userData.dino.height / 2))
    if (info?.first) {
      // A little cash to unlock the bench.
      setTimeout(() => {
        addMoney(PLACE.starterCash)
        sfx.cashRain()
        hud.pop(`🎁 +${money(PLACE.starterCash)} to get you started!`, 0.5, 0.3, 'small')
        fx.confetti(x, 2, z, 80, 5)
      }, 450)
    }
  }

  const api = {
    // Prompt for the interaction key: pick up a placed dino next to you / set the carried one down.
    promptFor(p, playerGroup) {
      if (!inPlot(p, 1)) return null
      if (S.carry != null) {
        const slot = targetSlot(p)
        if (slot < 0) return { title: 'Plot full!', sub: 'Pick a dino up or buy more space', action: () => (sfx.deny(), hud.toast('Your plot is full! Buy Plot Space in the shop.', '#ff7a7a')) }
        return { title: 'Set down', sub: dinoDef(dinoByUid(S.carry).id).name, action: () => api.placeAt(slot, playerGroup) }
      }
      let best = null
      let bd = PLACE.reach
      for (const [uid, e] of shown) {
        if (e.drop) continue
        const d = Math.hypot(e.group.position.x - p.x, e.group.position.z - p.z)
        if (d < bd) {
          bd = d
          best = uid
        }
      }
      if (best == null) return null
      const def = dinoDef(dinoByUid(best).id)
      return {
        title: 'Pick up',
        sub: def.name,
        action: () => {
          pickUp(best)
          sfx.pickUp()
          fx.sparkles(p.x, 2.2, p.z, 10, '#ffffff', 1)
        },
      }
    },
    placeAt(slot, playerGroup) {
      const uid = S.carry
      const info = place(slot, playerGroup)
      const e = info && shown.get(uid)
      if (e) e.dropInfo = info
    },
    // Your plot moved (the server gave you another one, world.setMyPlot): the spots already hold
    // the new coordinates, so the placed dinos are rebuilt on them.
    relocate() {
      for (const e of shown.values()) scene.remove(e.group, e.tag, e.pop)
      shown.clear()
      sync()
    },
    // A newly pulled dino roars when it arrives.
    greet(uid) {
      const e = shown.get(uid)
      if (!e) return
      roar(e.group)
      const { x, z } = e.group.position
      fx.ring(x, 0.15, z, 5, '#b8ff9a', 0.6)
      fx.sparkles(x, 1.2, z, 16, '#ffe14a', 1.6)
    },
    // Where to stand when you arrive at your plot (just inside the gate, facing in).
    arrival() {
      return { x: rect.x1 - 4.5, z: world.plot.center.z, facing: -Math.PI / 2 }
    },
    update(dt, focus, playerGroup, tutorialStep, busy) {
      syncCarry(playerGroup)
      // Carried dino bobs over your head.
      if (carried) {
        carryBob += dt
        const g = carried.group
        g.position.set(0, g.userData.baseY + Math.sin(carryBob * 5) * 0.08, 0.1)
        g.rotation.z = Math.sin(carryBob * 2.5) * 0.06
        animateDino(g, dt)
      }
      // Target spot + walking into it.
      let slot = -1
      if (carried && !busy) slot = targetSlot(focus)
      target.visible = slot >= 0 && inPlot(focus, 30)
      if (target.visible) {
        const sp = spots[slot]
        const t = performance.now() / 1000
        target.position.set(sp.x, 0.07, sp.z)
        const k = 1 + Math.sin(t * 4) * 0.06
        disc.scale.setScalar(k)
        ring.scale.setScalar(1 + ((t * 0.8) % 1) * 0.5)
        ring.material.opacity = 0.8 * (1 - ((t * 0.8) % 1))
        glowMat.opacity = 0.3 + Math.sin(t * 4) * 0.1
        const tut = tutorialStep === 1
        arrow.visible = tut
        if (tut) {
          arrow.position.set(sp.x, 2.6 + Math.sin(t * 4) * 0.3, sp.z)
          arrow.rotation.y = t * 1.5
        }
        // Chevrons lead you to the free spot whenever you carry a dino from the hotbar.
        showGuide(focus, sp, dt)
        if (Math.hypot(focus.x - sp.x, focus.z - sp.z) < PLACE.spotRadius) api.placeAt(slot, playerGroup)
      } else {
        arrow.visible = false
        hideGuide()
      }
      // Placed dinos: drop-in arcs, idle shuffle, nameplates, cash pops.
      for (const e of shown.values()) {
        const g = e.group
        const far = Math.hypot(g.position.x - focus.x, g.position.z - focus.z) > 140
        if (e.drop) {
          e.drop.t += dt / 0.42
          const u = Math.min(1, e.drop.t)
          const k = ease(u)
          tmp.lerpVectors(e.drop.from, e.drop.to, k)
          tmp.y += Math.sin(u * Math.PI) * 1.6 * (1 - u * 0.5)
          g.position.copy(tmp)
          g.scale.setScalar(0.7 + 0.3 * k)
          g.rotation.y += dt * 6 * (1 - u)
          if (u >= 1) {
            g.position.copy(e.drop.to)
            g.scale.setScalar(1)
            const info = e.dropInfo
            landed(e, info)
            e.drop = null
            e.dropInfo = null
            e.squash = 0.35
          }
        } else if (!far) {
          e.timer -= dt
          if (e.timer <= 0) {
            e.timer = 3 + Math.random() * 5
            e.tx = e.spot.x + (Math.random() - 0.5) * 1.6
            e.tz = e.spot.z + (Math.random() - 0.5) * 1.6
          }
          const dx = e.tx - g.position.x
          const dz = e.tz - g.position.z
          const d = Math.hypot(dx, dz)
          if (d > 0.05) {
            const step = Math.min(d, dt * 1.2)
            g.position.x += (dx / d) * step
            g.position.z += (dz / d) * step
            const yaw = Math.atan2(dx, dz)
            const diff = Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y))
            g.rotation.y += diff * Math.min(1, dt * 4)
          }
          // Landing squash.
          if (e.squash > 0) {
            e.squash = Math.max(0, e.squash - dt)
            const s = Math.sin((1 - e.squash / 0.35) * Math.PI) * 0.18
            g.scale.set(1 + s, 1 - s, 1 + s)
          }
        }
        if (far) continue
        animateDino(g, dt)
        const h = g.userData.dino.height
        e.tag.position.set(g.position.x, g.position.y + h + 0.7, g.position.z)
        if (e.pop.visible) {
          e.pop.userData.t += dt
          const t = e.pop.userData.t
          e.pop.position.set(g.position.x, g.position.y + h + 1.6 + t * 1.2, g.position.z)
          e.pop.material.opacity = Math.max(0, 1 - t / 0.9)
          if (t > 0.9) e.pop.visible = false
        }
      }
    },
  }
  return api
}
