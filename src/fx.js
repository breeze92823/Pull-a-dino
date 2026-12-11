// Particle effects, all pooled and preallocated (no per-frame allocation):
//  - sprite systems (THREE.Points with a size/alpha/colour shader): dust, glow, sparkle, clover
//  - chunks: instanced cubes that tumble, bounce and settle (mud, box shards)
//  - confetti: instanced flutters
//  - rings: expanding shockwave discs
// `quality` (graphics preset particles, 0..1) scales every count.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  Points,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { paintSoftDot, paintSparkle } from './textures.js'

const rnd = (a, b) => a + Math.random() * (b - a)
const col = new Color()

function paintClover(size = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')
  const m = size / 2
  const r = size * 0.17
  x.translate(m, m)
  for (let i = 0; i < 4; i++) {
    x.save()
    x.rotate((i * Math.PI) / 2 + Math.PI / 4)
    x.fillStyle = '#5a3a00'
    x.beginPath()
    x.arc(-r * 0.62, -r * 1.2, r + 3, 0, Math.PI * 2)
    x.arc(r * 0.62, -r * 1.2, r + 3, 0, Math.PI * 2)
    x.fill()
    x.restore()
  }
  for (let i = 0; i < 4; i++) {
    x.save()
    x.rotate((i * Math.PI) / 2 + Math.PI / 4)
    const g = x.createRadialGradient(0, -r * 1.3, 1, 0, -r * 1.2, r * 1.8)
    g.addColorStop(0, '#fff6a0')
    g.addColorStop(1, '#ffb800')
    x.fillStyle = g
    x.beginPath()
    x.arc(-r * 0.62, -r * 1.2, r, 0, Math.PI * 2)
    x.arc(r * 0.62, -r * 1.2, r, 0, Math.PI * 2)
    x.fill()
    x.restore()
  }
  return c
}

const VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 tint;
  varying float vAlpha;
  varying vec3 vTint;
  uniform float scale;
  void main() {
    vAlpha = alpha;
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * scale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`
const FRAG = /* glsl */ `
  uniform sampler2D map;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vec4 t = texture2D(map, gl_PointCoord);
    gl_FragColor = vec4(t.rgb * vTint, t.a * vAlpha);
    if (gl_FragColor.a < 0.01) discard;
  }`

// One pooled sprite system.
class Sprites {
  constructor(scene, canvas, count, blending, tintTexture = true) {
    this.n = count
    this.next = 0
    this.live = 0
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    const g = new BufferGeometry()
    this.pos = new Float32Array(count * 3)
    this.size = new Float32Array(count)
    this.alpha = new Float32Array(count)
    this.tint = new Float32Array(count * 3)
    this.vel = new Float32Array(count * 3)
    this.life = new Float32Array(count) // remaining
    this.max = new Float32Array(count)
    this.s0 = new Float32Array(count)
    this.s1 = new Float32Array(count)
    this.a0 = new Float32Array(count)
    this.grav = new Float32Array(count)
    this.drag = new Float32Array(count)
    for (const [name, arr, k] of [['position', this.pos, 3], ['size', this.size, 1], ['alpha', this.alpha, 1], ['tint', this.tint, 3]]) {
      const a = new BufferAttribute(arr, k)
      a.setUsage(DynamicDrawUsage)
      g.setAttribute(name, a)
    }
    this.geo = g
    this.mat = new ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 600 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending,
    })
    this.points = new Points(g, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 5
    scene.add(this.points)
  }
  // o: { x,y,z, vx,vy,vz, life, size, size1, color, alpha, gravity, drag }
  spawn(o) {
    const i = this.next
    this.next = (this.next + 1) % this.n
    this.pos[i * 3] = o.x
    this.pos[i * 3 + 1] = o.y
    this.pos[i * 3 + 2] = o.z
    this.vel[i * 3] = o.vx ?? 0
    this.vel[i * 3 + 1] = o.vy ?? 0
    this.vel[i * 3 + 2] = o.vz ?? 0
    this.life[i] = this.max[i] = o.life ?? 1
    this.s0[i] = o.size ?? 1
    this.s1[i] = o.size1 ?? o.size ?? 1
    this.a0[i] = o.alpha ?? 1
    this.grav[i] = o.gravity ?? 0
    this.drag[i] = o.drag ?? 0
    col.set(o.color ?? '#ffffff')
    this.tint[i * 3] = col.r
    this.tint[i * 3 + 1] = col.g
    this.tint[i * 3 + 2] = col.b
  }
  update(dt) {
    let live = 0
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) this.alpha[i] = 0
        continue
      }
      live++
      this.life[i] -= dt
      const k = Math.max(0, this.life[i] / this.max[i]) // 1 -> 0
      const d = Math.exp(-this.drag[i] * dt)
      this.vel[i * 3] *= d
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d + this.grav[i] * dt
      this.vel[i * 3 + 2] *= d
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      this.size[i] = this.s1[i] + (this.s0[i] - this.s1[i]) * k
      // Quick fade-in, fade-out over the last 40%.
      const age = 1 - k
      this.alpha[i] = this.a0[i] * Math.min(1, age * 12) * Math.min(1, k / 0.4)
    }
    this.live = live
    if (live > 0 || this.wasLive) {
      for (const n of ['position', 'size', 'alpha', 'tint']) this.geo.attributes[n].needsUpdate = true
    }
    this.wasLive = live > 0
  }
}

// Instanced tumbling cubes.
class Chunks {
  constructor(scene, count) {
    this.n = count
    this.next = 0
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.85, flatShading: true }), count)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3)
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.p = new Float32Array(count * 3)
    this.v = new Float32Array(count * 3)
    this.axis = new Float32Array(count * 3)
    this.ang = new Float32Array(count)
    this.spin = new Float32Array(count)
    this.scale = new Float32Array(count)
    this.life = new Float32Array(count)
    this.floor = new Float32Array(count)
    this.o = new Object3D()
    this.q = new Quaternion()
    this.ax = new Vector3()
    const zero = new Matrix4().makeScale(0, 0, 0)
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, zero)
    scene.add(this.mesh)
  }
  spawn(x, y, z, vx, vy, vz, size, color, life, floorY) {
    const i = this.next
    this.next = (this.next + 1) % this.n
    this.p.set([x, y, z], i * 3)
    this.v.set([vx, vy, vz], i * 3)
    this.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize()
    this.axis.set([this.ax.x, this.ax.y, this.ax.z], i * 3)
    this.ang[i] = rnd(0, 6)
    this.spin[i] = rnd(3, 10)
    this.scale[i] = size
    this.life[i] = life
    this.floor[i] = floorY
    col.set(color)
    this.mesh.instanceColor.setXYZ(i, col.r, col.g, col.b)
    this.mesh.instanceColor.needsUpdate = true
  }
  update(dt) {
    let any = false
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue
      any = true
      this.life[i] -= dt
      const j = i * 3
      this.v[j + 1] -= 24 * dt
      this.p[j] += this.v[j] * dt
      this.p[j + 1] += this.v[j + 1] * dt
      this.p[j + 2] += this.v[j + 2] * dt
      const half = this.scale[i] * 0.5
      if (this.p[j + 1] < this.floor[i] + half) {
        this.p[j + 1] = this.floor[i] + half
        this.v[j + 1] *= -0.3
        this.v[j] *= 0.6
        this.v[j + 2] *= 0.6
        this.spin[i] *= 0.5
      }
      this.ang[i] += this.spin[i] * dt
      const s = this.scale[i] * Math.min(1, this.life[i] / 0.5)
      this.ax.set(this.axis[j], this.axis[j + 1], this.axis[j + 2])
      this.o.position.set(this.p[j], this.p[j + 1], this.p[j + 2])
      this.o.quaternion.setFromAxisAngle(this.ax, this.ang[i])
      this.o.scale.setScalar(Math.max(0.0001, s))
      this.o.updateMatrix()
      this.mesh.setMatrixAt(i, this.o.matrix)
    }
    if (any || this.wasAny) this.mesh.instanceMatrix.needsUpdate = true
    this.wasAny = any
  }
}

// Instanced confetti flutters.
class Confetti {
  constructor(scene, count) {
    this.n = count
    this.next = 0
    this.mesh = new InstancedMesh(new PlaneGeometry(0.34, 0.2), new MeshBasicMaterial({ side: DoubleSide }), count)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3)
    this.mesh.frustumCulled = false
    this.p = new Float32Array(count * 3)
    this.v = new Float32Array(count * 3)
    this.ph = new Float32Array(count)
    this.life = new Float32Array(count)
    this.o = new Object3D()
    const zero = new Matrix4().makeScale(0, 0, 0)
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, zero)
    scene.add(this.mesh)
  }
  spawn(x, y, z, vx, vy, vz, color, life) {
    const i = this.next
    this.next = (this.next + 1) % this.n
    this.p.set([x, y, z], i * 3)
    this.v.set([vx, vy, vz], i * 3)
    this.ph[i] = rnd(0, 20)
    this.life[i] = life
    col.set(color)
    this.mesh.instanceColor.setXYZ(i, col.r, col.g, col.b)
    this.mesh.instanceColor.needsUpdate = true
  }
  update(dt) {
    let any = false
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue
      any = true
      this.life[i] -= dt
      const j = i * 3
      this.ph[i] += dt * 7
      const d = Math.exp(-2.2 * dt)
      this.v[j] = this.v[j] * d + Math.sin(this.ph[i]) * 4 * dt
      this.v[j + 1] = Math.max(-2.6, this.v[j + 1] * d - 9 * dt)
      this.v[j + 2] = this.v[j + 2] * d + Math.cos(this.ph[i] * 0.7) * 4 * dt
      this.p[j] += this.v[j] * dt
      this.p[j + 1] += this.v[j + 1] * dt
      this.p[j + 2] += this.v[j + 2] * dt
      this.o.position.set(this.p[j], this.p[j + 1], this.p[j + 2])
      this.o.rotation.set(this.ph[i], this.ph[i] * 0.6, this.ph[i] * 0.3)
      this.o.scale.setScalar(Math.min(1, this.life[i] / 0.6))
      this.o.updateMatrix()
      this.mesh.setMatrixAt(i, this.o.matrix)
    }
    if (any || this.wasAny) this.mesh.instanceMatrix.needsUpdate = true
    this.wasAny = any
  }
}

const CONFETTI = ['#ff4f8f', '#ffd23f', '#4fb6ff', '#5ee05e', '#c26cff', '#ffffff', '#ff8a2e']

export function createFx(scene, quality = 1) {
  let q = quality
  const dust = new Sprites(scene, paintSoftDot(64), 700, NormalBlending)
  const glow = new Sprites(scene, paintSoftDot(64), 500, AdditiveBlending)
  const spark = new Sprites(scene, paintSparkle(64), 500, AdditiveBlending)
  const clover = new Sprites(scene, paintClover(64), 160, NormalBlending)
  const chunks = new Chunks(scene, 180)
  const confetti = new Confetti(scene, 360)
  const ringGeo = new RingGeometry(0.82, 1, 48)
  ringGeo.rotateX(-Math.PI / 2)
  const rings = []
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
    m.visible = false
    m.userData = { life: 0, max: 1, size: 10 }
    m.renderOrder = 4
    scene.add(m)
    rings.push(m)
  }
  let ringNext = 0
  const count = (n) => Math.max(1, Math.round(n * q))

  const api = {
    setQuality(v) {
      q = v
    },
    dust: (o) => dust.spawn(o),
    glow: (o) => glow.spawn(o),
    spark: (o) => spark.spawn(o),
    clover: (o) => clover.spawn(o),
    ring(x, y, z, size = 10, color = '#ffffff', life = 0.7, opacity = 0.8) {
      const m = rings[ringNext]
      ringNext = (ringNext + 1) % rings.length
      m.position.set(x, y, z)
      m.material.color.set(color)
      m.userData = { life, max: life, size, opacity }
      m.visible = true
    },
    // Mud impact: chunks fly out of the hole, dust billows, sparkles.
    impact(x, y, z, { colors = ['#a8582f', '#c8703f', '#8a4426'], dustColor = '#c99263', power = 1 } = {}) {
      for (let i = 0; i < count(26 * power); i++) {
        const a = rnd(0, Math.PI * 2)
        const s = rnd(3, 11) * power
        chunks.spawn(x + rnd(-0.8, 0.8), y + rnd(0.2, 1), z + rnd(-0.8, 0.8), Math.cos(a) * s * 0.6, rnd(6, 15) * power, Math.sin(a) * s * 0.6, rnd(0.35, 1.1), colors[i % colors.length], rnd(2.2, 3.6), y)
      }
      for (let i = 0; i < count(40 * power); i++) {
        const a = rnd(0, Math.PI * 2)
        const s = rnd(2, 9)
        dust.spawn({ x: x + rnd(-1, 1), y: y + rnd(0.3, 2), z: z + rnd(-1, 1), vx: Math.cos(a) * s, vy: rnd(1, 6), vz: Math.sin(a) * s, life: rnd(1.2, 2.4), size: rnd(2.5, 4), size1: rnd(7, 12), color: dustColor, alpha: 0.55, drag: 2.2, gravity: 0.6 })
      }
      for (let i = 0; i < count(18); i++) spark.spawn({ x: x + rnd(-2, 2), y: y + rnd(0.5, 3), z: z + rnd(-2, 2), vy: rnd(0.5, 2), life: rnd(0.6, 1.3), size: rnd(1.5, 3), size1: 0.2, color: '#fff1c4', drag: 1 })
      api.ring(x, y + 0.15, z, 12 * power, '#ffe7b8', 0.65)
    },
    clovers(x, y, z, n = 30) {
      for (let i = 0; i < count(n); i++) {
        const a = rnd(0, Math.PI * 2)
        const s = rnd(1.5, 5)
        clover.spawn({ x: x + rnd(-0.6, 0.6), y: y + rnd(1, 2.5), z: z + rnd(-0.6, 0.6), vx: Math.cos(a) * s, vy: rnd(5, 11), vz: Math.sin(a) * s, life: rnd(1.4, 2.2), size: rnd(1.3, 2.1), size1: 0.9, gravity: -9, drag: 1.2 })
      }
    },
    sparkles(x, y, z, n = 12, color = '#ffffff', radius = 2) {
      for (let i = 0; i < count(n); i++) spark.spawn({ x: x + rnd(-radius, radius), y: y + rnd(0, radius * 1.5), z: z + rnd(-radius, radius), vy: rnd(0.3, 1.5), life: rnd(0.5, 1.2), size: rnd(0.6, 1.6), size1: 0.1, color })
    },
    confetti(x, y, z, n = 120, spread = 7) {
      for (let i = 0; i < count(n); i++) {
        const a = rnd(0, Math.PI * 2)
        const s = rnd(2, spread)
        confetti.spawn(x + rnd(-1, 1), y + rnd(0, 2), z + rnd(-1, 1), Math.cos(a) * s, rnd(7, 16), Math.sin(a) * s, CONFETTI[i % CONFETTI.length], rnd(3, 5))
      }
    },
    shards(x, y, z, colors, n = 30, power = 1) {
      for (let i = 0; i < count(n); i++) {
        const a = rnd(0, Math.PI * 2)
        const s = rnd(4, 12) * power
        chunks.spawn(x + rnd(-1, 1), y + rnd(0, 2), z + rnd(-1, 1), Math.cos(a) * s, rnd(4, 14) * power, Math.sin(a) * s, rnd(0.3, 0.9), colors[i % colors.length], rnd(1.5, 2.6), y - 2.2)
      }
    },
    // Trail-side puffs for a moving point (called per frame by the harpoon).
    trailPuff(x, y, z, color) {
      glow.spawn({ x, y, z, vx: rnd(-0.4, 0.4), vy: rnd(-0.4, 0.4), vz: rnd(-0.4, 0.4), life: rnd(0.3, 0.6), size: rnd(1.2, 2), size1: 0.1, color, alpha: 0.9 })
    },
    burstGlow(x, y, z, color, size = 30, life = 0.5) {
      glow.spawn({ x, y, z, life, size, size1: size * 1.6, color, alpha: 1 })
    },
    update(dt, camera, viewportHeight) {
      const scale = viewportHeight / (2 * Math.tan((camera.fov * Math.PI) / 360))
      for (const s of [dust, glow, spark, clover]) {
        s.mat.uniforms.scale.value = scale
        s.update(dt)
      }
      chunks.update(dt)
      confetti.update(dt)
      for (const r of rings) {
        if (!r.visible) continue
        const u = r.userData
        u.life -= dt
        if (u.life <= 0) {
          r.visible = false
          continue
        }
        const k = 1 - u.life / u.max
        r.scale.setScalar(u.size * (0.15 + 0.85 * (1 - (1 - k) * (1 - k))))
        r.material.opacity = u.opacity * (1 - k)
      }
    },
  }
  return api
}
