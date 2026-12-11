// The luck roll and the reveal's step ladder.
//  - rollDino: from rarest to commonest, a dino with odds 1 in N wins with
//    probability luck / N; the commonest is the fallback.
//  - revealSteps: the "1 in N" values shown while the result is revealed. It
//    climbs through the pool's lesser odds (jittered so they read as live rolls),
//    then, for big results, a few "ANOTHER ONE?!" upgrades inside the final tier.
import { DINOS, LUCK_LABELS, ZONES } from './config.js'
import { dinoDef } from './state.js'

export function rollDino(zoneId, luck) {
  const pool = [...DINOS[zoneId]].sort((a, b) => b.odds - a.odds)
  for (const d of pool) if (Math.random() < luck / d.odds) return dinoDef(d.id)
  return dinoDef(pool[pool.length - 1].id)
}

// Deeper zones have bigger odds everywhere, so the hype words, the gift box and the name
// blanks are judged against the zone: k = how much bigger its odds are than the Mud's.
const zoneK = (zoneId) => {
  const z = ZONES.find((x) => x.id === zoneId)
  return z ? Math.max(1, z.scale / ZONES[0].scale) : 1
}
export const labelFor = (odds, zoneId) => {
  const k = zoneK(zoneId)
  return [...LUCK_LABELS].reverse().find((l) => odds >= l.min * k) ?? LUCK_LABELS[0]
}

const BOX_ODDS = 150 // the gift box rises from this many odds up (Mud; x zoneK deeper)
const LETTERS_ODDS = 1000 // name blanks from here up

// [{ odds, another, box, letters (0..1 or -1), final }]
export function revealSteps(def) {
  const final = def.odds
  const zk = zoneK(def.zone)
  const BOX_AT = BOX_ODDS * zk
  const LETTERS_AT = LETTERS_ODDS * zk
  const pool = DINOS[def.zone].map((d) => d.odds).sort((a, b) => a - b)
  const below = pool.filter((o) => o < final)
  let values = []
  if (below.length) {
    values.push(below[0])
    // Keep at most 5 intermediate rungs, favouring the higher ones (more suspense up top).
    const mid = below.slice(1)
    const keep = mid.length > 5 ? mid.slice(mid.length - 5) : mid
    for (const o of keep) values.push(o)
  }
  // Jitter each rung (a live-looking roll), keeping the ladder strictly rising.
  values = values.map((o, i) => (i === 0 ? o : Math.round(o * (0.92 + Math.random() * 0.25))))
  for (let i = 1; i < values.length; i++) values[i] = Math.max(values[i], values[i - 1] + 1)
  values = values.filter((o) => o < final)
  const steps = values.map((odds) => ({ odds, another: false }))
  // Upgrades inside the final tier for big pulls.
  if (final >= LETTERS_AT && steps.length) {
    const last = steps[steps.length - 1].odds
    const n = final >= 20000 * zk ? 3 : 2
    for (let i = 1; i <= n; i++) {
      const odds = Math.round(last * Math.pow(final / last, i / (n + 1)) * (0.97 + Math.random() * 0.05))
      if (odds > steps[steps.length - 1].odds && odds < final) steps.push({ odds, another: true })
    }
  }
  steps.push({ odds: final, another: steps.length > 0 && final >= LETTERS_AT, final: true })
  // Box and letters.
  const letterSteps = steps.filter((s) => s.odds >= LETTERS_AT && final >= LETTERS_AT)
  let k = 0
  for (const s of steps) {
    s.box = final >= BOX_AT && s.odds >= BOX_AT
    if (s.odds >= LETTERS_AT && final >= LETTERS_AT) {
      s.letters = s.final ? 1 : 0.12 + (0.55 * k) / Math.max(1, letterSteps.length - 1)
      k++
    } else s.letters = -1
  }
  return steps
}

// Which letters of `name` are visible at fraction f (same order every time for a name).
export function letterMask(name, f) {
  const idx = []
  for (let i = 0; i < name.length; i++) if (name[i] !== ' ') idx.push(i)
  let seed = 0
  for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0
  for (let i = idx.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) >>> 0
    const j = seed % (i + 1)
    ;[idx[i], idx[j]] = [idx[j], idx[i]]
  }
  const show = new Set(idx.slice(0, Math.round(idx.length * Math.max(0, f))))
  return [...name].map((ch, i) => (ch === ' ' ? ' ' : show.has(i) ? ch : '_'))
}
