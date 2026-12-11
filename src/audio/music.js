// Background music: a light, bouncy adventure loop generated on the fly.
// One scheduler on the audio clock (look-ahead), so there is exactly one stream
// of notes: no overlapping loops, and if the tab stalls or is hidden the
// scheduler skips ahead instead of firing a backlog of notes at once.
// Parts: marimba melody (motif + answer per 4 bars, varied each round), plucked
// chords, a round bass, a soft kick/shaker/clap kit and a quiet pad.
import { AUDIO } from '../config.js'
import { A, onStart } from './core.js'

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12)
// I - vi - IV - V in C, then a lift to F - G - Em - Am - Dm - G (16 bars).
const CHORDS = [
  [48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50],
  [48, 52, 55], [45, 48, 52], [41, 45, 48], [43, 47, 50],
  [41, 45, 48], [43, 47, 50], [40, 43, 47], [45, 48, 52],
  [38, 41, 45], [43, 47, 50], [48, 52, 55], [43, 47, 50],
]
const SCALE = [0, 2, 4, 7, 9] // major pentatonic
// Melody rhythm per bar (16th steps with a note), and a contour per phrase.
const RHYTHMS = [
  [0, 3, 6, 8, 10, 12],
  [0, 2, 4, 8, 11, 14],
  [0, 4, 6, 7, 10],
  [0, 6, 8, 12, 14],
]

let running = false
let next = 0 // audio time of the next 16th
let step = 0 // 16th index
let timer = 0
let seed = 7
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}

function voiceMarimba(t, f, gain) {
  const ctx = A.ctx
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
  const o1 = ctx.createOscillator()
  o1.frequency.value = f
  const o2 = ctx.createOscillator()
  o2.frequency.value = f * 3.99 // the woody overtone
  const g2 = ctx.createGain()
  g2.gain.setValueAtTime(0.25, t)
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
  o1.connect(g)
  o2.connect(g2).connect(g)
  g.connect(A.music)
  const s = ctx.createGain()
  s.gain.value = 0.25
  g.connect(s).connect(A.verb)
  o1.start(t)
  o2.start(t)
  o1.stop(t + 0.6)
  o2.stop(t + 0.15)
}
function voicePluck(t, f, gain) {
  const ctx = A.ctx
  const o = ctx.createOscillator()
  o.type = 'triangle'
  o.frequency.value = f
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(2600, t)
  lp.frequency.exponentialRampToValueAtTime(500, t + 0.25)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
  o.connect(lp).connect(g).connect(A.music)
  o.start(t)
  o.stop(t + 0.35)
}
function voiceBass(t, f, len, gain) {
  const ctx = A.ctx
  const o = ctx.createOscillator()
  o.type = 'triangle'
  o.frequency.value = f
  const s = ctx.createOscillator()
  s.frequency.value = f / 2
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.01)
  g.gain.setTargetAtTime(gain * 0.6, t + 0.05, 0.1)
  g.gain.setTargetAtTime(0.0001, t + len, 0.04)
  const sg = ctx.createGain()
  sg.gain.value = 0.5
  o.connect(g)
  s.connect(sg).connect(g)
  g.connect(A.music)
  o.start(t)
  s.start(t)
  o.stop(t + len + 0.3)
  s.stop(t + len + 0.3)
}
function voicePad(t, freqs, len, gain) {
  const ctx = A.ctx
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 900
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(gain, t + len * 0.3)
  g.gain.linearRampToValueAtTime(0.0001, t + len)
  lp.connect(g).connect(A.music)
  for (const f of freqs) {
    for (const d of [-6, 6]) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = f
      o.detune.value = d
      o.connect(lp)
      o.start(t)
      o.stop(t + len + 0.05)
    }
  }
}
function drum(t, kind, gain) {
  const ctx = A.ctx
  if (kind === 'kick') {
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(140, t)
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    o.connect(g).connect(A.music)
    o.start(t)
    o.stop(t + 0.25)
    return
  }
  const src = ctx.createBufferSource()
  src.buffer = A.noise.white
  const f = ctx.createBiquadFilter()
  f.type = kind === 'shaker' ? 'highpass' : 'bandpass'
  f.frequency.value = kind === 'shaker' ? 7000 : 1500
  f.Q.value = kind === 'clap' ? 1.2 : 0.7
  const g = ctx.createGain()
  const d = kind === 'shaker' ? 0.05 : 0.14
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + d)
  src.connect(f).connect(g).connect(A.music)
  src.start(t, Math.random() * 1.5)
  src.stop(t + d + 0.02)
}

// Melody for one bar: motif bars (0, 2 of each 4) reuse their rhythm/contour each
// round; answer bars vary, so it sounds written rather than random.
const motif = []
function melodyBar(bar, chord, t0, sixteenth) {
  const phraseBar = bar % 4
  const round = Math.floor(bar / 16)
  if (!motif[phraseBar] || (phraseBar % 2 === 1 && rand() < 0.5)) {
    const rhythm = RHYTHMS[Math.floor(rand() * RHYTHMS.length)]
    let deg = Math.floor(rand() * 5)
    motif[phraseBar] = rhythm.map((s) => {
      deg = Math.max(0, Math.min(9, deg + Math.floor(rand() * 5) - 2))
      return { s, deg }
    })
  }
  const lift = round % 2 ? 1 : 0
  for (const { s, deg } of motif[phraseBar]) {
    let n = 72 + Math.floor(deg / 5) * 12 + SCALE[deg % 5] + lift * 0
    // Land on a chord tone on the downbeat.
    if (s === 0) n = chord[2] + 24
    voiceMarimba(t0 + s * sixteenth, NOTE(n), 0.11)
  }
}

function schedule() {
  if (!A.master || A.ctx.state !== 'running') return
  const ctx = A.ctx
  const sixteenth = 60 / AUDIO.music.bpm / 4
  // A stall or hidden tab: jump to now rather than firing a backlog.
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05
  while (next < ctx.currentTime + AUDIO.music.lookahead) {
    const s = step % 16
    const bar = Math.floor(step / 16)
    const chord = CHORDS[bar % CHORDS.length]
    const t = next
    if (s === 0) {
      melodyBar(bar, chord, t, sixteenth)
      voicePad(t, chord.map((n) => NOTE(n + 12)), sixteenth * 16, 0.018)
    }
    // Bass: root on 1, fifth on the "and" of 2, root on 3, passing note on 4a.
    if (s === 0) voiceBass(t, NOTE(chord[0] - 12), sixteenth * 3, 0.2)
    if (s === 6) voiceBass(t, NOTE(chord[2] - 12), sixteenth * 2, 0.15)
    if (s === 8) voiceBass(t, NOTE(chord[0] - 12), sixteenth * 3, 0.18)
    if (s === 14) voiceBass(t, NOTE(chord[1] - 12), sixteenth, 0.12)
    // Off-beat plucked chords.
    if (s === 2 || s === 6 || s === 10 || s === 14) for (const n of chord) voicePluck(t, NOTE(n + 12), 0.028)
    // Kit.
    if (s === 0 || s === 8 || (s === 11 && bar % 2)) drum(t, 'kick', 0.32)
    if (s === 4 || s === 12) drum(t, 'clap', 0.07)
    if (s % 2 === 0) drum(t, 'shaker', s % 4 === 2 ? 0.05 : 0.025)
    next += sixteenth
    step++
  }
}

export function startMusic() {
  if (running) return
  running = true
  onStart(() => {
    next = A.ctx.currentTime + 0.3
    timer = setInterval(schedule, AUDIO.music.tick * 1000)
  })
}
export function stopMusic() {
  running = false
  clearInterval(timer)
}
