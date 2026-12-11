// The Bloxity (Legion) SDK facade. Every SDK call goes through here. Nothing
// here may throw when the SDK is missing: a blocked sdk.bloxity.io leaves the
// game fully playable on the default avatar and keyboard controls.
// Docs: https://docs.bloxity.io/#html5
import { AD_POSITIONS, AD_SCREENS, AD_SIDE_SIZE, GAME_SLUG, GAME_TITLE, LEADERBOARDS, SETTINGS, DEV_MODE, coerceSetting } from './config.js'

export function sdk() {
  if (DEV_MODE) return null
  return (typeof window !== 'undefined' && window.Legion && window.Legion.SDK) || null
}

// --- State --------------------------------------------------------------
export const settings = {}
for (const key of Object.keys(SETTINGS)) settings[key] = coerceSetting(key, SETTINGS[key].def)

// `user` is only written from onUserChanged (re-reading getUser()). `ready`
// flips once auth has settled so the signed-in avatar load isn't pre-empted.
export const authState = { ready: false, user: null, guest: null }

let latestEquipped = null
let latestProportions = null
const avatarListeners = new Set()
const proportionListeners = new Set()
const authListeners = new Set()
const settingListeners = new Set()
const respawnListeners = new Set()
const emoteListeners = new Set()
const chatListeners = new Set()
const breakListeners = new Set()
const envListeners = new Set()
const unsubscribers = []

function emit(listeners, ...args) {
  for (const fn of listeners) {
    try {
      fn(...args)
    } catch (err) {
      console.warn('[bloxity] listener threw', err)
    }
  }
}

// Fires on any customizer change (may fire twice: optimistic, then confirmed;
// keep handlers idempotent). Each returns an unsubscribe.
export function onAvatarChanged(fn) {
  avatarListeners.add(fn)
  return () => avatarListeners.delete(fn)
}
export function onProportionsChanged(fn) {
  proportionListeners.add(fn)
  return () => proportionListeners.delete(fn)
}
export function subscribeAuth(fn) {
  authListeners.add(fn)
  fn(authState)
  return () => authListeners.delete(fn)
}
// fn(key, value) on every change of a SETTINGS key (already coerced).
export function onSetting(fn) {
  settingListeners.add(fn)
  return () => settingListeners.delete(fn)
}
// The portal's own pause-menu "Respawn" button.
export function onRespawnRequest(fn) {
  respawnListeners.add(fn)
  return () => respawnListeners.delete(fn)
}

// --- Auth ---------------------------------------------------------------
// The SDK fires onUserChanged immediately with a null user, then again once the
// portal handshake answers; a null user only settles auth after a grace period.
const GUEST_SETTLE_MS = 2500
let settleTimer = null

function settleAuth() {
  settleTimer = null
  if (authState.ready) return
  authState.ready = true
  emit(authListeners, authState)
}

function onUser() {
  const SDK = sdk()
  const user = SDK ? SDK.auth.getUser() : null
  latestEquipped = null // a different account's equip event must not linger
  latestProportions = null

  if (user || authState.ready) {
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    authState.ready = true
  } else if (!settleTimer) {
    settleTimer = setTimeout(settleAuth, GUEST_SETTLE_MS)
  }
  authState.user = user
  try {
    authState.guest = user || typeof SDK.auth.getGuest !== 'function' ? null : SDK.auth.getGuest()
  } catch {
    authState.guest = null
  }
  emit(authListeners, authState)
}

// Name for the HUD badge.
export function displayName() {
  const u = authState.user
  if (u) return u.displayName || u.username || u.name || 'Player'
  const g = authState.guest
  if (g) return g.displayName || g.username || g.name || 'Guest'
  return sdk() ? 'Guest' : 'Offline'
}

