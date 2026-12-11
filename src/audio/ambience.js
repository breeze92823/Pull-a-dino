// Outdoor bed: a breathing wind, distant birds now and then, and insects that
// get louder near the canyon. One scheduler tick (AUDIO.ambience.tick); every
// layer is a single long-lived node chain, so nothing piles up.
import { AUDIO } from '../config.js'
import { A, onStart, voice } from './core.js'
import { rnd, tone } from './synth.js'

const C = AUDIO.ambience
let wind = null
let insects = null
let nextBird = 0
let canyon = 0 // 0 hub .. 1 out on the dock / in a cinematic over the mud

function build(ctx) {
  const src = ctx.createBufferSource()
  src.buffer = A.noise.pinkStereo
  src.loop = true
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 420
  const g = ctx.createGain()
  g.gain.value = 0
  src.connect(lp).connect(g).connect(A.amb)
  src.start()
  g.gain.setTargetAtTime(C.wind, ctx.currentTime, 2)
  wind = { lp, g }
  // Insects: a quiet amplitude-modulated high tone.
  const o = ctx.createOscillator()
  o.frequency.value = 4600
  const am = ctx.createOscillator()
  am.frequency.value = 38
  const amg = ctx.createGain()
  amg.gain.value = 0.5
  const ig = ctx.createGain()
  ig.gain.value = 0
  const mod = ctx.createGain()
  mod.gain.value = 0.5
  am.connect(amg).connect(mod.gain)
  o.connect(mod).connect(ig).connect(A.amb)
  o.start()
  am.start()
  insects = ig
  nextBird = ctx.currentTime + rnd(...C.birdEvery)
}

function bird(t) {
  if (!voice(1, 0.5)) return
  const base = rnd(2400, 3800)
  const n = 2 + Math.floor(Math.random() * 4)
  const pan = rnd(-0.8, 0.8)
  for (let i = 0; i < n; i++) {
    const at = t + i * rnd(0.09, 0.16)
    tone({ t: at, type: 'sine', f: base * rnd(0.9, 1.1), f2: base * rnd(1.2, 1.5), glide: 0.06, a: 0.005, d: 0.07, gain: C.bird, pan, bus: A.amb, verb: 0.4 })
  }
}

export function setCanyon(v) {
  canyon = v
}

onStart((ctx) => {
  build(ctx)
  setInterval(() => {
    if (!A.master || ctx.state !== 'running') return
    const t = ctx.currentTime
    // Wind breathes on a slow random walk.
    wind.lp.frequency.setTargetAtTime(300 + Math.random() * 400 + canyon * 200, t, 1.5)
    wind.g.gain.setTargetAtTime(C.wind * (0.7 + Math.random() * 0.5) * (1 + canyon * 0.6), t, 1.5)
    insects.gain.setTargetAtTime(C.insects * (0.4 + canyon), t, 1)
    if (t > nextBird) {
      bird(t + 0.05)
      nextBird = t + rnd(...C.birdEvery)
    }
  }, C.tick * 1000)
})
