// The whole map, built once at load:
//  - the hub: a walled checker-grass plaza with an orange checker path from spawn
//    north to the arch, plots on the west, stations (trails, wheel, harpoons,
//    sell, eggs) on the east, lamps, statues, records boards
//  - the dock and throw pad at the plaza's north edge
//  - the canyon: a long mud floor running north, zone by zone (mud, swamp, tar),
//    with sloped strata walls, grass tops, trees, bushes, logs, bones, rocks, puddles
// Static pieces are baked to one mesh per material; repeated props are instanced.
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ARCH_Z, CANYON, DOCK, HUB, PAD, PATH, PLOTS, SPAWN, STATIONS, ZONES } from './config.js'
import { RAPIER, addFixed } from './physics.js'
import { bake } from './bake.js'
import { fontReady, label, neon, solidBox } from './propkit.js'
import { fbm, mulberry32, paintChecker, paintPlanks, paintText, toTexture } from './textures.js'
import { buildHarpoon } from './harpoon.js'

const rand = mulberry32(31337)
const rnd = (a, b) => a + rand() * (b - a)

// --- Materials (shared, so baking merges by colour) -------------------------------
const matCache = new Map()
function M(color, extra = {}) {
  const key = color + JSON.stringify(extra)
  if (!matCache.has(key)) matCache.set(key, new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...extra }))
  return matCache.get(key)
}
function tex(canvas, { nearest = false, srgb = true } = {}) {
  const t = new CanvasTexture(canvas)
  t.wrapS = t.wrapT = RepeatWrapping
  if (srgb) t.colorSpace = SRGBColorSpace
  if (nearest) t.magFilter = NearestFilter
  t.anisotropy = 8
  return t
}

// Box with UVs in world units (one texture tile = `tile` m), so any size tiles evenly.
function boxGeo(w, h, d, tile = 0) {
  const g = new BoxGeometry(w, h, d)
  if (tile) {
    const uv = g.attributes.uv
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] // +x -x +y -y +z -z
    for (let f = 0; f < 6; f++) {
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v
        uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile)
      }
    }
  }
  return g
}
function put(parent, geo, mat, x, y, z, ry = 0, rx = 0, rz = 0) {
  const m = new Mesh(geo, mat)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  parent.add(m)
  return m
}
const box = (parent, w, h, d, x, y, z, mat, ry = 0, rx = 0, rz = 0) => put(parent, new BoxGeometry(w, h, d), mat, x, y, z, ry, rx, rz)

// --- Canvas painters ----------------------------------------------------------------
function paintBoard(text, { w = 512, h = 128, bg = '#7a4426', fg = '#fff3d6', outline = '#3b1d0e', border = '#5a2e18', font = 64 } = {}) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const draw = () => {
    const x = c.getContext('2d')
    x.fillStyle = bg
    x.fillRect(0, 0, w, h)
    x.fillStyle = 'rgba(0,0,0,0.12)'
    for (let i = 0; i < 4; i++) x.fillRect(0, (h / 4) * i, w, 3)
    x.strokeStyle = border
    x.lineWidth = 10
    x.strokeRect(5, 5, w - 10, h - 10)
    x.font = `700 ${font}px Fredoka, "Arial Black", sans-serif`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.lineJoin = 'round'
    x.lineWidth = font * 0.18
    x.strokeStyle = outline
    const lines = text.split('\n')
    lines.forEach((l, i) => {
      const y = h / 2 + (i - (lines.length - 1) / 2) * font * 1.05
      x.strokeText(l, w / 2, y)
      x.fillStyle = fg
      x.fillText(l, w / 2, y)
    })
  }
  draw()
  return { canvas: c, draw }
}
function paintStripes(a, b, n = 8) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 16
  const x = c.getContext('2d')
  for (let i = 0; i < n; i++) {
    x.fillStyle = i % 2 ? b : a
    x.fillRect((128 / n) * i, 0, 128 / n, 16)
  }
  return c
}
function paintStrata(size = 256) {
  const field = fbm(size, 6, 4, 77)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')
  const img = x.createImageData(size, size)
  const bands = ['#a5503d', '#b45a44', '#9a4836', '#ab5640', '#8f4231', '#b8634b']
  const rgb = bands.map((h) => new Color(h))
  for (let y = 0; y < size; y++) {
    for (let i = 0; i < size; i++) {
      const n = field[y * size + i]
      const band = Math.floor(((y + n * 26) / size) * 9) % bands.length
      const k = 0.85 + n * 0.3
      const col = rgb[band]
      const o = (y * size + i) * 4
      img.data[o] = Math.min(255, col.r * 255 * k)
      img.data[o + 1] = Math.min(255, col.g * 255 * k)
      img.data[o + 2] = Math.min(255, col.b * 255 * k)
      img.data[o + 3] = 255
    }
  }
  x.putImageData(img, 0, 0)
  return c
}
function paintGrain(size = 256, seed = 5) {
  const field = fbm(size, 8, 5, seed)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')
  const img = x.createImageData(size, size)
  for (let i = 0; i < field.length; i++) {
    const v = 200 + field[i] * 55
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
    img.data[i * 4 + 3] = 255
  }
  x.putImageData(img, 0, 0)
  return c
}
function paintWheel(prizes) {
  const s = 512
  const c = document.createElement('canvas')
  c.width = c.height = s
  const x = c.getContext('2d')
  const n = prizes.length
  for (let i = 0; i < n; i++) {
    x.fillStyle = prizes[i].color
    x.beginPath()
    x.moveTo(s / 2, s / 2)
    x.arc(s / 2, s / 2, s / 2 - 10, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2)
    x.fill()
  }
  x.lineWidth = 16
  x.strokeStyle = '#ffd23f'
  x.beginPath()
  x.arc(s / 2, s / 2, s / 2 - 10, 0, Math.PI * 2)
  x.stroke()
  x.fillStyle = '#ffd23f'
  x.beginPath()
  x.arc(s / 2, s / 2, 46, 0, Math.PI * 2)
  x.fill()
  return c
}

// --- Instanced prop helper -------------------------------------------------------------
class Props {
  constructor(scene, geo, mat, max, { shadow = true } = {}) {
    this.mesh = new InstancedMesh(geo, mat, max)
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3)
    this.mesh.castShadow = shadow
    this.mesh.receiveShadow = true
    this.count = 0
    this.max = max
    this.o = new Object3D()
    this.c = new Color()
    scene.add(this.mesh)
  }
  add(x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) {
    if (this.count >= this.max) return
    this.o.position.set(x, y, z)
    this.o.rotation.set(rx, ry, rz)
    this.o.scale.set(sx, sy, sz)
    this.o.updateMatrix()
    this.mesh.setMatrixAt(this.count, this.o.matrix)
    this.mesh.setColorAt(this.count, this.c.set(color))
    this.count++
  }
  done() {
    this.mesh.count = this.count
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor.needsUpdate = true
    this.mesh.computeBoundingSphere()
  }
}

