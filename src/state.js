// Game state, economy and save. One plain object mutated in place, saved to
// localStorage (debounced) and, for a signed-in player, to the game server (net.js: the
// server's copy is the save, the browser's the offline fallback; the newer `savedAt` wins).
// Everything that changes calls emit(kind) so the HUD and the plot can react without polling.
import { BENCH, BEGINNER, CHEST, DAILY, DINOS, EGG_DELETE_MAX, EXCLUSIVE_DINOS, GIFT, HARPOONS, INDEX_ZONE_BONUS, PENS, PRISM_DINOS, RARITIES, SAVE_KEY, SELL_SECS, TRAILS, WHEEL, ZONES } from './config.js'
import { incomeFor } from './zones.js'
import { knobs } from './knobs.js'

const fresh = () => ({
  v: 2,
  savedAt: 0, // epoch ms of the last save (browser vs server: the newer wins)
  owner: '', // the signed-in account this save belongs to ('' = a guest's / not yet synced)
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
  wheelFree: 1, // the server's count while connected (net.js), else counted here
  wheelAt: WHEEL.freeEvery, // play-time s of the next free spin (offline only)
  tutorial: 0, // 0 throw, 1 place your dino, 2 unlock the bench, 3 bench press, 4 better harpoon, 5+ done
  stats: { throws: 0, best: 0, bestOdds: 0, earned: 0, perfect: 0 },
  // Eggs (eggs.js): hatched = all time, zones = hatched per zone (unlocks Golden / Rainbow),
  // lucky = eggs toward the next lucky hatch; perks owned (triple, octo, fast, auto) and their
  // switches (fastOn, autoOn); del = RARITIES indices auto-sold on hatch.
  eggs: { hatched: 0, zones: {}, lucky: 0, triple: false, octo: false, fast: false, auto: false, fastOn: true, autoOn: false, del: [] },
  settings: { music: 0.7, sfx: 0.9 },
})

export const S = fresh()

// What the game server owns while connected (net.js fills these; null = offline, play on the
// browser save): the wheel's free-spin clock { nextAt, skew } and the daily streak
// { today, claimed, nextAt, skew } (skew = server clock - this clock, ms).
export const remote = { wheel: null, daily: null }
const serverNow = (r) => Date.now() + (r?.skew ?? 0)

