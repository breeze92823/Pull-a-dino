// Game state, economy and save. One plain object mutated in place, saved to
// localStorage (debounced). Everything that changes calls emit(kind) so the HUD
// and the plot can react without polling.
import { BEGINNER, CHEST, DINOS, GIFT, HARPOONS, INCOME_PER_ODDS, PENS, RARITIES, SAVE_KEY, SELL_SECS, TRAILS, WHEEL, ZONES } from './config.js'

const fresh = () => ({
  v: 1,
  money: 0,
  power: 10,
  harpoon: 'wood',
  harpoons: ['wood'],
  trail: 'basic',
  trails: ['basic'],
  dinos: [], // { uid, id }
  found: {}, // id -> times pulled
  nextUid: 1,
  slots: PENS.start,
  superCount: 0,
  superReady: false,
  autoOwned: false,
  autoOn: false,
  playTime: 0,
  boosts: [], // { id, label, luck, left (s) }
  giftAt: GIFT.every, // play-time s when the next free gift is ready
  chestAt: Date.now() + CHEST.every * 1000,
  wheelFree: 1,
  wheelAt: WHEEL.freeEvery, // play-time s of the next free spin
  tutorial: 0, // 0..4 steps, 5 = done
  stats: { throws: 0, best: 0, bestOdds: 0, earned: 0, perfect: 0 },
  settings: { music: 0.7, sfx: 0.9 },
})

export const S = fresh()

// --- Lookups ------------------------------------------------------------------------
const byId = new Map()
for (const zone of ZONES) for (const d of DINOS[zone.id]) byId.set(d.id, { ...d, zone: zone.id })
export const dinoDef = (id) => byId.get(id)
export const allDinos = () => [...byId.values()]
export const zoneDef = (id) => ZONES.find((z) => z.id === id)
export function rarityOf(odds) {
  return RARITIES.find((r) => odds < r.below) ?? RARITIES[RARITIES.length - 1]
}
export function incomeOf(def) {
  return Math.max(1, Math.round(def.odds * INCOME_PER_ODDS * zoneDef(def.zone).cash))
}
export const harpoonDef = (id = S.harpoon) => HARPOONS.find((h) => h.id === id) ?? HARPOONS[0]
export const trailDef = (id = S.trail) => TRAILS.find((t) => t.id === id) ?? TRAILS[0]

// --- Formatting -----------------------------------------------------------------------
const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx']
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
    Object.assign(S, base, data, { stats: { ...base.stats, ...data.stats }, settings: { ...base.settings, ...data.settings } })
    S.dinos = S.dinos.filter((d) => byId.has(d.id))
  } catch {
    // Corrupt save: start fresh.
  }
}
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

// The plot shows the best `slots` dinos; only those earn.
export function plotDinos() {
  return [...S.dinos].sort((a, b) => incomeOf(dinoDef(b.id)) - incomeOf(dinoDef(a.id))).slice(0, S.slots)
}
export function income() {
  let sum = 0
  for (const d of plotDinos()) sum += incomeOf(dinoDef(d.id))
  return sum
}
export const priceFor = (min, secs) => Math.max(min, Math.round(income() * secs))
export const slotPrice = () => Math.round(PENS.price * Math.pow(PENS.growth, S.slots - PENS.start))
export const sellPrice = (def) => Math.max(5, Math.round(incomeOf(def) * SELL_SECS))

export function addDino(id) {
  const rec = { uid: S.nextUid++, id }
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
  S.dinos.splice(i, 1)
  addMoney(price)
  emit('dinos', {})
  return price
}

// --- Luck -----------------------------------------------------------------------------
export function addBoost(id, label, luck, seconds) {
  const b = S.boosts.find((x) => x.id === id)
  if (b) b.left += seconds
  else S.boosts.push({ id, label, luck, left: seconds })
  emit('boosts')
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
  for (const b of S.boosts) out.push({ label: b.label, mult: b.luck, left: b.left })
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