// =====================================================================================
export function buildWorld(scene) {
  const animated = [] // fn(dt, t)
  const zoneSigns = []
  const W = HUB.halfWidth
  const front = HUB.front
  const back = HUB.back

  // --- Hub ground --------------------------------------------------------------------
  const grassTex = tex(paintChecker('#55d24a', '#4bc441', 64), { nearest: true })
  grassTex.repeat.set((W * 2) / (HUB.tile * 2), (back - front) / (HUB.tile * 2))
  const ground = new Mesh(new PlaneGeometry(W * 2 + 8, back - front), new MeshLambertMaterial({ map: grassTex }))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, 0, (front + back) / 2)
  ground.receiveShadow = true
  scene.add(ground)
  addFixed(RAPIER.ColliderDesc.cuboid(W + 4, 1, (back - front) / 2), { x: 0, y: -1, z: (front + back) / 2 })

  const hub = new Group()
  // Paths: orange checker with cream borders (world-unit UVs: 2 m squares).
  const pathMat = new MeshLambertMaterial({ map: tex(paintChecker('#ff9b30', '#ff8a1e', 64), { nearest: true }) })
  const pathMat2 = new MeshLambertMaterial({ map: tex(paintChecker('#ffa840', '#ff9228', 64), { nearest: true }) })
  const edgeMat = M('#f6e6bd')
  function path(x0, z0, x1, z1, mat = pathMat, y = 0.03) {
    const w = Math.abs(x1 - x0)
    const d = Math.abs(z1 - z0)
    const g = boxGeo(w, 0.06, d, 4)
    const m = put(hub, g, mat, (x0 + x1) / 2, y, (z0 + z1) / 2)
    m.receiveShadow = true
    // Borders along the long sides.
    if (d > w) {
      box(hub, 0.5, 0.08, d, x0 - 0.25 * Math.sign(x1 - x0 || 1), 0.04, (z0 + z1) / 2, edgeMat)
      box(hub, 0.5, 0.08, d, x1 + 0.25 * Math.sign(x1 - x0 || 1), 0.04, (z0 + z1) / 2, edgeMat)
    } else {
      box(hub, w, 0.08, 0.5, (x0 + x1) / 2, 0.04, z0 - 0.25, edgeMat)
      box(hub, w, 0.08, 0.5, (x0 + x1) / 2, 0.04, z1 + 0.25, edgeMat)
    }
  }
  const P = PATH.halfWidth
  path(-P, DOCK.from - 0.5, P, back - 6)
  // Spurs to the plots (west) and stations (east), plus a spawn square.
  for (const p of PLOTS) path(p.x + p.w / 2, p.z - PATH.spur, -P, p.z + PATH.spur, pathMat2, 0.02)
  for (const s of STATIONS) if (s.x > 20) path(P, s.z - PATH.spur, s.x - 5, s.z + PATH.spur, pathMat2, 0.02)
  path(-9, SPAWN.z - 2, 9, SPAWN.z + 8, pathMat2, 0.015)
  // Wheel and trails stand on small pads by the arch.
  path(-12, 16 - 3, -P, 16 + 3, pathMat2, 0.02)
  path(P, 16 - 3, 12, 16 + 3, pathMat2, 0.02)

  // --- Walls: red checker blocks with voxel grass tops ---------------------------------
  const wallTex = tex(paintChecker('#b9493b', '#a73f33', 64), { nearest: true })
  const wallMat = new MeshLambertMaterial({ map: wallTex })
  const grassTop = M('#5fe04f')
  const grassDark = M('#46c23c')
  const H = HUB.wall
  const walls = new Group()
  function wall(cx, cz, w, d) {
    const m = put(walls, boxGeo(w, H, d, 4), wallMat, cx, H / 2, cz)
    m.receiveShadow = true
    box(walls, w + 0.8, 1.4, d + 0.8, cx, H + 0.7, cz, grassTop)
    // Grass drips down the faces.
    const along = w > d
    const len = along ? w : d
    for (let t = -len / 2 + 1; t < len / 2 - 1; t += rnd(1.6, 3.2)) {
      const dh = rnd(0.8, 3.2)
      const dw = rnd(1, 2.4)
      for (const s of [-1, 1]) {
        if (along) box(walls, dw, dh, 0.5, cx + t, H - dh / 2 + 0.1, cz + s * (d / 2 + 0.2), rand() < 0.5 ? grassTop : grassDark)
        else box(walls, 0.5, dh, dw, cx + s * (w / 2 + 0.2), H - dh / 2 + 0.1, cz + t, rand() < 0.5 ? grassTop : grassDark)
      }
    }
    solidBox(w / 2, H / 2 + 2, d / 2, cx, H / 2, cz)
  }
  const T = 4
  wall(-W - T / 2, (front + back) / 2, T, back - front + 2 * T)
  wall(W + T / 2, (front + back) / 2, T, back - front + 2 * T)
  wall(0, back + T / 2, W * 2, T)
  const gap = 14
  wall(-(gap + W) / 2, front + T / 2, W - gap, T)
  wall((gap + W) / 2, front + T / 2, W - gap, T)
  scene.add(bake(walls, true))

  // Invisible fence at the plateau edge (the dock opening stays open).
  solidBox((gap - DOCK.halfWidth) / 2, 2, 0.3, -(gap + DOCK.halfWidth) / 2, 1, front + 0.4)
  solidBox((gap - DOCK.halfWidth) / 2, 2, 0.3, (gap + DOCK.halfWidth) / 2, 1, front + 0.4)

  // --- Fences (wood) --------------------------------------------------------------------
  const woodA = M('#8b4a2c')
  const woodB = M('#a65c37')
  function fenceLine(group, x0, z0, x1, z1, { h = 1.5, solid = true, y0 = 0 } = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const n = Math.max(1, Math.round(len / 2.6))
    const yaw = Math.atan2(x1 - x0, z1 - z0)
    for (let i = 0; i <= n; i++) {
      const t = i / n
      box(group, 0.42, h + 0.2, 0.42, x0 + (x1 - x0) * t, y0 + (h + 0.2) / 2, z0 + (z1 - z0) * t, woodA, yaw)
    }
    for (const y of [h * 0.45, h * 0.85]) box(group, 0.16, 0.26, len, (x0 + x1) / 2, y0 + y, (z0 + z1) / 2, woodB, yaw)
    if (solid) {
      const cx = (x0 + x1) / 2
      const cz = (z0 + z1) / 2
      solidBox(0.2, 1.2, len / 2, cx, y0 + 1.2, cz, yaw)
    }
  }
  // Short fence along the plateau edge either side of the dock (visual).
  const edge = new Group()
  fenceLine(edge, -gap, front + 0.5, -DOCK.halfWidth - 0.2, front + 0.5, { solid: false })
  fenceLine(edge, DOCK.halfWidth + 0.2, front + 0.5, gap, front + 0.5, { solid: false })

  // --- Arch -----------------------------------------------------------------------------
  const arch = new Group()
  for (const s of [-1, 1]) {
    box(arch, 1.2, 7, 1.2, s * 5.6, 3.5, ARCH_Z, woodA)
    box(arch, 1.6, 0.5, 1.6, s * 5.6, 0.25, ARCH_Z, M('#6b3a22'))
    solidBox(0.6, 3.5, 0.6, s * 5.6, 3.5, ARCH_Z)
  }
  box(arch, 13.4, 1.0, 1.3, 0, 6.6, ARCH_Z, woodB)
  const archSign = paintBoard('MUD CANYON', { w: 1024, h: 200, font: 120, bg: '#8b4a2c', fg: '#ffd84a' })
  const archMat = new MeshLambertMaterial({ map: new CanvasTexture(archSign.canvas) })
  archMat.map.colorSpace = SRGBColorSpace
  for (const s of [-1, 1]) {
    const p = put(arch, new PlaneGeometry(11, 2.15), archMat, 0, 5.0, ARCH_Z + s * 0.62, s > 0 ? 0 : Math.PI)
    p.userData.noBake = true
  }
  box(arch, 11.6, 2.4, 1.1, 0, 5.0, ARCH_Z, M('#6b3a22'))

  // --- Dock + pad ------------------------------------------------------------------------
  const dock = new Group()
  const plankTex = tex(paintPlanks(256, 6, 9).color)
  const plankMat = new MeshLambertMaterial({ map: plankTex })
  const dockLen = DOCK.from - DOCK.to
  const dg = boxGeo(DOCK.halfWidth * 2, 0.5, dockLen, 3)
  const dm = put(dock, dg, plankMat, 0, DOCK.y - 0.25, (DOCK.from + DOCK.to) / 2)
  dm.receiveShadow = true
  addFixed(RAPIER.ColliderDesc.cuboid(DOCK.halfWidth, 0.25, dockLen / 2), { x: 0, y: DOCK.y - 0.25, z: (DOCK.from + DOCK.to) / 2 })
  // A darker step where the dock meets the grass.
  box(dock, DOCK.halfWidth * 2, 0.32, 1.4, 0, 0.16, DOCK.from + 0.6, M('#5a3020'))
  addFixed(RAPIER.ColliderDesc.cuboid(DOCK.halfWidth, 0.16, 0.7), { x: 0, y: 0.16, z: DOCK.from + 0.6 })
  // Support posts down to the canyon floor under the overhang.
  for (const s of [-1, 1]) for (const z of [front - 2, DOCK.to + 0.6]) box(dock, 0.6, -CANYON.floorY + DOCK.y, 0.6, s * (DOCK.halfWidth - 0.4), (CANYON.floorY + DOCK.y) / 2, z, M('#5a3020'))
  fenceLine(dock, -DOCK.halfWidth, front + 0.5, -DOCK.halfWidth, DOCK.to, { y0: DOCK.y })
  fenceLine(dock, DOCK.halfWidth, front + 0.5, DOCK.halfWidth, DOCK.to, { y0: DOCK.y })
  fenceLine(dock, -DOCK.halfWidth, DOCK.to, DOCK.halfWidth, DOCK.to, { y0: DOCK.y })
  // Pad: yellow disc, orange dashes.
  const padY = DOCK.y + 0.01
  const disc = put(dock, new CircleGeometry(PAD.radius - 0.35, 40), M('#ffd23f', { roughness: 0.6 }), PAD.x, padY + 0.01, PAD.z, 0, -Math.PI / 2)
  disc.receiveShadow = true
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    box(dock, 0.75, 0.05, 0.32, PAD.x + Math.cos(a) * PAD.radius, padY + 0.03, PAD.z + Math.sin(a) * PAD.radius, M('#ff7a1f'), -a + Math.PI / 2)
  }
  const throwHere = label('THROW HERE!', 1.5, { color: '#ffd84a', outline: '#5a2a00' })
  throwHere.position.set(0, DOCK.y + 4.2, DOCK.to - 1)
  scene.add(throwHere)
  // Tutorial arrow over the pad.
  const arrow = new Group()
  const red = M('#ff3b2f', { emissive: '#6a0000', emissiveIntensity: 0.6 })
  box(arrow, 0.7, 1.2, 0.35, 0, 0.9, 0, red)
  const head = new Mesh(new CylinderGeometry(0, 1.0, 1.0, 4), red)
  head.rotation.set(Math.PI, Math.PI / 4, 0)
  head.position.y = 0
  arrow.add(head)
  arrow.position.set(PAD.x, DOCK.y + 4.5, PAD.z)
  scene.add(arrow)
  animated.push((dt, t) => {
    arrow.position.y = DOCK.y + 4.2 + Math.sin(t * 4) * 0.35
    arrow.rotation.y = t * 1.5
  })

  // --- Lamps --------------------------------------------------------------------------------
  const lampPosts = new Group()
  const lanternMat = neon('#ffd36a', 2.2)
  const lampSpots = []
  for (let z = ARCH_Z + 8; z < back - 14; z += 13) for (const s of [-1, 1]) lampSpots.push([s * (P + 1.6), z])
  for (const p of PLOTS) lampSpots.push([p.x + p.w / 2 + 2, p.z - PATH.spur - 1.4])
  for (const [x, z] of lampSpots) {
    box(lampPosts, 0.36, 2.6, 0.36, x, 1.3, z, woodA)
    box(lampPosts, 0.8, 0.2, 0.8, x, 2.7, z, M('#6b3a22'))
    box(lampPosts, 0.62, 0.55, 0.62, x, 3.08, z, lanternMat)
    box(lampPosts, 0.86, 0.18, 0.86, x, 3.44, z, M('#6b3a22'))
  }

  // --- Plots ----------------------------------------------------------------------------------
  const plotGroup = new Group()
  // Every plot's layout (multiplayer: each player in the room owns one, net.js assigns it), and
  // `plotInfo` = YOUR plot, whose coordinate objects plot.js and bench.js hold on to: setMyPlot()
  // copies another plot's coordinates into them in place.
  const plotsInfo = []
  const plotInfo = { slots: [], podium: null, sign: null, index: 0 }
  const pondMat = M('#8fd8ff', { roughness: 0.25 })
  const dirtRim = M('#9a6a3a')
  const dirtIn = M('#4a2f1c')
  PLOTS.forEach((p, idx) => {
    const x0 = p.x - p.w / 2
    const x1 = p.x + p.w / 2
    const z0 = p.z - p.d / 2
    const z1 = p.z + p.d / 2
    fenceLine(plotGroup, x0, z0, x1, z0)
    fenceLine(plotGroup, x0, z1, x1, z1)
    fenceLine(plotGroup, x0, z0, x0, z1)
    fenceLine(plotGroup, x1, z0, x1, p.z - 2.6)
    fenceLine(plotGroup, x1, p.z + 2.6, x1, z1)
    // Gym slab OUTSIDE the plot, in front of the gate (the inside is for dinos only): the
    // round bench pad (a pond-blue circle until the bench is unlocked) and the gold plate.
    const gx = x1 + 4.8 // bench pad centre
    const gz = p.z + 6.8
    box(plotGroup, 9.4, 0.08, 7.4, x1 + 6.2, 0.04, gz, M('#9a96a0'))
    put(plotGroup, new CircleGeometry(2.4, 28), pondMat, gx, 0.1, gz, 0, -Math.PI / 2)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      box(plotGroup, 0.6, 0.06, 0.25, gx + Math.cos(a) * 2.7, 0.1, gz + Math.sin(a) * 2.7, M('#ff9ec7'), -a + Math.PI / 2)
    }
    put(plotGroup, new CylinderGeometry(1.0, 1.0, 0.12, 24), M('#ffd23f'), x1 + 9, 0.12, p.z + 5.6)
    for (const k of [0, 1]) {
      const nx = x0 + 4 + k * 3.2
      const nz = z0 + 3.6
      put(plotGroup, new CylinderGeometry(1.25, 1.0, 0.7, 14), dirtRim, nx, 0.35, nz)
      put(plotGroup, new CylinderGeometry(1.0, 1.0, 0.1, 14), dirtIn, nx, 0.68, nz)
    }
    // Entrance sign on two posts.
    const sx = x1 + 0.6
    const sz = p.z + 4.6
    for (const s of [-1, 1]) box(plotGroup, 0.4, 3.2, 0.4, sx, 1.6, sz + s * 3)
    const board = paintBoard('EMPTY PLOT', { w: 768, h: 180, font: 104 })
    const bt = new CanvasTexture(board.canvas)
    bt.colorSpace = SRGBColorSpace
    const bm = new MeshLambertMaterial({ map: bt })
    const signMesh = new Mesh(new BoxGeometry(0.3, 1.6, 6.6), [M('#7a4426'), M('#7a4426'), M('#7a4426'), M('#7a4426'), M('#7a4426'), M('#7a4426')])
    signMesh.position.set(sx, 2.6, sz)
    scene.add(signMesh)
    for (const s of [-1, 1]) {
      const face = new Mesh(new PlaneGeometry(6.4, 1.5), bm)
      face.position.set(sx + s * 0.16, 2.6, sz)
      face.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2
      scene.add(face)
    }
    // Podium with a screen (your plot shows its income and dino count).
    const px = x1 - 3.2
    const pz = p.z - 5
    put(plotGroup, new CylinderGeometry(1.3, 1.5, 0.4, 20), M('#ff5fb8'), px, 0.2, pz)
    put(plotGroup, new CylinderGeometry(0.9, 1.1, 0.25, 20), M('#ffd23f'), px, 0.5, pz)
    box(plotGroup, 0.3, 2.2, 0.3, px, 1.7, pz, M('#ff9ad4'))
    const screen = paintBoard('---', { w: 256, h: 192, font: 56, bg: '#ff3fae', border: '#ffd23f', outline: '#5a0040' })
    const st = new CanvasTexture(screen.canvas)
    st.colorSpace = SRGBColorSpace
    const screenMesh = new Mesh(new BoxGeometry(0.25, 1.5, 2.0), [new MeshLambertMaterial({ map: st }), M('#c21f8a'), M('#c21f8a'), M('#c21f8a'), M('#c21f8a'), M('#c21f8a')])
    screenMesh.position.set(px, 3.3, pz)
    scene.add(screenMesh)
    const info = { index: idx, center: { x: p.x, z: p.z }, podium: { screen, tex: st }, sign: { board, tex: bt }, slots: [], owner: null, nameTag: null }
    // Dino spots: a 5 x 3 grid in the open middle of the plot (PENS.max = 15), filled from the
    // centre out: the middle row first, then the back row, then the front one. Plot upgrade
    // levels open them one by one.
    for (let i = 0; i < 15; i++) {
      const col = [2, 1, 3, 0, 4][i % 5]
      const row = [1, 2, 0][Math.floor(i / 5)]
      info.slots.push({ x: x0 + 8.5 + col * 3, z: p.z - 4.5 + row * 5 })
    }
    // The plot upgrade pad, outside the fence on the other side of the gate from the bench.
    info.upgrade = { x: x1 + 4.5, z: p.z - 6.5 }
    // The bench spot (the round pad on the slab) and the gold plate that unlocks it.
    info.bench = { x: x1 + 4.8, z: p.z + 6.8 }
    info.plate = { x: x1 + 9, z: p.z + 5.6 }
    info.rect = { x0, x1, z0, z1 }
    info.entrance = { x: x1 + 2.5, z: p.z }
    plotsInfo.push(info)
  })
  // Yours starts as plot 0 (offline / until the server assigns one).
  {
    const first = plotsInfo[0]
    plotInfo.podium = first.podium
    plotInfo.slots = first.slots.map((sp) => ({ ...sp }))
    plotInfo.bench = { ...first.bench }
    plotInfo.plate = { ...first.plate }
    plotInfo.rect = { ...first.rect }
    plotInfo.entrance = { ...first.entrance }
    plotInfo.upgrade = { ...first.upgrade }
    plotInfo.center = { ...first.center }
    const tag = label('YOUR PLOT', 1.1, { color: '#7dff7a', outline: '#0b3a10' })
    tag.position.set(first.center.x, 7, first.center.z)
    scene.add(tag)
    plotInfo.tag = tag
  }
  // Repaints a plot's entrance sign and floating name: yours, another player's, or empty.
  function paintPlot(info) {
    const mine = info.index === plotInfo.index
    const owner = info.owner
    const text = mine ? 'YOUR PLOT' : owner ? `${owner.toUpperCase().slice(0, 12)}'S PLOT` : 'EMPTY PLOT'
    const fresh = paintBoard(text, { w: 768, h: 180, font: text.length > 14 ? 64 : 104 })
    const ctx = info.sign.board.canvas.getContext('2d')
    ctx.clearRect(0, 0, 768, 180)
    ctx.drawImage(fresh.canvas, 0, 0)
    info.sign.tex.needsUpdate = true
    // Another player's name floats over their plot (yours has YOUR PLOT).
    if (info.nameTag) {
      scene.remove(info.nameTag)
      info.nameTag.material.map?.dispose()
      info.nameTag.material.dispose()
      info.nameTag = null
    }
    if (owner && !mine) {
      info.nameTag = label(owner, 1.0, { color: '#ffe14a', outline: '#3a2400' })
      info.nameTag.position.set(info.center.x, 7, info.center.z)
      scene.add(info.nameTag)
    }
    if (!owner && !mine) paintScreen(info, '---')
  }
  function paintScreen(info, text) {
    const draw = paintBoard(text, { w: 256, h: 192, font: 52, bg: '#ff3fae', border: '#ffd23f', outline: '#5a0040' })
    const ctx = info.podium.screen.canvas.getContext('2d')
    ctx.clearRect(0, 0, 256, 192)
    ctx.drawImage(draw.canvas, 0, 0)
    info.podium.tex.needsUpdate = true
  }
  plotsInfo.forEach(paintPlot)

  // --- Stations ------------------------------------------------------------------------------
  const stationGroup = new Group()
  const stations = []
  const dashMat = M('#4fb6ff', { emissive: '#1f6fbf', emissiveIntensity: 0.4 })
  for (const s of STATIONS) {
    const entry = { ...s, spinning: false }
    const g = new Group()
    g.position.set(s.x, 0, s.z)
    g.rotation.y = s.yaw
    const title = label(s.title, 1.3, { color: s.id === 'sell' ? '#ff5a5a' : s.id === 'wheel' ? '#ffd84a' : '#7ec8ff', outline: '#14204a' })
    title.position.set(0, 6.4, 0)
    if (s.id === 'harpoons' || s.id === 'sell') {
      const stripe = tex(paintStripes(s.id === 'sell' ? '#ff4040' : '#3aa0ff', '#ffffff'))
      box(g, 7, 2.2, 2.6, 0, 1.1, 0, woodB)
      box(g, 7.4, 0.3, 3.0, 0, 2.35, 0, woodA)
      for (const sx of [-3.3, 3.3]) box(g, 0.35, 4.6, 0.35, sx, 2.3, -1.4, woodA)
      const aw = new Mesh(new BoxGeometry(8, 0.3, 4.2), new MeshLambertMaterial({ map: stripe }))
      aw.position.set(0, 4.8, 0.4)
      aw.rotation.x = 0.32
      g.add(aw)
      for (let i = 0; i < 8; i++) box(g, 1, 0.5, 0.2, -3.5 + i, 4.0, 2.45, M(i % 2 ? '#ffffff' : s.id === 'sell' ? '#ff4040' : '#3aa0ff'))
      if (s.id === 'harpoons') {
        const ids = ['gold', 'crystal', 'thunder', 'dragon'] // harpoons on show at the stand
        ids.forEach((id, i) => {
          const h = buildHarpoon(id)
          h.position.set(-2.4 + i * 1.6, 3.6, -0.8)
          h.rotation.set(-Math.PI / 2 + 0.2, 0, 0.25)
          h.scale.setScalar(0.9)
          g.add(h)
        })
      } else {
        const coin = new Mesh(new CylinderGeometry(0.7, 0.7, 0.2, 20), M('#ffd23f', { metalness: 0.4, roughness: 0.3 }))
        coin.rotation.x = Math.PI / 2
        coin.position.set(0, 3.4, 0.5)
        coin.userData.live = true
        g.add(coin)
        animated.push((dt, t) => (coin.rotation.z = t * 2))
      }
      solidBox(3.6, 1.2, 1.4, s.x, 1.2, s.z, s.yaw)
    } else if (s.id === 'wheel') {
      put(g, new CylinderGeometry(3.4, 3.6, 0.5, 32), M('#7a3cff'), 0, 0.25, 0)
      put(g, new CylinderGeometry(3.6, 3.6, 0.12, 32), M('#ffd23f'), 0, 0.52, 0)
      box(g, 0.6, 3.2, 0.6, 0, 1.9, -1.2, M('#5a2ac0'))
      const wt = new CanvasTexture(paintWheel([{ color: '#ff4f8f' }, { color: '#ffd23f' }, { color: '#4fd16a' }, { color: '#4fb6ff' }, { color: '#c26cff' }, { color: '#ff8a2e' }, { color: '#3ff0c2' }, { color: '#ff5a5a' }]))
      wt.colorSpace = SRGBColorSpace
      const wheel = new Mesh(new CylinderGeometry(2.6, 2.6, 0.3, 40), [M('#ffd23f'), new MeshLambertMaterial({ map: wt }), M('#ffd23f')])
      wheel.rotation.x = Math.PI / 2
      wheel.position.set(0, 4.0, -0.8)
      wheel.userData.live = true
      g.add(wheel)
      const pointer = new Mesh(new CylinderGeometry(0, 0.45, 0.9, 4), M('#ffffff'))
      pointer.rotation.z = Math.PI
      pointer.position.set(0, 6.8, -0.7)
      g.add(pointer)
      animated.push((dt) => (wheel.rotation.y += dt * (entry.spinning ? 9 : 0.4)))
      solidBox(2, 1.5, 2, s.x, 1.5, s.z, s.yaw)
    } else if (s.id === 'trails') {
      put(g, new CylinderGeometry(3.4, 3.6, 0.5, 32), M('#6a3cff'), 0, 0.25, 0)
      put(g, new CylinderGeometry(3.6, 3.6, 0.12, 32), M('#3ff0ff'), 0, 0.52, 0)
      const bands = ['#ff4f4f', '#ff9a2e', '#ffe04a', '#5ee05e', '#4fb6ff', '#a77bff']
      bands.forEach((c, i) => {
        const tor = new Mesh(new TorusGeometry(2.9 - i * 0.28, 0.15, 6, 28, Math.PI), M(c, { emissive: c, emissiveIntensity: 0.25 }))
        tor.position.set(0, 0.6, -0.6)
        g.add(tor)
      })
      for (const sx of [-2.9, 2.9]) for (let k = 0; k < 3; k++) put(g, new SphereGeometry(0.6 - k * 0.1, 10, 8), M('#ffffff'), sx + (k - 1) * 0.5, 0.9 + k * 0.1, -0.6)
      put(g, new CylinderGeometry(1.2, 1.2, 0.9, 20), M('#ffb02e'), 0, 1.0, 0.4)
      put(g, new CylinderGeometry(1.0, 1.0, 0.4, 20), M('#ff5fb8'), 0, 1.6, 0.4)
      solidBox(2.2, 1.2, 2.2, s.x, 1.2, s.z, s.yaw)
    } else if (s.id === 'eggs') {
      put(g, new CylinderGeometry(3.2, 3.4, 0.6, 24), M('#9a6a3a'), 0, 0.3, 0)
      put(g, new CylinderGeometry(2.8, 2.8, 0.1, 24), M('#c8a070'), 0, 0.62, 0)
      // The three egg types on the stand: Basic, Golden, Rainbow (its colour cycles).
      const eggMats = [M(ZONES[0].color, { roughness: 0.4 }), M('#ffc63a', { metalness: 0.6, roughness: 0.25, emissive: '#7a4a00', emissiveIntensity: 0.25 }), M('#ff5ad1', { roughness: 0.3, emissive: '#ff5ad1', emissiveIntensity: 0.3 }).clone()]
      const rainbow = eggMats[2]
      animated.push((dt, t) => {
        rainbow.color.setHSL((t * 0.15) % 1, 0.85, 0.6)
        rainbow.emissive.copy(rainbow.color)
      })
      eggMats.forEach((mat, i) => {
        const egg = new Mesh(new SphereGeometry(0.8, 14, 12), mat)
        egg.scale.set(1, 1.3, 1)
        egg.position.set(-1.8 + i * 1.8, 1.6, 0)
        egg.userData.live = true
        g.add(egg)
        const dots = new Mesh(new SphereGeometry(0.82, 8, 6), M('#ffffff', { transparent: true, opacity: 0.35 }))
        dots.scale.set(0.6, 0.5, 1.05)
        egg.add(dots)
        animated.push((dt, t) => (egg.rotation.z = Math.sin(t * 2 + i) * 0.12))
      })
      solidBox(3, 1, 3, s.x, 1, s.z, s.yaw)
    }
    // Dashed trigger circle in front of the station.
    const ring = new Group()
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2
      const d = new Mesh(new BoxGeometry(0.7, 0.06, 0.24), dashMat)
      d.position.set(Math.cos(a) * 2.2, 0.08, Math.sin(a) * 2.2)
      d.rotation.y = -a + Math.PI / 2
      ring.add(d)
    }
    const fx = s.x + Math.sin(s.yaw) * 5.6
    const fz = s.z + Math.cos(s.yaw) * 5.6
    ring.position.set(fx, 0, fz)
    scene.add(ring)
    animated.push((dt) => (ring.rotation.y += dt * 0.6))
    // Bake the static parts of the station; animated ones stay separate.
    const liveParts = g.children.filter((c) => c.userData.live)
    for (const o of liveParts) g.remove(o)
    const baked = bake(g, true)
    baked.traverse((o) => o.isMesh && (o.receiveShadow = true))
    g.clear()
    g.add(baked, ...liveParts)
    scene.add(g, title)
    title.position.add(g.position)
    Object.assign(entry, { tx: fx, tz: fz, radius: 2.4, ring })
    stations.push(entry)
  }

  // Plot upgrade pad (yours only; it moves with setMyPlot): a green pad with a big up arrow
  // and a dashed ring that opens the PLOT UPGRADE window.
  const plotUp = { id: 'plot', title: 'UPGRADE PLOT', radius: 2.4, tx: 0, tz: 0 }
  {
    const g = new Group()
    put(g, new CylinderGeometry(2.6, 2.8, 0.3, 28), M('#2f9e3a'), 0, 0.15, 0)
    put(g, new CylinderGeometry(2.6, 2.6, 0.08, 28), M('#7dff6a', { emissive: '#2fbf3a', emissiveIntensity: 0.35 }), 0, 0.32, 0)
    const ring = new Group()
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2
      const d = new Mesh(new BoxGeometry(0.7, 0.06, 0.24), M('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.3 }))
      d.position.set(Math.cos(a) * 2.2, 0.4, Math.sin(a) * 2.2)
      d.rotation.y = -a + Math.PI / 2
      ring.add(d)
    }
    g.add(ring)
    // A floating, bobbing up arrow.
    const arrowUp = new Group()
    const arrowMat = M('#7dff6a', { emissive: '#3fdf3a', emissiveIntensity: 0.5 })
    arrowUp.add(new Mesh(new ConeGeometry(0.9, 1.2, 4), arrowMat))
    const shaft = new Mesh(new BoxGeometry(0.6, 1.1, 0.6), arrowMat)
    shaft.position.y = -1.1
    arrowUp.add(shaft)
    arrowUp.children[0].rotation.y = Math.PI / 4
    g.add(arrowUp)
    const title = label('UPGRADE PLOT', 0.9, { color: '#7dff6a', outline: '#0b3a10' })
    title.position.y = 4.6
    g.add(title)
    scene.add(g)
    animated.push((dt, t) => {
      ring.rotation.y += dt * 0.6
      arrowUp.position.y = 2.6 + Math.sin(t * 2.4) * 0.3
      arrowUp.rotation.y += dt * 1.2
    })
    plotUp.place = (pos) => {
      g.position.set(pos.x, 0, pos.z)
      plotUp.tx = pos.x
      plotUp.tz = pos.z
    }
    plotUp.place(plotInfo.upgrade)
    stations.push(plotUp)
  }

  // --- Statues, title sign, records boards ------------------------------------------------
  const deco = new Group()
  // A huge bone skeleton (decor) in the south-east corner.
  const bone = M('#f4efe2')
  const sk = { x: 40, z: 92 }
  for (let i = 0; i < 7; i++) {
    box(deco, 0.9, 0.9, 1.6, sk.x - 4 + i * 1.6, 4.2 + Math.sin(i * 0.6) * 0.4, sk.z, bone, Math.PI / 2)
    box(deco, 0.4, 2.6, 0.4, sk.x - 4 + i * 1.6, 3.0, sk.z + 1.2, bone, 0, 0.3)
    box(deco, 0.4, 2.6, 0.4, sk.x - 4 + i * 1.6, 3.0, sk.z - 1.2, bone, 0, -0.3)
  }
  box(deco, 3.2, 2.4, 2.4, sk.x + 7.6, 5.4, sk.z, bone)
  box(deco, 2.4, 0.8, 2.2, sk.x + 8.2, 4.0, sk.z, bone)
  box(deco, 0.5, 0.6, 0.5, sk.x + 7.0, 5.9, sk.z + 1.25, M('#222222'))
  box(deco, 0.5, 0.6, 0.5, sk.x + 7.0, 5.9, sk.z - 1.25, M('#222222'))
  for (const dx of [-3, 3]) for (const dz of [-1.4, 1.4]) box(deco, 0.6, 4, 0.6, sk.x + dx, 2, sk.z + dz, bone)
  solidBox(6, 3, 2, sk.x + 1, 3, sk.z)
  scene.add(bake(deco, true))

  const title = paintBoard('DINO HARPOON', { w: 1024, h: 200, font: 128, bg: '#3a2a8a', fg: '#7dff7a', border: '#ffd23f', outline: '#0b1a3a' })
  const tt = new CanvasTexture(title.canvas)
  tt.colorSpace = SRGBColorSpace
  const titleMesh = new Mesh(new PlaneGeometry(22, 4.3), new MeshLambertMaterial({ map: tt }))
  titleMesh.position.set(-(gap + W) / 2, 5, front + T + 0.05)
  scene.add(titleMesh)
  const sub = paintBoard('AIM  •  THROW  •  DISCOVER', { w: 1024, h: 160, font: 84, bg: '#ff8a1e', fg: '#ffffff', border: '#ffd23f', outline: '#5a2a00' })
  const stt = new CanvasTexture(sub.canvas)
  stt.colorSpace = SRGBColorSpace
  const subMesh = new Mesh(new PlaneGeometry(22, 3.4), new MeshLambertMaterial({ map: stt }))
  subMesh.position.set((gap + W) / 2, 5, front + T + 0.05)
  scene.add(subMesh)

  // Records boards (east wall): your own stats, and the server's top players (main.js),
  // redrawn when they change.
  const boards = new Group()
  function wallBoard(z) {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 640
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    box(boards, 0.6, 8.4, 7.4, W - 0.4, 4.6, z, M('#3a2a8a'))
    const mesh = new Mesh(new PlaneGeometry(6.6, 8.2), new MeshLambertMaterial({ map: tex }))
    mesh.position.set(W - 0.75, 4.6, z)
    mesh.rotation.y = -Math.PI / 2
    scene.add(mesh)
    // rows: [[label, value, highlight?]]
    return (heading, rows, footer = '') => {
      const x = canvas.getContext('2d')
      const g = x.createLinearGradient(0, 0, 0, 640)
      g.addColorStop(0, '#5b3fd9')
      g.addColorStop(1, '#2a1a7a')
      x.fillStyle = g
      x.fillRect(0, 0, 512, 640)
      x.fillStyle = '#ffd23f'
      x.fillRect(0, 0, 512, 96)
      x.font = `700 ${heading.length > 14 ? 44 : 56}px Fredoka, sans-serif`
      x.textAlign = 'center'
      x.fillStyle = '#3a1a00'
      x.fillText(heading, 256, 68)
      const step = rows.length > 6 ? 50 : 92
      const font = rows.length > 6 ? 28 : 34
      rows.forEach(([k, v, hi], i) => {
        const y = (rows.length > 6 ? 140 : 160) + i * step
        x.fillStyle = hi ? 'rgba(255,210,63,0.35)' : i % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.16)'
        x.fillRect(20, y - step * 0.62, 472, step * 0.88)
        x.textAlign = 'left'
        x.font = `600 ${font}px Fredoka, sans-serif`
        x.fillStyle = '#cfe0ff'
        x.fillText(k, 40, y)
        x.font = `700 ${font + 6}px Fredoka, sans-serif`
        x.fillStyle = '#ffffff'
        x.textAlign = 'right'
        x.fillText(v, 476, y + 4)
      })
      if (footer) {
        x.textAlign = 'center'
        x.font = '600 28px Fredoka, sans-serif'
        x.fillStyle = '#ffd23f'
        x.fillText(footer, 256, 618)
      }
      tex.needsUpdate = true
    }
  }
  const recordsBoard = wallBoard(14)
  const drawRecords = (rows) => recordsBoard('YOUR RECORDS', rows)
  const drawLeaders = wallBoard(24)
  scene.add(boards)

  // Bake the static hub groups (one mesh per material).
  for (const grp of [hub, edge, arch, dock, lampPosts, plotGroup, stationGroup]) {
    const planes = grp.children.filter((c) => c.userData.noBake)
    for (const pl of planes) {
      grp.remove(pl)
      scene.add(pl)
    }
    const baked = bake(grp, true)
    baked.traverse((o) => o.isMesh && (o.receiveShadow = true))
    scene.add(baked)
  }

  // --- Canyon ------------------------------------------------------------------------------
  const C = CANYON
  const len = C.start - C.end
  const segZ = Math.ceil(len / 6) // ~6 m rows: zone colours blend smoothly over the long run
  const floorGeo = new PlaneGeometry(C.halfWidth * 2 + 12, len, 24, segZ)
  floorGeo.rotateX(-Math.PI / 2)
  floorGeo.translate(0, C.floorY, (C.start + C.end) / 2)
  const fpos = floorGeo.attributes.position
  const fcol = new Float32Array(fpos.count * 3)
  const ca = new Color()
  const cb = new Color()
  const noise = mulberry32(11)
  const zoneFloor = (dist) => {
    // Blend floor colours over 20 m at each zone edge.
    for (let i = 0; i < ZONES.length; i++) {
      const z = ZONES[i]
      if (dist < z.to || i === ZONES.length - 1) {
        ca.set(z.floor[0])
        cb.set(z.floor[1])
        const next = ZONES[i + 1]
        if (next && dist > z.to - 20) {
          const t = (dist - (z.to - 20)) / 20
          ca.lerp(new Color(next.floor[0]), t)
          cb.lerp(new Color(next.floor[1]), t)
        }
        return
      }
    }
  }
  for (let i = 0; i < fpos.count; i++) {
    const x = fpos.getX(i)
    const z = fpos.getZ(i)
    const dist = PAD.z - z
    zoneFloor(dist)
    const blot = Math.sin(x * 0.21 + z * 0.13) * Math.sin(z * 0.07 - x * 0.05) * 0.5 + 0.5
    ca.lerp(cb, blot * 0.7 + noise() * 0.15)
    fcol.set([ca.r, ca.g, ca.b], i * 3)
    // Gentle bumps away from the middle lane.
    fpos.setY(i, C.floorY + (Math.abs(x) > 8 ? Math.sin(x * 0.3) * Math.cos(z * 0.11) * 0.35 : 0))
  }
  floorGeo.setAttribute('color', new Float32BufferAttribute(fcol, 3))
  floorGeo.computeVertexNormals()
  const grainTex = tex(paintGrain(256, 9), { srgb: true })
  grainTex.repeat.set(5, len / 14)
  const floor = new Mesh(floorGeo, new MeshLambertMaterial({ vertexColors: true, map: grainTex }))
  floor.receiveShadow = true
  scene.add(floor)
  addFixed(RAPIER.ColliderDesc.cuboid(C.halfWidth + 6, 1, len / 2), { x: 0, y: C.floorY - 1, z: (C.start + C.end) / 2 })

  const canyon = new Group()
  // Front cliff under the plateau edge.
  const strataTex = tex(paintStrata(256))
  const strataMat = new MeshLambertMaterial({ map: strataTex })
  put(canyon, boxGeo(C.halfWidth * 2 + 12, -C.floorY + 0.01, 4, 8), strataMat, 0, C.floorY / 2, front - 2)
  // Sloped walls with grass on top, and flat grass beyond.
  const slope = 0.26
  const wallH = C.wallTop
  for (const s of [-1, 1]) {
    const g = boxGeo(8, wallH / Math.cos(slope) + 2, len, 8)
    const m = put(canyon, g, strataMat, s * (C.halfWidth + 4 + Math.tan(slope) * wallH * 0.5), C.floorY + wallH / 2, (C.start + C.end) / 2, 0, 0, -s * slope)
    m.receiveShadow = true
    const topY = C.floorY + wallH
    const lipX = s * (C.halfWidth + Math.tan(slope) * wallH + 1.5)
    box(canyon, 5, 1.2, len, lipX, topY + 0.2, (C.start + C.end) / 2, grassTop)
    put(canyon, new PlaneGeometry(90, len), M('#56cc49'), s * (C.halfWidth + Math.tan(slope) * wallH + 45), topY + 0.1, (C.start + C.end) / 2, 0, -Math.PI / 2)
  }
  // Far end cliff.
  put(canyon, boxGeo(C.halfWidth * 2 + 20, wallH + 4, 6, 8), strataMat, 0, C.floorY + wallH / 2, C.end + 2)
  // Zone lines across the floor, posts at each tier, a big name sign at each zone start and
  // small shared II / III signs (labels are canvas textures: one per zone, not per sign).
  const lineMat = M('#f4f0e6', { roughness: 0.9 })
  for (const z of ZONES) {
    z.tiers.forEach((d, ti) => {
      const wz = PAD.z - d
      if (d > 0) box(canyon, C.halfWidth * 2 + 4, 0.08, ti === 0 ? 0.9 : 0.45, 0, C.floorY + 0.05, wz, lineMat)
      if (d > 0 || ti > 0) {
        for (const s of [-1, 1]) {
          box(canyon, 0.5, ti === 0 ? 5 : 4, 0.5, s * (C.halfWidth - 3), C.floorY + (ti === 0 ? 2.5 : 2), wz, woodA)
          zoneSigns.push({ x: s * (C.halfWidth - 3), y: C.floorY + (ti === 0 ? 6.4 : 5), z: wz, ti, zone: z })
        }
      }
    })
  }
  scene.add(bake(canyon, false))
  const signProto = new Map()
  for (const s of zoneSigns) {
    const key = s.ti === 0 ? s.zone.id : s.ti
    if (!signProto.has(key)) signProto.set(key, s.ti === 0 ? label(s.zone.name, 2.4, { color: '#ffffff', outline: s.zone.color }) : label(['I', 'II', 'III'][s.ti], 1.5, { color: '#ffffff', outline: '#3a4a6a' }))
    const proto = signProto.get(key)
    const l = proto.parent ? proto.clone() : proto // clones share the texture
    l.position.set(s.x, s.y, s.z)
    scene.add(l)
    // label() refits its own sprite once the font loads; copy that size to the clones.
    if (l !== proto) fontReady.then(() => l.scale.copy(proto.scale))
  }

  // --- Canyon props (instanced, one set per ~600 m chunk so far chunks are culled) ---------
  const blobGeo = new IcosahedronGeometry(1, 1)
  const gemGeo = new IcosahedronGeometry(1, 0)
  const trunkGeo = new CylinderGeometry(0.6, 0.8, 1, 7)
  trunkGeo.translate(0, 0.5, 0)
  const coneGeo = new CylinderGeometry(0, 1, 1, 7)
  coneGeo.translate(0, 0.5, 0)
  const logGeo = new CylinderGeometry(0.6, 0.6, 1, 10)
  logGeo.rotateZ(Math.PI / 2)
  const boneParts = [new CylinderGeometry(0.18, 0.18, 1.6, 6).rotateZ(Math.PI / 2)]
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.2, 0.2]) boneParts.push(new SphereGeometry(0.28, 8, 6).translate(sx, 0, sz))
  const boneGeo = mergeGeometries(boneParts.map((g) => g.deleteAttribute('uv') && g))
  const puddleGeo = new CircleGeometry(1, 20).rotateX(-Math.PI / 2)
  const glowGeo = new BoxGeometry(1, 1, 1)
  const lam = (o = {}) => new MeshLambertMaterial({ flatShading: true, ...o })
  const mats = { solid: lam(), puddle: new MeshStandardMaterial({ roughness: 0.15, metalness: 0.1 }), glow: neon('#ffffff', 2.6) }
  const CHUNK = 600
  const chunkSets = []
  function propsAt(dist) {
    const i = Math.max(0, Math.floor(dist / CHUNK))
    if (!chunkSets[i]) {
      chunkSets[i] = {
        trunks: new Props(scene, trunkGeo, mats.solid, 260),
        cones: new Props(scene, coneGeo, mats.solid, 260),
        leaves: new Props(scene, blobGeo, mats.solid, 760),
        bushes: new Props(scene, blobGeo, mats.solid, 340, { shadow: false }),
        berries: new Props(scene, gemGeo, mats.solid, 500, { shadow: false }),
        gems: new Props(scene, gemGeo, mats.solid, 300),
        logs: new Props(scene, logGeo, mats.solid, 50),
        bones: new Props(scene, boneGeo, mats.solid, 50),
        rocks: new Props(scene, gemGeo, mats.solid, 160),
        puddles: new Props(scene, puddleGeo, mats.puddle, 120, { shadow: false }),
        glow: new Props(scene, glowGeo, mats.glow, 260, { shadow: false }),
      }
    }
    return chunkSets[i]
  }
  const zoneOf = (dist) => ZONES.find((z) => dist < z.to) ?? ZONES[ZONES.length - 1]
  const RAINBOW = ['#ff5a5a', '#ffb02e', '#ffe040', '#5fe05a', '#4fb6ff', '#a77bff']

  // One tree-like prop of the zone's style at (x, z).
  function tree(x, z, zone, P, scale = 1) {
    const y = C.floorY
    const L = zone.look
    const h = rnd(4, 7) * scale * (L.big ?? 1)
    const leaf = (k) => L.leaves[k % 3]
    switch (L.tree) {
      case 'dead': {
        P.trunks.add(x, y, z, 0.6 * scale, h, 0.6 * scale, L.trunk, rnd(0, 6), rnd(-0.1, 0.1))
        for (let k = 0; k < 3; k++) P.trunks.add(x, y + h * rnd(0.5, 0.85), z, 0.3 * scale, h * 0.4, 0.3 * scale, L.trunk, rnd(0, 6), rnd(0.6, 1.1))
        if (L.glow && rand() < 0.5) P.glow.add(x + rnd(-1, 1), y + h * rnd(0.6, 1), z + rnd(-1, 1), 0.35, 0.35, 0.35, L.glow, rnd(0, 6), rnd(0, 6))
        return
      }
      case 'pine': {
        P.trunks.add(x, y, z, 0.5 * scale, h * 0.4, 0.5 * scale, L.trunk)
        for (let k = 0; k < 3; k++) {
          const r = (2.6 - k * 0.7) * scale
          P.cones.add(x, y + h * (0.25 + k * 0.22), z, r, h * 0.38, r, leaf(k === 2 ? 2 : 0), rnd(0, 6))
        }
        return
      }
      case 'palm': {
        const lean = rnd(-0.3, 0.3)
        P.trunks.add(x, y, z, 0.45 * scale, h * 1.3, 0.45 * scale, L.trunk, 0, 0, lean)
        const tx = x - Math.sin(lean) * h * 1.3
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2
          P.leaves.add(tx + Math.cos(a) * 1.6 * scale, y + h * 1.3, z + Math.sin(a) * 1.6 * scale, 2.2 * scale, 0.35 * scale, 0.8 * scale, leaf(k), -a, 0, -0.35)
        }
        if (rand() < 0.5) P.berries.add(tx, y + h * 1.25, z, 0.4, 0.4, 0.4, '#7a5a2a')
        return
      }
      case 'bamboo': {
        for (let k = 0; k < 4; k++) {
          const bh = h * rnd(1.1, 1.8)
          const bx = x + rnd(-1.2, 1.2)
          const bz = z + rnd(-1.2, 1.2)
          P.trunks.add(bx, y, bz, 0.22, bh, 0.22, L.trunk, 0, rnd(-0.06, 0.06))
          P.leaves.add(bx, y + bh, bz, 0.9, 0.3, 0.6, leaf(k), rnd(0, 6))
        }
        return
      }
      case 'mushroom': {
        const r = rnd(1.6, 3) * scale
        P.trunks.add(x, y, z, 0.5 * scale, h * 0.55, 0.5 * scale, L.trunk)
        P.leaves.add(x, y + h * 0.55, z, r, r * 0.45, r, leaf(Math.floor(rand() * 3)), rnd(0, 6))
        for (let k = 0; k < 4; k++) P.berries.add(x + rnd(-r, r) * 0.6, y + h * 0.55 + r * 0.3, z + rnd(-r, r) * 0.6, 0.25, 0.25, 0.25, '#ffffff')
        if (L.glow && rand() < 0.4) P.glow.add(x, y + 0.2, z, 0.5, 0.3, 0.5, L.glow)
        return
      }
      case 'cactus': {
        P.trunks.add(x, y, z, 0.55 * scale, h * 0.7, 0.55 * scale, L.trunk)
        for (const sd of [-1, 1]) {
          if (rand() < 0.7) {
            const ay = y + h * rnd(0.25, 0.45)
            P.trunks.add(x + sd * 0.9 * scale, ay, z, 0.35 * scale, 0.35, 0.35 * scale, L.trunk, 0, 0, sd * Math.PI / 2)
            P.trunks.add(x + sd * 1.1 * scale, ay, z, 0.35 * scale, h * 0.3, 0.35 * scale, L.trunk)
          }
        }
        return
      }
      case 'crystal': {
        const n = 2 + Math.floor(rand() * 3)
        for (let k = 0; k < n; k++) {
          const r = rnd(0.6, 1.3) * scale
          const col = L.rainbow ? RAINBOW[Math.floor(rand() * RAINBOW.length)] : leaf(k)
          P.gems.add(x + rnd(-1.5, 1.5), y + r * 1.4, z + rnd(-1.5, 1.5), r, r * rnd(2.2, 3.6), r, col, rnd(0, 6), rnd(-0.3, 0.3), rnd(-0.3, 0.3))
        }
        if (L.glow) P.glow.add(x, y + 0.04, z, 2.2, 0.06, 2.2, L.rainbow ? RAINBOW[Math.floor(rand() * RAINBOW.length)] : L.glow, rnd(0, 6))
        return
      }
      case 'coral': {
        for (let k = 0; k < 5; k++) {
          const ch = h * rnd(0.3, 0.7)
          P.trunks.add(x + rnd(-1.2, 1.2), y, z + rnd(-1.2, 1.2), 0.35, ch, 0.35, leaf(k), rnd(0, 6), rnd(-0.5, 0.5), rnd(-0.5, 0.5))
        }
        P.bushes.add(x, y + 0.6, z, 1.8, 0.9, 1.6, leaf(1), rnd(0, 6))
        return
      }
      case 'acacia': {
        P.trunks.add(x, y, z, 0.5 * scale, h, 0.5 * scale, L.trunk, 0, rnd(-0.12, 0.12))
        P.leaves.add(x, y + h + 0.4, z, 4 * scale, 0.7 * scale, 3.2 * scale, leaf(0), rnd(0, 6))
        return
      }
      case 'candy': {
        P.trunks.add(x, y, z, 0.22 * scale, h, 0.22 * scale, L.trunk)
        const r = rnd(1.1, 1.8) * scale
        P.leaves.add(x, y + h + r * 0.6, z, r, r, r * 0.35, leaf(Math.floor(rand() * 3)), rnd(0, 6))
        return
      }
      case 'pillar': {
        const ph = h * rnd(0.6, 1.3)
        P.trunks.add(x, y, z, 0.9 * scale, ph, 0.9 * scale, L.trunk, rnd(0, 6), rnd(-0.08, 0.08))
        if (rand() < 0.6) P.rocks.add(x, y + ph + 0.3, z, 1.4 * scale, 0.5, 1.4 * scale, L.trunk, rnd(0, 6))
        else P.rocks.add(x + rnd(-2, 2), y + 0.4, z + rnd(-2, 2), 1, 0.7, 0.9, L.trunk, rnd(0, 6))
        if (rand() < 0.5) P.leaves.add(x, y + ph * 0.5, z, 1.2, ph * 0.4, 1.2, leaf(0), rnd(0, 6))
        return
      }
      case 'spire': {
        const sh = h * rnd(0.8, 1.8)
        P.cones.add(x, y, z, rnd(1.4, 2.4) * scale, sh, rnd(1.4, 2.4) * scale, leaf(Math.floor(rand() * 3)), rnd(0, 6))
        if (L.glow && rand() < 0.6) P.glow.add(x + rnd(-1, 1), y + sh * rnd(0.2, 0.6), z, 0.2, sh * 0.3, 0.2, L.glow, rnd(0, 6), rnd(-0.3, 0.3))
        return
      }
      case 'cloud': {
        for (let k = 0; k < 4; k++) P.leaves.add(x + rnd(-2, 2), y + rnd(0.6, 2.5), z + rnd(-2, 2), rnd(1.4, 2.6), rnd(1, 1.6), rnd(1.4, 2.2), leaf(k), rnd(0, 6))
        return
      }
      default: {
        // leafy / swampy
        const swampy = L.tree === 'swampy'
        const lean = rnd(-0.15, 0.15)
        P.trunks.add(x, y, z, 0.7 * scale, h, 0.7 * scale, L.trunk, 0, lean)
        const n = 4 + Math.floor(rand() * 3)
        for (let k = 0; k < n; k++) {
          const r = rnd(1.4, 2.4) * scale * (L.big ?? 1)
          P.leaves.add(x + rnd(-1.8, 1.8) * scale + lean * h, y + h + rnd(-0.5, 1.4) * scale, z + rnd(-1.8, 1.8) * scale, r, r * (swampy ? 1.2 : 0.8), r, leaf(k), rnd(0, 6))
        }
        if (swampy) for (let k = 0; k < 5; k++) P.leaves.add(x + rnd(-2, 2), y + h - 1.5, z + rnd(-2, 2), 0.3, 1.8, 0.3, leaf(2))
      }
    }
  }
  function bush(x, z, zone, P) {
    const y = C.floorY
    const L = zone.look
    const r = rnd(0.8, 1.5)
    P.bushes.add(x, y + r * 0.4, z, r * 1.3, r * 0.75, r, L.bush, rnd(0, 6))
    P.bushes.add(x + r * 0.8, y + r * 0.3, z + rnd(-0.4, 0.4), r * 0.9, r * 0.6, r * 0.8, L.bush, rnd(0, 6))
    if (L.berries) for (let k = 0; k < 5; k++) P.berries.add(x + rnd(-r, r * 1.4), y + r * rnd(0.5, 0.9), z + rnd(-r * 0.7, r * 0.7), 0.18, 0.18, 0.18, '#e8283a')
  }
  const natural = new Set(['leafy', 'swampy', 'pine', 'palm', 'bamboo', 'acacia', 'mushroom'])
  for (let z = C.start - 14; z > C.end + 10; z -= rnd(3, 6)) {
    const dist = PAD.z - z
    const zone = zoneOf(dist)
    const L = zone.look
    const P = propsAt(dist)
    // Trees near the walls, bushes and props everywhere off the middle lane.
    for (const s of [-1, 1]) {
      if (rand() < 0.55) tree(s * rnd(17, C.halfWidth + 2), z + rnd(-2, 2), zone, P, rnd(0.8, 1.25))
      if (rand() < 0.35) bush(s * rnd(7, C.halfWidth), z + rnd(-2, 2), zone, P)
    }
    if (natural.has(L.tree) && rand() < 0.18) {
      const x = rnd(-24, 24)
      P.logs.add(x, C.floorY + 0.45, z, rnd(2.5, 4), 0.75, 0.75, L.trunk, rnd(0, Math.PI))
      P.bushes.add(x, C.floorY + 0.95, z, 0.9, 0.25, 0.5, L.bush)
    }
    if (rand() < 0.16) P.bones.add(rnd(-26, 26), C.floorY + 0.2, z + rnd(-2, 2), rnd(0.8, 1.4), 1, 1, '#f4efe2', rnd(0, 6))
    if (rand() < 0.3) {
      const r = rnd(0.7, 2)
      const x = rnd(-28, 28)
      P.rocks.add(x, C.floorY + r * 0.3, z, r * 1.3, r * 0.8, r, L.rock, rnd(0, 6))
      if (natural.has(L.tree) && rand() < 0.6) P.bushes.add(x, C.floorY + r * 0.85, z, r * 1.1, r * 0.25, r * 0.9, L.bush)
    }
    if (rand() < 0.35) {
      const r = rnd(2, 5)
      P.puddles.add(rnd(-26, 26), C.floorY + 0.06, z, r * 1.4, 1, r, L.puddle, rnd(0, 6))
    }
    if (L.glow && L.tree !== 'crystal' && rand() < 0.4) {
      // Glowing floor cracks: lava, goo, neon lines, lightning scars...
      const x = rnd(-26, 26)
      for (let k = 0; k < 3; k++) P.glow.add(x + k * 0.9, C.floorY + 0.03, z + rnd(-0.5, 0.5), rnd(1.2, 2.6), 0.05, 0.18, L.glow, rnd(-1, 1))
    }
  }
  // Trees along the canyon rims (grass on top) and behind the hub walls (skyline).
  for (let z = C.start; z > C.end; z -= rnd(6, 12)) {
    const P = propsAt(PAD.z - z)
    for (const s of [-1, 1]) {
      const x = s * rnd(C.halfWidth + 8, C.halfWidth + 30)
      const y = C.floorY + C.wallTop
      const h = rnd(4, 8)
      P.trunks.add(x, y, z, 0.8, h, 0.8, '#7a5232')
      P.leaves.add(x, y + h + 1, z, 3, 2, 3, '#3fbf4f', rnd(0, 6))
    }
  }
  const hubP = propsAt(0)
  for (let i = 0; i < 46; i++) {
    const side = i % 4
    const t = rand()
    let x
    let z
    if (side === 0) [x, z] = [-W - rnd(10, 26), front + t * (back - front)]
    else if (side === 1) [x, z] = [W + rnd(10, 26), front + t * (back - front)]
    else [x, z] = [-W + t * W * 2, back + rnd(10, 26)]
    const h = rnd(10, 15)
    hubP.trunks.add(x, 0, z, 1.0, h, 1.0, '#7a5232')
    hubP.leaves.add(x, h + 1.2, z, 4, 2.6, 4, '#4fd04a', rnd(0, 6))
    hubP.leaves.add(x, h + 3.2, z, 2.8, 1.8, 2.8, '#5fe04f', rnd(0, 6))
  }
  for (const set of chunkSets) if (set) for (const p of Object.values(set)) p.done()

  // --- Clouds -------------------------------------------------------------------------------
  scene.add(makeClouds())

  return {
    stations,
    plot: plotInfo,
    plots: plotsInfo,
    // Makes plot `i` yours: its coordinates go into the objects plot.js / bench.js hold (in
    // place), the YOUR PLOT tag and podium screen follow. Returns false when it already is.
    setMyPlot(i) {
      const next = plotsInfo[i]
      if (!next || i === plotInfo.index) return false
      const prev = plotsInfo[plotInfo.index]
      plotInfo.index = i
      next.slots.forEach((sp, k) => Object.assign(plotInfo.slots[k], sp))
      Object.assign(plotInfo.bench, next.bench)
      Object.assign(plotInfo.plate, next.plate)
      Object.assign(plotInfo.rect, next.rect)
      Object.assign(plotInfo.entrance, next.entrance)
      Object.assign(plotInfo.upgrade, next.upgrade)
      plotUp.place(next.upgrade)
      Object.assign(plotInfo.center, next.center)
      plotInfo.podium = next.podium
      plotInfo.tag.position.set(next.center.x, 7, next.center.z)
      next.owner = null
      paintPlot(prev)
      paintPlot(next)
      return true
    },
    // Another player's name on plot `i` (null = empty).
    setPlotOwner(i, name) {
      const info = plotsInfo[i]
      if (!info || info.owner === (name || null)) return
      info.owner = name || null
      paintPlot(info)
    },
    // The podium screen of plot `i` (another player's: their dino count).
    setPlotScreenAt(i, text) {
      if (plotsInfo[i] && i !== plotInfo.index) paintScreen(plotsInfo[i], text)
    },
    throwHere,
    arrow,
    drawRecords,
    drawLeaders,
    zoneOf,
    // The plot podium screen.
    setPlotScreen(text) {
      paintScreen(plotsInfo[plotInfo.index], text)
    },
    update(dt, t) {
      for (const fn of animated) fn(dt, t)
    },
  }
}

