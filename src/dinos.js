// Procedural blocky dinos. Every model is boxes with vertex colours, merged into
// three meshes (body, head, jaw) so a dino costs three draw calls and can still
// nod, look around and roar. Models face +Z with their feet at y = 0.
// Geometry is cached per dino id; all dinos share two materials (coloured and
// the black silhouette used before a reveal and in the index).
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Euler,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { paintSoftDot } from './textures.js'
import { dinoDef, rarityOf } from './state.js'

export const dinoMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.72, metalness: 0.02 })
export const silhouetteMaterial = new MeshBasicMaterial({ color: '#07040d' })

// --- Box collector -------------------------------------------------------------------
const tmpColor = new Color()
const mtx = new Matrix4()
const quat = new Quaternion()
const euler = new Euler()
const pos = new Vector3()
const scl = new Vector3(1, 1, 1)
let target = null // the list boxes go into (body / head / jaw)
function B(w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0) {
  const g = new BoxGeometry(w, h, d)
  euler.set(rx, ry, rz)
  quat.setFromEuler(euler)
  pos.set(x, y, z)
  mtx.compose(pos, quat, scl)
  g.applyMatrix4(mtx)
  tmpColor.set(color)
  const n = g.attributes.position.count
  const c = new Float32Array(n * 3)
  // A hair of per-face shading variety so flat colours read as blocks, not plastic.
  for (let i = 0; i < n; i++) {
    const k = 1 - ((i >> 2) % 3) * 0.025
    c[i * 3] = tmpColor.r * k
    c[i * 3 + 1] = tmpColor.g * k
    c[i * 3 + 2] = tmpColor.b * k
  }
  g.setAttribute('color', new Float32BufferAttribute(c, 3))
  g.deleteAttribute('uv')
  target.push(g)
}
const shade = (hex, k) => '#' + tmpColor.set(hex).multiplyScalar(k).getHexString()

const WHITE = '#f7f4ec'
const PUPIL = '#141018'
const MOUTH = '#6e1b26'
const TONGUE = '#d9475a'

// Eyes on both sides of a head: centre height y, forward z, half spacing x.
function eyes(x, y, z, size = 0.26) {
  for (const s of [-1, 1]) {
    B(0.1, size, size, s * x, y, z, WHITE)
    B(0.06, size * 0.58, size * 0.5, s * (x + 0.04), y, z + size * 0.12, PUPIL)
  }
}
function teethRow(x, y, z0, z1, n, up, size = 0.12) {
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * i) / Math.max(1, n - 1)
    for (const s of [-1, 1]) B(size * 0.8, size * 1.3, size * 0.8, s * x, y + (up ? size * 0.5 : -size * 0.5), z, WHITE)
  }
}

