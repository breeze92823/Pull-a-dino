// Every one-shot in the game, synthesised. Each call checks the voice budget
// (voice()), so a burst of rewards on a weak phone drops extras instead of
// crackling, and adds a little random variation so repeats never sound copied.
import { A, now, ready, voice } from './core.js'
import { bubble, bubbles, burst, crinkle, modal, pick, rnd, tone, vary } from './synth.js'

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12) // MIDI -> Hz
const BELL = [[1, 1, 0.9], [2.76, 0.45, 0.5], [5.4, 0.25, 0.3], [8.9, 0.12, 0.18]]
const GLASS = [[1, 1, 0.5], [2.32, 0.5, 0.3], [4.25, 0.3, 0.2], [6.63, 0.15, 0.12]]
const WOOD = [[1, 1, 0.12], [2.57, 0.5, 0.07], [4.1, 0.25, 0.05]]
const COIN = [[1, 1, 0.35], [2.4, 0.6, 0.25], [3.9, 0.35, 0.15], [5.6, 0.2, 0.1]]

let lastClaim = 0
export const claimedRecently = () => performance.now() - lastClaim < 250

// --- UI ------------------------------------------------------------------------------
export function click(pan = 0) {
  if (!voice(0.06, 2)) return
  const t = now()
  modal({ t, f: vary(1900, 0.05), modes: WOOD, gain: 0.12, pan, bus: A.ui })
  burst({ t, f: 4000, q: 1, d: 0.012, gain: 0.05, bus: A.ui, pan })
}
export function press(pan = 0) {
  if (!voice(0.12, 2)) return
  const t = now()
  tone({ t, type: 'triangle', f: vary(520, 0.03), f2: 820, glide: 0.05, d: 0.09, gain: 0.16, bus: A.ui, pan })
  modal({ t, f: 1400, modes: WOOD, gain: 0.08, bus: A.ui, pan })
}
export function open() {
  if (!voice(0.3, 2)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 600, f2: 2400, q: 1.2, a: 0.02, d: 0.16, gain: 0.12, bus: A.ui })
  tone({ t: t + 0.02, type: 'sine', f: 660, f2: 990, glide: 0.08, d: 0.14, gain: 0.1, bus: A.ui })
}
export function close() {
  if (!voice(0.25, 2)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 2000, f2: 600, q: 1.2, a: 0.01, d: 0.12, gain: 0.1, bus: A.ui })
}
export function deny() {
  if (!voice(0.3, 2)) return
  const t = now()
  tone({ t, type: 'square', f: 196, d: 0.1, gain: 0.07, lp: 1200, bus: A.ui })
  tone({ t: t + 0.11, type: 'square', f: 147, d: 0.16, gain: 0.07, lp: 1000, bus: A.ui })
}
export function purchase() {
  lastClaim = performance.now()
  if (!voice(0.8, 1.5)) return
  const t = now()
  ;[0, 0.07, 0.14].forEach((dt, i) => modal({ t: t + dt, f: NOTE(84 + i * 4), modes: COIN, gain: 0.12, beat: 4, strike: 0.05, bus: A.ui, verb: 0.2 }))
  burst({ t, noise: 'white', type: 'highpass', f: 5000, d: 0.25, gain: 0.05, bus: A.ui })
}
export function coin(pan = 0) {
  if (!voice(0.35, 0.6)) return
  modal({ t: now(), f: vary(NOTE(91), 0.02), modes: COIN, gain: 0.05, beat: 5, pan, bus: A.ui })
}
export function claim() {
  lastClaim = performance.now()
  if (!voice(1.2, 1.5)) return
  const t = now()
  ;[72, 76, 79, 84, 88].forEach((n, i) => modal({ t: t + i * 0.06, f: NOTE(n), modes: BELL, gain: 0.1, verb: 0.35, bus: A.ui }))
  crinkle({ t: t + 0.1, n: 20, dur: 0.5, gain: 0.05, f0: 4000, f1: 9000, bus: A.ui })
}
export function wheelTick(rate = 1) {
  if (!voice(0.05, 2)) return
  modal({ t: now(), f: vary(2600 * rate, 0.02), modes: WOOD, gain: 0.07, bus: A.ui })
}
export function toast() {
  if (!voice(0.3, 2)) return
  const t = now()
  tone({ t, type: 'sine', f: NOTE(79), d: 0.18, gain: 0.08, bus: A.ui })
  tone({ t: t + 0.07, type: 'sine', f: NOTE(84), d: 0.22, gain: 0.08, bus: A.ui })
}

