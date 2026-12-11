// The canyon's 30 zones, their dinos and the progression economy behind them.
// Pure data + generators (no imports): config.js re-exports ZONES / DINOS / ECON, and
// tools/econ-sim.mjs imports this file to simulate a player and calibrate CAL.
//
// Progression in one paragraph: each throw adds power (gainBase x harpoon power x stop);
// power maps to distance through CAL.power (the power a PERFECT throw needs to land at the
// start of each zone, interpolated linearly inside a zone); the landing zone picks the
// pool, whose odds scale with the luck a player typically has there (CAL.scale), so every
// zone keeps a common -> secret spread; deeper dinos earn more cash, cash buys harpoons
// (more power per throw and more luck). CAL is fitted by the simulator so a good player
// reaches zone 30 after ~5 h, each zone taking ~10% longer than the one before.

export const ZONE_LEN = 120 // m per zone; sub-tiers I / II / III start at 0, 40 and 80 m into it
export const TIER_LUCK = [1, 1.15, 1.3]

export const ECON = {
  gainBase: 10, // power at a PERFECT stop with the starter harpoon
  harpoonPowerGrowth: 1.22, // harpoon tier i multiplies the power gain by growth^i
  // cash/s = odds^incomeExp x incomePerOdds x zone cash. Sub-linear in odds, so a lucky
  // ultra-rare pull carries you for a few zones, not for the rest of the game.
  incomeExp: 0.65,
  incomePerOdds: 1,
  cashGrowth: 1.45, // zone n cash multiplier = cashGrowth^n
  // Pool odds for the 8 slots of a generated zone, x the zone's CAL.scale.
  slotOdds: [1, 2.2, 5, 12, 40, 160, 800, 6000],
  eggLuck: 1.5, // eggs roll with the zone's mid luck x standing luck x this
  eggSecs: 150, // an egg costs this many seconds of a typical income in its zone
  boostPower: true, // distance boosts (super throw, Lava Launch, wheel range) multiply power
}

// Fitted by tools/econ-sim.mjs (node tools/econ-sim.mjs --write). Do not hand-edit the
// numbers one by one: change the targets or ECON and re-run the simulator.
// power[n] = power a perfect throw needs to reach zone n (n = 30 is the canyon's far end).
// scale[n] = the typical luck at zone n (pool odds are slotOdds x scale).
// harpoon[i] / trail[i] = shop prices.
export const CAL = {
  power: [0, 150, 390, 860, 1700, 3200, 5800, 11000, 20000, 34000, 63000, 110000, 190000, 350000, 580000, 1100000, 1800000, 3400000, 6200000, 10000000, 20000000, 38000000, 66000000, 120000000, 220000000, 420000000, 700000000, 1300000000, 2300000000, 4800000000, 9700000000],
  scale: [5.91, 14.5, 35.8, 82.6, 173, 417, 954, 2140, 4400, 9180, 17800, 31300, 54900, 101000, 139000, 251000, 356000, 562000, 906000, 1070000, 992000, 1300000, 1990000, 2550000, 3090000, 3340000, 3440000, 4040000, 4580000, 5120000],
  harpoon: [0, 600, 1800, 4800, 5700, 9200, 21000, 24000, 37000, 51000, 59000, 150000, 310000, 380000, 650000, 900000, 980000, 1200000, 1900000, 2300000, 2700000, 4600000, 6600000, 9800000, 13000000, 21000000, 41000000, 48000000, 110000000, 120000000, 240000000, 320000000, 420000000, 490000000, 600000000, 880000000, 1200000000, 1600000000, 2000000000, 2400000000, 5100000000, 9100000000, 11000000000, 16000000000, 27000000000, 34000000000, 38000000000, 46000000000, 59000000000, 82000000000, 100000000000, 140000000000, 180000000000, 190000000000, 310000000000, 560000000000, 990000000000, 1300000000000, 1500000000000, 1800000000000, 2200000000000, 3000000000000, 4000000000000, 5500000000000, 5800000000000, 5900000000000, 10000000000000, 18000000000000, 25000000000000, 38000000000000],
  trail: [0, 46000, 11000000, 1900000000, 180000000000, 5400000000000],
}

// Species codes in the name lists: r raptor, x rex, s spino, t trike, g stego, a ankylo,
// b brachio, p ptero, h parasaur (honker), d dilo.
const SP = { r: 'raptor', x: 'rex', s: 'spino', t: 'trike', g: 'stego', a: 'ankylo', b: 'brachio', p: 'ptero', h: 'parasaur', d: 'dilo' }