// --- Hats (on the head group; anchor = top of the skull) --------------------------
function hat(kind, a, c) {
  const [x, y, z] = a.top
  const s = a.hatScale ?? 1
  switch (kind) {
    case 'crown': {
      const gold = '#ffcc33'
      B(0.9 * s, 0.22 * s, 0.9 * s, x, y + 0.11 * s, z, gold)
      for (const [dx, dz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36], [0, 0.4], [0, -0.4], [0.4, 0], [-0.4, 0]]) B(0.16 * s, 0.3 * s, 0.16 * s, x + dx * s, y + 0.36 * s, z + dz * s, gold)
      B(0.16 * s, 0.16 * s, 0.1 * s, x, y + 0.14 * s, z + 0.46 * s, '#ff3f6c')
      break
    }
    case 'party': {
      const cols = [c[2], '#ffe066', c[2], '#ffffff']
      for (let i = 0; i < 4; i++) {
        const w = (0.7 - i * 0.15) * s
        B(w, 0.22 * s, w, x, y + (0.11 + i * 0.22) * s, z, cols[i], 0, i * 0.3, 0)
      }
      B(0.18 * s, 0.18 * s, 0.18 * s, x, y + 1.0 * s, z, '#ff4fa8')
      break
    }
    case 'top': {
      B(1.0 * s, 0.08 * s, 1.0 * s, x, y + 0.04 * s, z, '#1b1b22')
      B(0.66 * s, 0.7 * s, 0.66 * s, x, y + 0.42 * s, z, '#1b1b22')
      B(0.68 * s, 0.14 * s, 0.68 * s, x, y + 0.16 * s, z, '#c43c3c')
      break
    }
    case 'horns': {
      for (const sd of [-1, 1]) {
        B(0.18 * s, 0.5 * s, 0.18 * s, x + sd * 0.35 * s, y + 0.2 * s, z, '#f4e9d2', 0, 0, sd * -0.5)
        B(0.12 * s, 0.34 * s, 0.12 * s, x + sd * 0.55 * s, y + 0.5 * s, z, '#ffefc8', 0, 0, sd * -0.2)
      }
      break
    }
    case 'bandana': {
      B(a.headW + 0.06, 0.2, a.headL * 0.55, x, y - 0.12, z, '#d9333f')
      B(0.22, 0.22, 0.22, x, y - 0.12, z - a.headL * 0.3, '#d9333f')
      B(0.12, 0.3, 0.16, x, y - 0.3, z - a.headL * 0.36, '#d9333f', 0.4)
      break
    }
    case 'flower': {
      const p = '#ff8fc8'
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2
        B(0.2 * s, 0.08 * s, 0.2 * s, x + 0.25 + Math.cos(ang) * 0.17 * s, y + 0.06, z + Math.sin(ang) * 0.17 * s, p, 0, ang, 0)
      }
      B(0.16 * s, 0.12 * s, 0.16 * s, x + 0.25, y + 0.1, z, '#ffe04a')
      break
    }
    case 'shades': {
      const [ex, ey, ez] = a.eyes
      for (const sd of [-1, 1]) B(0.12, 0.3, 0.42, sd * (ex + 0.08), ey, ez, '#101018')
      B(ex * 2 + 0.3, 0.1, 0.1, 0, ey + 0.1, ez + 0.22, '#101018')
      B(ex * 2 + 0.3, 0.06, 0.1, 0, ey + 0.17, ez + 0.22, '#ffd23f')
      break
    }
  }
}

// --- Species ------------------------------------------------------------------------
// Each returns { headPivot: [x,y,z], jawPivot: [x,y,z] (head space), anchors } and fills
// three lists via the `parts` object.
function legPair(x, hipY, z, thigh, shin, color, foot) {
  for (const s of [-1, 1]) {
    B(thigh[0], thigh[1], thigh[2], s * x, hipY - thigh[1] * 0.35, z, color)
    B(shin[0], shin[1], shin[2], s * x, shin[1] * 0.5 + 0.18, z + 0.1, shade(color, 0.92), 0.12)
    B(shin[0] * 1.4, 0.2, shin[2] * 2, s * x, 0.1, z + shin[2] * 0.6, foot)
  }
}
function tail(n, x0, y0, z0, w, h, len, color, drop = 0.22, shrink = 0.8) {
  let ww = w
  let hh = h
  let z = z0
  let y = y0
  for (let i = 0; i < n; i++) {
    B(ww, hh, len, x0, y, z - len / 2, i % 2 ? shade(color, 0.95) : color, -0.08 * i)
    z -= len * 0.85
    y -= drop
    ww *= shrink
    hh *= shrink
  }
  return [x0, y, z]
}

