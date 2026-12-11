// The bench press in the corner of your plot.
//   locked: the round pad is empty; the gold plate next to it sells the bench ("Unlock dino").
//   owned: a wooden bench with a barbell whose weights are dino heads. The gold plate sells
//   the next, heavier dino ("Next dino"): more XP per rep.
// Step onto the bench to lie down: you lift by yourself (tap for extra reps, FAST LIFT doubles
// the pace), every rep is XP, a full bar is a level = +throw power. An x2 bubble pops up now and then: tap it for x2 training.
import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { BENCH } from './config.js'
import { S, addLiftXp, benchWeight, emit, money, nextWeight, on, short, spend, xpNeed } from './state.js'
import { buildDino } from './dinos.js'
import { label } from './propkit.js'
import { player, resetPlayer } from './player.js'
import { inputState } from './input.js'
import { endCinematic, setCinematic, syncYawToPlayer } from './camera.js'
import { sfx } from './audio/index.js'

const M = (color, extra) => new MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...extra })
const rnd = (a, b) => a + Math.random() * (b - a)
const lerp = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const elastic = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -9 * t) * Math.cos(t * 10.5))
const TOP = 0.86 // bench top height

// Lying poses (character space; the whole body is tipped onto its back, so "forward" is up).
const POSE_UP = { ArmR1: [-1.5, 0, -0.18], ArmR2: [0.05, 0, 0], ArmL1: [-1.5, 0, 0.18], ArmL2: [0.05, 0, 0], Neck1: [0.25, 0, 0], LegR1: [-0.25, 0, 0], LegL1: [-0.25, 0, 0], LegR2: [0.5, 0, 0], LegL2: [0.5, 0, 0] }
const POSE_DOWN = { ArmR1: [-0.55, 0, -1.05], ArmR2: [1.35, 0, 0], ArmL1: [-0.55, 0, 1.05], ArmL2: [1.35, 0, 0], Neck1: [0.3, 0, 0], Spine1: [-0.06, 0, 0], LegR1: [-0.25, 0, 0], LegL1: [-0.25, 0, 0], LegR2: [0.5, 0, 0], LegL2: [0.5, 0, 0] }
function writePose(buf, a, b, t) {
  for (const bone of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const pa = a[bone] ?? [0, 0, 0]
    const pb = b[bone] ?? [0, 0, 0]
    buf.set(bone, lerp(pa[0], pb[0], t), lerp(pa[1], pb[1], t), lerp(pa[2], pb[2], t))
  }
}

function el(tag, cls, parent, html) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  parent?.appendChild(e)
  return e
}
function btn(cls, parent, html, fn) {
  const b = el('button', cls, parent, html)
  b.type = 'button'
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    fn(b, e)
  })
  b.addEventListener('pointerdown', (e) => e.stopPropagation())
  return b
}

