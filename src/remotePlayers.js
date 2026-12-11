// The other players in the room (net.js -> server WorldState.players): each one is drawn with
// their own Bloxity look (avatar/look.js: character kit, custom character or the hand-built
// look), a name tag, the harpoon they hold, their emotes and chat bubbles, eased toward the pose
// the server last relayed. Diffed against the roster every frame, so joins/leaves need no events.
// Only the nearest NET.maxRemotes within NET.remoteFade are drawn.
import * as THREE from 'three'
import { Group, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace } from 'three'
import { NET } from './config.js'
import { net } from './net.js'
import { paintText } from './textures.js'
import { attachChatBubble, chatBubbleSeconds, chatBubbleText, settings } from './bloxity.js'
import { buildDefaultCharacter } from './avatar/character.js'
import { buildLookCharacter, disposeLook } from './avatar/look.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createEmotePlayer } from './emotes.js'
import { buildHarpoon } from './harpoon.js'

const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const NAME_Y = 2.35 // m above the feet
const BUBBLE_Y = 2.75

// A canvas sprite that always faces the camera (name tags, the fallback chat bubble).
function textSprite(text, opts, height) {
  const { canvas } = paintText(text, opts)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  const sprite = new Sprite(new SpriteMaterial({ map: tex, depthWrite: false, transparent: true }))
  sprite.scale.set((height * canvas.width) / canvas.height, height, 1)
  sprite.renderOrder = 10
  return sprite
}
function disposeSprite(s) {
  if (!s) return
  s.parent?.remove(s)
  s.material.map?.dispose()
  s.material.dispose()
}

// The pose a remote shows while aiming / winding up (right arm raised with the harpoon).
const AIM_POSE = (out) => {
  out.set('ArmR1', -2.4, 0, -0.2)
  out.set('ArmR2', -0.4)
  out.set('Spine1', 0.1)
}

class Remote {
  constructor(parent) {
    this.group = new Group()
    this.group.visible = false
    parent.add(this.group)
    this.body = new Group() // the character (rebuilt when the look changes)
    this.group.add(this.body)
    this.built = null
    this.animator = null
    this.emotes = null
    this.lookJson = null
    this.generation = 0
    this.nameText = null
    this.label = null
    this.harpoonId = ''
    this.harpoon = null
    this.emoteSeq = -1
    this.bubble = null
    this.bubbleUntil = 0
    this.placed = false
    this.vy = 0
    this.setCharacter({ root: buildDefaultCharacter(), handle: null })
  }

  setCharacter(built) {
    if (this.built) {
      this.body.remove(this.built.root)
      disposeLook(this.built)
    }
    disposeAnimator(this.animator)
    this.built = built
    this.body.add(built.root)
    this.emotes = createEmotePlayer(built.root) // bind pose, before the animator moves it
    this.animator = makeAnimator(built.root)
  }

  async syncLook(json) {
    if (json === this.lookJson) return
    this.lookJson = json
    const mine = ++this.generation
    let look = null
    try {
      look = json ? JSON.parse(json) : null
    } catch {
      look = null
    }
    const built = await buildLookCharacter(look)
    if (mine !== this.generation || !this.group.parent) return disposeLook(built)
    this.setCharacter(built)
  }

  syncName(name) {
    if (name === this.nameText) return
    this.nameText = name
    disposeSprite(this.label)
    this.label = textSprite(name, { font: '700 64px Fredoka, "Arial Black", sans-serif', outlineWidth: 10, pad: 12 }, 0.42)
    this.label.position.y = NAME_Y
    this.group.add(this.label)
  }

  // The harpoon across the back (the same placement the local player's has while walking).
  holdHarpoon(id, force = false) {
    if (id === this.harpoonId && !force) return
    this.harpoonId = id
    if (this.harpoon) this.body.remove(this.harpoon)
    this.harpoon = buildHarpoon(id || undefined)
    this.harpoon.scale.setScalar(0.82)
    this.harpoon.rotation.order = 'ZYX'
    this.harpoon.position.set(0, 0.95, -0.4)
    this.harpoon.rotation.set(-Math.PI / 2 + 0.12, 0, -0.62)
    this.body.add(this.harpoon)
  }