function biped(p, c, parts) {
  const [body, belly, accent] = c
  target = parts.body
  const hip = p.hip
  // Body tilted nose-up, belly panel, legs, tail, arms, neck.
  B(p.bw, p.bh, p.bd, 0, hip + p.bh * 0.35, 0.1, body, -0.18)
  B(p.bw * 0.78, p.bh * 0.7, p.bd * 0.72, 0, hip + p.bh * 0.12, 0.35, belly, -0.18)
  legPair(p.bw * 0.42, hip + 0.2, -0.1, [p.bw * 0.36, hip * 0.75, p.bd * 0.36], [p.bw * 0.24, hip * 0.55, p.bd * 0.18], body, shade(body, 0.75))
  tail(p.tailN, 0, hip + p.bh * 0.45, -p.bd * 0.42, p.bw * 0.7, p.bh * 0.6, p.tailL, body)
  for (const s of [-1, 1]) {
    B(0.18 * p.arm, 0.5 * p.arm, 0.18 * p.arm, s * p.bw * 0.4, hip + p.bh * 0.35, p.bd * 0.45, body, 0.6)
    B(0.08, 0.16, 0.18, s * p.bw * 0.4, hip + p.bh * 0.12, p.bd * 0.5 + 0.18 * p.arm, WHITE, 0.4)
  }
  const neckY = hip + p.bh * 0.85
  const neckZ = p.bd * 0.42
  B(p.bw * 0.6, p.neck, p.bw * 0.6, 0, neckY + p.neck * 0.3, neckZ, body, 0.25)
  if (p.extraBody) p.extraBody()

  // Head: upper jaw + skull + eyes + teeth; jaw separate.
  const hw = p.hw
  const hl = p.hl
  target = parts.head
  B(hw, p.hh * 0.55, hl, 0, p.hh * 0.05, hl * 0.42, body)
  B(hw * 1.05, p.hh * 0.6, hl * 0.6, 0, p.hh * 0.45, hl * 0.15, body)
  B(hw * 0.9, 0.06, hl * 0.25, 0, p.hh * 0.32, hl * 0.86, shade(body, 0.8)) // brow ridge on the snout
  B(0.08, 0.08, 0.08, hw * 0.25, p.hh * 0.3, hl * 0.88, PUPIL)
  B(0.08, 0.08, 0.08, -hw * 0.25, p.hh * 0.3, hl * 0.88, PUPIL)
  eyes(hw * 0.5, p.hh * 0.45, hl * 0.2, p.eye ?? 0.26)
  teethRow(hw * 0.4, -p.hh * 0.2, hl * 0.2, hl * 0.85, p.teeth ?? 5, false)
  if (p.extraHead) p.extraHead(hw, hl)
  target = parts.jaw
  B(hw * 0.9, p.hh * 0.28, hl * 0.86, 0, -p.hh * 0.12, hl * 0.43, body)
  B(hw * 0.78, 0.05, hl * 0.78, 0, 0.03, hl * 0.43, MOUTH)
  B(hw * 0.4, 0.06, hl * 0.4, 0, 0.07, hl * 0.35, TONGUE)
  B(hw * 0.86, p.hh * 0.16, hl * 0.7, 0, -p.hh * 0.24, hl * 0.4, belly)
  teethRow(hw * 0.36, 0.05, hl * 0.25, hl * 0.82, (p.teeth ?? 5) - 1, true, 0.1)
  return {
    headPivot: [0, neckY + p.neck * 0.7, neckZ + 0.15],
    jawPivot: [0, -p.hh * 0.02, 0.05],
    anchors: { top: [0, p.hh * 0.75, hl * 0.1], eyes: [hw * 0.5, p.hh * 0.45, hl * 0.2], headW: hw, headL: hl, hatScale: hw / 1.1 },
  }
}

