// Menu windows: one modal shell, one builder per window. Every price is cash.
import './windows.css'
import { AUTO_PRICE, CHEST, DAILY, DEFAULT_GRAPHICS, DINOS, GIFT, HARPOONS, NEXT_THROW_LUCK, PENS, THROW, TRAILS, WHEEL, ZONES } from './config.js'
import { S, addBoost, addMoney, addNextLuck, claimDaily, dailyStatus, dinoDef, secsToTomorrow, emit, income, nextHarpoon, incomeOf, money, plotDinos, priceFor, rarityOf, sellDino, sellPrice, short, slotPrice, spend } from './state.js'
import { thumb } from './dinos.js'
import { harpoonThumb } from './harpoon.js'
import { harpoonBought, harpoonEquipped } from './net.js'
import { sfx, setDucked, setMusicLevel, setSfxLevel } from './audio/index.js'

function el(tag, cls, parent, html) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  parent?.appendChild(e)
  return e
}
function btn(cls, parent, html, fn) {
  const b = el('button', cls, parent, html)
  b.type = 'button'
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    fn(b)
  })
  return b
}
const clock = (s) => {
  s = Math.max(0, Math.ceil(s))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}
function shakeEl(e) {
  e.classList.remove('shake')
  void e.offsetWidth
  e.classList.add('shake')
  sfx.deny()
}

