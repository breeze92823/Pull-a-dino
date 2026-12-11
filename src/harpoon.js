// The harpoon model (per harpoon type) and its flight trail ribbon.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  NormalBlending,
  OctahedronGeometry,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import { HARPOONS } from './config.js'

const mats = new Map()
function mat(color, emissive = 0) {
  const key = color + emissive
  if (!mats.has(key)) mats.set(key, new MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2, emissive: emissive ? color : '#000000', emissiveIntensity: emissive, flatShading: true }))
  return mats.get(key)
}
function part(g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new Mesh(geo, m)
  o.position.set(x, y, z)
  o.rotation.set(rx, ry, rz)
  g.add(o)
  return o
}
const HALF = Math.PI / 2
// A cone pointing +Z (or back along -Z with back = true).
function spike(g, r, len, m, x, y, z, flat = 1, back = false) {
  const o = part(g, new ConeGeometry(r, len, 4), m, x, y, z, back ? -HALF : HALF)
  o.scale.set(1, 1, flat)
  return o
}

// Tip shapes (the head starts at z ~1.45).
const TIPS = {
  barbed(g, m) {
    spike(g, 0.2, 0.75, m, 0, 0, 1.8, 0.45)
    for (const s of [-1, 1]) part(g, new ConeGeometry(0.07, 0.4, 4), m, s * 0.15, 0, 1.45, -HALF, 0, s * 0.5)
  },
  leaf(g, m) {
    spike(g, 0.26, 0.95, m, 0, 0, 1.92, 0.32)
    spike(g, 0.26, 0.22, m, 0, 0, 1.36, 0.32, true)
  },
  hook(g, m) {
    spike(g, 0.18, 0.8, m, 0, 0, 1.85, 0.45)
    part(g, new ConeGeometry(0.09, 0.55, 4), m, 0.2, 0, 1.4, -HALF, 0, 0.7)
  },
  star(g, m) {
    spike(g, 0.2, 0.9, m, 0, 0, 1.9, 0.6)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const o = part(g, new ConeGeometry(0.07, 0.45, 4), m, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 1.55)
      o.rotation.set(0, 0, a - HALF)
    }
  },
  crystal(g, m) {
    const c = part(g, new OctahedronGeometry(0.3, 0), m, 0, 0, 1.95)
    c.scale.set(0.7, 0.7, 1.9)
    for (const s of [-1, 1]) {
      const sm = part(g, new OctahedronGeometry(0.13, 0), m, s * 0.2, 0, 1.6)
      sm.scale.set(0.7, 0.7, 1.8)
      sm.rotation.y = s * 0.4
    }
  },
  bolt(g, m) {
    const seg = new BoxGeometry(0.09, 0.09, 0.42)
    part(g, seg, m, 0.08, 0, 1.6, 0, 0.55)
    part(g, seg, m, 0.02, 0, 1.9, 0, -0.75)
    part(g, seg, m, 0.06, 0, 2.18, 0, 0.55)
    spike(g, 0.13, 0.45, m, 0.14, 0, 2.45, 0.6)
  },
  blade(g, m) {
    part(g, new CylinderGeometry(0.17, 0.17, 0.05, 10), mat('#ffd23f'), 0, 0, 1.42, HALF)
    part(g, new BoxGeometry(0.05, 0.2, 1.1), m, 0, 0.03, 2.0)
    const t = spike(g, 0.12, 0.38, m, 0, 0.03, 2.74, 0.3)
    t.rotation.z = HALF
  },
  trident(g, m) {
    part(g, new BoxGeometry(0.62, 0.08, 0.08), m, 0, 0, 1.5)
    spike(g, 0.13, 0.85, m, 0, 0, 1.95, 0.5)
    for (const s of [-1, 1]) {
      part(g, new CylinderGeometry(0.035, 0.035, 0.35, 5), m, s * 0.28, 0, 1.68, HALF)
      spike(g, 0.1, 0.42, m, s * 0.28, 0, 2.03, 0.5)
    }
  },
  bident(g, m) {
    part(g, new BoxGeometry(0.4, 0.08, 0.08), m, 0, 0, 1.5)
    for (const s of [-1, 1]) {
      const p = part(g, new CylinderGeometry(0.035, 0.045, 0.6, 5), m, s * 0.24, 0, 1.78, HALF, 0, 0)
      p.rotation.set(HALF, 0, 0)
      p.rotation.y = s * 0.3
      const t = spike(g, 0.1, 0.48, m, s * 0.33, 0, 2.25, 0.5)
      t.rotation.y = s * 0.3
    }
    part(g, new SphereGeometry(0.1, 8, 6), mat('#e8d8ff', 0.8), 0, 0, 1.5)
  },
  // A round spiral drill bit.
  drill(g, m) {
    part(g, new ConeGeometry(0.22, 1.0, 8), m, 0, 0, 1.95, HALF)
    for (let i = 0; i < 3; i++) {
      const r = 0.19 - i * 0.055
      const o = part(g, new TorusGeometry(r, 0.03, 4, 10), m, 0, 0, 1.6 + i * 0.27)
      o.rotation.set(0.25, 0.25 * (i % 2 ? 1 : -1), 0)
    }
  },
  // A spear point with a half-moon axe blade on one side.
  axe(g, m) {
    spike(g, 0.15, 0.7, m, 0, 0, 1.85, 0.45)
    part(g, new BoxGeometry(0.08, 0.06, 0.12), m, 0.1, 0, 1.55)
    const b = part(g, new CylinderGeometry(0.32, 0.32, 0.05, 10, 1, false, 0, Math.PI), m, 0.16, 0, 1.55, 0, 0, HALF)
    b.rotation.set(HALF, 0, -HALF)
  },
  // A curved scythe blade sweeping back from the top.
  scythe(g, m) {
    spike(g, 0.1, 0.45, m, 0, 0, 1.68, 0.45)
    for (let i = 0; i < 6; i++) {
      const a = i * 0.32
      part(g, new BoxGeometry(0.17 - i * 0.015, 0.04, 0.22), m, 0.05 + Math.sin(a) * 0.45, 0, 1.5 + Math.cos(a) * 0.3, 0, a + HALF * 0.4)
    }
  },
  // A broad flat arrowhead with swept-back barbs.
  arrow(g, m) {
    spike(g, 0.32, 0.8, m, 0, 0, 1.9, 0.18)
    for (const s of [-1, 1]) part(g, new BoxGeometry(0.06, 0.04, 0.38), m, s * 0.22, 0, 1.45, 0, s * 0.55)
  },
}
// Decorations just below the head.
const DECOS = {
  vines(g, m) {
    for (let i = 0; i < 4; i++) {
      const leaf = part(g, new BoxGeometry(0.2, 0.03, 0.12), m, 0, 0, 0.2 + i * 0.35, 0, 0, i * 1.6)
      leaf.position.x = Math.cos(i * 1.6) * 0.09
      leaf.position.y = Math.sin(i * 1.6) * 0.09
    }
  },
  gem(g, m) {
    const c = part(g, new OctahedronGeometry(0.15, 0), m, 0, 0, 1.3)
    c.scale.set(1, 1, 1.3)
  },
  spikeball(g, m) {
    part(g, new IcosahedronGeometry(0.2, 0), mat('#4a4048'), 0, 0, 1.25)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const o = part(g, new ConeGeometry(0.05, 0.18, 4), m, Math.cos(a) * 0.22, Math.sin(a) * 0.22, 1.25)
      o.rotation.z = a - HALF
    }
  },
  ring(g, m) {
    part(g, new TorusGeometry(0.24, 0.035, 6, 18), m, 0, 0, 1.3)
  },
  sun(g, m) {
    part(g, new TorusGeometry(0.2, 0.04, 6, 16), m, 0, 0, 1.3)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const o = part(g, new ConeGeometry(0.05, 0.2, 4), m, Math.cos(a) * 0.32, Math.sin(a) * 0.32, 1.3)
      o.rotation.z = a - HALF
    }
  },
  wings(g, m) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const f = part(g, new BoxGeometry(0.5 - i * 0.1, 0.03, 0.13), m, s * (0.28 - i * 0.03), 0.05, 1.0 + i * 0.13)
        f.rotation.y = s * (0.5 + i * 0.12)
      }
    }
  },
  horns(g, m) {
    for (const s of [-1, 1]) {
      const h = part(g, new ConeGeometry(0.07, 0.45, 5), m, s * 0.2, 0.05, 1.15)
      h.rotation.set(-HALF * 1.3, 0, s * 0.9)
      const t = part(g, new ConeGeometry(0.045, 0.25, 5), m, s * 0.36, 0.05, 0.98)
      t.rotation.set(-HALF * 1.7, 0, s * 0.4)
    }
  },
  halo(g, m) {
    part(g, new TorusGeometry(0.26, 0.03, 6, 20), m, 0, 0.36, 1.2, HALF)
  },
  flame(g, m) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      spike(g, 0.07, 0.4 + (i % 2) * 0.15, m, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 1.05, 1, true)
    }
  },
  orbs(g, m) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      part(g, new SphereGeometry(0.075, 8, 6), m, Math.cos(a) * 0.26, Math.sin(a) * 0.26, 1.25)
    }
    part(g, new TorusGeometry(0.26, 0.012, 4, 20), m, 0, 0, 1.25)
  },
}