// look: how world.js dresses the canyon floor of the zone.
//  tree: leafy | dead | pine | palm | bamboo | mushroom | cactus | crystal | coral | acacia |
//        candy | pillar | spire | cloud
//  trunk / leaves[3] / bush / rock / puddle colours; glow = colour of glowing floor strips
//  (lava, toxic goo, neon...) or null; dust = impact dust; chunks = impact debris colours.
// dc = dino colours [body, belly, accent]; hat = the zone's signature hat.
const THEMES = [
  { id: 'mud', name: 'MUD', title: 'Mud Flats', color: '#c8703f', floor: ['#bf6a42', '#a2553a'], look: { tree: 'leafy', trunk: '#7a5232', leaves: ['#3fbf4f', '#4fd05a', '#36a845'], bush: '#3fb84a', rock: '#8a93a8', puddle: '#7a3f2a', glow: null, dust: '#c99263', chunks: ['#a8582f', '#c8703f', '#8a4426'], berries: true } },
  { id: 'swamp', name: 'SWAMP', title: 'Sludge Swamp', color: '#5f9a3a', floor: ['#6f7d3c', '#56632e'], look: { tree: 'swampy', trunk: '#5a4a30', leaves: ['#4f8f3c', '#5fa048', '#3f7a32'], bush: '#4f9a3c', rock: '#7a8a78', puddle: '#4f8a6a', glow: null, dust: '#8a9a6a', chunks: ['#5f7a3a', '#4a6a2e', '#7a8a4a'], berries: true } },
  { id: 'tar', name: 'TAR', title: 'Tar Pits', color: '#4a3550', floor: ['#3b3140', '#2a222e'], look: { tree: 'dead', trunk: '#2b2228', leaves: ['#2b2228', '#2b2228', '#2b2228'], bush: '#4a4048', rock: '#3a3440', puddle: '#141018', glow: '#ff6a1f', dust: '#4a4048', chunks: ['#2a2230', '#3a3040', '#ff6a1f'] } },
  {
    id: 'volcano', name: 'VOLCANO', title: 'Volcano Rim', color: '#ff5a1f', floor: ['#5a3a34', '#3e2724'], hat: 'horns', dc: ['#8f2f22', '#ffcfa0', '#ff8a2e'],
    look: { tree: 'spire', trunk: '#2a1c1c', leaves: ['#3a2622', '#2a1c1c', '#4a2e28'], bush: '#4a2e28', rock: '#2e2428', puddle: '#ff5a1f', glow: '#ff6a1f', dust: '#6a4a40', chunks: ['#3a2622', '#5a3a34', '#ff6a1f'] },
    names: ['Ember Nipper:r', 'Cinder Stomp:g', 'Flarehorn:t', 'Scorch Tail:d', 'Pyroclaw:a', 'Ashen Glider:p', 'Magmaw:s', 'Caldera King:x'],
  },
  {
    id: 'amber', name: 'AMBER', title: 'Amber Grove', color: '#ffb02e', floor: ['#d99a3c', '#b8772a'], hat: 'flower', dc: ['#e89a3a', '#fff0c8', '#8a4a1a'],
    look: { tree: 'crystal', trunk: '#7a4a22', leaves: ['#e8a03a', '#d9862a', '#f0c05a'], bush: '#c8862a', rock: '#a8742a', puddle: '#ffb02e', glow: '#ffc84a', dust: '#d9a05a', chunks: ['#d99a3c', '#b8772a', '#ffd06a'] },
    names: ['Resin Runner:r', 'Honeyscale:a', 'Sap Snapper:d', 'Fossil Fang:t', 'Goldenback:g', 'Amberwing:p', 'Trapped Titan:b', 'Sunstone Sovereign:x'],
  },
  {
    id: 'snow', name: 'SNOW', title: 'Snowy Pass', color: '#9fd4ff', floor: ['#eef4fa', '#d4e2ee'], hat: 'party', dc: ['#e8f2ff', '#ffffff', '#5fa8e8'],
    look: { tree: 'pine', trunk: '#5a3a24', leaves: ['#2f6b4a', '#3a7a55', '#f4f8ff'], bush: '#e8f0f8', rock: '#b8c4d4', puddle: '#cfe6ff', glow: null, dust: '#ffffff', chunks: ['#ffffff', '#dce8f4', '#b8c8dc'] },
    names: ['Snowdrift Dasher:r', 'Mitten Stego:g', 'Flurry Horn:t', 'Powder Puff:h', 'Sleet Strider:b', 'Blizzard Biter:d', 'Frostfeather:p', 'Avalanche Rex:x'],
  },
  {
    id: 'ice', name: 'ICE', title: 'Glacier Shelf', color: '#5fd0ff', floor: ['#bfe6f5', '#8fcfe8'], hat: 'shades', dc: ['#8fd8ff', '#eefaff', '#2f7ab8'],
    look: { tree: 'crystal', trunk: '#8fcfe8', leaves: ['#bfefff', '#9ae4ff', '#e8fbff'], bush: '#d8f4ff', rock: '#a8d8f0', puddle: '#e8fbff', glow: '#9af0ff', dust: '#e8fbff', chunks: ['#bfe6f5', '#ffffff', '#8fcfe8'] },
    names: ['Icicle Imp:r', 'Glacier Grazer:b', 'Frostbite:d', 'Shardback:g', 'Rimefang:a', 'Polar Glider:p', 'Permafrost Spine:s', 'Polar Tyrant:x'],
  },
  {
    id: 'forest', name: 'FOREST', title: 'Deep Forest', color: '#3fbf4f', floor: ['#4f8a3a', '#3a6e2c'], hat: 'bandana', dc: ['#4f8f3c', '#e8dca8', '#8a5a2a'],
    look: { tree: 'leafy', trunk: '#5a3a1e', leaves: ['#2f8a3a', '#3fa048', '#246e2e'], bush: '#2f8a3a', rock: '#7a8a78', puddle: '#3a5a3a', glow: null, dust: '#7a8a5a', chunks: ['#4f8a3a', '#5a3a1e', '#3a6e2c'], berries: true, big: 1.4 },
    names: ['Fern Flicker:r', 'Mossy Muncher:g', 'Acorn Basher:a', 'Timber Trike:t', 'Canopy Glider:p', 'Oakheart:b', 'Thornback:s', 'Elder Grove Rex:x'],
  },
  {
    id: 'bamboo', name: 'BAMBOO', title: 'Bamboo Valley', color: '#9be35a', floor: ['#a8c86a', '#8aae50'], hat: 'top', dc: ['#7ac84a', '#f6f2dc', '#2a2a2a'],
    look: { tree: 'bamboo', trunk: '#7ac84a', leaves: ['#5fb83a', '#8ad85a', '#4a9a2e'], bush: '#6ab84a', rock: '#9aa890', puddle: '#5a9aa0', glow: null, dust: '#b8c88a', chunks: ['#a8c86a', '#7ac84a', '#8aae50'] },
    names: ['Shoot Sprinter:r', 'Panda Plates:g', 'Reedwhip:d', 'Lantern Trike:t', 'Zen Glider:p', 'Bamboo Brute:a', 'Jade Fang:s', 'Emerald Emperor:x'],
  },
  {
    id: 'desert', name: 'DESERT', title: 'Sunbaked Desert', color: '#ffcf5a', floor: ['#f0d090', '#ddb870'], hat: 'bandana', dc: ['#e8c078', '#fff4d8', '#c0603a'],
    look: { tree: 'cactus', trunk: '#4f9a4a', leaves: ['#4f9a4a', '#5fae52', '#3f8a3e'], bush: '#b8a060', rock: '#d8a868', puddle: '#e8c078', glow: null, dust: '#f0d090', chunks: ['#f0d090', '#ddb870', '#c8a060'] },
    names: ['Dune Darter:r', 'Sandshell:a', 'Cactus Crasher:t', 'Mirage Glider:p', 'Scarab Sail:s', 'Oasis Neck:b', 'Sunbaked Rex:x', 'Pharaoh Fang:d'],
  },
  {
    id: 'mesa', name: 'MESA', title: 'Red Mesa', color: '#e86a3a', floor: ['#d8784a', '#b85a36'], hat: 'top', dc: ['#c85a36', '#ffd8b8', '#5a2a1a'],
    look: { tree: 'spire', trunk: '#b85a36', leaves: ['#c8683e', '#a84e2e', '#d8784a'], bush: '#a8904a', rock: '#a84e2e', puddle: '#8a3a22', glow: null, dust: '#d8784a', chunks: ['#d8784a', '#b85a36', '#8a3a22'] },
    names: ['Canyon Kicker:r', 'Redrock Ram:a', 'Butte Basher:t', 'Dust Devil:d', 'Mesa Monitor:g', 'Hoodoo Horn:h', 'Sunset Spino:s', 'Clifftop Khan:x'],
  },
  {
    id: 'jungle', name: 'JUNGLE', title: 'Wild Jungle', color: '#2fbf6a', floor: ['#3f7a34', '#2f6328'], hat: 'flower', dc: ['#2f9a4a', '#f2f0b8', '#ff6a2e'],
    look: { tree: 'palm', trunk: '#6a4a2a', leaves: ['#1f9a3a', '#2fb84a', '#178030'], bush: '#2fa048', rock: '#6a7a68', puddle: '#2f5a4a', glow: null, dust: '#5a7a4a', chunks: ['#3f7a34', '#2f6328', '#6a4a2a'], berries: true, big: 1.3 },
    names: ['Vine Swinger:r', 'Toucan Glider:p', 'Leafcutter:t', 'Orchid Frill:d', 'Monsoon Muncher:a', 'Jaguar Jaw:s', 'Canopy Colossus:b', 'Rainforest Regent:x'],
  },
  {
    id: 'beach', name: 'BEACH', title: 'Sunny Shore', color: '#ffd86a', floor: ['#f6e2a8', '#e8cc88'], hat: 'shades', dc: ['#4fc8e8', '#fff8e0', '#ff7a5a'],
    look: { tree: 'palm', trunk: '#a8804a', leaves: ['#3fbf4f', '#4fd05a', '#36a845'], bush: '#8ac85a', rock: '#c8b090', puddle: '#4fd0ff', glow: null, dust: '#f6e2a8', chunks: ['#f6e2a8', '#e8cc88', '#ffffff'] },
    names: ['Shell Shuffler:a', 'Coconut Cruncher:r', 'Sandcastle Stego:g', 'Tidepool Trike:t', 'Gull Glider:p', 'Surf Sailback:s', 'Lagoon Lurker:b', 'Tsunami Titan:x'],
  },
  {
    id: 'reef', name: 'REEF', title: 'Coral Reef', color: '#2fd0d8', floor: ['#3fa8c8', '#2a88a8'], hat: 'flower', dc: ['#ff7a5a', '#fff0e0', '#2fd0d8'],
    look: { tree: 'coral', trunk: '#ff6a8a', leaves: ['#ff6a8a', '#ff9a4a', '#c26cff'], bush: '#ffb0c8', rock: '#5a8aa0', puddle: '#7ff0ff', glow: '#7ff0ff', dust: '#bff4ff', chunks: ['#3fa8c8', '#ffffff', '#ff9a4a'] },
    names: ['Bubble Biter:r', 'Anemone Plates:g', 'Clownfin:d', 'Kelp Kicker:t', 'Pearl Diver:a', 'Starfish Spino:s', 'Manta Glider:p', 'Reef Leviathan:b'],
  },
  {
    id: 'mushroom', name: 'MUSHROOM', title: 'Mushroom Hollow', color: '#c26cff', floor: ['#7a5a8a', '#5f4570'], hat: 'party', dc: ['#a86ad8', '#f8e8ff', '#ff4f6a'],
    look: { tree: 'mushroom', trunk: '#f4ead8', leaves: ['#ff4f6a', '#c26cff', '#ffb02e'], bush: '#8a5aa8', rock: '#6a5a78', puddle: '#b07aff', glow: '#d79bff', dust: '#c8a8e8', chunks: ['#7a5a8a', '#ff4f6a', '#f4ead8'] },
    names: ['Spore Sprinter:r', 'Toadstool Trike:t', 'Puffball:h', 'Truffle Snout:a', 'Glowcap Glider:p', 'Morel Muncher:g', 'Fungal Fang:d', 'Mycelium Monarch:x'],
  },
  {
    id: 'autumn', name: 'AUTUMN', title: 'Autumn Woods', color: '#ff8a2e', floor: ['#c8783a', '#a85a2a'], hat: 'bandana', dc: ['#d8642a', '#ffe8c8', '#7a3a1a'],
    look: { tree: 'leafy', trunk: '#5a3a24', leaves: ['#ff8a2e', '#e85a2a', '#ffc83a'], bush: '#d86a2a', rock: '#8a7a6a', puddle: '#6a4a2a', glow: null, dust: '#d89a5a', chunks: ['#ff8a2e', '#e85a2a', '#ffc83a'] },
    names: ['Leafpile Leaper:r', 'Pumpkin Plates:g', 'Acorn Cruncher:a', 'Harvest Horn:t', 'Maple Glider:p', 'Cider Snapper:d', 'Hollow Howler:s', 'Harvest King:x'],
  },
  {
    id: 'blossom', name: 'BLOSSOM', title: 'Blossom Gardens', color: '#ff9ad6', floor: ['#f0c8d8', '#e0a8c0'], hat: 'flower', dc: ['#ffb8d8', '#fff4f8', '#d84a7a'],
    look: { tree: 'leafy', trunk: '#4a2a2a', leaves: ['#ffb8d8', '#ff9ac8', '#ffe0ee'], bush: '#ffc8e0', rock: '#b8a0b0', puddle: '#8ad0e8', glow: null, dust: '#ffd8e8', chunks: ['#ffb8d8', '#ffffff', '#f0c8d8'] },
    names: ['Petal Prancer:r', 'Blossomback:g', 'Lantern Frill:d', 'Koi Glider:p', 'Teahouse Trike:t', 'Silk Sailback:s', 'Plum Neck:b', 'Spring Empress:x'],
  },
  {
    id: 'savanna', name: 'SAVANNA', title: 'Golden Savanna', color: '#e8c84a', floor: ['#d8c070', '#c0a458'], hat: 'crown', dc: ['#d8a84a', '#fff0c8', '#6a4a1a'],
    look: { tree: 'acacia', trunk: '#6a4a2a', leaves: ['#7a9a3a', '#8aaa4a', '#6a8a2e'], bush: '#b8a850', rock: '#a89070', puddle: '#7a9ab0', glow: null, dust: '#e8d090', chunks: ['#d8c070', '#c0a458', '#8a7040'] },
    names: ['Grassland Galloper:r', 'Baobab Brute:a', 'Mane Raptor:d', 'Zebra Stripe:h', 'Watering Hole Trike:t', 'Sunset Glider:p', 'Pride Rex:x', 'Savanna Sultan:b'],
  },
  {
    id: 'crystal', name: 'CRYSTAL', title: 'Crystal Caverns', color: '#c08aff', floor: ['#8a7ac8', '#6a5aa8'], hat: 'halo', dc: ['#b08aff', '#f0e8ff', '#5fd0ff'],
    look: { tree: 'crystal', trunk: '#6a5aa8', leaves: ['#d79bff', '#9af0ff', '#ff9ad6'], bush: '#a88ae8', rock: '#5a4a8a', puddle: '#d79bff', glow: '#d79bff', dust: '#d8c8ff', chunks: ['#c08aff', '#9af0ff', '#ffffff'] },
    names: ['Geode Gnasher:r', 'Quartz Quill:p', 'Amethyst Plates:g', 'Prism Frill:d', 'Gemwing:h', 'Facet Fang:a', 'Diamondback Rex:x', 'Crystal Colossus:b'],
  },
  {
    id: 'toxic', name: 'TOXIC', title: 'Toxic Bog', color: '#9bff3a', floor: ['#5a7a2a', '#3f5a1f'], hat: 'shades', dc: ['#9be33a', '#f1ffc8', '#b03cff'],
    look: { tree: 'dead', trunk: '#3a3a2a', leaves: ['#3a3a2a', '#3a3a2a', '#3a3a2a'], bush: '#5a7a2a', rock: '#4a5a3a', puddle: '#9bff3a', glow: '#9bff3a', dust: '#8aaa4a', chunks: ['#5a7a2a', '#9bff3a', '#3f5a1f'] },
    names: ['Sludge Slinger:r', 'Gloopback:g', 'Hazard Horn:t', 'Acid Spitter:d', 'Fumewing:p', 'Mutant Muncher:a', 'Radium Rex:x', 'Toxic Overlord:s'],
  },
  {
    id: 'ruins', name: 'RUINS', title: 'Lost Ruins', color: '#d8c08a', floor: ['#b8a888', '#9a8a6a'], hat: 'crown', dc: ['#c8b07a', '#f8f0dc', '#3a8a8a'],
    look: { tree: 'pillar', trunk: '#e8dcc0', leaves: ['#5f8a3a', '#6a9a48', '#4f7a32'], bush: '#7a9a4a', rock: '#c8bca0', puddle: '#6a8a8a', glow: null, dust: '#d8ccb0', chunks: ['#b8a888', '#e8dcc0', '#9a8a6a'] },
    names: ['Relic Raider:r', 'Statue Stego:g', 'Glyph Horn:t', 'Temple Guard:a', 'Obelisk Glider:p', 'Idol Snapper:d', 'Ancient Warden:b', 'Forgotten King:x'],
  },
  {
    id: 'haunted', name: 'HAUNTED', title: 'Haunted Hollow', color: '#8a6aff', floor: ['#3a3448', '#2a2436'], hat: 'top', dc: ['#5a4a7a', '#d8d0f0', '#7dff9a'],
    look: { tree: 'dead', trunk: '#2a2236', leaves: ['#2a2236', '#2a2236', '#2a2236'], bush: '#3a3448', rock: '#4a4458', puddle: '#1a1424', glow: '#7a5aff', dust: '#5a5470', chunks: ['#3a3448', '#7a5aff', '#2a2436'] },
    names: ['Ghoul Glider:p', 'Bonerattle:r', 'Lanternhead:t', 'Shadow Skulk:d', 'Phantom Plates:g', 'Grave Gnasher:a', 'Spectral Rex:x', 'Wraith Lord:s'],
  },
  {
    id: 'storm', name: 'STORM', title: 'Stormlands', color: '#5fb8ff', floor: ['#4a5a7a', '#3a4a68'], hat: 'horns', dc: ['#3a5aa8', '#d8e8ff', '#ffe040'],
    look: { tree: 'spire', trunk: '#3a4a68', leaves: ['#4a5a7a', '#3a4a68', '#5a6a8a'], bush: '#4a6a7a', rock: '#3a4458', puddle: '#5a7aa8', glow: '#c8e8ff', dust: '#8a9ab8', chunks: ['#4a5a7a', '#ffe040', '#3a4a68'] },
    names: ['Static Sprinter:r', 'Thunderclap:a', 'Gale Glider:p', 'Rainshell:g', 'Bolt Frill:d', 'Cyclone Crusher:t', 'Tempest Rex:x', 'Storm Sovereign:s'],
  },
  {
    id: 'cloud', name: 'CLOUD', title: 'Cloud Kingdom', color: '#bfe0ff', floor: ['#f4f8ff', '#dce8f8'], hat: 'halo', dc: ['#ffffff', '#f0f8ff', '#ffc83a'],
    look: { tree: 'cloud', trunk: '#ffffff', leaves: ['#ffffff', '#f0f6ff', '#e4eeff'], bush: '#ffffff', rock: '#dce8f8', puddle: '#8ac8ff', glow: null, dust: '#ffffff', chunks: ['#ffffff', '#dce8f8', '#bfe0ff'] },
    names: ['Puff Hopper:r', 'Nimbus Plates:g', 'Cumulus Neck:b', 'Halo Horn:t', 'Skyship Glider:p', 'Rainbow Ridge:s', 'Zephyr Rex:x', 'Sky Sultan:h'],
  },
  {
    id: 'candy', name: 'CANDY', title: 'Candy Land', color: '#ff6ad5', floor: ['#ffb8e0', '#ff9ad0'], hat: 'party', dc: ['#ff8ad8', '#fff0fa', '#5fd0ff'],
    look: { tree: 'candy', trunk: '#ffffff', leaves: ['#ff4f8f', '#5fd0ff', '#ffe040'], bush: '#ff9ad0', rock: '#c8a0ff', puddle: '#8a4a2a', glow: null, dust: '#ffd8f0', chunks: ['#ff4f8f', '#5fd0ff', '#ffe040'] },
    names: ['Gumdrop Galloper:r', 'Taffy Trike:t', 'Lollipop Plates:g', 'Sprinkle Snapper:d', 'Cotton Candy Glider:p', 'Fudge Fang:a', 'Bubblegum Rex:x', 'Sugar Sovereign:b'],
  },
  {
    id: 'magma', name: 'MAGMA', title: 'Magma Core', color: '#ff3a1f', floor: ['#3a1a14', '#2a120e'], hat: 'horns', dc: ['#2b1d1f', '#ff9a3d', '#ff4a1a'],
    look: { tree: 'spire', trunk: '#2a120e', leaves: ['#3a1a14', '#2a120e', '#4a2018'], bush: '#3a1a14', rock: '#1a0e0c', puddle: '#ff3a1f', glow: '#ff4a1a', dust: '#5a2a1a', chunks: ['#3a1a14', '#ff6a1f', '#ffb02e'] },
    names: ['Core Crawler:r', 'Molten Mauler:a', 'Inferno Horn:t', 'Slag Stomper:g', 'Blaze Glider:p', 'Furnace Fang:d', 'Forgefire Rex:x', 'Magma Monarch:s'],
  },
  {
    id: 'neon', name: 'NEON', title: 'Neon City', color: '#ff3fae', floor: ['#1a1a3a', '#12122a'], hat: 'shades', dc: ['#2a1a4a', '#3ff0ff', '#ff3fae'],
    look: { tree: 'spire', trunk: '#1a1a3a', leaves: ['#2a2a5a', '#1a1a3a', '#3a2a6a'], bush: '#2a2a5a', rock: '#22224a', puddle: '#ff3fae', glow: '#3ff0ff', dust: '#5a4a8a', chunks: ['#3ff0ff', '#ff3fae', '#1a1a3a'] },
    names: ['Pixel Prowler:r', 'Synth Stego:g', 'Laser Horn:t', 'Glitch Glider:p', 'Arcade Basher:a', 'Hologram Frill:d', 'Cyber Rex:x', 'Neon Kaiser:s'],
  },
  {
    id: 'cosmic', name: 'COSMIC', title: 'Cosmic Rift', color: '#a77bff', floor: ['#2a1a5a', '#1a1040'], hat: 'halo', dc: ['#3a2a8a', '#e4d6ff', '#ffe066'],
    look: { tree: 'crystal', trunk: '#2a1a5a', leaves: ['#a77bff', '#5fd0ff', '#ff7ad9'], bush: '#3a2a7a', rock: '#2a1a5a', puddle: '#5a3aa8', glow: '#ffe066', dust: '#7a6ab8', chunks: ['#a77bff', '#ffe066', '#2a1a5a'] },
    names: ['Comet Chaser:r', 'Meteorback:a', 'Orbit Horn:t', 'Nebula Glider:p', 'Asteroid Plates:g', 'Starlight Sailback:s', 'Supernova Rex:x', 'Galactic Emperor:b'],
  },
  {
    id: 'void', name: 'VOID', title: 'The Void', color: '#6a4fd9', floor: ['#120e1c', '#0a0812'], hat: 'horns', dc: ['#14121f', '#6b4fd9', '#d2a8ff'],
    look: { tree: 'spire', trunk: '#1a1428', leaves: ['#1a1428', '#120e1c', '#241a38'], bush: '#1a1428', rock: '#0e0a16', puddle: '#3a2a6a', glow: '#b37bff', dust: '#3a2a5a', chunks: ['#14121f', '#b37bff', '#6b4fd9'] },
    names: ['Null Nipper:r', 'Rift Stalker:d', 'Abyss Plates:g', 'Hollowwing:p', 'Eclipse Horn:t', 'Dark Matter Maw:a', 'Event Horizon:s', 'Void Devourer:x'],
  },
  {
    id: 'prism', name: 'PRISM', title: 'Prism Peak', color: '#ff7ad9', floor: ['#f4eeff', '#e0d8f8'], hat: 'crown', dc: ['#ffffff', '#fff0fa', '#ff7ad9'],
    look: { tree: 'crystal', trunk: '#e0d8f8', leaves: ['#ff7ad9', '#7fe0ff', '#ffe066'], bush: '#f0e0ff', rock: '#d8d0f0', puddle: '#bfe0ff', glow: '#ff7ad9', dust: '#ffffff', chunks: ['#ff7ad9', '#7fe0ff', '#ffe066'], rainbow: true },
    names: ['Spectrum Sprinter:r', 'Rainbow Ridgeback:g', 'Prism Plates:a', 'Aurora Glider:p', 'Kaleido Frill:d', 'Chroma Crusher:t', 'Radiant Rex:x', 'Celestial Prime:s'],
  },
]