// --- Meter + throw -------------------------------------------------------------------
export function meterTop() {
  if (!voice(0.08, 0.5)) return
  tone({ t: now(), type: 'sine', f: vary(1760, 0.01), d: 0.05, gain: 0.035, bus: A.sfx })
}
export function aimIn() {
  if (!voice(0.4, 1)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 300, f2: 1400, q: 1, a: 0.08, d: 0.2, gain: 0.12 })
  tone({ t, type: 'triangle', f: NOTE(67), d: 0.2, gain: 0.08 })
  tone({ t: t + 0.08, type: 'triangle', f: NOTE(74), d: 0.25, gain: 0.08 })
}
// rating: 0 = perfect .. 3 = weak
export function meterStop(rating) {
  if (!voice(1.2, 2)) return
  const t = now()
  modal({ t, f: 1500, modes: WOOD, gain: 0.18, strike: 0.08 })
  if (rating === 0) {
    ;[76, 79, 83, 88, 91].forEach((n, i) => modal({ t: t + 0.02 + i * 0.045, f: NOTE(n), modes: GLASS, gain: 0.13, verb: 0.45, beat: 3 }))
    crinkle({ t: t + 0.05, n: 24, dur: 0.5, gain: 0.05, f0: 5000, f1: 10000, verb: 0.3 })
    tone({ t, type: 'sine', f: NOTE(64), d: 0.5, gain: 0.08, verb: 0.3 })
  } else if (rating === 1) {
    ;[76, 81, 84].forEach((n, i) => modal({ t: t + 0.02 + i * 0.05, f: NOTE(n), modes: GLASS, gain: 0.11, verb: 0.35 }))
  } else if (rating === 2) {
    modal({ t: t + 0.02, f: NOTE(74), modes: GLASS, gain: 0.1, verb: 0.25 })
  } else {
    tone({ t, type: 'triangle', f: 220, f2: 150, glide: 0.2, d: 0.25, gain: 0.12, lp: 900 })
  }
}
export function powerUp() {
  if (!voice(0.7, 1)) return
  const t = now() + 0.15
  tone({ t, type: 'sine', f: NOTE(72), f2: NOTE(84), glide: 0.25, d: 0.35, gain: 0.07, verb: 0.3 })
  crinkle({ t, n: 12, dur: 0.35, gain: 0.04, f0: 6000, f1: 11000 })
}
export function windup() {
  if (!voice(0.5, 1)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 250, f2: 700, q: 1.4, a: 0.2, d: 0.18, gain: 0.16 })
  modal({ t: t + 0.05, f: 320, modes: WOOD, gain: 0.08 }) // the shaft creaks in the grip
}
export function release(power = 1) {
  if (!voice(0.9, 2)) return
  const t = now()
  burst({ t, noise: 'white', type: 'bandpass', f: 2600, f2: 500, q: 1.6, a: 0.015, d: 0.45, gain: 0.32 * power, verb: 0.15 })
  burst({ t, noise: 'pink', type: 'lowpass', f: 900, f2: 200, q: 0.7, a: 0.01, d: 0.25, gain: 0.25 })
  tone({ t, type: 'sine', f: 110, f2: 55, glide: 0.2, d: 0.25, gain: 0.25 })
  modal({ t, f: 180, modes: WOOD, gain: 0.12 }) // the release thunk
}
export function superRelease() {
  if (!voice(1.2, 2)) return
  const t = now()
  ;[60, 64, 67, 72].forEach((n, i) => tone({ t: t + i * 0.04, type: 'sawtooth', f: NOTE(n), d: 0.5, gain: 0.05, lp: 2500, verb: 0.4 }))
  burst({ t, noise: 'white', type: 'highpass', f: 3000, f2: 9000, a: 0.1, d: 0.6, gain: 0.1, verb: 0.4 })
}

