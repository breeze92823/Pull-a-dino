// Progression simulator + calibrator for src/zones.js.
//
//   node tools/econ-sim.mjs            simulate with the current CAL and print the timeline
//   node tools/econ-sim.mjs --fit      fit CAL to the targets and print it
//   node tools/econ-sim.mjs --write    fit and write CAL into src/zones.js
//
// The bot is a decent player: stops the meter in [0.65, 1], claims gifts and free wheel
// spins, buys the next harpoon / trail / plot slot as soon as it can, keeps its best dinos
// on the plot, never buys per-throw offers. Targets: reach zone n+1 at
// 20 x (1.1^n - 1) minutes, so zone 2 at 2 min and zone 30 at ~5 h, every zone ~10%
// slower than the last.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { CAL, ECON, ZONE_LEN, TIER_LUCK, buildZones, distForPower, incomeFor } from '../src/zones.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const configSrc = readFileSync(join(root, 'src/config.js'), 'utf8')

// Harpoon luck % and trail luck from config.js (it needs Vite's import.meta.env, so parse it).
const HARP_PCT = [...configSrc.matchAll(/^\s*\['[a-z]+', '[^']+', (\d+), /gm)].map((m) => +m[1])
const TRAIL_LUCK = [...configSrc.matchAll(/^\s*\{ id: '[a-z]+', name: '[^']+ Trail', price: [\de.]+, luck: ([\d.]+)/gm)].map((m) => +m[1])
// Dino Index: each zone whose whole pool has been found adds this much to all income.
const INDEX_BONUS = +(configSrc.match(/INDEX_ZONE_BONUS = ([\d.]+)/)?.[1] ?? 0)
const NZ = 30
const TARGET = (n) => 20 * (Math.pow(1.1, n) - 1) * 60 // s to reach zone index n
const harpTarget = (i) => TARGET((29 * i) / (HARP_PCT.length - 1))
const trailTarget = (i) => TARGET([0, 4, 10, 16, 22, 27][i] ?? 28)
const PENS = { start: 3, max: 10, price: 2500, growth: 2.6 }
const BEGINNER = 15 * 60
const REACH = (n) => 1.15 + (0.95 * n) / 29 // thresholds sit above the plain power curve (super throws and range boosts reach a zone first); less so early on

function rng(seed) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function simulate(cal, { seed = 1, hours = 6.5, log = false } = {}) {
  const R = rng(seed)
  const { zones, dinos } = buildZones(cal)
  const pools = zones.map((z) => [...dinos[z.id]].sort((a, b) => b.odds - a.odds))
  const hPrice = (i) => cal.harpoon[i]
  const tPrice = (i) => cal.trail[i]
  let t = 0
  let power = 10
  let money = 0
  let earned = 0
  let harp = 0
  let trail = 0
  let slots = PENS.start
  let plot = [] // incomes, best first
  let superCount = 0
  let superReady = false
  let nextGift = 300
  let nextWheel = 900
  let boosts = [] // { kind, mult, until }
  let nextLuck = 1
  const arrival = new Array(NZ).fill(Infinity)
  arrival[0] = 0
  const harpAt = new Array(HARP_PCT.length).fill(Infinity)
  harpAt[0] = 0
  const trailAt = new Array(TRAIL_LUCK.length).fill(Infinity)
  trailAt[0] = 0
  const luckSum = new Array(NZ).fill(0)
  const luckN = new Array(NZ).fill(0)
  const earnedAt = [] // [t, earned]
  const powerAt = []
  const zoneIncome = new Array(NZ).fill(0)
  const found = zones.map(() => new Set()) // dino ids found per zone
  let done = 0 // zones with every dino found
  const income = () => plot.reduce((s, x) => s + x, 0) * (1 + INDEX_BONUS * done)
  const bm = (kind) => boosts.filter((b) => b.kind === kind && b.until > t).reduce((m, b) => m * b.mult, 1)

  while (t < hours * 3600) {
    // --- throw ---
    const v = 0.65 + R() * 0.35
    const q = (v >= 0.9 ? 1 : v >= 0.72 ? 0.86 : 0.68) * (0.92 + v * 0.08)
    const hp = Math.pow(ECON.harpoonPowerGrowth, harp)
    power += Math.max(1, Math.round(ECON.gainBase * hp * v))
    let luckMul = nextLuck
    nextLuck = 1
    let powMul = bm('dist')
    if (superReady) {
      luckMul *= 3
      powMul *= 1.5
      superReady = false
      superCount = 0
    } else if (++superCount >= 15) superReady = true
    let dist = distForPower(power * powMul, cal) * q * (1 + (R() * 2 - 1) * 0.06)
    dist = Math.min(ZONE_LEN * NZ - 1, Math.max(12, dist))
    const zi = Math.min(NZ - 1, Math.floor(dist / ZONE_LEN))
    const tier = Math.min(2, Math.floor((dist - zi * ZONE_LEN) / (ZONE_LEN / 3)))
    const standing = (1 + HARP_PCT[harp] / 100) * TRAIL_LUCK[trail] * (t < BEGINNER ? 2 : 1) * bm('luck')
    const luck = (1 + 0.045 * dist) * TIER_LUCK[tier] * standing * luckMul
    if (t < arrival[zi]) {
      arrival[zi] = t
      zoneIncome[zi] = income()
    }
    for (let k = zi - 1; k > 0; k--) if (arrival[k] > t) arrival[k] = t
    // typical luck (no one-off multipliers) for pool scaling
    luckSum[zi] += Math.log((1 + 0.045 * dist) * TIER_LUCK[tier] * (1 + HARP_PCT[harp] / 100) * TRAIL_LUCK[trail])
    luckN[zi]++
    // --- roll ---
    const pool = pools[zi]
    let got = pool[pool.length - 1]
    for (const d of pool) if (R() < luck / d.odds) { got = d; break }
    if (!found[zi].has(got.id)) {
      found[zi].add(got.id)
      if (found[zi].size === pool.length) done++
    }
    const inc = incomeFor(got.odds, zones[zi].cash)
    plot.push(inc)
    plot.sort((a, b) => b - a)
    plot = plot.slice(0, slots)
    // --- time for this throw ---
    const flight = Math.min(6.5, 1.25 + dist / 400)
    const steps = Math.min(7, pool.filter((d) => d.odds < got.odds).length)
    const dt = (3 + flight + 1 + (1.5 + 0.6 * steps) + 1) * 1.1
    t += dt
    const gain = income() * dt
    money += gain
    earned += gain
    earnedAt.push([t, earned])
    powerAt.push([t, power])
    if (log && (earnedAt.length % 150 === 0)) console.log(`${(t / 60).toFixed(0).padStart(4)}m zone ${zi + 1} harpoon ${harp + 1} slots ${slots} income ${income().toExponential(2)} plot ${plot.map((x) => x.toExponential(1)).join(' ')}`)
    // --- gifts and wheel ---
    if (t >= nextGift) {
      nextGift = t + 300
      const r = R()
      if (r < 0.45) money += Math.max(200, income() * 60)
      else if (r < 0.8) boosts.push({ kind: 'luck', mult: 2, until: t + 180 })
      else power += Math.max(10, Math.round(power * 0.1))
    }
    if (t >= nextWheel) {
      nextWheel = t + 900
      const r = R() * 100
      if (r < 16) money += Math.max(1500, income() * 900)
      else if (r < 33) {} // training
      else if (r < 42) nextLuck = 100
      else if (r < 59) boosts.push({ kind: 'luck', mult: 1.5, until: t + 300 })
      else if (r < 75) power += Math.max(5, Math.round(power * 0.25))
      else if (r < 92) boosts.push({ kind: 'dist', mult: 1.5, until: t + 300 })
      else boosts.push({ kind: 'luck', mult: 2, until: t + 900 })
    }
    boosts = boosts.filter((b) => b.until > t)
    // --- shopping ---
    for (let again = true; again; ) {
      again = false
      if (harp + 1 < HARP_PCT.length && money >= hPrice(harp + 1)) {
        money -= hPrice(++harp)
        harpAt[harp] = t
        again = true
      } else if (trail + 1 < TRAIL_LUCK.length && money >= tPrice(trail + 1)) {
        money -= tPrice(++trail)
        trailAt[trail] = t
        again = true
      } else if (slots < PENS.max) {
        const p = PENS.price * Math.pow(PENS.growth, slots - PENS.start)
        if (money >= p * 3) {
          money -= p
          slots++
          again = true
        }
      }
    }
  }
  const scale = luckSum.map((s, i) => (luckN[i] ? Math.exp(s / luckN[i]) : 0))
  return { arrival, harpAt, trailAt, scale, earnedAt, powerAt, zoneIncome, power, harp, trail, done }
}

// Linear lookup in a [[t, v]] series.
function at(series, time) {
  let lo = 0
  let hi = series.length - 1
  if (time <= series[0][0]) return series[0][1]
  if (time >= series[hi][0]) return series[hi][1]
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (series[m][0] < time) lo = m
    else hi = m
  }
  const [t0, v0] = series[lo]
  const [t1, v1] = series[hi]
  return v0 + ((v1 - v0) * (time - t0)) / (t1 - t0)
}

const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
const SEEDS = [1, 2, 3, 4, 5]

function runAll(cal) {
  const runs = SEEDS.map((seed) => simulate(cal, { seed }))
  return {
    runs,
    arrival: Array.from({ length: NZ }, (_, n) => median(runs.map((r) => r.arrival[n]))),
    harpAt: HARP_PCT.map((_, i) => median(runs.map((r) => r.harpAt[i]))),
    trailAt: TRAIL_LUCK.map((_, i) => median(runs.map((r) => r.trailAt[i]))),
    scale: Array.from({ length: NZ }, (_, n) => median(runs.map((r) => r.scale[n]).filter((x) => x > 0)) || 0),
  }
}

function nice(x) {
  if (x < 100) return Math.round(x)
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 1)
  return Math.round(x / p) * p
}

function fit() {
  const cal = {
    power: CAL.power.slice(),
    scale: CAL.scale.slice(),
    // New tiers past the fitted ones start from the last fitted price x 2.2 per tier.
    harpoon: HARP_PCT.map((_, i, a) => CAL.harpoon?.[i] ?? (CAL.harpoon?.length ? CAL.harpoon.at(-1) * Math.pow(2.2, i - CAL.harpoon.length + 1) : (i ? Math.round(30 * Math.pow(2.6, i)) : 0))),
    trail: CAL.trail?.slice() ?? TRAIL_LUCK.map((_, i) => (i ? Math.round(2000 * Math.pow(20, i)) : 0)),
  }
  for (let it = 0; it < 60; it++) {
    const r = runAll(cal)
    // Median-of-seeds earnings and power curves, sampled each minute.
    const grid = (key) => Array.from({ length: 600 }, (_, k) => [k * 60, median(r.runs.map((x) => at(x[key], k * 60)))])
    const ref = { earnedAt: grid('earnedAt'), powerAt: grid('powerAt') }
    const damp = it < 40 ? 0.6 : 0.3
    // Pool scale: the luck the bot actually has in each zone (blend toward it).
    for (let n = 0; n < NZ; n++) if (r.scale[n] > 0) cal.scale[n] = Math.exp(Math.log(cal.scale[n]) * 0.5 + Math.log(r.scale[n]) * 0.5)
    // Prices: compare cumulative earnings at the target vs the actual purchase time.
    for (let i = 1; i < cal.harpoon.length; i++) {
      const want = at(ref.earnedAt, harpTarget(i))
      const got = at(ref.earnedAt, Math.min(r.harpAt[i], 9.9 * 3600))
      cal.harpoon[i] *= Math.pow(Math.max(1e-3, want) / Math.max(1e-3, got), damp)
      if (cal.harpoon[i] <= cal.harpoon[i - 1]) cal.harpoon[i] = cal.harpoon[i - 1] * 1.2
    }
    for (let i = 1; i < cal.trail.length; i++) {
      const want = at(ref.earnedAt, trailTarget(i))
      const got = at(ref.earnedAt, Math.min(r.trailAt[i], 9.9 * 3600))
      cal.trail[i] *= Math.pow(Math.max(1e-3, want) / Math.max(1e-3, got), damp)
      if (cal.trail[i] <= cal.trail[i - 1]) cal.trail[i] = cal.trail[i - 1] * 1.5
    }
    // Power thresholds: compare the bot's power at the target vs at the actual arrival.
    // A PERFECT throw at the target time lands at the zone's start.
    for (let n = 1; n < NZ; n++) {
      cal.power[n] = Math.exp(Math.log(cal.power[n]) * (1 - damp) + Math.log(at(ref.powerAt, TARGET(n)) * REACH(n)) * damp)
      if (cal.power[n] <= cal.power[n - 1] * 1.05) cal.power[n] = cal.power[n - 1] * 1.05
    }
    cal.power[NZ] = cal.power[NZ - 1] * (cal.power[NZ - 1] / cal.power[NZ - 2])
  }
  return {
    power: cal.power.map((p, n) => (n ? nice(p) : 0)),
    scale: cal.scale.map((s) => +s.toPrecision(3)),
    harpoon: cal.harpoon.map((p, i) => (i ? nice(p) : 0)),
    trail: cal.trail.map((p, i) => (i ? nice(p) : 0)),
  }
}

function report(cal) {
  const r = runAll(cal)
  const { zones } = buildZones(cal)
  const m = (s) => (s === Infinity ? '  never' : `${(s / 60).toFixed(1).padStart(6)}m`)
  console.log('zone              arrive   target   power        scale   income/s on arrival')
  for (let n = 0; n < NZ; n++) {
    const inc = median(r.runs.map((x) => x.zoneIncome[n]))
    console.log(`${String(n + 1).padStart(2)} ${zones[n].name.padEnd(10)} ${m(r.arrival[n])} ${m(TARGET(n))}  ${String(cal.power[n]).padEnd(12)} ${String(cal.scale[n]).padEnd(7)} ${inc.toExponential(2)}`)
  }
  console.log('harpoons bought at (min):', r.harpAt.map((s) => (s / 60).toFixed(0)).join(' '))
  console.log('trails bought at (min):', r.trailAt.map((s) => (s / 60).toFixed(0)).join(' '))
  console.log('index zones completed:', r.runs.map((x) => x.done).join(' '))
  console.log('final power', r.runs.map((x) => x.power.toExponential(2)).join(' '), 'harpoon tier', r.runs.map((x) => x.harp + 1).join(' '))
}

const args = process.argv.slice(2)
if (args.includes('--timeline')) { simulate(CAL, { seed: 1, log: true }); process.exit(0) }
if (args.includes('--fit') || args.includes('--write')) {
  const cal = fit()
  console.log(JSON.stringify(cal))
  report(cal)
  if (args.includes('--write')) {
    const file = join(root, 'src/zones.js')
    const src = readFileSync(file, 'utf8')
    const line = (k, a) => `  ${k}: [${a.join(', ')}],`
    const block = `export const CAL = {\n${line('power', cal.power)}\n${line('scale', cal.scale)}\n${line('harpoon', cal.harpoon)}\n${line('trail', cal.trail)}\n}`
    writeFileSync(file, src.replace(/export const CAL = \{[\s\S]*?\n\}/, block))
    console.log('wrote src/zones.js CAL')
  }
} else report({ ...CAL, harpoon: CAL.harpoon, trail: CAL.trail })
