// The game: a long run to a finish line. Everything the player meets is decided by the level's seed and
// the distance flown (never by luck), so every player gets the same run and can compete on score. It
// gets harder every "minute" of distance: more waves, tougher enemies, new kinds. Points: simple enemies
// little, tough ones more, more again each danger level, a bonus for destroying a whole wave. Every
// 4,000 points the next upgrade in a fixed order. Tunnels are mandatory. Destroyed enemies drop coins,
// spent in the shop (pause) on weapons, add-ons and upgrades for this run; every run starts equal.
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { circle, cog, cross, disposeMaterial, lineMaterial, polygon, polylines, star, wire } from "./neon";
import { sfx } from "./audio";
import { Input, Rng, clamp } from "./util";
import type { Theme } from "./world";
import type { MusicStyle } from "./music";
import { TunnelRun } from "./tunnel";
import { RESIST, BOSS_RESIST, DAMAGE_NAME, type Resist } from "./resist";
import { BOSS_PROTOS, LAB, PROTOS, SPARKLING, shapeLines, type Proto, type ZoneKind } from "./lab";
import { DEFAULT_LOADOUT, DUAL_FACTOR, HULLS, type AddonKind, type HullKind, type Loadout } from "./loadout";

export const HALF_W = 800, HALF_H = 450;

export type EnemyKind = "drone" | "fighter" | "burster" | "splitter" | "blinker" | "cog" | "rock"
  | "prism" | "comet" | "gunship" | "jelly" | "worm" | "zapper" | "orbiter" | "node" | "turtlet" | "squid" | "interceptor" | "wasp"
  /** A concept-lab prototype (its looks and behaviour come from a Proto, see lab.ts). */
  | "proto";
/** Flight patterns a level can give its enemies (see LevelDef.moves): for fliers zigzag, dive (at where you
 *  were), loop, spiral, stagger (stop and go), sweep (across from the side); for hoverers orbit and strafe. */
export type Move = "default" | "zigzag" | "dive" | "loop" | "spiral" | "stagger" | "sweep" | "orbit" | "strafe";
/** How a level brings in drones: a column (default), a V, a wall across, or from both sides at once. */
export type Formation = "column" | "v" | "wall" | "pincer";

export interface LevelDef {
  id: string; name: string; group: string; theme: Theme; music: MusicStyle; seed: number;
  /** Metres per second outside tunnels, and the finish line (m). */
  speed: number; finish: number;
  /** Starting difficulty; it rises by 0.11 every minute's worth of distance. */
  startDifficulty: number;
  /** New enemy kinds per minute: tiers[0] from the start, tiers[1] from the first minute, ... ("p12": concept enemy 12) */
  tiers: WaveKind[][];
  /** Mandatory tunnels: where (m), how long (tube units, 100 = 1 m), how simple (0..1). */
  tunnels: { at: number; length: number; simplicity: number }[];
  /** Mini-bosses: where (m) and which (their parts must be destroyed in order). */
  bosses: { at: number; kind: BossKind; phase?: number }[];
  gentle?: { waves: number; fire: number; shotSpeed: number; damage: number; endless: boolean };
  /** This level's flight patterns per enemy kind, and its drone formation. */
  moves?: Partial<Record<EnemyKind, Move>>;
  formation?: Formation;
  /** How hard everything hits you here (1 = normal). */
  harm?: number;
}

/** What a wave can be: one of the original enemies, or a concept enemy from the lab ("p12"). */
export type WaveKind = EnemyKind | `p${number}`;
export type BossKind = "fortress" | "dreadnought" | "warden" | "turtle" | "kraken" | "mothership" | "hive" | `cb${number}`;

/** Boss attacks: one at a time, each with a warning first. */
type AttackKind = "volley" | "fan" | "ring" | "spiral" | "missiles" | "mines" | "grid" | "sweep" | "charge" | "punch" | "hatch" | "hide" | "broadside"
  | "minions" | "pull" | "balls"
  | "coil" | "crossfire" | "timestop" | "breath" | "mirror" | "orbit" | "web" | "firefall" | "glitch" | "lightning" | "sandwave" | "coral"
  | "puppets" | "torpedo" | "rainbow" | "eruption" | "deal" | "tilt" | "rewind" | "beat" | "bulwark" | "petals" | "coins"
  | "slam" | "swipe" | "ink" | "squids" | "launch" | "turrets" | "cannon" | "gust" | "acid" | "swarm" | "eggs" | "summon";
const ATTACKS: Record<AttackKind, { name: string; warn: number; time: number }> = {
  volley: { name: "AIMED VOLLEYS", warn: 0.7, time: 2.6 },
  fan: { name: "SWEEPING FANS", warn: 0.7, time: 2.8 },
  ring: { name: "RINGS - FIND THE GAP", warn: 0.8, time: 3.2 },
  spiral: { name: "SPIRAL", warn: 0.7, time: 3.0 },
  missiles: { name: "HOMING MISSILES - SHOOT THEM DOWN", warn: 0.8, time: 2.4 },
  mines: { name: "MINES", warn: 0.7, time: 2.6 },
  grid: { name: "LASER GRID - FIND THE LANE", warn: 1.3, time: 2.2 },
  sweep: { name: "LASER SWEEP - KEEP MOVING", warn: 1.1, time: 3.0 },
  charge: { name: "RAM - GET OUT OF THE WAY", warn: 1.0, time: 1.6 },
  punch: { name: "PUNCHES - WATCH THE FRONT FEET", warn: 0.8, time: 2.6 },
  hatch: { name: "BABY TURTLES!", warn: 0.7, time: 2.4 },
  hide: { name: "IN ITS SHELL - INVINCIBLE, SAVE YOUR SHOTS", warn: 0.6, time: 3.2 },
  broadside: { name: "BROADSIDE - GET OUT FROM UNDER IT", warn: 0.6, time: 3.4 },
  minions: { name: "MINIONS", warn: 0.5, time: 2.0 },
  pull: { name: "GRAVITY - FLY AGAINST THE PULL", warn: 0.7, time: 2.8 },
  balls: { name: "BIG BALLS - SHOOT THEM BACK", warn: 0.6, time: 2.6 },
  slam: { name: "TENTACLE SLAMS - WATCH THEM RISE", warn: 0.6, time: 3.0 },
  swipe: { name: "TENTACLE SWEEP - FLY UP!", warn: 1.2, time: 2.8 },
  ink: { name: "INK - IT BURSTS", warn: 0.6, time: 2.6 },
  squids: { name: "SQUIDS!", warn: 0.5, time: 2.0 },
  launch: { name: "INTERCEPTORS LAUNCHING", warn: 0.7, time: 2.0 },
  turrets: { name: "TURRETS TRACKING YOU", warn: 0.6, time: 2.8 },
  cannon: { name: "MAIN CANNON - KEEP MOVING", warn: 1.3, time: 3.2 },
  gust: { name: "WING GUST - FIGHT THE WIND", warn: 0.7, time: 2.8 },
  acid: { name: "ACID RAIN", warn: 0.6, time: 2.6 },
  swarm: { name: "WASP SWARM", warn: 0.5, time: 2.0 },
  eggs: { name: "EGGS - THEY HATCH", warn: 0.6, time: 2.4 },
  summon: { name: "REINFORCEMENTS", warn: 0.6, time: 1.2 },
  // Concept bosses' signatures: one each.
  coil: { name: "COIL - BREAK OUT THROUGH THE GAP", warn: 0.8, time: 3.0 },
  crossfire: { name: "CROSSFIRE - FROM BOTH SIDES", warn: 0.7, time: 2.8 },
  timestop: { name: "TIME STOP - MOVE WHILE IT'S FROZEN", warn: 0.7, time: 3.4 },
  breath: { name: "THREE BREATHS - FIRE, ICE, LIGHTNING", warn: 0.7, time: 2.8 },
  mirror: { name: "YOUR OWN GUNS - TURNED ON YOU", warn: 0.7, time: 2.6 },
  orbit: { name: "BENT SPACE - THE SHOTS CURVE", warn: 0.7, time: 3.0 },
  web: { name: "WEBS - THEY STICK AND SLOW YOU (SHOOT THEM)", warn: 0.6, time: 2.4 },
  firefall: { name: "FIRE FROM ABOVE", warn: 0.6, time: 3.0 },
  glitch: { name: "CORRUPT DATA - IT REVERSES YOUR CONTROLS", warn: 0.7, time: 2.8 },
  lightning: { name: "LIGHTNING - MOVE OFF THE FLICKER", warn: 0.5, time: 3.2 },
  sandwave: { name: "SAND WAVES - FIND THE GAP", warn: 0.8, time: 3.0 },
  coral: { name: "CORAL WALLS GROW - SHOOT A WAY THROUGH", warn: 0.8, time: 2.2 },
  puppets: { name: "MIND CONTROL - ITS MINIONS FIRE AS ONE", warn: 0.5, time: 2.6 },
  torpedo: { name: "TORPEDOES - SHOOT THEM BEFORE THEY BURST", warn: 0.6, time: 2.6 },
  rainbow: { name: "PRISM SHOTS - THEY SPLIT", warn: 0.7, time: 2.8 },
  eruption: { name: "ERUPTION - FROM BELOW", warn: 0.8, time: 2.8 },
  deal: { name: "CARDS - SHOOT THEM BEFORE THEY FLIP", warn: 0.6, time: 2.6 },
  tilt: { name: "TILT! - EVERYTHING SLIDES", warn: 0.8, time: 2.8 },
  rewind: { name: "REWIND - IT SENDS YOU BACK", warn: 1.0, time: 2.4 },
  beat: { name: "ON THE BEAT - FEEL THE RHYTHM", warn: 0.6, time: 3.6 },
  bulwark: { name: "SHIELD WALLS - FIND THE GAP", warn: 0.8, time: 2.8 },
  petals: { name: "PETALS - THEY CURL BACK", warn: 0.6, time: 2.8 },
  coins: { name: "FOOL'S GOLD - THOSE COINS EXPLODE", warn: 0.6, time: 2.6 },
};

/** A boss: a frame and three sections opened in order (a section can be one or two parts), each with its own attacks. */
interface SectionDef { name: string; at: [number, number][]; r: number; hp: number; color: number; shape: (r: number) => THREE.Vector3[][]; attacks: AttackKind[] }
interface BossDef { name: string; color: number; w: number; h: number; outline: () => THREE.Vector3[][]; sections: SectionDef[];
  /** How to beat it, said when it arrives. */
  tip: string;
  /** Concept-lab bosses: how it moves (anchored, edges, drift, dart, blink, pass) and its minions. */
  move?: string; minion?: EnemyKind;
  /** A rule of its own (concept bosses): walls that grow back, a bloom that opens and closes, an escape timer. */
  twist?: "regrow" | "bloom" | "escape";
  /** Concept bosses: a ring round you that turns (you're kept in the middle); the areas it leaves. */
  surround?: boolean; zones?: ZoneKind[] }
/** Areas on the screen (see ZoneKind): colour, how long one lasts, its size, and what it says the first time. */
const ZONES: Record<ZoneKind, { color: number; life: number; r: number; name: string }> = {
  poison: { color: 0x44ff55, life: 24, r: 115, name: "POISON - IT KEEPS HURTING AFTER YOU LEAVE" },
  fire: { color: 0xff5522, life: 8, r: 95, name: "FIRE - IT BURNS FAST, GET OUT" },
  frost: { color: 0x55bbff, life: 20, r: 135, name: "FROST - IT SLOWS YOU DOWN" },
  void: { color: 0xbb55ff, life: 14, r: 125, name: "VOID - IT PULLS YOU IN" },
  static: { color: 0xffee44, life: 16, r: 115, name: "STATIC - YOUR GUNS JAM IN IT" },
};
interface Zone { kind: ZoneKind; x: number; y: number; r: number; age: number; life: number; obj: THREE.Group; fill: THREE.Mesh; ring: LineMaterial }
/** Surrounding bosses: the ring's radius, and how far from the middle you can fly. */
const RING_R = 340, PEN_R = 235;
/** Card suits (the Dealer): spades, hearts, diamonds, clubs. */
const SUIT_COLOR = [new THREE.Color(0.6, 1.4, 2.6), new THREE.Color(2.6, 0.5, 0.8), new THREE.Color(2.6, 2.2, 0.4), new THREE.Color(0.5, 2.4, 0.7)];
const vv = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector3(x, y, 0));
export const BOSS_DEFS: Record<BossKind, BossDef> = {
  fortress: {
    name: "FORTRESS", color: 0x8899ff, w: 290, h: 230, tip: "ARMOUR TURNS ROUND EACH PART - SHOOT THROUGH THE GAP",
    outline: () => [polygon(6, 300, 0), polygon(6, 215, 0), vv([[-300, 0], [-215, 0]]), vv([[215, 0], [300, 0]])],
    sections: [
      { name: "GUN DECK", at: [[0, -150]], r: 92, hp: 85, color: 0xffcc33, attacks: ["volley", "fan"],
        shape: (r) => [vv([[-r * 1.4, r * 0.5], [r * 1.4, r * 0.5], [r * 1.1, -r * 0.6], [-r * 1.1, -r * 0.6]]), ...[-0.8, 0, 0.8].map((x) => vv([[x * r, -r * 0.6], [x * r, -r * 1.1]])), circle(r * 0.32, 20)] },
      { name: "GENERATORS", at: [[-190, 10], [190, 10]], r: 62, hp: 100, color: 0x66ff88, attacks: ["missiles", "summon", "ring", "volley"],
        shape: (r) => [circle(r, 32), star(6, r * 0.75, 0.45), circle(r * 0.3, 16)] },
      { name: "CORE", at: [[0, 60]], r: 84, hp: 120, color: 0xff3355, attacks: ["grid", "summon", "spiral", "missiles"],
        shape: (r) => [polygon(6, r), polygon(6, r * 0.62), circle(r * 0.28, 20)] },
    ],
  },
  dreadnought: {
    name: "DREADNOUGHT", color: 0xff66cc, w: 200, h: 260, tip: "IT MAKES PASSES - HIT IT WHILE IT CROSSES",
    outline: () => [vv([[0, -280], [150, -130], [195, 110], [95, 250], [-95, 250], [-195, 110], [-150, -130]]), vv([[0, -280], [0, 250]])],
    sections: [
      { name: "BOW GUNS", at: [[0, -175]], r: 80, hp: 115, color: 0xffaa33, attacks: ["broadside", "mines"],
        shape: (r) => [vv([[0, -r * 1.2], [r, -r * 0.2], [r * 0.8, r * 0.7], [-r * 0.8, r * 0.7], [-r, -r * 0.2]]), vv([[-r * 0.4, -r * 0.3], [-r * 0.4, -r * 1.3]]), vv([[r * 0.4, -r * 0.3], [r * 0.4, -r * 1.3]])] },
      { name: "BROADSIDES", at: [[-165, 20], [165, 20]], r: 62, hp: 135, color: 0x33ccff, attacks: ["broadside", "summon", "sweep", "mines"],
        shape: (r) => [polygon(4, r, 0), circle(r * 0.55, 20), vv([[-r, 0], [r, 0]])] },
      { name: "REACTOR", at: [[0, 150]], r: 82, hp: 190, color: 0xff3355, attacks: ["broadside", "charge", "missiles", "sweep"],
        shape: (r) => [circle(r, 40), polygon(3, r * 0.8), polygon(3, r * 0.8, -Math.PI / 2), circle(r * 0.25, 16)] },
    ],
  },
  warden: {
    name: "WARDEN", color: 0x55ffdd, w: 280, h: 250, tip: "ITS RING SPINS - TRACK THE PARTS, WAIT FOR THE EYE TO OPEN",
    outline: () => [circle(280, 64), circle(205, 56), ...[0, 1, 2, 3, 4, 5].map((k) => { const a = (k / 6) * Math.PI * 2; return vv([[Math.cos(a) * 205, Math.sin(a) * 205], [Math.cos(a) * 280, Math.sin(a) * 280]]); })],
    sections: [
      { name: "PYLONS", at: [[-235, -60], [235, -60]], r: 58, hp: 150, color: 0xaa77ff, attacks: ["ring", "mines"],
        shape: (r) => [polygon(5, r), star(5, r * 0.7, 0.4), circle(r * 0.25, 12)] },
      { name: "CROWN", at: [[-155, 150], [155, 150]], r: 60, hp: 160, color: 0xffd860, attacks: ["grid", "summon", "volley", "ring"],
        shape: (r) => [vv([[-r, -r * 0.6], [-r * 0.6, r * 0.8], [-r * 0.2, -r * 0.1], [0, r], [r * 0.2, -r * 0.1], [r * 0.6, r * 0.8], [r, -r * 0.6]]), circle(r * 0.3, 16)] },
      { name: "EYE", at: [[0, 0]], r: 88, hp: 250, color: 0xff3355, attacks: ["sweep", "missiles", "spiral", "grid"],
        shape: (r) => [vv(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r * 0.55]; })), circle(r * 0.42, 28), circle(r * 0.16, 12)] },
    ],
  },
  turtle: {
    name: "GIANT TURTLE", color: 0xff5fa8, w: 230, h: 260, tip: "DODGE THE FISTS, SWEEP UP THE BABIES",
    outline: () => [
      circle(230, 72),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; return vv([[Math.cos(a) * 60, Math.sin(a) * 60], [Math.cos(a) * 230, Math.sin(a) * 230]]); }),
      vv([[-48, 222], [0, 305], [48, 222]]),
    ],
    sections: [
      { name: "BACK FEET", at: [[-290, 150], [290, 150]], r: 46, hp: 150, color: 0xa070ff, attacks: ["hatch", "punch", "hide", "volley"],
        shape: (r) => [circle(r * 0.78, 24), circle(r * 0.36, 14)] },
      { name: "FRONT FEET", at: [[-185, -175], [185, -175]], r: 50, hp: 170, color: 0x33d6e0, attacks: ["punch", "hatch", "hide", "fan", "punch"],
        shape: (r) => [circle(r * 0.8, 24), circle(r * 0.4, 14)] },
      { name: "SHELL", at: [[0, 0]], r: 70, hp: 260, color: 0xff4f9a, attacks: ["hatch", "spiral", "hide", "ring", "hatch"],
        shape: (r) => [circle(r * 0.6, 28), star(8, r * 0.95, 0.5)] },
    ],
  },
  // A sea monster: a pointed mantle with fins, two big eyes, a beak, six tentacles that sway and lash out.
  kraken: {
    name: "KRAKEN", color: 0xb070ff, w: 170, h: 220, tip: "TENTACLES LASH AT YOU - WATCH THEM RISE, THEN MOVE",
    outline: () => [
      vv(Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * Math.PI * 2, y = 90 + Math.cos(a) * 200; return [Math.sin(a) * 150 * (y > 90 ? 1 - 0.55 * ((y - 90) / 200) : 1), y]; })),
      vv([[-110, 200], [-175, 250], [-80, 250]]), vv([[110, 200], [175, 250], [80, 250]]),
      ...[[-60, 210], [40, 245], [70, 170], [-90, 30]].map(([x, y]) => circle(9, 10).map((v) => new THREE.Vector3(v.x + x, v.y + y, 0))),
    ],
    sections: [
      { name: "TENTACLE TIPS", at: [[-120, -285], [-72, -325], [72, -325], [120, -285]], r: 34, hp: 120, color: 0xff70d0, attacks: ["slam", "swipe", "squids", "ink"],
        shape: (r) => [circle(r * 0.7, 16), star(4, r, 0.4)] },
      { name: "EYES", at: [[-62, 110], [62, 110]], r: 44, hp: 140, color: 0xffe040, attacks: ["ink", "swipe", "slam", "squids", "ring"],
        shape: (r) => [circle(r * 0.85, 28), vv([[0, -r * 0.6], [r * 0.18, 0], [0, r * 0.6], [-r * 0.18, 0]])] },
      { name: "BEAK", at: [[0, -30]], r: 56, hp: 210, color: 0xff4f6a, attacks: ["swipe", "slam", "spiral", "squids", "swipe", "ink"],
        shape: (r) => [polygon(3, r * 0.85, -Math.PI / 2), polygon(3, r * 0.45, -Math.PI / 2), circle(r * 0.95, 28)] },
    ],
  },
  // A carrier spaceship: a wide hull, a bridge, two hangar bays, four turrets that turn to track you, a main cannon.
  mothership: {
    name: "MOTHERSHIP", color: 0x5fd0ff, w: 340, h: 130, tip: "TURRETS TRACK YOU, THE MAIN CANNON SWEEPS - KEEP MOVING",
    outline: () => [
      vv([[-340, -30], [-280, -100], [-120, -125], [120, -125], [280, -100], [340, -30], [300, 50], [140, 110], [-140, 110], [-300, 50]]),
      vv([[-70, 110], [-40, 175], [40, 175], [70, 110]]), vv([[-20, 175], [-20, 215]]), vv([[20, 175], [20, 200]]),
      vv([[-250, -95], [-150, -95], [-150, -25], [-250, -25]]), vv([[150, -95], [250, -95], [250, -25], [150, -25]]),
      vv([[-330, -30], [330, -30]]), vv([[-140, 110], [-140, -125]]), vv([[140, 110], [140, -125]]),
    ],
    sections: [
      { name: "HANGARS", at: [[-200, -60], [200, -60]], r: 56, hp: 120, color: 0xffb040, attacks: ["launch", "turrets", "volley"],
        shape: (r) => [vv([[-r * 0.8, -r * 0.5], [r * 0.8, -r * 0.5], [r * 0.8, r * 0.5], [-r * 0.8, r * 0.5]]), vv([[-r * 0.6, 0], [r * 0.6, 0]]), vv([[0, -r * 0.5], [0, r * 0.5]])] },
      { name: "TURRETS", at: [[-120, 40], [120, 40], [-285, 10], [285, 10]], r: 34, hp: 140, color: 0x66ff88, attacks: ["turrets", "launch", "cannon"],
        shape: (r) => [circle(r * 0.6, 16), vv([[-6, r * 0.3], [-6, r * 1.3]]), vv([[6, r * 0.3], [6, r * 1.3]])] },
      { name: "MAIN CANNON", at: [[0, -80]], r: 64, hp: 210, color: 0xff3355, attacks: ["cannon", "turrets", "launch", "cannon"],
        shape: (r) => [circle(r * 0.85, 32), circle(r * 0.5, 24), polygon(6, r * 0.3)] },
    ],
  },
  // An insect queen: a striped abdomen full of eggs, a thorax with six legs, flapping wings, a head with mandibles.
  hive: {
    name: "HIVE QUEEN", color: 0xffc23a, w: 230, h: 250, tip: "ITS WINGS BLOW YOU SIDEWAYS, ITS EGGS HATCH WASPS",
    outline: () => [
      circle(62, 28).map((v) => new THREE.Vector3(v.x, v.y - 40, 0)),
      ...[-1, 1].flatMap((s) => [vv([[s * 50, -30], [s * 135, 0], [s * 175, -70]]), vv([[s * 55, -55], [s * 140, -60], [s * 165, -140]]), vv([[s * 45, -80], [s * 110, -120], [s * 120, -200]])]),
      vv([[-18, -195], [-45, -255], [-75, -262]]), vv([[18, -195], [45, -255], [75, -262]]),
      vv(Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2; return [Math.sin(a) * 85, 150 + Math.cos(a) * 125]; })),
      ...[80, 120, 160, 200, 240].map((y) => { const w = 85 * Math.sqrt(Math.max(0, 1 - ((y - 150) / 125) ** 2)); return vv([[-w, y], [w, y]]); }),
    ],
    sections: [
      { name: "WINGS", at: [[-190, 50], [190, 50]], r: 70, hp: 120, color: 0x99ffee, attacks: ["gust", "acid", "swarm"],
        shape: (r) => [vv(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.55]; })), vv([[-r * 1.2, 0], [r * 1.2, 0]]), vv([[-r * 0.5, -r * 0.45], [r * 0.6, r * 0.4]])] },
      { name: "HEAD", at: [[0, -150]], r: 54, hp: 145, color: 0xff4f6a, attacks: ["acid", "gust", "swarm", "eggs"],
        shape: (r) => [circle(r * 0.85, 28), circle(r * 0.25, 12).map((v) => new THREE.Vector3(v.x - 20, v.y - 6, 0)), circle(r * 0.25, 12).map((v) => new THREE.Vector3(v.x + 20, v.y - 6, 0)), vv([[-18, -r * 0.8], [-30, -r * 1.25], [-8, -r * 1.05]]), vv([[18, -r * 0.8], [30, -r * 1.25], [8, -r * 1.05]])] },
      { name: "EGG SAC", at: [[0, 165]], r: 72, hp: 210, color: 0xff9a3a, attacks: ["eggs", "swarm", "acid", "gust"],
        shape: (r) => [circle(r * 0.95, 32), ...[[-25, 10], [22, 28], [0, -28], [32, -14], [-32, -22], [0, 8]].map(([x, y]) => circle(12, 10).map((v) => new THREE.Vector3(v.x + x, v.y + y, 0)))] },
    ],
  },
};

/** A surrounding boss: every part on one ring, in order, spread evenly. */
function ringAt(all: { at: [number, number][] }[], s: { at: [number, number][] }): [number, number][] {
  const n = all.reduce((a, q) => a + q.at.length, 0);
  let i = 0; for (const q of all) { if (q === s) break; i += q.at.length; }
  return s.at.map((_, k) => { const a = Math.PI / 2 - ((i + k) / n) * Math.PI * 2; return [Math.cos(a) * RING_R, Math.sin(a) * RING_R] as [number, number]; });
}
// The concept-lab bosses (lab.ts) join as "cb1" to "cb20".
for (const [num, bp] of Object.entries(BOSS_PROTOS)) {
  const name = (LAB.find((e) => e.boss && e.num === +num)?.name ?? "BOSS " + num).toUpperCase();
  BOSS_DEFS[`cb${+num}`] = { name, color: bp.color, w: bp.w, h: bp.h, tip: bp.tip, move: bp.move, minion: bp.minion,
    outline: () => shapeLines(bp.surround ? "c3.3 c3.75" : bp.outline, 100),
    sections: bp.sections.map((s) => ({ name: s.name, at: bp.surround ? ringAt(bp.sections, s) : s.at, r: s.r, hp: s.hp, color: s.color, shape: (r: number) => shapeLines(s.shape, r),
      attacks: (bp.sig ? [s.attacks[0], bp.sig, ...s.attacks.slice(1)] : s.attacks).filter((a) => !bp.surround || a !== "charge") as AttackKind[] })), twist: bp.twist, surround: bp.surround, zones: bp.zones };
  (BOSS_RESIST as Record<string, Resist>)[`cb${+num}`] = {};
}

/** What the gallery can show: the player's ship, an enemy kind or a mini-boss. */
export type DemoKind = "ship" | "weapons" | "hangar" | EnemyKind | BossKind | `p${number}`;
/** The gallery shows everything left of centre, clear of its info panel. */
let DEMO_X = -260;
/** The gallery's info panel hidden (concept lab): everything centred and the whole screen to fly in. */
let demoWide = false;
export function setDemoWide(w: boolean) { demoWide = w; DEMO_X = w ? 0 : -260; }
/** A Normal level's last boss: about 2.6x base health (difficulty and minutes in), before scaling to your
 *  firepower. The concept lab's bosses get 30% of that, scaled to the lab ship's guns the same way. */
const FINAL_BOSS_HP = 2.6, LAB_BOSS_HP = 0.3;
/** A step of the ship and weapon demos: what it shows, for how long, and how. */
interface DemoStep { msg: string; t: number; lvl: number; gun?: PrimaryKind; sec?: SecondaryKind; missiles?: boolean; rate?: number; slow?: boolean; shield?: boolean; hits?: boolean; hold?: boolean; targets?: boolean }
const SHIP_DEMO: DemoStep[] = [
  { msg: "1 GUN", t: 2.5, lvl: 1 }, { msg: "2 GUNS", t: 2.5, lvl: 2 }, { msg: "3 GUNS - SPREAD", t: 2.5, lvl: 3 }, { msg: "4 GUNS", t: 2.5, lvl: 4 }, { msg: "5 GUNS (MAX)", t: 2.5, lvl: 5 },
  { msg: "FASTER FIRE  x2", t: 3, lvl: 5, rate: 2 }, { msg: "PRECISE (SHIFT)", t: 3.5, lvl: 5, rate: 2, slow: true },
  { msg: "SHIELD x4 - TAKES 4 HITS", t: 6, lvl: 5, shield: true, hold: true }, { msg: "HIT CIRCLES (H)", t: 4.5, lvl: 5, hits: true, hold: true },
];
const WEAPON_DEMO: DemoStep[] = ([
  { msg: "PRIMARY: PULSE GUN - FAST STRAIGHT SHOTS", gun: "pulse" },
  { msg: "PRIMARY: LASER - A CONTINUOUS BEAM", gun: "laser" },
  { msg: "PRIMARY: CHAIN LASER - JUMPS, -25% PER JUMP", gun: "chain" },
  { msg: "SECONDARY: LAVA CANNON - BURST + BURNING POOL", sec: "lava" },
  { msg: "SECONDARY: SHOCKWAVE - CLOSER TARGETS TAKE MORE", sec: "shock" },
  { msg: "ADD-ON: HOMING MISSILES - FIRE BY THEMSELVES", missiles: true },
] as Omit<DemoStep, "t" | "lvl">[]).map((s) => ({ t: 7, lvl: 3, targets: true, ...s }));
/** Three mini-bosses between the tunnels: two of one kind, one of the other. */
const BOSSES = (a: BossKind, b: BossKind, c: BossKind) => [{ at: 4600, kind: a }, { at: 8200, kind: b }, { at: 14800, kind: c }];
const TUNNELS = (simple: number[]) => [2800, 6400, 10000, 13600].map((at, i) => ({ at, length: 120000, simplicity: simple[i] }));

/** The boss worlds: one per concept boss, in its theme, with its kind of enemies (concept enemies of that
 *  world plus the boss's own minions). The boss comes halfway in its first phase, and at the end in its
 *  second: bigger, tougher and angrier, with more areas. */
const BOSS_WORLDS: [number, string, Theme, MusicStyle, WaveKind[][]][] = [
  [1, "Leviathan Serpent", "Ocean", "Deep", [["drone", "p9"], ["p6"], ["jelly", "p67"], ["p58"], ["p26"], ["p51"]]],
  [2, "Gemini Twins", "Synthwave", "Synthwave", [["drone", "p102"], ["p63"], ["p34"], ["p83", "fighter"], ["p25"], ["p90"]]],
  [3, "Clockwork Titan", "Clockwork", "House", [["drone", "p61"], ["p22"], ["p71"], ["cog", "p81"], ["p56"], ["p48"]]],
  [4, "Hydra", "Ocean", "Wobble", [["drone", "p4"], ["p33"], ["jelly", "p26"], ["p42"], ["p51"], ["p58", "p40"]]],
  [5, "Mirror Queen", "Crystal", "Crystal", [["prism", "p7"], ["p25"], ["p36"], ["p55"], ["p96"], ["p23"]]],
  [6, "Event Horizon", "Space", "Space", [["rock", "p65"], ["p16"], ["p39"], ["p53"], ["p46"], ["p76"]]],
  [7, "Siege Spider", "Clockwork", "Techno", [["drone", "p94"], ["p14"], ["p48"], ["p8", "fighter"], ["p56"], ["p81"]]],
  [8, "Neon Phoenix", "Desert", "Rave", [["comet", "p5"], ["p3"], ["p59"], ["p100"], ["p68"], ["p37"]]],
  [9, "Virus Core", "Circuit", "Chiptune", [["splitter", "p62"], ["p15"], ["p52"], ["p72"], ["p87"], ["p104"]]],
  [10, "Storm Titan", "Storm", "Breakbeat", [["zapper", "p69"], ["p57"], ["p31"], ["p79"], ["p35"], ["p92"]]],
  [11, "Sand Colossus", "Desert", "Garage", [["drone", "p24"], ["p13"], ["fighter", "p30"], ["p37"], ["p3"], ["p59"]]],
  [12, "Reef Mother", "Ocean", "FutureBass", [["jelly", "p9"], ["p6"], ["p67"], ["p26"], ["p58"], ["p42"]]],
  [13, "Hive Mind", "Reactor", "Electro", [["blinker", "p80"], ["p73"], ["p38"], ["p49"], ["p86"], ["p99"]]],
  [14, "Carrier Armada", "City", "Eurodance", [["fighter", "p12"], ["p45"], ["p66"], ["p29"], ["p93"], ["p43"]]],
  [15, "Prism Lord", "Crystal", "Trance", [["prism", "p64"], ["p30"], ["p36"], ["p19"], ["p55"], ["p23"]]],
  [16, "Magma Golem", "Reactor", "Wobble", [["splitter", "p99"], ["p27"], ["p70"], ["p78"], ["p20"], ["p44"]]],
  [17, "The Dealer", "City", "House", [["drone", "p88"], ["p54"], ["p3"], ["p84"], ["p91"], ["p10"]]],
  [18, "Pinball Wizard", "Synthwave", "Eurodance", [["drone", "p95"], ["p82"], ["p83"], ["p63"], ["p44"], ["p90"]]],
  [19, "Glitch Entity", "Circuit", "Techno", [["drone", "p87"], ["p74"], ["p43"], ["p98"], ["p40"], ["p14"]]],
  [20, "The Conductor", "Reactor", "Trance", [["drone", "p85"], ["p82"], ["p73"], ["p84"], ["p86"], ["p20"]]],
  [21, "Bastion Core", "Circuit", "Electro", [["drone", "p52"], ["p72"], ["p75"], ["p104"], ["p62"], ["p21"]]],
  [22, "Bloom Eye", "Synthwave", "FutureBass", [["jelly", "p102"], ["p34"], ["p25"], ["p63"], ["p82"], ["p89"]]],
  [23, "Jackpot Runner", "Storm", "Rave", [["drone", "p50"], ["p79"], ["p45"], ["p57"], ["p91"], ["p69"]]],
];
const bossWorld = ([k, name, theme, music, tiers]: (typeof BOSS_WORLDS)[number]): LevelDef => {
  const f = (k - 1) / 22;
  return { id: `bw${String(k).padStart(2, "0")}`, name: `${k}  ${name}`, group: "BOSS WORLDS", theme, music, seed: 2000 + k * 37, speed: 22 + Math.round(4 * f), finish: 16000,
    startDifficulty: Math.round((0.05 + 0.4 * f) * 100) / 100, tiers,
    tunnels: TUNNELS([0.7, 0.55, 0.4, 0.25].map((s) => Math.max(0.05, s - 0.2 * f))),
    bosses: [{ at: 8200, kind: `cb${k}` as BossKind, phase: 1 }, { at: 14800, kind: `cb${k}` as BossKind, phase: 2 }] };
};

export const LEVELS: LevelDef[] = [
  { id: "kids", name: "Sunny Synth", group: "FOR KIDS", theme: "Synthwave", music: "Bounce", seed: 4242, speed: 18, finish: 10000, startDifficulty: 0,
    tiers: [["drone"], ["rock"], ["splitter"]], tunnels: [2500, 5500, 8500].map((at) => ({ at, length: 60000, simplicity: 1 })), bosses: [{ at: 4000, kind: "turtle" }, { at: 7000, kind: "fortress" }],
    gentle: { waves: 1.9, fire: 2.2, shotSpeed: 0.55, damage: 0.5, endless: true } },
  { id: "nt01", name: "1  Clockwork Foundry", group: "NEON THEMES", theme: "Clockwork", music: "House", seed: 101, speed: 22, finish: 16000, startDifficulty: 0,
    tiers: [["drone"], ["splitter"], ["burster"], ["cog"], ["fighter"], ["blinker"]], tunnels: TUNNELS([0.75, 0.6, 0.45, 0.3]), bosses: BOSSES("fortress", "dreadnought", "warden") },
  { id: "nt02", name: "2  Circuit Board", group: "NEON THEMES", theme: "Circuit", music: "Chiptune", seed: 202, speed: 22, finish: 16000, startDifficulty: 0.1,
    tiers: [["drone"], ["fighter"], ["splitter"], ["blinker"], ["cog"], ["burster"]], tunnels: TUNNELS([0.65, 0.5, 0.35, 0.2]), bosses: BOSSES("dreadnought", "hive", "fortress"),
    moves: { drone: "zigzag", fighter: "zigzag", splitter: "strafe" }, formation: "wall" },
  { id: "nt03", name: "3  Synthwave Sunset", group: "NEON THEMES", theme: "Synthwave", music: "Synthwave", seed: 303, speed: 23, finish: 16000, startDifficulty: 0.2,
    tiers: [["fighter"], ["drone"], ["burster"], ["blinker"], ["cog"], ["splitter"]], tunnels: TUNNELS([0.55, 0.4, 0.25, 0.1]), bosses: BOSSES("warden", "fortress", "dreadnought"),
    moves: { drone: "loop", burster: "orbit" }, formation: "v" },
  { id: "nt04", name: "4  Crystal Caverns", group: "NEON THEMES", theme: "Crystal", music: "Crystal", seed: 33, speed: 23, finish: 16000, startDifficulty: 0.25,
    tiers: [["prism", "drone"], ["splitter"], ["blinker"], ["prism", "fighter"], ["burster"], ["cog"]], tunnels: TUNNELS([0.6, 0.45, 0.3, 0.2]), bosses: BOSSES("warden", "dreadnought", "fortress"),
    moves: { drone: "spiral", splitter: "orbit", fighter: "loop" }, formation: "v" },
  { id: "nt05", name: "5  Deep Space", group: "NEON THEMES", theme: "Space", harm: 0.8, music: "Space", seed: 44, speed: 24, finish: 16000, startDifficulty: 0.3,
    tiers: [["comet", "rock"], ["drone"], ["comet", "fighter"], ["blinker"], ["splitter"], ["cog"]], tunnels: TUNNELS([0.55, 0.4, 0.3, 0.15]), bosses: BOSSES("mothership", "warden", "dreadnought"),
    moves: { drone: "dive", fighter: "dive", blinker: "orbit" }, formation: "column" },
  { id: "nt06", name: "6  Neon City", group: "NEON THEMES", theme: "City", harm: 0.8, music: "Techno", seed: 99, speed: 24, finish: 16000, startDifficulty: 0.35,
    tiers: [["gunship", "drone"], ["fighter"], ["gunship", "burster"], ["blinker"], ["cog"], ["splitter"]], tunnels: TUNNELS([0.5, 0.4, 0.25, 0.15]), bosses: BOSSES("dreadnought", "mothership", "warden"),
    moves: { drone: "stagger", fighter: "stagger", burster: "strafe" }, formation: "wall" },
  { id: "nt07", name: "7  Abyss Ocean", group: "NEON THEMES", theme: "Ocean", music: "Deep", seed: 11, speed: 23, finish: 16000, startDifficulty: 0.4,
    tiers: [["jelly", "drone"], ["splitter"], ["jelly", "burster"], ["blinker"], ["fighter"], ["cog"]], tunnels: TUNNELS([0.5, 0.35, 0.25, 0.1]), bosses: BOSSES("turtle", "kraken", "warden"),
    moves: { drone: "loop", splitter: "orbit", burster: "orbit", fighter: "loop" }, formation: "column" },
  { id: "nt08", name: "8  Pyramid Dunes", group: "NEON THEMES", theme: "Desert", music: "Trance", seed: 77, speed: 25, finish: 16000, startDifficulty: 0.45,
    tiers: [["worm", "rock"], ["drone"], ["worm", "burster"], ["fighter"], ["cog"], ["splitter"]], tunnels: TUNNELS([0.45, 0.35, 0.2, 0.1]), bosses: BOSSES("hive", "turtle", "dreadnought"),
    moves: { drone: "sweep", fighter: "dive", burster: "strafe" }, formation: "column" },
  { id: "nt09", name: "9  Storm Front", group: "NEON THEMES", theme: "Storm", music: "Breakbeat", seed: 66, speed: 26, finish: 16000, startDifficulty: 0.5,
    tiers: [["zapper", "drone"], ["blinker"], ["zapper", "fighter"], ["splitter"], ["burster"], ["cog"]], tunnels: TUNNELS([0.4, 0.3, 0.2, 0.05]), bosses: BOSSES("hive", "warden", "fortress"),
    moves: { drone: "zigzag", fighter: "zigzag", splitter: "strafe" }, formation: "pincer" },
  { id: "nt10", name: "10  Rave Reactor", group: "NEON THEMES", theme: "Reactor", harm: 0.85, music: "Rave", seed: 122, speed: 26, finish: 16000, startDifficulty: 0.55,
    tiers: [["orbiter", "drone"], ["burster"], ["orbiter", "blinker"], ["fighter"], ["cog"], ["splitter"]], tunnels: TUNNELS([0.4, 0.25, 0.15, 0.05]), bosses: BOSSES("kraken", "mothership", "hive"),
    moves: { drone: "spiral", fighter: "loop", burster: "orbit", blinker: "strafe" }, formation: "v" },
];

// --- The daily challenge: a new level every day, the same for everyone (made from the UTC date) ---
const DAILY_THEMES: Theme[] = ["Clockwork", "Circuit", "Synthwave", "Crystal", "Space", "City", "Ocean", "Desert", "Storm", "Reactor"];
const DAILY_MUSIC: MusicStyle[] = ["House", "Chiptune", "Synthwave", "Deep", "Electro", "Crystal", "Space", "Wobble", "Bounce", "Breakbeat", "Trance", "Eurodance", "Techno", "FutureBass", "Rave", "Garage"];
const DAILY_KINDS: EnemyKind[] = ["drone", "fighter", "burster", "splitter", "blinker", "rock", "prism", "comet", "gunship", "jelly", "worm", "zapper", "orbiter"];
const FLY_MOVES: Move[] = ["default", "zigzag", "dive", "loop", "spiral", "stagger", "sweep"];
const HOVER_MOVES: Move[] = ["default", "orbit", "strafe"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** Today's daily level (or another day's): world, music, enemies and their order, flight patterns, drone
 *  formation, tunnels, mini-bosses and how hard (1-5 stars) all come from the date, so every day differs
 *  and everyone gets the same one on the same day. */
export function dailyLevel(date = new Date()): LevelDef & { stars: number } {
  const y = date.getUTCFullYear(), mo = date.getUTCMonth(), d = date.getUTCDate();
  const seed = y * 10000 + (mo + 1) * 100 + d;
  const r = new Rng(seed * 2654435761);
  // Difficulty: mostly middling, now and then very easy or very hard.
  const stars = r.pick([1, 2, 2, 3, 3, 3, 4, 4, 5]);
  const theme = r.pick(DAILY_THEMES), music = r.pick(DAILY_MUSIC);
  // Six tiers of enemies in a shuffled order (the giant cog not first), the first tier two kinds.
  const kinds = [...DAILY_KINDS];
  for (let i = kinds.length - 1; i > 0; i--) { const j = r.int(0, i); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const tiers: EnemyKind[][] = [[kinds[0], kinds[1]], [kinds[2]], [kinds[3]], [kinds[4], "cog"], [kinds[5]], [kinds[6], kinds[7]]];
  const moves: Partial<Record<EnemyKind, Move>> = {};
  for (const k of ["drone", "fighter"] as EnemyKind[]) moves[k] = r.pick(FLY_MOVES);
  for (const k of ["burster", "splitter", "prism", "blinker", "orbiter"] as EnemyKind[]) if (r.chance(0.5)) moves[k] = r.pick(HOVER_MOVES);
  const bossKinds: BossKind[] = ["fortress", "dreadnought", "warden", "turtle", "kraken", "mothership", "hive"];
  const bosses = [4600, 8200, 14800].slice(0, stars >= 2 ? 3 : 2).map((at) => ({ at, kind: r.pick(bossKinds) }));
  const simple = [0.75, 0.6, 0.45, 0.3].map((s) => clamp(s - 0.1 * (stars - 1) + r.range(-0.05, 0.05), 0.02, 0.9));
  return {
    id: `daily-${seed}`, name: `${MONTHS[mo]} ${d}  ${"★".repeat(stars)}${"☆".repeat(5 - stars)}  ${theme.toUpperCase()}`, group: "DAILY CHALLENGE",
    theme, music, seed: seed % 100000, speed: 21 + stars, finish: 14000 + 500 * stars, startDifficulty: 0.05 + 0.13 * (stars - 1),
    tiers, tunnels: TUNNELS(simple), bosses, moves, formation: r.pick(["column", "v", "wall", "pincer"] as Formation[]), stars,
  };
}
LEVELS.push(...BOSS_WORLDS.map(bossWorld));
LEVELS.push(dailyLevel());

/** Easy, Normal and Hard play the same level - the same enemy waves in the same order, the same tunnels and
 *  mini-bosses in the same order - and a whole run, boss fights included, takes about 7, 10 or 13 minutes.
 *  The flying part (tunnels included) is set to about 5, 6 and 6.5 minutes and the boss fights make up the
 *  rest, longer each step up. Harder settings also have tougher enemies (spawn), longer boss fights
 *  (spawnBoss), somewhat longer tunnels with harder obstacles (TunnelRun) and more damage taken (hurt). */
const SKILL_MINUTES = [5, 6, 6.5], SKILL_TUNNEL = [0.9, 1, 1.2];
/** Enemy health per setting, and Hard's enemies one level up. Hard eases in: its extra health builds up over
 *  the first 4 minutes and the extra level comes after 2, so the starting guns can keep up at first. */
const SKILL_ENEMY_HP = [0.8, 1, 1.3], HARD_RAMP_MIN = 4, HARD_LEVEL_AFTER = 2;
/** Seconds a tunnel of `len` tube units takes (its speed builds up from 4,200 to 9,500 a second). */
function tunnelSeconds(len: number) { let s = 0, t = 0; while (s < len) { s += Math.min(9500, 4200 + t * 260) * 0.1; t += 0.1; } return t; }
export function forSkill(l: LevelDef, skill: number): LevelDef {
  if (!l.tunnels.length && !l.bosses.length) return l;  // (the gallery stage)
  const tl = SKILL_TUNNEL[skill] ?? 1, jump = (len: number) => len / 100;  // a tunnel counts for its length in metres
  const flight = l.finish - l.tunnels.reduce((a, t) => a + jump(t.length), 0);
  const tunnelSecs = l.tunnels.reduce((a, t) => a + tunnelSeconds(t.length * tl), 0);
  const F = Math.max(0.3, ((SKILL_MINUTES[skill] ?? 10) * 60 - tunnelSecs) * l.speed / flight);
  const map = (x: number) => { let before = 0, after = 0; for (const t of l.tunnels) if (t.at < x) { before += jump(t.length); after += jump(t.length * tl); } return (x - before) * F + after; };
  return { ...l, finish: map(l.finish), tunnels: l.tunnels.map((t) => ({ ...t, at: map(t.at), length: t.length * tl })), bosses: l.bosses.map((b) => ({ ...b, at: map(b.at) })) };
}
/** Waves per step of the enemy sequence (a new kind unlocks, things get busier). */
const WAVES_PER_STEP = 16;

/** Damage per pulse shot (x the ship's damage). */
const PULSE_DMG = 1.25;

/** The kraken's sweep comes through everything below this height: fly above it. */
const SWIPE_TOP = -110;

const hitMats = new Map<number, LineMaterial>();
function hitMat(c: number) {
  let m = hitMats.get(c);
  if (!m) { m = lineMaterial(c, 2, 1.2); m.depthTest = false; hitMats.set(c, m); }
  return m;
}

interface Shot { x: number; y: number; vx: number; vy: number; r: number; color: THREE.Color; dmg: number; life: number; kind?: "missile" | "lava" | "super"; target?: Target | null; done?: boolean;
  /** A super shot's damage type (the primary it was charged from). */
  wk?: WeaponKind;
  /** Enemies it can still go through, and those it already hit; a missile's blast radius. */
  pierce?: number; hitRefs?: Set<object>; blast?: number;
  /** Enemy shots: a homing missile's turn rate (it can be shot down); a mine's fuse (it bursts into a ring). */
  homing?: number; fuse?: number;
  /** Falls (acid); what it is when its fuse runs out (ink bursts purple, an egg hatches a wasp). */
  grav?: number; look?: "ink" | "egg";
  /** Prototype shots: slows the ship, blocks the secondary, bounces off the sides (times). */
  slow?: boolean; emp?: boolean; bounce?: number;
  /** Boss signatures: turns as it flies (rad/s); stops dead after this long; splits into a fan at the fuse;
   *  a card (its suit, 0-3) that flips at the fuse; reverses your controls; can be shot down; frozen in time. */
  spin?: number; stop?: number; split?: number; card?: number; rev?: boolean; shoot?: boolean; held?: [number, number] }
interface Enemy {
  kind: EnemyKind; obj: THREE.Group; mats: LineMaterial[]; color: THREE.Color; rng: Rng;
  x: number; y: number; sx: number; sy: number; age: number; hp: number; maxHp: number; r: number; score: number;
  fire: number; fireMin: number; fireMax: number; burst: number; burstT: number; side: number; param: number; spin: number;
  dying: number; blinkT: number; ox: number; oy: number; fragment: boolean;
  /** Blinker: where it will appear next (shown just before it jumps). */
  dest?: [number, number];
  group: number; counted: boolean;
  /** Its flight pattern; where a dive aims (or when an orbit node broke free); the core a node circles. */
  move: Move; tx: number; link: Enemy | null;
  /** Its level (1-5): more health, harder hits (shots and ramming x dmgMul), worth more. */
  lvl: number; dmgMul: number;
  /** A concept-lab prototype's state. */
  pr?: ProtoState;
  /** Velocity, for kinds that steer themselves (tiny turtles). */
  vx: number; vy: number;
  /** How fast it flies its path (slower early in a run, full speed from about the third danger level). */
  pace: number;
}
/** A wave: destroy every member (fragments too) for a bonus; one getting away spoils it. */
interface WaveGroup { alive: number; value: number; spoiled: boolean }
/** A mini-boss part: destroyed in stages (turrets or engines, then generators or turrets, then the core). */
interface BossAttack { kind: AttackKind; phase: "warn" | "fire"; t: number; step: number; n: number; aim: number; lanes: number[];
  /** Marked spots that strike a moment later (x, y, time left); a remembered position. */
  marks?: [number, number, number][]; at?: [number, number] }
interface Beam { obj: THREE.Group; glow: THREE.Mesh; core: THREE.Mesh; x: number; y: number; ang: number; len: number; half: number; warn: boolean; life: number; follow: boolean; ox: number; oy: number }
interface BossPart { kind: "turret" | "engine" | "generator" | "core"; label: string; ox: number; oy: number; r: number; hp: number; maxHp: number; stage: number; obj: THREE.Group; mat: LineMaterial; shieldMat: LineMaterial; shield: THREE.Object3D; alive: boolean; fireT: number;
  /** Punching feet (turtle): where the foot rests, its arm, and the punch under way (time, direction, reach). */
  bx?: number; by?: number; arm?: THREE.Object3D; punchT?: number; pdx?: number; pdy?: number; reach?: number;
  /** Kraken: the tentacle this part is the tip of. */
  tent?: number;
  /** The yellow target marker on open parts; fortress armour (its gap's angle); damage waiting to pop up. */
  reticle?: THREE.Object3D; armor?: THREE.Object3D; armorA?: number; acc?: number; popT?: number;
  /** Where it sits in the boss (before the boss tilts); ox / oy are the tilted offsets that hits use. */
  lx?: number; ly?: number;
  /** When it was destroyed (Bastion walls grow back). */
  deadAt?: number }
interface Boss { kind: BossKind; name: string; x: number; y: number; sx: number; age: number; parts: BossPart[]; stage: number; frame: THREE.Group; frameMat: LineMaterial; rng: Rng; spiral: number; leaving: boolean;
  attack: BossAttack | null; attackIndex: number; nextAttack: number; charge: { t: number; x0: number; tx: number; ty: number } | null; beams: Beam[];
  /** Turtle: how far head and feet are pulled in (0..1), whether it is hidden in its shell (invincible), its head. */
  tuck: number; hidden: boolean; head: THREE.Object3D | null;
  /** Kraken tentacles (base, length, sway, a strike under way and its target, the tip); hive queen's goal
   *  (where it darts next, and when); the wind its wings blow. */
  tents: { obj: THREE.Object3D; bx: number; by: number; len: number; ph: number; side: number; strike: { t: number; tx: number; ty: number } | null; tip: [number, number] }[];
  goal: [number, number, number]; wind: number;
  /** Kraken sweep: which tentacle, where its end is now (world), the red danger band shown meanwhile. */
  swipe: { tent: number; x: number; y: number } | null; zone: THREE.Mesh | null;
  /** Drawn smaller so it takes at most half the screen each way (offsets and hit circles shrink with it). */
  scale: number;
  /** Dreadnought passes (time into the pass, direction); Warden ring spin; boss-owned materials. */
  passT: number; passDir: number; spin: number; mats: LineMaterial[];
  /** Rage: 0 at first, +1 every 45 s from 90 s into the fight (up to 4): harder hits, quicker attacks. */
  rage: number;
  /** Smooth motion: velocity (a spring follows the target) and how far it banks. */
  vx: number; vy: number; bank: number;
  /** Concept bosses: time to the next pressure shot (they keep firing between attacks). */
  press: number;
  /** Its phase (2: the return - bigger, tougher, more aggressive); time to its next area; areas it has announced. */
  phase: number; zoneT: number; zoneSeen: Set<ZoneKind>;
  /** Escape twist: seconds into the fight it leaves. */
  escapeAt: number }
interface Spark { pos: THREE.Vector3; vel: THREE.Vector3; life: number; max: number; color: THREE.Color }
interface Ring { obj: LineSegments2; mat: LineMaterial; life: number; max: number; scale: number }

/** The ship's weapons, in three slots. The weapon level (1-5) powers all of them.
 *  Primary (hold fire; Q / E or 1-4 to switch), secondary (its own key, then a cooldown; R or 5-8 to switch),
 *  and the add-on: homing missiles that fire by themselves. */
export type PrimaryKind = "pulse" | "laser" | "chain";
export type SecondaryKind = "lava" | "shock";
export type WeaponKind = PrimaryKind | SecondaryKind | "missile";
export const PRIMARY_ORDER: PrimaryKind[] = ["pulse", "laser", "chain"];
export const SECONDARY_ORDER: SecondaryKind[] = ["lava", "shock"];
/** Seconds between secondary shots (shorter with faster fire). */
export const COOLDOWN: Record<SecondaryKind, number> = { lava: 2.2, shock: 2.6 };
/** Seconds between missile volleys (shorter with faster fire). */
const MISSILE_EVERY = 1.4;
export const WEAPONS: Record<WeaponKind, { name: string; color: number }> = {
  pulse: { name: "PULSE GUN", color: 0x66ddff },
  laser: { name: "LASER", color: 0xff3366 },
  missile: { name: "HOMING MISSILES", color: 0xffaa33 },
  lava: { name: "LAVA CANNON", color: 0xff5511 },
  shock: { name: "SHOCKWAVE", color: 0x55ffdd },
  chain: { name: "CHAIN LASER", color: 0xaa77ff },
};
/** Something the ship's weapons can hit: an enemy or a mini-boss part (shielded parts take no damage yet). */
interface Target { ref: object; readonly x: number; readonly y: number; r: number; shielded: boolean; alive(): boolean; hit(dmg: number, quiet: boolean, kind: WeaponKind): void }
interface Zap { obj: LineSegments2; life: number }
/** A shockwave: a half ring growing from where it was fired; it hits each target once, harder near the middle. */
interface Wave { obj: LineSegments2; mat: LineMaterial; x: number; y: number; r: number; max: number; dmg: number; half: number; hit: Set<object> }
/** A coin dropped by a destroyed enemy: fly close and it comes to you. */
interface Coin { x: number; y: number; vx: number; vy: number; v: number; age: number }
/** Coins dropped per enemy kind (splitter fragments drop 5). */
const COIN_VALUE: Record<EnemyKind, number> = { drone: 5, rock: 5, splitter: 10, fighter: 15, burster: 20, blinker: 25, cog: 100,
  prism: 20, comet: 10, gunship: 30, jelly: 15, worm: 10, zapper: 20, orbiter: 40, node: 5, turtlet: 5, squid: 5, interceptor: 5, wasp: 5, proto: 10 };
/** Flight patterns as the gallery names them. */
const MOVE_NAME: Record<Move, string> = { default: "STANDARD", zigzag: "ZIGZAG", dive: "DIVES AT YOU", loop: "LOOPS", spiral: "SPIRALS", stagger: "STOP AND GO", sweep: "SWEEPS ACROSS", orbit: "CIRCLES IN PLACE", strafe: "WIDE STRAFES" };
/** Plural names for messages. */
const PLURAL: Partial<Record<EnemyKind, string>> = { cog: "GIANT COGS", jelly: "JELLIES", node: "ORBIT NODES", turtlet: "TINY TURTLES" };
/** Kinds that keep their facing (no tumbling). */
const STEADY = new Set<EnemyKind>(["comet", "gunship", "worm", "jelly", "turtlet", "squid", "interceptor", "wasp", "proto"]);
/** A concept-lab prototype in flight: its spec (and the unscaled one, for splits), place in its group, timers. */
interface ProtoState { spec: Proto; base: Proto; i: number; n: number; gid: number; depth: number; hitT: number; absorbed: number; provoked: boolean;
  aimT: number; aimDir: [number, number]; aimKind: string; sprayT: number; acc: number; rate: number; step: number; spin: number; ghost: boolean;
  lastFire: number; locked: [number, number] | null; next: number; under: boolean; enraged: boolean; trail: number[][];
  /** Time to the secondary weapon's next shot. */
  fire2T: number;
  /** Scratch for the newer flights (a dash's start and end, a hop's start and direction...). */
  way?: number[];
  /** Hatchery: its iris is open. Siphon: what it stole (and the stolen ship hanging under it). */
  open?: boolean; stole?: "wingman" | "weapon"; captive?: THREE.Object3D }
/** Prototype flights that are existing flight patterns. */
const PROTO_MOVES: Record<string, Move> = { dive: "dive", zig: "zigzag", loop: "loop", spiral: "spiral", stagger: "stagger", sweep: "sweep" };
const MAX_COINS = 300;
/** Aim assist: shots and the laser lean toward an enemy at most this far off straight ahead. */
const AIM_CONE = (10 * Math.PI) / 180;
/** Charged super shot: hold primary fire to charge (the guns stop meanwhile), let go to fire one heavy bolt
 *  straight ahead worth SUPER_BONUS x the primaries' damage over the time charged (up to CHARGE_FULL s). */
/** Boss flights handled by Game.bossFlight; the snappy ones follow their target on a stiffer spring. */
const BOSS_FLIGHTS = new Set(["circuit", "scissor", "pendulum", "lunge", "mirror", "orbit", "dive", "drop", "gust", "sink", "advance", "zigzag", "quake", "hop", "bounce", "beat"]);
const SNAPPY_FLIGHTS = new Set(["scissor", "lunge", "dive", "drop", "gust", "zigzag", "hop", "bounce", "beat", "quake"]);
/** The Jackpot Runner escapes this long into its fight (in the lab). In a level it gets as long as its
 *  health would take your guns, about 3.5 times over (not every shot hits, you dodge), within 45-150 s. */
const ESCAPE_AFTER = 45, ESCAPE_SLACK = 3.5, ESCAPE_MAX = 150;
const CHARGE_MIN = 0.3, CHARGE_FULL = 1.5, SUPER_BONUS = 1.5;
/** Coins last this long (blinking for the last 3 s) unless they drift off the bottom first. */
const COIN_LIFE = 16;
interface Pool { obj: LineSegments2; x: number; y: number; r: number; life: number; dps: number }

export type Upgrade = "weapon" | "rapid" | "power" | "shield" | "repair" | "life";
export const UPGRADES: Record<Upgrade, { name: string; color: number }> = {
  weapon: { name: "+1 WEAPON LEVEL", color: 0xff9020 },
  rapid: { name: "FASTER FIRE", color: 0xffe040 },
  power: { name: "+25% DAMAGE", color: 0xff4060 },
  shield: { name: "SHIELD x4", color: 0x30c0ff },
  repair: { name: "REPAIR", color: 0x50ff60 },
  life: { name: "+1 LIFE", color: 0xff60ff },
};
/** The bonuses in the order they are given (then it starts over), the same in every level. */
export const BONUS_ORDER: Upgrade[] = ["weapon", "shield", "rapid", "power", "repair", "weapon", "rapid", "life", "power", "shield", "weapon", "rapid", "power", "repair", "life"];

const MAX_SHOTS = 700, MAX_SPARKS = 1500;
/** Points between bonuses. */
export const BONUS_EVERY = 4000;

export class Game {
  readonly root = new THREE.Group();
  score = 0; lives = 3; hull = 100; weapon = 1; shieldHits = 0;
  /** Metres flown (the run's clock and its result), and seconds played. */
  dist = 0; runTime = 0;
  done = false; over = false; message = ""; messageT = 0;
  bigFight = 0;
  fireRate = 1; damage = 1;
  /** A weekly streak bonus on this run: coins and shop prices multiplied; the damage, fire rate and weapon
   *  level it added (left out when enemies size themselves up to the ship, so the bonus really helps). */
  coinMul = 1; priceMul = 1; bonusDmg = 1; bonusRate = 1; bonusLvl = 0;
  /** The loadout in use: primaries (fire together), secondary and its cooldown, add-ons, hull. */
  primaries: PrimaryKind[] = ["pulse"];
  secondary: SecondaryKind | null = null;
  /** This run's coins, what has been bought (weapons and add-ons owned; ship upgrade counts), weapon upgrades. */
  coins = 0;
  owned = new Set<string>(["pulse"]);
  bought: Record<string, number> = {};
  /** Stackable weapon / add-on upgrades bought this run: "owner.id" -> count (see shop.ts). */
  mods: Record<string, number> = {};
  private coinDrops: Coin[] = [];
  private coinMesh: THREE.InstancedMesh;
  secCool = 0;
  addons: AddonKind[] = [];
  hullKind: HullKind = "falcon";
  maxHull = 100;
  private speedMul = 1;
  /** The ship's hit circles: small for bullets (the core), wider for bumping into enemies (the wings). */
  private hitR = 16; private ramR = 28;
  private shotColor = new THREE.Color(0.4, 1.6, 2.2);
  private fireTs: Record<string, number> = {};
  private missileT = 1; private regenT = 0; private lastHurt = -99; private wingT = 0;
  private wingman: THREE.Object3D; private wingman2: THREE.Object3D; private wingMat: LineMaterial; private wx = 0; private wx2 = 0; private wy = -330;
  private shipLines: LineSegments2 | null = null;
  private laserBeam: THREE.Group; private laserCore: THREE.Mesh; private laserGlow: THREE.Mesh;
  private zaps: Zap[] = []; private zapMat: LineMaterial;
  private pools: Pool[] = []; private poolMat: LineMaterial;
  private waves: Wave[] = [];
  private quietHitT = 0;
  private laserAim = 0;
  private skill: number;
  private waveRng: Rng;
  private ship: THREE.Group; private shipMat: LineMaterial; private flame: THREE.Mesh;
  private sx = 0; private sy = -330; private vx = 0; private vy = 0; private bank = 0;
  private invuln = 2; private dead = 0;
  private shots: Shot[] = []; private eshots: Shot[] = [];
  private shotMesh: THREE.InstancedMesh; private eshotMesh: THREE.InstancedMesh;
  private enemies: Enemy[] = [];
  private sparks: Spark[] = []; private sparkPts: THREE.Points;
  private rings: Ring[] = [];
  private nextWave = 40; private waveIndex = 0; private lastCog = -1e9;
  /** Concept lab: the prototype being spawned, group ids, effects on the ship (slowed, aim jammed), the
   *  speed-up from a drummer, revivals waiting, the last kind destroyed, whether the ship is firing. */
  private revT = 0;
  /** Areas on screen; poison still working on you; static jamming your guns; damage over time not yet dealt. */
  private zones: Zone[] = []; private poisonT = 0; staticT = 0; private dotAcc = 0;
  /** The concept lab: which phase its bosses come in (2: bigger, tougher, angrier). */
  labPhase = 1;
  private protoSpec: Proto | null = null; private protoGid = 0; slowT = 0; private jamT = 0; private buffT = 0;
  private revives: { base: Proto; x: number; y: number; at: number; gid: number; i: number; n: number }[] = [];
  /** Upgrade orbs (dropped by a Gift Prism, a full chorus, a jackpot): fly into one to take it. */
  private gifts: { x: number; y: number; age: number; kind: Upgrade; obj: THREE.Object3D; mat: LineMaterial }[] = [];
  /** Prototype groups that lost a member without you shooting it (no full-chorus bonus). */
  private spoiledGids = new Set<number>();
  private lastKilled: EnemyKind = "drone"; private playerFiring = false;
  /** Waves sent so far: the enemy sequence follows this, so it is the same on every setting. */
  private waveNo = 0;
  private minuteShown = 0;
  private dummy = new THREE.Object3D();
  // Mini-boss
  boss: Boss | null = null;
  private bossIndex = 0;
  // Bonuses
  private bonusIndex = 0;
  /** Score at which the next bonus is given. */
  nextBonus = BONUS_EVERY;
  private groups = new Map<number, WaveGroup>();
  private currentGroup = -1;
  // Tunnels
  tunnel: TunnelRun | null = null;
  flash = 0;
  private tunnelIndex = 0;
  private tunnelStart = 0;
  private portal: { obj: THREE.Group; mats: LineMaterial[]; x: number; y: number } | null = null;
  // Hit-box view (H)
  showHits = false;
  // Gallery demo
  demo: DemoKind | null = null;
  /** Concept lab wave test: waves of the pool's concepts ("pN" enemies or a "cbN" boss), bigger and a level
   *  up every second wave. You fly; the ship still can't be destroyed, but the hits it takes are counted. */
  labWaves: { pool: string[]; mix: boolean } | null = null;
  labWave = 0; labKills = 0; labHits = 0; private labLvl = 1; private labT = 0; private labGap = 0; private labQueue: [number, string][] = [];
  /** Start (a pool) or stop (null) the lab's wave test; it starts over from wave 1. */
  setLabWaves(pool: string[] | null, mix = false) {
    for (const e of [...this.enemies]) this.remove(e);
    if (this.boss) this.removeBoss();
    this.eshots = [];
    this.labWaves = pool && pool.length ? { pool, mix } : null;
    this.labWave = 0; this.labKills = 0; this.labHits = 0; this.labLvl = 1; this.labT = 0; this.labGap = 1; this.labQueue = [];
    this.demoSpawnT = 0.5; this.demoSpawnedAt = this.demoT;
  }
  private demoT = 0; private demoSpawnT = 0; private demoSpawnedAt = 0; private demoPhase = -1;
  /** Gallery: the flight pattern shown now (the enemy's patterns from the levels take turns), and how much
   *  longer the player's own steering has the ship (any move or fire key takes over for a few seconds). */
  private demoMove: Move = "default"; private demoVar = 0; private manualT = 0;
  private shieldRing: LineSegments2;
  private chargeOrb: THREE.Mesh; private chargeRing: LineSegments2;
  /** The last frame's length (guns fire on whole frames, so their real rate depends on it). */
  private frameDt = 1 / 60;
  /** Seconds the super shot has been charging (0 = not charging). */
  charge = 0;
  /** How full the super shot is (0..1), for the HUD and the touch button. */
  get charge01() { return Math.min(1, this.charge / CHARGE_FULL); }
  private hitView = new THREE.Group();

  constructor(readonly level: LevelDef, skill: number, loadout: Loadout = DEFAULT_LOADOUT) {
    this.skill = skill;
    this.waveRng = new Rng(level.seed * 31 + 7);
    this.lives = level.gentle?.endless ? 3 : skill === 0 ? 5 : skill === 2 ? 2 : 3;
    // Ship: a neon outline in the loadout's shape and colour (see applyLoadout).
    this.shipMat = lineMaterial(0xbff8ff, 3, 2.2);
    this.ship = new THREE.Group();
    this.wingMat = lineMaterial(0xbff8ff, 2.5, 2);
    this.wingman = polylines([[[0, 26], [17, -14], [0, -5], [-17, -14]].map(([x, y]) => new THREE.Vector3(x, y, 0)), [[0, 10], [5, -2], [-5, -2]].map(([x, y]) => new THREE.Vector3(x, y, 2))], true, this.wingMat);
    this.wingman.visible = false;
    this.root.add(this.wingman);
    this.wingman2 = this.wingman.clone();
    this.root.add(this.wingman2);
    this.flame = new THREE.Mesh(new THREE.CircleGeometry(9, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.15).multiplyScalar(3), toneMapped: false }));
    this.flame.position.set(0, -36, -2);
    this.ship.add(this.flame);
    this.shieldRing = polylines([circle(54, 40)], true, lineMaterial(0x30c0ff, 2.5, 1.6));
    this.shieldRing.visible = false;
    this.ship.add(this.shieldRing);
    // The super shot charging at the nose: a glowing ball that grows, ringed by a closing circle.
    this.chargeOrb = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.9, 2.6), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.chargeOrb.position.set(0, 48, 1);
    this.chargeOrb.visible = false;
    this.ship.add(this.chargeOrb);
    this.chargeRing = polylines([circle(1, 28)], true, lineMaterial(0xaaf0ff, 2.5, 2));
    this.chargeRing.position.set(0, 48, 1);
    this.chargeRing.visible = false;
    this.ship.add(this.chargeRing);
    // Laser beam: a white core in a red glow, stretched from the nose to what it hits.
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.laserGlow = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.12, 0.35), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.laserCore = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.85, 1.1), toneMapped: false }));
    this.laserCore.position.z = 1;
    this.laserBeam = new THREE.Group();
    this.laserBeam.add(this.laserGlow, this.laserCore);
    this.laserBeam.visible = false;
    this.root.add(this.laserBeam);
    this.zapMat = lineMaterial(0xbb88ff, 3, 2.6);
    this.poolMat = lineMaterial(0xff4a10, 3, 2.2);
    this.root.add(this.ship);
    const mk = (geo: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX_SHOTS);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
      m.setColorAt(0, new THREE.Color()); this.root.add(m); return m;
    };
    this.shotMesh = mk(new THREE.CircleGeometry(1, 12));
    this.coinMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.9, 0.4), toneMapped: false }), MAX_COINS);
    this.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.coinMesh.count = 0; this.coinMesh.frustumCulled = false;
    this.root.add(this.coinMesh);
    this.eshotMesh = mk(new THREE.CircleGeometry(1, 16));
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    sg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    this.sparkPts = new THREE.Points(sg, new THREE.PointsMaterial({ size: 5, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    this.sparkPts.frustumCulled = false;
    this.root.add(this.sparkPts);
    this.root.add(this.hitView);
    this.applyLoadout(loadout, false);
  }

  /** Puts the set-up on the ship: colour (any time), hull (not mid-run). */
  applyLoadout(l: Loadout, midRun: boolean) {
    const c = new THREE.Color(l.color);
    this.shipMat.color.copy(c).multiplyScalar(2.2);
    this.wingMat.color.copy(c).multiplyScalar(2);
    this.shotColor = c.clone().multiplyScalar(2.1);
    if (midRun && this.shipLines) return;
    const h = HULLS[l.hull];
    this.hullKind = l.hull;
    this.maxHull = h.hull; this.hull = h.hull;
    this.speedMul = h.speed; this.hitR = h.hit; this.ramR = h.ram;
    if (this.shipLines) { this.ship.remove(this.shipLines); this.shipLines.geometry.dispose(); }
    this.shipLines = polylines([h.shape.map(([x, y]) => new THREE.Vector3(x, y, 0)), h.canopy.map(([x, y]) => new THREE.Vector3(x, y, 4))], true, this.shipMat);
    this.ship.add(this.shipLines);
  }

  has(a: AddonKind) { return this.addons.includes(a); }
  /** How many of an upgrade have been bought for a weapon / add-on this run. */
  mod(owner: string, id: string) { return this.mods[`${owner}.${id}`] ?? 0; }

  /** Which "minute" of the run this distance is (a minute's worth of flying at the level's speed). */
  get minute() { return Math.floor(this.dist / (this.level.speed * 60)); }
  get difficulty() {
    let d = this.level.startDifficulty + 0.11 * (this.dist / (this.level.speed * 60));
    if (this.skill === 0) d *= 0.6; else if (this.skill === 2) d += 0.3 * clamp(this.minutesIn / HARD_RAMP_MIN, 0, 1);  // (eases in over the first minutes)
    return Math.min(1.6, d);
  }
  /** The first minutes are gentler, so you can get going: 1 at the start, down to 0 after 3 minutes
   *  (half as much on Hard). Fewer waves and shots, slower shots, softer enemies, less damage. */
  get ease() { return clamp(1 - this.dist / (this.level.speed * 60) / 3, 0, 1) * (this.skill === 2 ? 0.5 : 1); }
  /** Minutes flown so far (a minute's worth of distance at the level's speed), not rounded. */
  get minutesIn() { return this.dist / (this.level.speed * 60); }
  get progress() { return clamp(this.dist / this.level.finish, 0, 1); }
  get shipX() { return this.sx; }
  debugShipY() { return this.sy; }

  dispose() {
    if (this.boss) this.removeBoss();
    for (const e of this.enemies) e.mats.forEach(disposeMaterial);
    for (const r of this.rings) disposeMaterial(r.mat);
    disposeMaterial(this.shipMat); disposeMaterial(this.wingMat);
    disposeMaterial(this.shieldRing.material as LineMaterial);
    disposeMaterial(this.zapMat); disposeMaterial(this.poolMat);
    for (const w of this.waves) disposeMaterial(w.mat);
    this.tunnel?.dispose();
    this.portal?.mats.forEach(disposeMaterial);
  }

  private say(m: string, t = 2.2) { this.message = m; this.messageT = t; }

  update(dt: number, input: Input) {
    this.frameDt = clamp(dt, 1 / 240, 0.1);
    this.messageT -= dt;
    this.flash = Math.max(0, this.flash - dt * 1.5);
    if (this.demo) { this.updateDemo(dt, input); return; }
    if (this.done || this.over) { this.afterRun(dt, input); return; }
    this.runTime += dt;
    if (this.tunnel) { this.updateTunnel(dt, input); return; }
    if (!this.boss) this.dist += this.level.speed * dt;  // a boss fight holds the run still
    if (this.minute > this.minuteShown) {
      this.minuteShown = this.minute;
      this.say(`DANGER LEVEL ${this.minute + 1}`);
      sfx("warning", 0, 0.6);
    }
    this.updateShip(dt, input);
    this.updateWaves();
    this.updateOffers();
    this.updatePortal(dt);
    this.updateBoss(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    this.updateCoins(dt);
    this.updateGifts(dt);
    this.updateEffects(dt);
    this.drawHits();
    if (this.dist >= this.level.finish) {
      const bonus = 5000 + (this.level.gentle?.endless ? 0 : this.lives * 5000);
      this.score += bonus;
      this.done = true;
      this.endRng = new Rng(this.level.seed + 7);
      this.say(`FINISH!  +${bonus.toLocaleString("en-US")}`, 2.5);
      sfx("powerUp", 0, 1);
    }
  }

  /** After the run: nothing freezes. Game over: the world goes on without you, waves keep coming and
   *  flying their patterns (nothing can score now). Finish: the field clears, fireworks go up and you can
   *  keep flying. Seconds since the end (main shows the results after a moment). */
  endT = 0;
  private endWaveT = 1.5;
  private endRng = new Rng(1);
  private afterRun(dt: number, input: Input) {
    this.endT += dt;
    if (this.tunnel) { this.updateEffects(dt); return; }
    if (this.over) {
      this.ship.visible = false; this.laserBeam.visible = false; this.wingman.visible = false; this.wingman2.visible = false;
      this.dead = 1;
      this.endWaveT -= dt;
      if (this.endWaveT <= 0 && !this.boss && this.enemies.length < 12) {
        this.endWaveT = this.endRng.range(2.2, 3.4);
        const tiers = this.level.tiers, pool = tiers.slice(0, Math.min(this.minute, tiers.length - 1) + 1).flat().filter((k) => k !== "cog");
        if (pool.length) this.spawnGroup(this.endRng.pick(pool), this.endRng, this.difficulty);
      }
    } else {
      // Finished: fly on freely, untouchable, under fireworks.
      this.invuln = 1;
      this.updateShip(dt, input);
      this.ship.visible = true;
      this.endWaveT -= dt;
      if (this.endWaveT <= 0) {
        this.endWaveT = this.endRng.range(0.25, 0.6);
        const c = new THREE.Color().setHSL(this.endRng.next(), 1, 0.6).multiplyScalar(2.2);
        const x = this.endRng.range(-HALF_W + 150, HALF_W - 150), y = this.endRng.range(-50, HALF_H - 80);
        this.explode(x, y, c, this.endRng.range(0.7, 1.3));
        sfx("boomSmall", x / HALF_W, 0.35, this.endRng.range(0.8, 1.4));
      }
    }
    this.updateBoss(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    this.updateCoins(dt);
    this.updateGifts(dt);
    this.updateEffects(dt);
  }

  // --- Ship ---
  private updateShip(dt: number, input: Input) {
    this.laserBeam.visible = false;
    this.wingman.visible = false;
    this.wingman2.visible = false;
    if (this.dead > 0) {
      this.dead -= dt;
      this.ship.visible = false;
      if (this.dead <= 0) { this.ship.visible = true; this.sx = 0; this.sy = -330; this.hull = this.maxHull; this.invuln = 2.5; }
      return;
    }
    const mv0 = input.move(), mv = this.revT > 0 ? { x: -mv0.x, y: -mv0.y } : mv0;
    this.revT -= dt;
    let speed = 760 * this.speedMul * (this.slowT > 0 ? 0.5 : 1);
    this.slowT -= dt; this.jamT -= dt; this.buffT -= dt;
    if (input.down("ShiftLeft", "ShiftRight")) speed *= 0.45;
    const a = 1 - Math.exp(-dt / 0.07);
    this.vx += (mv.x * speed - this.vx) * a;
    this.vy += (mv.y * speed - this.vy) * a;
    this.sx = clamp(this.sx + this.vx * dt, -HALF_W + 50, HALF_W - 50);
    this.sy = clamp(this.sy + this.vy * dt, -HALF_H + 50, HALF_H - 60);
    this.bank += (clamp(this.vx / 760, -1, 1) * 0.65 - this.bank) * (1 - Math.exp(-dt * 8));
    this.ship.position.set(this.sx, this.sy, 0);
    this.ship.rotation.set(0, this.bank, 0);
    this.invuln -= dt;
    this.ship.visible = this.invuln <= 0 || Math.floor(this.runTime * 12) % 2 === 0;
    this.shieldRing.visible = this.shieldHits > 0;
    this.shieldRing.rotation.z += dt * 2;
    this.flame.scale.setScalar(0.8 + 0.3 * Math.random());
    for (const k in this.fireTs) this.fireTs[k] -= dt;
    this.secCool -= dt;
    this.quietHitT -= dt;
    // Primaries (all of them, together) fire by themselves whenever an enemy is on screen. Holding the fire
    // key (J / Z, a gamepad's right trigger, the FIRE touch button) charges a super shot instead - the guns
    // pause meanwhile - and letting go fires it. (In the gallery the key just fires, as before.)
    const auto = !this.demo && this.targets().length > 0;
    const held = input.fire() && !this.demo && this.dead <= 0;
    if (held) {
      const was = this.charge;
      this.charge = Math.min(CHARGE_FULL, this.charge + dt);
      if (was < CHARGE_FULL && this.charge >= CHARGE_FULL) { sfx("chargeFull", this.sx / HALF_W, 0.5); this.burst(this.sx, this.sy + 48, new THREE.Color(1.4, 2, 2.6), 10, 180); }
      else if (Math.random() < 0.5) { const a = Math.random() * Math.PI * 2, d = 40 + 30 * Math.random(); this.spark(this.sx + Math.cos(a) * d, this.sy + 48 + Math.sin(a) * d, -Math.cos(a) * d * 3, -Math.sin(a) * d * 3, 0.15, new THREE.Color(1.2, 1.8, 2.6)); }
    } else if (this.charge > 0) {
      if (this.charge >= CHARGE_MIN) this.fireSuper(this.charge);
      this.charge = 0;
    }
    const k01 = this.charge01, pulse = 1 + 0.12 * Math.sin(this.runTime * 30);
    this.chargeOrb.visible = this.chargeRing.visible = this.charge > 0 && this.ship.visible;
    this.chargeOrb.scale.setScalar((5 + 13 * k01) * (k01 >= 1 ? pulse : 1));
    this.chargeRing.scale.setScalar(70 - 44 * k01);
    this.chargeRing.rotation.z = this.runTime * 4;
    const firing = (this.demo ? input.fire() : auto) && !held && this.staticT <= 0;
    this.playerFiring = firing || held;
    if (firing) for (const p of this.primaries) this.fireGun(dt, p);
    // Secondary: its own key, then a cooldown.
    if (input.fire2() && this.secondary && this.secCool <= 0) { this.fireGun(dt, this.secondary); this.secCool = this.cooldown(this.secondary); }
    this.updateAddons(dt, firing || (held && auto));  // the wingmen keep shooting while you charge
  }

  /** Damage per second of the primaries firing normally (all of them, at one target), as fireGun deals it. */
  primaryDps(): number {
    const lvl = this.weapon, rate = this.fireRate;
    const dmg = this.damage * (this.primaries.length > 1 ? DUAL_FACTOR : 1);
    // A gun waits for the frame after its reload is up, so its real gap is a whole number of frames.
    const gap = (iv: number) => Math.max(1, Math.ceil(iv / this.frameDt - 1e-6)) * this.frameDt;
    let dps = 0;
    for (const p of this.primaries) {
      if (p === "pulse") {
        const guns = Math.min(8, lvl + this.mod("pulse", "guns"));
        dps += (guns * dmg * PULSE_DMG * (1 + 0.2 * this.mod("pulse", "dmg"))) / gap(0.09 / (rate * 1.15 ** this.mod("pulse", "rate")));
      } else if (p === "laser") {
        dps += (8 + 3.2 * (lvl - 1)) * (1 + 0.2 * this.mod("laser", "dmg")) * rate * dmg;
      } else if (p === "chain") {
        const hits = 1 + (lvl <= 1 ? 1 : lvl <= 3 ? 2 : 3) + this.mod("chain", "jump"), keep = 0.75 + 0.08 * this.mod("chain", "falloff");
        let sum = 0; for (let j = 0; j < hits; j++) sum += keep ** j;
        dps += (3.4 * (1 + 0.2 * this.mod("chain", "dmg")) * dmg * sum) / gap(0.36 / (rate * 1.15 ** this.mod("chain", "rate")));
      }
    }
    return dps;
  }

  /** Lets the charged super shot go: one heavy bolt straight ahead (barely any aim help), all in one hit. */
  private fireSuper(t: number) {
    const k = Math.min(1, t / CHARGE_FULL), nx = this.sx, ny = this.sy + 48;
    const dmg = SUPER_BONUS * this.primaryDps() * Math.min(t, CHARGE_FULL);
    const a = this.aimAngle(nx, ny) * 0.3;
    const wk: WeaponKind = this.primaries[0] ?? "pulse";
    this.shots.push({ x: nx, y: ny, vx: Math.sin(a) * 1500, vy: Math.cos(a) * 1500, r: 9 + 11 * k, color: new THREE.Color(1.4 + k, 1.9, 2.6), dmg, life: 1.4, kind: "super", wk });
    this.burst(nx, ny, new THREE.Color(1.4, 2, 2.6), 8 + Math.round(10 * k), 260);
    this.vy -= 160 * k;  // a little kick back
    sfx("superShot", this.sx / HALF_W, 0.5 + 0.4 * k, 1.3 - 0.4 * k);
  }

  /** Aim assist: the angle (0 = straight up) toward the nearest enemy within ~10 degrees ahead, else 0. */
  private aimAngle(x: number, y: number): number {
    if (this.jamT > 0) return 0;  // a signal jammer switches the aim help off
    let best = 0, bestScore = Infinity;
    for (const t of this.targets()) {
      if (t.shielded) continue;
      const dx = t.x - x, dy = t.y - y;
      if (dy < 20 || dy > 1100) continue;
      const a = Math.atan2(dx, dy);
      const slack = Math.atan2(t.r, Math.hypot(dx, dy));  // big targets count from their edge
      const off = Math.max(0, Math.abs(a) - slack);
      if (off > AIM_CONE) continue;
      const score = off * 600 + Math.hypot(dx, dy) * 0.3;  // prefer what's most in line, then nearest
      if (score < bestScore) { bestScore = score; best = clamp(a, -AIM_CONE, AIM_CONE); }
    }
    return best;
  }

  /** The secondary's cooldown, with its upgrades and fire rate. */
  cooldown(s: SecondaryKind) { return (COOLDOWN[s] * 0.85 ** this.mod(s, "cool")) / this.fireRate; }

  // --- Add-ons ---
  private updateAddons(dt: number, firing: boolean) {
    // Homing missiles fire by themselves whenever there is something to hit.
    this.missileT -= dt;
    if (this.has("missiles") && this.missileT <= 0 && this.targets().some((t) => !t.shielded)) { this.fireGun(dt, "missile"); this.missileT = (MISSILE_EVERY * 0.85 ** this.mod("missiles", "reload")) / this.fireRate; }
    // Shield regen: a shield hit every 12 s, up to 2.
    if (this.has("regen") && this.shieldHits < 2 + this.mod("regen", "cap")) {
      this.regenT += dt;
      if (this.regenT >= 12 - 3 * this.mod("regen", "speed")) { this.regenT = 0; this.shieldHits++; sfx("shield", this.sx / HALF_W, 0.3, 1.4); this.burst(this.sx, this.sy, new THREE.Color(0.4, 1.2, 2), 8, 160); }
    } else this.regenT = 0;
    // Repair drone: after 3 s without a hit, the hull mends.
    const rp = this.mod("repair", "speed");
    if (this.has("repair") && this.runTime - this.lastHurt > 3 - rp && this.hull < this.maxHull) {
      this.hull = Math.min(this.maxHull, this.hull + 5 * (1 + rp) * dt);
      if (Math.random() < 0.15) this.spark(this.sx + (Math.random() - 0.5) * 50, this.sy - 20, 0, 80, 0.4, new THREE.Color(0.4, 2, 0.6));
    }
    // Wingman: a small drone trailing at your right (and a second on the left, if bought) that fires along with you.
    const twin = this.mod("wingman", "twin") > 0;
    this.wingman2.visible = false;
    if (this.has("wingman")) {
      const k = 1 - Math.exp(-dt * 12);
      this.wx += (this.sx + 85 - this.wx) * k; this.wy += (this.sy - 14 - this.wy) * k;
      this.wx2 += (this.sx - 85 - this.wx2) * k;
      this.wingman.visible = this.ship.visible;
      this.wingman.position.set(this.wx, this.wy, 0);
      this.wingman.rotation.z = Math.sin(this.runTime * 3) * 0.15;
      this.wingman2.visible = twin && this.ship.visible;
      this.wingman2.position.set(this.wx2, this.wy, 0);
      this.wingman2.rotation.z = -Math.sin(this.runTime * 3) * 0.15;
      this.wingT -= dt;
      if (firing && this.wingT <= 0) {
        this.wingT = 0.2 / (this.fireRate * 1.2 ** this.mod("wingman", "rate"));
        const d = 0.6 * this.damage * (1 + 0.3 * this.mod("wingman", "dmg"));
        const shoot = (x: number) => { const a = this.aimAngle(x, this.wy + 22); this.shots.push({ x, y: this.wy + 22, vx: Math.sin(a) * 1800, vy: Math.cos(a) * 1800, r: 4.5, color: this.shotColor, dmg: d, life: 1 }); };
        shoot(this.wx);
        if (twin) shoot(this.wx2);
      }
    } else { this.wx = this.sx; this.wx2 = this.sx; this.wy = this.sy; }
  }

  private fireGun(dt: number, kind: WeaponKind) {
    const lvl = this.weapon, nx = this.sx, ny = this.sy + 40, pan = this.sx / HALF_W;
    const rate = this.fireRate;
    // Two primaries share the work.
    const dmg = this.damage * ((kind === "pulse" || kind === "laser" || kind === "chain") && this.primaries.length > 1 ? DUAL_FACTOR : 1);
    switch (kind) {
      case "pulse": {
        if ((this.fireTs.pulse ?? 0) > 0) return;
        this.fireTs.pulse = 0.09 / (rate * 1.15 ** this.mod("pulse", "rate"));
        // Guns side by side (weapon level + bought guns); a slight fan from 3 guns, wider with upgrades.
        const guns = Math.min(8, lvl + this.mod("pulse", "guns"));
        const spread = (guns >= 3 ? 5 : 0) + (guns >= 2 ? 4 * this.mod("pulse", "spread") : 0);
        const d = dmg * PULSE_DMG * (1 + 0.2 * this.mod("pulse", "dmg")), pierce = this.mod("pulse", "pierce");
        const aim = this.aimAngle(nx, ny);  // aim assist: the volley leans toward the nearest enemy ahead
        for (let i = 0; i < guns; i++) {
          const off = i - (guns - 1) / 2;
          const ang = aim + off * spread * (Math.PI / 180);
          this.shots.push({ x: nx + off * 14, y: ny, vx: Math.sin(ang) * 1900, vy: Math.cos(ang) * 1900, r: 6, color: this.shotColor, dmg: d, life: 1, pierce });
        }
        sfx("playerShot", pan, 0.6);
        return;
      }
      case "laser": {
        // A continuous beam ahead (leaning toward the nearest enemy, smoothly): it stops at the first thing
        // in its way and burns it (with pierce upgrades it burns through to the next ones too).
        this.laserAim += (this.aimAngle(nx, ny) - this.laserAim) * (1 - Math.exp(-dt * 12));
        const a = this.laserAim, sa = Math.sin(a), ca = Math.cos(a);
        const half = (4 + 2.5 * lvl) * (1 + 0.3 * this.mod("laser", "width"));
        const inBeam: { t: Target; d: number }[] = [];
        for (const t of this.targets()) {
          const rx = t.x - nx, ry = t.y - ny;
          const along = rx * sa + ry * ca, across = rx * ca - ry * sa;  // in the beam's own frame
          if (along < -t.r || Math.abs(across) > t.r + half) continue;
          inBeam.push({ t, d: Math.max(0, along - Math.sqrt(Math.max(0, (t.r + half) ** 2 - across ** 2)) * 0.8) });
        }
        inBeam.sort((p, q) => p.d - q.d);
        const burned = inBeam.slice(0, 1 + this.mod("laser", "pierce"));
        const full = (HALF_H + 60 - ny) / Math.max(0.3, ca);
        const len = burned.length > this.mod("laser", "pierce") ? burned[burned.length - 1].d : full;
        const hit = burned.length > 0;
        const flick = 0.85 + 0.3 * Math.random();
        this.laserBeam.visible = true;
        this.laserBeam.position.set(nx, ny, 3);
        this.laserBeam.rotation.z = -a;
        this.laserGlow.scale.set(half * 1.6 * flick, len, 1);
        this.laserCore.scale.set(half * 0.4, len, 1);
        if (hit) {
          for (const b of burned) b.t.hit((8 + 3.2 * (lvl - 1)) * (1 + 0.2 * this.mod("laser", "dmg")) * rate * dmg * dt, true, "laser");
          if (Math.random() < 0.6) this.spark(nx + sa * burned[0].d, ny + ca * burned[0].d, -sa * 200, -ca * 200, 0.25, new THREE.Color(2.4, 0.6, 1));
        }
        sfx("laser", pan, 0.35, 1.6);
        return;
      }
      case "missile": {
        // A volley of missiles that fan out, then find their own targets.
        const count = Math.min(9, lvl + this.mod("missiles", "count")), md = 3.5 * dmg * (1 + 0.25 * this.mod("missiles", "dmg")), blast = 45 * this.mod("missiles", "blast");
        for (let i = 0; i < count; i++) {
          const off = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
          this.shots.push({ x: nx + off * 20, y: ny - 10, vx: off * 420, vy: 380, r: 5, color: new THREE.Color(2.2, 1.3, 0.4), dmg: md, life: 2.4, kind: "missile", target: null, blast });
        }
        sfx("missile", pan, 0.5);
        return;
      }
      case "lava": {
        // A slow ball of lava that bursts over an area and leaves a burning pool.
        // Upgrades: damage, side balls angled out.
        const ld = (8 + 4 * lvl) * 2.5 * (1 + 0.25 * this.mod("lava", "dmg")) * dmg, balls = this.mod("lava", "balls");
        for (let i = -balls; i <= balls; i++) {
          const a = (i * 13 * Math.PI) / 180;
          this.shots.push({ x: nx, y: ny, vx: Math.sin(a) * 900, vy: Math.cos(a) * 900, r: 13 + 1.5 * lvl, color: new THREE.Color(2.6, 0.7, 0.15), dmg: ld, life: 0.75, kind: "lava" });
        }
        sfx("lava", pan, 0.6);
        return;
      }
      case "shock": {
        // A shockwave rolling out; whatever it reaches takes a hit, harder the closer it is.
        // A half ring ahead; wider-arc upgrades bend it round (two make a full ring around the ship).
        const full = this.mod("shock", "arc") >= 2;
        const half = Math.PI / 2 + (this.mod("shock", "arc") * Math.PI) / 4;
        const mat = lineMaterial(0x55ffdd, 4, 2.4, 0.99);
        const n = full ? 48 : 32 + 8 * this.mod("shock", "arc");
        const arc = Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI / 2 - half + (i / n) * half * 2; return new THREE.Vector3(Math.cos(a), Math.sin(a), 0); });
        const obj = polylines([arc, arc.map((v) => v.clone().multiplyScalar(0.94))], full, mat);
        const oy = full ? this.sy : ny - 20;
        obj.position.set(nx, oy, 3);
        obj.scale.setScalar(20);
        this.root.add(obj);
        this.waves.push({ obj, mat, x: nx, y: oy, r: 20, max: (300 + 40 * lvl) * (1 + 0.2 * this.mod("shock", "range")), dmg: (9 + 4 * lvl) * 2.5 * (1 + 0.25 * this.mod("shock", "dmg")) * dmg, half, hit: new Set() });
        sfx("shock", pan, 0.55);
        return;
      }
      case "chain": {
        // A bolt to the nearest enemy ahead that jumps on to 1-3 more nearby (more and longer jumps per level), 25% weaker per jump.
        if ((this.fireTs.chain ?? 0) > 0) return;
        this.fireTs.chain = 0.36 / (rate * 1.15 ** this.mod("chain", "rate"));
        const all = this.targets().filter((t) => !t.shielded);
        let from: [number, number] = [nx, ny];
        const path: THREE.Vector3[] = [new THREE.Vector3(nx, ny, 4)];
        const used = new Set<Target>();
        // The first bolt only reaches enemies in a narrow cone ahead (wider and longer with range upgrades).
        const rm = 1 + 0.25 * this.mod("chain", "reach");
        const cone = ((20 + 6 * this.mod("chain", "reach")) * Math.PI) / 180, first = (420 + 40 * lvl) * rm;
        const hits = 1 + (lvl <= 1 ? 1 : lvl <= 3 ? 2 : 3) + this.mod("chain", "jump"), reach = (160 + 40 * lvl) * rm;
        const keep = 0.75 + 0.08 * this.mod("chain", "falloff"), cd = 3.4 * (1 + 0.2 * this.mod("chain", "dmg"));
        for (let j = 0; j < hits; j++) {
          let best: Target | null = null, bd = j === 0 ? first : reach;
          for (const t of all) {
            if (used.has(t)) continue;
            if (j === 0) {
              const dx = t.x - nx, dy = t.y - ny;
              if (dy < 0 || Math.abs(Math.atan2(dx, dy)) - Math.atan2(t.r, Math.hypot(dx, dy)) > cone) continue;
            }
            const d = Math.hypot(t.x - from[0], t.y - from[1]) - t.r;
            if (d < bd) { bd = d; best = t; }
          }
          if (!best) break;
          used.add(best);
          // A jagged bolt from here to there.
          const [x0, y0] = from, x1 = best.x, y1 = best.y, segs = 6;
          for (let k = 1; k <= segs; k++) {
            const f = k / segs, jit = k === segs ? 0 : 22;
            path.push(new THREE.Vector3(x0 + (x1 - x0) * f + (Math.random() - 0.5) * jit, y0 + (y1 - y0) * f + (Math.random() - 0.5) * jit, 4));
          }
          best.hit(cd * dmg * keep ** j, false, "chain");
          this.burst(x1, y1, new THREE.Color(1.6, 1, 2.6), 5, 220);
          from = [x1, y1];
        }
        if (path.length > 1) {
          const obj = polylines([path], false, this.zapMat);
          this.root.add(obj);
          this.zaps.push({ obj, life: 0.12 });
          sfx("lightning", pan, 0.35);
        } else {
          // Nothing in reach: a short fizzle ahead.
          this.spark(nx, ny + 10, 0, 300, 0.15, new THREE.Color(1.4, 1, 2.4));
        }
        return;
      }
    }
  }

  /** Everything the ship's weapons can hit right now (enemies on screen, mini-boss parts). */
  private targets(): Target[] {
    const out: Target[] = [];
    for (const e of this.enemies) {
      if (e.dying > 0 || e.y > HALF_H + e.r * 0.3 || e.pr?.ghost) continue;
      out.push({ ref: e, get x() { return e.x; }, get y() { return e.y; }, r: e.r, shielded: false, alive: () => e.dying <= 0 && this.enemies.includes(e), hit: (d, q, w) => this.hitEnemy(e, d, q, w) });
    }
    const b = this.boss;
    if (b) for (const p of b.parts) {
      if (!p.alive || b.y + p.oy > HALF_H + p.r * 0.3) continue;
      out.push({ ref: p, get x() { return b.x + p.ox; }, get y() { return b.y + p.oy; }, r: p.r, shielded: p.stage > b.stage || b.hidden, alive: () => p.alive && this.boss === b, hit: (d, q, w) => { if (this.boss === b && p.alive) this.hitPart(p, d, b.x + p.ox, b.y + p.oy, q, w); } });
    }
    return out;
  }

  /** Area damage: everything within reach of (x, y). */
  private blast(x: number, y: number, r: number, dmg: number, quiet: boolean, kind: WeaponKind) {
    for (const t of this.targets()) if (Math.hypot(t.x - x, t.y - y) < r + t.r) t.hit(dmg, quiet, kind);
  }

  private lavaBurst(s: Shot) {
    if (s.done) return;
    s.done = true; s.life = 0;
    const lvl = this.weapon, r = (90 + 15 * lvl) * (1 + 0.2 * this.mod("lava", "radius"));
    this.blast(s.x, s.y, r, s.dmg, false, "lava");
    this.explode(s.x, s.y, new THREE.Color(2.6, 0.8, 0.2), 1.1);
    for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, sp = r * (1.5 + Math.random() * 2); this.spark(s.x, s.y, Math.cos(a) * sp, Math.sin(a) * sp, 0.4, new THREE.Color(2.6, 0.5 + Math.random(), 0.1)); }
    // A burning pool that keeps hurting for a while.
    const pr = r * 0.7;
    const obj = polylines([circle(pr, 36), circle(pr * 0.6, 28)], true, this.poolMat);
    obj.position.set(s.x, s.y, 1);
    this.root.add(obj);
    this.pools.push({ obj, x: s.x, y: s.y, r: pr, life: 2 * (1 + 0.5 * this.mod("lava", "pool")), dps: (8 + 3 * lvl) * (1 + 0.25 * this.mod("lava", "dmg")) * this.damage });
  }

  private spark(x: number, y: number, vx: number, vy: number, life: number, color: THREE.Color) {
    if (this.sparks.length >= MAX_SPARKS) return;
    this.sparks.push({ pos: new THREE.Vector3(x, y, 5), vel: new THREE.Vector3(vx, vy, 0), life: 0, max: life, color });
  }

  /** Bolts fade, pools burn out. */
  private updateWeaponFx(dt: number) {
    for (const w of [...this.waves]) {
      w.r += 950 * dt;
      const f = Math.min(1, w.r / w.max);
      w.obj.scale.setScalar(w.r);
      w.mat.opacity = 1 - f * 0.85;
      for (const t of this.targets()) {
        if (w.hit.has(t.ref)) continue;
        const d = Math.hypot(t.x - w.x, t.y - w.y);
        if (d - t.r > w.r) continue;  // not reached yet
        if (w.half < Math.PI && Math.abs(Math.atan2(t.x - w.x, t.y - w.y)) > w.half + Math.atan2(t.r, Math.max(1, d))) continue;  // outside its arc
        w.hit.add(t.ref);
        t.hit(w.dmg * (1 - 0.75 * Math.min(1, d / w.max)), false, "shock");  // full strength close by, a quarter at the edge
        this.burst(t.x, t.y, new THREE.Color(0.6, 2, 1.8), 6, 240);
      }
      if (w.r >= w.max) { this.root.remove(w.obj); w.obj.geometry.dispose(); disposeMaterial(w.mat); this.waves.splice(this.waves.indexOf(w), 1); }
    }
    for (const z of [...this.zaps]) {
      z.life -= dt;
      if (z.life <= 0) { this.root.remove(z.obj); z.obj.geometry.dispose(); this.zaps.splice(this.zaps.indexOf(z), 1); }
    }
    for (const p of [...this.pools]) {
      p.life -= dt;
      p.obj.rotation.z += dt * 1.5;
      p.obj.scale.setScalar(0.9 + 0.1 * Math.sin(p.life * 20));
      if (Math.random() < 0.5) { const a = Math.random() * Math.PI * 2, d = Math.random() * p.r; this.spark(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 0, 60, 0.35, new THREE.Color(2.4, 0.6, 0.1)); }
      this.blast(p.x, p.y, p.r, p.dps * dt, true, "lava");
      if (p.life <= 0) { this.root.remove(p.obj); p.obj.geometry.dispose(); this.pools.splice(this.pools.indexOf(p), 1); }
    }
  }

  private loseLife() {
    if (this.level.gentle?.endless) return;
    this.lives--;
    if (this.lives <= 0) { this.over = true; this.endRng = new Rng(this.level.seed + this.waveIndex); this.say("RUN OVER", 2); }
  }

  hurt(dmg: number, dot = false) {
    if (this.dead > 0 || (!dot && this.invuln > 0) || this.over) return;
    if (dot) return this.dotHurt(dmg);
    if (this.shieldHits > 0) { this.shieldHits--; this.invuln = 0.3; sfx("shield", this.sx / HALF_W); this.burst(this.sx, this.sy, new THREE.Color(0.4, 1.2, 2), 10, 260); return; }
    if (this.demo) { if (this.labWaves) this.labHits++; this.invuln = 0.4; sfx("hurt", this.sx / HALF_W, 0.5); this.burst(this.sx, this.sy, new THREE.Color(0.5, 0.9, 1.4), 12, 300); return; }  // the gallery ship can't die
    const scale = (this.skill === 0 ? 0.6 : this.skill === 2 ? 1.3 : 1) * (this.level.gentle?.damage ?? 1) * (this.level.harm ?? 1) * (1 - 0.35 * this.ease);
    this.hull -= dmg * scale;
    this.lastHurt = this.runTime;
    this.invuln = 0.4;
    sfx("hurt", this.sx / HALF_W, 0.8);
    this.burst(this.sx, this.sy, new THREE.Color(0.5, 0.9, 1.4), 12, 300);
    if (this.hull <= 0) {
      this.explode(this.sx, this.sy, new THREE.Color(0.6, 1.4, 2), 2.2);
      this.dead = 1.6;
      this.weapon = Math.max(1, this.weapon - 1);
      this.loseLife();
    }
  }

  // --- Waves: scheduled by distance, from the level's seed ---
  private updateWaves() {
    if (this.dist < this.nextWave || this.portal || this.boss) return;
    const d = this.difficulty;
    const r = this.waveRng;
    const skillWave = this.skill === 0 ? 1.35 : this.skill === 2 ? 0.85 : 1;
    const gapSeconds = Math.max(1.2, 3.3 - 1.7 * Math.min(d, 1.2)) * skillWave * (this.level.gentle?.waves ?? 1) * (1 + 0.5 * this.ease);
    this.nextWave = this.dist + gapSeconds * this.level.speed;
    // The kinds unlocked so far, the newest more likely.
    // Which kinds, how many groups and how big follow the wave count (a step every WAVES_PER_STEP waves),
    // so Easy, Normal and Hard meet the same waves in the same order (Easy just ends sooner).
    const tiers = this.level.tiers, step = Math.floor(this.waveNo / WAVES_PER_STEP), sd = this.level.startDifficulty + 0.11 * (this.waveNo / WAVES_PER_STEP);
    this.waveNo++;
    const unlocked = Math.min(step, tiers.length - 1);
    const pool: WaveKind[] = [];
    for (let i = 0; i <= unlocked; i++) for (const k of tiers[i]) for (let w = 0; w < (i === unlocked ? 3 : 2); w++) pool.push(k);
    const groups = sd > 0.7 && r.chance(Math.min(0.6, (sd - 0.7) * 1.2)) ? 2 : 1;  // later: two groups at once
    for (let gI = 0; gI < groups; gI++) {
      let kind = r.pick(pool);
      if (kind === "cog" && this.waveNo - this.lastCog < 12) kind = tiers[0][0];
      if (kind === "cog") this.lastCog = this.waveNo;
      this.spawnGroup(kind, r, sd);
    }
  }

  private spawnGroup(kind: WaveKind, r: Rng, d: number) {
    this.spawnGroupInner(kind, r, d);
    this.currentGroup = -1;
  }

  private spawnGroupInner(kind: WaveKind, r: Rng, d: number) {
    const top = HALF_H + 80;
    const lane = r.range(-HALF_W + 220, HALF_W - 220);
    const extra = d > 0.9 ? 1 : 0;  // bigger groups later
    const add = (k: EnemyKind, x: number, y: number, side = 1, param = 0) => this.spawnOne(k, x, y, side, param);
    this.waveIndex++;
    this.currentGroup = this.waveIndex;
    this.groups.set(this.currentGroup, { alive: 0, value: 0, spoiled: false });
    if (kind.startsWith("p")) { const sp = PROTOS[+kind.slice(1)]; if (sp) this.spawnProtoGroup(sp); return; }
    switch (kind) {
      case "drone": {
        const n = (this.ease > 0.5 ? 3 : 4) + extra * 2, mv = this.level.moves?.drone, s = r.chance(0.5) ? 1 : -1;
        const f = this.level.formation ?? "column";
        for (let i = 0; i < n; i++) {
          if (mv === "sweep") add("drone", -s * (HALF_W + 60 + i * 100), HALF_H - 150 - (i % 2) * 90, s);
          else if (f === "v") { const m = (n - 1) / 2; add("drone", clamp(lane + (i - m) * 95, -HALF_W + 80, HALF_W - 80), top + Math.abs(i - m) * 95, i < m ? -1 : 1); }
          else if (f === "wall") add("drone", -HALF_W + 140 + (i * (2 * HALF_W - 280)) / Math.max(1, n - 1), top + (i % 2) * 50, i % 2 ? 1 : -1);
          else if (f === "pincer") add("drone", (i % 2 ? 1 : -1) * (HALF_W - 150), top + Math.floor(i / 2) * 130, i % 2 ? -1 : 1);
          else add("drone", lane, top + i * 140, s);
        }
        break;
      }
      case "prism": for (let i = 0; i < 2 + extra; i++) add("prism", clamp(lane + (i - 0.5) * 300, -HALF_W + 150, HALF_W - 150), top + i * 90, i % 2 ? -1 : 1); break;
      case "comet": { const s = r.chance(0.5) ? 1 : -1; for (let i = 0; i < 4 + extra * 2; i++) add("comet", -s * (HALF_W - 120) + s * i * 70, top + i * 120, s); break; }
      case "gunship": { const s = r.chance(0.5) ? 1 : -1; add("gunship", s * (HALF_W + 100), HALF_H - 120, s); if (extra || r.chance(0.4)) add("gunship", -s * (HALF_W + 100), HALF_H - 240, -s); break; }
      case "jelly": { const n = 3 + extra; for (let i = 0; i < n; i++) add("jelly", (i - (n - 1) / 2) * 280 + r.range(-40, 40), top + (i % 2) * 120, i % 2 ? 1 : -1); break; }
      case "worm": { const s = r.chance(0.5) ? 1 : -1; for (let i = 0; i < 7 + extra * 2; i++) add("worm", clamp(lane, -HALF_W + 400, HALF_W - 400), top, s, i); break; }
      case "zapper": for (let i = 0; i < 2 + extra; i++) add("zapper", clamp(lane + (i - 0.5) * 260, -HALF_W + 200, HALF_W - 200), top + i * 110, i % 2 ? -1 : 1); break;
      case "orbiter": {
        const x = clamp(lane, -HALF_W + 260, HALF_W - 260), core = this.spawnOne("orbiter", x, top + 80, r.chance(0.5) ? 1 : -1);
        for (let i = 0; i < 3; i++) { const nd = this.spawnOne("node", x, top + 80, i % 2 ? 1 : -1, (i * Math.PI * 2) / 3); nd.link = core; }
        break;
      }
      case "fighter": add("fighter", -HALF_W + 120, top + 40, 1); add("fighter", HALF_W - 120, top + 150, -1); if (extra) add("fighter", 0, top + 260, r.chance(0.5) ? 1 : -1); break;
      case "burster": { const s = r.chance(0.5) ? 1 : -1; for (let i = 0; i < 3 + extra; i++) add("burster", clamp(lane + (i - 1) * 200, -HALF_W + 120, HALF_W - 120), top + i * 120, i % 2 ? -s : s); break; }
      case "splitter": add("splitter", lane - 130, top, 1); add("splitter", lane + 130, top + 160, -1); if (extra) add("splitter", lane, top + 300, 1); break;
      case "blinker": for (let i = 0; i < 2 + extra; i++) add("blinker", clamp(lane + (i - 0.5) * 280, -HALF_W + 150, HALF_W - 150), top + i * 100); break;
      case "rock": for (let i = 0; i < 5 + extra * 2; i++) add("rock", r.range(-HALF_W + 100, HALF_W - 100), top + i * 120, r.chance(0.5) ? 1 : -1, r.range(0, 60)); break;
      case "cog": add("cog", clamp(lane, -HALF_W + 330, HALF_W - 330), top + 280, r.chance(0.5) ? 1 : -1); break;
    }
  }

  /** One enemy of the current wave (its seed from the level, the wave and how many are out). */
  private spawnOne(k: EnemyKind, x: number, y: number, side = 1, param = 0) {
    return this.spawn(k, x, y, side, param, false, this.level.seed * 1000003 + this.waveIndex * 97 + this.enemies.length);
  }

  private spawn(kind: EnemyKind, x: number, y: number, side = 1, param = 0, fragment = false, seed = 1): Enemy {
    const rng = new Rng(seed);
    const g = new THREE.Group();
    const mats: LineMaterial[] = [];
    const M = (c: number, w: number, i = 2.4) => { const m = lineMaterial(c, w, i); mats.push(m); return m; };
    let color = 0xff3030, hp = 3, r = 34, score = 100, fireMin = 1.6, fireMax = 2.8, spin = 2.4;
    switch (kind) {
      case "drone": color = 0xff2020; g.add(wire(new THREE.TetrahedronGeometry(42), M(color, 3))); r = 36; score = 50; spin = 2.4; break;
      case "fighter": color = 0x33ff66; g.add(polylines([cross(46, 15)], true, M(color, 3))); r = 42; hp = 8; score = 200; fireMin = 1.1; fireMax = 1.5; spin = 3.5; break;
      case "burster": color = 0xff7390; g.add(polylines([star(5, 56, 0.38), polygon(5, 20)], true, M(color, 3))); hp = 12; score = 250; r = 46; fireMin = 1.4; fireMax = 1.9; spin = 4; break;
      case "splitter": color = 0xbfff33; g.add(wire(new THREE.IcosahedronGeometry(fragment ? 26 : 46), M(color, fragment ? 2 : 3))); hp = fragment ? 3 : 10; r = fragment ? 24 : 42; score = fragment ? 30 : 120; spin = 2.8; break;
      case "blinker": color = 0x99ffff; { const o = wire(new THREE.OctahedronGeometry(36), M(color, 3)); o.scale.set(0.8, 1.4, 0.8); g.add(o); } r = 38; hp = 9; score = 300; fireMin = 99; fireMax = 99; spin = 3.5; break;
      case "rock": color = 0x9966ff; g.add(wire(new THREE.IcosahedronGeometry(48, 0), M(color, 2.5, 1.8))); hp = 6; r = 44; score = 40; fireMin = 99; fireMax = 99; spin = 1.2; break;
      case "cog": color = 0xffa020; g.add(polylines([cog(16, 250, 0.86), circle(150, 48), polygon(6, 60)], true, M(color, 4, 2))); hp = 70; r = 238; score = 1500; fireMin = 2.4; fireMax = 3; spin = 0.4; break;
      case "prism": color = 0x66e0ff; g.add(wire(new THREE.CylinderGeometry(30, 30, 72, 6), M(color, 3))); r = 40; hp = 14; score = 280; fireMin = 1.2; fireMax = 1.6; spin = 1.6; break;
      case "comet": {
        color = 0xffdd88; const m = M(color, 3);
        g.add(polylines([circle(20, 16)], true, m), polylines([vv([[-14, 6], [-30, 90]]), vv([[0, 20], [0, 120]]), vv([[14, 6], [30, 90]])], false, M(color, 2, 1.6)));
        g.rotation.z = Math.atan2(side * 440, 700); r = 30; hp = 5; score = 90; fireMin = 99; fireMax = 99; break;
      }
      case "gunship": {
        color = 0xff3366;
        g.add(polylines([vv([[-56, -10], [56, -10], [40, 20], [-40, 20]]), vv([[-56, -10], [-80, -34], [-40, -10]]), vv([[56, -10], [80, -34], [40, -10]]), circle(12, 12)], true, M(color, 3)));
        r = 52; hp = 22; score = 350; fireMin = 1.0; fireMax = 1.4; break;
      }
      case "jelly": {
        color = 0xff77dd; const bell: THREE.Vector3[] = [];
        for (let a = 0; a <= 14; a++) { const th = Math.PI * (a / 14); bell.push(new THREE.Vector3(Math.cos(th) * 42, Math.sin(th) * 34, 0)); }
        const ten = [-2, -1, 0, 1, 2].map((t) => vv(Array.from({ length: 6 }, (_, s) => [t * 15 + 6 * Math.sin(s + t), -s * 13])));
        g.add(polylines([bell], true, M(color, 3)), polylines(ten, false, M(color, 2, 1.8)));
        r = 42; hp = 12; score = 200; fireMin = 2.6; fireMax = 3.4; break;
      }
      case "worm": {
        color = 0xffaa33;
        g.add(param === 0 ? polylines([polygon(6, 34), polygon(3, 16)], true, M(color, 3)) : polylines([circle(24, 16), polygon(4, 12)], true, M(color, 2.6, 2)));
        r = param === 0 ? 34 : 26; hp = param === 0 ? 10 : 6; score = param === 0 ? 200 : 60; fireMin = 1.4; fireMax = 1.9; break;
      }
      case "zapper": {
        color = 0xffff66;
        g.add(polylines([polygon(4, 36), vv([[-8, 30], [10, 6], [-10, -4], [8, -30]])], [true, false], M(color, 3)));
        r = 34; hp = 9; score = 220; fireMin = 1.4; fireMax = 2; spin = 2; break;
      }
      case "orbiter": color = 0x66ff66; g.add(polylines([circle(44, 32), polygon(8, 30), circle(12, 12)], true, M(color, 3))); r = 44; hp = 26; score = 400; fireMin = 1.6; fireMax = 2.1; spin = 1; break;
      case "squid": {
        color = 0xc070ff; const m = M(color, 2.4);
        g.add(polylines([vv([[0, 24], [12, 2], [9, -8], [-9, -8], [-12, 2]])], true, m), polylines([-1, -0.35, 0.35, 1].map((t) => vv([[t * 8, -8], [t * 10 + 3, -18], [t * 12 - 2, -30]])), false, M(color, 1.8, 1.8)));
        r = 20; hp = 4; score = 50; fireMin = 99; fireMax = 99; break;
      }
      case "interceptor": color = 0x5fd0ff; g.add(polylines([vv([[0, 24], [17, -12], [0, -4], [-17, -12]])], true, M(color, 2.6))); r = 20; hp = 5; score = 70; fireMin = 1.0; fireMax = 1.5; break;
      case "wasp": {
        color = 0xffc23a; const m = M(color, 2.4);
        g.add(polylines([vv(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * 9, Math.sin(a) * 15]; }))], true, m),
          polylines([vv([[-9, 2], [9, 2]]), vv([[-8, -5], [8, -5]]), vv([[0, -15], [0, -24]]), vv([[-5, 6], [-22, 16], [-8, 0]]), vv([[5, 6], [22, 16], [8, 0]])], false, m));
        r = 18; hp = 4; score = 60; fireMin = 99; fireMax = 99; break;
      }
      case "turtlet": {
        // A tiny turtle (head forward along +y): shell with spokes, a head, four feet, a pointed tail.
        color = rng.pick([0xff5fa8, 0xa070ff, 0x33d6e0]); const m = M(color, 2.2);
        const head = vv(Array.from({ length: 7 }, (_, i) => { const a = (i / 6) * Math.PI; return [Math.cos(a) * 7, 14 + Math.sin(a) * 7]; }));
        g.add(polylines([circle(15, 16), ...[[-13, 10], [13, 10], [-13, -10], [13, -10]].map(([fx, fy]) => circle(3.5, 8).map((v) => new THREE.Vector3(v.x + fx, v.y + fy, 0)))], true, m),
          polylines([head, vv([[-4, -14], [0, -23], [4, -14]]), vv([[-15, 0], [15, 0]]), vv([[0, -15], [0, 15]]), vv([[-10, -10], [10, 10]]), vv([[-10, 10], [10, -10]])], false, m));
        r = 18; hp = 3; score = 40; fireMin = 99; fireMax = 99; break;
      }
      case "proto": { const sp = this.protoSpec!; color = sp.color; r = sp.r; hp = sp.hp; score = 40 + 12 * sp.hp; fireMin = sp.every ?? 99; fireMax = (sp.every ?? 99) * 1.2; g.add(polylines(shapeLines(sp.shape, r), false, M(color, 2.6))); break; }
      case "node": color = 0x33ffee; g.add(polylines([polygon(4, 22), circle(8, 10)], true, M(color, 2.6))); r = 22; hp = 8; score = 60; fireMin = 99; fireMax = 99; spin = 3; break;
    }
    const d = this.difficulty;
    const tough = this.toughness;
    // Enemy levels 1-5: rising with the time flown (and how hard the level starts), and now and then a
    // whole wave one level up. Each level: +30% health, +20% damage, +25% points and +20% coins; gold
    // rings round it show the level (none at level 1). Gentle levels stop at 2; the gallery shows level 1.
    const base = 1 + Math.floor(this.minutesIn / 2.5 + this.level.startDifficulty * 2);
    const up = new Rng(this.level.seed * 7919 + this.waveIndex * 131).chance(0.25) ? 1 : 0;
    const lvl = this.demo ? (this.labWaves ? this.labLvl : 1) : clamp(base + up + (this.skill === 2 && this.minutesIn >= HARD_LEVEL_AFTER ? 1 : 0), 1, this.level.gentle ? 2 : 5);
    for (let i = 0; i < lvl - 1; i++) g.add(polylines([circle(r + 12 + i * 11, 32)], true, M(0xffd860, 1.1, 0.75)));
    const fireScale = (this.level.gentle?.fire ?? 1) * Math.max(0.45, 1 - 0.35 * d) * (1 + 0.8 * this.ease) / (1 + 0.08 * (tough - 1));
    // Tougher the further you get: with the difficulty, plus 25% more health per minute flown, and more
    // as your ship gets stronger (fire a little faster too). Rocks stay easier.
    if (kind !== "rock") hp *= (1 + 0.8 * d) * (1 + 0.25 * this.minutesIn) * (1 - 0.25 * this.ease) * tough;
    else hp *= Math.sqrt(tough);
    const skillHp = this.skill === 2 ? 1 + (SKILL_ENEMY_HP[2] - 1) * clamp(this.minutesIn / HARD_RAMP_MIN, 0, 1) : SKILL_ENEMY_HP[this.skill] ?? 1;
    hp *= (1 + 0.3 * (lvl - 1)) * (this.demo ? 1 : skillHp);
    score = Math.round((score * (1 + 0.2 * this.minute) * (1 + 0.25 * (lvl - 1))) / 10) * 10;  // worth more each danger level and enemy level
    const e: Enemy = {
      kind, obj: g, mats, color: new THREE.Color(color), rng, x, y, sx: x, sy: y, age: 0, hp, maxHp: hp, r, score,
      fire: rng.range(fireMin * 0.6, fireMax) * fireScale, fireMin: fireMin * fireScale, fireMax: fireMax * fireScale,
      burst: 0, burstT: 0, side, param, spin: spin * (rng.chance(0.5) ? 1 : -1), dying: 0, blinkT: 1.5, ox: 0, oy: 0, fragment,
      group: this.currentGroup, counted: false,
      move: fragment ? "default" : this.demo ? this.demoMove : this.level.moves?.[kind] ?? "default", tx: this.sx, link: null, vx: 0, vy: 0, lvl, dmgMul: 1 + 0.2 * (lvl - 1),
      // Slow until the first boss is beaten (to learn the enemies), then up to full speed.
      pace: (this.earlyRun ? clamp(0.62 + 0.04 * this.minutesIn, 0.62, 0.72) : clamp(0.78 + 0.08 * this.minutesIn, 0.78, 1)) * (this.level.gentle ? 0.9 : 1),
    };
    const wg = this.groups.get(this.currentGroup);
    if (wg) wg.alive++;
    g.position.set(x, y, 0);
    this.root.add(g);
    this.enemies.push(e);
    return e;
  }

  /** Where each kind flies: a function of time from its spawn point (same patterns as the Unreal version, scaled). */
  private path(e: Enemy, t: number): [number, number] {
    const k = 0.47;
    if (e.kind === "worm") t = Math.max(0, t - e.param * 0.2);  // each segment follows the one ahead
    // The level's flight pattern for this kind (fliers).
    switch (e.move) {
      case "zigzag": { const ph = (t * 0.7) % 1; return [e.side * 330 * k * (4 * Math.abs(ph - 0.5) - 1), -560 * k * t]; }
      case "dive": { const f = clamp((t - 0.7) / 1.3, 0, 1); return [(e.tx - e.sx) * f * f * (3 - 2 * f), -(360 * Math.min(t, 0.7) + 780 * Math.max(0, t - 0.7)) * k]; }
      case "loop": return [e.side * 200 * k * Math.sin(t * 2.6), (-430 * t + 200 * Math.cos(t * 2.6) - 200) * k];
      case "spiral": { const rr = 40 + 120 * t, a = e.side * t * 3; return [Math.cos(a) * rr * k, (-300 * t + Math.sin(a) * rr) * k]; }
      case "stagger": { const n = Math.floor(t / 0.9), f = Math.min(1, (t % 0.9) / 0.45); return [e.side * 170 * k * Math.sin((n + f) * 1.9), -880 * k * 0.45 * (n + f)]; }
      case "sweep": return [e.side * 640 * k * t, (-150 * t - 40 * Math.sin(t * 4)) * k];
    }
    switch (e.kind) {
      case "comet": return [e.side * 440 * k * t, -700 * k * t];
      case "jelly": return [e.side * 140 * k * Math.sin(t * 0.8), -k * (170 * t - 45 * Math.sin(t * 3.2))];
      case "worm": return [e.side * 340 * k * Math.sin(t * 1.6), -400 * k * t];
      case "zapper": { const ph = (t * 1.0) % 1; return [e.side * 340 * k * (4 * Math.abs(ph - 0.5) - 1), -430 * k * t]; }
      case "gunship": {
        // In from the side, strafes along the top for about 8 s, then dives away.
        const In = 1.8, f = Math.min(t, In) / In;
        return [-e.side * 900 * k * (1 - (1 - f) ** 2) - e.side * 240 * k * Math.sin(Math.max(0, t - In) * 0.8), -560 * k * Math.max(0, t - 10) ** 1.2];
      }
      case "drone": return [Math.sin(t * 2.2) * 260 * k, -650 * k * t];
      case "fighter": { const late = Math.max(0, t - 5.5) ** 2; return [e.side * (520 * (1 - Math.exp(-0.9 * t)) + 220 * Math.sin(t * 1.3) + 260 * late) * k, (-950 * (1 - Math.exp(-1.6 * t)) + 380 * late) * k]; }
      case "rock": return [e.side * e.param * t, -170 * t];
      case "splitter": if (e.fragment) return [e.param * t, -560 * k * t]; // fall through to hover
      // eslint-disable-next-line no-fallthrough
      case "burster": case "blinker": case "cog": case "prism": case "orbiter": {
        let [In, Hold, Sway, Fall, Freq] = e.kind === "cog" ? [4, 20, 300, 200, 0.3] : e.kind === "burster" ? [2, 8, 600, 420, 0.9] : e.kind === "blinker" ? [3, 10, 0, 330, 0.45]
          : e.kind === "prism" ? [2.5, 9, 200, 330, 0.6] : e.kind === "orbiter" ? [3, 11, 260, 300, 0.5] : [2.5, 9, 300, 330, 0.8];
        // Hover patterns: a wide fast strafe, or circling once in place.
        if (e.move === "strafe") { Sway = 720; Freq = 1.5; }
        const oy = e.move === "orbit" ? 150 * Math.cos(t * 1.3) * clamp(t - In, 0, 1) : 0;
        if (e.move === "orbit") { Sway = 260; Freq = 1.3; }
        return [e.side * Sway * k * Math.sin(t * Freq), (-Fall * Math.min(t, In) - 22 * clamp(t - In, 0, Hold) - 420 * Math.max(0, t - In - Hold) + oy) * k];
      }
    }
    return [0, 0];
  }

  private updateEnemies(dt: number) {
    this.bigFight = 0;
    for (const rv of [...this.revives]) if (this.runTime >= rv.at) {
      this.revives.splice(this.revives.indexOf(rv), 1);
      if (this.enemies.some((o) => o.pr?.gid === rv.gid && o.dying <= 0)) { const e = this.spawnProto(rv.base, rv.x, rv.y, rv.i, rv.n, rv.gid); this.burst(e.x, e.y, e.color, 16, 240); }
    }
    for (const e of [...this.enemies]) {
      if (e.dying > 0) {
        e.dying -= dt;
        e.obj.rotation.z += dt * 8;
        e.obj.scale.multiplyScalar(1 - dt * 0.8);
        e.obj.position.z -= dt * 300;
        if (e.dying <= 0) this.remove(e);
        continue;
      }
      e.age += dt * (this.buffT > 0 && !e.pr?.spec.specials?.includes("buff") ? 1.35 : 1);
      const steer = (tx: number, ty: number, sp: number, rate: number) => { const dx = tx - e.x, dy = ty - e.y, l = Math.hypot(dx, dy) || 1, q = 1 - Math.exp(-dt * rate); e.vx += ((dx / l) * sp - e.vx) * q; e.vy += ((dy / l) * sp - e.vy) * q; };
      const hunt = e.age < 8 && this.dead <= 0;
      if (e.kind === "proto") { this.protoMove(e, dt); if (e.dying > 0) continue; }
      else if (e.kind === "squid") {
        // Jets: a push toward you every 0.9 s, then it glides and slows.
        if (e.age >= e.tx) { e.tx = e.age + 0.9; const dx = (hunt ? this.sx : e.x) - e.x, dy = (hunt ? this.sy + 40 : -HALF_H - 400) - e.y, l = Math.hypot(dx, dy) || 1, sp = this.shotSpeed(440); e.vx = (dx / l) * sp; e.vy = (dy / l) * sp; }
        const drag = Math.exp(-dt * 2.4); e.vx *= drag; e.vy *= drag;
        e.x += e.vx * dt; e.y += e.vy * dt;
        e.obj.rotation.z = Math.atan2(-e.vx, e.vy);
      } else if (e.kind === "interceptor") {
        // Circles above you, firing, then climbs away.
        if (e.age < 9) steer(this.sx + 280 * Math.cos(e.age * 1.4 + e.param), this.sy + 260 + 40 * Math.sin(e.age * 2.3), this.shotSpeed(380), 2.6);
        else steer(e.x, HALF_H + 500, this.shotSpeed(420), 2);
        e.x += e.vx * dt; e.y += e.vy * dt;
        e.obj.rotation.z = Math.atan2(-e.vx, e.vy);
      } else if (e.kind === "wasp") {
        // Circles round you, then dives straight at where you were.
        if (e.age < 2.6 && hunt) { const a = e.age * 2.4 + e.param; steer(this.sx + Math.cos(a) * 190, this.sy + Math.sin(a) * 190, this.shotSpeed(400), 4); e.ox = 0; }
        else { if (e.ox === 0) { const dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1; e.ox = dx / l; e.oy = dy / l; } const sp = this.shotSpeed(560); e.vx = e.ox * sp; e.vy = e.oy * sp; }
        e.x += e.vx * dt; e.y += e.vy * dt;
        e.obj.rotation.z = Math.atan2(-e.vx, e.vy);
      } else if (e.kind === "turtlet") {
        const sp = this.shotSpeed(230), chase = e.age < 7 && this.dead <= 0;
        const dx = (chase ? this.sx : e.x) - e.x, dy = (chase ? this.sy : -HALF_H - 400) - e.y, l = Math.hypot(dx, dy) || 1, q = 1 - Math.exp(-dt * 2.2);
        e.vx += ((dx / l) * sp - e.vx) * q; e.vy += ((dy / l) * sp - e.vy) * q;
        e.x += e.vx * dt; e.y += e.vy * dt;
        e.obj.rotation.z = Math.atan2(-e.vx, e.vy) + 0.15 * Math.sin(e.age * 10);  // paddling
      } else if (e.kind === "node") {
        // Orbit nodes circle their core and shield it; when it's gone they drift off.
        const L = e.link;
        if (L && L.dying <= 0 && this.enemies.includes(L)) { const a = e.age * 1.7 + e.param; e.x = L.x + Math.cos(a) * 100; e.y = L.y + Math.sin(a) * 100; e.sx = e.x; e.sy = e.y; e.tx = e.age; }
        else { e.link = null; e.x = e.sx + e.side * 120 * (e.age - e.tx); e.y = e.sy - 260 * (e.age - e.tx); }
      } else {
        const [px, py] = this.path(e, e.age * e.pace);
        e.x = e.sx + px + e.ox; e.y = e.sy + py + e.oy;
      }
      e.obj.position.set(e.x, e.y, 0);
      const T = e.age;
      if (e.kind === "cog") { e.obj.rotation.z += e.spin * dt; this.bigFight = 1; }
      else if (e.kind === "jelly") e.obj.scale.set(1 + 0.12 * Math.sin(T * 3.2), 1 - 0.1 * Math.sin(T * 3.2), 1);
      else if (!STEADY.has(e.kind)) e.obj.rotation.set(Math.sin(T * 1.7) * 0.5, Math.cos(T * 1.3) * 0.55, T * e.spin);
      if (e.y < -HALF_H - 200 || e.y > HALF_H + 900 || Math.abs(e.x) > HALF_W + 600) { this.remove(e); continue; }
      if (this.dead <= 0 && !e.pr?.ghost && Math.hypot(e.x - this.sx, e.y - this.sy) < e.r + this.ramR) { this.hurt((e.kind === "cog" ? 40 : ["turtlet", "squid", "wasp", "interceptor"].includes(e.kind) ? 12 : 30) * e.dmgMul); if (e.kind !== "cog") this.kill(e, false); continue; }
      this.enemyFire(e, dt);
    }
  }

  private enemyFire(e: Enemy, dt: number) {
    const onScreen = Math.abs(e.x) < HALF_W - 20 && e.y < HALF_H - 40 && e.y > -HALF_H + 60;
    if (!onScreen) return;
    const aim = (): [number, number] => { const dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    const P = e.pr;
    if (P?.spec.fire2 && !P.ghost) {
      P.fire2T -= dt;
      if (P.fire2T <= 0) { P.fire2T = (P.spec.every2 ?? 3) * e.rng.range(1, 1.2) * (e.fireMin / Math.max(0.01, P.spec.every ?? e.fireMin)); const [ax, ay] = aim(); this.protoFire(e, ax, ay, P.spec.fire2); }
    }
    if (e.kind === "blinker") {
      // A jump is shown first: for half a second it flickers and sparks mark where it will appear. Until
      // the first boss is beaten it jumps less often, only a short way, and fires one shot, not three.
      e.blinkT -= dt;
      const early = this.earlyRun && !this.demo;
      if (e.blinkT <= 0.5 && !e.dest) {
        const far = early ? 260 : 9999;
        const wx = this.demo ? DEMO_X + e.rng.range(-300, 300) : clamp(e.x + e.rng.range(-far, far), -HALF_W + 150, HALF_W - 150);
        const wy = early ? clamp(e.y + e.rng.range(-160, 120), 40, HALF_H - 120) : e.rng.range(0, HALF_H - 120);
        e.dest = [wx, wy];
      }
      if (e.dest) {
        e.obj.visible = Math.floor(e.blinkT * 18) % 2 === 0;
        if (Math.random() < 0.35) { const a = Math.random() * Math.PI * 2; this.spark(e.dest[0] + Math.cos(a) * 34, e.dest[1] + Math.sin(a) * 34, -Math.cos(a) * 60, -Math.sin(a) * 60, 0.3, e.color.clone().multiplyScalar(1.6)); }
      }
      if (e.blinkT <= 0 && e.dest) {
        e.blinkT = early ? e.rng.range(3.2, 4.2) : e.rng.range(2.2, 2.9);
        const [wx, wy] = e.dest;
        e.dest = undefined; e.obj.visible = true;
        this.burst(e.x, e.y, e.color, 10, 200);
        e.ox += wx - e.x; e.oy += wy - e.y;
        this.burst(wx, wy, e.color, 10, 200);
        const [ax, ay] = aim();
        if (early) this.fireShots(e, ax, ay, 1, 0, 400, new THREE.Color(0.6, 2, 2), 9);
        else this.fireShots(e, ax, ay, 3, 14, 470, new THREE.Color(0.6, 2, 2), 9);
      }
      return;
    }
    if (e.burst > 0) {
      e.burstT -= dt;
      if (e.burstT <= 0) { e.burstT = 0.11; e.burst--; const [ax, ay] = aim(); this.fireShots(e, ax, ay, 1, 0, 640, new THREE.Color(2, 0.8, 0.4), 8); }
      return;
    }
    e.fire -= dt;
    if (e.fire > 0) return;
    e.fire = e.rng.range(e.fireMin, e.fireMax);
    const [ax, ay] = aim();
    switch (e.kind) {
      case "drone": this.fireShots(e, ax, ay, 1, 0, 520, new THREE.Color(2, 0.5, 1.3), 9); break;
      case "fighter": if (e.age > 0.6 && e.age < 5.5) { e.burst = 3; e.burstT = 0; } break;
      case "burster": e.burst = 5; e.burstT = 0; break;
      case "splitter": this.fireShots(e, ax, ay, 1, 0, 480, new THREE.Color(1.6, 2, 0.4), 9); break;
      case "cog": { const rot = e.obj.rotation.z; for (let i = 0; i < 10; i++) { const a = rot + (i / 10) * Math.PI * 2; this.fireShots(e, Math.cos(a), Math.sin(a), 1, 0, 260, new THREE.Color(2, 1.3, 0.4), 12); } break; }
      // Prism: three shots 120 degrees apart, the set turning a little every time.
      case "prism": for (let i = 0; i < 3; i++) { const a = e.age * 1.4 + (i * Math.PI * 2) / 3; this.fireShots(e, Math.cos(a), Math.sin(a), 1, 0, 380, new THREE.Color(0.6, 1.8, 2.4), 9); } break;
      // Jelly: a pulse of 8 slow shots all round.
      case "jelly": for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + e.age; this.fireShots(e, Math.cos(a), Math.sin(a), 1, 0, 210, new THREE.Color(2.2, 0.8, 1.8), 10); } break;
      // Gunship: a row of three bombs straight down.
      case "gunship": for (const dx of [-30, 0, 30]) this.eshots.push({ x: e.x + dx, y: e.y - 30, vx: 0, vy: -this.shotSpeed(560), r: 8, color: new THREE.Color(2.4, 0.6, 0.9), dmg: 10 * e.dmgMul, life: 6 }); sfx("enemyShot", e.x / HALF_W, 0.5); break;
      // Worm: only the front segment shoots.
      case "worm": if (!this.enemies.some((o) => o.kind === "worm" && o.group === e.group && o.dying <= 0 && o.param < e.param)) this.fireShots(e, ax, ay, 1, 0, 500, new THREE.Color(2.4, 1.4, 0.3), 9); break;
      // Zapper: a bolt, five fast shots in a line straight down.
      case "zapper": for (let i = 0; i < 5; i++) this.eshots.push({ x: e.x, y: e.y - 30 - i * 34, vx: 0, vy: -this.shotSpeed(780), r: 7, color: new THREE.Color(2.4, 2.4, 0.6), dmg: 10 * e.dmgMul, life: 4 }); sfx("lightning", e.x / HALF_W, 0.25); break;
      case "orbiter": this.fireShots(e, ax, ay, 3, 12, 480, new THREE.Color(0.6, 2.4, 0.8), 9); break;
      case "proto": this.protoFire(e, ax, ay); break;
      case "interceptor": if (e.age < 9) this.fireShots(e, ax, ay, 1, 0, 540, new THREE.Color(0.5, 1.8, 2.4), 8); break;
    }
  }

  /** Enemy shot speed: faster with danger, slower on gentle levels and while you struggle. */
  private shotSpeed(v: number) { return v * (this.level.gentle?.shotSpeed ?? 1) * (1 + 0.15 * Math.min(this.difficulty, 1.5)) * (1 - 0.25 * this.ease); }

  private fireShots(e: Enemy, dx: number, dy: number, n: number, spreadDeg: number, speed: number, color: THREE.Color, r: number) {
    speed = this.shotSpeed(speed);
    for (let i = 0; i < n; i++) {
      const a = ((i - (n - 1) / 2) * spreadDeg * Math.PI) / 180;
      const vx = dx * Math.cos(a) - dy * Math.sin(a), vy = dx * Math.sin(a) + dy * Math.cos(a);
      this.eshots.push({ x: e.x + vx * e.r, y: e.y + vy * e.r, vx: vx * speed, vy: vy * speed, r, color, dmg: 10 * (e.dmgMul ?? 1), life: 6 });
    }
    sfx("enemyShot", e.x / HALF_W, 0.5, r > 11 ? 0.7 : 1);
  }

  private hitEnemy(e: Enemy, dmg: number, quiet = false, w: WeaponKind = "pulse") {
    if (e.dying > 0 || e.y > HALF_H + e.r * 0.3) return;  // only once (mostly) on screen
    if (e.pr && !this.protoHit(e, dmg, quiet, w)) return;
    if (e.pr?.spec.specials?.includes("hatch")) {
      if (e.pr.open) dmg *= 2;
      else { dmg *= 0.15; if (!quiet) this.burst(e.x, e.y - e.r, new THREE.Color(0.6, 0.8, 2.2), 3, 140); }
    }
    // A shield-giver nearby takes most of the damage off.
    if (this.enemies.some((o) => o !== e && o.dying <= 0 && o.pr?.spec.specials?.includes("aura") && Math.hypot(o.x - e.x, o.y - e.y) < 210)) dmg *= 0.3;
    const mult = (e.pr ? e.pr.spec.takes?.[w] : RESIST[e.kind][w]) ?? 1;
    e.hp -= dmg * mult;
    this.noteResist(PLURAL[e.kind] ?? e.kind.toUpperCase() + "S", w, mult, e.x, e.y, quiet);
    // Beams and pools hit every frame: flash and click only now and then.
    if (!quiet || this.quietHitT <= 0) {
      if (quiet) this.quietHitT = 0.1;
      e.obj.scale.setScalar(1.12);
      setTimeout(() => e.obj.scale.setScalar(1), 50);
      sfx("hit", e.x / HALF_W, 0.4);
    }
    if (e.hp <= 0) this.kill(e, true);
  }

  /** Damage types: a grey puff when a hit is shrugged off, and the first time it happens (or something is
   *  weak to it) a short message saying so. */
  private resistSeen = new Set<string>();
  private noteResist(who: string, w: WeaponKind, mult: number, x: number, y: number, quiet: boolean) {
    if (mult === 1) return;
    if (!quiet && mult < 1) this.burst(x, y, new THREE.Color(0.7, 0.7, 0.75), 4, 140);
    if (this.demo || this.messageT > 0.3) return;
    const key = who + w;
    if (this.resistSeen.has(key)) return;
    this.resistSeen.add(key);
    if (mult <= 0.65) this.say(`${who} RESIST ${DAMAGE_NAME[w].toUpperCase()}`, 2);
    else if (mult >= 1.25) this.say(`${who}: WEAK TO ${DAMAGE_NAME[w].toUpperCase()}`, 2);
  }

  /** The damage per second the ship can put out right now: the weapons switched on with all their
   *  upgrades, weapon level, faster fire and damage bonuses. Area weapons (chain jumps, lava, shockwaves,
   *  pierce) count the extra targets they usually reach, unless `single` (one big target: a mini-boss). */
  firepower(single = false): number {
    const lvl = Math.max(1, this.weapon - this.bonusLvl), rate = this.fireRate / this.bonusRate, dmg = this.damage / this.bonusDmg, m = (o: string, id: string) => this.mod(o, id);
    const d = dmg * (this.primaries.length > 1 ? DUAL_FACTOR : 1);
    let dps = 0;
    for (const p of this.primaries) {
      if (p === "pulse") {
        const guns = Math.min(8, lvl + m("pulse", "guns")), every = 0.09 / (rate * 1.15 ** m("pulse", "rate"));
        dps += ((guns * d * PULSE_DMG * (1 + 0.2 * m("pulse", "dmg"))) / every) * 0.6 * (single ? 1 : 1 + 0.5 * m("pulse", "pierce"));  // 0.6: not every shot hits
      } else if (p === "laser") {
        dps += (8 + 3.2 * (lvl - 1)) * (1 + 0.2 * m("laser", "dmg")) * rate * d * (single ? 1 : 1 + 0.6 * m("laser", "pierce"));
      } else {
        const hits = single ? 1 : 1 + (lvl <= 1 ? 1 : lvl <= 3 ? 2 : 3) + m("chain", "jump"), keep = 0.75 + 0.08 * m("chain", "falloff");
        let sum = 0; for (let j = 0; j < hits; j++) sum += keep ** j;
        dps += ((3.4 * (1 + 0.2 * m("chain", "dmg")) * d * sum) / (0.36 / (rate * 1.15 ** m("chain", "rate")))) * (single ? 1 : 0.75 + 0.08 * m("chain", "reach"));
      }
    }
    const s = this.secondary;
    if (s === "lava") {
      const hit = (8 + 4 * lvl) * 2.5 * (1 + 0.25 * m("lava", "dmg")) * dmg * (1 + 2 * m("lava", "balls") * (single ? 0.3 : 1));
      const pool = (8 + 3 * lvl) * (1 + 0.25 * m("lava", "dmg")) * dmg * 2 * (1 + 0.5 * m("lava", "pool"));
      dps += ((hit + pool) * (single ? 1 : 2.2 * (1 + 0.2 * m("lava", "radius")))) / this.cooldown("lava");
    } else if (s === "shock") {
      dps += ((9 + 4 * lvl) * 2.5 * (1 + 0.25 * m("shock", "dmg")) * dmg * 0.6 * (single ? 1 : 2.5 * (1 + 0.2 * m("shock", "range")) * (1 + 0.4 * m("shock", "arc")))) / this.cooldown("shock");
    }
    if (this.has("missiles")) {
      const n = Math.min(9, lvl + m("missiles", "count"));
      dps += (n * 3.5 * dmg * (1 + 0.25 * m("missiles", "dmg")) * (single ? 1 : 1 + 0.5 * m("missiles", "blast"))) / ((MISSILE_EVERY * 0.85 ** m("missiles", "reload")) / rate);
    }
    if (this.has("wingman")) dps += ((0.6 * dmg * (1 + 0.3 * m("wingman", "dmg"))) / (0.2 / (rate * 1.2 ** m("wingman", "rate")))) * 0.6 * (1 + m("wingman", "twin"));
    return dps;
  }

  /** How strong the ship has become compared with how every run starts (one pulse gun): enemies and
   *  mini-bosses toughen up to match, so upgrades still help - a fully built ship clears waves a good
   *  deal faster than at the start - but never turn the run into a walkover. Mini-bosses are measured
   *  against single-target damage, so area weapons don't make them tankier. */
  private toughFor(single: boolean) {
    if (this.demo || this.level.gentle) return 1;
    const base = (PULSE_DMG / 0.09) * 0.6;  // the starting pulse gun
    return clamp((this.firepower(single) / base) ** 0.65, 1, 40);
  }
  private get toughness() { return this.toughFor(false); }

  private kill(e: Enemy, scored: boolean) {
    if (this.done || this.over) scored = false;  // the run is over: nothing counts now
    if (scored && this.labWaves && !e.fragment) this.labKills++;
    if (scored) { this.score += e.score; this.dropCoins(e.x, e.y, Math.round((e.fragment ? 5 : COIN_VALUE[e.kind]) * (1 + 0.2 * (e.lvl - 1)))); }
    e.counted = true;
    const wg = this.groups.get(e.group);
    if (wg) {
      wg.alive--;
      if (scored) wg.value += e.score; else wg.spoiled = true;
    }
    this.explode(e.x, e.y, e.color.clone().multiplyScalar(1.6), e.kind === "cog" ? 2.4 : 1);
    for (const m of e.mats) m.color.setRGB(0.35, 0.36, 0.4);
    e.dying = 0.7;
    e.obj.visible = true;  // (a blinker may have been mid-flicker)
    if (e.pr) this.protoDeath(e, scored); else this.lastKilled = e.kind;
    if (e.kind === "splitter" && !e.fragment) {
      this.currentGroup = e.group;  // the fragments belong to the same wave
      [-200, 0, 200].forEach((d, i) => this.spawn("splitter", e.x, e.y, 1, d, true, e.rng.int(1, 1e9) + i));
      this.currentGroup = -1;
    }
    this.checkGroup(e.group, e.x, e.y);
  }

  /** A wave fully destroyed: a bonus worth half of it (and at least 100). */
  private checkGroup(id: number, x: number, y: number) {
    const wg = this.groups.get(id);
    if (!wg || wg.alive > 0) return;
    this.groups.delete(id);
    if (wg.spoiled) return;
    const bonus = Math.max(100, Math.round(wg.value / 2 / 10) * 10);
    this.score += bonus;
    this.dropCoins(x, y, 10);
    this.say(`WAVE CLEARED  +${bonus}`, 1.4);
    this.burst(x, y, new THREE.Color(2, 1.8, 0.6), 24, 380);
  }

  // --- Bosses: three big sections, one open at a time; one attack at a time (warning, attack, rest) ---
  private spawnBoss(kind: BossKind, levelPhase = 1) {
    const def = BOSS_DEFS[kind];
    const rng = new Rng(this.level.seed * 7777 + this.bossIndex * 31);
    const frame = new THREE.Group();
    const frameMat = lineMaterial(def.color, 3, 1.4);
    const parts: BossPart[] = [];
    const d = this.difficulty;
    const labBoss = !!this.demo && kind.startsWith("cb"), labTough = clamp((this.firepower(true) / ((PULSE_DMG / 0.09) * 0.6)) ** 0.65, 1, 40);
    const phase = labBoss ? this.labPhase : levelPhase;
    const hpScale = (phase === 2 ? 1.6 : 1) * (labBoss ? LAB_BOSS_HP * FINAL_BOSS_HP * labTough ** 0.9 : (this.demo ? 0.25 : this.level.gentle ? 0.8 : 0.72) * (this.demo ? 1 : [0.7, 1, 1.2][this.skill] ?? 1) * (1 + 0.6 * d) * (1 + 0.15 * this.minutesIn) * this.toughFor(true) ** 0.9);
    def.sections.forEach((sec, stage) => {
      for (const [ox, oy] of sec.at) {
        const mat = lineMaterial(sec.color, 3.5, 2.4);
        const obj = new THREE.Group();
        obj.add(polylines(sec.shape(sec.r), !kind.startsWith("cb"), mat));
        const shieldMat = lineMaterial(0x6688ff, 2, 0.9);
        const shield = polylines([circle(sec.r + 16, 48)], true, shieldMat);
        obj.add(shield);
        obj.position.set(ox, oy, 1);
        frame.add(obj);
        const hp = (sec.hp / sec.at.length) * hpScale;
        parts.push({ kind: "core", label: sec.name, ox, oy, r: sec.r, hp, maxHp: hp, stage, obj, mat, shieldMat, shield, alive: true, fireT: 0 });
      }
    });
    frame.add(polylines(def.outline(), !kind.startsWith("cb"), frameMat));
    let head: THREE.Object3D | null = null;
    if (kind === "turtle") {
      head = polylines([vv(Array.from({ length: 13 }, (_, i) => { const a = Math.PI + (i / 12) * Math.PI; return [Math.cos(a) * 66, Math.sin(a) * 66]; }))], true, frameMat);
      head.position.set(0, -222, 0.5);
      frame.add(head);
      for (const p of parts) { p.bx = p.ox; p.by = p.oy; }
    }
    if (kind === "turtle") for (const p of parts) if (p.label === "FRONT FEET") {
      p.punchT = -1;
      p.arm = polylines([vv([[-9, 0], [-9, 1]]), vv([[9, 0], [9, 1]])], false, frameMat);
      p.arm.visible = false; frame.add(p.arm);
    }
    this.root.add(frame);
    this.boss = { kind, name: def.name, x: 0, y: HALF_H + 380, sx: 0, age: 0, parts, stage: 0, frame, frameMat, rng, spiral: 0, leaving: false,
      attack: null, attackIndex: 0, nextAttack: 2.2, charge: null, beams: [], tuck: 0, hidden: false, head: null, passT: 0, passDir: 1, spin: 0, mats: [], vx: 0, vy: 0, bank: 0, press: 1.5, phase, zoneT: 4, zoneSeen: new Set(), escapeAt: ESCAPE_AFTER, rage: 0, tents: [], goal: [0, 0, 0], wind: 0, swipe: null, zone: null, scale: 1 };
    this.boss.head = head;
    if (def.twist === "escape" && !this.demo) this.boss.escapeAt = clamp((parts.reduce((a, p) => a + p.maxHp, 0) / Math.max(1, this.firepower(true))) * ESCAPE_SLACK, ESCAPE_AFTER, ESCAPE_MAX);
    // Target markers on every part (shown on the open ones), and the fortress's turning armour.
    const retMat = lineMaterial(0xffee55, 2.5, 1.8), armMat = lineMaterial(0x99aaff, 5, 1.6);
    this.boss.mats.push(retMat, armMat);
    for (const p of parts) {
      p.bx = p.ox; p.by = p.oy; p.lx = p.ox; p.ly = p.oy;
      const R = p.r + 26, br: THREE.Vector3[][] = [];
      for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2 + Math.PI / 4; br.push(vv([-0.32, 0, 0.32].map((d) => [Math.cos(a + d) * R, Math.sin(a + d) * R]))); }
      p.reticle = polylines(br, false, retMat); p.reticle.visible = false; p.obj.add(p.reticle);
      if (kind === "fortress") {
        const gh = 0.6, arc = vv(Array.from({ length: 33 }, (_, i) => { const a = gh + (i / 32) * (Math.PI * 2 - 2 * gh); return [Math.cos(a) * (p.r + 10), Math.sin(a) * (p.r + 10)]; }));
        p.armor = polylines([arc], false, armMat); p.armorA = -Math.PI / 2 + rng.range(-1, 1); p.armor.visible = false; p.obj.add(p.armor);
      }
    }
    if (kind === "dreadnought") this.boss.passDir = rng.chance(0.5) ? 1 : -1;
    if (kind === "kraken") {
      const tm = lineMaterial(0xc070ff, 5, 1.5); this.boss.mats.push(tm);
      const bases = [-120, -72, -24, 24, 72, 120], lens = [200, 240, 270, 270, 240, 200];
      this.boss.tents = bases.map((bx, i) => { const obj = polylines([vv([[0, 0], [0, -1]])], false, tm); frame.add(obj); return { obj, bx, by: -85, len: lens[i], ph: i * 1.3, side: Math.sign(bx), strike: null, tip: [bx, -85 - lens[i]] as [number, number] }; });
      const tips = [0, 1, 4, 5];
      parts.filter((p) => p.label === "TENTACLE TIPS").forEach((p, i) => { p.tent = tips[i]; });
    }
    // At most half the screen wide and half as tall: measure the outline and the parts (and the
    // kraken's hanging tentacles), then shrink the whole boss to fit.
    let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
    const grow = (x: number, y: number, r = 0) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); };
    for (const path of def.outline()) for (const v of path) grow(v.x, v.y);
    for (const p of parts) {
      const R = p.r + 32;  // with its target marker and shield ring
      if (kind === "warden") { const d = Math.hypot(p.ox, p.oy) + R; grow(-d, -d); grow(d, d); }  // its ring spins: the parts sweep a circle
      else grow(p.ox, p.oy, R);
    }
    if (kind === "kraken") grow(0, -420);  // the hanging tentacles
    if (kind === "turtle") grow(0, -300);  // the head
    // Phase 2 comes back bigger; a surrounding boss fills the screen as it is.
    const S = def.surround ? 1 : Math.min(1, (HALF_W * 0.86) / (x1 - x0), (HALF_H * 0.86) / (y1 - y0)) * (this.boss.phase === 2 ? 1.2 : 1);
    this.boss.scale = S;
    frame.scale.setScalar(S);
    // Smaller on screen: smaller hit circles, and less health to match.
    for (const p of parts) { p.r *= S; p.hp *= S; p.maxHp *= S; }
    if (def.surround) {
      // It closes round the middle of the screen; a faint circle shows where you're penned in.
      this.boss.x = this.demo ? DEMO_X : 0; this.boss.y = -40;
      frame.add(polylines([circle(PEN_R, 64)], true, lineMaterial(0x99bbff, 1.5, 0.7)));
      this.say(`${def.name} SURROUNDS YOU - SHOOT ITS PARTS AS THEY COME ROUND ABOVE YOU`, 3.5);
    }
    if (this.boss.phase === 2) {
      this.say(`PHASE 2 - ${def.name} IS BACK, BIGGER AND ANGRIER`, 3);
      frameMat.color.set(def.color).lerp(new THREE.Color(0xffd860), 0.35).multiplyScalar(1.7);
    }
    this.refreshShields();
    this.say(`BOSS: ${def.name}  -  ${def.tip}`, 3.5);
    sfx("warning", 0, 1);
  }

  private refreshShields() {
    const b = this.boss!;
    for (const p of b.parts) {
      p.shield.visible = p.alive && (p.stage > b.stage || b.hidden);
      if (p.reticle) p.reticle.visible = p.alive && p.stage === b.stage && !b.hidden;
      if (p.armor) p.armor.visible = p.alive && p.stage === b.stage;
      p.mat.opacity = p.stage > b.stage ? 0.3 : 1;
      p.mat.transparent = p.stage > b.stage;
      p.mat.needsUpdate = true;
    }
  }

  /** The boss's name for the health bar: which section is open. */
  get bossLabel() {
    const b = this.boss;
    if (!b) return "";
    const open = b.parts.find((p) => p.alive && p.stage === b.stage);
    return `${b.name}  -  ${open ? open.label : ""}  (${b.stage + 1}/3)` + (b.rage ? `   ENRAGED x${b.rage}` : "")
      + (BOSS_DEFS[b.kind].twist === "escape" && !b.leaving ? `   ESCAPES IN ${Math.max(0, Math.ceil(b.escapeAt - b.age))}s` : "");
  }
  /** How much harder an enraged boss hits (+30% per rage level). */
  get rageMul() { return 1 + 0.3 * (this.boss?.rage ?? 0); }

  private hitPart(p: BossPart, dmg: number, x: number, y: number, quiet = false, w: WeaponKind = "pulse") {
    const b = this.boss!;
    const show = !quiet || this.quietHitT <= 0;
    if (show && quiet) this.quietHitT = 0.1;
    if (p.stage > b.stage || b.hidden) { if (show) { this.burst(x, y, new THREE.Color(0.6, 0.8, 2), 4, 200); sfx("shield", x / HALF_W, 0.25, 1.6); this.pop(x, y + 20, "SHIELDED", "#78f"); } return; }  // shielded: not yet (or hiding)
    // Fortress armour: only the gap lets damage through, and only while it faces you.
    if (p.armor && p.armorA !== undefined) {
      let d = Math.atan2(this.sy - (b.y + p.oy), this.sx - (b.x + p.ox)) - p.armorA;
      while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > 1.15) {
        if (show) { const a = Math.atan2(this.sy - (b.y + p.oy), this.sx - (b.x + p.ox)); this.burst(b.x + p.ox + Math.cos(a) * (p.r + 10), b.y + p.oy + Math.sin(a) * (p.r + 10), new THREE.Color(0.8, 0.9, 2.2), 5, 220); sfx("shield", x / HALF_W, 0.2, 1.8); this.pop(b.x + p.ox, b.y + p.oy + p.r, "ARMOUR", "#9ab"); }
        return;
      }
    }
    const mult = BOSS_RESIST[b.kind][w] ?? 1;
    p.hp -= dmg * mult;
    p.acc = (p.acc ?? 0) + dmg * mult;
    this.noteResist(b.name, w, mult, x, y, quiet);
    if (show) {
      // A splash in the part's colour where it hit, and the part flashes.
      p.obj.scale.setScalar(1.08);
      setTimeout(() => p.obj.scale.setScalar(1), 60);
      const c = new THREE.Color(p.mat.color.getHex()).multiplyScalar(1.5);
      this.burst(x, y, c, mult > 1 ? 12 : 7, mult > 1 ? 340 : 260);
      sfx("hit", x / HALF_W, 0.45, mult > 1 ? 0.8 : 1);
    }
    if ((p.popT ?? 0) <= 0) this.flushPop(p, b, mult);
    if (p.hp > 0) return;
    p.alive = false;
    p.obj.visible = false;
    p.deadAt = b.age;
    const last = p.stage === 2;
    this.explode(b.x + p.ox, b.y + p.oy, new THREE.Color(p.mat.color.getHex()).multiplyScalar(1.4), last ? 3 : 2);
    this.score += Math.round(((last ? 6000 : 2000) / b.parts.filter((q) => q.stage === p.stage).length * (1 + 0.2 * this.minute)) / 10) * 10;
    this.dropCoins(b.x + p.ox, b.y + p.oy, last ? 250 : 80);
    if (b.parts.some((q) => q.alive && q.stage === b.stage)) return;
    // Section destroyed: the next one opens; the boss reels for a moment, its attack stops.
    b.stage++;
    this.endAttack(b);
    b.nextAttack = 2.2;
    const next = b.parts.filter((q) => q.alive && q.stage === b.stage);
    if (next.length === 0) {
      this.say("BOSS DESTROYED", 3);
      if (BOSS_DEFS[b.kind].twist === "escape") { this.dropCoins(b.x, b.y, 600); this.dropGift(b.x, b.y, true); this.say("JACKPOT!  THE LOOT IS YOURS", 3); }
      for (let i = 0; i < 7; i++) this.explode(b.x + b.rng.range(-240, 240), b.y + b.rng.range(-180, 180), new THREE.Color(2, 1.2, 0.5), 1.6);
      this.removeBoss();
      return;
    }
    this.say(`${p.label} DESTROYED  -  ${next[0].label} OPEN`, 2.5);
    sfx("warning", 0, 0.7, 1.2);
    this.refreshShields();
  }

  /** Until the run's first mini-boss is beaten: enemies fly slower and blinkers go easy. */
  get earlyRun() { return this.bossIndex === 0 || (this.bossIndex === 1 && !!this.boss); }

  /** Damage numbers over boss parts (main draws them). Gathered per part, so beams and pools show sums. */
  popups: { x: number; y: number; text: string; color: string }[] = [];
  private popCool = new Map<string, number>();
  private pop(x: number, y: number, text: string, color: string) {
    // Words (SHIELDED, ARMOUR) at most every 0.6 s each; numbers always.
    if (!/^d/.test(text)) { if (this.runTime - (this.popCool.get(text) ?? -9) < 0.6) return; this.popCool.set(text, this.runTime); }
    if (this.popups.length < 40) this.popups.push({ x, y, text, color });
  }
  private flushPop(p: BossPart, b: Boss, mult = 1) {
    const v = Math.round((p.acc ?? 0) * 10);  // shown x10: readable numbers
    p.acc = 0; p.popT = 0.22;
    if (v >= 1) this.pop(b.x + p.ox + (Math.random() - 0.5) * p.r, b.y + p.oy + p.r * 0.6, String(v) + (mult > 1 ? "!" : ""), mult > 1 ? "#ffb040" : mult < 1 ? "#aab" : "#fff");
  }

  private removeBoss() {
    this.clearZones();
    const b = this.boss!;
    this.endAttack(b);
    this.root.remove(b.frame);
    b.frame.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    disposeMaterial(b.frameMat);
    for (const p of b.parts) { disposeMaterial(p.mat); disposeMaterial(p.shieldMat); }
    b.mats.forEach(disposeMaterial);
    this.boss = null;
  }

  /** Boss health 0..1 (all sections), for the HUD. */
  get bossHealth() {
    if (!this.boss) return 0;
    let hp = 0, max = 0;
    for (const p of this.boss.parts) { hp += Math.max(0, p.alive ? p.hp : 0); max += p.maxHp; }
    return max > 0 ? hp / max : 0;
  }

  /** Where a boss with one of the newer flights wants to be now (a spring then pulls it there). */
  private bossFlight(b: Boss, move: string, T: number, cx: number, home: number, dt: number): [number, number] {
    const R = this.demo ? 110 : HALF_W - 260;  // how far either side it roams
    const tri = (x: number) => 2 * Math.abs(2 * (x - Math.floor(x + 0.5))) - 1;  // a triangle wave, -1..1
    const ease = (g: number) => { g = clamp(g, 0, 1); return g * g * (3 - 2 * g); };
    const lowY = (gap: number) => clamp(this.sy + gap, -HALF_H * 0.35, home - 80);
    switch (move) {
      case "circuit": {
        // Round and round the screen on a squared-off loop: along the top, down a side, low across, back up.
        const a = T * 0.32, c = Math.cos(a), s = Math.sin(a);
        return [cx + R * Math.sign(c) * Math.abs(c) ** 0.35, home - 150 + 160 * Math.sign(s) * Math.abs(s) ** 0.35];
      }
      case "scissor": {
        // Snaps from side to side and holds there, like blades closing.
        const s = Math.sin(T * 0.85);
        return [cx + R * 0.9 * Math.sign(s) * Math.min(1, Math.abs(s) * 3), home + 10 * Math.sin(T * 3)];
      }
      case "pendulum": {
        // Swings like a pendulum hung far above the screen: lowest in the middle, rising at each end.
        const ang = 0.55 * Math.sin(T * 0.7), L = this.demo ? 220 : 620;
        return [cx + L * Math.sin(ang), home - 30 + L * (1 - Math.cos(ang))];
      }
      case "lunge": {
        // Every few seconds the heads snap across to where you are, then it settles back to the middle.
        const cyc = 3.6, n = Math.floor(T / cyc), q = T % cyc;
        if (b.goal[2] !== n + 1) b.goal = [clamp(this.sx, cx - R, cx + R), 0, n + 1];
        const g = q < 0.45 ? ease(q / 0.45) : 1 - ease((q - 1.2) / 2);
        return [cx + (b.goal[0] - cx) * g, home - 40 * g];
      }
      case "mirror": return [clamp(2 * cx - this.sx, cx - R, cx + R), home + 20 * Math.sin(T * 0.9)];  // always across from you
      case "orbit": return [cx + R * 0.7 * Math.cos(T * 0.3), home - 160 + 140 * Math.sin(T * 0.3)];  // a slow wide circle round the middle
      case "dive": case "drop": {
        // Every 7 s it dives at where you are and climbs back - in a swooping arc (dive), or straight down a thread (drop).
        const cyc = 7, n = Math.floor(T / cyc), q = T % cyc;
        if (b.goal[2] !== n + 1) b.goal = [clamp(this.sx, cx - R, cx + R), lowY(move === "dive" ? 300 : 270), n + 1];
        const hx = move === "drop" ? cx + R * 0.8 * Math.sin(T * 0.25) : cx + R * 0.4 * Math.sin(T * 0.4);
        if (q < 3.8) return [hx, home + (q > 3 ? 50 * ease((q - 3) / 0.8) : 0)];  // drifts about, then rises (the warning)
        const down = ease((q - 3.8) / 0.6), up = ease((q - 5.2) / 1.6), g = down * (1 - up);
        if (move === "drop" && Math.random() < 0.5) this.spark(b.x + (Math.random() - 0.5) * 8, b.y + 40 + Math.random() * (HALF_H - b.y), 0, 0, 0.15, new THREE.Color(0.9, 0.9, 1.1));  // the thread
        return [hx + (b.goal[0] - hx) * (move === "drop" ? Math.min(1, down * 3) * (1 - up) : g), home + 50 + (b.goal[1] - home - 50) * g];
      }
      case "gust": {
        // Blown about: long sudden lurches sideways, wind streaking past.
        if (T >= b.goal[2]) { b.goal = [cx + (b.x > cx ? -1 : 1) * b.rng.range(0.4, 1) * R, home + b.rng.range(-60, 20), T + b.rng.range(1.8, 3)]; for (let i = 0; i < 12; i++) this.spark(b.x, b.y + (Math.random() - 0.5) * 200, Math.sign(b.goal[0] - b.x) * 900, 0, 0.4, new THREE.Color(0.8, 0.9, 1.6)); }
        return [b.goal[0], b.goal[1]];
      }
      case "sink": {
        // Up for a while, then it sinks away off the top (and can't be hit) and rises again elsewhere.
        const cyc = 10, q = T % cyc, n = Math.floor(T / cyc);
        const gone = q < 6 ? 0 : q < 7.2 ? ease((q - 6) / 1.2) : q < 8.4 ? 1 : 1 - ease((q - 8.4) / 1.6);
        const x = cx + R * 0.6 * Math.sin(n * 2.1);
        if (gone > 0 && gone < 1 && Math.random() < 0.6) this.spark(b.x + (Math.random() - 0.5) * 300, HALF_H - 10, 0, -120, 0.4, new THREE.Color(1.6, 1.2, 0.5));
        return [x, home + gone * (HALF_H + 260 - home)];
      }
      case "advance": {
        // Creeps down toward you over 8 s, then pulls back fast.
        const q = T % 10, g = q < 8 ? ease(q / 8) : 1 - ease((q - 8) / 1.2);
        return [cx + (clamp(this.sx, cx - R, cx + R) - cx) * 0.35 * g + 40 * Math.sin(T * 0.6), home + (lowY(320) - home) * g];
      }
      case "zigzag": {
        // Straight lines along a Z: across the top, diagonally down, across the bottom, and back.
        const pts: [number, number][] = [[-1, 30], [1, 30], [-1, -140], [1, -140]], seg = 1.7, n = Math.floor(T / seg), g = ease((T % seg) / 0.9);
        const a = pts[n % 4], c = pts[(n + 1) % 4];
        return [cx + R * (a[0] + (c[0] - a[0]) * g), home + a[1] + (c[1] - a[1]) * g];
      }
      case "quake": {
        // Walks toward you in heavy stomps; each landing shakes the screen.
        const st = 2.4, n = Math.floor(T / st), q = T % st;
        if (b.goal[2] !== n + 1) { const from = b.goal[2] === 0 ? cx : b.goal[0]; b.goal = [from + clamp(this.sx - from, -130, 130), from, n + 1]; }
        if (q > 0.8 && q - dt <= 0.8) { this.flash = Math.max(this.flash, 0.12); sfx("boomSmall", b.x / HALF_W, 0.6, 0.6); this.burst(b.x, b.y - 100, new THREE.Color(2.4, 0.9, 0.3), 16, 260); }
        const g = ease(q / 0.8);
        return [clamp(b.goal[1] + (b.goal[0] - b.goal[1]) * g, cx - R, cx + R), home + 70 * Math.sin(Math.PI * Math.min(1, q / 0.8))];
      }
      case "hop": {
        // Hops between left, middle and right in high arcs, pausing to deal between hops.
        const spots = [-1, 0, 1, 0], st = 2.2, n = Math.floor(T / st), q = T % st, g = ease(q / 0.8);
        const a = spots[n % 4], c = spots[(n + 1) % 4];
        return [cx + R * 0.8 * (a + (c - a) * g), home + 110 * Math.sin(Math.PI * Math.min(1, q / 0.8))];
      }
      case "bounce": return [cx + R * tri(T * 0.11), home - 90 + 110 * tri(T * 0.17 + 0.25)];  // straight lines, bouncing off the walls of a box
      case "beat": {
        // Conducts in four: down, left, right, up - one beat each.
        const beat = 0.6, pts: [number, number][] = [[0, -70], [-1, -20], [1, -20], [0, 60]], n = Math.floor(T / beat), p = pts[n % 4];
        return [cx + p[0] * R * 0.45, home + p[1]];
      }
    }
    return [cx, home];
  }

  private updateBoss(dt: number) {
    this.updateZones(dt);
    const next = this.level.bosses[this.bossIndex];
    if (!this.boss && next && this.dist >= next.at && !this.portal && !this.tunnel) { this.spawnBoss(next.kind, next.phase); this.bossIndex++; }
    const b = this.boss;
    if (!b) return;
    b.age += dt;
    this.bigFight = 1;
    const def = BOSS_DEFS[b.kind];
    // Bosses don't leave: the longer a fight lasts, the angrier they get.
    const rage = this.demo ? 0 : Math.min(4, Math.max(0, Math.floor((b.age - 120) / 45) + 1));
    if (rage > b.rage) { b.rage = rage; this.say(rage === 1 ? `${b.name} IS ENRAGED - IT HITS HARDER` : `${b.name} RAGE x${rage}`, 2.5); sfx("warning", 0, 1, 0.8); this.flash = Math.max(this.flash, 0.25); }
    // Movement: in, then a sway that gets wider and quicker with each section; a charge overrides it.
    const st = b.stage, home = HALF_H - (this.demo ? 300 : 250);
    const cx = this.demo ? DEMO_X : 0, sway = (this.demo ? 90 : [200, 300, 360][st] ?? 300);
    let tx = cx + Math.sin(b.age * [0.3, 0.45, 0.6][st]) * sway, ty = b.leaving ? HALF_H + 600 : home + (st === 2 ? Math.sin(b.age * 0.9) * 40 : 0);
    // Each boss moves its own way.
    const T = b.age, wave = (a: number, f1: number, f2: number, ph: number) => a * (0.65 * Math.sin(T * f1 + ph) + 0.35 * Math.sin(T * f2 + ph * 2.3));
    if (b.kind === "fortress") { tx = cx + wave(85, 0.33, 0.8, 0); ty = home + 10 + wave(22, 0.55, 1.3, 1); }  // anchored, but floating heavily
    else if (b.kind === "warden") { tx = cx + 90 * Math.sin(T * 0.27); ty = home - 30 + 32 * Math.sin(T * 0.54); }  // a slow figure of eight
    else if (b.kind === "turtle") { tx = cx + Math.sin(T * 0.22) * sway * 0.8 + wave(25, 0.9, 1.7, 2); ty = home - Math.abs(Math.sin(T * 1.4)) * 18; }  // a crawl that bobs with each step
    else if (b.kind === "kraken") { tx = cx + (this.demo ? 60 : 150) * Math.sin(T * 0.25); ty = home + 30 + 28 * Math.sin(T * 0.8) + 10 * Math.sin(T * 2.1); }  // drifting, pulsing like a swimmer
    else if (b.kind === "mothership") { tx = cx + (this.demo ? 80 : 230) * Math.sin(T * 0.17); ty = home + 20 + 8 * Math.sin(T * 0.5); }  // a slow, heavy glide
    else if (def.surround) {
      tx = cx; ty = -40;
      // It turns one way, then the other; faster each section (and in phase 2).
      b.spin += dt * (0.3 + 0.1 * st) * (b.phase === 2 ? 1.35 : 1) * (Math.sin(T * 0.21) + 0.25 > 0 ? 1 : -1);
    }
    else if (def.move === "anchored") { tx = cx + wave(60, 0.3, 0.8, 0); ty = home + 10 + wave(16, 0.6, 1.3, 1); }
    else if (def.move === "edges") { tx = cx + (this.demo ? 120 : 330) * Math.cos(T * 0.4); ty = home - 40 + 60 * Math.sin(T * 0.8); }
    else if (def.move === "drift") { tx = cx + (this.demo ? 60 : 150) * Math.sin(T * 0.25); ty = home + 30 + 28 * Math.sin(T * 0.8); }
    else if (def.move === "blink") {
      if (T >= b.goal[2]) { b.goal = [cx + b.rng.range(-1, 1) * (this.demo ? 90 : 300), home + b.rng.range(-40, 20), T + 3]; this.burst(b.x, b.y, new THREE.Color(def.color), 14, 260); b.x = b.goal[0]; b.y = b.goal[1]; b.vx = b.vy = 0; this.burst(b.x, b.y, new THREE.Color(def.color), 14, 260); }
      tx = b.goal[0]; ty = b.goal[1];
    }
    else if (b.kind === "hive" || def.move === "dart") {
      // Darts: a new spot every couple of seconds, with an insect's quick jitter.
      if (T >= b.goal[2]) b.goal = [cx + b.rng.range(-1, 1) * (this.demo ? 70 : 220), home + b.rng.range(-30, 25), T + b.rng.range(2.2, 3.2)];
      tx = b.goal[0] + Math.sin(T * 13) * 5; ty = b.goal[1] + Math.sin(T * 17) * 4;
    }
    else if (def.move && BOSS_FLIGHTS.has(def.move)) [tx, ty] = this.bossFlight(b, def.move, T, cx, home, dt);
    else tx += wave(30, 0.5, 1.1, 3);
    if (b.leaving) ty = HALF_H + 600;
    if (b.kind === "warden") {
      // The ring spins (faster each section): its parts circle the eye.
      b.spin += dt * [0.32, 0.48, 0.3][st];
      // The eye (last section) blinks: shut (and safe) for 2 s in every 5.5.
      const shut = st === 2 && !b.leaving && (b.age % 5.5) > 3.5;
      const eye = b.parts.find((p) => p.label === "EYE");
      if (eye) eye.obj.scale.set(1, shut ? 0.12 : 1, 1);
      if (shut !== b.hidden) { b.hidden = shut; this.refreshShields(); sfx("shield", b.x / HALF_W, 0.4, shut ? 0.7 : 1.3); }
    }
    if (b.kind === "fortress") for (const p of b.parts) if (p.armor && p.armorA !== undefined) {
      // The armour turns round each open part; the gap swings past you.
      p.armorA += dt * (st % 2 ? -0.5 : 0.5) * (p.bx! < 0 ? -1 : 1);
      p.armor.rotation.z = p.armorA;
    }
    for (const p of b.parts) { if ((p.popT ?? 0) > 0) { p.popT! -= dt; if (p.popT! <= 0 && (p.acc ?? 0) > 0.5) this.flushPop(p, b); } if (p.reticle) p.reticle.rotation.z = b.age * 1.2; }
    if (b.charge) {
      const c = b.charge;
      c.t += dt;
      const k = c.t < 0.55 ? c.t / 0.55 : c.t < 0.9 ? 1 : Math.max(0, 1 - (c.t - 0.9) / 0.7);
      tx = c.x0 + (c.tx - c.x0) * k;
      ty = home + (c.ty - home) * k;
      if (c.t > 1.6) b.charge = null;
      b.vx = (tx - b.x) / Math.max(dt, 1e-4); b.vy = 0;
      b.x = tx; b.y = ty;
    } else if ((b.kind === "dreadnought" || def.move === "pass") && !b.leaving) {
      // Passes: across the screen from one side to the other, then back the other way after a short pause.
      b.passT += dt;
      const P = this.demo ? 4 : 5.5, gap = 0.9, f = clamp(b.passT / P, 0, 1), e = f * f * (3 - 2 * f), far = this.demo ? 260 : HALF_W - 230;  // stays on screen
      const nx = (this.demo ? cx : 0) + b.passDir * (-far + 2 * far * e);
      b.vx = (nx - b.x) / Math.max(dt, 1e-4); b.x = nx;
      // A long rolling wave up and down as it crosses.
      b.y += (home - 20 + Math.sin(T * 1.1) * 40 + Math.sin(T * 2.3) * 12 - b.y) * (1 - Math.exp(-dt * 2.5));
      if (b.passT > P + gap) { b.passT = 0; b.passDir = -b.passDir; }
    } else {
      // A spring follows the target: eases in, overshoots a touch, settles - it sways rather than slides.
      const darty = b.kind === "hive" || def.move === "dart" || SNAPPY_FLIGHTS.has(def.move ?? "");
      const k = b.leaving ? 2.2 : darty ? 7 : b.kind === "mothership" ? 1.6 : 3.2, damp = darty ? 4.2 : 2.5;
      b.vx += ((tx - b.x) * k - b.vx * damp) * dt;
      b.vy += ((ty - b.y) * k - b.vy * damp) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    b.frame.position.set(b.x, b.y, 0);
    // It banks into its movement; the turtle waddles, the fortress rocks a little.
    b.bank += (clamp(-b.vx / 1600, -0.13, 0.13) - b.bank) * (1 - Math.exp(-dt * 3));
    const extra = b.kind === "turtle" ? Math.sin(T * 2.8) * 0.05 : b.kind === "fortress" ? Math.sin(T * 0.7) * 0.025 : b.kind === "warden" ? b.spin : b.kind === "kraken" ? Math.sin(T * 0.6) * 0.06 : b.kind === "hive" ? Math.sin(T * 9) * 0.02 : 0;
    const R = def.surround ? b.spin : b.bank + extra;
    b.frame.rotation.z = R;
    for (const p of b.parts) if ((p.punchT ?? -1) >= 0) this.updatePunch(b, p, dt);
    if (b.kind === "turtle") this.updateTuck(b, dt);
    if (b.kind === "kraken") this.updateTentacles(b, dt, R);
    if (def.twist) this.bossTwist(b, def, dt);
    if (def.zones?.length && !b.leaving && b.age > 3) {
      b.zoneT -= dt;
      if (b.zoneT <= 0) { b.zoneT = (b.phase === 2 ? 4.2 : 6.5) * (1 - 0.12 * st) * (def.surround ? 2 : 1); this.addZone(b, def.zones[b.rng.int(0, def.zones.length - 1)]); }
    }
    if (b.kind !== "turtle" && b.kind !== "warden" && def.twist !== "bloom") { const h = b.attack?.kind === "hide" && b.attack.phase === "fire"; if (h !== b.hidden) { b.hidden = h; this.refreshShields(); } }
    if (b.attack?.kind === "pull" && b.attack.phase === "fire" && this.dead <= 0) {
      // Gravity: the ship is drawn toward the boss.
      const pt = def.surround ? (this.emitters(b)[0] ?? b) : b, dx = pt.x - this.sx, dy = pt.y - this.sy, l = Math.hypot(dx, dy) || 1;
      this.sx = clamp(this.sx + (dx / l) * this.shotSpeed(170) * dt, -HALF_W + 50, HALF_W - 50); this.sy = clamp(this.sy + (dy / l) * this.shotSpeed(170) * dt, -HALF_H + 50, HALF_H - 60);
      if (Math.random() < 0.6) { const f = Math.random(); this.spark(this.sx + dx * f, this.sy + dy * f, (dx / l) * 300, (dy / l) * 300, 0.3, new THREE.Color(0.8, 0.9, 2.2)); }
    }
    if (b.kind === "hive") for (const p of b.parts) if (p.label === "WINGS") p.obj.scale.set(1, 0.45 + 0.55 * Math.abs(Math.sin(T * 15)), 1);  // buzzing wings
    if (b.kind === "mothership") for (const p of b.parts) if (p.label === "TURRETS" && p.alive) p.obj.rotation.z = Math.atan2(this.sy - (b.y + p.oy), this.sx - (b.x + p.ox)) - Math.PI / 2 - R;  // turrets track you
    if ((b.kind === "hive" || b.kind.startsWith("cb")) && b.attack?.kind === "gust" && b.attack.phase === "fire") {
      // The wind pushes your ship sideways; streaks show which way.
      if (this.dead <= 0) this.sx = clamp(this.sx + b.wind * this.shotSpeed(250) * dt, -HALF_W + 50, HALF_W - 50);
      for (let i = 0; i < 3; i++) this.spark(-b.wind * HALF_W * Math.random(), (Math.random() * 2 - 1) * HALF_H, b.wind * 1100, 0, 0.35, new THREE.Color(0.8, 1.6, 1.5));
    }
    if (b.rage > 0) b.frameMat.color.set(BOSS_DEFS[b.kind].color).lerp(new THREE.Color(0xff2020), 0.45 + 0.1 * b.rage + 0.15 * Math.sin(T * (5 + b.rage))).multiplyScalar(1.6);
    // Parts sit where they are in the boss; hits use the same spots, tilted with it.
    const cr = Math.cos(R), sr = Math.sin(R);
    for (const p of b.parts) { const lx = p.lx ?? p.ox, ly = p.ly ?? p.oy; p.obj.position.set(lx, ly, 1); p.ox = (lx * cr - ly * sr) * b.scale; p.oy = (lx * sr + ly * cr) * b.scale; }
    if (b.leaving && b.y > HALF_H + 520) { this.say("THE BOSS GOT AWAY"); this.removeBoss(); return; }
    if (def.surround && this.dead <= 0) {
      const dx = this.sx - b.x, dy = this.sy - b.y, d = Math.hypot(dx, dy);
      if (d > PEN_R) { this.sx = b.x + (dx / d) * PEN_R; this.sy = b.y + (dy / d) * PEN_R; if (Math.random() < 0.5) this.spark(this.sx, this.sy, -dx / d * 120, -dy / d * 120, 0.3, new THREE.Color(0.8, 1.2, 2.4)); }
    }
    // Bumping into it hurts.
    if (!def.surround && this.dead <= 0 && Math.abs(this.sx - b.x) < BOSS_DEFS[b.kind].w * b.scale && Math.abs(this.sy - b.y) < BOSS_DEFS[b.kind].h * b.scale) this.hurt(35 * this.rageMul);
    this.updateBeams(dt);
    if (b.y > HALF_H - 40 || b.leaving) { this.endAttack(b); return; }
    // The attack cycle. Concept bosses are more aggressive: shorter warnings and pauses, faster fire (faster
    // still each section), and between attacks the open section keeps shooting at you.
    const cb = b.kind.startsWith("cb");
    const pace = (this.level.gentle?.fire ?? 1) * Math.max(0.7, 1 - 0.2 * this.difficulty) * (1 - 0.08 * b.rage) * (cb ? 0.78 * ([1, 0.88, 0.76][st] ?? 0.76) * (b.phase === 2 ? 0.8 : 1) : 1);
    if (cb && (!b.attack || b.attack.phase === "warn") && (!b.hidden || BOSS_DEFS[b.kind].twist === "bloom") && !b.leaving) {
      b.press -= dt;
      const em = this.emitters(b).filter((e) => e.y < HALF_H - 30 && Math.abs(e.x) < HALF_W - 30);  // only from parts you can see
      if (b.press <= 0 && em.length && this.dead <= 0) {
        b.press = 0.75 * pace * (b.hidden ? 1.7 : 1) * (BOSS_DEFS[b.kind].surround ? 1.6 : 1);  // (a closed Bloom Eye fires less; a ring boss, all round you, less too)
        const e = em[Math.floor(b.age * 7) % em.length], dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1;
        this.fireShots({ x: e.x, y: e.y, r: e.r * 0.6 } as Enemy, dx / l, dy / l, Math.max(1, (st >= 2 ? 3 : st === 1 ? 2 : 1) + (b.phase === 2 ? 1 : 0) - (BOSS_DEFS[b.kind].surround ? 1 : 0)), 10, BOSS_DEFS[b.kind].surround ? 320 : 440, new THREE.Color(BOSS_DEFS[b.kind].color).multiplyScalar(2.2), 9);
      }
    }
    if (!b.attack) {
      b.nextAttack -= dt;
      if (b.nextAttack > 0) return;
      const list = BOSS_DEFS[b.kind].sections[st].attacks;
      const kind = list[b.attackIndex++ % list.length];
      const a = ATTACKS[kind];
      b.attack = { kind, phase: "warn", t: a.warn * (cb && !["grid", "sweep", "charge", "cannon", "swipe"].includes(kind) ? 0.7 : 1), step: 0, n: 0, aim: 0, lanes: [] };
      this.say(a.name, a.warn + 0.4);
      this.beginAttack(b, b.attack);
      return;
    }
    const at = b.attack;
    at.t -= dt;
    if (at.phase === "warn") {
      // The open section flashes while the warning is up.
      for (const p of b.parts) if (p.alive && p.stage === st) p.obj.scale.setScalar(1 + 0.05 * Math.abs(Math.sin(b.age * 18)));
      if (b.zone) (b.zone.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.14 * Math.abs(Math.sin(b.age * 9));
      if (at.t <= 0) { at.phase = "fire"; at.t = ATTACKS[at.kind].time; at.step = 0; this.fireStart(b, at); }
      return;
    }
    for (const p of b.parts) p.obj.scale.setScalar(1);
    const n0 = this.eshots.length;
    this.fireAttack(b, at, dt, pace);
    if (BOSS_DEFS[b.kind].surround) for (let i = n0; i < this.eshots.length; i++) { this.eshots[i].vx *= 0.72; this.eshots[i].vy *= 0.72; }  // from close range all round: slower
    if (b.rage > 0) for (let i = n0; i < this.eshots.length; i++) { const s = this.eshots[i]; s.dmg *= this.rageMul; s.color.lerp(new THREE.Color(2.6, 0.3, 0.3), 0.5); }  // enraged shots hit harder (and glow red)
    if (at.t <= 0) { this.endAttack(b); b.nextAttack = cb ? 0.45 : (this.level.gentle ? 2.6 : 1.7) * Math.max(0.75, 1 - 0.15 * this.difficulty) * (1 - 0.12 * b.rage); }
  }

  /** Kraken: each tentacle sways from its base; a striking one rises (wind-up), lashes out to where you
   *  were, holds and pulls back - its tip and the end of it hurt. The tip parts ride on the tentacle ends. */
  private updateTentacles(b: Boss, dt: number, R: number) {
    const T = b.age, N = 14, cr = Math.cos(R), sr = Math.sin(R);
    for (const tn of b.tents) {
      let k = 0, lift = 0;
      if (tn.strike) {
        const s = tn.strike; s.t += dt;
        lift = s.t < 0.4 ? s.t / 0.4 : Math.max(0, 1 - (s.t - 0.4) / 0.15);
        k = s.t < 0.4 ? 0 : s.t < 0.58 ? (s.t - 0.4) / 0.18 : s.t < 0.9 ? 1 : Math.max(0, 1 - (s.t - 0.9) / 0.5);
        if (s.t >= 1.4) tn.strike = null;
      }
      const pairs: number[] = [];
      let px = tn.bx, py = tn.by;
      for (let j = 1; j <= N; j++) {
        const s = j / N;
        let x = tn.bx + tn.side * 40 * s + Math.sin(T * 1.4 + tn.ph + s * 3.2) * 45 * s;
        let y = tn.by - tn.len * s + Math.cos(T * 1.1 + tn.ph + s * 2) * 12 * s + lift * 90 * s * s;
        if (b.swipe && b.tents[b.swipe.tent] === tn) {
          // Sweeping: the tentacle reaches down to its end, which sweeps along the bottom of the screen.
          const dx = (b.swipe.x - b.x) / b.scale, dy = (b.swipe.y - b.y) / b.scale, lx = dx * cr + dy * sr, ly = -dx * sr + dy * cr;
          x = tn.bx + (lx - tn.bx) * s + Math.sin(s * Math.PI) * 60 * tn.side; y = tn.by + (ly - tn.by) * s;
        } else if (tn.strike && k > 0) { const sx = tn.bx + (tn.strike.tx - tn.bx) * s + Math.sin(s * Math.PI) * 30 * tn.side, sy = tn.by + (tn.strike.ty - tn.by) * s; x += (sx - x) * k; y += (sy - y) * k; }
        pairs.push(px, py, 0.5, x, y, 0.5);
        px = x; py = y;
        // The last part of a lashing tentacle hurts.
        if (tn.strike && k > 0.6 && s > 0.6 && this.dead <= 0) { const wx = b.x + (x * cr - y * sr) * b.scale, wy = b.y + (x * sr + y * cr) * b.scale; if (Math.hypot(this.sx - wx, this.sy - wy) < 24 + this.hitR) this.hurt(22 * this.rageMul); }
      }
      tn.tip = [px, py];
      (tn.obj as unknown as { geometry: { setPositions(a: number[]): void } }).geometry.setPositions(pairs);
    }
    for (const p of b.parts) if (p.tent !== undefined) { p.lx = b.tents[p.tent].tip[0]; p.ly = b.tents[p.tent].tip[1]; }
  }
  /** Start a tentacle strike at where you are now. */
  private strike(b: Boss) {
    const free = b.tents.filter((t) => !t.strike);
    if (!free.length) return;
    const R = b.frame.rotation.z, dx = (this.sx - b.x) / b.scale, dy = (this.sy - b.y) / b.scale;
    let tx = dx * Math.cos(R) + dy * Math.sin(R), ty = -dx * Math.sin(R) + dy * Math.cos(R);
    const l = Math.hypot(tx, ty), max = 640; if (l > max) { tx *= max / l; ty *= max / l; }
    const tn = free.reduce((a, c) => (Math.abs(c.bx - tx) < Math.abs(a.bx - tx) ? c : a));
    tn.strike = { t: 0, tx, ty };
    sfx("warning", b.x / HALF_W, 0.3, 1.6);
  }

  /** Turtle hiding: head and feet pull into the shell, which glows blue; while hidden nothing hurts it. */
  private updateTuck(b: Boss, dt: number) {
    const want = b.attack?.kind === "hide" ? 1 : 0;
    b.tuck += (want - b.tuck) * (1 - Math.exp(-dt * (want ? 9 : 5)));
    const was = b.hidden;
    b.hidden = want === 1 && b.tuck > 0.5;
    if (b.hidden !== was) { sfx("shield", b.x / HALF_W, 0.6, b.hidden ? 0.7 : 1.3); this.refreshShields(); }
    const k = 1 - 0.42 * b.tuck;
    for (const p of b.parts) if (p.bx !== undefined && (p.punchT ?? -1) < 0) { p.lx = p.bx * k; p.ly = p.by! * k; }
    if (b.head) { b.head.position.y = -222 + 150 * b.tuck; b.head.scale.setScalar(1 - 0.6 * b.tuck); }
    b.frameMat.color.set(0xff5fa8).lerp(new THREE.Color(0x6688ff), b.tuck).multiplyScalar(1.4 + 0.8 * b.tuck);
  }

  /** A front foot shoots out at where you are, holds, and pulls back; the fist hurts (and can be hit). */
  private launchPunch(b: Boss, p: BossPart) {
    const fx = b.x + p.ox, fy = b.y + p.oy, dx = this.sx - fx, dy = this.sy - fy, l = Math.hypot(dx, dy) || 1;
    // The direction in the boss's own (tilted) frame.
    const R = b.frame.rotation.z, wx = dx / l, wy = dy / l;
    p.pdx = wx * Math.cos(R) + wy * Math.sin(R); p.pdy = -wx * Math.sin(R) + wy * Math.cos(R); p.reach = clamp(l - 10, 150, 720) / b.scale; p.punchT = 0;
  }
  private updatePunch(b: Boss, p: BossPart, dt: number) {
    const t0 = p.punchT!, t = (p.punchT = t0 + dt), R = p.reach!;
    // Wind up (pull back, flashing), out fast, hold, back.
    const ext = t < 0.3 ? -30 * (t / 0.3) : t < 0.48 ? -30 + (R + 30) * ((t - 0.3) / 0.18) : t < 0.75 ? R : t < 1.1 ? R * (1 - (t - 0.75) / 0.35) : 0;
    const flash = t < 0.3 && Math.floor(t * 20) % 2 === 0;
    p.mat.color.set(0x33d6e0).multiplyScalar(flash ? 4 : 2.4);  // the fist flashes as it winds up
    if (t0 < 0.3 && t >= 0.3) sfx("boomSmall", (b.x + p.bx!) / HALF_W, 0.6, 0.55);
    p.lx = p.bx! + p.pdx! * ext; p.ly = p.by! + p.pdy! * ext;
    const L = Math.max(0, ext);
    if (p.arm) { p.arm.visible = p.alive && L > 8; p.arm.position.set(p.bx!, p.by!, 0.5); p.arm.rotation.z = Math.atan2(-p.pdx!, p.pdy!); p.arm.scale.set(1, L, 1); }
    if (p.alive && ext > 0 && this.dead <= 0 && Math.hypot(this.sx - (b.x + p.ox), this.sy - (b.y + p.oy)) < p.r * 0.8 + this.hitR) this.hurt(25 * this.rageMul);
    if (t >= 1.1) { p.punchT = -1; p.lx = p.bx!; p.ly = p.by!; if (p.arm) p.arm.visible = false; }
  }

  // --- Concept lab: prototypes (lab.ts) ---
  /** One prototype enemy (`depth`: a split piece, smaller and weaker). */
  private spawnProto(base: Proto, x: number, y: number, i: number, n: number, gid: number, depth = 0): Enemy {
    const spec = depth ? { ...base, r: base.r * 0.65 ** depth, hp: base.hp * 0.45 ** depth } : base;
    this.protoSpec = spec;
    const e = this.spawn("proto", x, y, i % 2 ? -1 : 1, i, depth > 0, 4000 + this.waveIndex++ * 31);
    this.protoSpec = null;
    e.pr = { spec, base, i, n, gid, depth, hitT: -9, absorbed: 0, provoked: false, aimT: 0, aimDir: [0, -1], aimKind: "", sprayT: 0, acc: 0, rate: 1, step: 0, spin: 0, ghost: false,
      lastFire: -9, locked: null, next: 0, under: false, enraged: false, trail: [], fire2T: spec.every2 ? 0.8 + Math.random() * spec.every2 : 99 };
    const mv = PROTO_MOVES[spec.move]; if (mv) e.move = mv;
    return e;
  }
  /** A prototype's group as it comes in (and its escorts). */
  spawnProtoGroup(spec: Proto) {
    const gid = ++this.protoGid, n = spec.n, top = HALF_H + 70, X = this.demo ? DEMO_X : 0;
    for (let i = 0; i < n; i++) {
      let x = X + (i - (n - 1) / 2) * Math.min(90, 600 / n), y = top + (i % 3) * 40;
      if (spec.move === "wall" || spec.move === "sinewall") { x = -HALF_W + 100 + (i * (2 * HALF_W - 200)) / Math.max(1, n - 1); y = top; }
      else if (spec.move === "side") { x = (i % 2 ? 1 : -1) * (HALF_W + 60); y = HALF_H - 120 - i * 90; }
      else if (spec.move === "rise") { x = X + (i - (n - 1) / 2) * 110; y = -HALF_H - 50 - i * 40; }
      else if (spec.move === "bottom") { x = (i % 2 ? 1 : -1) * (HALF_W + 30); y = -HALF_H + 70; }
      else if (spec.move === "flock") { x = X + (Math.random() - 0.5) * 220; y = top + Math.random() * 90; }
      else if (spec.move === "snake") { x = X; y = top; }
      else if (spec.move === "edge") { x = X + (i % 2 ? -1 : 1) * (this.demo ? 300 : HALF_W - 100); y = top + i * 140; }
      else if (spec.move === "courier") { x = X + (gid % 2 ? 1 : -1) * (this.demo ? 560 : HALF_W + 60); y = HALF_H * 0.55; }
      else if (spec.move === "tether") { x = X + (Math.floor(i / 2) - (Math.ceil(n / 2) - 1) / 2) * 280; y = top; }
      this.spawnProto(spec, x, y, i, n, gid);
    }
    if (spec.with) for (let k = 0; k < spec.with[1]; k++) this.spawn(spec.with[0], X + (k - (spec.with[1] - 1) / 2) * 120, top + 60 + k * 50, k % 2 ? 1 : -1, 0, false, 5100 + this.waveIndex++ * 7);
  }
  /** How a prototype flies (its spec's move), then its tricks. */
  private protoMove(e: Enemy, dt: number) {
    const P = e.pr!, sp = P.spec, t = e.age * e.pace, side = e.side, hunt = this.dead <= 0, cx = this.demo ? DEMO_X : 0;
    const steer = (tx: number, ty: number, v: number, rate: number) => { const dx = tx - e.x, dy = ty - e.y, l = Math.hypot(dx, dy) || 1, q = 1 - Math.exp(-dt * rate); e.vx += ((dx / l) * v - e.vx) * q; e.vy += ((dy / l) * v - e.vy) * q; };
    const go = () => { e.x += e.vx * dt; e.y += e.vy * dt; };
    const lock = () => { if (!P.locked) { const dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1; P.locked = [dx / l, dy / l]; } return P.locked; };
    // How far either side of the middle the newer flights roam (less in the gallery); and an eased way in
    // from where it appeared to its flight path over the first `dur` seconds.
    const W = this.demo ? 300 : HALF_W - 100;
    const enter = (fx: number, fy: number, dur: number) => { const g = Math.min(1, t / dur), ef = g * g * (3 - 2 * g); e.x = e.sx + (fx - e.sx) * ef; e.y = e.sy + (fy - e.sy) * ef; };
    switch (sp.move) {
      case "drift": e.x = e.sx + Math.sin(t * 1.2 + P.i) * 30; e.y = e.sy - 95 * t; break;
      case "fall": e.x = e.sx + side * 70 * t; e.y = e.sy - 230 * t; break;
      case "wall": e.x = e.sx; e.y = e.sy - 85 * t; break;
      case "sinewall": e.x = e.sx; e.y = e.sy - 75 * t + 55 * Math.sin(t * 2.2 + e.sx * 0.012); break;
      case "rise": e.x = e.sx + 40 * Math.sin(t * 1.5 + P.i); e.y = e.sy + 120 * t; break;
      case "side": e.x = e.sx + side * 300 * t; e.y = e.sy - 15 * t + 20 * Math.sin(t * 2); break;
      case "hover": { const In = 2.5, H = 9, k = 0.47; e.x = e.sx + side * 260 * k * Math.sin(t * 0.8); e.y = e.sy + (-330 * Math.min(t, In) - 22 * clamp(t - In, 0, H) - 420 * Math.max(0, t - In - H)) * k; break; }
      case "top": { const y0 = HALF_H - 110 - (P.i % 2) * 60; e.y = t < 12 ? Math.max(y0, e.sy - 300 * t) : y0 - 300 * (t - 12); e.x = e.sx + side * 220 * Math.sin(t * 0.5); break; }
      case "lurk": { const x0 = side * (HALF_W - 100), y0 = HALF_H * 0.35 - P.i * 90, f = Math.min(1, t / 1.5); e.x = e.sx + (x0 - e.sx) * f; e.y = e.sy + (y0 - e.sy) * f + 18 * Math.sin(t * 1.3) - (t > 12 ? 300 * (t - 12) : 0); break; }
      case "pend": { const y0 = HALF_H - 150; e.y = t < 13 ? Math.max(y0 + 30 * Math.sin(t * 2.8), e.sy - 300 * t) : y0 - 260 * (t - 13); e.x = cx + (P.i - (P.n - 1) / 2) * 200 + 320 * Math.sin(t * 1.4 + P.i); break; }
      case "flock": { const fx = cx + 380 * Math.sin(t * 0.45 + P.gid), fy = 150 + 110 * Math.sin(t * 0.9 + P.gid) - Math.max(0, t - 14) * 120; steer(fx + 95 * Math.cos(P.i * 2.4 + t * 1.3), fy + 70 * Math.sin(P.i * 1.7 + t * 1.1), 520, 3); go(); break; }
      case "pack": case "orbit": { if (t < 3 + P.i * 0.5 && hunt) { const a = t * 1.6 + (P.i * Math.PI * 2) / P.n; steer(this.sx + Math.cos(a) * 230, this.sy + Math.sin(a) * 230, 420, 3); } else { const [lx, ly] = lock(); e.vx = lx * 560; e.vy = ly * 560; } go(); break; }
      case "chase": steer(hunt && t < 12 ? this.sx : e.x, hunt && t < 12 ? this.sy : -HALF_H - 500, 190, 1.4); go(); break;
      case "school": if (!P.provoked && t < 12) { e.x = e.sx + 60 * Math.sin(t + P.i); e.y = Math.max(HALF_H * 0.3 + (P.i % 3) * 40, e.sy - 200 * t); e.vx = e.vy = 0; } else { steer(hunt ? this.sx : e.x, hunt ? this.sy : -HALF_H - 500, 430, 3); go(); } break;
      case "approach": steer(t < 10 ? this.sx : e.x, t < 10 ? this.sy + 250 : HALF_H + 500, 260, 2); go(); break;
      case "dart": { if (t >= P.next) { P.next = t + 2.4; const tx = clamp(this.sx + (Math.random() - 0.5) * 500, -HALF_W + 80, HALF_W - 80), ty = clamp(this.sy + 200 + Math.random() * 200, -100, HALF_H - 80); e.vx = (tx - e.x) * 2.2; e.vy = (ty - e.y) * 2.2; e.fire = Math.min(e.fire, 0.5); } const dr = Math.exp(-dt * 3); e.vx *= dr; e.vy *= dr; go(); if (t > 14) e.y += 300 * dt; break; }
      case "jet": { if (t >= P.next) { P.next = t + 0.9; const dx = (hunt ? this.sx : e.x) - e.x, dy = (hunt ? this.sy + 60 : -HALF_H - 400) - e.y, l = Math.hypot(dx, dy) || 1; e.vx = (dx / l) * 420; e.vy = (dy / l) * 420; } const dr = Math.exp(-dt * 2.4); e.vx *= dr; e.vy *= dr; go(); break; }
      case "blink": {
        const yb = Math.max(HALF_H - 200, e.sy - 300 * t);
        if (t >= P.next) { if (P.next > 0) { this.burst(e.x, e.y, e.color, 10, 200); e.ox = clamp(this.sx + (Math.random() - 0.5) * 600, -HALF_W + 100, HALF_W - 100) - e.sx; e.oy = Math.random() * 200 - 100; e.fire = 0.3; } P.next = t + 2.6; }
        e.x = e.sx + e.ox; e.y = yb + e.oy - (t > 14 ? 300 * (t - 14) : 0);
        e.obj.visible = P.next - t > 0.45 || Math.floor(t * 18) % 2 === 0;
        break;
      }
      case "mirror": e.x = clamp(-this.sx + 2 * cx, -HALF_W + 60, HALF_W - 60); e.y = t < 14 ? Math.max(HALF_H - 140, e.sy - 300 * t) : HALF_H - 140 + 300 * (t - 14); break;
      case "bounce": { if (P.step === 0) { e.vx = side * 260; e.vy = -200; P.step = 1; } go(); if (Math.abs(e.x) > HALF_W - 40) { e.vx = -e.vx; e.x = clamp(e.x, -HALF_W + 40, HALF_W - 40); } if (t < 14 && (e.y < -60 || e.y > HALF_H - 40)) { e.vy = -e.vy; e.y = clamp(e.y, -60, HALF_H - 40); } break; }
      case "bottom": { if (P.step === 0) { e.vx = side * 330; P.step = 1; } e.x += e.vx * dt; e.y = -HALF_H + 70 - (t > 14 ? 200 * (t - 14) : 0); if (Math.abs(e.x) > HALF_W - 40 && t > 1) { e.vx = -e.vx; e.x = clamp(e.x, -HALF_W + 40, HALF_W - 40); } break; }
      case "rush": {
        if (t < 1.1) { e.x = e.sx; e.y = e.sy - 260 * t; if (hunt && Math.random() < 0.5) { const f = Math.random(); this.spark(e.x + (this.sx - e.x) * f, e.y + (this.sy - e.y) * f, 0, 0, 0.12, new THREE.Color(2.4, 0.3, 0.3)); } }
        else { const [lx, ly] = lock(); e.x += lx * 620 * dt; e.y += ly * 620 * dt; }
        break;
      }
      case "flee": { const away = Math.sign(e.x - this.sx) || 1; e.x = clamp(e.x + away * (120 + 40 * t) * dt, -HALF_W + 50, HALF_W - 50); e.y = t < 9 ? Math.max(HALF_H * 0.25, e.y - 220 * dt) : e.y + 260 * dt; break; }
      case "dodge": { const y0 = HALF_H - 180; e.y = t < 14 ? Math.max(y0, e.sy - 300 * t) : y0 - 300 * (t - 14); const close = Math.abs(e.x - this.sx) < 110, want = close ? e.x + (Math.sign(e.x - this.sx) || 1) * 200 : this.sx + side * 150; e.x = clamp(e.x + clamp(want - e.x, -380 * dt, 380 * dt), -HALF_W + 60, HALF_W - 60); break; }
      case "burrow": {
        const under = t % 4.4 < 2.2 && t < 14;
        if (under) { P.ghost = true; e.obj.visible = false; P.under = true; e.x += clamp(this.sx - e.x, -320 * dt, 320 * dt); e.y = this.sy - 40; if (Math.random() < 0.6) this.spark(e.x + (Math.random() - 0.5) * 30, e.y - 20, 0, 40, 0.3, new THREE.Color(1.6, 1.2, 0.5)); }
        else { if (P.under) { P.under = false; e.y = this.sy + 60; this.burst(e.x, e.y, e.color, 14, 260); this.protoFire(e, 0, 1); } P.ghost = false; e.obj.visible = true; e.y += (t > 14 ? 200 : 40) * dt; }
        break;
      }
      case "snake": { const k = 0.47, tt = Math.max(0, t - P.i * 0.22), s = P.gid % 2 ? 1 : -1; e.x = e.sx + s * 320 * k * Math.sin(tt * 1.6); e.y = e.sy - 380 * k * tt; break; }
      // --- The newer flights: each draws its own shape on screen ---
      case "swoop": {
        // In high on one side, a dive in an arc through where you were, up and out high on the far side; twice.
        const tt = Math.max(0, t - P.i * 0.35), u = tt / 3.2, pass = Math.floor(u), f = u - pass;
        if (pass >= 2) { e.y += 420 * dt; e.x += -side * 200 * dt; break; }
        if (P.step !== pass + 1) { P.step = pass + 1; P.way = [clamp(this.sx, cx - W + 60, cx + W - 60), clamp(this.sy + 170, -HALF_H * 0.4, HALF_H * 0.3)]; }
        const d = pass % 2 ? -side : side, ax = cx + d * (W + 140), bx = cx - d * (W + 140), ay = HALF_H + 50, [lx, ly] = P.way!;
        const qx = 2 * lx - (ax + bx) / 2, qy = 2 * ly - ay;  // the curve passes through the low point halfway
        e.x = (1 - f) ** 2 * ax + 2 * f * (1 - f) * qx + f * f * bx; e.y = (1 - f) ** 2 * ay + 2 * f * (1 - f) * qy + f * f * ay;
        break;
      }
      case "fig8": {
        // A figure of eight across the top half, each one a little out of step with the next.
        const w = 0.55, ph = P.i * 0.55, y0 = HALF_H * 0.38 - (P.i % 3) * 45 - Math.max(0, t - 13) * 280;
        enter(cx + W * 0.8 * Math.sin(t * w + ph), y0 + 115 * Math.sin(2 * (t * w + ph)), 1.6);
        break;
      }
      case "invader": {
        // Marches in steps: across, a row down, back across - stiff and in time.
        const A = Math.max(60, Math.min(230, W - Math.abs(e.sx - cx) - 30)), L = Math.max(0.8, (2 * A) / 140);
        const n = Math.floor(t / L), f = Math.floor(((t % L) / L) * 8) / 8, dir = n % 2 ? -1 : 1;
        e.x = e.sx + dir * A * (2 * f - 1);
        e.y = e.sy - Math.min(t, 1) * 190 - Math.min(n, 6) * 55 - (t > 16 ? 320 * (t - 16) : 0);
        break;
      }
      case "corners": {
        // Dashes in straight lines from one spot near the screen's edge to another, stops, shoots, dashes on.
        if (t > 14) { e.y += 380 * dt; break; }
        if (t >= P.next) {
          const spots = [[-1, 0.8], [1, 0.8], [-1, 0.3], [1, 0.3], [-0.5, 0.92], [0.5, 0.92], [0, 0.55]];
          let s = spots[Math.floor(Math.random() * spots.length)], tries = 0;
          while (P.way && Math.abs(cx + s[0] * (W - 30) - P.way[2]) < 80 && Math.abs(HALF_H * s[1] - 50 - P.way[3]) < 80 && tries++ < 6) s = spots[Math.floor(Math.random() * spots.length)];
          P.way = [e.x, e.y, cx + s[0] * (W - 30), HALF_H * s[1] - 50, t];
          P.next = t + 1.8;
          e.fire = Math.min(e.fire, 0.7);  // shoots right after it stops
        }
        const [fx, fy, gx, gy, t0] = P.way!, g = clamp((t - t0) / 0.42, 0, 1), ef = g * g * (3 - 2 * g);
        e.x = fx + (gx - fx) * ef; e.y = fy + (gy - fy) * ef;
        if (g < 1 && Math.random() < 0.6) this.spark(e.x, e.y, (fx - gx) * 0.5, (fy - gy) * 0.5, 0.2, e.color.clone());
        break;
      }
      case "yoyo": {
        // Hangs high on a thread, drops at you, holds a moment (and fires), reels back up; it follows you while it hangs.
        const y0 = HALF_H - 120 - (P.i % 2) * 50;
        if (t > 15) { e.y += 360 * dt; break; }
        if (t < 1.2) { e.y = e.sy + (y0 - e.sy) * (t / 1.2); break; }
        const cyc = 2.9, c = t - 1.2 + P.i * 0.7, n = Math.floor(c / cyc), q = c % cyc;
        const low = clamp(this.sy + 200, -HALF_H + 190, y0 - 160);
        if (q < 1.1) { e.y = y0; e.x = clamp(e.x + clamp(this.sx - e.x, -150 * dt, 150 * dt), cx - W, cx + W); }
        else if (q < 1.4) { const g = (q - 1.1) / 0.3; e.y = y0 + (low - y0) * g * g; }
        else if (q < 1.8) { e.y = low; if (P.step !== n + 1) { P.step = n + 1; e.fire = Math.min(e.fire, 0.05); } }
        else { const g = (q - 1.8) / 1.1, ef = g * g * (3 - 2 * g); e.y = low + (y0 - low) * ef; }
        if (Math.random() < 0.35) { const f = Math.random(); this.spark(e.x, e.y + (HALF_H + 20 - e.y) * f, 0, 0, 0.12, e.color.clone().multiplyScalar(0.6)); }  // the thread
        break;
      }
      case "vortex": {
        // Spirals in toward a point high on screen, round and round, then spins out again and away.
        const R = (t < 8 ? 500 - 48 * t : 116 + 280 * (t - 8)) * (this.demo ? 0.5 : 1), a = side * t * 1.5 + (P.i * Math.PI * 2) / P.n;
        enter(cx + Math.cos(a) * R, HALF_H * 0.3 + Math.sin(a) * R * 0.55, 1);
        break;
      }
      case "hopper": {
        // Hops across the screen in arcs, a little lower each time, turning back at the edges.
        const H = 1.05, n = Math.floor(t / H), f = (t % H) / H;
        if (P.step !== n + 1) {
          const x0 = n === 0 ? e.sx : P.way![0] + P.way![1] * 190;
          let d = n === 0 ? side : P.way![1];
          if (Math.abs(x0 + d * 190 - cx) > W) d = -d;
          P.step = n + 1; P.way = [x0, d];
          if (n > 0) { this.burst(e.x, e.y - e.r, e.color, 5, 120); e.fire = Math.min(e.fire, 0.1); }  // lands - and shoots
        }
        const yb = (k: number) => k === 0 ? e.sy : HALF_H * 0.55 - (k - 1) * 42;
        e.x = P.way![0] + P.way![1] * 190 * f;
        e.y = yb(n) + (yb(n + 1) - yb(n)) * f + 130 * 4 * f * (1 - f);
        break;
      }
      case "edge": {
        // Slides down a side wall, then cuts straight across the screen above you, then on down the other wall.
        const wall = cx + side * (W + 10);
        if (P.step === 0) { e.x += clamp(wall - e.x, -500 * dt, 500 * dt); e.y -= 230 * dt; if (e.y < Math.max(this.sy + 150, -HALF_H * 0.3) && Math.abs(e.x - wall) < 5) { P.step = 1; this.burst(e.x, e.y, e.color, 8, 200); } }
        else if (P.step === 1) { e.x -= side * 600 * dt; if (Math.random() < 0.7) this.spark(e.x + side * e.r, e.y, side * 120, 0, 0.3, e.color.clone()); if (side * (e.x - cx) < -W) P.step = 2; }
        else e.y -= 260 * dt;
        break;
      }
      case "tether": {
        // Pairs spin round each other on a glowing tether as they come down, hold, then drop away.
        const pair = Math.floor(P.i / 2), np = Math.ceil(P.n / 2), ccx = cx + (pair - (np - 1) / 2) * 280;
        const ccy = Math.max(HALF_H * 0.3, HALF_H + 60 - 160 * t) - (t > 14 ? 260 * (t - 14) : 0);
        const a = t * 2.2 * (pair % 2 ? -1 : 1) + (P.i % 2) * Math.PI, rr = 85 + 25 * Math.sin(t * 1.3);
        e.x = ccx + Math.cos(a) * rr; e.y = ccy + Math.sin(a) * rr;
        if (P.i % 2 === 0 && Math.random() < 0.6 && this.enemies.some((o) => o.pr?.gid === P.gid && o.pr.i === P.i + 1 && o.dying <= 0)) {
          const s = Math.random() * 2 - 1; this.spark(ccx + Math.cos(a) * rr * s, ccy + Math.sin(a) * rr * s, 0, 0, 0.1, e.color.clone());
        }
        break;
      }
      case "spring": {
        // Bounces as if on a spring floor, high and hard, while it drifts slowly down.
        const floor = Math.max(HALF_H * 0.05, e.sy - 220 * t - 170) - (t > 14 ? 280 * (t - 14) : 0);
        e.x = e.sx + side * 50 * Math.sin(t * 0.7);
        e.y = floor + Math.abs(Math.sin(t * 2.4 + P.i)) * 190;
        break;
      }
      case "strafe": {
        // Fast runs across the screen at one height, a stop at each end, a lane lower each time.
        const lane = HALF_H - 130 - (P.i % 2) * 60, L = 2.1, run = 0.75, leave = t > 15 ? 320 * (t - 15) : 0;
        if (t < 1) { e.x = e.sx + (cx + side * W - e.sx) * t; e.y = e.sy + (lane - e.sy) * t; break; }
        const n = Math.floor((t - 1) / L), g = clamp(((t - 1) % L) / run, 0, 1), ef = g * g * (3 - 2 * g), d = n % 2 ? -side : side;
        e.x = cx + d * W * (1 - 2 * ef); e.y = lane - Math.min(n, 5) * 55 - leave;
        if (g > 0 && g < 1 && Math.random() < 0.7) this.spark(e.x + d * e.r, e.y, d * 160, 0, 0.25, e.color.clone());
        break;
      }
      case "stalk": {
        // Hunts round you like a hawk: swings from side to side over you at a distance, slowly closing in,
        // then breaks off and leaves. (Over you, not below: you're usually low on the screen.)
        if (t > 12 || !hunt) { steer(e.x, HALF_H + 400, 420, 2); go(); break; }
        const a = Math.PI / 2 + side * 1.25 * Math.sin(t * 0.8 + P.i), rr = Math.max(220, 360 - 12 * t);
        steer(clamp(this.sx + Math.cos(a) * rr, Math.max(-HALF_W + 50, cx - W - 50), Math.min(HALF_W - 50, cx + W + 50)), clamp(this.sy + Math.sin(a) * rr, -HALF_H + 50, HALF_H - 40), 560, 4); go();
        break;
      }
      case "courier": {
        // Gift Prism: streaks across from one side to the other, flashing every colour.
        const dir = e.sx < cx ? 1 : -1, hue = (t * 0.9) % 1;
        e.x = e.sx + dir * 380 * t; e.y = e.sy - 20 * t + 45 * Math.sin(t * 2.2);
        for (const m of e.mats) m.color.setHSL(hue, 1, 0.6).multiplyScalar(2.2);
        e.obj.rotation.z = t * 3;
        if (Math.random() < 0.6) this.spark(e.x - dir * e.r, e.y, -dir * 140, 0, 0.35, new THREE.Color().setHSL(hue, 1, 0.6).multiplyScalar(2));
        break;
      }
      case "formation": {
        // Neon Choir: a grid near the top that sways together; one note at a time swoops down at you in an
        // arc, fires, and comes back in from the top to its place.
        const cols = 6, col = P.i % cols, row = Math.floor(P.i / cols), gap = this.demo ? 70 : 95;
        const slotX = cx + (col - (cols - 1) / 2) * gap + 45 * Math.sin(t * 0.7), slotY = HALF_H - 130 - row * 70 + 8 * Math.sin(t * 1.4 + col) + (t > 32 ? 320 * (t - 32) : 0);
        const every = 0.95, cycle = P.n * every, order = (P.i * 5) % P.n, u = t - 3 - order * every;
        const m = u >= 0 ? Math.floor(u / cycle) : -1, d = u - m * cycle, s = col < cols / 2 ? -1 : 1;
        if (m >= 0 && 3 + order * every + m * cycle < 29 && d < 3.4) {
          if (!P.way || P.way[0] !== m) P.way = [m, hunt ? clamp(this.sx, cx - W, cx + W) : slotX];
          if (d < 1.9) {
            // Out to the side, then down through where you were when it broke off.
            const g = d / 1.9, h = 1 - g, ccx = slotX + s * 300, ccy = slotY - 150, ex = P.way[1], ey = -HALF_H - 90;
            e.x = h * h * slotX + 2 * h * g * ccx + g * g * ex; e.y = h * h * slotY + 2 * h * g * ccy + g * g * ey;
            if (d >= 0.55 && d - dt * e.pace < 0.55 && hunt) { const ax = this.sx - e.x, ay = this.sy - e.y, l = Math.hypot(ax, ay) || 1; this.protoFire(e, ax / l, ay / l, "aim:1:0:460"); }
          } else { const g = (d - 1.9) / 1.5, ef = g * g * (3 - 2 * g); e.x = slotX; e.y = HALF_H + 80 + (slotY - HALF_H - 80) * ef; }
        } else if (t < 2.2) enter(slotX, slotY, 2.2);
        else { e.x = slotX; e.y = slotY; }
        break;
      }
      case "siphon": {
        // Hovers over you and lowers a tractor beam: stay in it and it takes your wingman (or a weapon
        // level) and flees upward with it. Two beams at most, then it leaves.
        const w = P.way ?? (P.way = [0, 0, 0]);  // phase (0 hover, 1 beam, 2 flee, 3 leave), when it began, beams used
        const since = t - w[1];
        if (w[0] === 0) {
          steer(clamp(hunt ? this.sx : e.x, cx - W, cx + W), clamp(this.sy + 320, -HALF_H + 260, HALF_H - 170), 340, 3); go();
          if (!hunt) { w[0] = 3; w[1] = t; }
          else if (since > 1.6 && t > 2 && (Math.abs(e.x - this.sx) < 70 || since > 4)) { w[0] = 1; w[1] = t; P.acc = 0; }
        } else if (w[0] === 1) {
          const dr = Math.exp(-dt * 5); e.vx *= dr; e.vy *= dr; go();
          const L = 430, top = e.y - e.r * 0.6, live = since > 0.6;
          // The cone: narrow at the emitter, 240 px across at the bottom (dim while it warms up).
          for (let k = 0; k < (live ? 6 : 2); k++) { const f = Math.random(), hw = 14 + 106 * f; this.spark(e.x + (Math.random() * 2 - 1) * hw, top - f * L, 0, live ? 170 : 0, 0.18, live ? new THREE.Color(1.4, 0.7, 2.6) : new THREE.Color(0.7, 0.45, 1.3)); }
          if (live && this.dead <= 0) {
            const f = (top - this.sy) / L, hw = 14 + 106 * f;
            if (f > 0 && f < 1 && Math.abs(this.sx - e.x) < hw + this.hitR) {
              // Caught: drawn to the middle of the beam and up.
              P.acc += dt;
              this.sx += clamp(e.x - this.sx, -1, 1) * 80 * dt; this.sy = Math.min(this.sy + 70 * dt, HALF_H - 60);
              if (P.acc > 0.8) { this.siphonSteal(e); w[0] = P.stole ? 2 : 3; w[1] = t; }
            } else P.acc = Math.max(0, P.acc - dt);
          }
          if (w[0] === 1 && since > 3) { w[2]++; w[0] = w[2] >= 2 ? 3 : 0; w[1] = t; }
        } else if (w[0] === 2) {
          // Getting away with it: a gloating weave for a moment, then a slow climb - time to shoot it down.
          steer(clamp(e.x + Math.sin(t * 2.5) * 220, cx - W, cx + W), since < 1.5 ? e.y : HALF_H + 500, since < 1.5 ? 200 : 85, 2.5); go();
        } else { steer(e.x, HALF_H + 500, 420, 2.5); go(); }
        if (P.captive) P.captive.scale.setScalar(1 + 0.15 * Math.sin(t * 9));
        break;
      }
      case "anchor": {
        // Spark Hatchery: drops to a spot near the top and holds, sinking slowly. Its iris opens for a
        // second every 2.8 s and a line of four sparklings streams out.
        const hx = cx + side * W * 0.55, hy = HALF_H * 0.45;
        if (t < 1.6) enter(hx, hy, 1.6);
        else { e.x = hx + 10 * Math.sin(t * 0.9); e.y = hy - 10 * (t - 1.6) - (t > 18 ? 260 * (t - 18) : 0); }
        const cyc = (t - 1.6) % 2.8, open = t > 1.6 && t < 18 && cyc > 1.7;
        if (open && !P.open) { this.burst(e.x, e.y, e.color, 14, 240); sfx("shield", e.x / HALF_W, 0.3, 0.7); }
        P.open = open;
        e.obj.rotation.z += dt * (open ? 5 : 0.4);
        for (const m of e.mats) m.opacity = open ? 1 : 0.6;
        if (open) {
          const k = Math.floor((cyc - 1.7) / 0.22), k0 = Math.floor((cyc - dt * e.pace - 1.7) / 0.22);
          if (k !== k0 && k < 4 && this.enemies.length < 40) this.spawnProto(SPARKLING, e.x, e.y - e.r * 0.4, k, 4, P.gid + 100000);
        }
        break;
      }
      case "trickle": {
        // A sparkling: weaves down, drifting toward you.
        e.sx += clamp((hunt && t < 5 ? this.sx : e.sx) - e.sx, -1, 1) * 90 * dt;
        e.x = e.sx + 55 * Math.sin(t * 4 + P.i * 0.8); e.y = e.sy - 250 * t;
        break;
      }
      case "stream": {
        // Spite Swarm: single file along an S across the screen.
        const s0 = P.gid % 2 ? 1 : -1, u = t - P.i * 0.3;
        if (u < 0) { e.x = cx - s0 * (W + 120); e.y = HALF_H + 150; break; }
        e.x = cx - s0 * (W + 120) + s0 * 300 * u; e.y = HALF_H * 0.7 - 70 * u + 170 * Math.sin(u * 1.5);
        e.obj.rotation.z = Math.atan2(-s0 * 300, -70 + 255 * Math.cos(u * 1.5)) + Math.PI;
        break;
      }
      default: { const [px, py] = this.path(e, t); e.x = e.sx + px + e.ox; e.y = e.sy + py + e.oy; }
    }
    // Tricks that run all the time.
    const sx = sp.specials ?? [];
    if (sx.includes("phase")) { const off = Math.floor(t / 2) % 2 === 1; P.ghost = off; e.obj.visible = !off || Math.floor(t * 10) % 2 === 0; }
    if (sx.includes("invisible")) e.obj.visible = this.runTime - P.lastFire < 0.7 || Math.sin(t * 2.2 + P.i) > 0.75;
    if (sx.includes("regen") && this.runTime - P.hitT > 1) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.05 * dt);
    if (sx.includes("pull") && this.dead <= 0) {
      const pulls = sx.filter((s) => s === "pull").length, dx = e.x - this.sx, dy = e.y - this.sy, l = Math.hypot(dx, dy) || 1;
      if (l < 650) { this.sx = clamp(this.sx + (dx / l) * 110 * pulls * dt, -HALF_W + 50, HALF_W - 50); this.sy = clamp(this.sy + (dy / l) * 110 * pulls * dt, -HALF_H + 50, HALF_H - 60); }
      if (Math.random() < 0.4) { const a = Math.random() * Math.PI * 2; this.spark(e.x + Math.cos(a) * 160, e.y + Math.sin(a) * 160, -Math.cos(a) * 300, -Math.sin(a) * 300, 0.4, new THREE.Color(0.8, 0.9, 2.2)); }
    }
    if (sx.includes("heal")) { let best: Enemy | null = null, bd = 420; for (const o of this.enemies) { if (o === e || o.dying > 0) continue; const d = Math.hypot(o.x - e.x, o.y - e.y); if (d < bd && o.hp < o.maxHp) { bd = d; best = o; } } if (best) { best.hp = Math.min(best.maxHp, best.hp + best.maxHp * 0.08 * dt); if (Math.random() < 0.5) { const f = Math.random(); this.spark(e.x + (best.x - e.x) * f, e.y + (best.y - e.y) * f, 0, 0, 0.15, new THREE.Color(0.4, 2.4, 0.8)); } } }
    if (sx.includes("buff")) this.buffT = 0.2;
    if (sx.includes("jam")) this.jamT = 0.2;
    if (sx.includes("slowAura") && Math.hypot(e.x - this.sx, e.y - this.sy) < 170) this.slowT = Math.max(this.slowT, 0.3);
    if (sx.includes("timebomb") && t > 4.5) { for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; this.fireShots(e, Math.cos(a), Math.sin(a), 1, 0, 300, new THREE.Color(0.8, 2.2, 2.4), 9); } this.kill(e, false); return; }
    if (sx.includes("enrage") && !P.enraged && e.hp < e.maxHp * 0.5) { P.enraged = true; e.fireMin *= 0.5; e.fireMax *= 0.5; for (const m of e.mats) m.color.lerp(new THREE.Color(2.4, 0.3, 0.3), 0.6); }
    if (sx.includes("charge") && P.enraged) { const [lx, ly] = lock(); e.sx += lx * 480 * dt; e.sy += ly * 480 * dt; }
    if (sx.includes("fence") && P.i % 2 === 0) {
      // A laser line to its partner: it hurts.
      const mate = this.enemies.find((o) => o !== e && o.dying <= 0 && o.pr?.gid === P.gid && o.pr.i === P.i + 1);
      if (mate) {
        for (let k = 0; k < 3; k++) { const f = Math.random(); this.spark(e.x + (mate.x - e.x) * f, e.y + (mate.y - e.y) * f, 0, 0, 0.08, new THREE.Color(2.4, 0.3, 0.8)); }
        const vx = mate.x - e.x, vy = mate.y - e.y, L2 = vx * vx + vy * vy || 1, f = clamp(((this.sx - e.x) * vx + (this.sy - e.y) * vy) / L2, 0, 1);
        if (this.dead <= 0 && Math.hypot(e.x + vx * f - this.sx, e.y + vy * f - this.sy) < 12 + this.hitR) this.hurt(12 * e.dmgMul);
      }
    }
    if (sx.includes("echo")) {
      // Its echo flies the same path two seconds later, and hurts too.
      if (Math.floor(e.age * 10) !== Math.floor((e.age - dt) * 10)) P.trail.push([e.x, e.y]);
      if (P.trail.length > 20) { const [hx, hy] = P.trail[P.trail.length - 20]; this.spark(hx, hy, 0, 0, 0.12, new THREE.Color(2.4, 1, 2)); if (this.dead <= 0 && Math.hypot(hx - this.sx, hy - this.sy) < e.r + this.hitR) this.hurt(10 * e.dmgMul); }
    }
    // An aimed shot being lined up (sniper, railgun): a dotted line, locked for the last 0.3 s.
    if (P.aimT > 0) {
      P.aimT -= dt;
      if (P.aimKind === "snipe" && P.aimT > 0.3) { const dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1; P.aimDir = [dx / l, dy / l]; }
      const [dx, dy] = P.aimDir;
      for (let k = 0; k < 3; k++) { const d = 40 + Math.random() * 900; this.spark(e.x + dx * d, e.y + dy * d, 0, 0, 0.06, P.aimT < 0.3 ? new THREE.Color(2.6, 2.6, 2.6) : new THREE.Color(2.4, 0.2, 0.3)); }
      if (P.aimT <= 0) {
        if (P.aimKind === "rail") for (let k = 0; k < 7; k++) this.eshots.push({ x: e.x, y: e.y - 30 - k * 40, vx: 0, vy: -this.shotSpeed(1100), r: 9, color: new THREE.Color(2.6, 0.5, 0.7), dmg: 14 * e.dmgMul, life: 3 });
        else this.eshots.push({ x: e.x + dx * 30, y: e.y + dy * 30, vx: dx * this.shotSpeed(950), vy: dy * this.shotSpeed(950), r: 8, color: new THREE.Color(2.6, 2.6, 2.6), dmg: 18 * e.dmgMul, life: 3 });
        sfx("laser", e.x / HALF_W, 0.4, 1.4);
      }
    }
    // A sweeping spray (gatling, pylon).
    if (P.sprayT > 0) { P.sprayT -= dt; P.acc += dt; while (P.acc > 0.08) { P.acc -= 0.08; const ang = -Math.PI / 2 + Math.sin(P.sprayT * 2.4) * 1.0; this.fireShots(e, Math.cos(ang), Math.sin(ang), 1, 0, 460, new THREE.Color(sp.color).multiplyScalar(2.2), 8); } }
  }
  /** A Siphon's beam caught you: it takes your wingman, or else a weapon level (or, with nothing to take, it hurts). */
  private siphonSteal(e: Enemy) {
    const P = e.pr!;
    if (this.has("wingman")) { this.addons = this.addons.filter((a) => a !== "wingman"); P.stole = "wingman"; }
    else if (this.weapon > 1) { this.weapon--; P.stole = "weapon"; }
    else { this.hurt(20 * e.dmgMul); return; }
    // The stolen goods hang under it, pulsing.
    const mat = lineMaterial(0xaaf0ff, 2.5, 2.2); e.mats.push(mat);
    P.captive = polylines([vv([[0, -16], [12, 12], [0, 5], [-12, 12], [0, -16]])], false, mat);
    P.captive.position.set(0, -e.r - 26, 1); e.obj.add(P.captive);
    this.say(P.stole === "wingman" ? "WINGMAN SIPHONED - SHOOT IT DOWN TO GET IT BACK!" : "WEAPON LEVEL SIPHONED - SHOOT IT DOWN TO GET IT BACK!", 2.5);
    sfx("warning", e.x / HALF_W, 0.7, 1.4);
    this.flash = Math.max(this.flash, 0.15);
  }

  // --- Upgrade orbs ---
  /** Drop an orb holding the next bonus upgrade (it counts as that bonus). */
  private dropGift(x: number, y: number, quiet = false) {
    const kind = this.nextUpgrade;
    this.bonusIndex++;
    const mat = lineMaterial(UPGRADES[kind].color, 3, 2.4);
    const obj = polylines([vv([[0, 22], [18, 0], [0, -22], [-18, 0], [0, 22]]), circle(9, 16)], [false, true], mat);
    this.root.add(obj);
    this.gifts.push({ x, y, age: 0, kind, obj, mat });
    if (!quiet) this.say(`UPGRADE ORB: ${UPGRADES[kind].name} - GRAB IT`, 2);
  }
  /** Orbs drift down slowly; close to the ship they're drawn in and taken. */
  private updateGifts(dt: number) {
    for (const g of this.gifts) {
      g.age += dt;
      const dx = this.sx - g.x, dy = this.sy - g.y, d = Math.hypot(dx, dy) || 1;
      if (this.dead <= 0 && d < 160) { g.x += (dx / d) * 480 * dt; g.y += (dy / d) * 480 * dt; }
      else { g.y -= 70 * dt; g.x += Math.sin(g.age * 2) * 30 * dt; }
      g.obj.position.set(g.x, g.y, 4); g.obj.rotation.z = g.age * 2; g.obj.scale.setScalar(1 + 0.15 * Math.sin(g.age * 6));
      g.obj.visible = g.age < 14 || Math.floor(g.age * 8) % 2 === 0;
      if (this.dead <= 0 && d < this.ramR + 22) { this.take(g.kind); this.burst(g.x, g.y, new THREE.Color(UPGRADES[g.kind].color).multiplyScalar(2), 30, 320); g.age = 99; }
    }
    for (const g of this.gifts) if (g.age > 17 || g.y < -HALF_H - 60) this.dropGiftObj(g);
    this.gifts = this.gifts.filter((g) => g.age <= 17 && g.y >= -HALF_H - 60);
  }
  private dropGiftObj(g: { obj: THREE.Object3D; mat: LineMaterial }) {
    this.root.remove(g.obj);
    g.obj.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    disposeMaterial(g.mat);
  }
  private clearGifts() { for (const g of this.gifts) this.dropGiftObj(g); this.gifts = []; this.spoiledGids.clear(); }

  /** A new area near you (not right on you): an outline flickers for a second, then it's live. */
  private addZone(b: Boss, kind: ZoneKind) {
    const surround = !!BOSS_DEFS[b.kind].surround, Z = ZONES[kind], cap = surround ? (b.phase === 2 ? 4 : 3) : b.phase === 2 ? 8 : 5;
    if (this.zones.filter((z) => z.age < z.life).length >= cap) return;
    const r = Z.r * (surround ? 0.5 : 1), a = b.rng.range(0, Math.PI * 2), d = b.rng.range(r * 0.55, r * 1.2);
    let x = this.sx + Math.cos(a) * d, y = this.sy + Math.sin(a) * d;
    if (surround) { const dx = x - b.x, dy = y - b.y, l = Math.hypot(dx, dy); if (l > PEN_R) { x = b.x + (dx / l) * PEN_R; y = b.y + (dy / l) * PEN_R; } }
    x = clamp(x, -HALF_W + 60, this.demo && !demoWide ? HALF_W * 0.28 : HALF_W - 60); y = clamp(y, -HALF_H + 60, HALF_H - 120);
    const obj = new THREE.Group(), col = new THREE.Color(Z.color);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const ring = lineMaterial(Z.color, 2.5, 2);
    obj.add(fill, polylines([circle(r, 48), circle(r * 0.7, 40)], true, ring));
    obj.position.set(x, y, -1.5);
    this.root.add(obj);
    this.zones.push({ kind, x, y, r, age: 0, life: Z.life, obj, fill, ring });
    if (!b.zoneSeen.has(kind)) { b.zoneSeen.add(kind); this.say(Z.name, 2.6); }
    sfx("whoosh", x / HALF_W, 0.4, 0.5);
  }
  /** Areas: they warn for a second, then act on you while you're inside, and fade at the end. */
  private updateZones(dt: number) {
    this.poisonT -= dt; this.staticT -= dt;
    for (const z of [...this.zones]) {
      z.age += dt;
      if (z.age >= z.life) { this.dropZone(z); continue; }
      const warn = z.age < 1.1, fade = clamp((z.life - z.age) / 1.5, 0, 1), col = ZONES[z.kind].color;
      (z.fill.material as THREE.MeshBasicMaterial).opacity = warn ? (Math.floor(z.age * 10) % 2 ? 0.05 : 0.12) : (0.16 + 0.05 * Math.sin(this.runTime * 3 + z.x)) * fade;
      z.ring.opacity = warn ? (Math.floor(z.age * 10) % 2 ? 0.3 : 1) : fade;
      z.obj.rotation.z += dt * (z.kind === "void" ? -1.2 : 0.2);
      if (!warn && Math.random() < 0.25 * fade) { const a = Math.random() * Math.PI * 2, q = Math.sqrt(Math.random()) * z.r; this.spark(z.x + Math.cos(a) * q, z.y + Math.sin(a) * q, 0, z.kind === "fire" ? 90 : 25, 0.5, new THREE.Color(col).multiplyScalar(1.8)); }
      if (warn || this.dead > 0) continue;
      const dx = this.sx - z.x, dy = this.sy - z.y, d = Math.hypot(dx, dy);
      if (d > z.r) continue;
      if (z.kind === "poison") this.poisonT = 2;
      else if (z.kind === "fire") this.dotAcc += 24 * dt;
      else if (z.kind === "frost") this.slowT = Math.max(this.slowT, 0.25);
      else if (z.kind === "static") this.staticT = 0.25;
      else if (z.kind === "void") { const l = d || 1; this.sx -= (dx / l) * this.shotSpeed(190) * dt; this.sy -= (dy / l) * this.shotSpeed(190) * dt; if (d < z.r * 0.3) this.dotAcc += 14 * dt; }
    }
    if (this.poisonT > 0 && this.dead <= 0) { this.dotAcc += 6 * dt; if (Math.random() < 0.3) this.spark(this.sx + (Math.random() - 0.5) * 30, this.sy, 0, 60, 0.4, new THREE.Color(0.5, 2.4, 0.6)); }
    if (this.staticT > 0 && Math.random() < 0.4) this.spark(this.sx + (Math.random() - 0.5) * 40, this.sy + 20, (Math.random() - 0.5) * 200, 80, 0.2, new THREE.Color(2.4, 2.2, 0.5));
    if (this.dotAcc >= 4) { const d = Math.floor(this.dotAcc); this.dotAcc -= d; this.hurt(d, true); }
  }
  /** Damage over time (areas): no hit flash or invulnerability, and it goes through shields. */
  private dotHurt(dmg: number) {
    if (this.demo) { if (this.labWaves) this.labHits++; return; }
    const scale = (this.skill === 0 ? 0.6 : this.skill === 2 ? 1.3 : 1) * (this.level.gentle?.damage ?? 1) * (this.level.harm ?? 1);
    this.hull -= dmg * scale;
    this.lastHurt = this.runTime;
    if (this.hull <= 0) { this.invuln = 0; this.shieldHits = 0; this.hull = 0.01; this.hurt(1); }  // (goes the usual way: lose a life)
  }
  private dropZone(z: Zone) {
    this.root.remove(z.obj); z.fill.geometry.dispose(); (z.fill.material as THREE.Material).dispose(); disposeMaterial(z.ring);
    z.obj.traverse((o) => { const m = o as THREE.Mesh; if (m !== z.fill) m.geometry?.dispose(); });
    this.zones.splice(this.zones.indexOf(z), 1);
  }
  private clearZones() { for (const z of [...this.zones]) this.dropZone(z); this.poisonT = 0; this.staticT = 0; this.dotAcc = 0; }

  /** Concept bosses' own rules. Regrow: a destroyed wall plate comes back after 7 s while its layer still
   *  stands. Bloom: shielded all over except about 3 s in every 6.5, and it attacks only while open.
   *  Escape: ESCAPE_AFTER s into the fight it leaves with the loot. */
  private bossTwist(b: Boss, def: BossDef, dt: number) {
    if (def.twist === "regrow") {
      for (const p of b.parts) {
        if (p.alive || p.stage !== b.stage || p.deadAt === undefined) continue;
        const left = p.deadAt + 7 - b.age, wx = b.x + p.ox, wy = b.y + p.oy, c = new THREE.Color(p.mat.color.getHex()).multiplyScalar(2);
        if (left < 2 && Math.random() < 0.6) { const a = Math.random() * Math.PI * 2; this.spark(wx + Math.cos(a) * p.r * 1.5, wy + Math.sin(a) * p.r * 1.5, -Math.cos(a) * 90, -Math.sin(a) * 90, 0.3, c); }
        if (left <= 0) {
          p.alive = true; p.hp = p.maxHp * 0.6; p.obj.visible = true; p.deadAt = undefined;
          this.burst(wx, wy, c, 16, 240); sfx("shield", wx / HALF_W, 0.4, 0.8);
          this.say(`${p.label}: A PLATE GREW BACK`, 1.5);
          this.refreshShields();
        }
      }
    } else if (def.twist === "bloom") {
      const cyc = b.age % 6.5, open = cyc > 3.5 || b.leaving;
      if (b.hidden === open) {
        b.hidden = !open; this.refreshShields();
        if (open) { this.burst(b.x, b.y, new THREE.Color(def.color).multiplyScalar(2), 30, 420); sfx("warning", b.x / HALF_W, 0.5, 1.5); }
      }
      if (!open) { if (b.attack) this.endAttack(b); b.nextAttack = Math.max(b.nextAttack, 0.25); }
      // Bright while open, dim while shut, flickering just before it opens.
      const warn = !open && cyc > 2.9 && Math.floor(b.age * 12) % 2 === 0;
      if (!b.rage) b.frameMat.color.set(def.color).multiplyScalar(open || warn ? 2 : 0.6);
    } else if (def.twist === "escape" && !b.leaving) {
      const left = b.escapeAt - b.age;
      if (left < 15 && left + dt >= 15) this.say("15 SECONDS - IT'S ABOUT TO RUN", 2);
      if (left <= 0) { b.leaving = true; this.endAttack(b); this.say("THE RUNNER ESCAPED WITH THE LOOT", 2.5); }
    }
  }
  /** A prototype's attack (its spec's fire, or `code`). */
  private protoFire(e: Enemy, ax: number, ay: number, code?: string) {
    const P = e.pr!, raw = code ?? P.spec.fire ?? "";
    if (!raw) return;
    P.lastFire = this.runTime;
    const slow = raw.includes("!slow"), [c, a, b, v] = raw.replace("!slow", "").split(":");
    const col = new THREE.Color(P.spec.color).multiplyScalar(2.2), n0 = this.eshots.length, dm = e.dmgMul;
    switch (c) {
      case "aim": this.fireShots(e, ax, ay, +a || 1, +b || 0, +v || 480, col, 9); break;
      case "fan": this.fireShots(e, ax, ay, +a || 7, 15, 380, col, 9); break;
      case "ring": { const n = +a || 8; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2 + P.spin; this.fireShots(e, Math.cos(t), Math.sin(t), 1, 0, 240, col, 10); } P.spin += 0.2; break; }
      case "spiral": P.spin += 0.35; for (const k of [0, Math.PI]) this.fireShots(e, Math.cos(P.spin + k), Math.sin(P.spin + k), 1, 0, 280, col, 9); break;
      case "down": { const n = +a || 3; for (let i = 0; i < n; i++) this.eshots.push({ x: e.x + (i - (n - 1) / 2) * 30, y: e.y - e.r, vx: 0, vy: -this.shotSpeed(460), r: 8, color: col.clone(), dmg: 10 * dm, life: 5 }); break; }
      case "bounce": this.fireShots(e, ax, ay, 1, 0, 420, col, 10); this.eshots[this.eshots.length - 1].bounce = +a || 2; break;
      case "seek": for (const s of [-1, 1]) this.eshots.push({ x: e.x + s * 20, y: e.y, vx: s * 200, vy: -80, r: 10, color: new THREE.Color(2.4, 1, 0.2), dmg: 12 * dm, life: 5, homing: 1.6 }); break;
      case "flak": { const sp = this.shotSpeed(420), d = Math.max(150, e.y - this.sy - 40); this.eshots.push({ x: e.x, y: e.y, vx: 0, vy: -sp, r: 12, color: new THREE.Color(2.4, 2, 0.5), dmg: 10 * dm, life: 6, fuse: d / sp }); break; }
      case "snipe": case "rail": P.aimT = 0.9; P.aimKind = c; P.aimDir = c === "rail" ? [0, -1] : [ax, ay]; break;
      case "mortar": {
        const T = 1.3, g = 520, tx = this.sx, ty = this.sy;
        this.eshots.push({ x: e.x, y: e.y, vx: (tx - e.x) / T, vy: (ty - e.y) / T + 0.5 * g * T, r: 13, color: new THREE.Color(2.4, 1.4, 0.4), dmg: 14 * dm, life: T + 0.05, grav: g });
        for (let i = 0; i < 10; i++) { const q = (i / 10) * Math.PI * 2; this.spark(tx + Math.cos(q) * 40, ty + Math.sin(q) * 40, 0, 0, T, new THREE.Color(2.4, 0.4, 0.3)); }
        break;
      }
      case "spray": P.sprayT = 1.6; break;
      case "mine": this.eshots.push({ x: e.x, y: e.y - 20, vx: 0, vy: -95, r: 15, color: new THREE.Color(2.4, 2, 0.4), dmg: 18 * dm, life: 9, fuse: 1.6 + Math.random() * 0.6 }); break;
      case "spawn": {
        if (this.enemies.length > 14) break;
        const kind: EnemyKind = a === "recall" ? this.lastKilled : a === "random" ? (["drone", "fighter", "splitter", "burster"] as EnemyKind[])[Math.floor(Math.random() * 4)] : (a as EnemyKind);
        if (kind === "proto" || kind === "node" || kind === "worm") break;
        const m = this.spawn(kind, e.x, e.y - 30, Math.random() < 0.5 ? 1 : -1, 0, false, 4200 + this.waveIndex++ * 13); this.burst(m.x, m.y, m.color, 8, 160);
        break;
      }
      case "bolt": for (let i = 0; i < 5; i++) this.eshots.push({ x: e.x, y: e.y - 30 - i * 34, vx: 0, vy: -this.shotSpeed(780), r: 7, color: new THREE.Color(2.4, 2.4, 0.6), dmg: 10 * dm, life: 4 }); sfx("lightning", e.x / HALF_W, 0.25); break;
      case "ink": this.eshots.push({ x: e.x, y: e.y, vx: ax * this.shotSpeed(240), vy: ay * this.shotSpeed(240), r: 18, color: new THREE.Color(1.2, 0.4, 2.2), dmg: 10 * dm, life: 6, fuse: 1.1, look: "ink" }); break;
      case "trail": case "wall": this.eshots.push({ x: e.x, y: e.y, vx: 0, vy: 0, r: c === "wall" ? 12 : 10, color: col.clone(), dmg: 10 * dm, life: c === "wall" ? 5 : 3 }); break;
      case "smoke": this.eshots.push({ x: e.x, y: e.y, vx: 0, vy: -30, r: 60, color: new THREE.Color(0.3, 0.3, 0.36), dmg: 0, life: 4 }); break;
      case "row": { const y = clamp(this.sy + (Math.random() - 0.5) * 200, -HALF_H + 80, 100), dir = e.x < 0 ? 1 : -1; for (let i = 0; i < 6; i++) this.eshots.push({ x: e.x - dir * i * 40, y, vx: dir * this.shotSpeed(520), vy: 0, r: 9, color: col.clone(), dmg: 10 * dm, life: 5 }); break; }
      case "ramp": { P.rate++; this.fireShots(e, ax, ay, 1, 0, 480, col, 9); if (P.rate >= 7) { P.rate = 1; e.fire = 3; this.burst(e.x, e.y, new THREE.Color(2.4, 0.5, 0.2), 12, 200); } else e.fire = (P.spec.every ?? 1.2) / P.rate; break; }
      case "emp": for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; this.fireShots(e, Math.cos(t), Math.sin(t), 1, 0, 230, new THREE.Color(0.4, 2.4, 2.4), 11); this.eshots[this.eshots.length - 1].emp = true; } break;
      case "arp": { const k = P.step++ % 8, ang = -Math.PI / 2 + (k < 4 ? k : 7 - k) * 0.22 - 0.33; this.fireShots(e, Math.cos(ang), Math.sin(ang), 1, 0, 420, col, 8); break; }
      case "random": this.protoFire(e, ax, ay, ["aim:3:12", "ring:10", "down:5", "fan:7", "mine", "spiral"][Math.floor(Math.random() * 6)]); return;
      case "rift": this.protoFire(e, ax, ay, "ring:8"); return;
      case "reverse": for (const s of this.eshots) { s.vx = -s.vx; s.vy = -s.vy; } this.flash = Math.max(this.flash, 0.15); break;
      case "breath": this.fireShots(e, ax, ay, 9, 6, 260, new THREE.Color(2.6, 0.8, 0.2), 10); break;
      case "burst": e.burst = +a || 3; e.burstT = 0; break;
      case "copy": if (this.playerFiring) this.eshots.push({ x: e.x, y: e.y - 30, vx: 0, vy: -this.shotSpeed(700), r: 7, color: new THREE.Color(2.4, 0.4, 0.4), dmg: 8 * dm, life: 3 }); break;
    }
    if (slow) for (let i = n0; i < this.eshots.length; i++) this.eshots[i].slow = true;
  }
  /** A hit on a prototype: its tricks may stop it (returns false). */
  private protoHit(e: Enemy, dmg: number, quiet: boolean, w: WeaponKind): boolean {
    const P = e.pr!, sx = P.spec.specials ?? [];
    if (P.ghost) return false;
    P.hitT = this.runTime;
    if (P.spec.move === "school" && !P.provoked) for (const o of this.enemies) if (o.pr?.gid === P.gid) o.pr.provoked = true;
    const blocked = (sx.includes("front") && w !== "lava" && w !== "shock" && w !== "missile" && Math.abs(this.sx - e.x) < e.r * 1.4 && this.sy < e.y) || (sx.includes("repel") && w === "pulse");
    if (blocked) { if (!quiet) this.burst(e.x, e.y - e.r, new THREE.Color(0.6, 0.8, 2.2), 4, 160); return false; }
    if (sx.includes("reflect") && (w === "pulse" || w === "laser")) {
      if (!quiet || Math.random() < 0.05) { const dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1; this.fireShots(e, dx / l, dy / l, 1, 0, 520, new THREE.Color(2.4, 2.4, 2.6), 8); }
      return false;
    }
    if (sx.includes("absorb")) { P.absorbed += dmg; if (P.absorbed > e.maxHp * 0.8) { P.absorbed = 0; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; this.fireShots(e, Math.cos(a), Math.sin(a), 1, 0, 300, new THREE.Color(2.6, 2.6, 2.6), 10); } } }
    return true;
  }
  /** A prototype destroyed: splits, explosions, rewards, nets and revivals. */
  private protoDeath(e: Enemy, scored: boolean) {
    const P = e.pr!, sx = P.spec.specials ?? [];
    if (sx.includes("explode")) {
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.fireShots(e, Math.cos(a), Math.sin(a), 1, 0, 300, new THREE.Color(P.spec.color).multiplyScalar(2.2), 9); }
      if (sx.includes("volatile")) for (const o of [...this.enemies]) if (o !== e && o.dying <= 0 && Math.hypot(o.x - e.x, o.y - e.y) < 170) this.hitEnemy(o, 30, true, "lava");
    }
    if (sx.includes("split") && P.depth < 2) for (const s of [-1, 1]) { const c = this.spawnProto(P.base, e.x + s * 24, e.y, P.i, P.n, P.gid, P.depth + 1); c.sx += s * 30; }
    if (sx.includes("coins") && scored) this.dropCoins(e.x, e.y, 120);
    if (sx.includes("gift") && scored) this.dropGift(e.x, e.y);
    if (sx.includes("chorus")) {
      if (!scored) this.spoiledGids.add(P.gid);
      else if (!this.spoiledGids.has(P.gid) && !this.enemies.some((o) => o !== e && o.dying <= 0 && o.pr?.gid === P.gid)) {
        this.score += 1500; this.dropGift(e.x, e.y, true);
        this.say("FULL CHORUS!  +1,500 AND AN UPGRADE ORB", 2.5);
        this.burst(e.x, e.y, new THREE.Color(0.6, 2.4, 2), 40, 420);
      }
    }
    if (P.stole) {
      // Shot down with your stolen goods: you get them back.
      if (P.stole === "wingman") { if (!this.has("wingman")) this.addons.push("wingman"); } else this.weapon = Math.min(5, this.weapon + 1);
      this.say(P.stole === "wingman" ? "WINGMAN RESCUED!" : "WEAPON LEVEL RESCUED!", 2);
      this.burst(e.x, e.y - e.r - 26, new THREE.Color(0.7, 2.2, 2.6), 26, 300); sfx("powerUp", e.x / HALF_W, 0.8);
      P.stole = undefined;
    }
    if (sx.includes("spite") && scored && this.dead <= 0) {
      // A parting shot at you - three if you were close.
      const dx = this.sx - e.x, dy = this.sy - e.y, d = Math.hypot(dx, dy) || 1, close = d < 280;
      this.fireShots(e, dx / d, dy / d, close ? 3 : 1, 16, close ? 400 : 330, new THREE.Color(2.6, 0.4, 0.6), 8);
    }
    if (sx.includes("battery")) this.secCool = 0;
    if (sx.includes("net") && P.i === 0) for (const o of [...this.enemies]) if (o !== e && o.dying <= 0 && o.pr?.gid === P.gid) this.kill(o, scored);
    if (sx.includes("revive") && this.enemies.some((o) => o !== e && o.dying <= 0 && o.pr?.gid === P.gid)) this.revives.push({ base: P.base, x: e.x, y: e.y, at: this.runTime + 3, gid: P.gid, i: P.i, n: P.n });
  }

  /** A boss's minions: `n` of a kind from a spot on the boss (at most 10 minions out at once). */
  private minions(b: Boss, kind: EnemyKind, n: number, ox: number, oy: number) {
    const out = this.enemies.filter((e) => e.dying <= 0 && e.group === -1).length, ring = !!BOSS_DEFS[b.kind].surround, em = ring ? this.emitters(b) : [];
    for (let i = 0; i < n && out + i < (ring ? 4 : 10); i++) {
      const side = i % 2 ? 1 : -1, from = em[(i + b.attackIndex) % Math.max(1, em.length)];
      const x = from ? from.x * 0.85 + b.x * 0.15 : b.x + (ox + side * 40 * i) * b.scale, y = from ? from.y * 0.85 + b.y * 0.15 : b.y + oy * b.scale;
      const e = this.spawn(kind, x, y, side, i * 2.1 + b.rng.range(0, 1), false, 6000 + this.waveIndex++ * 17);
      e.vx = side * 160; e.vy = -140;
      if (kind === "squid") e.tx = 0.2;  // its first jet
      this.burst(x, y, e.color, 8, 180);
    }
  }

  /** Where shots come from: the open section's parts. */
  private emitters(b: Boss) { return b.parts.filter((p) => p.alive && p.stage === b.stage).map((p) => ({ x: b.x + p.ox, y: b.y + p.oy, r: p.r })); }

  /** Set-up during the warning: laser guide lines, a charge's target. */
  private beginAttack(b: Boss, at: BossAttack) {
    const em = this.emitters(b);
    switch (at.kind) {
      case "grid": {
        // Vertical beams leaving one lane free (near where you are, but not exactly).
        const lanes = [-560, -280, 0, 280, 560], free = b.rng.int(0, 4);
        at.lanes = lanes.filter((_, i) => i !== free);
        for (const x of at.lanes) this.addBeam(x, HALF_H + 40, -Math.PI / 2, 1100, 30, true, ATTACKS.grid.warn + ATTACKS.grid.time);
        break;
      }
      case "sweep": {
        // (A ring boss, all round you in a small pen, sweeps with one beam: two crossing the pen leave nowhere to go.)
        for (const e of b.kind.startsWith("cb") ? em.slice(0, BOSS_DEFS[b.kind].surround ? 1 : 2) : em) { const a = Math.atan2(this.sy - e.y, this.sx - e.x); this.addBeam(e.x, e.y, a, 1500, 22, true, ATTACKS.sweep.warn + ATTACKS.sweep.time, e); }
        break;
      }
      case "charge": sfx("warning", 0, 0.5, 1.4); break;
      case "gust": b.wind = this.sx > b.x ? 1 : -1; break;  // blows you further from under it
      case "tilt": at.aim = this.sx > 0 ? -1 : 1; break;  // tilts away from the side you're on
      case "rewind": {
        // It marks where you are now: when the warning ends, you're sent back there.
        at.at = [this.sx, this.sy];
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; this.spark(this.sx + Math.cos(a) * 46, this.sy + Math.sin(a) * 46, 0, 0, ATTACKS.rewind.warn, new THREE.Color(0.6, 2.4, 1.6)); }
        break;
      }
      case "swipe": {
        // A red band over the bottom of the screen: the sweep will come through there - fly up out of it.
        const top = SWIPE_TOP, h = top + HALF_H + 60;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF_W + 100, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.05, 0.15), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        m.position.set(0, -HALF_H - 60 + h / 2, -2);
        this.root.add(m); b.zone = m;
        at.aim = this.sx > 0 ? 1 : -1;  // starts from the side you're on
        break;
      }
      case "cannon": {
        const c = b.parts.find((p) => p.label === "MAIN CANNON") ?? b.parts[0];
        const x = b.x + c.ox, y = b.y + c.oy;
        this.addBeam(x, y, Math.atan2(this.sy - y, this.sx - x), 1500, 58, true, ATTACKS.cannon.warn + ATTACKS.cannon.time, { x, y });
        break;
      }
    }
  }

  /** The moment the warning ends. */
  private fireStart(b: Boss, at: BossAttack) {
    for (const beam of this.beams) beam.warn = false;  // guide lines become lasers
    if (at.kind === "grid" || at.kind === "sweep" || at.kind === "cannon") sfx("laser", 0, 1, at.kind === "cannon" ? 0.4 : 0.6);
    if (at.kind === "rewind" && at.at && this.dead <= 0) {
      this.burst(this.sx, this.sy, new THREE.Color(0.6, 2.4, 1.6), 14, 260);
      [this.sx, this.sy] = at.at; this.vx = 0; this.vy = 0; this.invuln = Math.max(this.invuln, 0.5);
      this.burst(this.sx, this.sy, new THREE.Color(0.6, 2.4, 1.6), 20, 320); sfx("whoosh", this.sx / HALF_W, 0.8, 0.6);
    }
    if (at.kind === "charge") b.charge = { t: 0, x0: b.x, tx: clamp(this.sx, -HALF_W + 250, HALF_W - 250), ty: clamp(this.sy + 120, -HALF_H + 150, HALF_H - 250) };
  }

  private fireAttack(b: Boss, at: BossAttack, dt: number, pace: number) {
    const em = this.emitters(b);
    at.step -= dt;
    const every = (sec: number) => { if (at.step > 0) return false; at.step = sec * pace; return true; };
    const aimAt = (e: { x: number; y: number }) => { const dx = this.sx - e.x, dy = this.sy - e.y, l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l] as [number, number]; };
    const fake = (e: { x: number; y: number; r: number }) => ({ x: e.x, y: e.y, r: e.r * 0.6 }) as Enemy;
    switch (at.kind) {
      case "volley":
        if (every(0.7)) for (const e of em) { const [ax, ay] = aimAt(e); this.fireShots(fake(e), ax, ay, 3, 13, 470, new THREE.Color(2, 1.6, 0.3), 9); }
        break;
      case "fan":
        if (every(0.5)) { const e = em[at.n % em.length]; at.n++; const base = -Math.PI / 2 + Math.sin(at.n * 0.6) * 0.45; for (let i = 0; i < 7; i++) { const a = base + (i - 3) * 0.2; this.fireShots(fake(e), Math.cos(a), Math.sin(a), 1, 0, 320, new THREE.Color(0.4, 1.6, 2), 10); } }
        break;
      case "ring":
        if (every(0.9)) {
          const e = em[at.n++ % em.length];  // two parts take turns, so the gaps stay readable
          const [ax, ay] = aimAt(e), gap = Math.atan2(ay, ax) + b.rng.range(-0.35, 0.35);
          for (let i = 0; i < 20; i++) { const a = gap + (i / 20) * Math.PI * 2; if (i < 2 || i > 17) continue; this.fireShots(fake(e), Math.cos(a), Math.sin(a), 1, 0, 250, new THREE.Color(0.6, 2, 0.6), 11); }
        }
        break;
      case "spiral":
        if (every(0.13)) { const e = em[0]; b.spiral += 0.32; for (let i = 0; i < 2; i++) { const a = b.spiral + i * Math.PI; this.fireShots(fake(e), Math.cos(a), Math.sin(a), 1, 0, 290, new THREE.Color(2, 0.4, 0.6), 10); } }
        break;
      case "missiles":
        if (every(1.1)) for (const e of em) for (const side of [-1, 1]) {
          this.eshots.push({ x: e.x + side * e.r * 0.6, y: e.y - e.r * 0.4, vx: side * 220, vy: -120, r: 10, color: new THREE.Color(2.4, 1, 0.2), dmg: 14, life: 5.5, homing: 1.9 });
          sfx("missile", e.x / HALF_W, 0.5, 0.7);
        }
        break;
      case "mines":
        if (every(0.6)) {
          const e = em[at.n++ % em.length];
          const x = clamp(e.x + b.rng.range(-320, 320), -HALF_W + 60, HALF_W - 60);
          this.eshots.push({ x, y: e.y - e.r * 0.5, vx: 0, vy: -95, r: 15, color: new THREE.Color(2.4, 2, 0.4), dmg: 18, life: 9, fuse: b.rng.range(1.6, 2.2) });
        }
        break;
      case "punch":
        if (every(0.7)) { const feet = b.parts.filter((q) => q.alive && q.arm && (q.punchT ?? -1) < 0); if (feet.length) this.launchPunch(b, feet[at.n++ % feet.length]); }
        break;
      case "slam": if (every(0.65)) this.strike(b); break;
      case "swipe": {
        // One pass across (two from the second section on), the tentacle's end low over the bottom.
        const passes = b.stage >= 1 ? 2 : 1, T0 = ATTACKS.swipe.time, done = 1 - at.t / T0, f = clamp(done * passes, 0, passes), i = Math.min(passes - 1, Math.floor(f));
        const p = f - i, e = p * p * (3 - 2 * p), dir = i % 2 ? -at.aim : at.aim, far = HALF_W + 160;
        const x = dir * (far - 2 * far * e), y = -HALF_H + 110 + Math.sin(p * Math.PI) * 40;
        if (!b.swipe) b.swipe = { tent: dir > 0 ? b.tents.length - 1 : 0, x, y };
        b.swipe.tent = dir > 0 ? b.tents.length - 1 : 0; b.swipe.x = x; b.swipe.y = y;
        if (this.dead <= 0 && this.sy < SWIPE_TOP && Math.abs(this.sx - x) < 80) this.hurt(25 * this.rageMul);
        if (Math.random() < 0.6) this.spark(x, y, -dir * 300, 120, 0.4, new THREE.Color(1.6, 0.6, 2.4));
        if (b.zone) (b.zone.material as THREE.MeshBasicMaterial).opacity = 0.08;
        break;
      }
      case "ink":
        if (every(0.85)) {
          const e = em[at.n++ % em.length], [ax, ay] = aimAt(e);
          for (const d of [-0.35, 0, 0.35]) { const c = Math.cos(d), s = Math.sin(d); this.eshots.push({ x: e.x, y: e.y, vx: (ax * c - ay * s) * this.shotSpeed(230), vy: (ax * s + ay * c) * this.shotSpeed(230), r: 18, color: new THREE.Color(1.2, 0.4, 2.2), dmg: 10, life: 6, fuse: 1.1, look: "ink" }); }
        }
        break;
      case "squids": if (every(0.7)) this.minions(b, "squid", 2, 0, -60); break;
      case "launch": if (every(0.8)) for (const h of b.parts.filter((p) => p.label === "HANGARS")) this.minions(b, "interceptor", 1, h.lx ?? h.bx!, h.ly ?? h.by!);
        break;
      case "turrets":
        if (every(0.32)) for (const p of b.parts.filter((q) => q.label === "TURRETS")) {
          const x = b.x + p.ox, y = b.y + p.oy, [ax, ay] = aimAt({ x, y });
          this.eshots.push({ x: x + ax * 40, y: y + ay * 40, vx: ax * this.shotSpeed(560), vy: ay * this.shotSpeed(560), r: 8, color: new THREE.Color(0.6, 2.4, 1), dmg: 10, life: 4 });
        }
        break;
      case "acid":
        if (every(0.75)) {
          const e = em[at.n++ % em.length];
          for (let i = -2; i <= 2; i++) this.eshots.push({ x: e.x, y: e.y, vx: (this.sx - e.x) * 0.45 + i * 110, vy: 160, r: 11, color: new THREE.Color(0.6, 2.4, 0.4), dmg: 10, life: 6, grav: 520 });
          sfx("enemyShot", e.x / HALF_W, 0.4, 0.6);
        }
        break;
      case "swarm": if (every(0.7)) this.minions(b, "wasp", 2, 0, 150); break;
      case "eggs":
        if (every(0.65)) { const x = b.x + b.rng.range(-60, 60) * b.scale, y = b.y + 150 * b.scale; this.eshots.push({ x, y, vx: b.rng.range(-140, 140), vy: -70, r: 14, color: new THREE.Color(2.4, 1.6, 0.5), dmg: 10, life: 9, fuse: b.rng.range(1.4, 2), look: "egg" }); }
        break;
      case "minions": if (every(0.8)) { this.minions(b, BOSS_DEFS[b.kind].minion ?? "drone", 2, 0, -60); if (b.kind.startsWith("cb")) for (const e of em) { const [ax, ay] = aimAt(e); this.fireShots(fake(e), ax, ay, 3, 14, 430, new THREE.Color(BOSS_DEFS[b.kind].color).multiplyScalar(2.2), 9); } } break;
      case "balls":
        // Big bouncing balls (they can be shot down).
        if (every(b.kind.startsWith("cb") ? 0.55 : 0.9)) { const e = em[at.n++ % em.length], [ax, ay] = aimAt(e); this.eshots.push({ x: e.x, y: e.y, vx: ax * this.shotSpeed(330), vy: ay * this.shotSpeed(330), r: 22, color: new THREE.Color(2.2, 2.2, 2.4), dmg: 14, life: 7, bounce: 3, homing: 0.01 }); }
        break;
      case "summon":
        // The older bosses call in help: drones, fighters or blinkers.
        if (at.n++ === 0) {
          if (b.kind === "fortress") this.minions(b, "drone", 4, 0, -140);
          else if (b.kind === "dreadnought") for (const s of [-1, 1]) { const f = this.spawn("fighter", s * (HALF_W - 120), b.y, -s, 0, false, 8000 + this.waveIndex++ * 13); f.vx = 0; }
          else this.minions(b, "blinker", 2, 0, -120);
        }
        break;
      case "broadside":
        if (every(0.22)) {
          for (const e of em) this.eshots.push({ x: e.x + b.rng.range(-e.r, e.r), y: e.y - e.r * 0.6, vx: b.rng.range(-30, 30), vy: -this.shotSpeed(420), r: 9, color: new THREE.Color(2.4, 0.7, 1.6), dmg: 10, life: 5 });
          if (at.n++ % 3 === 0) sfx("enemyShot", b.x / HALF_W, 0.4, 0.8);
        }
        break;
      case "hatch":
        // Tiny turtles from under the shell (at most 10 out at once): they swim after you.
        if (every(0.6) && this.enemies.filter((e) => e.kind === "turtlet" && e.dying <= 0).length < 10) {
          for (const side of [-1, 1]) {
            const e = this.spawn("turtlet", b.x + side * 120 * b.scale, b.y + 40 * b.scale, side, 0, false, 9000 + this.waveIndex++ * 13);
            e.vx = side * 260; e.vy = -60;
            this.burst(e.x, e.y, e.color, 8, 160);
          }
          sfx("boomSmall", b.x / HALF_W, 0.3, 1.6);
        }
        break;
      // grid / sweep: the beams do the work (updateBeams); charge: the movement does.
      default: this.signature(b, at, dt, em, every, aimAt, pace);
    }
  }

  /** The concept bosses' signature attacks (one each). */
  private signature(b: Boss, at: BossAttack, dt: number, em: { x: number; y: number; r: number }[], every: (s: number) => boolean, aimAt: (e: { x: number; y: number }) => [number, number], pace = 1) {
    const e0 = em[0] ?? { x: b.x, y: b.y, r: 40 }, sp = (v: number) => this.shotSpeed(v), C = (r: number, g: number, bl: number) => new THREE.Color(r, g, bl);
    const shot = (x: number, y: number, vx: number, vy: number, r: number, color: THREE.Color, more: Partial<Shot> = {}) => this.eshots.push({ x, y, vx, vy, r, color, dmg: 10, life: 5, ...more });
    const elapsed = ATTACKS[at.kind].time - at.t;
    // Marked spots strike a moment after the warning sparks.
    if (at.marks) for (const m of at.marks) {
      m[2] -= dt;
      if (m[2] > 0 || m[2] < -9) continue;
      m[2] = -99;
      if (at.kind === "lightning") { for (let i = 0; i < 9; i++) shot(m[0] + b.rng.range(-8, 8), HALF_H - i * (2 * HALF_H / 8), 0, -sp(300), 9, C(2.4, 2.4, 0.8), { life: 0.5 }); sfx("lightning", m[0] / HALF_W, 0.5); }
      else if (at.kind === "eruption") for (let i = 0; i < 5; i++) shot(m[0] + (i - 2) * 16, -HALF_H - 10, (i - 2) * 40, sp(b.rng.range(820, 980)), 12, C(2.6, 0.9, 0.2), { grav: 1100, life: 3 });
      else if (at.kind === "firefall") shot(m[0], HALF_H + 10, 0, -sp(90), 14, C(2.6, 1.2, 0.2), { grav: 1300, life: 3 });
    }
    const mark = (x: number, y: number, t: number, color: THREE.Color, vertical: boolean) => {
      (at.marks ??= []).push([x, y, t]);
      for (let i = 0; i < 10; i++) this.spark(vertical ? x + b.rng.range(-6, 6) : x + b.rng.range(-30, 30), vertical ? -HALF_H + (i / 9) * 2 * HALF_H : y + b.rng.range(0, 20), 0, vertical ? 0 : 60, t, color);
    };
    const cb = b.kind.startsWith("cb");
    switch (at.kind) {
      case "pull": if (cb && every(0.32)) { b.spiral += 0.5; for (let i = 0; i < 3; i++) { const a = b.spiral + (i * Math.PI * 2) / 3; shot(e0.x, e0.y, Math.cos(a) * sp(240), Math.sin(a) * sp(240), 10, C(1.2, 1.2, 2.6)); } } break;
      case "hide": if (cb && every(0.55)) for (const p of b.parts.filter((q) => q.alive)) { if (b.rng.chance(0.6)) continue; const x = b.x + p.ox, y = b.y + p.oy, [ax, ay] = aimAt({ x, y }); shot(x, y, ax * sp(400), ay * sp(400), 9, C(2, 2, 2.4)); } break;
      case "gust": if (cb && every(0.3)) { const x = -b.wind * (HALF_W - 10), y = clamp(this.sy + b.rng.range(-200, 200), -HALF_H + 50, HALF_H - 50); shot(x, y, b.wind * sp(380), b.rng.range(-40, 40), 9, C(1.4, 2.4, 2)); } break;
      case "coil":
        // A ring closes in on where you are, with one wide gap to break out through. Two rings, 1.5 s apart
        // (not sped up with the boss); the gap faces open space (towards the middle of a ring boss's pen,
        // never into its wall); the rings fade when the attack ends, so they can't trap you in the next one.
        if (at.n < 2 && elapsed >= at.n * 1.5) {
          at.n++;
          const cx = this.sx, cy = this.sy, open = BOSS_DEFS[b.kind].surround ? { x: b.x, y: b.y } : { x: 0, y: 0 };
          const gap = Math.hypot(open.x - cx, open.y - cy) > 60 ? Math.atan2(open.y - cy, open.x - cx) + b.rng.range(-0.35, 0.35) : b.rng.range(0, Math.PI * 2);
          for (let i = 3; i < 24; i++) { const a = gap + (i / 26) * Math.PI * 2; shot(cx + Math.cos(a) * 330, cy + Math.sin(a) * 330, -Math.cos(a) * 125, -Math.sin(a) * 125, 10, C(0.4, 2, 2.4), { life: Math.min(2.6, at.t + 0.2) }); }
          sfx("warning", cx / HALF_W, 0.3, 1.8);
        }
        break;
      case "crossfire":
        // Shots from the left and right edges of the screen, in turn, at your height.
        if (every(0.17)) {
          const s = at.n++ % 2 ? 1 : -1, x = s * (HALF_W - 20), y = clamp(this.sy + b.rng.range(-150, 150), -HALF_H + 60, HALF_H - 60), [ax, ay] = aimAt({ x, y });
          shot(x, y, ax * sp(430), ay * sp(430), 9, C(2.4, 0.5, 1.8));
        }
        break;
      case "timestop": {
        // Every shot on screen freezes; it sets a clock-face of new shots round itself; then time runs again.
        if (at.n === 0) {
          at.n = 1;
          for (const s of this.eshots) if (!s.held) { s.held = [s.vx, s.vy]; s.vx = 0; s.vy = 0; }
          this.flash = Math.max(this.flash, 0.3); sfx("shield", 0, 0.8, 0.5);
        }
        if (at.n === 1 && every(0.12)) {
          const k = (at.aim = (at.aim + 1) % 12), a = (k / 12) * Math.PI * 2 - Math.PI / 2, v = sp(300);
          this.eshots.push({ x: e0.x + Math.cos(a) * 90, y: e0.y + Math.sin(a) * 90, vx: 0, vy: 0, r: 10, color: C(1.6, 2, 2.6), dmg: 10, life: 6, held: [Math.cos(a) * v, Math.sin(a) * v] });
          sfx("menuMove", e0.x / HALF_W, 0.5, 2);
        }
        if (at.n === 1 && elapsed > 2.3) { at.n = 2; for (const s of this.eshots) if (s.held) { [s.vx, s.vy] = s.held; s.held = undefined; } sfx("whoosh", 0, 0.8, 1.2); }
        break;
      }
      case "breath":
        // Each head its own breath: fire (a cone), ice (slowing), lightning (a fast line).
        if (every(0.16)) em.forEach((e, k) => {
          const el = (k + Math.floor(at.n / 6)) % 3, [ax, ay] = aimAt(e), a = Math.atan2(ay, ax);
          if (el === 0) { const q = a + b.rng.range(-0.3, 0.3); shot(e.x, e.y, Math.cos(q) * sp(380), Math.sin(q) * sp(380), 10, C(2.6, 0.9, 0.2), { life: 2.2 }); }
          else if (el === 1) { const q = a + b.rng.range(-0.22, 0.22); shot(e.x, e.y, Math.cos(q) * sp(280), Math.sin(q) * sp(280), 11, C(0.6, 1.8, 2.6), { life: 3, slow: true }); }
          else if (at.n % 4 === 0) for (let i = 0; i < 4; i++) shot(e.x + ax * i * 30, e.y + ay * i * 30, ax * sp(780), ay * sp(780), 7, C(2.4, 2.4, 0.7));
        });
        at.n++;
        break;
      case "mirror": {
        // Your own guns, as many as you have, fired back at you as fast thin shots.
        if (every(0.2)) for (const e of em) { const [ax, ay] = aimAt(e); this.fireShots({ x: e.x, y: e.y, r: e.r * 0.6 } as Enemy, ax, ay, Math.max(1, this.weapon), 7, 620, C(0.8, 1.8, 2.6), 7); }
        break;
      }
      case "orbit":
        // Rings of shots that curve (space bends round it) - alternately left and right.
        if (every(0.6)) { const s = at.n++ % 2 ? 1 : -1; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + at.n * 0.3; shot(e0.x, e0.y, Math.cos(a) * sp(230), Math.sin(a) * sp(230), 10, C(1.4, 1, 2.6), { spin: s * 1.1, life: 6 }); } }
        break;
      case "web":
        // Web blobs: they fly at you, stop and stay a while; touching one slows you. Shoot them away.
        if (every(0.3)) { const e = em[at.n++ % em.length], [ax, ay] = aimAt(e); shot(e.x, e.y, ax * sp(360), ay * sp(360), 26, C(1.6, 1.6, 1.8), { dmg: 4, slow: true, life: 8, stop: b.rng.range(0.6, 1.1), shoot: true }); if (at.n % 2) this.fireShots({ x: e.x, y: e.y, r: e.r } as Enemy, ax, ay, 3, 12, 460, C(2.4, 2, 0.6), 9); }
        break;
      case "firefall":
        // Fire falls from the top near you; sparks show where a moment before.
        if (every(0.2)) mark(clamp(this.sx + b.rng.range(-300, 300), -HALF_W + 40, HALF_W - 40), HALF_H - 20, 0.5, C(2.6, 1, 0.2), false);
        break;
      case "glitch":
        // Columns of corrupt data on a grid near you; a hit reverses your controls for a while.
        if (every(0.42)) { const x = clamp(Math.round((this.sx + b.rng.range(-240, 240)) / 120) * 120, -HALF_W + 60, HALF_W - 60); for (let i = 0; i < 3; i++) shot(x, HALF_H + 10 + i * 46, 0, -sp(380), 13, C(0.4, 2.6, 0.8), { rev: true }); }
        break;
      case "lightning":
        // A flicker where you are, then the bolt.
        if (every(0.5)) mark(clamp(this.sx + b.rng.range(-50, 50), -HALF_W + 40, HALF_W - 40), 0, 0.6, C(2.4, 2.4, 1), true);
        break;
      case "sandwave":
        // A wave of sand rolls up from the bottom across the whole width; one gap.
        if (every(1.2 / pace)) { const n = Math.floor((2 * HALF_W) / 70), gap = b.rng.int(1, n - 5); for (let i = 0; i <= n; i++) if (i < gap || i > gap + 3) shot(-HALF_W + i * 70, -HALF_H - 10, 0, sp(230), 13, C(2.4, 1.8, 0.7), { life: 6 }); sfx("whoosh", 0, 0.5, 0.7); }
        break;
      case "coral":
        // A coral wall grows across the screen (a gap at one end); it stays a while. Shoot a way through.
        if (every(1.0) && at.n++ < 2) {
          const y = clamp(this.sy + b.rng.range(120, 260), -HALF_H + 120, HALF_H - 200), n = Math.floor((2 * HALF_W) / 48), gap = b.rng.int(1, n - 4);
          for (let i = 0; i <= n; i++) if (i < gap || i > gap + 3) shot(-HALF_W + i * 48, y, 0, 0, 16, C(2.4, 0.9, 1.4), { life: 7, shoot: true });
          sfx("shield", 0, 0.5, 0.6);
        }
        break;
      case "puppets": {
        // Every minion fires at you at the same moment, and a psychic ring goes out.
        if (every(0.65)) {
          const mins = this.enemies.filter((q) => q.dying <= 0 && q.group === -1);
          if (mins.length < 2) this.minions(b, BOSS_DEFS[b.kind].minion ?? "drone", 2, 0, -60);
          for (const q of mins) { const [ax, ay] = aimAt(q); shot(q.x, q.y, ax * sp(420), ay * sp(420), 9, C(2.2, 0.6, 2.4)); this.burst(q.x, q.y, C(2.2, 0.6, 2.4), 4, 120); }
          const [ax, ay] = aimAt(e0), gap = Math.atan2(ay, ax);
          if (at.n++ % 2) for (let i = 2; i < 20; i++) { const a = gap + (i / 20) * Math.PI * 2; shot(e0.x, e0.y, Math.cos(a) * sp(200), Math.sin(a) * sp(200), 9, C(1.6, 0.6, 2.4)); }
        }
        break;
      }
      case "torpedo":
        // Big slow torpedoes that steer at you and burst after a while - shoot them first.
        if (every(0.5)) for (const e of em) shot(e.x, e.y - e.r * 0.5, b.rng.range(-120, 120), -sp(170), 16, C(0.4, 2.4, 2), { homing: 0.8, fuse: 2.8, life: 6, dmg: 14 });
        break;
      case "rainbow":
        // A white shot that splits into a rainbow fan aimed at you.
        if (every(0.75)) { const e = em[at.n++ % em.length], [ax, ay] = aimAt(e); shot(e.x, e.y, ax * sp(340), ay * sp(340), 13, C(2.6, 2.6, 2.6), { fuse: 0.75, split: 7 }); }
        break;
      case "eruption":
        // Fountains of lava from the bottom of the screen; sparks on the floor first.
        if (every(0.5)) mark(clamp(this.sx + b.rng.range(-280, 280), -HALF_W + 60, HALF_W - 60), -HALF_H + 10, 0.55, C(2.6, 0.8, 0.2), false);
        break;
      case "deal":
        // Four cards, dealt across the top half; each flips into its suit's attack unless you shoot it.
        if (every(0.32) && at.n < 6) {
          const k = at.n++, tx = (k - 2.5) * (HALF_W * 0.32), ty = b.rng.range(60, 220), dx = tx - e0.x, dy = ty - e0.y, T = 0.8;
          shot(e0.x, e0.y, dx / T, dy / T, 18, C(2.4, 2.4, 2.4), { stop: T, fuse: 1.7, card: b.rng.int(0, 3), shoot: true, life: 4 });
          { const [ax, ay] = aimAt(e0); this.fireShots({ x: e0.x, y: e0.y, r: e0.r } as Enemy, ax, ay, 2, 10, 450, C(2.4, 2.4, 2.4), 8); }
          sfx("menuMove", e0.x / HALF_W, 0.6, 1.4);
        }
        break;
      case "tilt": {
        // The table tilts: your ship and every shot slide one way; big balls bounce about.
        if (this.dead <= 0) this.sx = clamp(this.sx + at.aim * this.shotSpeed(220) * dt, -HALF_W + 50, HALF_W - 50);
        for (const s of this.eshots) s.vx += at.aim * 260 * dt;
        if (Math.random() < 0.5) this.spark(-at.aim * HALF_W * Math.random(), (Math.random() * 2 - 1) * HALF_H, at.aim * 900, -120, 0.35, C(1.6, 2.2, 1.6));
        if (every(0.45)) { const e = em[at.n++ % em.length] ?? e0, [ax, ay] = aimAt(e); shot(e.x, e.y, ax * sp(330), ay * sp(330), 22, C(2.2, 2.2, 2.4), { bounce: 3, life: 7, dmg: 14 }); this.fireShots({ x: e.x, y: e.y, r: e.r } as Enemy, ax, ay, 3, 14, 420, C(1.6, 2.4, 1.6), 9); }
        break;
      }
      case "rewind":
        // (You were sent back as it began.) Static bursts all round.
        if (every(0.22)) for (let i = 0; i < 3; i++) { const a = b.rng.range(0, Math.PI * 2); shot(e0.x, e0.y, Math.cos(a) * sp(300), Math.sin(a) * sp(300), 8, C(1.8, 1.8, 2.2)); }
        break;
      case "beat": {
        // On the beat, faster each section: drum (a ring), strings (a line across), brass (a blast), choir (curling shots).
        const beat = [0.6, 0.5, 0.42][Math.min(2, b.stage)] ?? 0.5;
        if (every(beat)) {
          const k = at.n++ % 4, [ax, ay] = aimAt(e0);
          if (k === 0) { const g = Math.atan2(ay, ax); for (let i = 2; i < 16; i++) { const a = g + (i / 16) * Math.PI * 2; shot(e0.x, e0.y, Math.cos(a) * sp(240), Math.sin(a) * sp(240), 10, C(2.6, 0.6, 0.6)); } sfx("boomSmall", 0, 0.6, 0.7); }
          else if (k === 1) { const s = at.n % 8 < 4 ? 1 : -1, y = clamp(this.sy + 60, -HALF_H + 80, HALF_H - 80); for (let i = 0; i < 6; i++) shot(-s * (HALF_W + 10 + i * 50), y + i * 14, s * sp(520), 0, 8, C(0.6, 2.2, 2.6)); sfx("enemyShot", 0, 0.5, 1.6); }
          else if (k === 2) { this.fireShots({ x: e0.x, y: e0.y, r: e0.r } as Enemy, ax, ay, 5, 9, 460, C(2.6, 2, 0.4), 10); sfx("enemyShot", 0, 0.6, 0.8); }
          else { for (const s of [-1, 1]) shot(e0.x, e0.y, ax * sp(260), ay * sp(260), 11, C(2.2, 0.8, 2.6), { spin: s * 1.4 }); sfx("enemyShot", 0, 0.5, 2.2); }
        }
        break;
      }
      case "bulwark":
        // Walls of shots coming down from it, a gap in each.
        if (every(1.2 / pace)) { const n = Math.floor((2 * HALF_W) / 58), gap = b.rng.int(1, n - 5); for (let i = 0; i <= n; i++) if (i < gap || i > gap + 3) shot(-HALF_W + i * 58, b.y - 150 * b.scale, 0, -sp(170), 11, C(0.5, 1.8, 2.6), { life: 8 }); }
        break;
      case "petals":
        // Rings that curl round in loops, like petals.
        if (every(0.6)) { const s = at.n++ % 2 ? 1 : -1; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + at.n * 0.4; shot(e0.x, e0.y, Math.cos(a) * sp(220), Math.sin(a) * sp(220), 10, C(2.6, 0.8, 2), { spin: s * 1.6, life: 5 }); } }
        break;
      case "coins":
        // Gold coins tossed out - they blink, then burst.
        if (every(0.35)) { const e = em[at.n++ % em.length]; shot(e.x, e.y, b.rng.range(-280, 280), b.rng.range(60, 220), 11, C(2.6, 2.1, 0.3), { grav: 420, fuse: b.rng.range(1.3, 1.9), life: 4 }); sfx("coin", e.x / HALF_W, 0.4, 0.8); }
        break;
    }
  }

  /** A card flips: spades - blades at you; hearts - heals the boss; diamonds - a shard burst; clubs - minions. */
  private flipCard(m: Shot, out: Shot[]) {
    const k = m.card ?? 0, col = SUIT_COLOR[k].clone();
    this.burst(m.x, m.y, col, 14, 240); sfx("menuSelect", m.x / HALF_W, 0.5, 1.3);
    if (k === 0) { const a0 = Math.atan2(this.sy - m.y, this.sx - m.x); for (let i = -2; i <= 2; i++) { const a = a0 + i * 0.16; out.push({ x: m.x, y: m.y, vx: Math.cos(a) * 480, vy: Math.sin(a) * 480, r: 8, color: col.clone(), dmg: 10, life: 4 }); } }
    else if (k === 1) {
      const b = this.boss;
      if (b) { for (const p of b.parts) if (p.alive && p.stage === b.stage) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.12); this.burst(b.x, b.y, col, 20, 300); this.say("HEARTS - IT HEALED", 1.4); }
    }
    else if (k === 2) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; out.push({ x: m.x, y: m.y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, r: 9, color: col.clone(), dmg: 10, life: 4 }); }
    else if (this.enemies.filter((q) => q.dying <= 0 && q.group === -1).length < 10) { const e = this.spawn(this.boss ? BOSS_DEFS[this.boss.kind].minion ?? "drone" : "drone", m.x, m.y, 1, 0, false, 6600 + this.waveIndex++ * 11); e.group = -1; }
  }

  private endAttack(b: Boss) {
    for (const s of this.eshots) if (s.held) { [s.vx, s.vy] = s.held; s.held = undefined; }
    b.attack = null;
    b.swipe = null;
    if (b.zone) { this.root.remove(b.zone); b.zone.geometry.dispose(); (b.zone.material as THREE.Material).dispose(); b.zone = null; }
    for (const beam of this.beams) { this.root.remove(beam.obj); (beam.glow.material as THREE.Material).dispose(); (beam.core.material as THREE.Material).dispose(); }
    this.beams = [];
    for (const p of b.parts) p.obj.scale.setScalar(1);
  }

  // --- Laser beams (boss): a thin guide line first, then a beam that hurts ---
  private beams: Beam[] = [];
  private beamGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

  private addBeam(x: number, y: number, ang: number, len: number, half: number, warn: boolean, life: number, from?: { x: number; y: number }) {
    const glow = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 0.04, 0.25), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const core = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.35, 0.8), transparent: true, opacity: 1, depthWrite: false, toneMapped: false }));
    core.position.z = 0.5;
    const obj = new THREE.Group();
    obj.add(glow, core);
    this.root.add(obj);
    this.beams.push({ obj, glow, core, x, y, ang, len, half, warn, life, follow: !!from, ox: from ? from.x - (this.boss?.x ?? 0) : 0, oy: from ? from.y - (this.boss?.y ?? 0) : 0 });
  }

  private updateBeams(dt: number) {
    const b = this.boss;
    for (const beam of [...this.beams]) {
      beam.life -= dt;
      if (beam.life <= 0) { this.root.remove(beam.obj); (beam.glow.material as THREE.Material).dispose(); (beam.core.material as THREE.Material).dispose(); this.beams.splice(this.beams.indexOf(beam), 1); continue; }
      if (beam.follow && b) {
        // A sweeping beam rides with the boss and turns toward you, slowly: keep moving.
        beam.x = b.x + beam.ox; beam.y = b.y + beam.oy;
        const want = Math.atan2(this.sy - beam.y, this.sx - beam.x);
        let d = want - beam.ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        const turn = b && BOSS_DEFS[b.kind].surround ? 0.32 : 0.42;  // (slower round a ring boss pen)
        if (!beam.warn) beam.ang += clamp(d, -turn * dt, turn * dt);  // the guide line holds still: move off it
      }
      beam.obj.position.set(beam.x, beam.y, 3);
      beam.obj.rotation.z = beam.ang - Math.PI / 2;
      const flick = 0.85 + 0.3 * Math.random();
      if (beam.warn) {
        beam.glow.scale.set(4, beam.len, 1); (beam.glow.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.2 * Math.sin(this.runTime * 30);
        beam.core.scale.set(1.5, beam.len, 1); (beam.core.material as THREE.MeshBasicMaterial).opacity = 0.5;
        continue;
      }
      beam.glow.scale.set(beam.half * 1.7 * flick, beam.len, 1); (beam.glow.material as THREE.MeshBasicMaterial).opacity = 0.45;
      beam.core.scale.set(beam.half * 0.45, beam.len, 1); (beam.core.material as THREE.MeshBasicMaterial).opacity = 1;
      // Does it touch the ship?
      if (this.dead <= 0) {
        const dx = this.sx - beam.x, dy = this.sy - beam.y, ca = Math.cos(beam.ang), sa = Math.sin(beam.ang);
        const along = dx * ca + dy * sa, across = Math.abs(-dx * sa + dy * ca);
        if (along > 0 && along < beam.len && across < beam.half + this.hitR) this.hurt(12 * this.rageMul);
      }
    }
  }

  // --- Bonuses: every 4,000 points the next upgrade in a fixed order is given straight away ---
  private updateOffers() {
    if (this.portal || this.score < this.nextBonus) return;
    this.nextBonus = (Math.floor(this.score / BONUS_EVERY) + 1) * BONUS_EVERY;
    const kind = this.nextUpgrade;
    this.bonusIndex++;
    this.take(kind);
    this.burst(this.sx, this.sy, new THREE.Color(UPGRADES[kind].color), 30, 320);
  }

  /** The upgrade the next bonus gives. */
  get nextUpgrade(): Upgrade { return BONUS_ORDER[this.bonusIndex % BONUS_ORDER.length]; }

  private take(kind: Upgrade) {
    let extra = "";
    switch (kind) {
      case "weapon": if (this.weapon < 5) this.weapon++; else { this.score += 2000; extra = "  (MAX: +2,000)"; } break;
      case "rapid": this.fireRate = Math.min(2, this.fireRate * 1.18); break;
      case "power": this.damage *= 1.25; break;
      case "shield": this.shieldHits += 4; break;
      case "repair": this.hull = Math.min(this.maxHull, this.hull + 0.6 * this.maxHull); break;
      case "life": this.lives++; break;
    }
    this.say("BONUS!  " + UPGRADES[kind].name + extra, 2);
    sfx("powerUp", this.sx / HALF_W, 0.9);
  }

  // --- Tunnels: mandatory, at fixed distances ---
  private updatePortal(dt: number) {
    const t = this.level.tunnels[this.tunnelIndex];
    if (!t) return;
    if (!this.portal && this.dist >= t.at) {
      const mats = [lineMaterial(0xff8c1a, 4, 2.4), lineMaterial(0x19e6ff, 2.5, 1.6)];
      const obj = new THREE.Group();
      obj.add(polylines([circle(130, 48)], true, mats[0]));
      obj.add(polylines([circle(95, 40), circle(60, 32), circle(30, 24)], true, mats[1]));
      this.portal = { obj, mats, x: 0, y: HALF_H + 160 };
      obj.position.set(0, this.portal.y, -30);
      this.root.add(obj);
      this.say(`TUNNEL ${this.tunnelIndex + 1} AHEAD`);
    }
    const p = this.portal;
    if (!p) return;
    p.y -= 260 * dt;
    p.obj.position.set(p.x, p.y, -30);
    p.obj.rotation.z += dt * 1.5;
    const s = 1 + 0.08 * Math.sin(this.runTime * 6);
    p.obj.scale.set(s, s, 1);
    if (p.y <= this.sy + 30) this.enterTunnel();
  }

  private enterTunnel() {
    const t = this.level.tunnels[this.tunnelIndex];
    if (this.portal) { this.root.remove(this.portal.obj); this.portal.mats.forEach(disposeMaterial); this.portal = null; }
    sfx("whoosh", 0, 1);
    this.flash = 1;
    this.tunnelStart = this.dist;
    this.tunnel = new TunnelRun(t.length, this.level.seed * 13 + this.tunnelIndex * 101 + 5, t.simplicity, this.skill);
    this.tunnelIndex++;
    this.say("TUNNEL DIVE");
    for (const e of [...this.enemies]) this.remove(e);
    if (this.boss) this.removeBoss();
    this.eshots = [];
    this.coinDrops = []; this.clearGifts();
    this.coinMesh.count = 0;
    if (this.dead > 0) { this.dead = 0; this.hull = this.maxHull; }
  }

  private updateTunnel(dt: number, input: Input) {
    const run = this.tunnel!;
    const res = run.update(dt, input);
    this.dist = this.tunnelStart + run.s / 100;
    if (run.message) this.say(run.message);
    if (res === "running") return;
    // Crash or not, the tunnel counts in full: everyone's run stays in step.
    this.dist = this.tunnelStart + run.length / 100;
    run.dispose();
    this.tunnel = null;
    this.flash = 1;
    this.invuln = 2.5;
    this.sx = 0; this.sy = -300; this.vx = this.vy = 0;
    this.nextWave = this.dist + 60;
    if (res === "crashed") {
      this.say("SHIP LOST - BACK OUTSIDE");
      this.weapon = Math.max(1, this.weapon - 1);
      this.loseLife();
    } else {
      const bonus = 2000 * this.tunnelIndex, coins = 50 * this.tunnelIndex;
      this.score += bonus;
      this.coins += coins;
      this.say(`TUNNEL CLEARED  +${bonus}   +${coins} COINS`);
      sfx("powerUp", 0, 1);
    }
  }

  // --- Gallery: one enemy (or the ship) at a time, using the real game logic ---
  /** Show this in the gallery: clears the field and starts its demo. */
  setDemo(kind: DemoKind) {
    for (const e of [...this.enemies]) this.remove(e);
    if (this.boss) this.removeBoss();
    this.shots = []; this.eshots = [];
    this.demo = kind;
    this.demoT = 0; this.demoSpawnT = 0.5; this.demoSpawnedAt = 0; this.demoPhase = -1;
    this.demoMove = "default"; this.demoVar = 0; this.manualT = 0;
    this.labWaves = null; this.labQueue = [];
    this.clearZones();
    this.weapon = kind === "ship" ? 1 : kind in BOSS_DEFS ? 4 : 3;
    this.primaries = ["pulse"];
    this.addons = [];
    this.secondary = null;
    this.coinDrops = []; this.clearGifts();
    for (const p of this.pools) { this.root.remove(p.obj); p.obj.geometry.dispose(); }
    this.pools = [];
    for (const w of this.waves) { this.root.remove(w.obj); w.obj.geometry.dispose(); disposeMaterial(w.mat); }
    this.waves = [];
    this.fireRate = 1; this.damage = 1; this.shieldHits = 0; this.hull = this.maxHull;
    this.sx = DEMO_X; this.sy = -300; this.vx = 0; this.vy = 0; this.invuln = 0;
    this.showHits = false;
    this.messageT = 0;
  }

  private updateDemo(dt: number, input: Input) {
    const k = this.demo!;
    this.runTime += dt;
    this.demoT += dt;
    const isBoss = k in BOSS_DEFS;
    let fire = false, fire2 = false, slow = false;
    let tx = DEMO_X + Math.sin(this.runTime * 0.9) * 170;
    if (k === "hangar") {
      // The hangar preview: the ship flies its loadout against a shower of rocks.
      fire = true; fire2 = true;
      tx = this.demoRocks(dt);
    } else if (k === "ship" || k === "weapons") {
      // Walk through the ship's abilities (or its weapons), one at a time, then start over.
      const steps = k === "ship" ? SHIP_DEMO : WEAPON_DEMO;
      const total = steps.reduce((a, p) => a + p.t, 0);
      let t = this.demoT % total, phase = 0;
      while (t >= steps[phase].t) { t -= steps[phase].t; phase++; }
      const st = steps[phase];
      if (phase !== this.demoPhase) {
        this.demoPhase = phase;
        this.say(st.msg, st.t - 0.2);
        this.weapon = st.lvl;
        this.fireRate = st.rate ?? 1;
        this.primaries = [st.gun ?? "pulse"];
        if (st.sec) this.secondary = st.sec;
        this.secCool = 0;
        this.addons = st.missiles ? ["missiles"] : [];
        this.showHits = !!st.hits;
        if (phase === 0) this.shieldHits = 0;
        if (st.targets || st.hits) { for (const e of [...this.enemies]) this.remove(e); this.demoSpawnT = 0; }
        if (st.shield) {
          this.shieldHits = 4;
          for (let i = 0; i < 3; i++) { const e = this.spawn("drone", DEMO_X + (i - 1) * 150, HALF_H + 40 + i * 90, 1, 0, false, 77 + i); e.fire = 0.2; e.fireMin = 0.5; e.fireMax = 0.7; }
        }
      }
      fire = !st.hold && !st.sec && !st.missiles;
      fire2 = !!st.sec;
      slow = !!st.slow;
      if (slow) tx = DEMO_X + Math.sin(this.runTime * 2.4) * 380;
      if (st.hold) tx = DEMO_X;  // hold still (and let the shield take the hits)
      if (st.targets) tx = this.demoRocks(dt);
    } else {
      // Bring it on (each time with the next of its flight patterns), let it fly and fire for a good while,
      // then shoot it down; again once it's gone. Fly the ship yourself to see how it reacts.
      if (this.labWaves) { this.updateLabWaves(dt, input); return; }
      const empty = isBoss ? !this.boss : this.enemies.length === 0;
      if (empty) { this.demoSpawnT -= dt; if (this.demoSpawnT <= 0) { this.demoSpawn(k); this.demoSpawnT = 1.2; } }
      const watch: Record<string, number> = { drone: 5, rock: 4, splitter: 6, fighter: 6, burster: 8, blinker: 9, cog: 12, prism: 8, comet: 3, gunship: 9, jelly: 8, worm: 6, zapper: 6, orbiter: 9, node: 9, turtlet: 6, squid: 7, interceptor: 9, wasp: 5, fortress: 3, dreadnought: 3, warden: 3, turtle: 3, kraken: 3, mothership: 3, hive: 3 };
      const mv = input.move();
      if (Math.abs(mv.x) + Math.abs(mv.y) > 0.1 || input.fire()) this.manualT = 4;
      this.manualT -= dt;
      if (this.manualT > 0) {
        // The player flies (and fires, J / Z) the ship; it can't be destroyed here.
        this.updateShip(dt, input);
        if (!demoWide) this.sx = Math.min(this.sx, HALF_W * 0.28);  // not under the info panel
        this.updateBoss(dt);
        this.updateEnemies(dt);
        this.updateShots(dt);
        this.updateGifts(dt);
        this.updateEffects(dt);
        this.drawHits();
        return;
      }
      if (this.demoT - this.demoSpawnedAt > (watch[k] ?? (k.startsWith("p") ? 7 : 3))) {
        fire = true;
        if (this.boss) {
          const b = this.boss;
          // A part of the open section with nothing in front of it (below), if there is one.
          const open = b.parts.filter((q) => q.alive && q.stage === b.stage);
          const clear = (q: BossPart) => !b.parts.some((o) => o !== q && o.alive && o.oy < q.oy && Math.abs(o.ox - q.ox) < o.r + 10);
          const p = open.find(clear) ?? open.sort((u, v) => u.oy - v.oy)[0];
          if (p) tx = b.x + p.ox;
        } else {
          const e = this.enemies.find((q) => q.dying <= 0 && q.y < HALF_H);
          if (e) tx = e.x;
        }
      }
    }
    const fake = {
      move: () => ({ x: clamp((tx - this.sx) / 90, -1, 1), y: clamp((-300 - this.sy) / 80, -1, 1) }),
      fire: () => fire,
      fire2: () => fire2,
      down: (...keys: string[]) => slow && keys.includes("ShiftLeft"),
      hit: () => false,
    } as unknown as Input;
    this.updateShip(dt, fake);
    this.updateBoss(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    this.updateGifts(dt);
    this.updateEffects(dt);
    this.drawHits();
  }

  /** The lab's wave test: the next wave once the field is clear (or after 30 s), each one bigger and tougher. */
  private updateLabWaves(dt: number, input: Input) {
    const L = this.labWaves!, boss = L.pool[0].startsWith("cb");
    this.labT += dt;
    for (const q of this.labQueue) q[0] -= dt;
    while (this.labQueue.length && this.labQueue[0][0] <= 0) {
      const k = this.labQueue.shift()![1];
      if (k.startsWith("cb")) this.spawnBoss(k as BossKind);
      else { const sp = PROTOS[+k.slice(1)]; if (sp) this.spawnProtoGroup(sp); }
    }
    const alive = this.enemies.some((e) => e.dying <= 0);
    if (!this.labQueue.length && (boss ? !this.boss && !alive : !alive || this.labT > 30)) {
      this.labGap -= dt;
      if (this.labGap <= 0) {
        const n = ++this.labWave;
        this.labT = 0; this.labGap = 2;
        this.labLvl = Math.min(5, 1 + Math.floor((n - 1) / 2));
        // Groups per wave: 1, 1, 2, 2, 3, 3, 4 - fewer of the big swarms.
        const per = boss ? 1 : PROTOS[+L.pool[0].slice(1)]?.n ?? 1;
        const groups = boss ? 1 : Math.max(1, Math.min(1 + Math.floor((n - 1) / 2), 4, Math.floor(26 / per)));
        for (let g = 0; g < groups; g++) {
          const pick = !L.mix || (g === 0 && n % 2 === 1) ? L.pool[0] : L.pool[Math.floor(Math.random() * L.pool.length)];
          this.labQueue.push([g * 2.5, pick]);
        }
        this.say(`WAVE ${n}  -  ENEMY LEVEL ${this.labLvl}`, 2.5);
      }
    }
    this.updateShip(dt, input);
    if (!demoWide) this.sx = Math.min(this.sx, HALF_W * 0.28);  // not under the info panel
    this.updateBoss(dt);
    this.updateEnemies(dt);
    this.updateShots(dt);
    this.updateGifts(dt);
    this.updateEffects(dt);
    this.drawHits();
  }

  /** A shower of rocks to try weapons on, again whenever they're nearly gone. Returns where to aim (the nearest). */
  private demoRocks(dt: number): number {
    if (this.enemies.filter((e) => e.dying <= 0).length < 2) {
      this.demoSpawnT -= dt;
      if (this.demoSpawnT <= 0) {
        this.demoSpawnT = 0.8;
        for (let i = 0; i < 5; i++) this.spawn("rock", DEMO_X + (i - 2) * 85, HALF_H + 60 + (i % 2) * 70 + i * 25, i % 2 ? 1 : -1, 25, false, 900 + this.waveIndex++ * 13);
      }
    }
    let best: Enemy | null = null;
    for (const e of this.enemies) if (e.dying <= 0 && e.y < HALF_H && (!best || e.y < best.y)) best = e;
    return best ? best.x : DEMO_X;
  }

  /** The flight patterns an enemy kind has across the levels, with where (the standard one first). */
  private demoMoves(k: DemoKind): { move: Move; where: string }[] {
    const out: { move: Move; where: string }[] = [{ move: "default", where: "" }];
    for (const l of LEVELS) {
      if (l.id.startsWith("daily")) continue;
      const m = l.moves?.[k as EnemyKind];
      if (!m) continue;
      const name = l.name.replace(/^\d+\s+/, "").toUpperCase(), have = out.find((o) => o.move === m);
      if (have) have.where += ", " + name; else out.push({ move: m, where: name });
    }
    return out;
  }

  private demoSpawn(k: DemoKind) {
    this.demoSpawnedAt = this.demoT;
    if (/^p\d+$/.test(k)) { const sp = PROTOS[+k.slice(1)]; if (sp) this.spawnProtoGroup(sp); return; }
    if (/^cb\d+$/.test(k)) { this.spawnBoss(k as BossKind); return; }
    const vars = this.demoMoves(k), v = vars[this.demoVar++ % vars.length];
    this.demoMove = v.move;
    if (vars.length > 1) this.say(`FLIGHT: ${MOVE_NAME[v.move]}${v.where ? "  -  " + v.where : ""}`, 3.5);
    const top = HALF_H + 80, X = DEMO_X;
    const add = (kind: EnemyKind, x: number, y: number, side = 1, param = 0) => this.spawn(kind, x, y, side, param, false, 5000 + this.waveIndex++ * 97);
    switch (k) {
      case "drone": for (let i = 0; i < 3; i++) { if (this.demoMove === "sweep") add("drone", -(HALF_W + 60 + i * 100), HALF_H - 150 - (i % 2) * 90, 1); else add("drone", X, top + i * 140); } break;
      case "rock": for (let i = 0; i < 4; i++) add("rock", X + (i - 1.5) * 130, top + i * 110, i % 2 ? 1 : -1, 40); break;
      case "fighter": add("fighter", X - 380, top + 40, 1); break;
      case "burster": add("burster", X, top, 1); break;
      case "splitter": add("splitter", X, top, 1); break;
      case "blinker": add("blinker", X, top); break;
      case "cog": add("cog", X, top + 280, 1); break;
      case "prism": add("prism", X, top, 1); break;
      case "comet": for (let i = 0; i < 3; i++) add("comet", X - 300 + i * 70, top + i * 120, 1); break;
      case "gunship": add("gunship", X + 520, HALF_H - 140, 1); break;
      case "jelly": add("jelly", X, top, 1); break;
      case "worm": for (let i = 0; i < 7; i++) add("worm", X, top, 1, i); break;
      case "zapper": add("zapper", X, top, 1); break;
      case "orbiter": case "node": { const c = add("orbiter", X, top + 80, 1); for (let i = 0; i < 3; i++) { const n = add("node", X, top + 80, 1, (i * Math.PI * 2) / 3); n.link = c; } break; }
      case "turtlet": for (let i = 0; i < 4; i++) { const e = add("turtlet", X + (i - 1.5) * 90, top + i * 40, i % 2 ? 1 : -1); e.vy = -200; } break;
      case "squid": case "interceptor": case "wasp": for (let i = 0; i < 3; i++) { const e = add(k, X + (i - 1) * 120, top, i % 2 ? 1 : -1, i * 2.1); e.vy = -220; e.tx = 0.3; } break;
      case "fortress": case "dreadnought": case "warden": case "turtle": case "kraken": case "mothership": case "hive": this.spawnBoss(k); break;
    }
  }

  private drawHits() {
    for (const c of [...this.hitView.children]) { this.hitView.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    if (!this.showHits) return;
    const ring = (x: number, y: number, r: number, color: number) => {
      const pts = Array.from({ length: 32 }, (_, i) => new THREE.Vector3(x + Math.cos((i / 32) * Math.PI * 2) * r, y + Math.sin((i / 32) * Math.PI * 2) * r, 8));
      const l = polylines([pts], true, hitMat(color));
      l.renderOrder = 10;
      this.hitView.add(l);
    };
    for (const e of this.enemies) if (e.dying <= 0) ring(e.x, e.y, e.r, 0xffff00);
    if (this.boss) for (const p of this.boss.parts) if (p.alive) ring(this.boss.x + p.ox, this.boss.y + p.oy, p.r, p.stage === this.boss.stage ? 0xffff00 : 0x6666ff);
    if (this.dead <= 0) { ring(this.sx, this.sy, this.hitR, 0x00ff00); ring(this.sx, this.sy, this.ramR, 0x008800); }
    for (const s of this.eshots) ring(s.x, s.y, s.r, 0xff00ff);
  }

  private remove(e: Enemy) {
    if (!e.counted) {
      // Got away (off screen, or cleared by a tunnel dive): that wave's bonus is gone.
      e.counted = true;
      const wg = this.groups.get(e.group);
      if (wg) { wg.alive--; wg.spoiled = true; if (wg.alive <= 0) this.groups.delete(e.group); }
      if (e.pr) this.spoiledGids.add(e.pr.gid);
      if (e.pr?.stole) this.say(e.pr.stole === "wingman" ? "THE SIPHON GOT AWAY WITH YOUR WINGMAN" : "THE SIPHON GOT AWAY WITH A WEAPON LEVEL", 2.5);
    }
    this.root.remove(e.obj);
    e.obj.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
    e.mats.forEach(disposeMaterial);
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
  }

  // --- Shots ---
  private updateShots(dt: number) {
    // Missiles steer towards their target (a new one if it's gone), trailing sparks.
    let targets: Target[] | null = null;
    for (const s of this.shots) {
      if (s.kind !== "missile") continue;
      if (!s.target || !s.target.alive()) {
        targets ??= this.targets().filter((t) => !t.shielded);
        let best: Target | null = null, bd = 1e9;
        for (const t of targets) { const d = Math.hypot(t.x - s.x, t.y - s.y) + (t.y < s.y ? 400 : 0); if (d < bd) { bd = d; best = t; } }
        s.target = best;
      }
      const sp = Math.min(1250, Math.hypot(s.vx, s.vy) + 1800 * dt);
      let ang = Math.atan2(s.vy, s.vx);
      if (s.target) {
        const want = Math.atan2(s.target.y - s.y, s.target.x - s.x);
        let d = want - ang; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        ang += clamp(d, -7 * dt, 7 * dt);
      }
      s.vx = Math.cos(ang) * sp; s.vy = Math.sin(ang) * sp;
      if (Math.random() < 0.7) this.spark(s.x, s.y, -s.vx * 0.1 + (Math.random() - 0.5) * 40, -s.vy * 0.1 + (Math.random() - 0.5) * 40, 0.25, new THREE.Color(2, 0.9, 0.3));
    }
    // Enemy missiles home in (slowly); mines fall and then burst into a ring.
    const burstOut: Shot[] = [];
    for (const m of this.eshots) {
      if (m.homing) {
        const want = Math.atan2(this.sy - m.y, this.sx - m.x);
        let ang = Math.atan2(m.vy, m.vx), d = want - ang;
        while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        ang += clamp(d, -m.homing * dt, m.homing * dt);
        const sp = Math.min(300, Math.hypot(m.vx, m.vy) + 200 * dt);
        m.vx = Math.cos(ang) * sp; m.vy = Math.sin(ang) * sp;
        if (Math.random() < 0.4) this.spark(m.x, m.y, -m.vx * 0.2, -m.vy * 0.2, 0.3, new THREE.Color(2, 0.7, 0.2));
      }
      if (m.fuse !== undefined) {
        m.fuse -= dt;
        if (!m.look && m.card === undefined && !m.split) m.color.setRGB(2.4, Math.floor(m.fuse * 6) % 2 ? 2 : 0.4, 0.3);
        if (m.fuse <= 0) {
          m.life = 0;
          if (m.look === "egg" && this.enemies.filter((q) => q.dying <= 0 && q.group === -1).length >= 10) this.burst(m.x, m.y, m.color, 6, 140);  // too many out: it just pops
          else if (m.split) { const a0 = Math.atan2(this.sy - m.y, this.sx - m.x); for (let i = 0; i < m.split; i++) { const a = a0 + (i - (m.split - 1) / 2) * 0.17; burstOut.push({ x: m.x, y: m.y, vx: Math.cos(a) * 340, vy: Math.sin(a) * 340, r: 8, color: new THREE.Color().setHSL(i / m.split, 1, 0.5).multiplyScalar(2.6), dmg: m.dmg, life: 4 }); } }
          else if (m.card !== undefined) this.flipCard(m, burstOut);
          else if (m.look === "egg") { const w = this.spawn("wasp", m.x, m.y, Math.random() < 0.5 ? 1 : -1, Math.random() * 6, false, 7000 + this.waveIndex++ * 7); w.vy = -100; }
          else { const c = m.look === "ink" ? new THREE.Color(1.4, 0.5, 2.4) : new THREE.Color(2.2, 1.8, 0.4); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; burstOut.push({ x: m.x, y: m.y, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, r: 9, color: c.clone(), dmg: m.dmg, life: 4 }); } }
          this.burst(m.x, m.y, new THREE.Color(2.2, 1.8, 0.4), 12, 260);
          sfx("boomSmall", m.x / HALF_W, 0.4);
        }
      }
    }
    if (burstOut.length) this.eshots.push(...burstOut);
    // Super shots trail a bright wake.
    for (const s of this.shots) if (s.kind === "super" && Math.random() < 0.8) this.spark(s.x + (Math.random() - 0.5) * s.r, s.y - s.r, (Math.random() - 0.5) * 60, -s.vy * 0.15, 0.25, new THREE.Color(1.2, 1.8, 2.6));
    for (const s of this.eshots) {
      if (s.held) { s.life += dt; continue; }
      if (s.spin) { const c = Math.cos(s.spin * dt), q = Math.sin(s.spin * dt), vx = s.vx; s.vx = vx * c - s.vy * q; s.vy = vx * q + s.vy * c; }
      if (s.stop !== undefined) { s.stop -= dt; if (s.stop <= 0) { s.vx = 0; s.vy = 0; s.grav = 0; s.stop = undefined; } }
      if (s.card !== undefined && s.fuse !== undefined && s.fuse < 0.7) s.color.copy(SUIT_COLOR[s.card]);
    }
    const move = (list: Shot[]) => { for (const s of list) { if (s.held) continue; if (s.grav) s.vy -= s.grav * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; if (s.bounce && Math.abs(s.x) > HALF_W - 12) { s.vx = -s.vx; s.x = clamp(s.x, -HALF_W + 12, HALF_W - 12); s.bounce--; } } };
    move(this.shots); move(this.eshots);
    // Swept: does the shot's path this frame pass within reach of the target (fast shots can't skip past)?
    const near = (s: Shot, x: number, y: number, reach: number) => {
      const ax = s.x - s.vx * dt, ay = s.y - s.vy * dt, bx = s.x - ax, by = s.y - ay;
      const t = clamp(((x - ax) * bx + (y - ay) * by) / Math.max(1e-6, bx * bx + by * by), 0, 1);
      return Math.hypot(ax + bx * t - x, ay + by * t - y) < reach;
    };
    for (const s of this.shots) {
      if (!this.boss) break;  // (destroyed by an earlier shot this frame)
      for (const p of this.boss.parts) {
        if (!this.boss) break;
        if (!p.alive || s.life <= 0 || this.boss.y + p.oy > HALF_H + p.r * 0.3) continue;  // only on screen
        if (s.hitRefs?.has(p)) continue;
        if (near(s, this.boss.x + p.ox, this.boss.y + p.oy, p.r + s.r)) {
          if (s.kind === "lava") { this.lavaBurst(s); continue; }
          this.hitPart(p, s.dmg, s.x, s.y, false, s.wk ?? (s.kind === "missile" ? "missile" : "pulse"));
          if (s.kind === "super") this.superHit(s);
          this.shotSpent(s, p);
        }
      }
    }
    for (const s of this.shots) {
      if (s.life <= 0) continue;
      for (const e of this.enemies) {
        if (e.dying > 0 || e.pr?.ghost) continue;
        if (s.hitRefs?.has(e)) continue;
        if (near(s, e.x, e.y, e.r + s.r)) {
          if (s.kind === "lava") { this.lavaBurst(s); break; }
          this.hitEnemy(e, s.dmg, false, s.wk ?? (s.kind === "missile" ? "missile" : "pulse"));
          if (s.kind === "super") this.superHit(s);
          else this.burst(s.x, s.y, s.kind === "missile" ? new THREE.Color(2, 1.2, 0.4) : new THREE.Color(0.5, 1.5, 2), s.kind === "missile" ? 8 : 3, 250);
          this.shotSpent(s, e);
          if (s.life <= 0) break;
        }
      }
    }
    // Your shots can bring down enemy missiles.
    for (const m of this.eshots) {
      if (!(m.homing || m.shoot) || m.life <= 0) continue;
      for (const s of this.shots) {
        if (s.life <= 0 || s.kind === "lava" || !near(s, m.x, m.y, m.r + s.r + 4)) continue;
        m.life = 0; this.score += 20;
        this.burst(m.x, m.y, new THREE.Color(2.4, 1, 0.2), 10, 220);
        sfx("boomSmall", m.x / HALF_W, 0.3, 1.4);
        this.shotSpent(s, m);
        break;
      }
    }
    // Lava that reaches the end of its flight bursts where it is.
    for (const s of this.shots) if (s.kind === "lava" && s.life <= 0) this.lavaBurst(s);
    this.updateWeaponFx(dt);
    if (this.dead <= 0) for (const s of this.eshots) if (s.dmg > 0 && near(s, this.sx, this.sy, s.r + this.hitR)) { this.hurt(s.dmg); if (s.slow) this.slowT = 2; if (s.rev) { if (this.revT <= 0) this.say("CONTROLS REVERSED!", 1.6); this.revT = 2.5; } if (s.emp) this.secCool = Math.max(this.secCool, 5); s.life = 0; }
    const alive = (s: Shot) => s.life > 0 && Math.abs(s.x) < HALF_W + 50 && Math.abs(s.y) < HALF_H + 100;
    this.shots = this.shots.filter(alive);
    this.eshots = this.eshots.filter(alive);
    const draw = (mesh: THREE.InstancedMesh, list: Shot[], stretch: number) => {
      const n = Math.min(list.length, MAX_SHOTS);
      for (let i = 0; i < n; i++) {
        const s = list[i];
        this.dummy.position.set(s.x, s.y, 2);
        this.dummy.rotation.set(0, 0, Math.atan2(s.vy, s.vx));
        this.dummy.scale.set(s.r * stretch, s.r, 1);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        mesh.setColorAt(i, s.color);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    draw(this.shotMesh, this.shots, 2.6);
    draw(this.eshotMesh, this.eshots, 1);
  }

  /** A super shot lands: a flash and a ring of sparks where it hit (all its damage went into that one target). */
  private superHit(s: Shot) {
    this.burst(s.x, s.y, new THREE.Color(1.6, 2, 2.6), 18, 380);
    this.flash = Math.max(this.flash, 0.08);
    sfx("boomSmall", s.x / HALF_W, 0.5, 1.5);
  }

  /** A shot hit something: a missile with blast bursts; a piercing shot carries on (once per enemy). */
  private shotSpent(s: Shot, what: object) {
    if (s.blast) { this.blast(s.x, s.y, s.blast, s.dmg * 0.5, true, "missile"); this.burst(s.x, s.y, new THREE.Color(2.4, 1.2, 0.3), 12, s.blast * 4); }
    if (s.pierce && s.pierce > 0) { s.pierce--; (s.hitRefs ??= new Set()).add(what); return; }
    s.life = 0;
  }

  // --- Coins ---
  /** Scatter coins worth `total` from a destroyed enemy (5s and 25s). */
  private dropCoins(x: number, y: number, total: number) {
    if (this.demo) return;
    total = Math.round(total * this.coinMul);
    while (total > 0 && this.coinDrops.length < MAX_COINS) {
      const v = total >= 25 ? 25 : 5;
      total -= v;
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 110;
      this.coinDrops.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 40, v, age: 0 });
    }
  }

  /** Coins drift down and away; close to the ship they're pulled in and collected. */
  private updateCoins(dt: number) {
    const reach = 240;
    for (const c of this.coinDrops) {
      c.age += dt;
      const dx = this.sx - c.x, dy = this.sy - c.y, d = Math.hypot(dx, dy) || 1;
      if (this.dead <= 0 && d < reach) { const sp = 500 + 900 * (1 - d / reach); c.vx = (dx / d) * sp; c.vy = (dy / d) * sp; }
      else { c.vx *= 1 - Math.min(1, dt * 1.5); c.vy += (-55 - c.vy) * (1 - Math.exp(-dt * 1.2)); }  // drift down slowly
      c.x += c.vx * dt; c.y += c.vy * dt;
      if (this.dead <= 0 && d < this.ramR + 16) { this.coins += c.v; c.age = -1; sfx("coin", c.x / HALF_W, c.v > 5 ? 0.5 : 0.3, c.v > 5 ? 0.8 : 1); }
    }
    this.coinDrops = this.coinDrops.filter((c) => c.age >= 0 && c.age < COIN_LIFE && c.y > -HALF_H - 40 && Math.abs(c.x) < HALF_W + 40);
    const n = this.coinDrops.length;
    for (let i = 0; i < n; i++) {
      const c = this.coinDrops[i], blink = c.age > COIN_LIFE - 3 && Math.floor(c.age * 8) % 2 === 0;
      const s = (c.v > 5 ? 15 : 9) * (blink ? 0.001 : 1);
      this.dummy.position.set(c.x, c.y, 4);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(s * Math.max(0.2, Math.abs(Math.cos(c.age * 5))), s * 1.3, 1);
      this.dummy.updateMatrix();
      this.coinMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.coinMesh.count = n;
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  // --- Effects ---
  burst(x: number, y: number, color: THREE.Color, n: number, speed: number) {
    for (let i = 0; i < n && this.sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random());
      this.sparks.push({ pos: new THREE.Vector3(x, y, 5), vel: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.5) * s), life: 0, max: 0.3 + Math.random() * 0.5, color });
    }
  }
  explode(x: number, y: number, color: THREE.Color, scale: number) {
    this.burst(x, y, color, Math.round(40 * scale), 420 * Math.sqrt(scale));
    this.burst(x, y, new THREE.Color(2, 1.6, 1), Math.round(12 * scale), 250);
    const mat = lineMaterial(color.getHex(), 3, 2);
    const obj = polylines([circle(30, 40)], true, mat);
    obj.position.set(x, y, 3);
    this.root.add(obj);
    this.rings.push({ obj, mat, life: 0, max: 0.45, scale: 3 * scale });
    sfx(scale >= 1.8 ? "boomBig" : "boomSmall", x / HALF_W, Math.min(1.4, 0.5 + scale * 0.3));
  }
  private updateEffects(dt: number) {
    const pos = this.sparkPts.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = this.sparkPts.geometry.getAttribute("color") as THREE.BufferAttribute;
    this.sparks = this.sparks.filter((s) => (s.life += dt) < s.max);
    this.sparks.forEach((s, i) => {
      s.pos.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(1 - dt * 2.5);
      const f = 1 - s.life / s.max;
      pos.setXYZ(i, s.pos.x, s.pos.y, s.pos.z);
      col.setXYZ(i, s.color.r * f, s.color.g * f, s.color.b * f);
    });
    this.sparkPts.geometry.setDrawRange(0, this.sparks.length);
    pos.needsUpdate = true; col.needsUpdate = true;
    for (const r of [...this.rings]) {
      r.life += dt;
      const t = r.life / r.max;
      r.obj.scale.setScalar(1 + t * r.scale);
      r.mat.opacity = 1 - t; r.mat.transparent = true;
      if (t >= 1) { this.root.remove(r.obj); r.obj.geometry.dispose(); disposeMaterial(r.mat); this.rings.splice(this.rings.indexOf(r), 1); }
    }
  }
}
