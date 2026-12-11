// Colyseus link to ../Pull-a-dino-backend (room "world"). For a signed-in player the server's
// copy is the save; this browser's (state.js, localStorage) is the offline fallback.
//   - Save: on join the server answers `progress` (the account's save) or `noProgress` (new
//     account, guest, no database). The newer of the two saves (`savedAt`) wins; a save that
//     belongs to another account is never mixed in. After that every browser save is uploaded
//     as `saveProgress` (throttled). `serverError` = the account's save could not be read:
//     nothing is uploaded, so it is never overwritten.
//   - Harpoons: `harpoons` { owned, equipped } (server-owned ladder); this client merges it (the
//     longer ladder wins) and replays missing tiers as `buyHarpoon` in order. Buys / equips send
//     `buyHarpoon` / `equipHarpoon` { id } -> `harpoonResult`; a refusal ("order" | "unknown")
//     is refunded here.
//   - Lucky wheel: `spins` { spins, nextAt, serverTime } is the free-spin count and clock;
//     `spin` / `spin { paid: true }` -> `spinResult` { ok, id, ... } picks the prize.
//   - Daily streak: `daily` { today, claimed, nextAt, serverTime }; `claimDaily` -> `dailyResult`.
//   - Leaderboard: `leaderboard` { boards, ranks } for the hub's TOP PLAYERS board.
//   - Presence: `pose` (~NET.poseHz), `look` (the Bloxity look: ids + outfit key), `emote`; the
//     room's roster (net.room.state.players) is what remotePlayers.js draws.
//   - Boxity: the join / identify options carry Legion.SDK.auth.getToken() (the server verifies
//     it and never trusts an id the client sends), `knobs` = live event values (knobs.js), the
//     room is reported with updateRoom() so invites land in it, ?roomId= (Open Rooms Join button,
//     friend invites) joins that room, friend-join toasts come from the roster.
// Never throws and never blocks play: without a server the game runs on the browser save.
import { Client } from '@colyseus/sdk'
import { DEV_MODE, HARPOONS, NET, SERVER_URL, WHEEL } from './config.js'
import { S, addMoney, applySave, emit, fixHarpoons, markDaily, on, onSaved, plotDinos, remote, save } from './state.js'
import { authState, canResolveServer, getEquippedAvatar, getOutfitKey, getPfp, getProportions, getToken, launchRoomId, locateRoom, playerInRoom, playerJoined, resolveServerEndpoint, subscribeAuth, updateRoom } from './bloxity.js'
import { applyKnobs, resetKnobs } from './knobs.js'

// loaded = the server answered for this identity; canSave = uploads are on (not after serverError).
export const net = { room: null, connected: false, loaded: false, canSave: false, leaderboard: null }

// --- Identity: the Bloxity account, else a per-browser guest id (never saved on the server).
// Dev mode (no SDK) plays as a per-browser dev id so a local server with Mongo keeps its data.
function storedId(key, make, store = localStorage) {
  try {
    let id = store.getItem(key)
    if (!id) store.setItem(key, (id = make()))
    return id
  } catch {
    return make()
  }
}
const rand = () => Math.random().toString(36).slice(2, 8)
const GUEST = storedId('dino-harpoon.guest', () => `guest-${rand()}`)
// Per TAB (sessionStorage), so two local tabs are two players instead of evicting each other.
const DEV = DEV_MODE ? storedId('dino-harpoon.dev', () => `dev-${rand()}`, sessionStorage) : ''
function identity() {
  if (DEV) return { userId: DEV, username: `Dev ${DEV.slice(4)}` }
  const u = authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  if (!id) return { userId: GUEST, username: authState.guest?.displayName || authState.guest?.username || 'Guest' }
  return { userId: String(id), username: String(u.displayName || u.username || u.name || 'Player') }
}
const isGuest = (id) => !id || id.startsWith('guest-')
// What the server is sent to verify who this is: the Boxity token (the only thing it trusts on
// Boxity), the display name and picture, and the local dev id (used only by a local server).
const joinIdentity = () => ({ ...identity(), token: getToken() || undefined, pfp: getPfp() })
export const hasServer = () => !!(SERVER_URL || canResolveServer())

