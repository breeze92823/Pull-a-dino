// Menu windows: one modal shell, one builder per window. Every price is cash.
import './windows.css'
import { AD_PLACEMENTS, AUTO_PRICE, CHEST, DAILY, DEFAULT_GRAPHICS, DINOS, EGG_DELETE_MAX, EGG_LUCKY, EGG_PERKS, EGG_TYPES, GIFT, HARPOONS, INDEX_ZONE_BONUS, NEXT_THROW_LUCK, PENS, RARITIES, THROW, TRAILS, WHEEL, ZONES } from './config.js'
import { S, remote, addBoost, addMoney, addNextLuck, claimDaily, comma, dailyStatus, dinoDef, secsToTomorrow, wheelSecs, emit, income, nextHarpoon, incomeOf, money, plotDinos, priceFor, rarityOf, sellDino, sellPrice, short, slotPrice, spend, zonesComplete, PLOT_MAX_LEVEL, plotLevel, slotsAt, upgradePlot, addToPlot, clearPlot, placeBest, removeFromPlot, worstPlaced } from './state.js'
import { thumb } from './dinos.js'
import { buyPerk, eggChances, eggLuck, eggPerk, eggPrice, eggType, eggUnlocked, luckyLeft, maxHatch, zoneHatched } from './eggs.js'
import { chanceText } from './hatch.js'
import { harpoonThumb } from './harpoon.js'
import { harpoonBought, harpoonEquipped, serverAdSpin, serverClaimDaily, serverSpin } from './net.js'
import { rewardedAvailable, showRewarded } from './bloxity.js'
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
  // Every zone is one row: a zone card on the left (name, island, distance) and its
  // 8 dinos in a 4x2 grid of rarity-coloured cards with a progress bar underneath.
  // Opens scrolled to the furthest zone reached. Thumbnails render lazily as rows scroll in.
  function index(zoneId = bestZone()) {
    frame('index', 'DINO INDEX', '#9b4dff', 'win-index')
    const list = el('div', 'ix-list', body)
    const total = ZONES.reduce((n, z) => n + DINOS[z.id].length, 0)
    const all = ZONES.reduce((n, z) => n + DINOS[z.id].filter((d) => S.found[d.id]).length, 0)
    const pct = `${Math.round(INDEX_ZONE_BONUS * 100)}%`
    const queue = [] // [img, id, silhouette]
    let pumping = false
    const pump = () => {
      if (current !== 'index') return (queue.length = 0), (pumping = false)
      for (let i = 0; i < 4 && queue.length; i++) {
        const [img, id, sil] = queue.shift()
        img.src = thumb(id, sil)
      }
      if (queue.length) requestAnimationFrame(pump)
      else pumping = false
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        io.unobserve(e.target)
        queue.push(...e.target._thumbs)
      }
      if (queue.length && !pumping) (pumping = true), requestAnimationFrame(pump)
    }, { root: list, rootMargin: '200px 0px' })
    let focus = null
    for (const z of ZONES) {
      const pool = DINOS[z.id]
      const have = pool.filter((d) => S.found[d.id]).length
      const reached = zoneReached(z)
      const row = el('div', `ix-zone ${reached ? '' : 'lock'} ${have === pool.length ? 'done' : ''}`, list)
      row.style.setProperty('--zc', z.color)
      row.style.setProperty('--f0', z.floor[0])
      row.style.setProperty('--f1', z.floor[1])
      row._thumbs = []
      const side = el('div', 'ix-side', row)
      el('div', 'ix-name', side, `${z.name}<small>${reached ? `${short(Math.round(z.from))}-${short(Math.round(z.to))} m` : `🔒 Throw ${short(Math.round(z.from))} m`}</small>`)
      el('div', 'ix-island', side, `<i></i><b>${reached ? '' : '🔒'}</b>`)
      el('div', 'ix-reward', side, `${have === pool.length ? '✅' : '🎁'} +${pct} <span>MONEY</span>`)
      const grid = el('div', 'ix-grid', row)
      grid.style.setProperty('--cols', Math.max(4, Math.ceil(pool.length / 2)))
      for (const d of pool) {
        const def = dinoDef(d.id)
        const r = rarityOf(def)
        const got = !!S.found[d.id]
        const card = el('div', `ix-card ${got ? 'got' : ''} ${got && def.name.length > 10 ? 'long' : ''}`, grid)
        card.style.setProperty('--rc', r.color)
        el('b', '', card, got ? def.name : '???')
        const img = el('img', '', card)
        img.alt = ''
        img.draggable = false
        row._thumbs.push([img, d.id, !got])
        el('span', 'odds', card, `1 in ${short(def.odds)}`)
        if (got) el('span', 'count', card, `x${S.found[d.id]}`)
      }
      el('div', 'ix-bar', row, `<i style="width:${(have / pool.length) * 100}%"></i><em>${have}/${pool.length}</em>`)
      io.observe(row)
      if (z.id === zoneId) focus = row
    }
    el('div', 'ix-foot', body, `<span>📖 Unlocked: <b>${all}/${total}</b></span><span>•</span><span>Complete a zone: <b>+${pct} money</b></span><span>•</span><span>💰 Money bonus: <b class="${zonesComplete() ? 'up' : ''}">+${Math.round(INDEX_ZONE_BONUS * zonesComplete() * 100)}%</b></span>`)
    if (focus) requestAnimationFrame(() => (list.scrollTop = focus.offsetTop - 4))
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
    el('div', 'swatch', slotRow, '🏡').style.background = '#7dff6a'
    el('div', 'info', slotRow, `<b>Plot Upgrade <small>Lv ${plotLevel()}/${PLOT_MAX_LEVEL}</small></b><span>${S.slots}/${PENS.max} dinos earn cash in your plot</span>`)
    btn('buy', slotRow, 'OPEN', () => plot())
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

  // --- Plot upgrade (the green pad outside your plot, or SHOP > Plot Upgrade) ---
  // Every level opens one more spot for a dino that earns cash. Cash only.
  function plot() {
    frame('plot', 'PLOT UPGRADE', '#3fbf3a')
    const lv = plotLevel()
    const maxed = lv >= PLOT_MAX_LEVEL
    const top = el('div', 'pu-top', body)
    el('div', 'pu-badge', top, `<small>LEVEL</small><b>${lv}</b><small>of ${PLOT_MAX_LEVEL}</small>`)
    el('div', 'pu-cap', top, maxed
      ? `<b>${S.slots} dino spots</b><span>Your plot is fully upgraded!</span>`
      : `<b>${slotsAt(lv)} <i>➜</i> ${slotsAt(lv + 1)} dino spots</b><span>Level ${lv + 1} opens one more spot. Every placed dino earns cash each second.</span>`)
    const track = el('div', 'pu-track', body)
    for (let L = 1; L <= PLOT_MAX_LEVEL; L++) {
      const pip = el('div', `pu-pip${L <= lv ? ' on' : ''}${L === lv + 1 ? ' next' : ''}`, track, `<b>${L}</b><small>${slotsAt(L)}🦖</small>`)
      pip.title = `Level ${L}: ${slotsAt(L)} dinos`
    }
    el('div', 'pu-stat', body, `🏡 ${plotDinos().length}/${S.slots} spots used • earning <b>${money(income())}/s</b>`)
    const price = maxed ? 0 : slotPrice()
    const b = btn(`buy big ${maxed ? 'eq' : ''}`, body, maxed ? 'MAX LEVEL' : `UPGRADE TO LV ${lv + 1} • ${money(price)}`, (b) => {
      if (maxed) return
      if (!upgradePlot()) return shakeEl(b)
      sfx.purchase()
      plot()
    })
    if (!maxed) {
      const need = el('div', 'pu-need', body)
      const sync = () => {
        const lack = price - S.money
        b.classList.toggle('poor', lack > 0)
        need.textContent = lack > 0 ? `Need ${money(lack)} more` : ''
      }
      sync()
      live.push(sync)
    }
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
    const freeBtn = btn('lw-btn free', btns, '', (b) => spin('free', b))
    const paidBtn = btn('lw-btn paid', btns, '', (b) => spin('paid', b))
    // Rewarded ad: an extra spin, granted by the server only once Boxity verifies the ad was watched.
    const adBtn = btn('lw-btn ad', btns, '📺 WATCH AD: FREE SPIN', (b) => spin('ad', b))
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
      adBtn.style.display = remote.wheel && rewardedAvailable() ? '' : 'none'
      adBtn.classList.toggle('off', spinning)
      info.textContent = S.wheelFree < WHEEL.cap ? `Next free spin in ${clock(Math.max(0, wheelSecs()))}` : `Free spins are full (${WHEEL.cap})!`
    }
    render()
    live.push(render)
    // Connected, the server spends the free spin and picks the prize (net.js serverSpin);
    // offline the wheel runs on this browser's clock and rolls here.
    async function spin(mode, b) {
      if (spinning) return
      const free = mode === 'free'
      if (free && S.wheelFree <= 0) return shakeEl(b)
      if (mode === 'paid' && !spend(wheelPrice())) {
        deps.toast('Not enough cash!', '#ff7a7a')
        return shakeEl(b)
      }
      won.classList.remove('on')
      spinning = true
      render()
      let idx
      if (mode === 'ad') {
        const r = await showRewarded(AD_PLACEMENTS.wheelSpin)
        idx = r.status === 'completed' && r.rewardToken ? await serverAdSpin(r.rewardToken) : -1
        if (idx === null) idx = -1 // the reward is the server's to grant: no server, no spin
        if (idx === -1) deps.toast('No ad right now - try again later!', '#ff7a7a')
      } else idx = await serverSpin(!free)
      if (idx === -1) {
        spinning = false
        render()
        return shakeEl(b)
      }
      if (idx === null) {
        if (free) {
          if (S.wheelFree === WHEEL.cap) S.wheelAt = S.playTime + WHEEL.freeEvery
          S.wheelFree--
        }
        let r = Math.random() * WHEEL.prizes.reduce((s, p) => s + p.chance, 0)
        for (idx = 0; idx < n - 1; idx++) {
          r -= WHEEL.prizes[idx].chance
          if (r < 0) break
        }
      }
      emit('boosts')
      deps.setWheelSpinning(true)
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
    // Connected, the server's UTC streak decides (net.js serverClaimDaily); offline, this browser's.
    async function claimDailyReward(b) {
      if (spinning) return
      spinning = true // the window stays open until the server answers
      const day = await serverClaimDaily()
      spinning = false
      const r = day === null ? claimDaily() : day > 0 ? DAILY[day - 1] : null
      if (!r) {
        if (day === 0) daily() // the server says it is already claimed: show its state
        return shakeEl(b)
      }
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
  // Zone tabs on top; the three eggs of the selected zone (Basic / Golden / Rainbow) and the
  // selected egg's contents with each dino's exact chance at your luck; HATCH x1 / x3 / x8;
  // the lucky meter; the hatch perks (bought once with cash) and the auto-delete rarities.
  let eggZoneId = null
  let eggTypeId = 'basic'
  function eggs() {
    frame('eggs', 'DINO EGGS', '#ff8a2e', 'wide')
    const reached = ZONES.filter(zoneReached)
    const next = ZONES[reached.length]
    if (!reached.some((z) => z.id === eggZoneId)) eggZoneId = reached[reached.length - 1].id
    const zone = ZONES.find((z) => z.id === eggZoneId)
    let type = eggType(eggTypeId)
    if (!eggUnlocked(zone, type)) type = EGG_TYPES[0]
    const tabs = el('div', 'win-tabs zones', body)
    let onTab = null
    for (const z of reached) {
      const t = btn(`tab ${z.id === zone.id ? 'on' : ''}`, tabs, z.title, () => {
        eggZoneId = z.id
        eggs()
      })
      t.style.setProperty('--tc', z.color)
      if (z.id === zone.id) onTab = t
    }
    if (next) {
      const t = btn('tab lock', tabs, `🔒 ${next.title}`, (b) => {
        deps.toast(`Throw past ${Math.round(next.from)} m to unlock ${next.title} eggs`, '#ffd23f')
        shakeEl(b)
      })
      t.style.setProperty('--tc', next.color)
    }
    requestAnimationFrame(() => onTab?.scrollIntoView({ block: 'nearest', inline: 'center' }))

    // Lucky meter + totals.
    const left = luckyLeft()
    const meter = el('div', 'eg-meter', body)
    el('div', 'eg-bar', meter, `<i style="width:${((EGG_LUCKY.every - left) / EGG_LUCKY.every) * 100}%"></i><em>🍀 ${left === 1 ? 'Next egg is a LUCKY HATCH!' : `Lucky hatch (x${EGG_LUCKY.mult} luck) in ${left} eggs`}</em>`)
    el('span', '', meter, `🥚 ${comma(S.eggs.hatched)} hatched`)

    const main = el('div', 'eg-main', body)
    const types = el('div', 'eg-types', main)
    for (const t of EGG_TYPES) {
      const open = eggUnlocked(zone, t)
      const card = btn(`eg-type ${t.id === type.id ? 'on' : ''} ${open ? '' : 'lock'}`, types, '', (b) => {
        if (!open) return shakeEl(b)
        eggTypeId = t.id
        eggs()
      })
      card.style.setProperty('--ec', t.color ?? zone.color)
      card.dataset.type = t.id
      el('div', 'egg', card)
      el('b', '', card, `${zone.title} ${t.name}`)
      el('span', '', card, open ? `🍀 x${short(zone.egg.luck * t.luck)} luck • ${money(eggPrice(zone, t))}` : `🔒 Hatch ${t.unlock - zoneHatched(zone.id)} more ${zone.name.toLowerCase()} eggs`)
    }

    const luck = eggLuck(zone, type)
    const pool = el('div', 'eg-pool', main)
    el('div', 'eg-pool-head', pool, `<b>${type.icon} ${zone.title} ${type.name}</b><span>Your egg luck: 🍀 x${short(luck)}</span>`)
    const grid = el('div', 'eg-grid', pool)
    for (const { def, p } of eggChances(zone, type, luck)) {
      const r = rarityOf(def)
      const c = el('div', `card ${def.prism ? 'prism' : ''}`, grid)
      c.style.setProperty('--rc', r.color)
      el('img', '', c).src = thumb(def.id)
      el('b', '', c, def.name)
      el('span', 'odds', c, chanceText(p))
      el('span', 'rar', c, def.prism ? 'PRISMATIC' : r.name)
      if (S.found[def.id]) el('span', 'count', c, '✓')
    }

    // Hatch buttons.
    const price = eggPrice(zone, type)
    const acts = el('div', 'eg-acts', body)
    for (const n of [1, 3, 8]) {
      const owned = n <= maxHatch()
      const perk = n === 3 ? 'triple' : 'octo'
      const label = owned ? `HATCH x${n} • ${money(price * n)}` : `🔒 x${n} • ${eggPerk(perk).name}`
      btn(`buy eg-hatch ${owned ? '' : 'own'}`, acts, label, (b) => {
        if (!owned) {
          deps.toast(`Buy ${eggPerk(perk).name} below to open ${n} eggs at once`, '#ffd23f')
          return shakeEl(b)
        }
        if (S.money < price * n) {
          deps.toast('Not enough cash!', '#ff7a7a')
          return shakeEl(b)
        }
        api.close()
        deps.onHatch(zone.id, type.id, n)
      })
    }

    // Perks.
    el('div', 'win-sec', body, 'Hatch upgrades')
    const perks = el('div', 'eg-perks', body)
    for (const p of EGG_PERKS) {
      const owned = S.eggs[p.id]
      const card = el('div', `eg-perk ${owned ? 'owned' : ''}`, perks)
      el('i', '', card, p.icon)
      el('div', 'info', card, `<b>${p.name}</b><span>${p.sub}</span>`)
      const toggle = p.id === 'fast' ? 'fastOn' : p.id === 'auto' ? 'autoOn' : null
      if (owned && toggle) {
        btn(`buy ${S.eggs[toggle] ? 'eq' : 'own'}`, card, S.eggs[toggle] ? 'ON' : 'OFF', () => {
          S.eggs[toggle] = !S.eggs[toggle]
          emit('eggs')
          sfx.press()
          eggs()
        })
      } else if (owned) {
        btn('buy own', card, 'OWNED ✓', (b) => shakeEl(b))
      } else {
        const locked = p.needs && !S.eggs[p.needs]
        btn(`buy ${locked ? 'own' : ''}`, card, locked ? `🔒 ${eggPerk(p.needs).name} first` : money(p.price), (b) => {
          if (!buyPerk(p.id)) return shakeEl(b)
          sfx.purchase()
          deps.toast(`${p.name} unlocked!`, '#7dff6a')
          eggs()
        })
      }
    }

    // Auto-delete.
    el('div', 'win-sec', body, 'Auto-delete <small>(sold the moment they hatch • new dinos are always kept)</small>')
    const del = el('div', 'eg-del', body)
    for (let i = 0; i <= EGG_DELETE_MAX; i++) {
      const r = RARITIES[i]
      const on = S.eggs.del.includes(i)
      const chip = btn(`eg-chip ${on ? 'on' : ''}`, del, `${on ? '🗑️ ' : ''}${r.name}`, () => {
        S.eggs.del = on ? S.eggs.del.filter((x) => x !== i) : [...S.eggs.del, i]
        emit('eggs')
        sfx.press()
        const scroll = body.scrollTop
        eggs()
        body.scrollTop = scroll
      })
      chip.style.setProperty('--rc', r.color)
    }
  }

  // --- Dinos (inventory) ---
  // Your dinos, best earners first. Each card adds it to the plot or takes it off; on a full
  // plot ADD becomes SWAP (replaces your worst earner). PLACE BEST fills the plot with the top
  // earners. The tutorial's first dino is set down by walking to the plot, so these wait.
  function dinos() {
    const scroll = current === 'dinos' ? body.scrollTop : 0
    frame('dinos', 'YOUR DINOS', '#3fbf6a')
    const inPlot = plotDinos()
    const keep = new Set(inPlot.map((d) => d.uid))
    const tut = S.tutorial === 1
    const top = el('div', 'win-row-top', body, `<span>🏡 Plot: ${inPlot.length}/${S.slots} • earning <b style="color:#7dff6a">${money(income())}/s</b></span><span>${S.dinos.length} dinos</span>`)
    const acts = el('div', 'dn-acts', top)
    const redo = () => {
      sfx.pickUp?.()
      dinos()
    }
    btn('buy', acts, '⭐ PLACE BEST', (b) => (tut || !placeBest() ? shakeEl(b) : redo()))
    btn('buy own', acts, 'REMOVE ALL', (b) => (!clearPlot() ? shakeEl(b) : redo()))
    btn('buy own', acts, '🏡 UPGRADE', () => plot())
    if (tut) el('div', 'dn-note', body, 'Carry your first dino to your plot and set it down!')
    const grid = el('div', 'win-grid', body)
    if (!S.dinos.length) el('div', 'empty', grid, 'No dinos yet. Throw your harpoon into the mud!')
    const full = inPlot.length >= S.slots
    const worst = worstPlaced()
    const worstInc = worst ? incomeOf(dinoDef(worst.id)) : 0
    const sorted = [...S.dinos].sort((a, b) => incomeOf(dinoDef(b.id)) - incomeOf(dinoDef(a.id)) || (keep.has(b.uid) ? 1 : 0) - (keep.has(a.uid) ? 1 : 0))
    for (const d of sorted.slice(0, 120)) {
      const def = dinoDef(d.id)
      const r = rarityOf(def)
      const placed = keep.has(d.uid)
      const card = el('div', `card ${placed ? 'plot' : ''}`, grid)
      card.style.setProperty('--rc', r.color)
      el('img', '', card).src = thumb(d.id)
      el('b', '', card, def.name)
      el('span', 'odds', card, `${money(incomeOf(def))}/s`)
      el('span', 'rar', card, r.name)
      if (placed) {
        el('span', 'count', card, '🏡')
        btn('buy dn-btn own', card, 'REMOVE', (b) => (removeFromPlot(d.uid) ? redo() : shakeEl(b)))
      } else {
        const better = !full || incomeOf(def) > worstInc
        const label = !full ? 'ADD' : better ? 'SWAP' : 'FULL'
        const b = btn(`buy dn-btn ${better && !tut ? '' : 'poor'}`, card, label, (b) => (!tut && addToPlot(d.uid) ? redo() : shakeEl(b)))
        if (full && better) b.title = `Replaces ${dinoDef(worst.id).name} (${money(worstInc)}/s)`
      }
    }
    body.scrollTop = scroll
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

  const builders = { index, shop, plot, harpoons, trails, wheel, daily, sell, eggs, dinos, gifts, settings }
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
