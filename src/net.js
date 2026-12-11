// Colyseus link to ../Pull-a-dino-backend (room "world"). The game still saves to this browser
// (state.js); what the server owns is the harpoon ladder:
//   - on join it answers `harpoons` { owned, equipped } (the account's saved ladder; guests and
//     serverless sessions get theirs for the connection only);
//   - this client merges it with the browser save (the longer ladder wins) and replays any tier the
//     server is missing as `buyHarpoon` in order, so a save made offline catches up;
//   - every purchase / equip is sent as `buyHarpoon` / `equipHarpoon` { id } and answered with
//     `harpoonResult` { ok, id, owned, equipped, reason? }. A refused purchase ("order" | "unknown")
//     is refunded here; "loading" / no answer keeps the local purchase (offline play goes on).
// Never throws and never blocks play: without a server the game runs on the browser save.
import { Client } from '@colyseus/sdk'
import { DEV_MODE, HARPOONS, NET, SERVER_URL } from './config.js'
import { S, addMoney, emit, fixHarpoons } from './state.js'
import { authState, canResolveServer, getPfp, resolveServerEndpoint, subscribeAuth } from './bloxity.js'

export const net = { room: null, connected: false, loaded: false }

// --- Identity: the Bloxity account, else a per-browser guest id (never saved on the server).
// Dev mode (no SDK) plays as a per-browser dev id so a local server with Mongo keeps its data.
function storedId(key, make) {
  try {
    let id = localStorage.getItem(key)
    if (!id) localStorage.setItem(key, (id = make()))
    return id
  } catch {
    return make()
  }
}
const rand = () => Math.random().toString(36).slice(2, 8)
const GUEST = storedId('dino-harpoon.guest', () => `guest-${rand()}`)
const DEV = DEV_MODE ? storedId('dino-harpoon.dev', () => `dev-${rand()}`) : ''
function identity() {
  if (DEV) return { userId: DEV, username: `Dev ${DEV.slice(4)}` }
  const u = authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  if (!id) return { userId: GUEST, username: authState.guest?.displayName || authState.guest?.username || 'Guest' }
  return { userId: String(id), username: String(u.displayName || u.username || u.name || 'Player') }
}
export const hasServer = () => !!(SERVER_URL || canResolveServer())

function send(type, payload) {
  try {
    net.room?.send(type, payload)
  } catch (err) {
    console.warn('[net] send failed', type, err)
  }
}

// --- Harpoons -------------------------------------------------------------------------
const tierOf = (id) => HARPOONS.findIndex((h) => h.id === id)
let serverOwned = 0 // tiers the server has stored (a prefix of HARPOONS)
const pending = new Map() // id -> price paid locally, awaiting the server's answer

function mergeHarpoons(msg) {
  const owned = Array.isArray(msg?.owned) ? msg.owned.filter((id) => tierOf(id) >= 0) : []
  serverOwned = owned.length
  // The longer ladder wins (both are prefixes of the catalog).
  if (owned.length > S.harpoons.length) S.harpoons = owned.slice()
  if (typeof msg?.equipped === 'string' && S.harpoons.includes(msg.equipped) && tierOf(msg.equipped) >= tierOf(S.harpoon)) S.harpoon = msg.equipped
  fixHarpoons()
  emit('shop')
  // Tiers this browser owns that the server does not: replay them in order.
  for (let i = serverOwned; i < S.harpoons.length; i++) send('buyHarpoon', { id: S.harpoons[i] })
  if (S.harpoon !== msg?.equipped) send('equipHarpoon', { id: S.harpoon })
}

function onHarpoonResult(r) {
  const paid = pending.get(r?.id)
  pending.delete(r?.id)
  if (r?.ok) {
    if (Array.isArray(r.owned)) serverOwned = r.owned.length
    return
  }
  // Refused for good: take it back and refund what was paid here.
  if (paid !== undefined && (r?.reason === 'order' || r?.reason === 'unknown')) {
    const i = S.harpoons.indexOf(r.id)
    if (i >= 0) S.harpoons = S.harpoons.slice(0, i)
    fixHarpoons()
    if (paid > 0) addMoney(paid)
    emit('shop')
  }
}

// The shop bought harpoon `id` for `price` (already spent locally) / equipped `id`.
export function harpoonBought(id, price) {
  if (!net.connected || !net.loaded) return
  pending.set(id, price)
  send('buyHarpoon', { id })
}
export function harpoonEquipped(id) {
  if (net.connected && net.loaded) send('equipHarpoon', { id })
}

// --- Connection -----------------------------------------------------------------------
let sentId = ''
function attach(room) {
  net.room = room
  net.connected = true
  room.onMessage('harpoons', (msg) => {
    net.loaded = true
    mergeHarpoons(msg)
  })
  room.onMessage('harpoonResult', onHarpoonResult)
  // Messages this client does not use (the template's progress, spins, daily, leaderboard).
  for (const t of ['progress', 'noProgress', 'serverError', 'spins', 'daily', 'leaderboard']) room.onMessage(t, () => {})
  room.onLeave((code) => {
    if (net.room !== room) return
    net.room = null
    net.connected = false
    net.loaded = false
    pending.clear()
    // 4000 (CONSENTED) from the server = evicted: this account joined from another tab/device.
    // Rejoining would evict that one in turn, forever; this tab plays on its browser save.
    if (code === 4000) return console.info('[net] this account is playing in another tab; staying offline here')
    setTimeout(connect, NET.rejoin * 1000)
  })
}

let connecting = false
let retryIn = NET.retry
async function connect() {
  if (!hasServer() || connecting || net.connected) return
  connecting = true
  try {
    const id = identity()
    sentId = id.userId
    const options = { ...id, pfp: getPfp() }
    let room
    if (SERVER_URL) room = await new Client(SERVER_URL).joinOrCreate('world', options)
    else {
      const { endpoint } = await resolveServerEndpoint(/^(guest|dev)-/.test(id.userId) ? undefined : id.userId)
      room = await new Client(endpoint).joinOrCreate('world', options)
    }
    retryIn = NET.retry
    attach(room)
  } catch (err) {
    console.info(`[net] could not reach the server (retrying in ${retryIn}s); playing on the browser save`, err?.message ?? err)
    setTimeout(connect, retryIn * 1000)
    retryIn = Math.min(retryIn * 2, NET.retryMax)
  } finally {
    connecting = false
  }
}

export function initNet() {
  if (!hasServer()) return console.info('[net] no server configured; harpoons are kept in this browser')
  subscribeAuth((s) => {
    if (!s.ready && !DEV) return
    if (!net.connected) return void connect()
    const id = identity()
    if (id.userId === sentId) return
    // Signed in / out mid-session: the server answers `harpoons` for the new identity.
    sentId = id.userId
    net.loaded = false
    send('identify', { ...id, pfp: getPfp() })
  })
}