function makeClouds() {
  const r = mulberry32(2024)
  const geo = new IcosahedronGeometry(1, 2)
  const mat = new MeshLambertMaterial({ color: '#ffffff', emissive: '#dcebff', emissiveIntensity: 0.6, fog: false })
  const group = new Group()
  for (let i = 0; i < 26; i++) {
    const ang = i < 18 ? -Math.PI / 2 + (r() - 0.5) * Math.PI * 1.1 : r() * Math.PI * 2
    const dist = 220 + r() * 200
    const cloud = new Group()
    const puffs = 5 + Math.floor(r() * 4)
    const len = 22 + r() * 26
    for (let p = 0; p < puffs; p++) {
      const t = p / (puffs - 1) - 0.5
      const rr = (1 - Math.abs(t) * 1.1) * (9 + r() * 6)
      const puff = new Mesh(geo, mat)
      puff.scale.set(rr, rr * 0.82, rr)
      puff.position.set(t * len, rr * 0.25 + r() * 3, (r() - 0.5) * 8)
      cloud.add(puff)
    }
    cloud.position.set(Math.cos(ang) * dist, 50 + r() * 60, Math.sin(ang) * dist - 150)
    cloud.lookAt(0, cloud.position.y, -150)
    group.add(cloud)
  }
  return bake(group, false) // one draw call for the whole sky
}
