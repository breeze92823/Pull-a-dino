// Game audio, the one import the rest of the game uses:
//   import { sfx, installAudio } from './audio/index.js'
// installAudio() once at boot (the context starts on the first gesture). Every
// button press anywhere gets its click here (one capture-phase listener), so
// menus need no wiring of their own.
import { installAudio as installCore, duckMusic, isMuted, setMusicLevel, setMuted, setSfxLevel, setDucked, setVolume, toggleMuted } from './core.js'
import * as sfx from './sfx.js'
import { startMusic } from './music.js'
import { setCanyon } from './ambience.js'

export { sfx, duckMusic, isMuted, setMusicLevel, setMuted, setSfxLevel, setDucked, setVolume, toggleMuted, setCanyon }

function onPress(e) {
  if (e.button > 0) return
  const b = e.target.closest?.('button, [role="button"]')
  if (!b || b.disabled || b.dataset.silent !== undefined) return
  const pan = Math.max(-0.6, Math.min(0.6, (e.clientX / window.innerWidth - 0.5) * 1.2))
  if (b.classList.contains('touch-btn')) sfx.click(pan)
  else sfx.press(pan)
}

export function installAudio() {
  installCore()
  window.addEventListener('pointerdown', onPress, { capture: true, passive: true })
  startMusic()
}
