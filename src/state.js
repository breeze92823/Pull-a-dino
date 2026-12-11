// Game state, economy and save. One plain object mutated in place, saved to
// localStorage (debounced). Everything that changes calls emit(kind) so the HUD
// and the plot can react without polling.
import { BENCH, BEGINNER, CHEST, DAILY, DINOS, EXCLUSIVE_DINOS, GIFT, HARPOONS, PENS, RARITIES, SAVE_KEY, SELL_SECS, TRAILS, WHEEL, ZONES } from './config.js'
import { incomeFor } from './zones.js'

const fresh = () => ({
  v: 2,
  money: 0,
  power: 10,
  harpoon: HARPOONS[0].id, // equipped (harpoons are bought in tier order)
  harpoons: [HARPOONS[0].id],
  trail: 'basic',
  trails: ['basic'],
  dinos: [], // { uid, id, slot } slot = spot index in your plot, null = in the backpack
  carry: null, // uid of the dino in your arms
  bench: { weight: -1, level: 1, xp: 0, fast: false }, // weight = index in BENCH.weights, -1 = locked; fast = FAST LIFT bought
  found: {}, // id -> times pulled
  nextUid: 1,
  slots: PENS.start,
  superCount: 0,
  superReady: false,
  autoOwned: false,
  autoOn: false,
  playTime: 0,
  boosts: [], // { id, label, kind (luck | xp | dist), mult, luck, left (s) }
  nextLuck: 1, // luck multiplier saved for the next throw (wheel / daily 100x luck)
  daily: { day: 0, last: '' }, // streak day claimed last (1-7) and its local date key
  giftAt: GIFT.every, // play-time s when the next free gift is ready
  chestAt: Date.now() + CHEST.every * 1000,
  wheelFree: 1,
  wheelAt: WHEEL.freeEvery, // play-time s of the next free spin
  tutorial: 0, // 0 throw, 1 place your dino, 2 unlock the bench, 3 bench press, 4 better harpoon, 5+ done
  stats: { throws: 0, best: 0, bestOdds: 0, earned: 0, perfect: 0 },
  settings: { music: 0.7, sfx: 0.9 },
})

export const S = fresh()

// --- Lookups ------------------------------------------------------------------------
const byId = new Map()
for (const zone of ZONES) for (const d of DINOS[zone.id]) byId.set(d.id, { ...d, zone: zone.id })
for (const d of EXCLUSIVE_DINOS) byId.set(d.id, { ...d, exclusive: true })
export const dinoDef = (id) => byId.get(id)
export const allDinos = () => [...byId.values()]
export const zoneDef = (id) => ZONES.find((z) => z.id === id)
// Rarity of a dino def (its tier within its zone, zones.js) or, for bare odds, by odds.
export function rarityOf(x) {
  if (typeof x === 'object' && x) {
    if (Number.isInteger(x.rarity)) return RARITIES[x.rarity]
    x = x.odds
  }
  return RARITIES.find((r) => x < r.below) ?? RARITIES[RARITIES.length - 1]
}
export function incomeOf(def) {
  return incomeFor(def.odds, zoneDef(def.zone).cash)
}
export const harpoonDef = (id = S.harpoon) => HARPOONS.find((h) => h.id === id) ?? HARPOONS[0]
export const trailDef = (id = S.trail) => TRAILS.find((t) => t.id === id) ?? TRAILS[0]

// --- Formatting -----------------------------------------------------------------------
const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc']
export function short(n) {
  n = Math.floor(n)
  if (n < 1000) return String(n)
  let i = 0
  let v = n
  while (v >= 1000 && i < SUFFIX.length - 1) {
    v /= 1000
    i++
  }
  const s = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)
  return s.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1') + SUFFIX[i]
}
export const money = (n) => `$${short(n)}`
export const comma = (n) => Math.round(n).toLocaleString('en-US')

// --- Events ---------------------------------------------------------------------------
const listeners = new Map()
export function on(kind, fn) {
  if (!listeners.has(kind)) listeners.set(kind, [])
  listeners.get(kind).push(fn)
}
export function emit(kind, data) {
  for (const fn of listeners.get(kind) ?? []) fn(data)
  if (kind !== 'tick') scheduleSave()
}

