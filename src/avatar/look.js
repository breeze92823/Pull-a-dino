// A player's whole Bloxity look on the game's player.glb rig, for the local player (main.js) and
// for every other player (remotePlayers.js), from one description:
//   look = { equipped (getEquipped() ids), proportions, outfitKey, characterId }   (ids only)
// 1. A custom (uploaded) character: its own GLB replaces player.glb (same bones, so the animator
//    drives it); no skin, parts or proportions are applied to it.
// 2. The platform character kit (Legion.SDK.character.dress) when Boxity has it on: it draws the
//    whole look, including item types added later.
// 3. Otherwise by hand (loader.js): skin with pants/shirt/face/makeup, body parts, hat, back, hair,
//    mask, every accessory slot, proportions.
// Never throws: any failure leaves the default player.glb body.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { PLAYER_DIMS, RIG_HEIGHT } from '../config.js'
import { dress, getCharacterFor, getSkinTextureUrl, getSkinTextureUrlFor, outfitKeyFor } from '../bloxity.js'
import { loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories } from './loader.js'

const gltfLoader = new GLTFLoader()
const customCache = new Map() // glbUrl -> Promise<gltf>

async function loadCustom(character) {
  if (!character?.glbUrl) return null
  try {
    if (!customCache.has(character.glbUrl)) customCache.set(character.glbUrl, gltfLoader.loadAsync(character.glbUrl))
    const gltf = await customCache.get(character.glbUrl)
    const root = cloneSkeleton(gltf.scene)
    root.name = 'character'
    root.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true
        o.frustumCulled = false
      }
    })
    root.animations = gltf.animations || []
    root.nodes = {}
    root.traverse((o) => {
      if (o.name) root.nodes[o.name] = o
    })
    root.scale.setScalar(PLAYER_DIMS.height / RIG_HEIGHT) // same 6.4-unit rig as player.glb
    return root
  } catch (err) {
    customCache.delete(character.glbUrl)
    console.warn('[look] custom character failed; using the regular avatar', err)
    return null
  }
}

// Builds the character for `look` ({} / null = the default body). `local` = the player's own look
// (the SDK knows its skin texture directly). Returns { root, handle } (handle = the kit's, or null).
export async function buildLookCharacter(look, { local = false } = {}) {
  const equipped = look?.equipped || null
  if (equipped) {
    const custom = await loadCustom(await getCharacterFor(equipped))
    if (custom) return { root: custom, handle: null }
  }
  const root = await loadBaseCharacter()
  if (!equipped) return { root, handle: null }
  const outfitKey = look.outfitKey || outfitKeyFor({ ...equipped, proportions: look.proportions })
  const handle = await dress({ THREE, GLTFLoader, root, outfitKey })
  if (handle) return { root, handle }
  await attachEquippedAccessories(root, equipped, { skinTextureUrl: (local ? getSkinTextureUrl() : getSkinTextureUrlFor(equipped)) || undefined })
  applyProportions(root, look.proportions)
  return { root, handle: null }
}

// Re-applies proportions to a hand-built look (the kit and custom characters handle their own).
export function reshape(built, proportions) {
  if (built && !built.handle && built.root.nodes?.Rig1 && !built.custom) applyProportions(built.root, proportions)
}

export function disposeLook(built) {
  try {
    built?.handle?.dispose?.()
  } catch {
    // Ignore.
  }
}