function quadruped(p, c, parts) {
  const [body, belly, accent] = c
  target = parts.body
  const y = p.legH + p.bh * 0.5
  B(p.bw, p.bh, p.bd, 0, y, 0, body)
  B(p.bw * 0.86, p.bh * 0.4, p.bd * 0.9, 0, y - p.bh * 0.35, 0, belly)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const lh = p.legH + p.bh * 0.3 + (sz > 0 ? p.frontLift ?? 0 : 0)
      B(p.leg, lh, p.leg, sx * (p.bw * 0.5 - p.leg * 0.4), lh / 2, sz * (p.bd * 0.5 - p.leg * 0.7), shade(body, 0.92))
      B(p.leg * 1.2, 0.18, p.leg * 1.3, sx * (p.bw * 0.5 - p.leg * 0.4), 0.09, sz * (p.bd * 0.5 - p.leg * 0.7) + 0.08, shade(body, 0.7))
    }
  }
  const tailEnd = tail(p.tailN, 0, y + p.bh * 0.1, -p.bd * 0.45, p.bw * 0.45, p.bh * 0.45, p.tailL, body, p.tailDrop ?? 0.15)
  if (p.extraBody) p.extraBody(y, tailEnd)

  const hw = p.hw
  const hl = p.hl
  const hh = p.hh
  target = parts.head
  B(hw, hh * 0.6, hl, 0, hh * 0.15, hl * 0.4, body)
  B(hw * 0.75, hh * 0.35, hl * 0.4, 0, -hh * 0.05, hl * 0.95, p.beak ?? body)
  eyes(hw * 0.5, hh * 0.32, hl * 0.35, p.eye ?? 0.22)
  if (p.extraHead) p.extraHead(hw, hl, hh)
  target = parts.jaw
  B(hw * 0.86, hh * 0.25, hl * 0.85, 0, -hh * 0.08, hl * 0.45, belly)
  B(hw * 0.7, 0.05, hl * 0.7, 0, 0.04, hl * 0.45, MOUTH)
  const neck = p.neckTop ?? [0, y + p.bh * 0.2, p.bd * 0.5]
  return {
    headPivot: neck,
    jawPivot: [0, -hh * 0.02, 0.05],
    anchors: { top: [0, hh * 0.48, hl * 0.25], eyes: [hw * 0.5, hh * 0.32, hl * 0.35], headW: hw, headL: hl, hatScale: hw / 1.1 },
  }
}

