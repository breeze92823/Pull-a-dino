// Plots in a shared room (server WorldState.players[].plot / .plotDinos): every player owns one of
// the hub's PLOTS for as long as they stay. This keeps the world in step with the roster:
//   - your own plot: onMine(i) when the server gives you plot i (main.js moves plot.js / bench.js);
//   - everyone else's: their name on the entrance sign and over the plot, their dino count on the
//     podium, and the dinos they have set down standing on their spots (idling, with name tags);
//   - free plots read EMPTY PLOT.
// Offline every other plot is empty and yours stays where it was.
import { Group } from 'three'
import { net } from './net.js'
import { dinoDef, rarityOf } from './state.js'
import { animateDino, buildDino } from './dinos.js'
import { label } from './propkit.js'

export function createRemotePlots(scene, world, { onMine }) {
  const root = new Group()
  scene.add(root)
  const shown = new Map() // plot index -> { key, dinos: [{ group, tag }] }

  function clearPlot(i) {
    const s = shown.get(i)
    if (!s) return
    for (const d of s.dinos) root.remove(d.group, d.tag)
    shown.delete(i)
  }

  // Draws `list` ("id:slot,...") on plot i, if it changed.
  function drawPlot(i, list) {
    if (shown.get(i)?.key === list) return
    clearPlot(i)
    const spots = world.plots[i]?.slots ?? []
    const dinos = []
    for (const part of list ? list.split(',') : []) {
      const [id, slotText] = part.split(':')
      const spot = spots[Number(slotText)]
      const def = dinoDef(id)
      if (!spot || !def) continue
      const group = buildDino(def)
      group.rotation.y = Math.PI / 2 + (Math.random() - 0.5) * 0.8
      group.position.set(spot.x, 0, spot.z)
      const tag = label(def.name, 0.42, { color: rarityOf(def).color, outline: '#10233f' })
      tag.position.set(spot.x, (group.userData.dino?.height ?? 2) + 0.7, spot.z)
      root.add(group, tag)
      dinos.push({ group, tag })
    }
    shown.set(i, { key: list, dinos })
    world.setPlotScreenAt(i, `${dinos.length} ${dinos.length === 1 ? 'dino' : 'dinos'}`)
  }

  let myPlot = -1
  return {
    update(dt) {
      const players = net.connected ? net.room?.state?.players : null
      const owners = new Map() // plot -> player
      players?.forEach((p, id) => {
        if (id === net.room.sessionId) {
          if (p.plot >= 0 && p.plot !== myPlot) {
            myPlot = p.plot
            onMine(p.plot)
          }
          return
        }
        if (p.plot >= 0) owners.set(p.plot, p)
      })
      for (let i = 0; i < world.plots.length; i++) {
        if (i === myPlot && players) continue
        const p = owners.get(i)
        world.setPlotOwner(i, p ? p.username || 'Player' : null)
        if (p) drawPlot(i, p.plotDinos || '')
        else clearPlot(i)
      }
      for (const s of shown.values()) for (const d of s.dinos) animateDino(d.group, dt)
    },
  }
}