// The player's Bloxity profile picture (user, else the guest's derived one) as an absolute
// http(s) URL, '' when there is none. Relative paths resolve against the CDN (staticUrl).
export function getPfp() {
  const raw = authState.user?.pfp || authState.guest?.pfp
  if (typeof raw !== 'string' || !raw) return ''
  try {
    const url = new URL(raw, staticUrl())
    return /^https?:$/.test(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

// --- Init ---------------------------------------------------------------
let initialised = false

export function init() {
  if (initialised) return
  initialised = true

  const SDK = sdk()
  if (!SDK) {
    if (DEV_MODE) console.info('[bloxity] VITE_DEV_MODE=true: skipping SDK/CDN, running on the default avatar')
    else console.info('[bloxity] SDK not loaded: running offline on the default avatar')
    authState.ready = true
    emit(authListeners, authState)
    return
  }

  try {
    // The platform tells the game its environment (prod / stage / local): never the hostname.
    SDK.init({ gameSlug: GAME_SLUG })
    SDK.game.loadingStep(`Loading ${GAME_TITLE}`)
    const offEnv = SDK.onEnvironmentChanged?.((env) => emit(envListeners, env))
    if (typeof offEnv === 'function') unsubscribers.push(offEnv)

    // Ads: Boxity may start a break at any time; the game pauses and goes quiet (main.js).
    SDK.ads?.onBreakStart?.(() => emit(breakListeners, true))
    SDK.ads?.onBreakEnd?.(() => emit(breakListeners, false))
    SDK.ads?.declareScreens?.(AD_SCREENS)
    // Leaderboards: declared once (the server reports the scores); this shows the trophy button.
    SDK.leaderboard?.define?.(LEADERBOARDS)
    // Emotes: Boxity draws the picker; the game plays them (emotes.js).
    SDK.game.registerFeature?.('emotes')
    // Chat: Boxity draws the chat; the game shows each player's latest message over their head.
    if (typeof SDK.chat?.onMessage === 'function') unsubscribers.push(SDK.chat.onMessage((m) => emit(chatListeners, m)))

    for (const key of Object.keys(SETTINGS)) {
      const off = SDK.settings.listen(key, (raw) => {
        const next = coerceSetting(key, raw)
        if (settings[key] === next) return
        settings[key] = next
        emit(settingListeners, key, next)
      })
      if (typeof off === 'function') unsubscribers.push(off)
    }
    SDK.settings.triggerAll?.()

    unsubscribers.push(SDK.auth.onUserChanged(onUser))

    if (typeof SDK.avatar?.onAvatarChanged === 'function') {
      unsubscribers.push(
        SDK.avatar.onAvatarChanged((equipped) => {
          // The event payload wins over getEquipped(), which can lag the event.
          if (equipped && typeof equipped === 'object') latestEquipped = equipped
          emit(avatarListeners)
        }),
      )
    }
    if (typeof SDK.avatar?.onProportionsChanged === 'function') {
      unsubscribers.push(
        SDK.avatar.onProportionsChanged((proportions) => {
          if (proportions && typeof proportions === 'object') latestProportions = proportions
          emit(proportionListeners)
        }),
      )
    }

    unsubscribers.push(
      SDK.player.onEvent((event, data) => {
        if (event === 'respawn_request') emit(respawnListeners)
        else if (event === 'play_emote' && typeof data === 'string') emit(emoteListeners, data)
        else if (event === 'stop_emote') emit(emoteListeners, null) // took the emote off in the picker
      }),
    )

    SDK.game.loadingStep('Building the dig site')
  } catch (err) {
    console.warn('[bloxity] init failed; running without the SDK', err)
    authState.ready = true
    emit(authListeners, authState)
  }
}

export function loadingStep(text) {
  try {
    sdk()?.game.loadingStep(text)
  } catch {
    // Non-fatal.
  }
}

let announcedFirstFrame = false

// Call once the scene has rendered: tells the portal loading is done.
export function notifyFirstFrame() {
  if (announcedFirstFrame) return
  announcedFirstFrame = true
  const SDK = sdk()
  if (!SDK) return
  try {
    SDK.game.loadingEnd()
    SDK.game.gameplayStart()
  } catch {
    // Non-fatal.
  }
}

export function teardown() {
  for (const off of unsubscribers.splice(0)) {
    try {
      off()
    } catch {
      // Tearing down anyway.
    }
  }
  try {
    sdk()?.game.gameplayEnd()
  } catch {
    // Non-fatal.
  }
}

// --- Avatar accessors (null when the SDK is unavailable or the call throws) ---
export function getEquippedAvatar() {
  if (latestEquipped) return latestEquipped
  try {
    return sdk()?.avatar.getEquipped() ?? null
  } catch {
    return null
  }
}

// { height, shoulderWidth, armLength, legOffsetX, torsoScaleX, neckHeight,
// headScale }, normalised around 1.0; loader.js applyProportions() consumes it.
export function getProportions() {
  try {
    const current = sdk()?.avatar.getProportions()
    return latestProportions ? { ...current, ...latestProportions } : current ?? null
  } catch {
    return latestProportions
  }
}

// Skin texture URL with the worn face, shirt and pants already drawn on.
export function getSkinTextureUrl() {
  try {
    const url = sdk()?.avatar?.getSkinTextureUrl?.()
    return typeof url === 'string' && url ? url : null
  } catch {
    return null
  }
}

export const canCustomize = () => typeof sdk()?.avatar?.toggleCustomizer === 'function'

// Opens / closes the portal's avatar editor; edits come back through onAvatarChanged.
export function toggleCustomizer() {
  try {
    sdk()?.avatar.toggleCustomizer()
  } catch {
    // Ignore.
  }
}

// --- Game server ------------------------------------------------------
// Bloxity hosting has no fixed socket URL: the matchmaker picks a pod with room (or wakes one) and
// the SDK returns its endpoint (the dev channel reaches the dev backend, prod the prod one). Each
// endpoint is pinned to one pod, so net.js builds a new Client per resolve.
export function canResolveServer() {
  try {
    return typeof sdk()?.net?.resolveEndpoint === 'function'
  } catch {
    return false
  }
}
// { endpoint, relayRoomId }: relayRoomId is the matchmaker relay pinning the pod (the endpoint is
// {playUrl}/v1/ws/<relayRoomId>). Rejects (net.js retries with backoff) when the matchmaker can't answer.
export async function resolveServerEndpoint(userId) {
  const { endpoint, roomId, cold } = await sdk().net.resolveEndpoint(GAME_SLUG, userId ? { userId } : undefined)
  if (cold) console.info('[net] waking up a server...')
  return { endpoint, relayRoomId: roomId }
}

// The ?roomId= the page was opened with: the game page's Open Rooms Join button (a bare Colyseus
// room id) or a friend invite (what updateRoom() reported: "<relayRoomId>~<colyseusRoomId>").
export function launchRoomId() {
  try {
    return new URLSearchParams(location.search).get('roomId') || ''
  } catch {
    return ''
  }
}

// Where a launch room lives: { endpoint, roomId, relayRoomId }, or null when it is gone, full or
// can't be found. A bare id needs the matchmaker's cross-pod directory (a plain joinById through
// any relay would usually land on another pod); a relay~room id is joined through its relay.
export async function locateRoom(id) {
  const playUrl = (() => {
    try {
      return sdk()?.environment?.()?.playUrl
    } catch {
      return '' // Older SDK builds have no environment().
    }
  })()
  if (!playUrl || !id) return null
  const base = playUrl.replace(/\/$/, '')
  const [relay, roomId] = id.includes('~') ? id.split('~', 2) : ['', id]
  if (relay) return { endpoint: `${base.replace(/^http/i, 'ws')}/v1/ws/${encodeURIComponent(relay)}`, roomId, relayRoomId: relay }
  const res = await fetch(`${base}/v1/dir/${encodeURIComponent(GAME_SLUG)}/list`)
  const rooms = res.ok ? (await res.json())?.rooms ?? [] : []
  const r = rooms.find((r) => r.colyseusRoomId === roomId && !r.locked && r.players < r.maxPlayers)
  return r ? { endpoint: r.joinUrl, roomId: r.colyseusRoomId, relayRoomId: r.relayRoomId } : null
}

// Reports the room this player is in ('' = not in a joinable room), so the portal's friend invites
// land in it.
export function updateRoom(roomId) {
  try {
    sdk()?.game?.updateRoom?.(roomId)
  } catch {
    // Ignore.
  }
}

// --- Portal -----------------------------------------------------------
export function showMenu() {
  try {
    sdk()?.portal.showMenu(true)
  } catch {
    // Ignore.
  }
}

// Where Boxity draws its own controls over the game: the toolbar in the top-left corner and
// the chat feed under it, as [{ id, left, top, width, height }] in CSS px. fn runs now and on
// every change (resize, toolbar change). Without the SDK (dev mode, blocked CDN) it gets the
// default footprint the SDK itself assumes until the portal reports, so the HUD is laid out
// the same everywhere. Returns an unsubscribe.
export function onReservedAreas(fn) {
  try {
    const off = sdk()?.ui?.onReservedAreasChange?.((areas) => fn(Array.isArray(areas) ? areas : []))
    if (typeof off === 'function') return off
  } catch {
    // Fall back to the estimate below.
  }
  const update = () => fn(estimatedReservedAreas(window.innerWidth, window.innerHeight))
  window.addEventListener('resize', update)
  update()
  return () => window.removeEventListener('resize', update)
}

// The SDK's estimate (legion-sdk ui.estimatedAreas): an 8 px margin round one row of buttons,
// the whole width on narrow phones, and the chat feed under it.
function estimatedReservedAreas(w, h) {
  const compact = w < 640 || h <= 500
  const toolbarHeight = 16 + (w < 640 ? 32 : w < 768 ? 40 : 44)
  const chatWidth = compact ? Math.min(w * 0.7, 260) : Math.min(w * 0.8, 360)
  return [
    { id: 'toolbar', left: 0, top: 0, width: Math.min(w, w < 480 ? w : 330), height: toolbarHeight },
    { id: 'chat', left: 0, top: toolbarHeight, width: Math.round(chatWidth + 8), height: compact ? 140 : 180 },
  ]
}

export function requestFullscreen(on) {
  try {
    const SDK = sdk()
    if (!SDK) return
    if (on) SDK.portal.requestFullscreen()
    else SDK.portal.exitFullscreen()
  } catch {
    // Ignore.
  }
}

// --- Environment ------------------------------------------------------
// { env, apiUrl, playUrl, portalUrl, staticUrl }: what the platform told the SDK (window.BLOXITY_ENV
// or the portal handshake), prod when nothing was told. Every Boxity URL is built from it.
const PROD_ENV = { env: 'prod', apiUrl: 'https://api.bloxity.io', playUrl: 'https://play.bloxity.io', portalUrl: 'https://bloxity.io', staticUrl: 'https://static.bloxity.io' }
export function environment() {
  try {
    const e = sdk()?.environment?.()
    if (e && e.apiUrl) return { ...PROD_ENV, ...e }
  } catch {
    // Older SDK builds have no environment().
  }
  const told = typeof window !== 'undefined' ? window.BLOXITY_ENV : null
  return told && told.apiUrl ? { ...PROD_ENV, ...told } : PROD_ENV
}
export const onEnvironmentChanged = (fn) => (envListeners.add(fn), () => envListeners.delete(fn))
const trimUrl = (u) => String(u || '').replace(/\/$/, '')
export const apiUrl = () => trimUrl(environment().apiUrl)
export const staticUrl = () => trimUrl(environment().staticUrl)

// --- Server identity --------------------------------------------------
// The Boxity token the game server verifies (it never trusts an id the client sends). null = guest.
export function getToken() {
  try {
    return sdk()?.auth?.getToken?.() || null
  } catch {
    return null
  }
}

// --- Look (what other players see) --------------------------------------
// The local player's outfit key (every slot, custom character and proportions in one string).
export function getOutfitKey() {
  try {
    return sdk()?.avatar?.getOutfitKey?.() || ''
  } catch {
    return ''
  }
}
export function outfitKeyFor(avatar) {
  try {
    return sdk()?.avatar?.getOutfitKeyFor?.(avatar) || ''
  } catch {
    return ''
  }
}
// The platform character kit: dresses a player.glb rig with a whole look. null = kit off / can't
// draw it (custom character, invalid key): the caller draws the look by hand (avatar/loader.js).
export function canDress(key) {
  try {
    return !!key && !!sdk()?.character?.canDress?.(key)
  } catch {
    return false
  }
}
export async function dress(options) {
  try {
    if (!canDress(options.outfitKey)) return null
    return (await sdk().character.dress(options)) || null
  } catch (err) {
    console.warn('[bloxity] character kit failed; drawing the look by hand', err)
    return null
  }
}
// Skin texture (pants, shirt, face, makeup drawn on) for any player's replicated equipped ids.
export function getSkinTextureUrlFor(equipped) {
  try {
    const url = sdk()?.avatar?.getSkinTextureUrlFor?.(equipped)
    return typeof url === 'string' && url ? url : null
  } catch {
    return null
  }
}
// Every bone-attached accessory slot besides hat and back (hair, mask, neck, chest, waist, hand,
// shoes and any added later): [{ field, bone, mirrorBone?, origin, inheritScale, ... }].
export function getAccessorySlots() {
  try {
    const slots = sdk()?.avatar?.getAccessorySlots?.()
    return Array.isArray(slots) ? slots : null
  } catch {
    return null
  }
}
export function getAccessoryUrls(field, id) {
  try {
    return sdk()?.avatar?.getAccessoryUrls?.(field, id) || null
  } catch {
    return null
  }
}
// A custom (uploaded) character for any player's equipped ids, or null.
export async function getCharacterFor(equipped) {
  try {
    if (!equipped?.characterId || ['-1', '', 'undefined', 'null'].includes(String(equipped.characterId))) return null
    return (await sdk()?.avatar?.getCharacterFor?.(equipped)) || null
  } catch {
    return null
  }
}

// --- Emotes / chat ------------------------------------------------------
// fn(emoteId) when the player picks an emote in Boxity's picker, fn(null) when they take it off.
export const onEmote = (fn) => (emoteListeners.add(fn), () => emoteListeners.delete(fn))
// fn({ userId, username, text, isGif, at, isLocalPlayer }) for every chat message in this room.
export const onChat = (fn) => (chatListeners.add(fn), () => chatListeners.delete(fn))
export function chatBubbleText(m) {
  try {
    return sdk()?.chat?.bubbleText?.(m) ?? (m?.isGif ? 'sent a GIF' : String(m?.text ?? ''))
  } catch {
    return String(m?.text ?? '')
  }
}
export function chatBubbleSeconds() {
  try {
    return Number(sdk()?.chat?.bubbleSeconds) || 4
  } catch {
    return 4
  }
}
// Draws a chat bubble above `root` with the SDK's own helper. Returns false when unavailable.
export function attachChatBubble(THREE, root, text) {
  try {
    const fn = sdk()?.chat?.attachBubble
    if (typeof fn !== 'function') return false
    fn(THREE, root, text)
    return true
  } catch {
    return false
  }
}

// --- Ads ----------------------------------------------------------------
// fn(true) when an ad break starts (pause + mute), fn(false) when it ends.
export const onAdBreak = (fn) => (breakListeners.add(fn), () => breakListeners.delete(fn))
// Reports the screen now showing ('panel' | 'gameplay'), so Boxity places banners around it.
// Banners must never cover the game: 'gameplay' shows none, and 'panel' shows a skyscraper only
// on a side where it fits between the open window (`.win`) and the screen edge, clear of
// Boxity's own toolbar/chat corner. No side fits (phones, small windows) = no banner at all.
let currentScreen = null
let screenType = null
let reserved = []
const AD_GAP = 12 // px between a banner and the window / screen edge
const [AD_W, AD_H] = AD_SIDE_SIZE.split('x').map(Number)

function panelSkips() {
  const w = window.innerWidth
  const h = window.innerHeight
  const win = document.querySelector('.win-overlay.on .win')
  // offsetWidth ignores the open animation's scale; the window sits centred.
  const winW = win ? win.offsetWidth : Math.min(760, w * 0.94)
  const side = (w - winW) / 2
  const top = (h - AD_H) / 2 // middle-* slots are centred vertically
  const fits = side >= AD_W + AD_GAP * 2 && top >= AD_GAP
  const hitsReserved = (left) =>
    reserved.some((a) => {
      const ax = a.left || 0
      const ay = a.top || 0
      return left < ax + (a.width || 0) && left + AD_W > ax && top < ay + (a.height || 0) && top + AD_H > ay
    })
  const skip = AD_POSITIONS.filter((p) => p !== 'middle-left' && p !== 'middle-right')
  if (!fits || hitsReserved(AD_GAP)) skip.push('middle-left')
  if (!fits || hitsReserved(w - AD_GAP - AD_W)) skip.push('middle-right')
  return skip
}

function applyScreen() {
  try {
    const ads = sdk()?.ads
    if (!ads?.screen) return
    if (screenType === 'panel') {
      const skip = panelSkips()
      if (skip.length < AD_POSITIONS.length) {
        currentScreen = ads.screen('panel', { skip, sizes: { 'middle-left': AD_SIDE_SIZE, 'middle-right': AD_SIDE_SIZE } }) ?? null
        return
      }
    }
    // Gameplay, or a window with no room beside it: no banner anywhere.
    ads.hideScreen?.()
    currentScreen = null
  } catch {
    currentScreen = null
  }
}

let adWatch = false
export function adScreen(type) {
  screenType = type
  if (!adWatch && sdk()) {
    adWatch = true
    onReservedAreas((areas) => {
      reserved = areas
      if (screenType === 'panel') applyScreen()
    })
    let t = 0
    window.addEventListener('resize', () => {
      clearTimeout(t)
      t = setTimeout(() => screenType === 'panel' && applyScreen(), 150)
    })
  }
  applyScreen()
}
export const rewardedAvailable = () => {
  try {
    return !!sdk()?.ads?.isAvailable?.()
  } catch {
    return false
  }
}
// Shows a rewarded ad. { status, rewardToken? }: grant only on 'completed'. Never rejects.
export async function showRewarded(placement) {
  try {
    const r = await sdk()?.ads?.showRewarded?.(placement)
    return r || { status: 'disabled' }
  } catch {
    return { status: 'error' }
  }
}

// --- Leaderboards -------------------------------------------------------
// Opens Boxity's leaderboard panel; false outside Boxity.
export function openLeaderboard(id) {
  try {
    return !!sdk()?.leaderboard?.open?.(id)
  } catch {
    return false
  }
}

// --- Rooms / friends ----------------------------------------------------
// Friend-join toasts: a player joined the room after us / was already there when we joined.
export function playerJoined(name) {
  try {
    sdk()?.game?.playerJoined?.(name)
  } catch {
    // Ignore.
  }
}
export function playerInRoom(name) {
  try {
    sdk()?.game?.playerInRoom?.(name)
  } catch {
    // Ignore.
  }
}