const SPECIES = {
  rex: (c, parts) => biped({ hip: 1.5, bw: 1.5, bh: 1.5, bd: 2.4, tailN: 4, tailL: 0.9, arm: 1, neck: 0.9, hw: 1.15, hh: 1.15, hl: 1.55, teeth: 6 }, c, parts),
  raptor: (c, parts) =>
    biped(
      {
        hip: 1.2, bw: 0.9, bh: 0.95, bd: 1.6, tailN: 5, tailL: 0.75, arm: 1.3, neck: 0.8, hw: 0.72, hh: 0.8, hl: 1.15, teeth: 4, eye: 0.22,
        extraHead: (hw, hl) => {
          for (let i = 0; i < 3; i++) B(0.1, 0.3 - i * 0.06, 0.18, 0, 0.62 + 0.05 * i, hl * (0.1 - i * 0.18), c[2], -0.4)
        },
        extraBody: () => {
          for (let i = 0; i < 4; i++) B(0.08, 0.26, 0.3, 0, 2.05 - i * 0.05, 0.55 - i * 0.4, c[2], -0.5)
        },
      },
      c,
      parts,
    ),
  spino: (c, parts) =>
    biped(
      {
        hip: 1.6, bw: 1.35, bh: 1.4, bd: 2.6, tailN: 5, tailL: 0.9, arm: 1.3, neck: 1.0, hw: 0.85, hh: 0.95, hl: 2.0, teeth: 7,
        extraBody: () => {
          const n = 8
          for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n
            const h = 0.4 + 1.7 * Math.sin(Math.PI * t)
            B(0.14, h, 0.38, 0, 2.5 + h / 2 - (i > 5 ? 0.2 : 0), 1.1 - i * 0.36, i % 2 ? c[2] : shade(c[2], 0.82))
          }
        },
      },
      c,
      parts,
    ),
  dilo: (c, parts) =>
    biped(
      {
        hip: 1.35, bw: 1.0, bh: 1.05, bd: 1.8, tailN: 5, tailL: 0.8, arm: 1.2, neck: 1.0, hw: 0.8, hh: 0.85, hl: 1.25, teeth: 4,
        extraHead: (hw, hl) => {
          for (const s of [-1, 1]) B(0.08, 0.45, 0.95, s * 0.16, 0.75, hl * 0.4, c[2])
          // Neck frill fanned out behind the head.
          B(2.0, 1.5, 0.08, 0, 0.15, -0.25, c[2])
          B(1.5, 1.1, 0.1, 0, 0.15, -0.2, c[1])
        },
      },
      c,
      parts,
    ),
  parasaur: (c, parts) =>
    biped(
      {
        hip: 1.6, bw: 1.4, bh: 1.5, bd: 2.4, tailN: 4, tailL: 0.85, arm: 1.6, neck: 1.1, hw: 0.85, hh: 0.85, hl: 1.3, teeth: 0,
        extraHead: (hw, hl) => {
          B(0.3, 0.3, 1.7, 0, 0.95, -0.45, c[2], -0.55)
          B(0.24, 0.24, 0.4, 0, 1.4, -1.15, shade(c[2], 0.85), -0.55)
          B(hw * 1.05, 0.18, 0.5, 0, -0.08, hl * 0.95, '#f0c060') // duck bill
        },
      },
      c,
      parts,
    ),
  trike: (c, parts) =>
    quadruped(
      {
        legH: 0.9, bw: 1.9, bh: 1.4, bd: 2.6, leg: 0.55, tailN: 3, tailL: 0.7, hw: 1.2, hh: 1.0, hl: 1.3, beak: shade(c[0], 0.7),
        neckTop: [0, 1.9, 1.35],
        extraHead: (hw, hl, hh) => {
          B(2.3, 1.7, 0.18, 0, 0.75, -0.05, c[2], -0.35)
          B(1.9, 1.35, 0.2, 0, 0.72, 0.0, c[0], -0.35)
          for (let i = 0; i < 7; i++) {
            const a = (i / 6) * Math.PI
            B(0.2, 0.2, 0.14, Math.cos(a) * 1.08, 0.75 + Math.sin(a) * 0.8, -0.18, c[1], -0.35)
          }
          for (const s of [-1, 1]) B(0.16, 0.16, 1.1, s * 0.32, 0.75, hl * 0.55, c[1], -0.55)
          B(0.14, 0.14, 0.45, 0, 0.3, hl * 1.05, c[1], -0.7)
        },
      },
      c,
      parts,
    ),
  stego: (c, parts) =>
    quadruped(
      {
        legH: 1.0, bw: 1.5, bh: 1.6, bd: 2.8, leg: 0.5, tailN: 4, tailL: 0.75, tailDrop: 0.05, hw: 0.7, hh: 0.6, hl: 0.9, frontLift: -0.35,
        neckTop: [0, 1.55, 1.5],
        extraBody: (y, end) => {
          for (let i = 0; i < 6; i++) {
            const z = 1.1 - i * 0.52
            const s = 0.5 + 0.35 * Math.sin(Math.PI * ((i + 0.5) / 6))
            for (const sd of [-1, 1]) B(0.1, s, s, sd * 0.22, y + 0.8 + s * 0.3, z + sd * 0.1, i % 2 ? c[2] : shade(c[2], 0.85), Math.PI / 4)
          }
          for (const sd of [-1, 1]) {
            B(0.1, 0.1, 0.7, sd * 0.3, end[1] + 0.35, end[2] + 0.3, c[1], -0.7, sd * 0.5)
            B(0.1, 0.1, 0.6, sd * 0.25, end[1] + 0.3, end[2] + 0.8, c[1], -0.7, sd * 0.4)
          }
        },
      },
      c,
      parts,
    ),
  ankylo: (c, parts) =>
    quadruped(
      {
        legH: 0.55, bw: 2.1, bh: 1.05, bd: 2.6, leg: 0.55, tailN: 4, tailL: 0.7, tailDrop: 0, hw: 1.05, hh: 0.65, hl: 0.85,
        neckTop: [0, 1.05, 1.45],
        extraBody: (y, end) => {
          for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) B(0.32, 0.2, 0.32, ix * 0.42, y + 0.56, iz * 0.5, (ix + iz) % 2 ? c[2] : shade(c[2], 0.85))
          for (const sd of [-1, 1]) for (let iz = -2; iz <= 2; iz++) B(0.35, 0.15, 0.15, sd * 1.15, y + 0.1, iz * 0.5, c[1], 0, 0, sd * 0.3)
          B(0.9, 0.6, 0.75, end[0], end[1] + 0.05, end[2] + 0.4, c[2])
          B(0.7, 0.4, 0.9, end[0], end[1] + 0.05, end[2] + 0.4, shade(c[2], 0.85))
        },
        extraHead: () => {
          for (const s of [-1, 1]) B(0.16, 0.16, 0.3, s * 0.55, 0.35, -0.05, c[1], 0.5, s * 0.6)
        },
      },
      c,
      parts,
    ),
  brachio: (c, parts) =>
    quadruped(
      {
        legH: 1.7, bw: 1.6, bh: 1.7, bd: 2.6, leg: 0.6, tailN: 5, tailL: 0.8, tailDrop: 0.2, hw: 0.72, hh: 0.6, hl: 1.05, frontLift: 0.35,
        neckTop: [0, 6.45, 2.55],
        extraBody: (y) => {
          for (let i = 0; i < 6; i++) B(0.62 - i * 0.03, 0.85, 0.62 - i * 0.03, 0, y + 0.7 + i * 0.68, 1.25 + i * 0.22, i % 2 ? shade(c[0], 0.95) : c[0], 0.3)
          for (let i = 0; i < 6; i++) B(0.12, 0.3, 0.3, 0, y + 0.9 + i * 0.68, 1.0 + i * 0.22, c[2], 0.3)
        },
        extraHead: () => B(0.4, 0.3, 0.5, 0, 0.45, 0.25, c[2]),
      },
      c,
      parts,
    ),
  ptero: (c, parts) => {
    const [body, belly, accent] = c
    target = parts.body
    B(0.85, 0.95, 1.0, 0, 1.55, 0, body, -0.4)
    B(0.6, 0.7, 0.7, 0, 1.45, 0.2, belly, -0.4)
    for (const s of [-1, 1]) {
      B(0.18, 1.1, 0.2, s * 0.3, 0.55, -0.1, shade(body, 0.85))
      B(0.3, 0.12, 0.45, s * 0.3, 0.06, 0.05, shade(body, 0.7))
      // Wing: arm bone along the leading edge, then the membrane.
      B(2.6, 0.12, 0.16, s * 1.65, 2.05, 0.35, body, 0, 0, s * 0.32)
      B(2.5, 0.06, 1.25, s * 1.6, 1.9, -0.25, accent, 0, 0, s * 0.32)
      B(1.2, 0.07, 0.7, s * 1.0, 1.7, -0.75, shade(accent, 0.85), 0, 0, s * 0.32)
    }
    B(0.3, 0.3, 0.5, 0, 1.3, -0.65, body, 0.3)
    target = parts.head
    B(0.65, 0.6, 0.7, 0, 0.2, 0.15, body)
    B(0.36, 0.26, 1.5, 0, 0.12, 1.1, '#f1c45a')
    B(0.12, 0.55, 1.1, 0, 0.6, -0.45, accent, -0.6)
    eyes(0.32, 0.32, 0.25, 0.2)
    target = parts.jaw
    B(0.3, 0.12, 1.3, 0, -0.05, 0.75, '#e0b04a')
    return { headPivot: [0, 2.15, 0.45], jawPivot: [0, -0.02, 0.4], anchors: { top: [0, 0.5, 0.15], eyes: [0.32, 0.32, 0.25], headW: 0.65, headL: 0.7, hatScale: 0.6 } }
  },
}

