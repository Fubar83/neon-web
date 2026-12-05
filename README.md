# NEON (browser)

The neon shooter running in a browser, front-end only: TypeScript, Three.js and Web Audio.
Like the Unreal version, nothing is loaded: every shape is generated neon line art, the music is
synthesized live, and the sound effects are made from oscillators and noise.

**Play it:** https://fubar83.github.io/neon-web/ (built and published by GitHub Actions on every push to main).

## Run

```
npm install
npm run dev        # http://localhost:5173
npm run build      # static files in dist/ (host anywhere)
```

## Play

- Level select: Up/Down choose, Left/Right difficulty (Easy / Normal / Hard), Enter start.
- In a level: WASD or arrows move; the primary weapons fire by themselves whenever an enemy is on screen; holding J / Z charges a super shot (the guns pause while you charge; a ring at the nose fills in 1.5 s) and letting go fires one heavy bolt straight ahead worth 50% more than the guns would have dealt in that time, all in one target, and the pulse gun, laser and wingmen lean toward the nearest enemy within about 10 degrees ahead (aim assist); Space fires the secondary; Shift slows you for precise dodging (not in tunnels); P pauses and opens the shop; M music on/off, H hit circles, Esc leaves the run (it asks first).
- A gamepad works too (left stick; hold the right trigger / A to charge the super shot).

## On a phone or tablet

Play sideways (landscape), with two thumbs.

- **Left thumb, steering**: touch anywhere on the left half and drag; a stick appears under your thumb. In tunnels it steers you round the tube.
- **Right thumb, FIRE and SPECIAL**: the primary weapons fire by themselves at enemies; hold FIRE (bottom right) to charge a super shot - its ring fills - and let go to fire it. SPECIAL, up and to its left, is the secondary weapon (its ring fills as the cooldown runs).
- SHOP (pause) and full screen are small buttons on the right.
- Menus, the hangar, the gallery and the shop are tapped; BACK, NEXT, RESUME and MENU buttons stand in for the keys.
- On a computer, add `?touch` to the address to try the touch controls.

**Full screen**: the FULL SCREEN button (menu, pause, gallery, hangar; the small ⛶ button while playing on a phone) or F on a keyboard. Tapping a level on a phone goes full screen by itself. iPhones don't allow it for web pages: there use Share, then Add to Home Screen, and start NEON from the home screen (it then runs full screen and sideways; Android can install it the same way).

## How a run works