export function createBench({ scene, world, fx, hud, camera, playerGroup, getAnimator, getAvatar }) {
  const spot = world.plot.bench
  const plate = world.plot.plate

  // --- The bench model ---------------------------------------------------------------------
  const root = new Group()
  root.position.set(spot.x, 0, spot.z)
  scene.add(root)
  const wood = M('#8a5530')
  const woodDark = M('#5e3519')
  const pad = M('#6b3f22')
  const built = new Group()
  root.add(built)
  {
    const deck = new Mesh(new CylinderGeometry(2.55, 2.55, 0.12, 32), M('#7a4526'))
    deck.position.y = 0.11
    deck.receiveShadow = true
    const rim = new Mesh(new CylinderGeometry(2.62, 2.62, 0.08, 32), woodDark)
    rim.position.y = 0.06
    built.add(rim, deck)
    // Plank lines across the deck.
    for (let i = -4; i <= 4; i++) {
      const line = new Mesh(new CylinderGeometry(0.02, 0.02, Math.sqrt(Math.max(0, 2.5 * 2.5 - (i * 0.55) ** 2)) * 2, 4), woodDark)
      line.rotation.z = Math.PI / 2
      line.position.set(0, 0.18, i * 0.55)
      built.add(line)
    }
    const box = (w, h, d, x, y, z, mat) => {
      const m = new Mesh(new CylinderGeometry(1, 1, 1, 4), mat) // unit box via 4-sided cylinder
      m.geometry.rotateY(Math.PI / 4)
      m.scale.set(w / Math.SQRT2, h, d / Math.SQRT2)
      m.position.set(x, y, z)
      m.castShadow = true
      built.add(m)
      return m
    }
    box(0.9, 0.22, 2.7, 0, TOP - 0.11, 0.05, pad) // the pad (player lies here)
    box(0.95, 0.06, 2.8, 0, TOP - 0.25, 0.05, wood)
    for (const z of [-1.1, 1.1]) for (const x of [-0.32, 0.32]) box(0.14, TOP - 0.3, 0.14, x, (TOP - 0.3) / 2 + 0.17, z, woodDark)
    // Rack at the head end: two posts, a cross beam with a little peak, hooks.
    for (const x of [-0.95, 0.95]) {
      box(0.22, 2.3, 0.22, x, 1.32, -1.55, wood)
      box(0.34, 0.1, 0.3, x, 1.62, -1.38, woodDark) // hook
    }
    box(2.3, 0.24, 0.26, 0, 2.5, -1.55, wood)
    const peak = new Mesh(new CylinderGeometry(0, 0.28, 0.5, 4), wood)
    peak.position.set(0, 2.85, -1.55)
    built.add(peak)
  }
  // Barbell: a wooden bar, wooden plates, a dino head on each end (the "weight").
  const barbell = new Group()
  scene.add(barbell)
  {
    const bar = new Mesh(new CylinderGeometry(0.06, 0.06, 3.3, 10), M('#6b3a1c'))
    bar.rotation.z = Math.PI / 2
    barbell.add(bar)
    for (const s of [-1, 1]) {
      const plateMesh = new Mesh(new CylinderGeometry(0.42, 0.42, 0.12, 18), wood)
      plateMesh.rotation.z = Math.PI / 2
      plateMesh.position.x = s * 1.05
      const hub = new Mesh(new CylinderGeometry(0.14, 0.14, 0.16, 10), woodDark)
      hub.rotation.z = Math.PI / 2
      hub.position.x = s * 1.05
      const cap = new Mesh(new CylinderGeometry(0.09, 0.09, 0.18, 8), woodDark)
      cap.rotation.z = Math.PI / 2
      cap.position.x = s * 1.62
      barbell.add(plateMesh, hub, cap)
    }
  }
  const heads = new Group()
  barbell.add(heads)
  let headsFor = null
  function buildHeads() {
    const w = benchWeight()
    if (headsFor === w?.dino) return
    headsFor = w?.dino ?? null
    heads.clear()
    if (!w) return
    for (const s of [-1, 1]) {
      const dino = buildDino(w.dino, { shadows: true })
      const head = dino.userData.dino.head
      head.removeFromParent()
      head.position.set(0, 0, 0)
      head.rotation.set(0, 0, 0)
      const holder = new Group()
      holder.add(head)
      // Size every species' head to about the same block.
      const s2 = 0.95
      holder.scale.setScalar(s2)
      holder.position.set(s * 1.34, -0.3, 0)
      holder.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2
      heads.add(holder)
    }
  }
  const barRest = new Vector3(spot.x, 1.75, spot.z - 1.38)
  barbell.position.copy(barRest)

  // --- The gold plate sign -------------------------------------------------------------------
  const sign = new Group()
  sign.position.set(plate.x, 0, plate.z)
  scene.add(sign)
  let signKey = ''
  function buildSign() {
    const next = nextWeight()
    const key = next ? `${next.name}|${S.bench.weight}` : 'max'
    if (key === signKey) return
    signKey = key
    sign.clear()
    const lines = next
      ? [
          [money(next.price), 1.5, '#7dff6a', '#0b3a10'],
          [S.bench.weight < 0 ? `Lift: ${next.name}` : `Next dino: ${next.name}`, 0.8, '#ffffff', '#10233f'],
          [`+${next.xp} XP / rep`, 0.65, '#7fd3ff', '#10233f'],
        ]
      : [['MAX WEIGHT!', 1.0, '#ffd23f', '#5a3200']]
    let y = 4.6
    for (const [text, h, color, outline] of lines) {
      const s = label(text, h, { color, outline })
      s.position.y = y
      y -= h * 0.95
      sign.add(s)
    }
    const caret = label('▼', 0.4, { color: '#ffd23f', outline: '#5a3200' })
    caret.position.y = y + 0.1
    sign.add(caret)
    sign.userData.caret = caret
  }
  buildSign()

  // Tutorial arrow (unlock the bench, then lie on it).
  const red = M('#ff3b2f', { emissive: '#6a0000', emissiveIntensity: 0.6 })
  const arrow = new Group()
  {
    const head = new Mesh(new CylinderGeometry(0, 0.8, 0.9, 4), red)
    head.rotation.x = Math.PI
    const stem = new Mesh(new CylinderGeometry(0.28, 0.28, 0.9, 4), red)
    stem.position.y = 0.85
    arrow.add(head, stem)
  }
  arrow.visible = false
  scene.add(arrow)

  // --- State ------------------------------------------------------------------------------
  let pop = 0 // bench build-in animation 0..1
  let headPop = 1 // weight swap animation
  function refreshOwned(animate = false) {
    const owned = S.bench.weight >= 0
    built.visible = owned
    barbell.visible = owned
    buildHeads()
    buildSign()
    if (animate) {
      pop = 0
      headPop = 0
    } else pop = headPop = 1
  }
  refreshOwned()

  // Lifting.
  let active = false
  let activeTime = 0
  let needExit = false
  let repT = -1 // -1 = resting at the top, else seconds into the rep
  let queued = 0
  let autoTimer = 0
  let repsInSet = 0
  let nextShout = 3
  let x2Left = 0
  let bubbleIn = rnd(...BENCH.x2Every)
  let bubbleLeft = 0
  let shake = 0
  let levelBanner = 0
  const bodyPose = { active: false, x: 0, y: 0, z: 0, rotX: 0 }

  // --- Lift HUD ---------------------------------------------------------------------------
  const ui = el('div', 'hud-lift', hud.root)
  const flash = el('div', 'flash', ui)
  const title = el('div', 'title o2', ui)
  const levelup = el('div', 'levelup', ui, '<b class="o2">STRONGER! LEVEL UP!</b><span class="o2"></span>')
  const bubble = btn('x2', ui, '<div><i>💪</i><br>X2</div>', () => startX2())
  bubble.dataset.silent = ''
  const bottom = el('div', 'bottom', ui)
  const x2bar = el('div', 'x2bar', bottom, '<b class="o2">🔥 X2 TRAINING! 🔥</b><div><i></i></div>')
  const x2fill = x2bar.querySelector('i')
  const btns = el('div', 'btns', bottom)
  btn('stop o2', btns, 'STOP', () => leave())
  const autoBtn = btn('auto o2', btns, '', () => toggleAuto())
  const lvl = el('div', 'lvl', bottom, '<i></i><b class="o2"></b><span class="o2"></span>')
  const lvlFill = lvl.querySelector('i')
  const lvlText = lvl.querySelector('b')
  const lvlCount = lvl.querySelector('span')
  function refreshUi() {
    const w = benchWeight()
    title.textContent = w ? `LIFTING: ${w.name.toUpperCase()}` : ''
    lvlText.textContent = `LEVEL ${S.bench.level}`
    lvlCount.textContent = `${short(S.bench.xp)}/${short(xpNeed())}`
    lvlFill.style.width = `${Math.min(100, (S.bench.xp / xpNeed()) * 100)}%`
    lvl.classList.toggle('x2', x2Left > 0)
    if (!S.bench.fast) autoBtn.innerHTML = `⚡ FAST LIFT<small>${money(BENCH.fastPrice)}</small>`
    else autoBtn.innerHTML = `⚡ FAST<small>x${BENCH.fastMult} SPEED</small>`
    autoBtn.classList.toggle('on', !!S.bench.fast)
  }
  function toggleAuto() {
    if (S.bench.fast) return
    if (!spend(BENCH.fastPrice)) {
      sfx.deny()
      hud.toast(`Fast Lift costs ${money(BENCH.fastPrice)}`, '#ff7a7a')
      return
    }
    S.bench.fast = true
    sfx.purchase()
    sfx.x2Start()
    hud.toast(`⚡ Fast Lift! Reps x${BENCH.fastMult} speed`, '#7dff6a')
    emit('lift', { levels: 0 })
    refreshUi()
  }

  // --- Buying on the plate ------------------------------------------------------------------
  function buyNext() {
    const next = nextWeight()
    if (!next) return
    if (!spend(next.price)) {
      sfx.deny()
      hud.toast(`Need ${money(next.price)} for ${next.name}`, '#ff7a7a')
      return
    }
    const first = S.bench.weight < 0
    S.bench.weight++
    refreshOwned(true)
    sfx.purchase()
    sfx.benchBuild()
    fx.confetti(spot.x, 2.4, spot.z, 90, 4)
    fx.ring(spot.x, 0.2, spot.z, 7, '#ffe14a', 0.7)
    fx.sparkles(spot.x, 1.5, spot.z, 24, '#ffe14a', 2.2)
    fx.shards?.(spot.x, 0.6, spot.z, ['#8a5530', '#5e3519', '#ffd23f'], 24, 0.6)
    const after = nextWeight()
    hud.toast(first ? `New dino to lift: ${next.name}! Go bench press it!` : `Now lifting ${next.name}: +${next.xp} XP/rep!`, '#ffe14a')
    if (after) setTimeout(() => sfx.toast(), 600)
    if (S.tutorial === 2) {
      S.tutorial = 3
      emit('tutorial')
    }
    emit('lift', { levels: 0 })
  }

  // --- Lifting ----------------------------------------------------------------------------
  function poseFn(buf) {
    let k = 0
    if (repT >= 0) {
      const u = Math.min(1, repT / BENCH.repTime)
      k = Math.sin(u * Math.PI)
    }
    writePose(buf, POSE_UP, POSE_DOWN, k)
  }
  function enter() {
    if (S.carry != null) {
      if (!needExit) hud.toast('Set your dino down first!', '#ffb02e')
      needExit = true
      return
    }
    active = true
    activeTime = 0
    repT = -1
    queued = 0
    repsInSet = 0
    autoTimer = 0
    nextShout = 2 + Math.floor(Math.random() * 3)
    bubbleIn = rnd(3, 6) // the first bubble comes quickly
    player.frozen = true
    resetPlayer({ x: spot.x, y: 0.05, z: spot.z }, 0)
    player.facing = 0
    bodyPose.active = true
    bodyPose.x = spot.x
    bodyPose.y = TOP + 0.16
    bodyPose.z = spot.z + 0.55
    bodyPose.rotX = -Math.PI / 2
    getAnimator()?.setOverlay(poseFn)
    camPos.copy(camera.position)
    camLook.set(spot.x, 1, spot.z)
    setCinematic(cine)
    hud.setMode('lift')
    refreshUi()
    sfx.aimIn()
    fx.sparkles(spot.x, 1.2, spot.z, 10, '#ffffff', 1.2)
  }
  function leave() {
    if (!active) return
    active = false
    bodyPose.active = false
    x2Left = 0
    hideBubble()
    x2bar.classList.remove('on')
    getAnimator()?.setOverlay(null)
    resetPlayer({ x: spot.x + 3.1, y: 0.05, z: spot.z }, Math.PI / 2)
    syncYawToPlayer()
    player.frozen = false
    needExit = true
    endCinematic(camera, 0.6)
    hud.setMode('explore')
    barbell.position.copy(barRest)
    barbell.rotation.set(0, 0, 0)
  }
  function tap() {
    if (!active) return
    if (repT < 0) repT = 0
    else queued = Math.min(2, queued + 1)
  }
  const vHand = new Vector3()
  const vA = new Vector3()
  const vB = new Vector3()
  const vMid = new Vector3()
  function handsMid(out) {
    const av = getAvatar()
    const n = av?.nodes
    if (!n?.ArmR1 || !n?.ArmL1 || !n?.ArmR2 || !n?.ArmL2) return null
    out.set(0, 0, 0)
    for (const [s, e] of [[n.ArmR1, n.ArmR2], [n.ArmL1, n.ArmL2]]) {
      s.getWorldPosition(vA)
      e.getWorldPosition(vB)
      vHand.copy(vB).sub(vA).multiplyScalar(0.95).add(vB)
      out.add(vHand)
    }
    return out.multiplyScalar(0.5)
  }
  function finishRep() {
    const w = benchWeight()
    const x2 = x2Left > 0
    const gain = w.xp * (x2 ? 2 : 1)
    repsInSet++
    S.stats.reps = (S.stats.reps ?? 0) + 1
    const levels = addLiftXp(gain)
    sfx.rep(repsInSet, x2)
    const p = barbell.position
    fx.sparkles(p.x + rnd(-1, 1), p.y + 0.3, p.z, x2 ? 14 : 8, x2 ? '#ffb02e' : '#9fe0ff', 0.8)
    if (x2) fx.glow?.({ x: p.x, y: p.y, z: p.z })
    const e = hud.pop(`+${short(gain)} XP`, rnd(0.36, 0.64), rnd(0.36, 0.5), x2 ? 'shout' : '')
    e.style.setProperty('--r', `${rnd(-8, 8).toFixed(1)}deg`)
    lvl.classList.remove('bump')
    void lvl.offsetWidth
    lvl.classList.add('bump')
    if (--nextShout <= 0) {
      nextShout = 3 + Math.floor(Math.random() * 4)
      const s = hud.pop(BENCH.shouts[Math.floor(Math.random() * BENCH.shouts.length)], rnd(0.3, 0.7), rnd(0.42, 0.55), Math.random() < 0.5 ? 'shout' : 'small')
      s.style.setProperty('--r', `${rnd(-10, 10).toFixed(1)}deg`)
      sfx.shout()
    }
    if (levels) levelUp(levels)
    refreshUi()
  }
  function levelUp(levels) {
    levelup.querySelector('span').textContent = `THROW POWER +${levels * BENCH.powerPerLevel}`
    levelup.classList.remove('go')
    flash.classList.remove('go')
    void levelup.offsetWidth
    levelup.classList.add('go')
    flash.classList.add('go')
    levelBanner = 2.2
    shake = 0.35
    sfx.levelUp()
    sfx.powerUp()
    const p = barbell.position
    fx.confetti(spot.x, 3.2, spot.z, 140, 5)
    fx.burstGlow?.(p.x, p.y, p.z, '#ffe9a0', 24, 0.6)
    fx.ring(spot.x, 0.2, spot.z, 8, '#ffe14a', 0.8)
    fx.sparkles(spot.x, 1.4, spot.z, 30, '#ffe14a', 2.5)
    hud.toast(`💪 Bench level ${S.bench.level}! Throw power +${levels * BENCH.powerPerLevel}`, '#ffe14a')
    if (S.tutorial === 3) {
      setTimeout(() => {
        if (S.tutorial !== 3) return
        S.tutorial = 4
        emit('tutorial')
        sfx.claim()
      }, 1200)
    }
  }
  function showBubble() {
    const left = Math.random() < 0.5
    bubble.style.left = `${(left ? rnd(0.16, 0.3) : rnd(0.7, 0.84)) * 100}%`
    bubble.style.top = `${rnd(0.32, 0.58) * 100}%`
    bubble.classList.add('on')
    bubbleLeft = BENCH.x2Life
    sfx.x2Appear()
  }
  function hideBubble() {
    bubble.classList.remove('on')
    bubbleLeft = 0
  }
  function startX2() {
    if (!bubbleLeft) return
    hideBubble()
    x2Left = BENCH.x2Seconds
    x2bar.classList.add('on')
    sfx.x2Start()
    const p = barbell.position
    fx.sparkles(p.x, p.y, p.z, 26, '#ffb02e', 1.6)
    fx.ring(spot.x, 0.2, spot.z, 6, '#ff9a2e', 0.6)
    hud.pop('💪 X2!', 0.5, 0.4, 'shout')
    refreshUi()
  }

  // --- Camera -----------------------------------------------------------------------------
  const camPos = new Vector3()
  const camLook = new Vector3()
  const wantPos = new Vector3()
  const wantLook = new Vector3()
  function cine(cam, dt) {
    const k = cam.aspect < 1 ? 1.75 : cam.aspect > 1.9 ? 1.2 : 1
    wantPos.set(spot.x + 1.0 * k, TOP + 2.3 * k, spot.z + 2.9 * k)
    wantLook.set(spot.x, TOP + 0.6, spot.z - 0.9)
    const r = 1 - Math.exp(-4 * dt)
    camPos.lerp(wantPos, r)
    camLook.lerp(wantLook, r)
    cam.position.copy(camPos)
    if (shake > 0) {
      cam.position.x += (Math.random() - 0.5) * shake
      cam.position.y += (Math.random() - 0.5) * shake
      shake = Math.max(0, shake - dt * 1.2)
    }
    cam.lookAt(camLook)
  }

  on('lift', refreshUi)

  return {
    // Your plot moved (world.setMyPlot already updated spot / plate in place): follow it.
    relocate() {
      root.position.set(spot.x, 0, spot.z)
      barRest.set(spot.x, 1.75, spot.z - 1.38)
      barbell.position.copy(barRest)
      sign.position.set(plate.x, 0, plate.z)
    },
    bodyPose,
    get active() {
      return active
    },
    tap,
    leave,
    // Interaction prompt on the gold plate.
    promptFor(p) {
      if (Math.hypot(p.x - plate.x, p.z - plate.z) > 1.7) return null
      const next = nextWeight()
      if (!next) return { title: 'Max weight!', sub: 'Your bench is maxed out', action: () => sfx.deny() }
      return { title: S.bench.weight < 0 ? 'Unlock dino' : 'Next dino', sub: `${next.name}  ${money(next.price)}`, action: buyNext }
    },
    update(dt, focus, busy) {
      const t = performance.now() / 1000
      // Build-in pop.
      if (pop < 1) {
        pop = Math.min(1, pop + dt / 0.7)
        built.scale.set(1, elastic(pop), 1)
        built.scale.x = built.scale.z = 0.6 + 0.4 * elastic(pop)
      }
      if (headPop < 1) {
        headPop = Math.min(1, headPop + dt / 0.6)
        heads.scale.setScalar(Math.max(0.01, elastic(headPop)))
      }
      // Sign bob.
      const caret = sign.userData.caret
      if (caret) caret.position.y = (caret.userData.y ??= caret.position.y) + Math.sin(t * 5) * 0.12
      // Tutorial arrow.
      const step = S.tutorial
      arrow.visible = !active && (step === 2 || step === 3)
      if (arrow.visible) {
        const at = step === 2 ? plate : spot
        arrow.position.set(at.x, (step === 2 ? 6.6 : 3.8) + Math.sin(t * 4) * 0.3, at.z)
        arrow.rotation.y = t * 1.5
      }

      if (!active) {
        // Step onto the bench to lie down.
        const d = Math.hypot(focus.x - spot.x, focus.z - spot.z)
        if (needExit && d > 1.9) needExit = false
        if (!busy && !needExit && S.bench.weight >= 0 && d < 1.25 && pop >= 1) enter()
        return
      }

      activeTime += dt
      // Walking away (keys or stick) leaves the bench.
      if (activeTime > 0.6 && Math.hypot(inputState.move.x, inputState.move.z) > 0.4) {
        leave()
        return
      }
      // Lifting runs by itself; taps queue extra reps on top.
      if (repT < 0) {
        autoTimer += dt
        if (autoTimer >= 1 / (BENCH.autoRate * (S.bench.fast ? BENCH.fastMult : 1))) {
          autoTimer = 0
          repT = 0
        }
      }
      if (repT >= 0) {
        repT += dt * (x2Left > 0 ? 1.25 : 1) * (S.bench.fast ? 1.4 : 1)
        if (repT >= BENCH.repTime) {
          repT = -1
          finishRep()
          if (queued > 0) {
            queued--
            repT = 0
          }
        }
      }
      // Barbell follows the hands (or a fallback arc over the chest).
      const u = repT >= 0 ? Math.sin(Math.min(1, repT / BENCH.repTime) * Math.PI) : 0
      const mid = handsMid(vMid)
      if (mid) barbell.position.lerp(mid, 1 - Math.exp(-30 * dt))
      else barbell.position.set(spot.x, TOP + 1.25 - u * 0.5, spot.z - 0.75)
      barbell.rotation.z = Math.sin(t * 7) * 0.02 * u
      // x2 bubble + training timer.
      if (x2Left > 0) {
        x2Left = Math.max(0, x2Left - dt)
        x2fill.style.width = `${(x2Left / BENCH.x2Seconds) * 100}%`
        if (x2Left === 0) {
          x2bar.classList.remove('on')
          refreshUi()
        }
      } else if (bubbleLeft > 0) {
        bubbleLeft -= dt
        if (bubbleLeft <= 0) hideBubble()
      } else {
        bubbleIn -= dt
        if (bubbleIn <= 0) {
          bubbleIn = rnd(...BENCH.x2Every)
          showBubble()
        }
      }
      if (levelBanner > 0) levelBanner -= dt
    },
  }
}