// --- Cache + build ------------------------------------------------------------------------
const cache = new Map() // id -> { body, head, jaw (geometries), headPivot, jawPivot, height }
function merge(list) {
  const g = mergeGeometries(list, false)
  for (const x of list) x.dispose()
  g.computeBoundingSphere()
  return g
}
function geometryFor(def) {
  let entry = cache.get(def.id)
  if (entry) return entry
  const parts = { body: [], head: [], jaw: [] }
  const info = SPECIES[def.species](def.c, parts)
  if (def.hat && def.hat !== 'none') {
    target = parts.head
    hat(def.hat, info.anchors, def.c)
  }
  if (def.hat === 'halo') {
    // Halo is a torus floating over the head (own geometry, gold).
    const t = new TorusGeometry(0.42 * (info.anchors.hatScale ?? 1), 0.07, 6, 18)
    t.rotateX(Math.PI / 2)
    t.translate(info.anchors.top[0], info.anchors.top[1] + 0.45, info.anchors.top[2])
    tmpColor.set('#ffe680')
    const n = t.attributes.position.count
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set([tmpColor.r * 1.4, tmpColor.g * 1.4, tmpColor.b * 1.2], i * 3)
    t.setAttribute('color', new Float32BufferAttribute(col, 3))
    t.deleteAttribute('uv')
    t.deleteAttribute('normal')
    t.computeVertexNormals()
    // mergeGeometries needs matching index-ness: boxes are indexed, so is the torus.
    parts.head.push(t)
  }
  for (const k of ['body', 'head', 'jaw']) if (!parts[k].length) parts[k].push(new BoxGeometry(0.001, 0.001, 0.001).deleteAttribute('uv').setAttribute('color', new Float32BufferAttribute(new Float32Array(72), 3)))
  entry = { body: merge(parts.body), head: merge(parts.head), jaw: merge(parts.jaw), headPivot: info.headPivot, jawPivot: info.jawPivot }
  entry.body.computeBoundingBox()
  entry.height = Math.max(entry.body.boundingBox.max.y, info.headPivot[1] + 1)
  cache.set(def.id, entry)
  return entry
}