export function createWindows(deps) {
  const overlay = el('div', 'win-overlay', document.body)
  const panel = el('div', 'win', overlay)
  const head = el('div', 'win-head', panel)
  const title = el('div', 'win-title', head)
  btn('win-close', head, '✕', () => api.close())
  const body = el('div', 'win-body', panel)
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) api.close()
  })
  let current = null
  let refreshTimer = 0
  const live = [] // fns re-run every 0.5 s while open (timers)

  function frame(name, text, color, cls = '') {
    current = name
    panel.className = `win ${cls}`
    title.textContent = text
    panel.style.setProperty('--wc', color)
    body.innerHTML = ''
    live.length = 0
    overlay.classList.add('on')
    setDucked(true)
    clearInterval(refreshTimer)
    refreshTimer = setInterval(() => live.forEach((f) => f()), 500)
  }

  // --- Index ---
  function index(zoneId = bestZone()) {
    frame('index', 'DINO INDEX', '#4fb36a')
    // 30 zones: one scrolling strip of zone tabs. Zones not reached yet show a lock.
    const tabs = el('div', 'win-tabs zones', body)
    let onTab = null
    for (const z of ZONES) {
      const found = DINOS[z.id].filter((d) => S.found[d.id]).length
      const reached = zoneReached(z)
      const t = btn(`tab ${z.id === zoneId ? 'on' : ''} ${reached ? '' : 'lock'}`, tabs, `${reached ? '' : '🔒 '}${z.name} <small>${found}/${DINOS[z.id].length}</small>`, () => index(z.id))
      t.style.setProperty('--tc', z.color)
      if (z.id === zoneId) onTab = t
    }
    if (onTab) requestAnimationFrame(() => (tabs.scrollLeft = onTab.offsetLeft - tabs.clientWidth / 2 + onTab.offsetWidth / 2))
    const zone = ZONES.find((z) => z.id === zoneId)
    const pool = DINOS[zoneId]
    const have = pool.filter((d) => S.found[d.id]).length
    const total = ZONES.reduce((n, z) => n + DINOS[z.id].length, 0)
    const all = ZONES.reduce((n, z) => n + DINOS[z.id].filter((d) => S.found[d.id]).length, 0)
    const head = el('div', 'zone-head', body)
    head.style.setProperty('--tc', zone.color)
    el('b', '', head, `${zone.index + 1}. ${zone.title.toUpperCase()}`)
    el('span', '', head, zoneReached(zone) ? `${Math.round(zone.from)}-${Math.round(zone.to)} m` : `🔒 Throw past ${Math.round(zone.from)} m to reach it`)
    el('div', 'bar', head, `<i style="width:${(have / pool.length) * 100}%"></i><em>${have}/${pool.length}</em>`)
    el('div', 'zone-foot', body, `📖 Unlocked: <b>${all}/${total}</b> • Zones reached: <b>${ZONES.filter(zoneReached).length}/${ZONES.length}</b>`)
    const grid = el('div', 'win-grid', body)
    for (const d of DINOS[zoneId]) {
      const def = dinoDef(d.id)
      const r = rarityOf(def)
      const got = !!S.found[d.id]
      const card = el('div', `card ${got ? '' : 'locked'}`, grid)
      card.style.setProperty('--rc', r.color)
      el('img', '', card).src = thumb(d.id, !got)
      el('b', '', card, got ? def.name : '???')
      el('span', 'odds', card, `1 in ${def.odds.toLocaleString('en-US')}`)
      el('span', 'rar', card, r.name)
      if (got) el('span', 'count', card, `x${S.found[d.id]}`)
    }
  }

  // --- Harpoons: every tier on one scrolling strip, bought in order (cash only) ---
  function harpoons() {
    frame('harpoons', 'HARPOONS', '#5ab4ff', 'win-harpoons') // no vertical scroll: cards shrink to fit
    const strip = el('div', 'hp-strip', body)
    // Horizontal only: a vertical wheel scrolls the strip sideways.
    strip.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      e.preventDefault()
      strip.scrollLeft += e.deltaY
    }, { passive: false })
    const next = nextHarpoon()
    const pending = [] // [img, id]: thumbnails rendered a few per frame
    let focus = null
    for (const h of HARPOONS) {
      const owned = S.harpoons.includes(h.id)
      const eq = S.harpoon === h.id
      const card = el('div', `hp-card ${eq ? 'eq' : ''}`, strip)
      el('div', 'hp-name', card, h.name)
      el('div', 'hp-tier', card, `Tier ${h.tier}`)
      const pic = el('div', 'hp-pic', card)
      pic.style.background = `linear-gradient(${h.bg[0]}, ${h.bg[1]})`
      const img = el('img', '', pic)
      img.alt = h.name
      img.draggable = false
      pending.push([img, h.id])
      el('div', 'hp-luck', card, `<i>🍀</i>+${h.pct.toLocaleString('en-US')}% Luck`)
      if (eq) btn('hp-btn eq', card, 'EQUIPPED', () => {})
      else if (owned) btn('hp-btn own', card, 'EQUIP', () => equipHarpoon(h))
      else {
        const isNext = h === next
        const b = btn(`hp-btn ${isNext ? 'next' : 'locked'}`, card, `${isNext ? '' : '<i>🔒</i>'}${money(h.price)}`, (b) => buyHarpoon(h, b))
        if (isNext) {
          const sync = () => b.classList.toggle('poor', S.money < h.price)
          sync()
          live.push(sync)
        }
      }
      if (h === next || (!next && eq)) focus = card
    }
    const soon = el('div', 'hp-card soon', strip)
    el('div', 'hp-name', soon, 'UPDATE ???<em>SOON!</em>')
    el('div', 'hp-tier', soon, 'COMING SOON')
    el('div', 'hp-pic', soon, '<b>?</b>')
    el('div', 'hp-luck', soon, '<i>🍀</i>+???% Luck')
    el('div', 'hp-btn', soon, '???')
    // Bring the next tier to buy into view (the equipped one once everything is owned).
    requestAnimationFrame(() => {
      if (focus) strip.scrollLeft = Math.max(0, focus.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + focus.offsetWidth / 2)
    })
    const fill = () => {
      if (current !== 'harpoons') return
      for (let i = 0; i < 4 && pending.length; i++) {
        const [img, id] = pending.shift()
        img.src = harpoonThumb(id)
      }
      if (pending.length) requestAnimationFrame(fill)
    }
    fill()
  }
  function buyHarpoon(h, b) {
    if (h !== nextHarpoon()) {
      deps.toast(`Buy the ${nextHarpoon()?.name ?? 'previous tiers'} first!`, '#ffb02e')
      return shakeEl(b)
    }
    if (!spend(h.price)) {
      deps.toast(`Need ${money(h.price - S.money)} more!`, '#ff6a6a')
      return shakeEl(b)
    }
    S.harpoons.push(h.id)
    S.harpoon = h.id
    sfx.purchase()
    deps.toast(`Bought the ${h.name}!`, '#7dff6a')
    harpoonBought(h.id, h.price)
    emit('shop')
    deps.onEquip?.()
    harpoons()
  }
  function equipHarpoon(h) {
    if (!S.harpoons.includes(h.id)) return
    S.harpoon = h.id
    harpoonEquipped(h.id)
    emit('shop')
    deps.onEquip?.()
    harpoons()
  }

  // --- Shop: harpoons + upgrades ---
  function shop() {
    frame('shop', 'SHOP', '#3aa0ff')
    el('div', 'win-sec', body, 'HARPOONS')
    const list = el('div', 'win-list', body)
    const h = HARPOONS.find((x) => x.id === S.harpoon) ?? HARPOONS[0]
    const nx = nextHarpoon()
    const row = el('div', 'row', list)
    const sw = el('div', 'swatch', row)
    sw.style.background = `linear-gradient(${h.bg[0]}, ${h.bg[1]})`
    el('img', 'hp-mini', sw).src = harpoonThumb(h.id)
    el('div', 'info', row, `<b>${h.name} <small>Tier ${h.tier}/${HARPOONS.length}</small></b><span>🍀 +${h.pct.toLocaleString('en-US')}% luck${nx ? ` • next: ${nx.name} ${money(nx.price)}` : ' • every tier owned!'}</span>`)
    btn('buy', row, 'OPEN', () => harpoons())
    el('div', 'win-sec', body, 'UPGRADES')
    const up = el('div', 'win-list', body)
    const slotRow = el('div', 'row', up)
    el('div', 'swatch', slotRow, '🏡').style.background = '#ffb02e'
    el('div', 'info', slotRow, `<b>Plot Space</b><span>${S.slots}/${PENS.max} dinos earn cash in your plot</span>`)
    btn('buy', slotRow, S.slots >= PENS.max ? 'MAX' : money(slotPrice()), (b) => {
      if (S.slots >= PENS.max) return
      if (!spend(slotPrice())) return shakeEl(b)
      S.slots++
      sfx.purchase()
      emit('dinos', {})
      shop()
    })
    const autoRow = el('div', 'row', up)
    el('div', 'swatch', autoRow, '🎯').style.background = '#ff6a8a'
    el('div', 'info', autoRow, '<b>Auto Throw</b><span>Throws, stops the slider and pulls for you</span>')
    btn(`buy ${S.autoOwned ? 'eq' : ''}`, autoRow, S.autoOwned ? 'OWNED' : money(AUTO_PRICE), (b) => {
      if (S.autoOwned) return
      if (!spend(AUTO_PRICE)) return shakeEl(b)
      S.autoOwned = true
      sfx.purchase()
      emit('shop')
      shop()
    })
  }

  // --- Trails ---
  function trails() {
    frame('trails', 'TRAILS', '#c26cff')
    const list = el('div', 'win-list', body)
    for (const t of TRAILS) {
      const owned = S.trails.includes(t.id)
      const row = el('div', 'row', list)
      const sw = el('div', 'swatch', row, '✨')
      sw.style.background = t.colors[1] === 'rainbow' ? 'linear-gradient(90deg,#ff5a5a,#ffd23f,#5cff6a,#4fb6ff,#c26cff)' : `linear-gradient(${t.colors[0]}, ${t.colors[1]})`
      el('div', 'info', row, `<b>${t.name}</b><span>${t.luck > 1 ? `🍀 +${Math.round((t.luck - 1) * 100)}% luck` : 'No bonus'}</span>`)
      btn(`buy ${S.trail === t.id ? 'eq' : owned ? 'own' : ''}`, row, S.trail === t.id ? 'EQUIPPED' : owned ? 'EQUIP' : money(t.price), (b) => {
        if (S.trail === t.id) return
        if (!owned) {
          if (!spend(t.price)) return shakeEl(b)
          S.trails.push(t.id)
          sfx.purchase()
        }
        S.trail = t.id
        emit('shop')
        trails()
      })
    }
  }

  // --- Lucky wheel ---
  // The wheel on the left (icons per segment, free + cash spin), prizes and chances on the
  // right; the row under the pointer lights up while it spins, then a "YOU WON!" card.
  let spinning = false
  let wheelAngle = 0
  let pendingGrant = null // a dino won in a window: its reveal plays when the window closes
  const wheelPrice = () => priceFor(WHEEL.price.min, WHEEL.price.secs)
  const incomeCash = (minutes, min) => Math.max(min, Math.round(income() * minutes * 60))
  function wheel() {
    frame('wheel', 'LUCKY WHEEL', '#3fbf3a', 'wide')
    const n = WHEEL.prizes.length
    const seg = 360 / n
    const lay = el('div', 'lw', body)
    const leftCol = el('div', 'lw-left', lay)
    const wrap = el('div', 'wheel-wrap', leftCol)
    const disc = el('div', 'wheel', wrap)
    disc.style.background = `conic-gradient(${WHEEL.prizes.map((p, i) => `${p.color} ${i * seg}deg ${(i + 1) * seg}deg`).join(',')})`
    disc.style.transform = `rotate(${wheelAngle}deg)`
    WHEEL.prizes.forEach((p, i) => {
      el('span', 'wd', disc).style.transform = `rotate(${i * seg}deg)`
      const l = el('span', 'wl', disc, p.id === 'phantom' ? `<i class="secret"><img alt="" src="${thumb('shade-rex', true)}"><em>???</em></i>` : `<i>${p.icon}</i>`)
      l.style.transform = `rotate(${(i + 0.5) * seg}deg)`
    })
    el('div', 'wheel-pin', wrap)
    el('div', 'wheel-hub', wrap, '🦖')
    const won = el('div', 'lw-won', wrap)
    const btns = el('div', 'lw-btns', leftCol)
    const freeBtn = btn('lw-btn free', btns, '', (b) => spin(true, b))
    const paidBtn = btn('lw-btn paid', btns, '', (b) => spin(false, b))
    const info = el('div', 'wheel-info', leftCol)
    const rightCol = el('div', 'lw-right', lay)
    el('div', 'lw-head', rightCol, 'PRIZES & CHANCES')
    const list = el('div', 'lw-list', rightCol)
    const rows = WHEEL.prizes.map((p) =>
      el('div', 'lw-row', list, `${p.id === 'phantom' ? `<i class="secret"><img alt="" src="${thumb('shade-rex', true)}"></i>` : `<i>${p.icon}</i>`}<span>${p.name}</span><b>${p.chance}%</b>`),
    )
    let hi = -1
    const highlight = (i) => {
      if (i === hi) return
      rows[hi]?.classList.remove('on')
      hi = i
      rows[i]?.classList.add('on')
    }
    const render = () => {
      freeBtn.innerHTML = `FREE SPIN${S.wheelFree > 0 && !spinning ? `<span class="lw-badge">${S.wheelFree}</span>` : ''}`
      freeBtn.classList.toggle('off', spinning || S.wheelFree <= 0)
      paidBtn.textContent = spinning ? 'SPINNING...' : `SPIN ${money(wheelPrice())}`
      paidBtn.classList.toggle('off', spinning)
      info.textContent = S.wheelFree < WHEEL.cap ? `Next free spin in ${clock(S.wheelAt - S.playTime)}` : `Free spins are full (${WHEEL.cap})!`
    }
    render()
    live.push(render)
    function spin(free, b) {
      if (spinning) return
      if (free) {
        if (S.wheelFree <= 0) return shakeEl(b)
        if (S.wheelFree === WHEEL.cap) S.wheelAt = S.playTime + WHEEL.freeEvery
        S.wheelFree--
      } else if (!spend(wheelPrice())) {
        deps.toast('Not enough cash!', '#ff7a7a')
        return shakeEl(b)
      }
      won.classList.remove('on')
      emit('boosts')
      spinning = true
      deps.setWheelSpinning(true)
      render()
      let r = Math.random() * WHEEL.prizes.reduce((s, p) => s + p.chance, 0)
      let idx = 0
      for (; idx < n - 1; idx++) {
        r -= WHEEL.prizes[idx].chance
        if (r < 0) break
      }
      const from = wheelAngle
      const desired = 360 - ((idx + 0.5) * seg + (Math.random() - 0.5) * seg * 0.7)
      const target = from + 360 * 6 + ((((desired - from) % 360) + 360) % 360)
      const T = WHEEL.seconds * 1000
      const t0 = performance.now()
      let lastSeg = -1
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / T)
        const e = 1 - Math.pow(1 - k, 4)
        wheelAngle = from + (target - from) * e
        disc.style.transform = `rotate(${wheelAngle}deg)`
        const under = Math.floor((((360 - (wheelAngle % 360)) % 360) + 360) % 360 / seg) % n
        highlight(under)
        const s = Math.floor(wheelAngle / seg)
        if (s !== lastSeg) {
          lastSeg = s
          sfx.wheelTick(1 - k * 0.3)
        }
        if (k < 1) return requestAnimationFrame(step)
        wheelAngle %= 360
        spinning = false
        deps.setWheelSpinning(false)
        highlight(idx)
        showWon(won, award(WHEEL.prizes[idx]))
        render()
      }
      requestAnimationFrame(step)
    }
  }
  // The "YOU WON!" card over the wheel (or the daily grid), with confetti.
  function showWon(box, w) {
    box.innerHTML = ''
    const card = el('div', 'won-card', box)
    el('div', 'won-ribbon', card, 'YOU WON!')
    const ico = el('div', 'won-ico', card, w.img ? '' : w.icon)
    if (w.img) el('img', '', ico).src = w.img
    el('div', 'won-title', card, w.title).dataset.t = w.title
    el('div', 'won-sub', card, w.sub)
    btn('won-ok', card, pendingGrant ? 'REVEAL!' : 'AWESOME!', () => {
      if (pendingGrant) return api.close()
      box.classList.remove('on')
    })
    const conf = el('div', 'won-confetti', box)
    const cols = ['#ff4f6a', '#ffd23f', '#3fbf3a', '#3aa0ff', '#c26cff', '#ffffff']
    for (let i = 0; i < 36; i++) {
      const c = el('i', '', conf)
      c.style.left = `${Math.random() * 100}%`
      c.style.background = cols[i % cols.length]
      c.style.animationDelay = `${Math.random() * 0.6}s`
      c.style.animationDuration = `${1.4 + Math.random() * 1.2}s`
      c.style.setProperty('--r', `${Math.random() * 720 - 360}deg`)
    }
    box.classList.add('on')
    sfx.claim()
  }
  // Gives a wheel prize; returns what the "YOU WON!" card shows.
  function award(p) {
    const mins = (p.minutes ?? 0) * 60
    switch (p.id) {
      case 'phantom':
        pendingGrant = 'shade-rex'
        return { img: thumb('shade-rex', true), title: '???', sub: p.sub }
      case 'cash': {
        const c = incomeCash(p.minutes, p.minCash)
        addMoney(c)
        return { icon: p.icon, title: `+${money(c)}`, sub: `${p.minutes} min of income!` }
      }
      case 'training':
        addBoost('wheel-xp', '2X TRAINING', p.mult, mins, 'xp')
        break
      case 'luck100':
        addNextLuck(NEXT_THROW_LUCK)
        break
      case 'luck':
        addBoost('wheel-luck', '+50% LUCK', p.mult, mins)
        break
      case 'strength': {
        const g = Math.max(5, Math.round(S.power * (p.pct / 100)))
        S.power += g
        emit('power')
        return { icon: p.icon, title: p.won, sub: `+${short(g)} power!` }
      }
      case 'range':
        addBoost('wheel-range', '+50% RANGE', p.mult, mins, 'dist')
        break
      case 'server':
        addBoost('server-luck', 'SERVER x2 LUCK', p.mult, mins)
        break
    }
    return { icon: p.icon, title: p.won, sub: p.sub }
  }
  const zoneReached = (z) => z.from === 0 || S.stats.best >= z.from
  const bestZone = () => [...ZONES].reverse().find((z) => S.stats.best >= z.from && z.from > 0)?.id ?? ZONES[0].id
  // A random EXOTIC from the furthest zone you have reached.
  function exoticFor() {
    for (const z of [...ZONES].slice(0, ZONES.findIndex((x) => x.id === bestZone()) + 1).reverse()) {
      const pool = DINOS[z.id].filter((d) => rarityOf(d).id === 'exotic')
      if (pool.length) return pool[Math.floor(Math.random() * pool.length)].id
    }
    return DINOS[ZONES[0].id].reduce((a, b) => (b.odds > a.odds ? b : a)).id
  }

  // --- Daily rewards ---
  function daily() {
    frame('daily', 'DAILY REWARDS', '#3fbf3a', 'wide')
    const st = dailyStatus()
    const next = DAILY[st.today % DAILY.length]
    const head = el('div', 'dr-head', body)
    const sub = el('div', 'dr-timer', body)
    if (st.claimed) {
      head.textContent = `${st.today}-DAY STREAK!  Come back tomorrow for ${next.kind === 'exotic' ? 'an EXOTIC' : next.name.toLowerCase().replace(/^./, (c) => c.toUpperCase())} - day 7 is a guaranteed EXOTIC!`
      const tick = () => (sub.textContent = `Next reward in ${clock(secsToTomorrow())}`)
      tick()
      live.push(() => {
        if (!dailyStatus().claimed) return daily()
        tick()
      })
    } else {
      head.textContent = st.today > 1 ? `${st.today - 1}-DAY STREAK!  Your day ${st.today} reward is ready - day 7 is a guaranteed EXOTIC!` : 'Log in every day for bigger rewards - day 7 is a guaranteed EXOTIC!'
      sub.textContent = 'Miss a day and the streak starts over.'
    }
    const grid = el('div', 'dr-grid', body)
    for (const r of DAILY) {
      const done = r.day < st.today || (r.day === st.today && st.claimed)
      const ready = r.day === st.today && !st.claimed
      const big = r.kind === 'exotic'
      const card = el('div', `dr-card ${big ? 'big' : ''} ${done ? 'done' : ''} ${ready ? 'ready' : ''}`, grid)
      el('div', 'dr-day', card, `DAY ${r.day}`)
      if (big) {
        const ico = el('div', 'dr-ico secret', card, '<img alt=""><em>???</em>')
        ico.querySelector('img').src = thumb(exoticPreview, true)
        const txt = el('div', 'dr-txt', card)
        el('b', 'dr-name', txt, r.name).dataset.t = r.name
        el('span', 'dr-sub', txt, r.sub)
      } else {
        el('div', 'dr-ico', card, r.icon)
        el('b', 'dr-name', card, r.name)
        el('span', 'dr-sub', card, r.sub)
      }
      const label = r.day === st.today && st.claimed ? '✓ TODAY!' : done ? '✓ CLAIMED' : ready ? 'CLAIM!' : r.day === st.today + 1 && st.claimed ? 'TOMORROW' : `DAY ${r.day}`
      const parent = big ? card.querySelector('.dr-txt') : card
      btn(`dr-btn ${r.day === st.today && st.claimed ? 'today' : done ? 'claimed' : ready ? 'claim' : big ? 'gold' : 'locked'}`, parent, label, (b) => {
        if (!ready) return shakeEl(b)
        claimDailyReward(b)
      })
    }
    const won = el('div', 'lw-won dr-won', body)
    function claimDailyReward(b) {
      const r = claimDaily()
      if (!r) return shakeEl(b)
      let w = { icon: r.icon, title: r.name, sub: r.sub }
      if (r.kind === 'cash') {
        const c = incomeCash(r.minutes, r.minCash)
        addMoney(c)
        w = { icon: r.icon, title: `+${money(c)}`, sub: `${r.minutes} min of income!` }
      } else if (r.kind === 'strength') {
        const g = Math.max(2, Math.round(S.power * (r.pct / 100)))
        S.power += g
        emit('power')
        w = { icon: r.icon, title: 'STRENGTH', sub: `+${short(g)} power!` }
      } else if (r.kind === 'super') {
        if (!S.superReady) {
          S.superCount += r.n
          if (S.superCount >= THROW.superEvery) {
            S.superReady = true
            S.superCount = 0
          }
        }
        emit('super')
        w = { icon: r.icon, title: 'SUPER THROW', sub: S.superReady ? 'Your Super Throw is ready!' : `+${r.n} on the Super Throw bar!` }
      } else if (r.kind === 'luck') {
        addBoost('daily-luck', '+50% LUCK', r.mult, r.minutes * 60)
        w = { icon: r.icon, title: '+50% LUCK', sub: `+50% luck for ${r.minutes} min!` }
      } else if (r.kind === 'luck100') {
        addNextLuck(NEXT_THROW_LUCK)
        w = { icon: r.icon, title: '100X LUCK', sub: '100x luck on your next throw!' }
      } else if (r.kind === 'exotic') {
        pendingGrant = exoticFor()
        w = { img: thumb(pendingGrant, true), title: 'EXOTIC!', sub: 'A guaranteed EXOTIC dino!' }
      }
      const scroll = body.scrollTop
      daily()
      body.scrollTop = scroll
      // Cover the part of the list that is on screen, wherever it is scrolled to.
      const box = body.querySelector('.dr-won')
      box.style.top = `${body.scrollTop}px`
      box.style.height = `${body.clientHeight}px`
      showWon(box, w)
    }
  }
  const exoticPreview = DINOS[ZONES[0].id].reduce((a, b) => (b.odds > a.odds ? b : a)).id

  // --- Sell ---
  function sell() {
    frame('sell', 'SELL DINOS', '#ff4a4a')
    const keep = new Set(plotDinos().map((d) => d.uid))
    const groups = new Map()
    for (const d of S.dinos) {
      if (!groups.has(d.id)) groups.set(d.id, [])
      groups.get(d.id).push(d)
    }
    const spare = S.dinos.filter((d) => !keep.has(d.uid))
    const sum = spare.reduce((s, d) => s + sellPrice(dinoDef(d.id)), 0)
    const top = el('div', 'win-row-top', body)
    el('span', '', top, `Dinos in your plot are kept. ${spare.length} spare dino${spare.length === 1 ? '' : 's'}.`)
    btn('buy', top, `SELL ALL SPARE • ${money(sum)}`, (b) => {
      if (!spare.length) return shakeEl(b)
      for (const d of spare) sellDino(d.uid)
      sfx.purchase()
      deps.toast(`Sold ${spare.length} dinos for ${money(sum)}`, '#7dff6a')
      sell()
    })
    const list = el('div', 'win-list', body)
    if (!S.dinos.length) el('div', 'empty', list, 'No dinos yet. Throw your harpoon into the mud!')
    const sorted = [...groups.entries()].sort((a, b) => dinoDef(b[0]).odds - dinoDef(a[0]).odds)
    for (const [id, recs] of sorted) {
      const def = dinoDef(id)
      const free = recs.filter((d) => !keep.has(d.uid))
      const row = el('div', 'row', list)
      const im = el('img', 'thumb', row)
      im.src = thumb(id)
      el('div', 'info', row, `<b style="color:${rarityOf(def).color}">${def.name} <small>x${recs.length}</small></b><span>${money(incomeOf(def))}/s • ${recs.length - free.length} in plot</span>`)
      btn(`buy ${free.length ? '' : 'own'}`, row, free.length ? `SELL • ${money(sellPrice(def))}` : 'IN PLOT', (b) => {
        if (!free.length) return shakeEl(b)
        const n = sellDino(free[0].uid)
        sfx.coin()
        deps.toast(`+${money(n)}`, '#7dff6a')
        sell()
      })
    }
  }

  // --- Eggs ---
  function eggs() {
    frame('eggs', 'DINO EGGS', '#ff8a2e')
    const list = el('div', 'egg-list', body)
    // Eggs of every zone you have reached, plus a locked one for the next zone.
    const reached = ZONES.filter(zoneReached)
    const next = ZONES[reached.length]
    for (const z of [...reached].reverse()) {
      const card = el('div', 'egg-card', list)
      card.style.setProperty('--zc', z.color)
      el('div', 'egg', card)
      el('b', '', card, `${z.title} Egg`)
      el('span', '', card, `Hatches a ${z.name.toLowerCase()} dino • 🍀 x${z.egg.luck}`)
      btn('buy', card, money(z.egg.price), (b) => {
        if (!spend(z.egg.price)) return shakeEl(b)
        sfx.purchase()
        api.close()
        deps.onHatch(z.id, false)
      })
    }
    if (next) {
      const card = el('div', 'egg-card lock', list)
      card.style.setProperty('--zc', next.color)
      el('div', 'egg', card)
      el('b', '', card, `${next.title} Egg`)
      el('span', '', card, `🔒 Throw past ${Math.round(next.from)} m to unlock`)
    }
  }

  // --- Dinos (inventory) ---
  function dinos() {
    frame('dinos', 'YOUR DINOS', '#3fbf6a')
    const inPlot = plotDinos()
    const keep = new Set(inPlot.map((d) => d.uid))
    el('div', 'win-row-top', body, `<span>🏡 Plot: ${inPlot.length}/${S.slots} • earning <b style="color:#7dff6a">${money(income())}/s</b></span><span>${S.dinos.length} dinos</span>`)
    const grid = el('div', 'win-grid', body)
    if (!S.dinos.length) el('div', 'empty', grid, 'No dinos yet. Throw your harpoon into the mud!')
    const sorted = [...S.dinos].sort((a, b) => dinoDef(b.id).odds - dinoDef(a.id).odds)
    for (const d of sorted.slice(0, 120)) {
      const def = dinoDef(d.id)
      const r = rarityOf(def)
      const card = el('div', `card ${keep.has(d.uid) ? 'plot' : ''}`, grid)
      card.style.setProperty('--rc', r.color)
      el('img', '', card).src = thumb(d.id)
      el('b', '', card, def.name)
      el('span', 'odds', card, `${money(incomeOf(def))}/s`)
      el('span', 'rar', card, r.name)
      if (keep.has(d.uid)) el('span', 'count', card, '🏡')
    }
  }

  // --- Gifts + chest ---
  function gifts() {
    frame('gifts', 'GIFTS', '#ff4f8f')
    const wrap = el('div', 'gift-wrap', body)
    const g = el('div', 'gift-card', wrap, '<div class="ico">🎁</div><b>Free Gift</b><span class="t"></span>')
    const gb = btn('buy', g, 'CLAIM', (b) => {
      if (S.playTime < S.giftAt) return shakeEl(b)
      S.giftAt = S.playTime + GIFT.every
      const roll = Math.random()
      const inc = income()
      if (roll < 0.45) {
        const n = Math.max(200, Math.round(inc * 60))
        addMoney(n)
        deps.toast(`Gift: +${money(n)}`, '#7dff6a')
      } else if (roll < 0.8) {
        addBoost('gift', `x${GIFT.potionLuck} LUCK`, GIFT.potionLuck, GIFT.potionMinutes * 60)
        deps.toast(`Gift: x${GIFT.potionLuck} Luck potion!`, '#7dff6a')
      } else {
        const n = Math.max(10, Math.round(S.power * 0.1))
        S.power += n
        emit('power')
        deps.toast(`Gift: +${short(n)} Power`, '#6cc8ff')
      }
      sfx.claim()
      emit('boosts')
      gifts()
    })
    const c = el('div', 'gift-card', wrap, '<div class="ico">🧰</div><b>Dino Chest</b><span class="t"></span>')
    const cb = btn('buy', c, '', (b) => {
      const left = (S.chestAt - Date.now()) / 1000
      if (left > 0 && !spend(priceFor(CHEST.min, CHEST.secs))) return shakeEl(b)
      S.chestAt = Date.now() + CHEST.every * 1000
      const n = Math.max(2000, Math.round(income() * 600))
      addMoney(n)
      addBoost('chest', 'x3 LUCK', 3, 300)
      sfx.claim()
      deps.toast(`Chest: +${money(n)} and x3 Luck for 5 min!`, '#ffd23f')
      gifts()
    })
    const render = () => {
      const gl = S.giftAt - S.playTime
      g.querySelector('.t').textContent = gl > 0 ? `Ready in ${clock(gl)}` : 'Ready!'
      gb.classList.toggle('own', gl > 0)
      const cl = (S.chestAt - Date.now()) / 1000
      c.querySelector('.t').textContent = cl > 0 ? `Opens in ${clock(cl)}` : 'Ready!'
      cb.textContent = cl > 0 ? `OPEN NOW • ${money(priceFor(CHEST.min, CHEST.secs))}` : 'OPEN'
    }
    render()
    live.push(render)
  }

  // --- Settings ---
  function settings() {
    frame('settings', 'SETTINGS', '#5f6b8a')
    const f = el('div', 'set', body)
    const slider = (label, key, apply) => {
      const row = el('label', 'set-row', f, `<span>${label}</span>`)
      const input = el('input', '', row)
      input.type = 'range'
      input.min = 0
      input.max = 1
      input.step = 0.05
      input.value = S.settings[key]
      input.addEventListener('input', () => {
        S.settings[key] = Number(input.value)
        apply(S.settings[key])
        emit('settings')
      })
    }
    slider('🎵 Music', 'music', setMusicLevel)
    slider('🔊 Sound effects', 'sfx', setSfxLevel)
    const gRow = el('label', 'set-row', f, '<span>🖥️ Graphics</span>')
    const sel = el('select', '', gRow)
    for (const q of ['Low', 'Medium', 'High', 'Ultra']) el('option', '', sel, q).value = q
    sel.value = S.settings.graphics ?? DEFAULT_GRAPHICS
    sel.addEventListener('change', () => {
      S.settings.graphics = sel.value
      deps.setGraphics(sel.value)
      emit('settings')
    })
    el('div', 'set-help', f, '<b>Controls</b><br>Move: WASD / joystick • Walk onto the yellow pad to aim<br>Throw: click / tap / Space when the slider is at the top')
    btn('buy', f, 'REPLAY TUTORIAL', () => {
      S.tutorial = 0
      emit('tutorial')
      api.close()
    })
  }

  const builders = { index, shop, harpoons, trails, wheel, daily, sell, eggs, dinos, gifts, settings }
  const api = {
    open(name) {
      if (current === name) return api.close()
      builders[name]?.()
      sfx.open()
      deps.onOpen?.(name)
    },
    close() {
      if (!current) return
      if (spinning) return
      current = null
      overlay.classList.remove('on')
      clearInterval(refreshTimer)
      setDucked(false)
      sfx.close()
      deps.onClose?.()
      if (pendingGrant) {
        const id = pendingGrant
        pendingGrant = null
        deps.onGrant?.(id)
      }
    },
    isOpen: () => !!current,
    current: () => current,
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && current) {
      e.stopPropagation()
      api.close()
    }
  }, true)
  return api
}
