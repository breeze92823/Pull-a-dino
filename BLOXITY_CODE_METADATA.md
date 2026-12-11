---
canDie: false
hasScore: true
badges: true
gameplayAds: false
events: true
store: false
---

# Boxity integration metadata (Dino Harpoon)

- **canDie: false.** Nobody dies: falling off the map or the menu's Reset Character just puts you back at spawn, so the game has no death screen.
- **hasScore: true.** Four boards are declared on the client (`src/config.js` LEADERBOARDS) and reported by the server (`../Pull-a-dino-backend/src/boxity/reports.ts` BOARDS): furthest-throw, rarest-pull, cash-earned and dinos-found. They are all "best" mode, never reset, and sort descending.
  - Gameplay runs in the browser, so these values come from each player's bounded cloud save (`sanitize.ts`), not from a server simulation. The server only reports them as `$max` copies.
- **badges: true.** There are seven Game Ribbons, all decided from server-owned state (`boxity/badges.ts`): welcome, first-upgrade, harpoon-10, harpoon-30, harpoon-70, streak-7 and shade-rex. Their icons are emoji.
- **Profile stats** come from server-owned state only: harpoon_tier, daily_streak and wheel_spins.
- **gameplayAds: false.** Gameplay banners stay off (`gameplay: { show: false }`), so nothing covers the world view. The declared screens are `panel` (every window) and `gameplay`. A window gets only 160x600 skyscrapers at `middle-left` / `middle-right`, and `bloxity.adScreen` skips any side without room between the window and the screen edge or that overlaps Boxity's toolbar/chat corner (no room on either side = no banner).
- **Rewarded ads:** "Watch ad: free spin" on the Lucky Wheel. The server grants the spin only after Boxity verifies the reward token.
- **Events (`boxity/events.ts`):**
  - Reward knobs: coinsMultiplier, xpMultiplier and luckMultiplier (applied on the client to dino cash, bench XP and throw luck).
  - Look knobs: skyColor, fogColor, lightTint, fogDensity, lightIntensity and timeOfDay.
  - Rule knobs: moveSpeed, jumpPower and gravity.
  - Weather is not declared, because the game has no weather particles.
- **store: false.** Nothing is sold for Gems, so there is no Game Store and no purchase webhook. This is a project rule: every price is cash.
