// The pull reveal. Given the rolled dino and the step ladder (roll.js), it plays:
//   odds headline climbing step by step ("CHANCE 1 in 3" -> "SUPER LUCKY! 1 in 61" ...),
//   a gift box (or an egg) pushing out of the ground and growing, name blanks
//   filling in, "ANOTHER ONE?!" upgrades, the box bursting into a black
//   silhouette, then the dino in colour with confetti and its card.
// Time runs on the game loop (update(dt)), so a hidden tab pauses it cleanly.
import './reveal.css'
import { AdditiveBlending, BoxGeometry, CanvasTexture, Group, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, Sprite, SpriteMaterial, Vector3 } from 'three'
import { LUCK_LABELS, RARITIES } from './config.js'
import { comma, incomeOf, money, rarityOf, zoneDef } from './state.js'
import { animateDino, buildDino, roar, setSilhouette } from './dinos.js'
import { labelFor, letterMask } from './roll.js'
import { sfx } from './audio/index.js'

function paintRays(n = 18) {
  const s = 256
  const c = document.createElement('canvas')
  c.width = c.height = s
  const x = c.getContext('2d')
  x.translate(s / 2, s / 2)
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2
    const a1 = a0 + (Math.PI / n) * 0.9
    const g = x.createRadialGradient(0, 0, 0, 0, 0, s / 2)
    g.addColorStop(0, 'rgba(255,255,255,0.95)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.beginPath()
    x.moveTo(0, 0)
    x.arc(0, 0, s / 2, a0, a1)
    x.closePath()
    x.fill()
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, s * 0.22)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(-s / 2, -s / 2, s, s)
  return c
}

function el(tag, cls, parent) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  parent?.appendChild(e)
  return e
}
const tierOf = (odds, zoneId) => LUCK_LABELS.indexOf(labelFor(odds, zoneId))
const rarityIndex = (def) => RARITIES.indexOf(rarityOf(def))

