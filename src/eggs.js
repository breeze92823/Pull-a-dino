// Eggs: three per zone (EGG_TYPES), bought with cash at the egg stand and hatched one, three
// or eight at a time. The roll is the throw's roll ("rarest first, wins with luck / odds")
// on the zone's pool with the egg's luck = zone egg luck x egg type luck x standing luck
// (x EGG_LUCKY.mult on every EGG_LUCKY.every-th egg). Rainbow eggs add the zone's PRISMATIC.
// Auto-delete sells hatched dinos of the chosen rarities at once (a first find is kept).
import { DINOS, EGG_LUCKY, EGG_PERKS, EGG_TYPES, PRISM_DINOS } from './config.js'
import { S, addDino, dinoDef, emit, sellDino, spend, standingLuck, zoneDef } from './state.js'

export const eggType = (id) => EGG_TYPES.find((t) => t.id === id) ?? EGG_TYPES[0]
export const eggPerk = (id) => EGG_PERKS.find((p) => p.id === id)

export function eggPrice(zone, type) {
  const p = zone.egg.price * type.price
  const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(p)) - 1))
  return Math.round(p / mag) * mag
}
// The luck an egg rolls with right now (without the lucky hatch).
export const eggLuck = (zone, type) => zone.egg.luck * type.luck * standingLuck()
export const zoneHatched = (zoneId) => S.eggs.zones[zoneId] ?? 0
export const eggUnlocked = (zone, type) => zoneHatched(zone.id) >= type.unlock
// Eggs left until the lucky hatch (1 = the very next egg is lucky).
export const luckyLeft = () => EGG_LUCKY.every - (S.eggs.lucky % EGG_LUCKY.every)
// Most eggs one hatch may open.
export const maxHatch = () => (S.eggs.octo ? 8 : S.eggs.triple ? 3 : 1)

// The pool, rarest first.
export function eggPool(zone, type) {
  const pool = DINOS[zone.id].map((d) => dinoDef(d.id))
  if (type.prism) pool.push(dinoDef(PRISM_DINOS.find((p) => p.zone === zone.id).id))
  return pool.sort((a, b) => b.odds - a.odds)
}

// Exact chance of each dino at this luck: [{ def, p }], commonest first.
export function eggChances(zone, type, luck = eggLuck(zone, type)) {
  const pool = eggPool(zone, type)
  let left = 1
  const out = pool.map((def, i) => {
    const win = i === pool.length - 1 ? 1 : Math.min(1, luck / def.odds)
    const p = left * win
    left -= p
    return { def, p }
  })
  return out.reverse()
}

function roll(pool, luck) {
  for (const d of pool) if (Math.random() < luck / d.odds) return d
  return pool[pool.length - 1]
}

// Buys and hatches `count` eggs. Returns null when the cash is short, else one result per egg:
// { def, added (addDino's answer), deleted (sold for `sold`), lucky }.
export function hatchEggs(zoneId, typeId, count = 1) {
  const zone = zoneDef(zoneId)
  const type = eggType(typeId)
  if (!zone || !eggUnlocked(zone, type)) return null
  count = Math.max(1, Math.min(maxHatch(), count))
  if (!spend(eggPrice(zone, type) * count)) return null
  const pool = eggPool(zone, type)
  const base = eggLuck(zone, type)
  const del = new Set(S.eggs.del)
  const out = []
  for (let i = 0; i < count; i++) {
    S.eggs.lucky++
    const lucky = S.eggs.lucky % EGG_LUCKY.every === 0
    const def = roll(pool, base * (lucky ? EGG_LUCKY.mult : 1))
    const added = addDino(def.id)
    let sold = 0
    if (!added.first && !def.prism && del.has(def.rarity)) sold = sellDino(added.rec.uid)
    out.push({ def, added, deleted: sold > 0, sold, lucky })
  }
  S.eggs.hatched += count
  S.eggs.zones[zone.id] = zoneHatched(zone.id) + count
  emit('eggs')
  return out
}

// Buys a hatch perk. false = already owned, locked or not enough cash.
export function buyPerk(id) {
  const p = eggPerk(id)
  if (!p || S.eggs[id] || (p.needs && !S.eggs[p.needs])) return false
  if (!spend(p.price)) return false
  S.eggs[id] = true
  if (id === 'fast') S.eggs.fastOn = true
  emit('eggs')
  return true
}
