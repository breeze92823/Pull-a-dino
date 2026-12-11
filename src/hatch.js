// Quick hatch overlay: used for multi-hatch (x3 / x8), Fast Hatch and Auto Hatch. The eggs
// sit side by side, shake harder and harder, crack one after another and show what came out
// (rarity colour, NEW!, LUCKY, or SOLD when auto-delete took it). The best pull gets the
// fanfare. Tap / Space continues; on auto hatch it continues by itself and STOP ends the run.
import './hatch.css'
import { RARITIES } from './config.js'
import { money } from './state.js'
import { thumb } from './dinos.js'
import { sfx } from './audio/index.js'

function el(tag, cls, parent, html) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  parent?.appendChild(e)
  return e
}
export const chanceText = (p) => (p >= 0.1 ? `${(p * 100).toFixed(0)}%` : p >= 0.001 ? `${(p * 100).toFixed(2)}%` : `1 in ${Math.round(1 / p).toLocaleString('en-US')}`)

export function createHatchOverlay() {
  const root = el('div', 'hx-root', document.body)
  const title = el('div', 'hx-title', root)
  const row = el('div', 'hx-row', root)
  const foot = el('div', 'hx-foot', root)
  const hint = el('div', 'hx-hint', foot, 'Tap to continue')
  const stop = el('button', 'hx-stop', foot, '⏹ STOP AUTO HATCH')
  stop.type = 'button'
  let done = null
  let ready = false
  let onStop = null
  let auto = false
  let timers = []
  const later = (s, fn) => timers.push(setTimeout(fn, s * 1000))

  function finish() {
    if (!ready || !done) return
    const f = done
    done = null
    ready = false
    timers.forEach(clearTimeout)
    timers = []
    root.classList.remove('on')
    f()
  }
  root.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.hx-stop')) return
    finish()
  })
  stop.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    auto = false
    onStop?.()
    stop.classList.remove('on')
    hint.textContent = 'Auto hatch stopped • tap to continue'
  })
  window.addEventListener('keydown', (e) => {
    if (!done || (e.code !== 'Space' && e.code !== 'Enter')) return
    e.preventDefault()
    finish()
  })

  // results: hatchEggs()'s list. o: { type (EGG_TYPES entry), color (zone colour), fast, auto, stopAuto }
  function play(results, o) {
    return new Promise((res) => {
      done = res
      ready = false
      onStop = o.stopAuto
      auto = !!o.auto
      row.innerHTML = ''
      row.dataset.n = results.length
      root.style.setProperty('--ec', o.type.color ?? o.color)
      root.dataset.type = o.type.id
      title.textContent = `${o.zoneName} ${o.type.name}${results.length > 1 ? ` x${results.length}` : ''}`
      hint.textContent = o.auto ? 'Auto hatching…' : 'Tap to continue'
      hint.classList.remove('on')
      stop.classList.toggle('on', !!o.auto)
      root.classList.add('on')
      const shake = o.fast ? 0.55 : 1.4
      const step = results.length > 1 ? (o.fast ? 0.12 : 0.22) : 0
      let best = results[0]
      for (const r of results) if (r.def.odds > best.def.odds) best = r
      const slots = results.map((r) => {
        const s = el('div', 'hx-slot', row)
        el('div', 'hx-egg shake', s)
        if (r.lucky) el('em', 'hx-lucky', s, '🍀 LUCKY')
        return s
      })
      sfx.boxRise()
      later(shake * 0.4, () => sfx.boxShake(0.6))
      later(shake * 0.8, () => sfx.boxShake(1))
      results.forEach((r, i) => {
        later(shake + i * step, () => {
          const s = slots[i]
          const rar = RARITIES[r.def.rarity] ?? RARITIES[0]
          s.style.setProperty('--rc', rar.color)
          s.classList.add('open')
          if (r === best && r.def.rarity >= 3) s.classList.add('best')
          if (r.def.prism) s.classList.add('prism')
          s.querySelector('.hx-egg').remove()
          const img = el('img', 'hx-dino', s)
          img.src = thumb(r.def.id)
          el('b', 'hx-name', s, r.def.name)
          el('span', 'hx-rar', s, r.def.prism ? 'PRISMATIC' : rar.name)
          el('span', 'hx-odds', s, `1 in ${r.def.odds.toLocaleString('en-US')}`)
          if (r.deleted) el('span', 'hx-tag sold', s, `SOLD +${money(r.sold)}`)
          else if (r.added.first) el('span', 'hx-tag new', s, 'NEW!')
          sfx.hatchCrack()
          if (i === 0) sfx.popOut()
        })
      })
      const end = shake + (results.length - 1) * step + 0.25
      later(end, () => {
        sfx.fanfare(best.def.rarity)
        if (best.def.rarity >= 4) sfx.confetti()
        ready = true
        hint.classList.add('on')
        if (!o.auto) hint.textContent = 'Tap to continue'
      })
      if (o.auto) later(end + (o.fast ? 1.1 : 1.6), () => auto && finish())
    })
  }

  return {
    play,
    get active() {
      return !!done
    },
  }
}
