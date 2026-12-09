// The harpoon model (per harpoon type) and its flight trail ribbon.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  MeshStandardMaterial,
  NormalBlending,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three'
import { HARPOONS } from './config.js'

const mats = new Map()
function mat(color, emissive = 0) {
  const key = color + emissive
  if (!mats.has(key)) mats.set(key, new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, emissive: emissive ? color : '#000000', emissiveIntensity: emissive, flatShading: true }))
  return mats.get(key)
}

// Points +Z, origin at the grip. Length ~2.7 m.
export function buildHarpoon(id = 'wood') {
  const h = HARPOONS.find((x) => x.id === id) ?? HARPOONS[0]
  const tier = HARPOONS.indexOf(h)
  const g = new Group()
  const shaft = new Mesh(new CylinderGeometry(0.055, 0.065, 2.4, 6), mat(h.shaft))
  shaft.rotation.x = Math.PI / 2
  shaft.position.z = 0.25
  g.add(shaft)
  for (const z of [-0.25, 0.05, 0.35]) {
    const wrap = new Mesh(new CylinderGeometry(0.08, 0.08, 0.1, 6), mat('#3b2414'))
    wrap.rotation.x = Math.PI / 2
    wrap.position.z = z
    g.add(wrap)
  }
  const glow = tier >= 3 ? 0.6 : 0
  const tip = new Mesh(new ConeGeometry(0.2, 0.75, 4), mat(h.tip, glow))
  tip.rotation.x = Math.PI / 2
  tip.scale.set(1, 1, 0.45)
  tip.position.z = 1.8
  g.add(tip)
  for (const s of [-1, 1]) {
    const barb = new Mesh(new ConeGeometry(0.07, 0.4, 4), mat(h.tip, glow))
    barb.rotation.set(-Math.PI / 2, 0, s * 0.5)
    barb.position.set(s * 0.15, 0, 1.45)
    g.add(barb)
  }
  const ring = new Mesh(new TorusGeometry(0.13, 0.035, 5, 10), mat('#6b4a2e'))
  ring.position.z = -0.98
  g.add(ring)
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  return g
}

// --- Trail ribbon ---------------------------------------------------------------------
const VERT = /* glsl */ `
  attribute float fade;
  attribute vec3 tint;
  varying float vFade;
  varying vec3 vTint;
  void main() {
    vFade = fade;
    vTint = tint;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const FRAG = /* glsl */ `
  uniform float opacity;
  uniform float boost;
  varying float vFade;
  varying vec3 vTint;
  void main() { gl_FragColor = vec4(vTint * boost, vFade * opacity); }`

const UP = new Vector3(0, 1, 0)
class Ribbon {
  constructor(n, width, blending, opacity, boost) {
    this.n = n
    this.width = width
    const g = new BufferGeometry()
    this.pos = new Float32Array(n * 2 * 3)
    this.fade = new Float32Array(n * 2)
    this.tint = new Float32Array(n * 2 * 3)
    const idx = []
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    g.setIndex(idx)
    for (const [name, arr, k] of [['position', this.pos, 3], ['fade', this.fade, 1], ['tint', this.tint, 3]]) {
      const at = new BufferAttribute(arr, k)
      at.setUsage(DynamicDrawUsage)
      g.setAttribute(name, at)
    }
    this.geo = g
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({ uniforms: { opacity: { value: opacity }, boost: { value: boost } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: DoubleSide, blending }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3
  }
}

const side = new Vector3()
const dir = new Vector3()
const c = new Color()
export function createTrail(scene, n = 90) {
  const outer = new Ribbon(n, 1.5, NormalBlending, 0.85, 1)
  const core = new Ribbon(n, 0.5, AdditiveBlending, 1, 1.6)
  scene.add(outer.mesh, core.mesh)
  const pts = Array.from({ length: n }, () => new Vector3())
  let count = 0
  let fadeOut = 0
  let colors = ['#ffffff', '#ffe066']
  let widthK = 1
  function rebuild(alpha) {
    for (const r of [outer, core]) {
      for (let i = 0; i < n; i++) {
        const live = i < count
        const last = Math.max(0, count - 1)
        const p = pts[Math.min(i, last)]
        dir.subVectors(pts[Math.min(i + 1, last)], pts[Math.max(Math.min(i, last) - 1, 0)])
        if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1)
        side.crossVectors(dir, UP).normalize()
        const age = count > 1 ? i / (count - 1) : 1 // 0 = oldest, 1 = newest
        const w = r.width * widthK * (0.15 + 0.85 * age)
        r.pos.set([p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w], i * 6)
        const f = live ? Math.pow(age, 1.2) * alpha : 0
        r.fade[i * 2] = r.fade[i * 2 + 1] = f
        if (r === core) c.set(colors[0])
        else if (colors[1] === 'rainbow') c.setHSL((i / n + performance.now() * 0.0003) % 1, 0.9, 0.6)
        else c.set(colors[1])
        r.tint.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6)
      }
      for (const k of ['position', 'fade', 'tint']) r.geo.attributes[k].needsUpdate = true
    }
  }
  const api = {
    start(p, trailColors, width = 1) {
      colors = trailColors
      widthK = width
      count = 0
      fadeOut = 0
      api.push(p, true)
    },
    push(p, force = false) {
      if (!force && count > 0 && pts[count - 1].distanceToSquared(p) < 0.25) return
      if (count === n) {
        const first = pts.shift()
        pts.push(first)
        count--
      }
      pts[count++].copy(p)
    },
    stop() {
      fadeOut = 1
    },
    clear() {
      count = 0
      rebuild(0)
    },
    update(dt) {
      if (count === 0) return
      let alpha = 1
      if (fadeOut > 0) {
        fadeOut = Math.max(0, fadeOut - dt * 0.7)
        alpha = fadeOut
        if (fadeOut === 0) count = 0
      }
      rebuild(alpha)
    },
  }
  return api
}