// --- Save -----------------------------------------------------------------------------
let saveTimer = 0
function scheduleSave() {
  if (saveTimer) return
  saveTimer = setTimeout(save, 1500)
}
export function save() {
  clearTimeout(saveTimer)
  saveTimer = 0
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(S))
  } catch {
    // Storage full or blocked: keep playing unsaved.
  }
}
export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    const base = fresh()
    Object.assign(S, base, data, { stats: { ...base.stats, ...data.stats }, settings: { ...base.settings, ...data.settings }, bench: { ...base.bench, ...data.bench }, daily: { ...base.daily, ...data.daily } })
    S.dinos = S.dinos.filter((d) => byId.has(d.id))
    fixHarpoons()
    if ((data.v ?? 1) < 2) {
      // v1 put the best dinos on the plot by itself: place them, and remap the tutorial
      // (v1: throw, pull, visit plot, harpoon, super) onto the new steps.
      const best = [...S.dinos].sort((a, b) => incomeOf(dinoDef(b.id)) - incomeOf(dinoDef(a.id)))
      for (const d of S.dinos) d.slot = null
      best.slice(0, S.slots).forEach((d, i) => (d.slot = i))
      const t = data.tutorial ?? 0
      S.tutorial = t <= 1 ? 0 : t <= 4 ? 2 : t
      S.v = 2
    }
    for (const d of S.dinos) if (d.slot === undefined || d.slot >= S.slots) d.slot = null
    if (!S.dinos.some((d) => d.uid === S.carry && d.slot == null)) S.carry = null
  } catch {
    // Corrupt save: start fresh.
  }
}
// Owned harpoons are always a run of tiers from 1 (the shop sells them in order): keep the
// longest owned prefix of the catalog, and an owned equipped one. Old saves (the 6-harpoon
// catalog) start over at Rusty.
export function fixHarpoons() {
  const owned = new Set(Array.isArray(S.harpoons) ? S.harpoons : [])
  owned.add(HARPOONS[0].id)
  let n = 0
  while (n < HARPOONS.length && owned.has(HARPOONS[n].id)) n++
  S.harpoons = HARPOONS.slice(0, n).map((h) => h.id)
  if (!S.harpoons.includes(S.harpoon)) S.harpoon = S.harpoons[S.harpoons.length - 1]
}
// The next harpoon the shop sells (null when every tier is owned).
export const nextHarpoon = () => HARPOONS[S.harpoons.length] ?? null

window.addEventListener('beforeunload', save)
document.addEventListener('visibilitychange', () => document.hidden && save())

// --- Economy --------------------------------------------------------------------------
export function addMoney(n) {
  S.money += n
  if (n > 0) S.stats.earned += n
  emit('money', n)
}
export function spend(n) {
  if (S.money < n) return false
  S.money -= n
  emit('money', -n)
  return true
}

// Dinos set down in your plot; only those earn.
export const plotDinos = () => S.dinos.filter((d) => d.slot != null)
export const backpack = () => S.dinos.filter((d) => d.slot == null)
export const dinoByUid = (uid) => S.dinos.find((d) => d.uid === uid)
export function freeSlot() {
  const used = new Set(plotDinos().map((d) => d.slot))
  for (let i = 0; i < S.slots; i++) if (!used.has(i)) return i
  return -1
}
export function placeDino(uid, slot) {
  const d = dinoByUid(uid)
  if (!d || slot < 0 || slot >= S.slots || plotDinos().some((x) => x.slot === slot)) return false
  d.slot = slot
  if (S.carry === uid) S.carry = null
  emit('dinos', { placed: d })
  return true
}
export function pickUp(uid) {
  const d = dinoByUid(uid)
  if (!d) return false
  d.slot = null
  S.carry = uid
  emit('dinos', { picked: d })
  return true
}
export function setCarry(uid) {
  S.carry = uid
  emit('carry')
}
export function income() {
  let sum = 0
  for (const d of plotDinos()) sum += incomeOf(dinoDef(d.id))
  return sum
}
export const priceFor = (min, secs) => Math.max(min, Math.round(income() * secs))
export const slotPrice = () => Math.round(PENS.price * Math.pow(PENS.growth, S.slots - PENS.start))
export const sellPrice = (def) => Math.max(5, Math.round(incomeOf(def) * SELL_SECS))

// autoPlace: drop it on a free plot spot if there is one (after the tutorial).
export function addDino(id, autoPlace = false) {
  const rec = { uid: S.nextUid++, id, slot: null }
  if (autoPlace) {
    const free = freeSlot()
    if (free >= 0) rec.slot = free
  }
  const first = !S.found[id]
  S.found[id] = (S.found[id] ?? 0) + 1
  S.dinos.push(rec)
  const def = dinoDef(id)
  if (def.odds > S.stats.bestOdds) S.stats.bestOdds = def.odds
  emit('dinos', { rec, first })
  return { rec, first, count: S.found[id] }
}
export function sellDino(uid) {
  const i = S.dinos.findIndex((d) => d.uid === uid)
  if (i < 0) return 0
  const price = sellPrice(dinoDef(S.dinos[i].id))
  if (S.carry === uid) S.carry = null
  S.dinos.splice(i, 1)
  addMoney(price)
  emit('dinos', {})
  return price
}