  say(text) {
    if (!settings.enable_chat) return
    disposeSprite(this.bubble)
    this.bubble = null
    // Boxity's own bubble when the SDK has it, else a sprite of our own for bubbleSeconds.
    if (attachChatBubble(THREE, this.group, text)) return
    this.bubble = textSprite(text, { font: '600 48px Fredoka, sans-serif', color: '#1a1a1a', outline: null, bg: '#ffffff', pad: 18 }, 0.5)
    this.bubble.position.y = BUBBLE_Y
    this.group.add(this.bubble)
    this.bubbleUntil = performance.now() + chatBubbleSeconds() * 1000
  }

  update(p, dt) {
    this.syncName(p.username || 'Player')
    this.syncLook(p.look || '')
    this.holdHarpoon(p.harpoon)
    if (p.emoteSeq !== this.emoteSeq) {
      if (this.emoteSeq !== -1 || p.emote) p.emote ? this.emotes?.play(p.emote) : this.emotes?.stop()
      this.emoteSeq = p.emoteSeq
    }
    if (this.bubble && performance.now() > this.bubbleUntil) {
      disposeSprite(this.bubble)
      this.bubble = null
    }

    const g = this.group
    const k = this.placed ? 1 - Math.exp(-NET.remoteLerp * dt) : 1
    const prevY = g.position.y
    g.position.x += (p.x - g.position.x) * k
    g.position.y += (p.y - g.position.y) * k
    g.position.z += (p.z - g.position.z) * k
    this.body.rotation.y += angleDelta(this.body.rotation.y, p.yaw) * k
    this.vy = this.placed ? this.vy + ((g.position.y - prevY) / Math.max(dt, 1e-3) - this.vy) * Math.min(1, dt * 10) : 0
    this.placed = true

    const moving = p.speed > 0.3
    if (moving && this.emotes?.playing) this.emotes.stop()
    this.animator?.setOverlay(p.anim === 'aim' || p.anim === 'windup' ? AIM_POSE : null)
    this.animator?.update(dt, { grounded: p.grounded, speed: p.speed, verticalVelocity: this.vy, turn: 0 })
    this.emotes?.update(dt)
  }

  dispose(parent) {
    this.generation++
    parent.remove(this.group)
    disposeAnimator(this.animator)
    disposeLook(this.built)
    disposeSprite(this.label)
    disposeSprite(this.bubble)
  }
}

export function createRemotePlayers(scene) {
  const root = new Group()
  scene.add(root)
  const remotes = new Map() // sessionId -> Remote

  return {
    // A chat message from Boxity: bubble over the sender (matched by their account id).
    chat(m) {
      if (!m || m.isLocalPlayer) return
      const players = net.room?.state?.players
      if (!players) return
      players.forEach((p, id) => {
        if (p.uid && String(m.userId).replace(/^legion_/, '') === p.uid) remotes.get(id)?.say(chatBubbleText(m))
      })
    },
    update(dt, viewer) {
      const players = net.room?.state?.players
      const mine = net.room?.sessionId
      if (!players || !net.connected) {
        for (const r of remotes.values()) r.dispose(root)
        remotes.clear()
        return
      }
      // Nearest first, capped, so a full room does not drown the frame rate.
      const near = []
      players.forEach((p, id) => {
        if (id === mine) return
        near.push({ id, p, d: Math.hypot(p.x - viewer.x, p.z - viewer.z) })
      })
      near.sort((a, b) => a.d - b.d)
      const keep = new Set()
      for (const { id, p, d } of near.slice(0, NET.maxRemotes)) {
        keep.add(id)
        let r = remotes.get(id)
        if (!r) remotes.set(id, (r = new Remote(root)))
        r.group.visible = d < NET.remoteFade
        if (r.group.visible) r.update(p, dt)
        else {
          r.placed = false // out of range: skip the work, snap into place when it comes back
          r.group.position.set(p.x, p.y, p.z)
        }
      }
      for (const [id, r] of remotes) {
        if (keep.has(id)) continue
        r.dispose(root)
        remotes.delete(id)
      }
    },
  }
}