// Scale of a dino in the world: rarer = a little bigger.
export function dinoScale(def) {
  const tier = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'exotic', 'secret'].indexOf(rarityOf(def.odds).id)
  return (def.size ?? 1) * (0.85 + tier * 0.05)
}

let dotTexture = null
function auraTexture() {
  if (!dotTexture) {
    dotTexture = new CanvasTexture(paintSoftDot(128))
    dotTexture.colorSpace = SRGBColorSpace
  }
  return dotTexture
}

// A dino as a Group: body mesh, head group (pivot) with the jaw inside.
export function buildDino(idOrDef, { shadows = true } = {}) {
  const def = typeof idOrDef === 'string' ? dinoDef(idOrDef) : idOrDef
  const g = geometryFor(def)
  const root = new Group()
  const inner = new Group() // animated (bob/turn); root is placed by the caller
  root.add(inner)
  const body = new Mesh(g.body, dinoMaterial)
  const head = new Group()
  head.position.fromArray(g.headPivot)
  const headMesh = new Mesh(g.head, dinoMaterial)
  const jaw = new Group()
  jaw.position.fromArray(g.jawPivot)
  const jawMesh = new Mesh(g.jaw, dinoMaterial)
  jaw.add(jawMesh)
  head.add(headMesh, jaw)
  inner.add(body, head)
  for (const m of [body, headMesh, jawMesh]) {
    m.castShadow = shadows
    m.receiveShadow = false
  }
  const s = dinoScale(def)
  inner.scale.setScalar(s)
  let aura = null
  if (def.glow) {
    aura = new Sprite(new SpriteMaterial({ map: auraTexture(), color: def.glow, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }))
    aura.scale.setScalar(g.height * 1.6)
    aura.position.y = g.height * 0.5
    inner.add(aura)
  }
  root.userData.dino = {
    def,
    inner,
    head,
    jaw,
    meshes: [body, headMesh, jawMesh],
    aura,
    height: g.height * s,
    phase: Math.random() * 10,
    roar: 0,
    lookYaw: 0,
    lookTarget: 0,
    lookTimer: 1 + Math.random() * 3,
  }
  return root
}