export function createReveal(scene, fx) {
  // --- 3D props ---
  const boxMat = new MeshStandardMaterial({ color: '#16b2d6', emissive: '#16b2d6', emissiveIntensity: 0.1, roughness: 0.45, flatShading: true })
  const ribbonMat = new MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb000', emissiveIntensity: 0.15, roughness: 0.4, flatShading: true })
  const box = new Group()
  const inner = new Group()
  box.add(inner)
  const add = (g, m, x, y, z, rx = 0, rz = 0) => {
    const mesh = new Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, 0, rz)
    mesh.castShadow = true
    inner.add(mesh)
    return mesh
  }
  add(new BoxGeometry(2, 2, 2), boxMat, 0, 1, 0)
  add(new BoxGeometry(2.04, 2.04, 0.45), ribbonMat, 0, 1, 0)
  add(new BoxGeometry(0.45, 2.04, 2.04), ribbonMat, 0, 1, 0)
  add(new BoxGeometry(2.35, 0.55, 2.35), boxMat, 0, 2.2, 0)
  add(new BoxGeometry(2.39, 0.58, 0.48), ribbonMat, 0, 2.2, 0)
  add(new BoxGeometry(0.48, 0.58, 2.39), ribbonMat, 0, 2.2, 0)
  add(new BoxGeometry(0.9, 0.55, 0.35), ribbonMat, -0.42, 2.75, 0, 0, 0.6)
  add(new BoxGeometry(0.9, 0.55, 0.35), ribbonMat, 0.42, 2.75, 0, 0, -0.6)
  box.visible = false
  scene.add(box)
  // Egg (eggs from the egg stand hatch through the same reveal).
  const eggMat = new MeshStandardMaterial({ color: '#c8703f', emissive: '#c8703f', emissiveIntensity: 0.1, roughness: 0.35 })
  const egg = new Group()
  const eggMesh = new Mesh(new SphereGeometry(1.1, 22, 16), eggMat)
  eggMesh.scale.set(1, 1.35, 1)
  eggMesh.position.y = 1.45
  eggMesh.castShadow = true
  egg.add(eggMesh)
  const spotMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 })
  for (let i = 0; i < 7; i++) {
    const s = new Mesh(new SphereGeometry(0.22, 8, 6), spotMat)
    const a = i * 2.4
    s.position.set(Math.cos(a) * 0.98, 1.45 + Math.sin(i * 1.7) * 0.9, Math.sin(a) * 0.98)
    s.scale.set(1, 1, 0.4)
    s.lookAt(0, s.position.y, 0)
    egg.add(s)
  }
  egg.visible = false
  scene.add(egg)
  const rayTex = new CanvasTexture(paintRays())
  rayTex.colorSpace = SRGBColorSpace
  const rays = new Sprite(new SpriteMaterial({ map: rayTex, color: '#ffe9a0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  rays.renderOrder = 1
  scene.add(rays)

  // --- DOM ---
  const root = el('div', 'rv-root')
  const top = el('div', 'rv-top', root)
  const lblWrap = el('div', 'rv-w', top)
  const lbl = el('div', 'rv-label', lblWrap)
  const oddsWrap = el('div', 'rv-w', top)
  const odds = el('div', 'rv-odds', oddsWrap)
  const anotherEl = el('div', 'rv-another', root)
  const anotherTxt = el('span', '', anotherEl)
  const letters = el('div', 'rv-letters', root)
  const card = el('div', 'rv-card', root)
  const cRarity = el('div', 'rv-rarity', card)
  const cName = el('div', 'rv-name', card)
  const cIncome = el('div', 'rv-income', card)
  const cCount = el('div', 'rv-count', card)
  const cNew = el('div', 'rv-new', card)
  cNew.textContent = 'NEW!'
  const cCont = el('div', 'rv-cont', root)
  cCont.textContent = matchMedia('(pointer: coarse)').matches ? 'Tap to continue' : 'Click to continue'
  document.body.appendChild(root)
  const setText = (e, t) => {
    e.textContent = t
    e.dataset.text = t
  }
  function pop(e) {
    e.classList.remove('pop')
    void e.offsetWidth
    e.classList.add('pop')
  }

  // --- State ---
  let clock = 0
  const waits = []
  const wait = (s) => new Promise((r) => waits.push({ at: clock + s, r }))
  let active = false
  let continueFn = null
  const at = new Vector3()
  let focusH = 2.5
  let boxScale = 0
  let boxTarget = 0
  let boxVel = 0
  let boxRise = 0 // 0 under ground .. 1 up
  let shake = 0
  let raysOn = 0
  let dino = null
  let dinoRise = 1
  let prop = box // box or egg
  const camOff = new Vector3()

  function showLetters(name, f) {
    const mask = letterMask(name, f)
    const prev = letters.children.length
    if (prev !== mask.length) {
      letters.innerHTML = ''
      for (const ch of mask) {
        const s = el('span', ch === ' ' ? 'gap' : 'slot', letters)
        s.textContent = ch === '_' || ch === ' ' ? '' : ch
      }
    } else {
      let n = 0
      mask.forEach((ch, i) => {
        const s = letters.children[i]
        const want = ch === '_' || ch === ' ' ? '' : ch
        if (s.textContent !== want) {
          s.textContent = want
          s.classList.remove('pop')
          void s.offsetWidth
          s.classList.add('pop')
          sfx.letter(n++)
        }
      })
    }
    letters.classList.add('on')
  }

  async function play(o) {
    const { def, steps, mode = 'box', count = 1, first = false } = o
    active = true
    at.copy(o.at)
    clock = 0
    root.className = 'rv-root on'
    card.classList.remove('on')
    cNew.classList.remove('on')
    cCont.classList.remove('on')
    anotherEl.classList.remove('on')
    letters.classList.remove('on')
    letters.innerHTML = ''
    top.classList.remove('on')
    prop = mode === 'egg' ? egg : box
    if (mode === 'egg') {
      eggMat.color.set(o.eggColor ?? '#c8703f')
      eggMat.emissive.set(o.eggColor ?? '#c8703f')
    }
    boxMat.color.set('#16b2d6')
    boxMat.emissive.set('#16b2d6')
    boxMat.emissiveIntensity = eggMat.emissiveIntensity = 0.1
    prop.position.copy(at)
    prop.visible = mode === 'egg'
    boxRise = mode === 'egg' ? 1 : 0
    boxScale = boxTarget = mode === 'egg' ? 1 : 0
    focusH = 3
    raysOn = 0
    let tier = -1
    let boxed = mode === 'egg'
    let boxSteps = 0
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i]
      const L = labelFor(st.odds, def.zone)
      const t = tierOf(st.odds, def.zone)
      top.classList.add('on')
      setText(lbl, L.text)
      setText(odds, `1 in ${comma(st.odds)}`)
      top.style.setProperty('--c1', L.colors[0])
      top.style.setProperty('--c2', L.colors[1])
      top.dataset.tier = t
      pop(oddsWrap)
      if (t !== tier) pop(lblWrap)
      if (st.another) {
        anotherEl.classList.remove('on')
        void anotherEl.offsetWidth
        anotherEl.classList.add('on')
        setText(anotherTxt, 'ANOTHER ONE?!')
        sfx.another()
      }
      if (t > tier && tier >= 0) {
        sfx.tierUp(t)
        fx.ring(at.x, at.y + 0.2, at.z, 10 + t * 4, L.colors[1], 0.8)
        fx.burstGlow(at.x, at.y + 2, at.z, L.colors[0], 10 + t * 4, 0.5)
        shake = Math.max(shake, 0.25 + t * 0.1)
      } else sfx.revealTick(i, t)
      tier = t
      if (st.box || mode === 'egg') {
        if (!boxed) {
          boxed = true
          box.visible = true
          boxRise = 0
          boxTarget = 1
          sfx.boxRise()
          fx.impact(at.x, at.y, at.z, { power: 0.6 })
        } else {
          boxSteps++
          boxTarget = Math.min(2.2, 1 + boxSteps * 0.2)
          boxVel += 3
          sfx.boxShake(0.6 + t * 0.2)
          if (mode === 'egg') sfx.hatchCrack()
        }
        raysOn = Math.min(1, 0.35 + t * 0.2)
        rays.material.color.set(L.colors[1])
        const glowK = 0.1 + t * 0.32
        boxMat.emissiveIntensity = eggMat.emissiveIntensity = glowK
        if (t >= 3) {
          boxMat.color.set('#2ff5ff')
          boxMat.emissive.set('#20e8ff')
        }
        focusH = 2.8 * boxTarget + 0.5
      }
      fx.sparkles(at.x, at.y + 1.5, at.z, 6 + t * 4, L.colors[0], 2.5)
      if (st.letters >= 0) showLetters(def.name, st.letters)
      const dur = st.final ? 0.9 : 0.62 + Math.min(0.55, Math.log10(st.odds) * 0.09) + (st.another ? 0.25 : 0)
      await wait(dur)
    }

    // Box bursts -> silhouette, or the dino pops out of the mud.
    const big = def.odds >= 1000
    dino = buildDino(def)
    const h = dino.userData.dino.height
    dino.position.copy(at)
    dino.rotation.y = 0.6
    if (boxed) {
      sfx.boxShake(1.4)
      shake = 0.7
      await wait(0.45)
      prop.visible = false
      boxTarget = boxScale = 0
      const cols = mode === 'egg' ? [eggMat.color.getStyle(), '#ffffff'] : ['#16b2d6', '#ffd21f', '#2ff5ff']
      fx.shards(at.x, at.y + 1.5, at.z, cols, 34, 1.1)
      fx.burstGlow(at.x, at.y + 2, at.z, '#ffffff', 16, 0.45)
      fx.ring(at.x, at.y + 0.3, at.z, 16, '#ffffff', 0.7)
      sfx.boxBurst()
      scene.add(dino)
      dinoRise = big ? 0 : 0.6
      if (big) {
        setSilhouette(dino, true)
        sfx.riser(1.1)
        focusH = h
        await wait(1.25)
      }
    } else {
      scene.add(dino)
      dinoRise = 0
      sfx.popOut()
      fx.impact(at.x, at.y, at.z, { power: 0.5 })
      focusH = h
      await wait(0.35)
    }
    // Colour!
    setSilhouette(dino, false)
    focusH = h
    const r = rarityOf(def)
    const ri = rarityIndex(def)
    raysOn = ri >= 2 ? 1 : 0.4
    rays.material.color.set(r.glow)
    if (ri >= 2) {
      fx.confetti(at.x, at.y + h * 0.6, at.z, 80 + ri * 30)
      sfx.confetti()
    }
    fx.sparkles(at.x, at.y + h * 0.5, at.z, 30, r.glow, h)
    fx.burstGlow(at.x, at.y + h * 0.5, at.z, r.glow, h * 4, 0.6)
    sfx.fanfare(ri)
    setTimeout(() => {
      if (dino) roar(dino)
      sfx.roar(dino?.userData.dino.height / 3 || 1)
    }, 350)
    if (!big || steps.length < 2) {
      setText(lbl, labelFor(def.odds, def.zone).text)
      setText(odds, `1 in ${comma(def.odds)}`)
    }
    letters.classList.remove('on')
    anotherEl.classList.remove('on')
    setText(cRarity, `${r.name} • ${zoneDef(def.zone).title.toUpperCase()}`)
    cRarity.style.color = r.color
    setText(cName, def.name)
    setText(cIncome, `${money(incomeOf(def))}/s`)
    setText(cCount, count > 1 ? `x${count} IN YOUR COLLECTION` : 'FIRST ONE IN YOUR COLLECTION')
    card.classList.add('on')
    root.dataset.rarity = r.id
    if (first) setTimeout(() => cNew.classList.add('on'), 250)
    await wait(0.8)
    cCont.classList.add('on')
    await new Promise((res) => {
      continueFn = res
      if (o.auto) wait(1.6).then(res)
    })
    continueFn = null
    // Out.
    root.className = 'rv-root'
    raysOn = 0
    if (dino) {
      fx.sparkles(dino.position.x, dino.position.y + h * 0.5, dino.position.z, 20, '#ffffff', h)
      scene.remove(dino)
      dino = null
    }
    box.visible = egg.visible = false
    active = false
  }

  return {
    play,
    get active() {
      return active
    },
    // A tap / click / Space while the card is up.
    tryContinue() {
      if (continueFn) {
        const f = continueFn
        continueFn = null
        f()
        return true
      }
      return false
    },
    // Where the camera should be during the reveal.
    cameraPose(pos, look, aspect = 1.6) {
      const h = Math.max(2.5, focusH)
      const k = aspect < 1 ? 1.75 : 1 // portrait sees less sideways: back off
      camOff.set(0, (1.2 + h * 0.5) * (aspect < 1 ? 1.25 : 1), (4.8 + h * 1.15) * k)
      pos.copy(at).add(camOff)
      look.set(at.x, at.y + h * 0.5, at.z)
      if (shake > 0) {
        pos.x += (Math.random() - 0.5) * shake * 0.6
        pos.y += (Math.random() - 0.5) * shake * 0.6
      }
    },
    update(dt) {
      clock += dt
      for (let i = waits.length - 1; i >= 0; i--) {
        if (clock >= waits[i].at) {
          const w = waits.splice(i, 1)[0]
          w.r()
        }
      }
      shake = Math.max(0, shake - dt * 1.2)
      // Spring the box scale toward its target (a bouncy pop each step).
      boxVel += (boxTarget - boxScale) * 140 * dt
      boxVel *= Math.exp(-9 * dt)
      boxScale += boxVel * dt
      boxRise = Math.min(1, boxRise + dt * 2.2)
      if (prop.visible) {
        const s = Math.max(0.001, boxScale)
        prop.scale.setScalar(prop === egg ? 1 + (s - 1) * 0.5 : s)
        prop.position.set(at.x, at.y - (1 - boxRise) * 2.6 * s, at.z)
        const j = 0.04 + shake * 0.25
        prop.rotation.set((Math.random() - 0.5) * j, Math.sin(clock * 1.5) * 0.3, (Math.random() - 0.5) * j)
      }
      const rayK = raysOn
      rays.material.opacity += (rayK * 0.85 - rays.material.opacity) * (1 - Math.exp(-5 * dt))
      rays.visible = rays.material.opacity > 0.01
      if (rays.visible) {
        const size = Math.max(6, focusH * 3.4)
        rays.scale.set(size, size, 1)
        rays.position.set(at.x, at.y + focusH * 0.5, at.z - 1.5)
        rays.material.rotation += dt * 0.5
      }
      if (dino) {
        dinoRise = Math.min(1, dinoRise + dt * 1.6)
        const k = 1 - Math.pow(1 - dinoRise, 3)
        dino.position.y = at.y - (1 - k) * dino.userData.dino.height
        animateDino(dino, dt)
      }
    },
  }
}
