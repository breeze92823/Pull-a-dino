# Dino Harpoon: flow map and build plan

Built from the 20 reference screenshots. The mechanics follow the reference, but the
names, dinos, art and audio are our own (no copied characters, names, events or branding).
Per the project rule, nothing costs premium currency: every R$ price in the reference is a
cash ($) price here.

## 1. Screen-by-screen flow (reference image -> our state)

| # | Reference image | What happens | Our state |
|---|---|---|---|
| 18 | Spawn on the dock. Tutorial banner "STEP 1/5: throw your harpoon", "THROW HERE!" sign + arrow over the pad. HUD: Index / Shop / Gifts (timer) / chest, Power, Cash; right: Super Throw 0/15, Eggs, Dinos; bottom right: boosts and settings | Player walks to the yellow pad at the end of the dock | `explore` |
| 19 | Standing on the pad: vertical meter (red bottom -> green top) with a white slider bouncing, "+10" = the power gain at a perfect stop, "Click to throw!" hint, per-throw boost offers + AUTO | Meter runs, offers can be bought (cash only) | `aim` |
| 1 | "PERFECT!" in the middle, "+9 Power" floats up by the meter | Click stops the slider; rating and power gain from where it stopped | `release` |
| 2, 3 | The character winds up the harpoon over the shoulder and throws | Throw animation, harpoon leaves the hand | `release` |
| 4 | Camera chases the harpoon down the canyon on a bright trail. Top: "3.74X LUCK", zone chip "MUD I", "35 m". Left: zone ladder Mud (I II III) -> Swamp -> Tar with a fill bar | Luck = 1 + 0.045 x distance; zone and sub-tier from distance | `flight` |
| 5 | Impact: dust cloud, mud chunks, a burst of golden clovers, final luck "3.94X", "66 m" | Hit-stop, shake, crater, clover burst | `impact` |
| 6 | "CHANCE 1 in 3" over the hole, sparkles | Roll result is decided now; the display starts at the commonest odds | `reveal` step 0 |
| 7 | "SUPER LUCKY! 1 in 61", ground erupts | Each step climbs to the next rarer odds, with its own colour and sound | `reveal` steps |
| 8 | "1 in 211": a gift box pushes up out of the mud | Box appears at Rare+ and grows each step | |
| 9 | "CRAZY LUCK! 1 in 1,190": rings, name blanks "_ _ _ _ _ I _  _ _ _ _ N _" | From Epic up the name shows as blanks with letters filling in | |
| 10-13 | "INSANE LUCK!! 1 in 11,999 ... 16,223", "ANOTHER ONE?!", box glows cyan, more letters | Upgrades inside the same tier say "ANOTHER ONE?!" | |
| 14 | "1 in 29,623": box bursts, black silhouette of the dino | Silhouette beat before the reveal | |
| 15-17 | "EXOTIC • zone", dino name, "$17K/s", count, "NEW!" tag, confetti, "Click to continue" | Dino reveal; it is added to the collection and walks to the camp | `result` |
| 2/3 | Back on the pad with the harpoon | Next throw; Super Throw bar +1 | `aim` again |

## 2. Systems

- **Power**: grows by the meter gain each throw (gain x harpoon multiplier). Distance = (30 + 4 x power) x stop quality x boosts.
- **Zones** (canyon, by distance): Mud I/II/III 0-250 m, Swamp 250-420 m, Tar 420-650 m. Each zone has its own dino pool; the sub-tier adds luck (x1, x1.2, x1.4).
- **Luck** = (1 + 0.045 x distance) x sub-tier x harpoon x boosts (Beginner x2 for the first 15 min, potions, per-throw offers, Super Throw x3).
- **Roll**: from rarest to commonest, a dino with odds 1 in N wins with probability luck / N; the commonest is the fallback.
- **Income**: each dino earns cash per second (about 0.38 x N x zone multiplier). The best ones stand in the camp pens and pay out.
- **Super Throw**: every throw adds 1/15; a full bar makes the next throw golden (x3 luck, +40% distance).
- **Shop** (cash): harpoons (power gain, luck, trail colour), plot upgrade levels (more dino spots, also from the pad outside your plot), AUTO throw.
- **Eggs** (cash): one per zone, hatch with the same reveal.
- **Gifts**: a free gift on a playtime timer; a chest every 2 h (or opened early for cash).
- **Index**: every dino per zone, silhouette and odds until found.
- **Per-throw offers** (cash, this throw only): 100x Luck, Clover Charm x5 luck, Lava Launch +60% distance, Rainbow Board x10 luck.
- **Save**: the game server (cloud save for signed-in players), with localStorage as the offline fallback.

## 3. Audio

All synthesised at runtime (no files) on the shared audio core (one context, buses, glue compressor and limiter, voice budget, ducking):
- Music: a light adventure loop scheduled ahead of time on one clock (no overlapping loops), ducked during the reveal; a tension layer follows the reveal tier.
- SFX: meter tick, stop click, perfect chime, power sparkle, wind-up, whoosh, flight wind that tracks speed, zone chime, impact thud and mud splat with bubbles, clover twinkles, one rising step tick per reveal step, a stinger per tier, box rumble and pop, letter blips, silhouette riser, fanfare and confetti, dino roar (pitch by size), cash, purchase, deny, UI clicks.
- Ambience: canyon wind, distant birds, insects.

## 4. Performance and layout

- Instanced props, merged dino geometry (one draw call per dino), pooled particles (instanced cubes, points, confetti), no per-frame allocations.
- Graphics presets scale particles, shadows and DPR; phones get the lighter preset.
- HUD in relative units with safe areas; the Bloxity toolbar corner (top left) stays clear. Every action works by tap: tap anywhere to stop the meter.

## 5. Modules

`config.js` (all tunables) · `state.js` (save, economy, boosts) · `world.js` (dock, camp, canyon) · `dinos.js` (procedural blocky dinos + thumbnails) · `harpoon.js` · `fx.js` (particles) · `roll.js` · `throw.js` (state machine + cinematic camera) · `reveal.js` · `camp.js` · `hud.js` / `windows.js` · `audio/*`