// Flight wind: a looping noise band whose pitch and level follow the speed.
let flight = null
export function flightStart() {
  if (!ready() || flight) return
  const ctx = A.ctx
  const src = ctx.createBufferSource()
  src.buffer = A.noise.pink
  src.loop = true
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 600
  bp.Q.value = 1.4
  const whistle = ctx.createOscillator()
  whistle.type = 'sine'
  whistle.frequency.value = 900
  const wg = ctx.createGain()
  wg.gain.value = 0
  const g = ctx.createGain()
  g.gain.value = 0
  src.connect(bp).connect(g).connect(A.sfx)
  whistle.connect(wg).connect(A.sfx)
  const t = ctx.currentTime
  g.gain.setTargetAtTime(0.18, t, 0.08)
  src.start(t, Math.random() * 2)
  whistle.start(t)
  flight = { src, bp, g, whistle, wg }
}
// speed 0..1, height 0..1
export function flightSet(speed, height) {
  if (!flight) return
  const t = A.ctx.currentTime
  flight.bp.frequency.setTargetAtTime(350 + speed * 1500 + height * 300, t, 0.08)
  flight.g.gain.setTargetAtTime(0.06 + speed * 0.2, t, 0.08)
  flight.whistle.frequency.setTargetAtTime(700 + speed * 900 + height * 200, t, 0.1)
  flight.wg.gain.setTargetAtTime(0.012 * speed, t, 0.1)
}
export function flightStop() {
  if (!flight) return
  const f = flight
  flight = null
  const t = A.ctx.currentTime
  f.g.gain.cancelScheduledValues(t)
  f.g.gain.setTargetAtTime(0, t, 0.05)
  f.wg.gain.cancelScheduledValues(t)
  f.wg.gain.setTargetAtTime(0, t, 0.05)
  f.src.stop(t + 0.4)
  f.whistle.stop(t + 0.4)
}
export function zoneEnter() {
  if (!voice(1.5, 1.5)) return
  const t = now()
  ;[0, 0.12].forEach((dt, i) => modal({ t: t + dt, f: NOTE(81 + i * 7), modes: BELL, gain: 0.14, verb: 0.5, beat: 2 }))
  burst({ t, noise: 'pink', type: 'bandpass', f: 500, f2: 3000, a: 0.15, d: 0.3, gain: 0.1 })
}
export function impact(power = 1, ground = 'mud') {
  if (!voice(2.5, 3)) return
  const t = now()
  // The thump through the ground, then the splat, mud blorps and falling clods.
  tone({ t, type: 'sine', f: 95, f2: 38, glide: 0.35, d: 0.55, gain: 0.7 * power })
  burst({ t, noise: 'brown', type: 'lowpass', f: 600, f2: 120, q: 0.8, a: 0.004, d: 0.7, gain: 0.6 * power, verb: 0.2 })
  burst({ t: t + 0.01, noise: 'pink', type: 'bandpass', f: 1100, f2: 400, q: 1.1, a: 0.003, d: 0.22, gain: 0.35 })
  const wet = ground === 'swamp' ? 1.6 : ground === 'tar' ? 0.7 : 1
  bubbles({ t: t + 0.04, n: Math.round(16 * wet), dur: 0.9, f0: 110, f1: ground === 'tar' ? 260 : 520, gain: 0.12, d: [0.04, 0.12], rise: 0.6, verb: 0.15 })
  crinkle({ t: t + 0.35, n: 30, dur: 1.0, gain: 0.06, f0: 500, f1: 2200, width: 0.8 })
  modal({ t, f: 160, modes: WOOD, gain: 0.2 }) // the harpoon shaft biting in
}
export function clovers() {
  if (!voice(1.2, 1)) return
  const t = now() + 0.1
  for (let i = 0; i < 9; i++) tone({ t: t + i * 0.06 + rnd(0, 0.03), type: 'sine', f: NOTE(pick([84, 86, 88, 91, 93, 96])), d: 0.25, gain: 0.04, verb: 0.4, pan: rnd(-0.6, 0.6) })
}

