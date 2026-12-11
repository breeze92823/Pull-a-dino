// Boxity emotes (docs: EMOTES). Boxity draws the picker (bloxity.js registers the feature and
// forwards 'play_emote'); this plays a clip on any player.glb-shaped rig and net.js replicates the
// id so everyone sees it. Clips come from {apiUrl}/v1/avatar/emotes: tracks map bone name ->
// [[t, xDeg, yDeg, zDeg], ...], DEGREE deltas over the bind pose (euler XYZ right-multiplied onto
// the bone's bind quaternion), smoothstep between keys, clamped outside the key range, looping on
// t % len. Unknown ids and bones are ignored; ownership is never checked (Boxity only sends
// entitled ids). It blends in over ~0.1 s and stops when the player moves.
import { Euler, Quaternion } from 'three'
import { apiUrl } from './bloxity.js'

const DEG = Math.PI / 180
const BLEND = 0.1 // s
let catalogue = null // Promise<Map<id, clip>>

export function loadEmotes() {
  catalogue ??= fetch(`${apiUrl()}/v1/avatar/emotes`)
    .then((r) => (r.ok ? r.json() : []))
    .then((json) => {
      const list = Array.isArray(json) ? json : Array.isArray(json?.emotes) ? json.emotes : []
      return new Map(list.filter((e) => e?.id && e?.clip?.tracks).map((e) => [String(e.id), e.clip]))
    })
    .catch(() => new Map())
  return catalogue
}

const smooth = (s) => s * s * (3 - 2 * s)
function sample(keys, t, out) {
  if (!keys.length) return out.set(0, 0, 0)
  if (t <= keys[0][0]) return out.set(keys[0][1], keys[0][2], keys[0][3])
  const last = keys[keys.length - 1]
  if (t >= last[0]) return out.set(last[1], last[2], last[3])
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]
    if (t > b[0]) continue
    const a = keys[i - 1]
    const s = smooth((t - a[0]) / (b[0] - a[0] || 1))
    return out.set(a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s)
  }
  return out
}

// One per character. Create it while the rig is in its bind pose (before the animator moves it).
export function createEmotePlayer(root) {
  const rest = new Map() // bone -> bind quaternion
  root.traverse((o) => {
    if (o.isBone) rest.set(o.name, { bone: o, q: o.quaternion.clone() })
  })
  const e = new Euler(0, 0, 0, 'XYZ')
  const q = new Quaternion()
  const qe = new Quaternion()
  const v = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this } }
  let clip = null
  let time = 0
  let weight = 0
  let stopping = false
  let token = 0
  const touched = new Set()

  function restore() {
    for (const name of touched) {
      const r = rest.get(name)
      if (r) r.bone.quaternion.copy(r.q)
    }
    touched.clear()
  }

  return {
    get playing() {
      return !!clip && !stopping
    },
    async play(id) {
      const mine = ++token
      const next = (await loadEmotes()).get(String(id))
      if (mine !== token || !next) return
      restore()
      clip = next
      time = 0
      weight = 0
      stopping = false
    },
    stop() {
      if (clip) stopping = true
    },
    // After the animator has posed the rig this frame.
    update(dt) {
      if (!clip) return
      weight = stopping ? Math.max(0, weight - dt / BLEND) : Math.min(1, weight + dt / BLEND)
      if (stopping && weight <= 0) {
        clip = null
        restore()
        return
      }
      time += dt
      const len = Number(clip.len) || 1
      if (!clip.loop && time >= len) stopping = true
      const t = clip.loop ? time % len : Math.min(time, len)
      for (const name in clip.tracks) {
        const r = rest.get(name)
        const keys = clip.tracks[name]
        if (!r || !Array.isArray(keys)) continue
        sample(keys, t, v)
        e.set(v.x * DEG, v.y * DEG, v.z * DEG)
        q.copy(r.q).multiply(qe.setFromEuler(e))
        r.bone.quaternion.slerp(q, weight)
        touched.add(name)
      }
    },
  }
}
