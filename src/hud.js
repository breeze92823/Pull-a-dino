// The HUD. Plain DOM over the canvas, laid out with relative units so it fits
// phones (portrait and landscape) and desktops. The Bloxity toolbar corner (top
// left) stays clear. Modes: explore (hub), aim (meter + offers), flight (luck
// readout + zone ladder), reveal (everything but the stats tucked away).
import './hud.css'
import { CHEST, OFFERS, THROW, ZONES } from './config.js'
import { S, backpack, chipSources, dailyStatus, dinoDef, incomeOf, money, on, priceFor, rarityOf, short, standingLuck } from './state.js'
import { thumb } from './dinos.js'
import { onReservedAreas } from './bloxity.js'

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
    fn(b, e)
  })
  b.addEventListener('pointerdown', (e) => e.stopPropagation())
  return b
}
const clock = (s) => {
  s = Math.max(0, Math.ceil(s))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}
const ROMAN = ['I', 'II', 'III']

export function createHud(h) {
  const root = el('div', 'hud', document.body)
  // Boxity's toolbar + chat feed (top left): exposed as CSS vars so the compact phone
  // layout in hud.css keeps every HUD piece out of them.
  onReservedAreas((areas) => {
    let bar = 0
    let chat = 0
    let chatW = 0
    for (const a of areas) {
      const bottom = (a.top || 0) + (a.height || 0)
      if (a.id === 'chat') {
        chat = Math.max(chat, bottom)
        chatW = Math.max(chatW, (a.left || 0) + (a.width || 0))
      } else bar = Math.max(bar, bottom)
    }
    root.style.setProperty('--rsv-bar', `${Math.round(bar)}px`)
    root.style.setProperty('--rsv-chat', `${Math.round(Math.max(bar, chat))}px`)
    root.style.setProperty('--rsv-chat-w', `${Math.round(chatW)}px`)
  })
  // Full-screen tap layer for the throw/reveal (above the canvas and touch controls,
  // below the HUD buttons).
  const tap = el('div', 'hud-tap', root)
  tap.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    h.onTap()
  })

  // --- Left column ---
  const left = el('div', 'hud-left', root)
  btn('hud-big', left, '<i>📖</i><b data-t="INDEX">INDEX</b>', () => h.onOpen('index'))
  btn('hud-big', left, '<i>🛍️</i><b data-t="SHOP">SHOP</b>', () => h.onOpen('shop'))
  const gifts = btn('hud-big hud-gift', left, '<i>🎁</i><b data-t="GIFTS">GIFTS</b><span class="hud-badge"></span><em class="hud-pill"></em>', () => h.onOpen('gifts'))
  const chest = btn('hud-chest', left, '<em class="hud-timer"></em><i>🧰</i><em class="hud-pill green"></em>', () => h.onOpen('gifts'))

  // --- Stats (bottom left) ---
  const stats = el('div', 'hud-stats', root)
  const powerRow = el('div', 'hud-stat power', stats, '<i>💪</i><b></b>')
  const moneyRow = el('div', 'hud-stat money', stats, '<i>💵</i><b></b><span class="hud-inc"></span>')
  const powerEl = powerRow.querySelector('b')
  const moneyEl = moneyRow.querySelector('b')
  const incEl = moneyRow.querySelector('.hud-inc')

  // --- Right column ---
  const right = el('div', 'hud-right', root)
  btn('hud-big', right, '<i>🥚</i><b data-t="EGGS">EGGS</b>', () => h.onOpen('eggs'))
  btn('hud-big', right, '<i>🦖</i><b data-t="DINOS">DINOS</b>', () => h.onOpen('dinos'))
  const wheelBtn = btn('hud-big hud-wheel', right, '<i>🎡</i><b data-t="WHEEL">WHEEL</b><span class="hud-badge"></span>', () => h.onOpen('wheel'))
  const dailyBtn = btn('hud-big hud-daily', right, '<i>📅</i><b data-t="DAILY">DAILY</b><span class="hud-badge"></span>', () => h.onOpen('daily'))

  // --- Super throw + luck chip (top right) ---
  const sup = el('div', 'hud-super', root, '<i>⭐</i><div><b>SUPER THROW</b><span></span><div class="bar"><div></div></div></div>')
  const supCount = sup.querySelector('span')
  const supFill = sup.querySelector('.bar div')
  const luckChip = el('div', 'hud-luckchip', root)

  // --- Boosts + buttons (bottom right) ---
  const br = el('div', 'hud-br', root)
  const chips = el('div', 'hud-chips', br)
  const tools = el('div', 'hud-tools', br)
  const autoBtn = btn('hud-round auto', tools, '🎯<small>AUTO</small>', () => h.onAutoToggle())
  btn('hud-round', tools, '⚙️', () => h.onOpen('settings'))

  // --- Top centre: hint + tutorial ---
  const hint = el('div', 'hud-hint', root)
  const tut = el('div', 'hud-tut', root, '<div class="tag">STEP 1/5</div><i>🎯</i><div class="txt"><b></b><span></span></div>')
  btn('skip', tut, 'SKIP', () => h.onSkipTutorial())
  let tutStep = -1
  const tutTag = tut.querySelector('.tag')
  const tutTitle = tut.querySelector('b')
  const tutSub = tut.querySelector('.txt span')

  // --- Aim: meter, offers, prompt ---
  const aim = el('div', 'hud-aim', root)
  const meter = el('div', 'meter', aim, '<div class="cap"></div><div class="tube">' + '<i></i>'.repeat(7) + '</div><div class="slider"></div><div class="gain"></div>')
  const slider = meter.querySelector('.slider')
  const gainEl = meter.querySelector('.gain')
  const offers = el('div', 'offers', aim)
  const offerEls = {}
  for (const o of OFFERS) {
    const b = btn(`offer ${o.big ? 'big' : ''}`, offers, `<b>${o.big ? '🍀 ' : ''}${o.name}</b><span class="price"></span><span class="sub">${o.sub} • tap to buy</span>`, () => h.onOffer(o.id))
    if (o.color) b.style.setProperty('--oc', o.color)
    offerEls[o.id] = b
  }
  const autoOffer = btn('offer auto', offers, '<b>🎯 AUTO</b><span class="price"></span>', () => h.onAutoToggle())
  const prompt = el('div', 'prompt', aim, '<b>Click to throw!</b><span>Stop the slider at the TOP for a PERFECT throw!</span>')
  if (matchMedia('(pointer: coarse)').matches) prompt.querySelector('b').textContent = 'Tap to throw!'
  btn('leave', aim, '✕ LEAVE', () => h.onLeave())

  // Rating + power pop.
  const rating = el('div', 'hud-rating', root)
  const powerPop = el('div', 'hud-powerpop', root)

  // --- Flight readout + zone ladder ---
  const flight = el('div', 'hud-flight', root, '<div class="luck"><b></b><span>LUCK</span></div><div class="zone"><i></i><b></b></div><div class="dist"></div>')
  const fLuck = flight.querySelector('.luck b')
  const fZoneSq = flight.querySelector('.zone i')
  const fZone = flight.querySelector('.zone b')
  const fDist = flight.querySelector('.dist')
  const ladder = el('div', 'hud-ladder', root)
  const ladderBar = el('div', 'track', ladder, '<div></div>')
  const ladderFill = ladderBar.querySelector('div')
  const rungs = ZONES.map((z, i) => {
    const r = el('div', 'rung', ladder, `<i style="background:${z.color}"></i><b data-t="${z.name}">${z.name}</b><div class="tiers">${ROMAN.map((x) => `<span>${x}</span>`).join('')}</div>`)
    r.style.order = ZONES.length - i
    return r
  })
  const zoneBanner = el('div', 'hud-zonebanner', root)
  const toasts = el('div', 'hud-toasts', root)

  // --- Interaction prompt ("E  Pick up"): a card under the player, tappable on touch ---
  const coarse = matchMedia('(pointer: coarse)').matches
  let promptAction = null
  const act = btn('hud-act', root, '<kbd>E</kbd><div><small></small><b></b></div>', () => promptAction?.())
  const actKey = act.querySelector('kbd')
  const actSmall = act.querySelector('small')
  const actBig = act.querySelector('b')
  if (coarse) actKey.textContent = '👆'

  // --- Backpack hotbar: dinos you own that are not on your plot. Tap one to carry it. ---
  const bar = el('div', 'hud-hotbar', root)
  let barKey = ''
  const fresh = new Set() // uids just won: their slot pulses until you pick one up
  function refreshBar(e) {
    if (e?.rec) fresh.add(e.rec.uid)
    if (S.carry != null) fresh.delete(S.carry)
    for (const uid of fresh) if (!backpack().some((d) => d.uid === uid)) fresh.delete(uid)
    const list = backpack().sort((a, b) => incomeOf(dinoDef(b.id)) - incomeOf(dinoDef(a.id)))
    const key = list.map((d) => d.uid).join(',') + '|' + S.carry + '|' + [...fresh].join(',')

    if (key === barKey) return
    barKey = key
    bar.innerHTML = ''
    // Group duplicates of the same species (the carried one stands alone so it can be put back).
    const groups = []
    for (const d of list) {
      const g = d.uid !== S.carry && groups.find((x) => x.id === d.id && !x.carried)
      if (g) g.uids.push(d.uid)
      else groups.push({ id: d.id, uids: [d.uid], carried: d.uid === S.carry })
    }
    groups.slice(0, 9).forEach((g, i) => {
      const def = dinoDef(g.id)
      const isNew = !g.carried && g.uids.some((u) => fresh.has(u))
      const b = btn(`slot ${g.carried ? 'on' : ''} ${isNew ? 'new' : ''}`, bar, `<em>${money(incomeOf(def))}/s</em><img alt=""><small>${coarse ? '' : i + 1}</small>${g.uids.length > 1 ? `<span>x${g.uids.length}</span>` : ''}`, () => h.onHotbar(g.carried ? null : g.uids[0]))
      b.style.setProperty('--rc', rarityOf(def).color)
      b.querySelector('img').src = thumb(g.id)
      b.title = def.name
    })
    bar.classList.toggle('on', groups.length > 0)
  }
  on('dinos', refreshBar)
  on('carry', refreshBar)
  refreshBar()

  // --- Updates ---
  let lastMoney = -1
  let lastPower = -1
  function refreshStats() {
    if (S.money !== lastMoney) {
      moneyEl.textContent = money(S.money)
      moneyEl.dataset.t = moneyEl.textContent
      lastMoney = S.money
    }
    if (S.power !== lastPower) {
      powerEl.textContent = short(S.power)
      powerEl.dataset.t = powerEl.textContent
      lastPower = S.power
    }
    supCount.textContent = S.superReady ? 'READY!' : `${S.superCount}/${THROW.superEvery}`
    supFill.style.width = `${(S.superReady ? 1 : S.superCount / THROW.superEvery) * 100}%`
    sup.classList.toggle('ready', S.superReady)
    autoBtn.style.display = S.autoOwned ? '' : 'none'
    autoBtn.classList.toggle('on', S.autoOn)
  }
  function refreshChips() {
    chips.innerHTML = ''
    const L = standingLuck()
    luckChip.innerHTML = `🍀 x${L.toFixed(L < 10 ? 2 : 1)} LUCK`
    for (const s of chipSources()) {
      el('div', `chip ${s.cls ?? ''}`, chips, `${s.icon} ${s.text}${s.left !== undefined ? ` • <span>${clock(s.left)}</span>` : ''}`)
    }
  }
  function refreshTimers() {
    const gLeft = S.giftAt - S.playTime
    const giftReady = gLeft <= 0
    gifts.querySelector('.hud-pill').textContent = giftReady ? 'CLAIM!' : clock(gLeft)
    gifts.classList.toggle('ready', giftReady)
    gifts.querySelector('.hud-badge').textContent = giftReady ? '1' : ''
    const cLeft = (S.chestAt - Date.now()) / 1000
    chest.querySelector('.hud-timer').textContent = cLeft > 0 ? clock(cLeft) : 'READY'
    chest.querySelector('.hud-pill').textContent = cLeft > 0 ? money(priceFor(CHEST.min, CHEST.secs)) : 'OPEN!'
    chest.classList.toggle('ready', cLeft <= 0)
    // Chip timers tick every second.
    const spans = chips.querySelectorAll('.chip span')
    let i = 0
    for (const s of chipSources()) {
      if (s.left === undefined) continue
      if (spans[i]) spans[i].textContent = clock(s.left)
      i++
    }
    wheelBtn.querySelector('.hud-badge').textContent = S.wheelFree > 0 ? String(S.wheelFree) : ''
    const daily = dailyStatus()
    dailyBtn.querySelector('.hud-badge').textContent = daily.claimed ? '' : '1'
    dailyBtn.classList.toggle('ready', !daily.claimed)
  }
  on('money', refreshStats)
  on('power', refreshStats)
  on('super', refreshStats)
  on('boosts', refreshChips)
  on('daily', refreshTimers)
  on('shop', () => {
    refreshStats()
    refreshChips()
  })
  let timerAcc = 1
  on('tick', (dt) => {
    timerAcc += dt
    if (timerAcc >= 0.5) {
      timerAcc = 0
      refreshTimers()
      refreshStats()
    }
  })
  on('income', (n) => {
    refreshStats()
    incEl.textContent = `+${money(n)}`
    incEl.classList.remove('go')
    void incEl.offsetWidth
    incEl.classList.add('go')
  })
  refreshStats()
  refreshChips()
  refreshTimers()

  const api = {
    root,
    setMode(mode) {
      root.dataset.mode = mode
      document.body.classList.toggle('cine', mode !== 'explore')
    },
    meter(v) {
      slider.style.bottom = `calc(${(v * 100).toFixed(2)}% - 0.55em)`
    },
    aimInfo({ gain }) {
      gainEl.textContent = `+${short(gain)}`
      api.refreshOffers()
    },
    refreshOffers(active = {}) {
      for (const o of OFFERS) {
        const b = offerEls[o.id]
        const bought = active[o.id]
        b.classList.toggle('bought', !!bought)
        b.querySelector('.price').textContent = bought ? 'ACTIVE ✓' : money(priceFor(o.min, o.secs))
      }
      autoOffer.style.display = S.autoOwned ? 'none' : ''
      autoOffer.querySelector('.price').textContent = `${money(h.autoPrice)} • forever`
    },
    rating(text, color, gain) {
      rating.textContent = text
      rating.dataset.t = text
      rating.style.color = color
      rating.classList.remove('go')
      void rating.offsetWidth
      rating.classList.add('go')
      if (gain > 0) {
        powerPop.innerHTML = `+${short(gain)} Power`
        powerPop.classList.remove('go')
        void powerPop.offsetWidth
        powerPop.classList.add('go')
      }
    },
    flight({ luck, zone, tier, dist, progress }) {
      fLuck.textContent = `${luck.toFixed(luck < 100 ? 2 : 0)}X`
      fZone.textContent = `${zone.name} ${ROMAN[tier]}`
      fZoneSq.style.background = zone.color
      fDist.textContent = `${Math.round(dist)} m`
      // 30 zones do not fit: show the one behind, the current one and the next three.
      const zi = ZONES.indexOf(zone)
      const lo = Math.max(0, Math.min(zi - 1, ZONES.length - 5))
      const hi = Math.min(ZONES.length - 1, lo + 4)
      const span = ZONES[hi].to - ZONES[lo].from
      ladderFill.style.height = `${Math.max(0, Math.min(100, ((dist - ZONES[lo].from) / span) * 100))}%`
      rungs.forEach((r, i) => {
        const cur = i === zi
        r.classList.toggle('far', i < lo || i > hi)
        r.classList.toggle('cur', cur)
        r.classList.toggle('past', zi > i)
        if (cur) r.querySelectorAll('.tiers span').forEach((s, k) => s.classList.toggle('on', k <= tier))
      })
    },
    zoneBanner(text, color) {
      zoneBanner.textContent = text
      zoneBanner.style.setProperty('--zc', color)
      zoneBanner.classList.remove('go')
      void zoneBanner.offsetWidth
      zoneBanner.classList.add('go')
    },
    toast(text, color = '#ffffff') {
      const t = el('div', 'toast', toasts, text)
      t.style.color = color
      setTimeout(() => t.classList.add('out'), 2600)
      setTimeout(() => t.remove(), 3100)
      while (toasts.children.length > 4) toasts.firstChild.remove()
    },
    hint(text) {
      hint.textContent = text || ''
      hint.dataset.t = hint.textContent
      hint.classList.toggle('on', !!text)
    },
    // { title, sub, action } or null
    prompt(p) {
      promptAction = p?.action ?? null
      act.classList.toggle('on', !!p)
      if (!p) return
      if (actBig.textContent !== p.title) actBig.textContent = p.title
      if (actSmall.textContent !== (p.sub ?? '')) actSmall.textContent = p.sub ?? ''
    },
    get promptAction() {
      return promptAction
    },
    hotbarGroups: () => [...bar.children],
    refreshHotbar: () => {
      barKey = ''
      refreshBar()
    },
    // A text pop that floats up from a screen point (fractions of the viewport).
    pop(html, x = 0.5, y = 0.45, cls = '') {
      const e = el('div', `hud-pop ${cls}`, root, html)
      e.style.left = `${x * 100}%`
      e.style.top = `${y * 100}%`
      setTimeout(() => e.remove(), 1400)
      return e
    },
    tutorial(step, total, title, sub, icon) {
      tut.classList.toggle('on', step >= 0)
      if (step < 0) return
      if (icon) tut.querySelector('i').textContent = icon
      tut.querySelector('.txt').classList.remove('done')
      if (tutStep !== step) {
        tut.classList.remove('bump')
        void tut.offsetWidth
        tut.classList.add('bump')
        tutStep = step
      }
      tutTag.textContent = `STEP ${step + 1}/${total}`
      tutTitle.textContent = title
      tutTitle.dataset.t = title
      tutSub.textContent = sub
    },
    refresh() {
      refreshStats()
      refreshChips()
      refreshTimers()
    },
  }
  api.setMode('explore')
  return api
}