// The three hand-made pools. Their odds are scaled to the zone (x CAL.scale / odds of the commonest).
const LEGACY = {
  mud: [
    { id: 'mud-runner', name: 'Mud Runner', species: 'raptor', odds: 3, c: ['#9a6b45', '#e1c9a2', '#5e3f28'] },
    { id: 'pebble-stego', name: 'Pebble Stego', species: 'stego', odds: 6, c: ['#8d9a5a', '#dfd7a8', '#c46f3f'] },
    { id: 'puddle-trike', name: 'Puddle Trike', species: 'trike', odds: 14, c: ['#6aa0b8', '#e6e0c6', '#f0b050'] },
    { id: 'lanky-lou', name: 'Lanky Lou', species: 'brachio', odds: 35, c: ['#78b85c', '#e6e3b4', '#4f7d3b'] },
    { id: 'clay-knocker', name: 'Clay Knocker', species: 'ankylo', odds: 61, c: ['#c07a4a', '#ead2a8', '#6e4330'], hat: 'bandana' },
    { id: 'dusty-glider', name: 'Dusty Glider', species: 'ptero', odds: 211, c: ['#d59b5b', '#f4e1bd', '#8c4a2e'] },
    { id: 'honker', name: 'Honker', species: 'parasaur', odds: 640, c: ['#5aa3d9', '#f2ead0', '#ff7a3d'], hat: 'party' },
    { id: 'frill-flicker', name: 'Frill Flicker', species: 'dilo', odds: 1190, c: ['#7ccf5a', '#f6efc8', '#ff4f6a'] },
    { id: 'boss-chomper', name: 'Boss Chomper', species: 'rex', odds: 4800, c: ['#4f8f3c', '#e8dca8', '#2e5a26'], hat: 'crown', size: 1.15 },
    { id: 'moonclaw', name: 'Moonclaw', species: 'raptor', odds: 12000, c: ['#3c4a8f', '#c9d4ff', '#9ad0ff'], hat: 'halo', glow: '#8fb4ff', size: 1.1 },
    { id: 'disco-sailback', name: 'Disco Sailback', species: 'spino', odds: 45000, c: ['#2f54d9', '#e9ecf7', '#ff3fae'], hat: 'shades', glow: '#5ff7ff', size: 1.25 },
  ],
  swamp: [
    { id: 'lily-hopper', name: 'Lily Hopper', species: 'raptor', odds: 4, c: ['#5c9a4a', '#dbe7b0', '#e86a9c'] },
    { id: 'mossback', name: 'Mossback', species: 'stego', odds: 9, c: ['#5f7a3a', '#c9cf98', '#8cc63f'] },
    { id: 'lilypad-trike', name: 'Lilypad Trike', species: 'trike', odds: 28, c: ['#3f8f7a', '#dfe9c0', '#ff9ec7'], hat: 'flower' },
    { id: 'reed-neck', name: 'Reed Neck', species: 'brachio', odds: 90, c: ['#7f9a52', '#ecebc2', '#4a6a2e'] },
    { id: 'bog-basher', name: 'Bog Basher', species: 'ankylo', odds: 330, c: ['#4d6b55', '#c8d3b0', '#2f3f33'] },
    { id: 'fogwing', name: 'Fogwing', species: 'ptero', odds: 950, c: ['#9fb4c4', '#eef3f6', '#5f7f99'] },
    { id: 'toxic-frill', name: 'Toxic Frill', species: 'dilo', odds: 2600, c: ['#9be33a', '#f1ffc8', '#b03cff'], glow: '#b8ff5a' },
    { id: 'swamp-monarch', name: 'Swamp Monarch', species: 'rex', odds: 9500, c: ['#2f6b4f', '#d8e6b8', '#ffcf3f'], hat: 'crown', size: 1.15 },
    { id: 'lotus-sailback', name: 'Lotus Sailback', species: 'spino', odds: 30000, c: ['#e66fa6', '#fff0f6', '#7fe0a0'], hat: 'flower', glow: '#ffb0d6', size: 1.2 },
    { id: 'bayou-titan', name: 'Bayou Titan', species: 'brachio', odds: 120000, c: ['#1f8f7f', '#cff7ec', '#7dffcf'], hat: 'crown', glow: '#5fffe0', size: 1.3 },
  ],
  tar: [
    { id: 'tar-dasher', name: 'Tar Dasher', species: 'raptor', odds: 6, c: ['#3c3440', '#8f8796', '#ff7a2e'] },
    { id: 'obsidian-plates', name: 'Obsidian Plates', species: 'stego', odds: 15, c: ['#2a2733', '#77708a', '#7b5cff'] },
    { id: 'magma-horn', name: 'Magma Horn', species: 'trike', odds: 55, c: ['#5a2f2a', '#c7a08a', '#ff6a1f'] },
    { id: 'smokestack', name: 'Smokestack', species: 'brachio', odds: 220, c: ['#59565e', '#bdb8c4', '#2c2a30'], hat: 'top' },
    { id: 'cinder-club', name: 'Cinder Club', species: 'ankylo', odds: 780, c: ['#3e3033', '#a8857a', '#ff8a3a'] },
    { id: 'ash-wing', name: 'Ash Wing', species: 'ptero', odds: 2400, c: ['#6e6a72', '#d8d3dc', '#ff4f2e'], glow: '#ff9a5a' },
    { id: 'volcano-honker', name: 'Volcano Honker', species: 'parasaur', odds: 7000, c: ['#8f2f22', '#ffcfa0', '#ffb02e'], hat: 'horns' },
    { id: 'lava-rex', name: 'Lava Rex', species: 'rex', odds: 16000, c: ['#2b1d1f', '#ff9a3d', '#ff4a1a'], hat: 'horns', glow: '#ff6a2a', size: 1.2 },
    { id: 'molten-sailback', name: 'Molten Sailback', species: 'spino', odds: 60000, c: ['#3a1f2a', '#ffd27a', '#ff3d1f'], hat: 'crown', glow: '#ff8a3a', size: 1.3 },
    { id: 'void-emperor', name: 'Void Emperor', species: 'rex', odds: 300000, c: ['#14121f', '#6b4fd9', '#d2a8ff'], hat: 'halo', glow: '#a77bff', size: 1.4 },
  ],
}

