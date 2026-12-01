// The gallery: every enemy, the mini-bosses and the player's ship, with what they do. The game shows
// each one live (Game.setDemo), so what you see is exactly how they behave in a run.
import type { BossKind, DemoKind, EnemyKind, LevelDef } from "./game";
import { BOSS_RESIST, RESIST, resistStats } from "./resist";

export interface GalleryEntry {
  kind: DemoKind;
  name: string;
  color: string;
  /** Short facts: points, toughness, where it shows up. */
  stats: [string, string][];
  /** What it does. */
  abilities: string[];
}

export const GALLERY: GalleryEntry[] = [
  {
    kind: "ship", name: "Your Ship", color: "#bff8ff",
    stats: [["Hulls", "Falcon 100, Dart 70 (fast), Bulwark 150 (slow)"], ["Lives", "Easy 5, Normal 3, Hard 2"], ["Set-up", "hull and colour in the HANGAR"]],
    abilities: [
      "Moves freely in all directions (WASD or arrows); the primary weapons fire by themselves whenever an enemy is on screen",
      "Every run starts with the pulse gun. Destroyed enemies drop coins (tougher ones more); fly close and they come to you",
      "SHOP (P pauses): spend this run's coins on weapons and add-ons, then their own stackable upgrades; also armor, shields, repairs and lives. Purchases last for the run",
      "HANGAR: pick the hull and colour (free) before a run",
      "Weapon level 1-5 powers every weapon; the pulse gun gets more guns, fanning out from 3",
      "PRECISE (Shift, keyboard): less than half speed, for threading between shots",
      "SHIELD: takes the next 4 hits instead of the hull (blue ring). A shot takes 10 hull, ramming 30",
      "Small hit circle for bullets (the cockpit), a wider one for ramming",
      "Losing the hull costs a life and one weapon level, then 2.5 s of safety",
      "Bonuses every 4,000 points, in a fixed order: +1 weapon level, shield, faster fire (+18%, up to x2), +25% damage, repair (+60 hull), +1 life",
      "SECONDARY on Space, when its cooldown is ready",
      "Tunnels: steer left/right round the tube; no braking",
    ],
  },
  {
    kind: "weapons", name: "Ship Weapons", color: "#ffaa33",
    stats: [["Primary", "up to 2, fire by themselves at enemies"], ["Secondary", "1, on Space, then a cooldown"], ["Add-ons", "up to 2, work by themselves"], ["Get them", "in the shop (P) with coins"], ["Upgrades", "per weapon, stackable, in the shop"], ["Level", "1-5 from bonuses; powers them all"]],
    abilities: [
      "PRIMARY PULSE GUN: fast straight shots; more guns per level, fanning out from 3",
      "PRIMARY LASER: a continuous beam that burns the first thing in its way; wider and hotter per level",
      "PRIMARY CHAIN LASER: a bolt to an enemy in a narrow cone ahead (20°, wider and longer with range upgrades) that jumps on: 1 jump at level 1, 2 at levels 2-3, 3 at levels 4-5, longer jumps per level; each jump does 25% less damage",
      "SECONDARY LAVA CANNON (2.2 s cooldown): a heavy lava ball that bursts over an area and leaves a burning pool",
      "SECONDARY SHOCKWAVE (2.6 s cooldown): a half ring rolls out ahead and hits everything it reaches once; full damage close by, a quarter at the edge",
      "ADD-ON HOMING MISSILES: every 1.4 s, whenever there is something to hit, a volley fans out and steers to targets; one missile per level",
      "ADD-ON SHIELD REGEN: a shield hit every 12 s, up to 2.  WINGMAN: a small drone at your side fires with you.  REPAIR DRONE: mends the hull after 3 s without a hit",
      "With two primaries each does 70% of its damage",
      "SHOP UPGRADES per weapon, stackable: pulse +guns / damage / fire rate / wider fan / pierce; laser damage / width / pierce; chain +jumps / range / damage / less falloff / rate; lava damage / blast / pool / cooldown / side balls; shockwave damage / range / wider arc (to a full ring) / cooldown; missiles +missiles / damage / reload / blast; wingman +1 drone / damage / rate",
      "Faster fire shortens the cooldowns too. Shielded mini-boss parts take no damage; missiles and the chain laser skip them",
    ],
  },
  {
    kind: "drone", name: "Drone", color: "#ff3030",
    stats: [["Points", "50"], ["Toughness", "3"], ["Comes", "in lines of 4 to 6"]],
    abilities: ["Weaves side to side on its way down", "Fires single pink shots aimed at you", "The first enemy in most levels"],
  },
  {
    kind: "rock", name: "Rock", color: "#9966ff",
    stats: [["Points", "40"], ["Toughness", "6"], ["Comes", "in showers of 5 to 7"]],
    abilities: ["Drifts slowly down at an angle", "No weapon, but ramming one hurts", "Doesn't get tougher with danger level"],
  },
  {
    kind: "splitter", name: "Splitter", color: "#bfff33",
    stats: [["Points", "120 (+30 per fragment)"], ["Toughness", "10 (fragments 3)"], ["Comes", "in pairs or threes"]],
    abilities: ["Hovers and sways before moving on", "Fires single aimed shots", "Breaks into 3 fragments that fan out downwards: get them too for the wave bonus"],
  },
  {
    kind: "fighter", name: "Fighter", color: "#33ff66",
    stats: [["Points", "200"], ["Toughness", "8"], ["Comes", "from both sides"]],
    abilities: ["Sweeps in from the side of the screen", "Fires quick bursts of 3 aimed shots", "Dives away after about 5 seconds"],
  },
  {
    kind: "burster", name: "Burster", color: "#ff7390",
    stats: [["Points", "250"], ["Toughness", "12"], ["Comes", "in groups of 3"]],
    abilities: ["Sways in wide arcs", "Fires rapid bursts of 5 aimed shots", "Tough: needs focused fire"],
  },
  {
    kind: "blinker", name: "Blinker", color: "#99ffff",
    stats: [["Points", "300"], ["Toughness", "9"], ["Comes", "in pairs"]],
    abilities: ["Teleports every 2-3 seconds: it flickers first and sparks mark where it will appear", "Fires a 3-shot spread at you right after each jump", "Until the first boss is beaten it jumps only a short way, about every 3.5 s, and fires a single shot"],
  },
  {
    kind: "cog", name: "Giant Cog", color: "#ffa020",
    stats: [["Points", "1,500"], ["Toughness", "70"], ["Comes", "alone, at most every 25 s"]],
    abilities: ["A huge spinning gear that hovers for about 20 seconds", "Fires rings of 10 slow shots that turn with it", "Ramming it costs 40 hull, and it doesn't break"],
  },
  {
    kind: "prism", name: "Prism", color: "#66e0ff",
    stats: [["Points", "280"], ["Toughness", "14"], ["Comes", "in pairs - Crystal Caverns"]],
    abilities: ["Hovers and sways", "Fires three shots 120 degrees apart, the set turning each time", "Its crystal bends laser beams away"],
  },
  {
    kind: "comet", name: "Comet", color: "#ffdd88",
    stats: [["Points", "90"], ["Toughness", "5"], ["Comes", "in streams of 4 to 6 - Deep Space"]],
    abilities: ["Streaks across the screen at an angle, fast", "No weapon, but ramming one hurts", "Too fast for missiles to catch well"],
  },
  {
    kind: "gunship", name: "Gunship", color: "#ff3366",
    stats: [["Points", "350"], ["Toughness", "22"], ["Comes", "one or two, from the sides - Neon City"]],
    abilities: ["Flies in from the side and strafes along the top", "Drops rows of three bombs straight down: stay out from under it", "Armoured against pulse shots"],
  },
  {
    kind: "jelly", name: "Jelly", color: "#ff77dd",
    stats: [["Points", "200"], ["Toughness", "12"], ["Comes", "in groups of 3 - Abyss Ocean"]],
    abilities: ["Drifts slowly down, pulsing", "Every few seconds a ring of 8 slow shots all round", "Soaks up shockwaves; salt water carries lightning"],
  },
  {
    kind: "worm", name: "Sand Worm", color: "#ffaa33",
    stats: [["Points", "200 head, 60 per segment"], ["Toughness", "10 head, 6 per segment"], ["Comes", "7 to 9 segments - Pyramid Dunes"]],
    abilities: ["Snakes down the screen, each segment following the one ahead", "Only the front segment shoots: take it out and the next one takes over", "Shrugs off lava"],
  },
  {
    kind: "zapper", name: "Zapper", color: "#ffff66",
    stats: [["Points", "220"], ["Toughness", "9"], ["Comes", "in pairs - Storm Front"]],
    abilities: ["Zigzags quickly from side to side", "Fires a bolt: five fast shots in a line straight down", "Made of lightning: chain lasers don't hurt it at all"],
  },
  {
    kind: "orbiter", name: "Orbiter", color: "#66ff66",
    stats: [["Points", "400 core, 60 per node"], ["Toughness", "26 core, 8 per node"], ["Comes", "a core with 3 nodes - Rave Reactor"]],
    abilities: ["Three nodes circle the core and catch your shots", "The core fires 3-shot spreads at you", "Destroy the core and the nodes drift away"],
  },
  {
    kind: "turtlet", name: "Tiny Turtle", color: "#ff5fa8",
    stats: [["Points", "40"], ["Toughness", "3"], ["Comes", "from the Giant Turtle, two at a time"]],
    abilities: ["Swims after you for about 7 seconds, then swims off", "Rams you: 12 hull each", "Small and quick: sweep them up with shockwaves or lightning"],
  },
  {
    kind: "squid", name: "Squid", color: "#c070ff",
    stats: [["Points", "50"], ["Toughness", "4"], ["Comes", "from the Kraken, in pairs"]],
    abilities: ["Jets toward you in bursts, glides, then jets again", "Rams you: 12 hull", "Weak to lightning; lava barely warms it"],
  },
  {
    kind: "interceptor", name: "Interceptor", color: "#5fd0ff",
    stats: [["Points", "70"], ["Toughness", "5"], ["Comes", "launched from the Mothership's hangars"]],
    abilities: ["Circles above you for about 9 seconds, firing, then climbs away", "Too agile for missiles to catch well"],
  },
  {
    kind: "wasp", name: "Wasp", color: "#ffc23a",
    stats: [["Points", "60"], ["Toughness", "4"], ["Comes", "from the Hive Queen - and hatching from her eggs"]],
    abilities: ["Circles round you, then dives straight at where you were - step aside", "Rams you: 12 hull", "Weak to shockwaves and lava"],
  },
  {
    kind: "fortress", name: "Boss: Fortress", color: "#8899ff",
    stats: [["Sections", "gun deck, generators, core"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "line up with the gap in the turning armour, then fire"]],
    abilities: [
      "Three big sections, opened one at a time: the others are shielded (blue ring, dimmed) and stop your shots; yellow markers show what to shoot, and the damage pops up in numbers", "One attack at a time: a warning (its name, a flashing section, red guide lines for lasers), the attack, then a short rest to hit back", "While a boss is here no new enemies come and the run holds still. It never leaves: after 2 minutes it gets ENRAGED (red, +30% damage and quicker attacks), and again every 45 s",
      "ANCHORED: it never moves, but armour turns round each open part - only shots fired while the gap faces you get through (ARMOUR means blocked)",
      "GUN DECK: aimed volleys, sweeping fans.  It calls in drones (REINFORCEMENTS)",
      "GENERATORS (two): homing missiles (shoot them down), rings with a gap, volleys",
      "CORE: laser grid (find the free lane), a slow spiral, missiles",
    ],
  },
  {
    kind: "dreadnought", name: "Boss: Dreadnought", color: "#ff66cc",
    stats: [["Sections", "bow guns, broadsides, reactor"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "hit it while it crosses; never sit under it"]],
    abilities: [
      "Three big sections, opened one at a time: the others are shielded (blue ring, dimmed) and stop your shots; yellow markers show what to shoot, and the damage pops up in numbers", "One attack at a time: a warning (its name, a flashing section, red guide lines for lasers), the attack, then a short rest to hit back", "While a boss is here no new enemies come and the run holds still. It never leaves: after 2 minutes it gets ENRAGED (red, +30% damage and quicker attacks), and again every 45 s",
      "MAKES PASSES: it crosses the screen from side to side, leaves, and comes back the other way; it only attacks while on screen",
      "BOW GUNS: broadsides (shells straight down as it passes), mines that burst into rings",
      "BROADSIDES (two): broadsides, fighters (REINFORCEMENTS), laser sweeps that follow you, mines",
      "REACTOR: broadsides, it rams you (sidestep the lunge), missiles, laser sweeps",
    ],
  },
  {
    kind: "warden", name: "Boss: Warden", color: "#55ffdd",
    stats: [["Sections", "pylons, crown, eye"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "follow the spinning parts; wait for the eye to open"]],
    abilities: [
      "Three big sections, opened one at a time: the others are shielded (blue ring, dimmed) and stop your shots; yellow markers show what to shoot, and the damage pops up in numbers", "One attack at a time: a warning (its name, a flashing section, red guide lines for lasers), the attack, then a short rest to hit back", "While a boss is here no new enemies come and the run holds still. It never leaves: after 2 minutes it gets ENRAGED (red, +30% damage and quicker attacks), and again every 45 s",
      "SPINS: its ring turns all the time (faster in the second section), carrying the pylons and crown round the eye",
      "PYLONS (two): rings with a gap, mines.  CROWN and EYE call in blinkers (REINFORCEMENTS)",
      "CROWN (two): laser grids, volleys, rings",
      "EYE: blinks - shut (and safe) for 2 s in every 5.5; laser sweeps, homing missiles, spiral, laser grids",
    ],
  },
  {
    kind: "kraken", name: "Boss: Kraken", color: "#b070ff",
    stats: [["Sections", "tentacle tips, eyes, beak"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "when a tentacle rises, move - it lashes at where you were"], ["Where", "Abyss Ocean, Rave Reactor"]],
    abilities: [
      "Three sections, opened one at a time (the others are shielded); yellow markers show what to shoot, numbers show the damage", "It never leaves: after 2 minutes it gets ENRAGED (red, harder hits, quicker attacks), and again every 45 s",
      "A sea monster: six tentacles sway under it; the tips are its first section and move with them",
      "TENTACLE SLAMS: a tentacle rises, then lashes out to where you were - its end hurts",
      "TENTACLE SWEEP: a red band lights up over the bottom of the screen, then a tentacle sweeps through it (twice from the second section) - fly up out of the band",
      "INK: blobs that burst into rings.  SQUIDS: jetting minions",
      "TIPS: slams, squids, ink.  EYES: ink, slams, squids, rings.  BEAK: slams, spiral, squids, ink",
    ],
  },
  {
    kind: "mothership", name: "Boss: Mothership", color: "#5fd0ff",
    stats: [["Sections", "hangars, turrets, main cannon"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "keep moving: the turrets lead you, the cannon sweeps"], ["Where", "Deep Space, Neon City, Rave Reactor"]],
    abilities: [
      "Three sections, opened one at a time (the others are shielded); yellow markers show what to shoot, numbers show the damage", "It never leaves: after 2 minutes it gets ENRAGED (red, harder hits, quicker attacks), and again every 45 s",
      "A carrier: it glides slowly; its four turrets turn to track you all the time",
      "INTERCEPTORS: launched from the hangars, they circle above you and fire",
      "MAIN CANNON: a huge beam that follows you slowly - keep moving round it",
      "HANGARS: interceptors, turrets, volleys.  TURRETS: turrets, interceptors, cannon.  MAIN CANNON: cannon, turrets, interceptors",
    ],
  },
  {
    kind: "hive", name: "Boss: Hive Queen", color: "#ffc23a",
    stats: [["Sections", "wings, head, egg sac"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "lean against the wind; shoot the eggs before they hatch"], ["Where", "Circuit Board, Pyramid Dunes, Storm Front, Rave Reactor"]],
    abilities: [
      "Three sections, opened one at a time (the others are shielded); yellow markers show what to shoot, numbers show the damage", "It never leaves: after 2 minutes it gets ENRAGED (red, harder hits, quicker attacks), and again every 45 s",
      "An insect queen: it darts from spot to spot, wings buzzing",
      "WING GUST: the wind blows your ship sideways - steer against it",
      "ACID RAIN: globs lobbed up that arc and fall around you.  EGGS: they hatch into wasps.  WASP SWARM: wasps circle you, then dive",
      "WINGS: gusts, acid, wasps.  HEAD: acid, gusts, wasps, eggs.  EGG SAC: eggs, wasps, acid, gusts",
    ],
  },
  {
    kind: "turtle", name: "Boss: Giant Turtle", color: "#ff5fa8",
    stats: [["Sections", "back feet, front feet, shell"], ["Points", "2,000 / 2,000 / 6,000"], ["Tactic", "dodge sideways from the fists; sweep up the babies"], ["Where", "Sunny Synth, Abyss Ocean, Pyramid Dunes"]],
    abilities: [
      "Three sections, opened one at a time: the others are shielded (blue ring, dimmed) and stop your shots; yellow markers show what to shoot, and the damage pops up in numbers", "One attack at a time with a warning first, then a short rest to hit back", "Its hard shell shrugs off shockwaves and some pulse damage; lava cracks it",
      "PUNCHES: the front feet flash, then shoot out at where you are, hold, and pull back - move!",
      "BABY TURTLES: tiny turtles hatch from under the shell in pairs and swim after you",
      "HIDING: now and then it pulls its head and feet into its shell (it glows blue) and is invincible for about 3 seconds - save your shots and dodge",
      "BACK FEET: baby turtles, punches, hiding, volleys.  FRONT FEET: punches, baby turtles, hiding, fans.  SHELL: baby turtles, spiral, hiding, rings",
    ],
  },
];

// Each enemy and mini-boss lists what it is protected against and weak to (from resist.ts).
for (const g of GALLERY) {
  const r = RESIST[g.kind as EnemyKind] ?? BOSS_RESIST[g.kind as BossKind];
  if (r) g.stats.push(...resistStats(r));
}

/** The stage the gallery is shown on: no waves, tunnels or bosses of its own. */
export const GALLERY_LEVEL: LevelDef = {
  id: "gallery", name: "Gallery", group: "", theme: "Circuit", music: "Menu", seed: 9, speed: 20, finish: 1e9, startDifficulty: 0,
  tiers: [["drone"]], tunnels: [], bosses: [],
};

export const GALLERY_NOTE = "Enemies come in levels 1-5 (gold rings round them show the level): each level has 30% more health, hits 20% harder and is worth more. Every enemy is worth 20% more and gets tougher each danger level and as your ship gets stronger. Destroy a whole wave for a bonus.";