function send(type, payload) {
  try {
    net.room?.send(type, payload)
    return !!net.room
  } catch (err) {
    console.warn('[net] send failed', type, err)
    return false
  }
}

// One request at a time per answer type: sends `type` and resolves with the next `answer`
// message (null on timeout / disconnect).
const waiting = new Map() // answer type -> resolve
function request(type, payload, answer) {
  return new Promise((resolve) => {
    if (!net.connected || !net.loaded || waiting.has(answer) || !send(type, payload)) return resolve(null)
    const timer = setTimeout(() => {
      waiting.delete(answer)
      resolve(null)
    }, NET.requestTimeout * 1000)
    waiting.set(answer, (msg) => {
      clearTimeout(timer)
      waiting.delete(answer)
      resolve(msg)
    })
  })
}
function answered(type, msg) {
  waiting.get(type)?.(msg)
}
function dropWaiting() {
  for (const resolve of [...waiting.values()]) resolve(null)
  waiting.clear()
}

// --- Save -------------------------------------------------------------------------------
// The fields the server owns (or that only matter in this browser) are not uploaded.
const LOCAL_ONLY = new Set(['harpoons', 'harpoon', 'daily', 'wheelFree', 'wheelAt', 'owner', 'v'])
const snapshot = () => Object.fromEntries(Object.entries(S).filter(([k]) => !LOCAL_ONLY.has(k)))
let uploadTimer = 0
let lastUpload = 0
function upload() {
  clearTimeout(uploadTimer)
  uploadTimer = 0
  if (!net.connected || !net.loaded || !net.canSave) return
  lastUpload = Date.now()
  send('saveProgress', snapshot())
}
// Every browser save (state.js, ~1.5 s after a change) uploads at most every NET.saveEvery s.
onSaved(() => {
  if (!net.canSave || uploadTimer) return
  uploadTimer = setTimeout(upload, Math.max(0, lastUpload + NET.saveEvery * 1000 - Date.now()))
})
// Leaving or hiding the tab flushes the latest state.
document.addEventListener('visibilitychange', () => document.hidden && net.canSave && upload())
window.addEventListener('pagehide', () => net.canSave && upload())