- Each level is a run of about ten minutes to a finish line. Your result is your **score**; your best score per level and difficulty is saved and shown in the menu.
- **The run is the same for everyone**: waves, bonuses, tunnels and bosses all come from the level's seed and the distance flown, never from luck or from what you did. (Different difficulties are different runs.)
- **Harder every minute** (a minute's worth of distance): more waves, tougher and faster-shooting enemies (enemy health also grows 25% per minute, bosses 15%, to keep up with your upgrades), bigger groups, two groups at once later on, and a new enemy kind each minute.
- **A gentle start**: the first 3 minutes ease in (half as much on Hard): at first a third fewer waves, smaller drone lines, enemies shooting about half as often with slower shots, 25% softer, and 35% less damage to you, fading to normal by minute 3.
- **Points**: simple enemies are worth little, tough ones more (and everything more each danger level). Destroy every enemy of a wave (splitter fragments too) for a WAVE CLEARED bonus of half its value; let one escape and it is gone. Boss sections, cleared tunnels and the finish line (plus 5,000 per life left) score too.
- **Bonuses**: every 4,000 points you are given the next upgrade in a fixed order, the same in every level (+1 gun, shield, faster fire, +25% damage, repair, +1 gun, faster fire, +1 life, ...). The top bar shows which one is next. They are earned by fighting, not by flying past enemies.
- **Tunnels** are mandatory, about one every 2.5 minutes, each harder than the last. A crash costs a life (you come back outside); the tunnel counts in full either way, so runs stay in step. The tube has solid walls you can't see through, covered in many thin, dim neon lines in its own colours and pattern, and few, gentle bends so you see far ahead. Obstacles stand out: thick red-hot blocks with a white-hot rim, brighter the closer they are, in twelve shapes (single blocks, pairs, ring gates, slaloms, three-blade gates, spirals, rows of pillars, half walls, crosses, double gates, two-gap rings, staggered pillars), in short groups that sometimes alternate two shapes, more kinds as a tunnel goes on, mixed differently in every tunnel of a run (each run's tunnels are the same every time, so scores compare); and a **gap radar** ring around the view shows the blocks coming up (red, brighter as they get close) and your ship (cyan dot), so you can line up with the gap early. Tunnel speed builds up to a top speed, and there's no braking.
- **Bosses** (three per level, each level in its own order): Fortress, Dreadnought and Warden. Each has three big sections opened one at a time (the others are shielded and stop your shots), each with its own weapons: aimed volleys, sweeping fans, rings with a gap, slow spirals, homing missiles (shoot them down), mines that burst into rings, laser grids (find the free lane), laser sweeps that follow you, and the Dreadnought's ram. One attack at a time: a warning first (its name, the section flashing, red guide lines for lasers), then the attack, then a short rest to hit back. Destroying a section changes the boss's movement and weapons. While a boss is here no new enemies come and the run holds still (the distance doesn't count on). Bosses never leave and stay on screen: after 2 minutes a boss gets ENRAGED (red, +30% damage, quicker attacks), and again every 45 s, up to 4 times.

## Levels

- Sunny Synth (for kids): gentler, endless lives, 10,000 m.
- Clockwork Foundry, Circuit Board, Synthwave Sunset, Crystal Caverns, Deep Space, Neon City, Abyss Ocean, Pyramid Dunes, Storm Front, Rave Reactor: 16,000 m each, each harder from the start than the one before, each with its own neon world (all built in code) and song. Levels differ in more than looks: each has its own flight patterns for the enemies (zigzag, dive at you, loops, spirals, stop-and-go, sweeps across, hover orbits and strafes) and drone formation (column, V, wall, pincer), and levels 4-10 each have a signature enemy (prism, comet, gunship, jelly, sand worm, zapper, orbiter with shield nodes). Each world also has its own background tint, glow, scroll speed and a live effect (circuit scan line, crystal colour cycling, drifting space, flickering city signs, swaying ocean, desert heat shimmer, storm lightning flashes, pulsing reactor).

## Coins, shop and hangar

Every run starts equal: your hull and colour, and the pulse gun. Destroyed enemies drop coins (drone 5 ... cog 100, boss parts 40-200; a cleared wave 10 more; a cleared tunnel 50 per tunnel). They drift down slowly and last about 16 seconds (blinking near the end); fly within reach and they come to you.

**Away pause**: switching to another window or tab, locking the phone, or 30 seconds without input in a run freezes the game and stops all sound until a key or tap.

**Difficulty and length**: Easy, Normal and Hard play the same level: the same enemy waves in the same order (the sequence follows the wave count, not time), the same tunnels and mini-bosses in the same order. A whole run, boss fights included, takes about 7, 10 or 13 minutes: the flying part is about 5, 6 and 6.5 minutes (the course is stretched to fit, tunnels and bosses at the same points) and the boss fights make up the rest. Each step up: tougher enemies (Easy 80% health, Hard 130% and one enemy level up), longer boss fights (Easy 70% boss health, Hard 120%), somewhat longer tunnels with harder obstacles (Easy 90% length, Hard 120%) and more damage taken; Easy has 5 lives, Hard 2.

**Enemy levels**: every enemy has a level from 1 to 5, rising with the time flown (and higher from the start on harder levels), and now and then a whole wave comes a level up. Each level adds 30% health and 20% damage (shots and ramming) and is worth 25% more points and 20% more coins; gold rings round an enemy show its level. Gentle levels stop at 2.

**Tougher enemies, damage types**: enemies and mini-bosses get tougher (and fire a little faster) as your ship gets stronger. The game works out the damage per second your current set-up can deal (weapons on, all their upgrades, weapon level, faster fire, damage; area weapons count the extra targets they reach) and scales enemy health with it, so a fully built ship clears waves about 6x faster than a new one instead of being a walkover; mini-bosses are measured on single-target damage. Shop upgrades start cheap and double in price with each level (60%, 120%, 240%, 480% ... of the listed price), so a bit here and there is cheap and maxing out one thing is expensive. Each enemy kind and mini-boss is protected against some weapons and weak to others (see the gallery; table in `src/resist.ts`): blinkers shrug off lightning, rocks lava, bursters pulse shots, fighters lasers; giant cogs conduct lightning. A grey puff marks a resisted hit, and a message says so the first time.

**Daily challenge**: a new level every day (the same for everyone on the same UTC day), made from the date: its world, music, enemies and their order, flight patterns, drone formation, tunnels, mini-bosses and difficulty (1 to 5 stars: faster, starts more dangerous, tighter tunnels, more bosses). Its best score is kept per day. **Streaks**: finishing the daily challenge on days in a row builds a streak (a day counts until it ends, so today's can still be played). With 7 or more you can spend it, in the menu (or B), on today's bonus for every run until the day ends; then a new streak starts. Each weekday always has the same bonus, for everyone (UTC): Monday shop 25% cheaper, Tuesday +30% coins, Wednesday +20% damage, Thursday start with shield x3, Friday +15% fire rate, Saturday start at weapon level 2, Sunday +1 life - so to get Wednesday's, keep the streak going until a Wednesday. Enemies don't toughen up to match a streak bonus.

**Saved data** (best scores, daily streaks, settings; `src/store.ts`): every value is signed (HMAC-SHA256 over its name and value) with a key made on this device the first time the game runs, kept in IndexedDB as a non-extractable WebCrypto key. Edited values fail their check and are dropped, data copied to another computer doesn't work there (each device has its own key), and a value can't be moved to another name. Data saved before this is taken over once. It stops casual editing and copying; someone running their own code in the page could still get round it (that would need a server).

**Mini-boss fights**: every boss is drawn small enough to take at most half the screen each way (its body; tentacles and punches still reach out), with health to match its size. Yellow markers show the part to shoot, hits splash in its colour and the damage pops up in numbers (orange with ! where it is weak; SHIELDED or ARMOUR when a hit is blocked). Each boss fights its own way: the Fortress is anchored and turns armour round each open part (fire through the gap while it faces you); the Dreadnought makes passes across the screen dropping broadsides; the Warden spins its ring so the parts circle its eye, and the eye blinks shut; the Giant Turtle crawls, punches, hatches babies and hides in its shell. Enemies fly their paths slower early in a run (62-72% speed until the first mini-boss is beaten, then from 78% up to full speed), blinkers warn before each jump (flicker, sparks where they will appear) and until the first boss jump only a short way, less often, firing one shot, and the fastest patterns (comets, dives, stop-and-go, sweeps, zappers) are slower overall. They all move smoothly: a spring follows each one's path, so they ease in, overshoot a little and sway, with layered drifts and bobs, banking into their turns (the turtle waddles).

**Kraken, Mothership, Hive Queen** (mini-bosses with their own minions): the Kraken is a sea monster with six swaying tentacles that rise and lash at where you were and sweep along the bottom of the screen (a red band warns first: fly up out of it), ink blobs that burst, and jetting squids; the Mothership is a carrier whose turrets track you, with a main-cannon beam that follows you and interceptors launched from its hangars; the Hive Queen is an insect that darts about on buzzing wings, blows your ship sideways with wing gusts, rains arcing acid, and lays eggs that hatch into wasps that circle you and dive. The Fortress, Dreadnought and Warden call in drones, fighters and blinkers.

**Giant Turtle** (mini-boss, from a drawing): a round shell with eight spokes, a head, a pointed tail and four round feet. Its front feet throw punches (they flash, then shoot out at where you are on an arm, hold, and pull back), and tiny turtles hatch from under its shell and swim after you. Now and then it pulls its head and feet into its shell (glowing blue) and is invincible for about 3 seconds. Sections: back feet, front feet, shell. It turns up in Sunny Synth, Abyss Ocean (twice) and Pyramid Dunes.

**End of a run**: nothing freezes. Out of lives, the world keeps scrolling and waves keep flying their patterns without you; at the finish the field clears and fireworks go up while you keep flying. After a moment a results panel shows score (and a new best), distance, danger level, time and difficulty: PLAY AGAIN (Enter or R) or MENU (Esc).

**Concept Lab** (menu: CONCEPT LAB): the 105 enemy and 23 mini-boss concepts from `docs/` as playable prototypes, shown like the gallery (families A-K and the bosses). Each is built from shared building blocks in `src/lab.ts` - a shape in a small line language, a way of flying, an attack and special tricks (phasing, a shielded front, reflecting, regenerating, splitting, exploding, healing others, pulling or slowing your ship, jamming your aim, laser fences, echoes, revivals and more) - so the ideas can be tried before any goes into a level. Some twists are simplified. They fly in ways the regular enemies don't: swooping arcs through where you are, figures of eight, stiff marching rows, straight dashes between edge spots, yo-yo drops on a thread, inward spirals, hops, sliding down a wall and cutting across, tethered spinning pairs, spring bounces, fast strafing runs and a hawk that swings over you. Each concept boss moves its own way too: a loop round the screen, snapping scissors, a pendulum, lunges, mirroring you, a wide circle, dives and thread drops at you, wind-blown lurches, sinking off the top (it can't be hit up there - only what is on screen takes damage), a slow advance, a Z of straight lines, stomping toward you, hops, pinball bounces, conducting in four. Family K and bosses 21-23 bring classic arcade-shooter tricks in neon form: a Gift Prism that streaks across and drops an upgrade orb (fly into it), a Neon Choir in formation whose notes break off to dive at you (kill all twelve for a FULL CHORUS bonus), a Siphon whose tractor beam steals your wingman or a weapon level (shoot it down before it leaves to get it back), a Spark Hatchery that lets out sparklings and only takes full damage while its iris is open, a Spite Swarm that fires back as each one dies; the Bastion Core, whose wall plates grow back after 7 s, the Bloom Eye, shielded except when it opens to attack, and the Jackpot Runner, which escapes with the loot after 45 s.

**Gallery**: each enemy flies and fires for a good while before the demo ship shoots it down, and each time it comes back with the next of its flight patterns from the levels (named on screen with where it is used). Fly the ship yourself (arrows / WASD, J fires) to see how enemies react; it cannot be destroyed there. Q / E or the PREV / NEXT buttons switch entries.

**Shop** (P or Tab pauses a run; P, Esc or a tap on the game beside it goes back): spend the run's coins. Purchases last for that run only. LEAVE RUN in the shop ends the run (it asks first).

One row per weapon and add-on: its base price, then its own stackable upgrades, each a little dearer than the last (the shop shows how many of each you have, e.g. 2/5). Owned weapons and add-ons can be switched on and off.

| | Base | Upgrades (max stacks) |
|---|---|---|
| Pulse gun | owned | +1 gun (3), damage +20% (5), fire rate +15% (4), wider fan +4° (3), pierce +1 (2) |
| Laser | 300 | damage +20% (5), wider beam +30% (3), pierce +1 target (2) |
| Chain laser | 500 | +1 jump (3), range +25% and a 6° wider cone (3), damage +20% (5), less falloff (2), fire rate +15% (3) |
| Lava cannon | 200 | damage +25% (5), blast +20% (3), pool +50% (2), cooldown -15% (3), +1 side ball (2) |
| Shockwave | 350 | damage +25% (5), range +20% (3), wider arc +45° (2, two make a full ring), cooldown -15% (3) |
| Homing missiles | 300 | +1 missile (4), damage +25% (5), reload -15% (3), blast (2) |
| Shield regen | 350 | 3 s faster (2), +1 max (2) |
| Wingman | 450 | +1 wingman (1), damage +30% (3), fire rate +20% (2) |
| Repair drone | 450 | faster repair (2) |
| Ship | | armor +25 (150, then 100 more each, 4x), shield +3 (120), repair (80), extra life (600, 900) |

**Hangar** (EXTRAS > HANGAR, before a run, free and saved): hull and colour; the ship flies it live beside the panel.


**The parts**:

- **Hull**: Falcon (100 hull, balanced), Dart (70 hull, 20% faster, smaller to hit), Bulwark (150 hull, 18% slower, bigger to hit).
- **Primary**, up to 2, both fire by themselves whenever an enemy is on screen (with two, each does 70% damage):
  - **Pulse gun**: fast straight shots; more guns per level, fanning out from 3.
  - **Laser**: a continuous beam that burns the first thing in its way.
  - **Chain laser**: a bolt to an enemy in a narrow cone ahead (20°, not too far) that jumps from enemy to enemy: 1 jump at level 1, 2 at levels 2-3, 3 at levels 4-5, reaching further each level; every jump does 25% less damage.
- **Secondary**, 1, on Space, then a cooldown:
  - **Lava cannon** (2.2 s): a heavy lava ball that bursts over an area and leaves a burning pool.
  - **Shockwave** (2.6 s): a half ring that rolls out ahead and hits everything it reaches; close targets take full damage, those at the edge a quarter.
- **Add-ons**, up to 2, work by themselves: homing missiles (every 1.4 s, one per level), shield regen (a shield hit every 12 s, up to 2), wingman (a drone that fires with you), repair drone (mends the hull after 3 s without a hit).
- **Colour** of the ship and its shots.

The weapon level (1-5, raised by bonuses) powers every weapon, and so do the faster-fire and damage bonuses (faster fire also shortens cooldowns). Shielded boss parts take no damage from any of them.


## Gallery

EXTRAS > GALLERY in the menu shows your ship, its weapons, every enemy and all three bosses live, one at a time, with their points, toughness and what they do (LEFT / RIGHT to browse, H for hit circles, ESC back). It uses the real game logic, so they behave exactly as in a run.

## Code

- `src/main.ts`: renderer, bloom, level selector, loop, HUD.
- `src/game.ts`: ship, enemies, shots, waves, effects, level list.
- `src/loadout.ts`, `src/hangar.ts`, `src/shop.ts`, `src/panel.ts`: hulls, colours, prices and weapon upgrades, the shop and hangar rows, and the side panel.
- `src/gallery.ts`: the gallery entries and their descriptions (the live demos are in game.ts).
- `src/world.ts`: the scrolling neon scenery per theme.
- `src/neon.ts`: thick glowing lines and outline shapes.
- `src/music.ts`, `src/audio.ts`: music sequencer, sound effects, reverb. The bass is fat: two detuned oscillators through soft saturation plus a clean sine sub, and a low shelf on the music mix. Each song runs in 8-bar blocks, A B A C A B D B (64 bars, so the two drops differ; each block has eight bars of chords with its own turnaround; B: its own chords, melody, bass line, arp and lead sound; C: a new second half, the lead doubled, busier drums, maybe a bass riff; D: new chords, a melody that does not repeat, other sounds, a bass riff), bass lines that walk into the next chord, with fills, a percussion layer and crashes, and has four versions (calm, cruise, boss, tunnel) that fade into each other: calm in the shop and after a game over, boss in boss fights, tunnel in tunnels, cruise otherwise. All styles are electronic (house, chiptune, synthwave, deep, electro, crystal, space, wobble, bounce, breakbeat, trance, eurodance, techno, future bass, rave, garage) in natural minor, harmonic minor, dorian, major or mixolydian, and most melodies repeat their opening bar on the next chord as a hook. Melody notes off the chord are only short passing notes, so the lead stays in tune with the bass. Styles also differ in drums (four-on-the-floor, garage two-step, trap rolls, techno), bass (gallop, reese, wobble and more), melody density, chord stabs and seventh chords. The menu's RADIO plays every style, six songs each, in any version.