// --- Lookups ------------------------------------------------------------------------
const byId = new Map()
for (const zone of ZONES) for (const d of DINOS[zone.id]) byId.set(d.id, { ...d, zone: zone.id })
for (const d of EXCLUSIVE_DINOS) byId.set(d.id, { ...d, exclusive: true })
for (const d of PRISM_DINOS) byId.set(d.id, { ...d, exclusive: true })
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
// Zones whose whole pool has been found: each one adds INDEX_ZONE_BONUS to all income.
export const zoneComplete = (z) => DINOS[z.id].every((d) => S.found[d.id])
let doneCache = -1
export function zonesComplete() {
  if (doneCache < 0) doneCache = ZONES.filter(zoneComplete).length
  return doneCache
}
export const indexMult = () => 1 + INDEX_ZONE_BONUS * zonesComplete()
export function incomeOf(def) {
  return incomeFor(def.odds, zoneDef(def.zone).cash) * indexMult()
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
let saveHook = null
// net.js: called with S after every save (it throttles its own uploads).
export const onSaved = (fn) => (saveHook = fn)
function scheduleSave() {
  if (saveTimer) return
  saveTimer = setTimeout(save, 1500)
}
export function save() {
  clearTimeout(saveTimer)
  saveTimer = 0
  S.savedAt = Date.now()
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(S))
  } catch {
    // Storage full or blocked: keep playing unsaved.
  }
  saveHook?.(S)
}
export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) applySave(JSON.parse(raw))
  } catch {
    // Corrupt save: start fresh.
  }
}
// Replaces the game state with a save (the browser's, or the server's `progress`). `keep` = the
// fields of the current state to carry over (net.js keeps the harpoon ladder, which the server
// merges on its own). Refreshes everything that draws from S.
export function applySave(data, keep = []) {
  const kept = Object.fromEntries(keep.map((k) => [k, S[k]]))
  const base = fresh()
  for (const k of Object.keys(S)) delete S[k]
  Object.assign(S, base, data, { stats: { ...base.stats, ...data.stats }, settings: { ...base.settings, ...data.settings }, bench: { ...base.bench, ...data.bench }, daily: { ...base.daily, ...data.daily }, eggs: fixEggs({ ...base.eggs, ...data.eggs }) }, kept)
  doneCache = -1
  S.dinos = (Array.isArray(S.dinos) ? S.dinos : []).filter((d) => byId.has(d.id))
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
  for (const kind of ['money', 'power', 'super', 'boosts', 'shop', 'dinos', 'carry', 'tutorial', 'daily']) listeners.get(kind)?.forEach((fn) => fn({}))
  listeners.get('lift')?.forEach((fn) => fn({ levels: 0 }))
}
function fixEggs(e) {
  e.zones = e.zones && typeof e.zones === 'object' ? e.zones : {}
  e.del = (Array.isArray(e.del) ? e.del : []).filter((r) => Number.isInteger(r) && r >= 0 && r <= EGG_DELETE_MAX)
  if (!e.auto) e.autoOn = false
  if (!e.triple) e.octo = false
  return e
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
// DINOS window: manage the plot without walking there.
export function removeFromPlot(uid) {
  const d = dinoByUid(uid)
  if (!d || d.slot == null) return false
  d.slot = null
  emit('dinos', { removed: d })
  return true
}
const earnOf = (d) => incomeOf(dinoDef(d.id))
// The placed dino that earns least (null = plot empty).
export const worstPlaced = () => plotDinos().reduce((w, d) => (!w || earnOf(d) < earnOf(w) ? d : w), null)
// Sets a backpack dino down on a free spot; on a full plot it takes the spot of the
// worst-earning placed dino if it earns more. false = nothing changed.
export function addToPlot(uid) {
  const d = dinoByUid(uid)
  if (!d || d.slot != null) return false
  const free = freeSlot()
  if (free >= 0) return placeDino(uid, free)
  const worst = worstPlaced()
  if (!worst || earnOf(worst) >= earnOf(d)) return false
  const slot = worst.slot
  worst.slot = null
  return placeDino(uid, slot)
}
// Fills the plot with the best earners you own; ones already placed keep their spot.
// Returns how many dinos moved.
export function placeBest() {
  const best = [...S.dinos].sort((a, b) => earnOf(b) - earnOf(a)).slice(0, S.slots)
  const want = new Set(best.map((d) => d.uid))
  let moved = 0
  for (const d of plotDinos()) if (!want.has(d.uid)) (d.slot = null), moved++
  const used = new Set(plotDinos().map((d) => d.slot))
  let k = 0
  for (const d of best) {
    if (d.slot != null) continue
    while (used.has(k)) k++
    d.slot = k
    used.add(k)
    moved++
  }
  if (S.dinos.some((d) => d.uid === S.carry && d.slot != null)) S.carry = null
  if (moved) emit('dinos', {})
  return moved
}
export function clearPlot() {
  const list = plotDinos()
  for (const d of list) d.slot = null
  if (list.length) emit('dinos', {})
  return list.length
}
export function setCarry(uid) {
  S.carry = uid
  emit('carry')
}
export function baseIncome() {
  let sum = 0
  for (const d of plotDinos()) sum += incomeOf(dinoDef(d.id))
  return sum
}
// Cash per second earned now (a Boxity event may multiply it). Prices use baseIncome().
export const income = () => baseIncome() * knobs.coinsMultiplier
export const priceFor = (min, secs) => Math.max(min, Math.round(baseIncome() * secs))
export const slotPrice = () => Math.round(PENS.price * Math.pow(PENS.growth, S.slots - PENS.start))
// Plot upgrade levels: level 1 = PENS.start spots, +1 spot per level (S.slots is what is saved).
export const PLOT_MAX_LEVEL = PENS.max - PENS.start + 1
export const plotLevel = () => S.slots - PENS.start + 1
export const slotsAt = (level) => PENS.start + level - 1
// Buys the next plot level with cash. false = maxed or not enough money.
export function upgradePlot() {
  if (S.slots >= PENS.max || !spend(slotPrice())) return false
  S.slots++
  emit('dinos', { upgraded: plotLevel() })
  return true
}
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
  // A first find can finish its zone's page in the index: +income for good.
  const zone = first && def.zone ? zoneDef(def.zone) : null
  const completed = zone && DINOS[zone.id]?.some((d) => d.id === id) && zoneComplete(zone) ? zone : null
  doneCache = -1
  emit('dinos', { rec, first })
  if (completed) emit('zoneComplete', { zone: completed, total: zonesComplete() })
  return { rec, first, count: S.found[id], completed }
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
  b.xp += n * boostMult('xp') * knobs.xpMultiplier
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
  if (knobs.luckMultiplier > 1) out.push({ label: 'EVENT', mult: knobs.luckMultiplier })
  return out
}
export const standingLuck = () => luckSources().reduce((m, s) => m * s.mult, 1)

// Seconds until the next free wheel spin (the server's clock while connected).
export const wheelSecs = () => (remote.wheel ? (remote.wheel.nextAt - serverNow(remote.wheel)) / 1000 : S.wheelAt - S.playTime)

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
  if (!remote.wheel && S.wheelFree < WHEEL.cap && S.playTime >= S.wheelAt) {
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
// Connected: the server's streak (UTC days). Offline: this browser's local dates.
export function dailyStatus(now = Date.now()) {
  if (remote.daily) return { today: remote.daily.today, claimed: remote.daily.claimed }
  const today = dayKey(now)
  const yesterday = dayKey(new Date(now).setDate(new Date(now).getDate() - 1))
  const { day, last } = S.daily
  if (last === today) return { today: day, claimed: true }
  if (last === yesterday && day > 0) return { today: (day % DAILY.length) + 1, claimed: false }
  return { today: 1, claimed: false }
}
// Offline claim (net.js claims through the server while connected, then calls markDaily).
export function claimDaily() {
  const st = dailyStatus()
  if (st.claimed) return null
  markDaily(st.today)
  return DAILY[st.today - 1]
}
// Records streak day `day` as claimed today (the local copy, for offline play).
export function markDaily(day) {
  S.daily = { day, last: dayKey(Date.now()) }
  if (remote.daily) remote.daily = { ...remote.daily, today: day, claimed: true }
  emit('daily')
}
// Time until the next day starts (s): the server's UTC midnight while connected, else local midnight.
export function secsToTomorrow(now = Date.now()) {
  if (remote.daily) return Math.max(0, (remote.daily.nextAt - serverNow(remote.daily)) / 1000)
  const d = new Date(now)
  d.setHours(24, 0, 0, 0)
  return (d - now) / 1000
}