// Points +Z, origin at the grip. Length ~2.7 m (to ~2.8 m for the long tips).
export function buildHarpoon(id = HARPOONS[0].id) {
  const h = HARPOONS.find((x) => x.id === id) ?? HARPOONS[0]
  const g = new Group()
  part(g, new CylinderGeometry(0.055, 0.065, 2.4, 6), mat(h.shaft), 0, 0, 0.25, HALF)
  for (const z of [-0.25, 0.05, 0.35, 1.15]) part(g, new CylinderGeometry(0.08, 0.08, 0.1, 6), mat(h.wrap), 0, 0, z, HALF)
  const glow = h.tier >= 6 ? Math.min(0.85, 0.15 + h.tier * 0.02) : 0
  const tipMat = mat(h.tip, glow)
  ;(TIPS[h.style] ?? TIPS.barbed)(g, tipMat)
  if (h.deco) DECOS[h.deco]?.(g, mat(h.wrap, h.deco === 'vines' ? 0 : Math.max(glow, 0.35)))
  part(g, new TorusGeometry(0.13, 0.035, 5, 10), mat(h.wrap), 0, 0, -0.98)
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  return g
}

// --- Card thumbnails (transparent PNG data URLs, cached) ---------------------------------
let thumbRenderer = null
let thumbScene = null
let thumbCamera = null
let thumbTarget = null
const thumbs = new Map()
const THUMB = 192
export function setHarpoonThumbRenderer(r) {
  thumbRenderer = r
}
export function harpoonThumb(id) {
  if (thumbs.has(id)) return thumbs.get(id)
  if (!thumbRenderer) return ''
  if (!thumbScene) {
    thumbScene = new Scene()
    thumbScene.add(new HemisphereLight('#ffffff', '#806040', 1.7))
    const sun = new DirectionalLight('#ffffff', 2.4)
    sun.position.set(2, 4, 6)
    thumbScene.add(sun)
    thumbCamera = new PerspectiveCamera(30, 1, 0.1, 50)
    thumbCamera.position.set(0, 0, 7.2)
    thumbCamera.lookAt(0, 0, 0)
    thumbTarget = new WebGLRenderTarget(THUMB, THUMB)
    thumbTarget.texture.colorSpace = SRGBColorSpace
  }
  // Diagonal, tip to the upper right, like a weapon card.
  const h = buildHarpoon(id)
  h.position.z = -0.8
  const mid = new Group()
  mid.rotation.set(0.35, HALF, 0)
  mid.add(h)
  const outer = new Group()
  outer.rotation.z = 0.72
  outer.add(mid)
  thumbScene.add(outer)
  const prev = thumbRenderer.getRenderTarget()
  thumbRenderer.setRenderTarget(thumbTarget)
  thumbRenderer.setClearColor(0x000000, 0)
  thumbRenderer.clear()
  thumbRenderer.render(thumbScene, thumbCamera)
  const px = new Uint8Array(THUMB * THUMB * 4)
  thumbRenderer.readRenderTargetPixels(thumbTarget, 0, 0, THUMB, THUMB, px)
  thumbRenderer.setRenderTarget(prev)
  thumbScene.remove(outer)
  outer.traverse((o) => o.isMesh && o.geometry.dispose())
  const c = document.createElement('canvas')
  c.width = c.height = THUMB
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(THUMB, THUMB)
  for (let y = 0; y < THUMB; y++) img.data.set(px.subarray((THUMB - 1 - y) * THUMB * 4, (THUMB - y) * THUMB * 4), y * THUMB * 4)
  ctx.putImageData(img, 0, 0)
  const url = c.toDataURL()
  thumbs.set(id, url)
  return url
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
  const outer = new Ribbon(n, 1.05, NormalBlending, 0.85, 1)
  const core = new Ribbon(n, 0.36, AdditiveBlending, 1, 1.6)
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