// --- Reveal ----------------------------------------------------------------------------
// i: step index, tier: label tier (0 chance .. 4 godly)
export function revealTick(i, tier) {
  if (!voice(0.8, 3)) return
  const t = now()
  const n = 60 + Math.min(24, i * 2 + tier * 3)
  tone({ t, type: 'square', f: NOTE(n), d: 0.12, gain: 0.05, lp: 2400 })
  modal({ t, f: NOTE(n + 12), modes: GLASS, gain: 0.1, verb: 0.3 })
  burst({ t, noise: 'white', type: 'highpass', f: 6000, d: 0.08, gain: 0.05 })
}
export function tierUp(tier) {
  if (!voice(2, 3)) return
  const t = now()
  const root = [60, 62, 65, 67, 70][tier] ?? 60
  for (const iv of [0, 4, 7, 12]) tone({ t, type: 'sawtooth', f: NOTE(root + iv), a: 0.01, d: 0.6 + tier * 0.15, gain: 0.05, lp: 1800 + tier * 600, verb: 0.45 })
  burst({ t, noise: 'white', type: 'highpass', f: 5000, a: 0.005, d: 0.9 + tier * 0.2, gain: 0.08 + tier * 0.02, verb: 0.4 }) // crash
  if (tier >= 2) tone({ t, type: 'sine', f: 70, f2: 40, glide: 0.6, d: 0.8, gain: 0.35 }) // boom
}
export function another() {
  if (!voice(1.2, 3)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 300, f2: 4000, q: 1.5, a: 0.35, d: 0.12, gain: 0.18, verb: 0.3 })
  modal({ t: t + 0.38, f: NOTE(88), modes: BELL, gain: 0.14, verb: 0.5 })
}
export function boxRise() {
  if (!voice(1.2, 2)) return
  const t = now()
  burst({ t, noise: 'brown', type: 'lowpass', f: 300, a: 0.1, d: 0.8, gain: 0.4 })
  crinkle({ t, n: 20, dur: 0.6, gain: 0.05, f0: 400, f1: 1500 })
  tone({ t: t + 0.4, type: 'triangle', f: 196, d: 0.2, gain: 0.1 })
}
export function boxShake(intensity = 1) {
  if (!voice(0.5, 1)) return
  const t = now()
  for (let i = 0; i < 4; i++) modal({ t: t + i * 0.05, f: vary(260, 0.1), modes: WOOD, gain: 0.08 * intensity })
}
export function letter(i = 0) {
  if (!voice(0.2, 1)) return
  tone({ t: now() + i * 0.04, type: 'sine', f: NOTE(84 + (i % 5) * 2), d: 0.08, gain: 0.05 })
}
export function boxBurst() {
  if (!voice(2.5, 3)) return
  const t = now()
  burst({ t, noise: 'white', type: 'lowpass', f: 6000, f2: 400, a: 0.002, d: 0.6, gain: 0.45, verb: 0.35 })
  tone({ t, type: 'sine', f: 120, f2: 40, glide: 0.4, d: 0.6, gain: 0.5 })
  crinkle({ t, n: 50, dur: 0.8, gain: 0.08, f0: 1500, f1: 7000, width: 0.9, verb: 0.2 })
  ;[84, 88, 91, 96].forEach((n, i) => modal({ t: t + 0.05 + i * 0.05, f: NOTE(n), modes: GLASS, gain: 0.08, verb: 0.5 }))
}
export function riser(seconds = 1.2) {
  if (!voice(seconds + 0.3, 3)) return
  const t = now()
  tone({ t, type: 'sawtooth', f: 110, f2: 440, glide: seconds, a: seconds * 0.8, d: 0.2, gain: 0.06, lp: 1600, verb: 0.4 })
  tone({ t, type: 'sawtooth', f: 165, f2: 660, glide: seconds, a: seconds * 0.8, d: 0.2, gain: 0.04, lp: 1600 })
  burst({ t, noise: 'pink', type: 'bandpass', f: 400, f2: 5000, q: 1, a: seconds, d: 0.1, gain: 0.12, sweep: seconds })
}
// rarity index 0 common .. 7 secret
export function fanfare(rarity) {
  if (!voice(3, 3)) return
  const t = now()
  const big = rarity >= 4
  const seq = rarity >= 6 ? [60, 64, 67, 72, 76, 79, 84] : rarity >= 3 ? [60, 64, 67, 72, 76] : [67, 72, 76]
  seq.forEach((n, i) => {
    tone({ t: t + i * 0.085, type: 'sawtooth', f: NOTE(n), a: 0.01, hold: 0.05, d: 0.35, gain: 0.06, lp: 2800, verb: 0.35 })
    tone({ t: t + i * 0.085, type: 'square', f: NOTE(n + 12), d: 0.2, gain: 0.025, lp: 3500 })
  })
  const end = t + seq.length * 0.085
  for (const iv of [0, 4, 7, 12]) tone({ t: end, type: 'sawtooth', f: NOTE(60 + iv), a: 0.02, hold: big ? 0.5 : 0.2, d: big ? 1.4 : 0.7, gain: 0.05, lp: 2400, verb: 0.5 })
  if (big) burst({ t: end, noise: 'white', type: 'highpass', f: 4500, a: 0.004, d: 1.8, gain: 0.12, verb: 0.5 })
  modal({ t: end, f: NOTE(96), modes: BELL, gain: 0.1, verb: 0.5 })
}
export function confetti() {
  if (!voice(1.5, 1)) return
  const t = now()
  burst({ t, noise: 'white', type: 'bandpass', f: 3000, q: 0.8, a: 0.002, d: 0.12, gain: 0.2 }) // the pop
  crinkle({ t: t + 0.05, n: 70, dur: 1.4, gain: 0.05, f0: 2500, f1: 9000, width: 0.9 })
}
export function popOut() {
  if (!voice(0.8, 2)) return
  const t = now()
  burst({ t, noise: 'brown', type: 'lowpass', f: 500, d: 0.3, gain: 0.35 })
  tone({ t, type: 'sine', f: 180, f2: 420, glide: 0.12, d: 0.15, gain: 0.15 })
  bubbles({ t, n: 8, dur: 0.3, f0: 150, f1: 400, gain: 0.08 })
}
// A dino roar: a low saw through two moving formants, a growl band and breath.
export function roar(size = 1) {
  if (!ready() || !voice(1.6, 2)) return
  const ctx = A.ctx
  const t = now()
  const base = 95 / Math.sqrt(size) * rnd(0.9, 1.1)
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(base * 0.8, t)
  osc.frequency.linearRampToValueAtTime(base * 1.25, t + 0.25)
  osc.frequency.exponentialRampToValueAtTime(base * 0.7, t + 1.2)
  const vib = ctx.createOscillator()
  vib.frequency.value = 28
  const vg = ctx.createGain()
  vg.gain.value = base * 0.06
  vib.connect(vg).connect(osc.frequency)
  const out = ctx.createGain()
  out.gain.setValueAtTime(0.0001, t)
  out.gain.linearRampToValueAtTime(0.32, t + 0.12)
  out.gain.setValueAtTime(0.3, t + 0.7)
  out.gain.exponentialRampToValueAtTime(0.0001, t + 1.35)
  for (const [f0, f1, q, g] of [[500, 800, 5, 1], [1200, 1700, 6, 0.5]]) {
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(f0 / Math.sqrt(size), t)
    bp.frequency.linearRampToValueAtTime(f1 / Math.sqrt(size), t + 0.4)
    bp.frequency.linearRampToValueAtTime(f0 * 0.8, t + 1.3)
    bp.Q.value = q
    const gg = ctx.createGain()
    gg.gain.value = g
    osc.connect(bp).connect(gg).connect(out)
  }
  out.connect(A.sfx)
  const send = ctx.createGain()
  send.gain.value = 0.35
  out.connect(send).connect(A.verb)
  osc.start(t)
  vib.start(t)
  osc.stop(t + 1.45)
  vib.stop(t + 1.45)
  burst({ t, noise: 'brown', type: 'bandpass', f: 350, q: 1.5, a: 0.1, hold: 0.5, d: 0.6, gain: 0.28, verb: 0.2 }) // growl
  burst({ t, noise: 'pink', type: 'highpass', f: 2500, a: 0.15, hold: 0.3, d: 0.5, gain: 0.05 }) // breath
}
export function hatchCrack() {
  if (!voice(0.4, 2)) return
  const t = now()
  modal({ t, f: vary(1800, 0.1), modes: GLASS, gain: 0.12, strike: 0.1 })
  crinkle({ t, n: 8, dur: 0.12, gain: 0.08, f0: 2000, f1: 6000 })
}

