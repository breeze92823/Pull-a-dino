// Boxity events on the client: the game server relays the live knob values (`knobs` message,
// backend boxity/events.ts KNOBS); this applies them. Boxity draws every bit of event UI itself.
//   rewards: coinsMultiplier (dino cash income), xpMultiplier (bench XP), luckMultiplier (throw luck)
//   rules:   moveSpeed, jumpPower, gravity (player.js)
//   look:    skyColor, fogColor, lightTint, fogDensity, lightIntensity, timeOfDay (lighting.js)
// Offline (no server) everything stays at its default.
export const DEFAULT_KNOBS = {
  coinsMultiplier: 1,
  xpMultiplier: 1,
  luckMultiplier: 1,
  moveSpeed: 1,
  jumpPower: 1,
  gravity: 1,
  skyColor: '',
  fogColor: '',
  lightTint: '',
  fogDensity: 0,
  lightIntensity: 1,
  timeOfDay: 'day',
}
export const knobs = { ...DEFAULT_KNOBS }
export const liveEvents = []
const listeners = new Set()

const num = (v, min, max, def) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def
}
const color = (v) => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v) ? (v.startsWith('#') ? v : `#${v}`) : '')

// Never trusts a value blindly: each is clamped to the range the server declared.
export function applyKnobs(msg) {
  const k = msg?.knobs ?? {}
  knobs.coinsMultiplier = num(k.coinsMultiplier, 1, 3, 1)
  knobs.xpMultiplier = num(k.xpMultiplier, 1, 3, 1)
  knobs.luckMultiplier = num(k.luckMultiplier, 1, 3, 1)
  knobs.moveSpeed = num(k.moveSpeed, 0.8, 1.5, 1)
  knobs.jumpPower = num(k.jumpPower, 0.8, 1.5, 1)
  knobs.gravity = num(k.gravity, 0.5, 1, 1)
  knobs.skyColor = color(k.skyColor)
  knobs.fogColor = color(k.fogColor)
  knobs.lightTint = color(k.lightTint)
  knobs.fogDensity = num(k.fogDensity, 0, 1, 0)
  knobs.lightIntensity = num(k.lightIntensity, 0.4, 1.4, 1)
  knobs.timeOfDay = ['day', 'sunset', 'night'].includes(k.timeOfDay) ? k.timeOfDay : 'day'
  liveEvents.splice(0, liveEvents.length, ...(Array.isArray(msg?.events) ? msg.events : []))
  for (const fn of listeners) fn(knobs)
}
export function resetKnobs() {
  applyKnobs({})
}
export const onKnobs = (fn) => (listeners.add(fn), () => listeners.delete(fn))