// --- Bench press ------------------------------------------------------------------------
export const benchWeight = () => BENCH.weights[S.bench.weight] ?? null
export const nextWeight = () => BENCH.weights[S.bench.weight + 1] ?? null
export const xpNeed = (level = S.bench.level) => Math.round(BENCH.xpBase * Math.pow(BENCH.xpGrowth, level - 1))
// Adds XP; returns how many levels were gained (each one is +power).
export function addLiftXp(n) {
  const b = S.bench
  b.xp += n * boostMult('xp')
  let levels = 0
  while (b.xp >= xpNeed(b.level)) {
    b.xp -= xpNeed(b.level)
    b.level++
    levels++
  }
  if (levels) {
    S.power += levels * BENCH.powerPerLevel
    emit('power')
  }
  emit('lift', { levels })
  return levels
}

// --- Luck -----------------------------------------------------------------------------
// kind: 'luck' multiplies luck, 'xp' training (bench XP), 'dist' throw range.
export function addBoost(id, label, mult, seconds, kind = 'luck') {
  const b = S.boosts.find((x) => x.id === id)
  if (b) b.left += seconds
  else S.boosts.push({ id, label, kind, mult, luck: kind === 'luck' ? mult : 1, left: seconds })
  emit('boosts')
}
const kindOf = (b) => b.kind ?? 'luck'
// Product of the running boosts of one kind.
export function boostMult(kind) {
  let m = 1
  for (const b of S.boosts) if (kindOf(b) === kind) m *= b.mult ?? b.luck
  return m
}
// Every timed effect for the HUD chips: [{ icon, text, left? }]
export function chipSources() {
  const out = []
  if (S.nextLuck > 1) out.push({ icon: '🍀', text: `${S.nextLuck}x LUCK READY`, cls: 'next' })
  const beginnerLeft = BEGINNER.minutes * 60 - S.playTime
  if (beginnerLeft > 0) out.push({ icon: '🍀', text: `BEGINNER x${BEGINNER.luck}`, left: beginnerLeft })
  const icon = { luck: '🍀', xp: '🏋️', dist: '🏹' }
  for (const b of S.boosts) out.push({ icon: icon[kindOf(b)], text: b.label, left: b.left, ref: b })
  return out
}
export function addNextLuck(mult) {
  S.nextLuck = Math.max(S.nextLuck ?? 1, mult)
  emit('boosts')
}
// Taken by the throw: returns the multiplier and clears it.
export function takeNextLuck() {
  const m = S.nextLuck ?? 1
  if (m > 1) {
    S.nextLuck = 1
    emit('boosts')
  }
  return m
}
// Standing luck multipliers (not distance): [{ label, mult, left? }]
export function luckSources() {
  const out = []
  const h = harpoonDef()
  if (h.luck > 1) out.push({ label: h.name, mult: h.luck })
  const t = trailDef()
  if (t.luck > 1) out.push({ label: t.name, mult: t.luck })
  const beginnerLeft = BEGINNER.minutes * 60 - S.playTime
  if (beginnerLeft > 0) out.push({ label: 'BEGINNER', mult: BEGINNER.luck, left: beginnerLeft })
  for (const b of S.boosts) if (kindOf(b) === 'luck') out.push({ label: b.label, mult: b.mult ?? b.luck, left: b.left })
  return out
}
export const standingLuck = () => luckSources().reduce((m, s) => m * s.mult, 1)

// Called every frame with real dt: play time, boost timers, income.
let incomeAcc = 0
let incomeTick = 0
export function tick(dt) {
  S.playTime += dt
  let changed = false
  for (const b of S.boosts) b.left -= dt
  const before = S.boosts.length
  S.boosts = S.boosts.filter((b) => b.left > 0)
  if (S.boosts.length !== before) changed = true
  if (S.wheelFree < WHEEL.cap && S.playTime >= S.wheelAt) {
    S.wheelFree++
    S.wheelAt = S.playTime + WHEEL.freeEvery
    changed = true
  }
  incomeAcc += income() * dt
  incomeTick += dt
  if (incomeTick >= 1) {
    incomeTick = 0
    const whole = Math.floor(incomeAcc)
    incomeAcc -= whole
    if (whole > 0) {
      S.money += whole
      S.stats.earned += whole
      emit('income', whole)
    }
  }
  if (changed) emit('boosts')
  emit('tick', dt)
}

// --- Daily rewards ----------------------------------------------------------------------
const dayKey = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}
// today = the streak day (1-7) that belongs to today; claimed = it was already taken.
export function dailyStatus(now = Date.now()) {
  const today = dayKey(now)
  const yesterday = dayKey(new Date(now).setDate(new Date(now).getDate() - 1))
  const { day, last } = S.daily
  if (last === today) return { today: day, claimed: true }
  if (last === yesterday && day > 0) return { today: (day % DAILY.length) + 1, claimed: false }
  return { today: 1, claimed: false }
}
export function claimDaily() {
  const st = dailyStatus()
  if (st.claimed) return null
  S.daily = { day: st.today, last: dayKey(Date.now()) }
  emit('daily')
  return DAILY[st.today - 1]
}
// Time until the next local midnight (s).
export function secsToTomorrow(now = Date.now()) {
  const d = new Date(now)
  d.setHours(24, 0, 0, 0)
  return (d - now) / 1000
}