export function setSilhouette(root, on) {
  const d = root.userData.dino
  for (const m of d.meshes) m.material = on ? silhouetteMaterial : dinoMaterial
  if (d.aura) d.aura.visible = !on
}

export function roar(root) {
  root.userData.dino.roar = 1.4
}

// Idle life: breathing bob, head looks around, jaw opens on a roar.
export function animateDino(root, dt) {
  const d = root.userData.dino
  d.phase += dt
  const t = d.phase
  d.inner.position.y = Math.sin(t * 2.2) * 0.04
  d.inner.rotation.x = Math.sin(t * 2.2 + 0.5) * 0.012
  d.lookTimer -= dt
  if (d.lookTimer <= 0) {
    d.lookTarget = (Math.random() - 0.5) * 1.1
    d.lookTimer = 1.5 + Math.random() * 3.5
  }
  d.lookYaw += (d.lookTarget - d.lookYaw) * (1 - Math.exp(-3 * dt))
  d.head.rotation.y = d.lookYaw
  if (d.roar > 0) {
    d.roar = Math.max(0, d.roar - dt)
    const k = Math.sin(Math.min(1, (1.4 - d.roar) / 1.2) * Math.PI)
    d.jaw.rotation.x = 0.55 * k
    d.head.rotation.x = -0.35 * k
    d.head.rotation.y *= 1 - k
  } else {
    d.jaw.rotation.x = 0.06 + Math.max(0, Math.sin(t * 0.9)) * 0.05
    d.head.rotation.x = Math.sin(t * 1.1) * 0.05
  }
  if (d.aura) d.aura.material.opacity = 0.4 + Math.sin(t * 3) * 0.12
}

// --- Thumbnails (index + inventory) -----------------------------------------------------
let thumbRenderer = null
let thumbScene = null
let thumbCamera = null
let thumbTarget = null
const thumbs = new Map()
export function setThumbRenderer(r) {
  thumbRenderer = r
}
export function thumb(id, silhouette = false) {
  const key = id + (silhouette ? ':s' : '')
  if (thumbs.has(key)) return thumbs.get(key)
  if (!thumbRenderer) return ''
  const size = 160
  if (!thumbScene) {
    thumbScene = new Scene()
    thumbScene.add(new HemisphereLight('#ffffff', '#806040', 1.6))
    const sun = new DirectionalLight('#ffffff', 2.2)
    sun.position.set(3, 5, 6)
    thumbScene.add(sun)
    thumbCamera = new PerspectiveCamera(30, 1, 0.1, 100)
    thumbTarget = new WebGLRenderTarget(size, size)
    thumbTarget.texture.colorSpace = SRGBColorSpace
  }
  const dino = buildDino(id, { shadows: false })
  setSilhouette(dino, silhouette)
  if (dino.userData.dino.aura) dino.userData.dino.aura.visible = false
  dino.rotation.y = 0.75
  thumbScene.add(dino)
  const h = dino.userData.dino.height
  // Frame the whole model: its depth (tails, necks) matters as much as height.
  const span = Math.max(h, 4.2 * dinoScale(dinoDef(id)))
  thumbCamera.position.set(span * 0.55, h * 0.55 + span * 0.25, span * 2.05)
  thumbCamera.lookAt(0, h * 0.45, 0)
  const prevTarget = thumbRenderer.getRenderTarget()
  thumbRenderer.setRenderTarget(thumbTarget)
  thumbRenderer.setClearColor(0x000000, 0)
  thumbRenderer.clear()
  thumbRenderer.render(thumbScene, thumbCamera)
  const px = new Uint8Array(size * size * 4)
  thumbRenderer.readRenderTargetPixels(thumbTarget, 0, 0, size, size, px)
  thumbRenderer.setRenderTarget(prevTarget)
  thumbScene.remove(dino)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4)
  ctx.putImageData(img, 0, 0)
  const url = c.toDataURL()
  thumbs.set(key, url)
  return url
}