// The account's save arrived (`doc`, or null for noProgress) for identity `userId`.
function adopt(doc, userId) {
  const account = isGuest(userId) ? '' : userId
  const mine = !S.owner || S.owner === account // this browser's save is this account's (or nobody's yet)
  if (doc && (!mine || !(S.savedAt > (doc.savedAt ?? 0)))) {
    // The server's save is newer, or this browser's belongs to someone else: take it. A same
    // account keeps its harpoon ladder here (merged with the server's below).
    const { serverTime, ...data } = doc
    applySave({ ...data, v: 2, owner: account }, mine ? ['harpoons', 'harpoon', 'daily', 'wheelFree', 'wheelAt'] : [])
  } else if (!doc && !mine) {
    // A new account on a browser holding another account's save: start it fresh.
    applySave({ owner: account })
  }
  // A guest's browser save is claimed by the account it signs in to (it uploads below).
  if (account && !S.owner) S.owner = account
  save()
  net.loaded = true
  net.canSave = !!account
  upload()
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

// --- Lucky wheel ------------------------------------------------------------------------
function onSpins(msg) {
  if (!Number.isFinite(msg?.spins)) return
  remote.wheel = { nextAt: msg.nextAt, skew: msg.serverTime - Date.now() }
  S.wheelFree = Math.min(WHEEL.cap, msg.spins)
  emit('boosts')
}
// Connected: the server spends the free spin (or takes a paid one) and picks the prize index.
// Returns the WHEEL.prizes index, -1 = refused (no free spin), or null = offline (roll locally).
export async function serverSpin(paid) {
  if (!remote.wheel) return null
  const r = await request('spin', paid ? { paid: true } : {}, 'spinResult')
  if (!r) return null
  onSpins(r)
  if (!r.ok) return -1
  const i = WHEEL.prizes.findIndex((p) => p.id === r.id)
  return i >= 0 ? i : null
}

// A wheel spin earned by watching a rewarded ad: the server verifies Boxity's reward token.
// Returns the prize index, -1 = refused, null = no server.
export async function serverAdSpin(rewardToken) {
  if (!remote.wheel || !rewardToken) return null
  const r = await request('spin', { adToken: rewardToken }, 'spinResult')
  if (!r) return null
  onSpins(r)
  if (!r.ok) return -1
  const i = WHEEL.prizes.findIndex((p) => p.id === r.id)
  return i >= 0 ? i : null
}

// --- Daily streak -------------------------------------------------------------------------
let dailyTimer = 0
function onDaily(msg) {
  if (!Number.isInteger(msg?.today)) return
  remote.daily = { today: msg.today, claimed: !!msg.claimed, nextAt: msg.nextAt, skew: msg.serverTime - Date.now() }
  emit('daily')
  // Ask again just after the server's midnight.
  clearTimeout(dailyTimer)
  dailyTimer = setTimeout(() => send('dailyRefresh'), Math.max(1000, msg.nextAt - msg.serverTime + 2000))
}
// Connected: claims today's streak day on the server. Returns the day claimed (1-7), 0 = refused,
// or null = offline (claim locally).
export async function serverClaimDaily() {
  if (!remote.daily) return null
  const r = await request('claimDaily', {}, 'dailyResult')
  if (!r) return null
  if (Number.isInteger(r.today)) onDaily(r)
  if (!r.ok) return 0
  markDaily(r.day)
  return r.day
}

// --- Presence ---------------------------------------------------------------------------
// The Bloxity look as the others draw it: ids only (never URLs), "" = the default avatar.
export function lookJson() {
  if (!authState.user) return ''
  const equipped = getEquippedAvatar()
  if (!equipped) return ''
  try {
    const json = JSON.stringify({ equipped, proportions: getProportions() ?? undefined, outfitKey: getOutfitKey() || undefined })
    return json.length <= 4000 ? json : JSON.stringify({ equipped })
  } catch {
    return ''
  }
}
let sentLook = null
export function sendLook() {
  if (!net.connected) return
  const look = lookJson()
  if (look === sentLook) return
  sentLook = look
  send('look', { look })
}
let lastPoseAt = 0
let lastPose = ''
const r2 = (v) => Math.round(v * 100) / 100
// Throttled to NET.poseHz; skips repeats while standing still.
export function sendPose(player, anim = '') {
  if (!net.connected) return
  const now = performance.now()
  if (now - lastPoseAt < 1000 / NET.poseHz) return
  const speed = Math.hypot(player.velocity.x, player.velocity.z)
  const msg = { x: r2(player.position.x), y: r2(player.position.y), z: r2(player.position.z), yaw: r2(player.facing), speed: player.frozen ? 0 : r2(speed), grounded: player.grounded, anim }
  const key = JSON.stringify(msg)
  if (key === lastPose) return
  lastPoseAt = now
  lastPose = key
  send('pose', msg)
}
export const sendEmote = (id) => send('emote', { id: id || '' })

// The dinos set down on your plot, so the others see them on it (server presence.ts).
let sentPlot = null
export function sendPlotDinos() {
  if (!net.connected) return
  const dinos = plotDinos().map((d) => ({ id: d.id, slot: d.slot }))
  const key = JSON.stringify(dinos)
  if (key === sentPlot) return
  sentPlot = key
  send('plotDinos', { dinos })
}
on('dinos', sendPlotDinos)
on('shop', sendPlotDinos)

// Friend-join toasts: who was here when this player joined, then each newcomer.
let seen = null
function watchRoster() {
  const players = net.room?.state?.players
  if (!players) return
  const mine = net.room.sessionId
  const now = new Set()
  players.forEach((p, id) => {
    if (id === mine) return
    now.add(id)
    if (!p.username) return
    if (seen === null) playerInRoom(p.username)
    else if (!seen.has(id)) playerJoined(p.username)
  })
  seen = now
}
setInterval(watchRoster, 1000)

// --- Connection -----------------------------------------------------------------------
let sentId = ''
function attach(room) {
  net.room = room
  net.connected = true
  room.onMessage('progress', (doc) => adopt(doc, sentId))
  room.onMessage('noProgress', () => adopt(null, sentId))
  room.onMessage('serverError', () => {
    net.canSave = false
    console.warn('[net] the server could not read this account\'s save; playing on the browser save without uploading')
  })
  room.onMessage('harpoons', (msg) => {
    net.loaded = true
    mergeHarpoons(msg)
  })
  room.onMessage('harpoonResult', onHarpoonResult)
  room.onMessage('spins', onSpins)
  room.onMessage('spinResult', (msg) => answered('spinResult', msg))
  room.onMessage('daily', onDaily)
  room.onMessage('dailyResult', (msg) => answered('dailyResult', msg))
  room.onMessage('knobs', (msg) => applyKnobs(msg))
  room.onMessage('leaderboard', (msg) => {
    net.leaderboard = msg
    emit('leaderboard', msg)
  })
  // Invites and Open Rooms land in this room: relay~colyseusRoomId when the matchmaker pinned a pod.
  updateRoom(room.relayRoomId ? `${room.relayRoomId}~${room.roomId}` : room.roomId)
  seen = null
  sentLook = null
  sentPlot = null
  sendLook()
  sendPlotDinos()
  room.onLeave((code) => {
    if (net.room !== room) return
    updateRoom('')
    resetKnobs()
    net.room = null
    net.connected = false
    net.loaded = false
    net.canSave = false
    pending.clear()
    dropWaiting()
    goOffline()
    // NET.evictedCode from the server = evicted: this account joined from another tab/device.
    // Rejoining would evict that one in turn, forever; this tab plays on its browser save. Any
    // other close (a server restart / redeploy is 4000 or 4001) rejoins.
    if (code === NET.evictedCode) return console.info('[net] this account is playing in another tab; staying offline here')
    setTimeout(connect, NET.rejoin * 1000)
  })
}
// Back to the browser's own wheel clock and streak, carrying on from the server's state.
function goOffline() {
  if (remote.wheel) S.wheelAt = S.playTime + Math.max(0, (remote.wheel.nextAt - Date.now() - remote.wheel.skew) / 1000)
  remote.wheel = null
  remote.daily = null
  clearTimeout(dailyTimer)
  emit('daily')
}

// Through the Boxity matchmaker: a NEW Client per resolve (each endpoint is pinned to one pod).
async function joinMatchmade(id, options) {
  if (SERVER_URL) return new Client(SERVER_URL).joinOrCreate('world', options)
  const { endpoint, relayRoomId } = await resolveServerEndpoint(/^(guest|dev)-/.test(id.userId) ? undefined : id.userId)
  const room = await new Client(endpoint).joinOrCreate('world', options)
  room.relayRoomId = relayRoomId
  return room
}
// ?roomId= (the game page's Open Rooms Join button, a friend invite): that room, once, through the
// pod that holds it. null when it is gone or full: normal matchmaking then.
let launchTried = false
async function joinLaunchRoom(options) {
  if (launchTried) return null
  launchTried = true
  const id = launchRoomId()
  if (!id) return null
  try {
    if (SERVER_URL) return await new Client(SERVER_URL).joinById(id.split('~').pop(), options)
    const where = await locateRoom(id)
    if (!where) return null
    const room = await new Client(where.endpoint).joinById(where.roomId, options)
    room.relayRoomId = where.relayRoomId
    return room
  } catch (err) {
    console.info('[net] the invited room is gone or full; matchmaking instead', err?.message ?? err)
    return null
  }
}

let connecting = false
let retryIn = NET.retry
async function connect() {
  if (!hasServer() || connecting || net.connected) return
  connecting = true
  try {
    const id = joinIdentity()
    sentId = id.userId
    const options = { ...id, look: lookJson(), pose: undefined }
    const room = (await joinLaunchRoom(options)) ?? (await joinMatchmade(id, options))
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
  if (!hasServer()) return console.info('[net] no server configured; playing on the browser save')
  subscribeAuth((s) => {
    if (!s.ready && !DEV) return
    if (!net.connected) return void connect()
    const id = identity()
    if (id.userId === sentId) return
    // Signed in / out mid-session: upload the old account's last state, then the server answers
    // progress / noProgress (and the harpoons, spins, daily) for the new identity.
    upload()
    sentId = id.userId
    net.loaded = false
    net.canSave = false
    send('identify', joinIdentity())
    sentLook = null
    sendLook()
  })
}