// --- Colour helpers (hex <-> hsl), for per-slot dino tints -----------------------------
function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360
  s = Math.min(1, Math.max(0, s))
  l = Math.min(0.95, Math.max(0.06, l))
  const k = (n) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))))
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')
}
const shift = (hex, dh, ds = 0, dl = 0) => {
  const [h, s, l] = hexToHsl(hex)
  return hslToHex(h + dh, s + ds, l + dl)
}

// Round odds to 2-3 significant digits so they read well ("1 in 48,000").
function niceOdds(x) {
  if (x < 20) return Math.max(2, Math.round(x))
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 1)
  return Math.round(x / p) * p
}

// --- Builders ----------------------------------------------------------------------------
export function buildZones(cal = CAL) {
  const zones = []
  const dinos = {}
  THEMES.forEach((t, n) => {
    const from = n * ZONE_LEN
    const scale = cal.scale[n]
    const mid = (1 + 0.045 * (from + ZONE_LEN / 2)) * TIER_LUCK[1]
    const cash = +Math.pow(ECON.cashGrowth, n).toPrecision(3)
    zones.push({
      id: t.id, name: t.name, title: t.title, color: t.color, floor: t.floor, look: t.look,
      index: n, from, to: from + ZONE_LEN, tiers: [from, from + ZONE_LEN / 3, from + (2 * ZONE_LEN) / 3], tierLuck: TIER_LUCK,
      power: cal.power[n], cash, scale,
      // Eggs hatch with the zone's mid luck (no throw needed), priced from a typical income there.
      egg: { luck: Math.round(ECON.eggLuck * mid * 10) / 10, price: eggPrice(scale, cash) },
    })
    if (LEGACY[t.id]) {
      const k = n === 0 ? 1 : scale / LEGACY[t.id][0].odds
      dinos[t.id] = LEGACY[t.id].map((d) => {
        const odds = n === 0 ? d.odds : niceOdds(d.odds * k)
        return { ...d, odds, rarity: slotRarity(odds / scale) }
      })
      return
    }
    dinos[t.id] = t.names.map((entry, k) => {
      const [name, code] = entry.split(':')
      const [body, belly, accent] = t.dc
      const dh = (k - 3.5) * 9
      const d = {
        id: `${t.id}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name,
        species: SP[code] ?? 'raptor',
        odds: niceOdds(ECON.slotOdds[k] * scale),
        rarity: k, // index into RARITIES: slot 0 common ... slot 7 secret
        c: [shift(body, dh, 0, (k % 2 ? -0.05 : 0.03)), belly, shift(accent, -dh * 0.6, 0.05)],
      }
      if (k >= 4) d.hat = k === 7 ? (t.hat === 'crown' ? 'halo' : 'crown') : k === 6 ? t.hat ?? 'horns' : k === 5 ? t.hat ?? 'bandana' : 'none'
      if (k === 4) delete d.hat
      if (k >= 6) d.glow = k === 7 ? t.look.glow ?? t.color : t.color
      if (k >= 6) d.size = k === 7 ? 1.3 : 1.15
      return d
    })
  })
  return { zones, dinos }
}

// Rarity index (RARITIES order) of odds relative to its zone's scale: the slot it is nearest to.
function slotRarity(rel) {
  const so = ECON.slotOdds
  let k = 0
  while (k < so.length - 1 && rel >= Math.sqrt(so[k] * so[k + 1])) k++
  return k
}

// Cash per second of a dino with these odds in a zone with this cash multiplier.
export const incomeFor = (odds, cash) => Math.max(1, Math.round(Math.pow(odds, ECON.incomeExp) * ECON.incomePerOdds * cash))

// An egg costs ECON.eggSecs of a typical plot in its zone (5 dinos around the 2nd slot).
function eggPrice(scale, cash) {
  const typical = 5 * incomeFor(ECON.slotOdds[2] * scale, cash)
  const p = typical * ECON.eggSecs
  const mag = Math.pow(10, Math.floor(Math.log10(p)) - 1)
  return Math.max(500, Math.round(p / mag) * mag)
}

// Distance (m) a perfect throw with this power reaches, before stop quality and jitter.
// Inside a zone it is linear in power between that zone's start and the next one's.
export function distForPower(p, cal = CAL) {
  const pw = cal.power
  if (p <= pw[1]) return ZONE_LEN * Math.sqrt(Math.max(0, p) / pw[1])
  for (let n = 1; n < pw.length - 1; n++) {
    if (p < pw[n + 1]) return ZONE_LEN * (n + (p - pw[n]) / (pw[n + 1] - pw[n]))
  }
  return ZONE_LEN * (pw.length - 1)
}

export const { zones: ZONES, dinos: DINOS } = buildZones()
export const CANYON_LENGTH = ZONE_LEN * THEMES.length