// --- Plot + bench ------------------------------------------------------------------------
const METAL = [[1, 1, 0.5], [2.71, 0.5, 0.35], [5.1, 0.3, 0.2], [8.2, 0.15, 0.12]]
// Lifting a dino off the ground: a little hop up + a happy chirp.
export function pickUp() {
  if (!voice(0.6, 1.5)) return
  const t = now()
  tone({ t, type: 'triangle', f: NOTE(67), f2: NOTE(79), glide: 0.12, d: 0.16, gain: 0.12, bus: A.ui })
  burst({ t, noise: 'pink', type: 'bandpass', f: 500, f2: 1800, q: 1.2, a: 0.01, d: 0.14, gain: 0.1 })
}
// Setting a dino down on its spot: soft thud, dirt puff, a rising sparkle.
export function placeDown() {
  if (!voice(1.2, 2)) return
  const t = now()
  tone({ t, type: 'sine', f: 140, f2: 60, glide: 0.18, d: 0.25, gain: 0.35 })
  burst({ t, noise: 'brown', type: 'lowpass', f: 700, f2: 200, a: 0.004, d: 0.3, gain: 0.3 })
  ;[72, 76, 79, 84].forEach((n, i) => modal({ t: t + 0.08 + i * 0.055, f: NOTE(n), modes: GLASS, gain: 0.08, verb: 0.35, bus: A.ui }))
  crinkle({ t: t + 0.1, n: 14, dur: 0.4, gain: 0.04, f0: 5000, f1: 10000, bus: A.ui })
}
// A big cash gift: a cascade of coins.
export function cashRain() {
  if (!voice(1.5, 2)) return
  const t = now()
  for (let i = 0; i < 10; i++) modal({ t: t + i * 0.045 + rnd(0, 0.02), f: vary(NOTE(86 + (i % 4) * 2), 0.02), modes: COIN, gain: 0.07, beat: 5, pan: rnd(-0.6, 0.6), bus: A.ui, verb: 0.2 })
}
// The bench appearing on the gold plate: wood planks knocking together + a ta-da.
export function benchBuild() {
  if (!voice(2, 3)) return
  const t = now()
  for (let i = 0; i < 5; i++) modal({ t: t + i * 0.09, f: vary(260 + i * 40, 0.05), modes: WOOD, gain: 0.22, strike: 0.1 })
  burst({ t, noise: 'brown', type: 'lowpass', f: 500, d: 0.5, gain: 0.25 })
  ;[60, 64, 67, 72].forEach((n, i) => tone({ t: t + 0.5 + i * 0.07, type: 'square', f: NOTE(n + 12), d: 0.18, gain: 0.04, lp: 3000, verb: 0.3 }))
  modal({ t: t + 0.78, f: NOTE(96), modes: BELL, gain: 0.1, verb: 0.5 })
}
// One press: the bar leaves the rack (effort grunt) and the plates clank at the top.
// `n` = rep count in the set, nudges the pitch up so a streak sounds like it builds.
export function rep(n = 0, x2 = false) {
  if (!voice(0.6, 1)) return
  const t = now()
  const lift = 1 + Math.min(12, n % 13) * 0.025
  // effort: a short voiced "hup"
  tone({ t, type: 'sawtooth', f: vary(150, 0.06) * lift, f2: vary(110, 0.05), glide: 0.12, a: 0.01, d: 0.14, gain: 0.05, lp: 900 })
  burst({ t, noise: 'pink', type: 'bandpass', f: 700, q: 2, a: 0.01, d: 0.1, gain: 0.06 })
  // plates rattle at the top
  modal({ t: t + 0.14, f: vary(420, 0.03) * lift, modes: METAL, gain: 0.12, beat: 6, strike: 0.08 })
  modal({ t: t + 0.16, f: vary(610, 0.03) * lift, modes: METAL, gain: 0.07, beat: 8 })
  // XP blip
  tone({ t: t + 0.12, type: 'triangle', f: NOTE(x2 ? 84 : 79) * lift, f2: NOTE(x2 ? 91 : 86) * lift, glide: 0.06, d: 0.12, gain: 0.07, bus: A.ui })
}
// Shout text pops ("TOO EASY!").
export function shout() {
  if (!voice(0.4, 0.8)) return
  const t = now()
  tone({ t, type: 'square', f: NOTE(76), f2: NOTE(83), glide: 0.05, d: 0.1, gain: 0.04, lp: 2600, bus: A.ui })
}
// Level up: drum hit, rising brass arpeggio, a crash and a power chord.
export function levelUp() {
  lastClaim = performance.now()
  if (!voice(3, 3)) return
  const t = now()
  tone({ t, type: 'sine', f: 120, f2: 45, glide: 0.3, d: 0.4, gain: 0.5 })
  burst({ t, noise: 'white', type: 'highpass', f: 4000, a: 0.004, d: 1.4, gain: 0.12, verb: 0.5 })
  ;[60, 64, 67, 72, 76, 79].forEach((n, i) => {
    tone({ t: t + i * 0.06, type: 'sawtooth', f: NOTE(n), a: 0.01, hold: 0.04, d: 0.3, gain: 0.06, lp: 3000, verb: 0.35 })
  })
  const end = t + 0.38
  for (const iv of [0, 7, 12, 16]) tone({ t: end, type: 'sawtooth', f: NOTE(60 + iv), a: 0.02, hold: 0.35, d: 1.0, gain: 0.05, lp: 2600, verb: 0.5 })
  modal({ t: end, f: NOTE(96), modes: BELL, gain: 0.12, verb: 0.5 })
  crinkle({ t: end, n: 40, dur: 1.0, gain: 0.05, f0: 4000, f1: 10000, width: 0.9 })
}
// The x2 bubble pops up on screen (a bright "bloop") and when it is tapped (a power-up rush).
export function x2Appear() {
  if (!voice(0.5, 1)) return
  const t = now()
  tone({ t, type: 'sine', f: NOTE(72), f2: NOTE(84), glide: 0.1, d: 0.2, gain: 0.1, bus: A.ui })
  bubble({ t: t + 0.05, f: 900, d: 0.05, gain: 0.08, bus: A.ui })
}
export function x2Start() {
  lastClaim = performance.now()
  if (!voice(1.5, 2)) return
  const t = now()
  tone({ t, type: 'sawtooth', f: 110, f2: 880, glide: 0.45, d: 0.25, gain: 0.07, lp: 2400, verb: 0.3 })
  burst({ t, noise: 'pink', type: 'bandpass', f: 300, f2: 5000, q: 1, a: 0.4, d: 0.2, gain: 0.14, sweep: 0.45 })
  ;[79, 84, 88, 91].forEach((n, i) => modal({ t: t + 0.45 + i * 0.05, f: NOTE(n), modes: BELL, gain: 0.09, verb: 0.4, bus: A.ui }))
}
