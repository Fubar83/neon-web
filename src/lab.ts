// The Concept Lab: the 100 enemy and 20 mini-boss concepts in docs/, each turned into a quick playable
// prototype built from shared building blocks - a shape (a small line language), a way of flying, an
// attack and special tricks - so they can be tried in the lab before any of them goes into a level. The
// texts come straight from the concept documents.
import * as THREE from "three";
import enemiesMd from "../docs/concepts-enemies.md?raw";
import bossesMd from "../docs/concepts-bosses.md?raw";
import type { EnemyKind } from "./game";
import type { Resist } from "./resist";

// --- Shapes: a tiny line language, in units of the radius ---
//   cR[@x,y]            circle            e:Rx:Ry[@x,y]     ellipse
//   pN:R[:deg][@x,y]    polygon           sN:R:inner[@x,y]  star
//   gN:R[@x,y]          cog               a:R:from:to[@x,y] arc (degrees)
//   l:x1,y1,x2,y2       line              sp                spiral
const V = (x: number, y: number) => new THREE.Vector3(x, y, 0);
export function shapeLines(code: string, r: number): THREE.Vector3[][] {
  const out: THREE.Vector3[][] = [];
  for (const tok of code.trim().split(/\s+/)) {
    const [body, at] = tok.split("@");
    const [ox, oy] = at ? at.split(",").map(Number) : [0, 0];
    const P = (pts: [number, number][]) => out.push(pts.map(([x, y]) => V((x + ox) * r, (y + oy) * r)));
    const ring = (fx: (a: number) => number, fy: (a: number) => number, n: number, a0 = 0, a1 = Math.PI * 2) => P(Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [fx(a), fy(a)] as [number, number]; }));
    if (body === "sp") { P(Array.from({ length: 49 }, (_, i) => { const a = i * 0.35, rr = 0.08 + i * 0.019; return [Math.cos(a) * rr, Math.sin(a) * rr] as [number, number]; })); continue; }
    if (body.startsWith("l:")) { const [x1, y1, x2, y2] = body.slice(2).split(",").map(Number); P([[x1, y1], [x2, y2]]); continue; }
    if (body.startsWith("e:")) { const [rx, ry] = body.slice(2).split(":").map(Number); ring((a) => Math.cos(a) * rx, (a) => Math.sin(a) * ry, 28); continue; }
    if (body.startsWith("a:")) { const [R, f, t] = body.slice(2).split(":").map(Number); ring((a) => Math.cos(a) * R, (a) => Math.sin(a) * R, 20, (f * Math.PI) / 180, (t * Math.PI) / 180); continue; }
    const kind = body[0], args = body.slice(1).split(":").map(Number);
    if (kind === "c") { const R = args[0] || 1; ring((a) => Math.cos(a) * R, (a) => Math.sin(a) * R, 28); }
    else if (kind === "p") { const [n, R = 1, deg = 90] = args, ph = (deg * Math.PI) / 180; ring((a) => Math.cos(a) * R, (a) => Math.sin(a) * R, n, ph, ph + Math.PI * 2); }
    else if (kind === "s") { const [n, R = 1, inner = 0.45] = args; P(Array.from({ length: 2 * n + 1 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? R * inner : R; return [Math.cos(a) * rr, Math.sin(a) * rr] as [number, number]; })); }
    else if (kind === "g") { const [n, R = 1] = args; P(Array.from({ length: 4 * n + 1 }, (_, i) => { const a = (i * Math.PI * 2) / (4 * n), rr = Math.floor(i / 2) % 2 ? R * 0.82 : R; return [Math.cos(a) * rr, Math.sin(a) * rr] as [number, number]; })); }
  }
  return out;
}

// --- Enemy prototypes ---
/** How a prototype flies (see Game.protoMove), how it attacks (Game.protoFire) and its tricks. */
export interface Proto {
  shape: string; color: number; r: number; hp: number; n: number;
  move: string; fire?: string; every?: number; specials?: string[]; takes?: Resist;
  /** Escorts that come with it in the lab (a support enemy needs someone to support). */
  with?: [EnemyKind, number];
}
const P = (shape: string, color: number, r: number, hp: number, n: number, move: string, fire?: string, every?: number, specials?: string[], takes?: Resist, w?: [EnemyKind, number]): Proto => ({ shape, color, r, hp, n, move, fire, every, specials, takes, with: w });
/** Numbered as in docs/concepts-enemies.md. */
export const PROTOS: Record<number, Proto> = {
  // A. Swarms and flocks
  1: P("c.4", 0xccddff, 9, 1, 20, "flock", undefined, undefined, [], { shock: 1.5, lava: 1.4, missile: 0.5 }),
  2: P("l:-1,.6,0,-.4 l:0,-.4,1,.6", 0x88ccff, 14, 2, 22, "flock", "down:1", 3, [], { chain: 1.4 }),
  3: P("p3:1:-90 l:0,1,0,1.6", 0xff8844, 22, 5, 5, "pack"),
  4: P("c.5 c.2", 0xffee66, 12, 2, 8, "drift", "aim:1:0:380", 3, ["invisible"], { laser: 1.4 }),
  5: P("p3:1:-90", 0xaadd33, 16, 3, 12, "wall", undefined, undefined, [], { lava: 1.5 }),
  6: P("c1 c.6", 0x66ccff, 22, 3, 5, "rise", undefined, undefined, ["explode"], { pulse: 1.3 }),
  7: P("p4:1 l:0,-1,0,1", 0x99eeff, 16, 2, 8, "fall", undefined, undefined, ["explode"], { laser: 0.5, shock: 1.5 }),
  8: P("p6:1 c.3", 0x88ffaa, 18, 3, 7, "drift", undefined, undefined, ["net"], { chain: 1.5 }),
  9: P("e:1:.5 l:1,0,1.5,.4 l:1,0,1.5,-.4", 0xff5577, 16, 3, 8, "school", undefined, undefined, [], { shock: 1.5, pulse: 0.7 }),
  10: P("e:.6:1 l:-.6,0,.6,0 l:-.4,-.4,.4,-.4", 0xffcc33, 14, 3, 6, "school", "aim:1:0:450", 2, [], { lava: 1.4 }),
  // B. Gunners and shooters
  11: P("l:0,-1.6,0,1.6 c.4", 0xff3355, 18, 8, 1, "top", "snipe", 3.5, [], { missile: 1.4 }),
  12: P("p4:1:45 l:-.6,-1,-.6,-1.5 l:0,-1,0,-1.5 l:.6,-1,.6,-1.5", 0xff9944, 26, 10, 2, "approach", "fan:8", 2.2, [], { pulse: 0.7, laser: 1.3 }),
  13: P("p4:1:45 c.5", 0xddaa55, 24, 10, 1, "top", "mortar", 2.4),
  14: P("c1 l:-.3,0,-.3,-1.5 l:.3,0,.3,-1.5", 0xaaaaff, 26, 12, 1, "hover", "spray", 4, [], { chain: 0.6, lava: 1.3 }),
  15: P("p4:1 l:0,.5,0,-.5", 0x66ffdd, 20, 6, 2, "lurk", "bounce:2", 2, [], { shock: 1.4 }),
  16: P("e:.6:1 l:-.6,-.6,-1,-1.1 l:.6,-.6,1,-1.1", 0xffaa33, 22, 6, 2, "drift", "seek", 3, [], { pulse: 1.3 }),
  17: P("l:-1,0,1,0 l:0,-1,0,1 c.4", 0xffdd66, 24, 10, 1, "top", "flak", 2.5, [], { missile: 0.6 }),
  18: P("c.8 c.3", 0x33ddff, 20, 7, 2, "hover", "aim:1:0:480", 1.6),
  19: P("s6:1:.5", 0xff66cc, 26, 14, 1, "hover", "spiral", 0.16, [], { chain: 1.4 }),
  20: P("l:-.4,-1.2,.4,-1.2 l:.4,-1.2,.4,1.2 l:.4,1.2,-.4,1.2 l:-.4,1.2,-.4,-1.2 c.3", 0xff4466, 26, 12, 1, "hover", "spray", 4, [], { laser: 0.5, missile: 1.4 }),
  // C. Tanks and shields
  21: P("p6:1 l:-1.1,-.9,1.1,-.9", 0x88aaff, 30, 18, 1, "drift", "aim:1:0:300", 3, ["front"]),
  22: P("a:1:-45:225 c.4", 0xffaa22, 30, 16, 1, "hover", "aim:1:0:420", 1.5, ["front"]),
  23: P("c1 c.7 c.4", 0xcc88ff, 30, 24, 1, "hover", "ring:6", 2.5, ["enrage"]),
  24: P("e:.8:1.1 l:-.8,0,.8,0 l:-.7,.5,.7,.5 l:-.7,-.5,.7,-.5", 0xaa8844, 28, 16, 1, "drift", "aim:1:0:350", 3, ["enrage", "charge"], { pulse: 0.7, lava: 1.4 }),
  25: P("p4:1.2:90 l:-.5,0,.5,0", 0xddeeff, 26, 12, 1, "hover", "aim:1:0:420", 2, ["reflect"], { lava: 1.5, missile: 1.4 }),
  26: P("c1 c.6", 0x55ffaa, 28, 14, 1, "hover", undefined, undefined, ["regen"], { lava: 1.4 }),
  27: P("c1 c.5", 0xffffff, 28, 30, 1, "hover", undefined, undefined, ["absorb"], { missile: 1.4 }),
  28: P("c1.6 p3:.6", 0x66aaff, 34, 14, 1, "drift", undefined, undefined, ["aura"], { chain: 1.5 }, ["drone", 4]),
  29: P("p4:1.1:45 l:-1,-.6,1,-.6 l:-1,.7,-1,1 l:1,.7,1,1", 0x9999aa, 40, 40, 1, "drift", undefined, undefined, ["front"], { pulse: 0.7, laser: 0.7 }),
  30: P("p5:1 p5:.5", 0xbb9966, 30, 10, 1, "drift", undefined, undefined, ["split"], { pulse: 1.3 }),
  // D. Tricksters and stealth
  31: P("c1 l:-.5,-.8,-.5,-1.3 l:.5,-.8,.5,-1.3 l:0,-.8,0,-1.3", 0xccccff, 24, 8, 1, "hover", "aim:1:0:420", 1.6, ["phase"], { chain: 1.5 }),
  32: P("p3:1:-90 c.2", 0xff2020, 24, 3, 4, "drift", "aim:1:0:500", 2, ["explode"]),
  33: P("e:1:.6 c.2", 0x55aa77, 22, 7, 1, "dart", "burst:3", 2.5, ["invisible"], { shock: 1.5 }),
  34: P("l:0,1.2,-.8,-.8 l:-.8,-.8,0,-.4 l:0,-.4,.8,-.8 l:.8,-.8,0,1.2", 0xff3333, 22, 12, 1, "mirror", "copy", 0.2),
  35: P("e:1:.6 c.3", 0x999999, 26, 8, 1, "side", "smoke", 0.5, [], { pulse: 1.3 }),
  36: P("p3:1 c.35", 0xff77ff, 24, 10, 1, "blink", "aim:3:10:460", 2.6),
  37: P("p3:1:90 l:0,-1,0,-1.6", 0xddaa44, 22, 8, 1, "burrow", "ring:8", 99, [], { lava: 1.4 }),
  38: P("p8:1", 0x66ffff, 18, 6, 2, "blink", "aim:1:0:480", 2.6, ["fence"], { chain: 1.4 }),
  39: P("c1 c.6 c.3", 0x8899ff, 28, 10, 1, "hover", undefined, undefined, ["pull"], { laser: 1.5 }),
  40: P("p4:1", 0xff88dd, 18, 6, 3, "zig", undefined, undefined, ["echo"]),
  // E. Spawners, carriers and supports
  41: P("p6:1 p6:.5", 0xffcc44, 30, 16, 1, "hover", "spawn:drone", 3, [], { lava: 1.4 }),
  42: P("c1 l:-.5,0,.5,0 l:0,-.5,0,.5", 0x44ff88, 22, 8, 1, "lurk", undefined, undefined, ["heal"], { missile: 1.4 }, ["burster", 2]),
  43: P("a:1:200:340 c.3 l:0,-.3,0,-1", 0x6688ff, 22, 8, 1, "top", undefined, undefined, ["aura"], undefined, ["fighter", 2]),
  44: P("e:1:.5 l:-1,0,-1,-.7 l:1,0,1,-.7 e:1:.5@0,-.7", 0xff6622, 26, 10, 1, "hover", undefined, undefined, ["buff"], { shock: 1.5 }, ["drone", 5]),
  45: P("p4:1:45 l:-.7,0,.7,0", 0xffee44, 26, 10, 1, "side", undefined, undefined, ["coins"], { missile: 1.4 }),
  46: P("l:0,-1,0,1 a:.6:30:150 a:1:30:150", 0xaa66ff, 22, 8, 1, "hover", "spawn:recall", 5),
  47: P("l:-.2,-1,-.2,1 p4:.6:45@.4,.6", 0xffd860, 22, 6, 1, "drift", undefined, undefined, ["buff"], { pulse: 1.4 }, ["drone", 4]),
  48: P("p4:1.2:45 g10:.5", 0x99aaaa, 36, 26, 1, "lurk", "spawn:random", 4, [], { pulse: 0.7, lava: 1.4 }),
  49: P("c.6 l:0,0,1,0 l:0,0,-.5,.87 l:0,0,-.5,-.87", 0x33ffee, 22, 10, 1, "hover", undefined, undefined, ["aura"], undefined, ["splitter", 2]),
  50: P("a:1:180:360 l:-1,0,-1,.8 l:1,0,1,.8", 0xff4444, 22, 6, 1, "chase", undefined, undefined, ["coins"], { chain: 1.4 }),
  // F. Hazard makers
  51: P("e:1.2:.5 c.3", 0x88aacc, 28, 10, 1, "side", "mine", 1.5),
  52: P("p4:.6", 0xff3366, 16, 6, 2, "drift", undefined, undefined, ["fence"], { missile: 1.4 }),
  53: P("sp c1", 0x9966ff, 28, 12, 1, "hover", undefined, undefined, ["pull", "pull"], { lava: 1.4 }),
  54: P("e:1:.6 e:.6:.35", 0xaa66ff, 24, 8, 1, "drift", "trail", 0.25, ["slowAura"]),
  55: P("s6:1:.3 l:-1,0,1,0", 0xaaeeff, 22, 8, 1, "hover", "aim:1:0:420!slow", 2, [], { lava: 1.6, shock: 0.5 }),
  56: P("p4:1:45 l:-.7,0,.7,0 l:0,-.7,0,0", 0xbb8855, 24, 10, 1, "side", "wall", 0.18),
  57: P("c.7@-.5,0 c.8@.3,.1 c.6@.9,-.1", 0x99aaff, 30, 12, 1, "drift", "bolt", 3, [], { chain: 0, shock: 1.5 }),
  58: P("e:.7:1 l:-.4,-1,-.5,-1.6 l:0,-1,0,-1.7 l:.4,-1,.5,-1.6", 0xc070ff, 22, 8, 1, "jet", "ink", 2.5, [], { chain: 1.4 }),
  59: P("s10:1:.7 c.3", 0xff7744, 26, 12, 1, "bottom"),
  60: P("p4:1 l:-1,0,1,0 l:0,-1,0,1", 0xcc66ff, 24, 10, 1, "hover", "rift", 3, [], { laser: 1.4 }),
  // G. Creatures of the worlds
  61: P("g8:.7 l:-.6,-.3,-1.2,-.8 l:.6,-.3,1.2,-.8 l:-.6,.3,-1.2,.8 l:.6,.3,1.2,.8", 0xffaa33, 24, 8, 1, "pend", "aim:1:0:380!slow", 2.5, [], { pulse: 1.3 }),
  62: P("p4:.7:45 l:-1,.4,-.7,.4 l:-1,-.4,-.7,-.4 l:1,.4,.7,.4 l:1,-.4,.7,-.4", 0x33ff66, 18, 4, 4, "zig", "aim:1:0:420", 3, [], { chain: 1.5 }),
  63: P("l:-1,-.4,1,-.4 l:1,-.4,.8,.3 l:.8,.3,-.6,.3 l:-.6,.3,-1,-.4 c.25@-.6,-.5 c.25@.6,-.5", 0xff33b3, 26, 8, 1, "side", "trail", 0.1, [], { missile: 1.4 }),
  64: P("p7:1 p5:.5", 0x99eeff, 28, 12, 1, "drift", undefined, undefined, ["timebomb"], { pulse: 0.7, lava: 1.4 }),
  65: P("c.6 l:-.3,.5,-.5,3 l:0,.6,0,3.3 l:.3,.5,.5,3", 0xffdd88, 22, 8, 1, "loop", undefined, undefined, [], { shock: 1.5 }),
  66: P("p4:1.4:45 l:-.9,.3,.9,.3 l:-.9,-.3,.9,-.3", 0xff3366, 34, 14, 1, "lurk", "row", 2.5, [], { chain: 0.6 }),
  67: P("e:1:.6 l:.6,.4,1.2,1 c.2@1.2,1.1", 0x22ccff, 26, 10, 1, "lurk", "aim:2:10:460", 2.5, ["invisible"], { laser: 1.4 }),
  68: P("e:1:.6 l:0,.6,0,1.2 l:0,1.2,.5,1.4 l:-.8,-.3,-1.2,-.7 l:.8,-.3,1.2,-.7", 0xffaa33, 26, 12, 1, "side", "snipe", 3, [], { lava: 0.6 }),
  69: P("l:-1.2,.2,0,-.3 l:0,-.3,1.2,.2 l:-.6,.5,-1.2,.2 l:.6,.5,1.2,.2 c.3", 0xffff66, 26, 10, 1, "loop", "bolt", 2.5, [], { chain: 0 }),
  70: P("e:.5:1.2 l:-.3,-.6,.3,-.6 l:-.3,0,.3,0 l:-.3,.6,.3,.6", 0x66ff66, 22, 8, 1, "chase", undefined, undefined, ["slowAura"], { lava: 1.4 }),
  // H. Tech and energy
  71: P("p4:1:45 l:-.6,-.6,.6,-.6 l:-.6,-.3,.2,-.3", 0xff6622, 26, 12, 1, "hover", "ramp", 1.2),
  72: P("l:-1,-.8,-1,.8 l:1,-.8,1,.8 l:-.6,0,.6,0", 0x66ccff, 24, 10, 1, "hover", "bolt", 3, [], { chain: 0, shock: 1.4 }),
  73: P("c1 l:0,1,0,1.6 c.2@0,1.7", 0x33ffee, 22, 8, 1, "approach", "emp", 3),
  74: P("p4:1.1:45 l:-.6,.3,.2,.3 l:-.6,0,0,0 l:-.6,-.3,.4,-.3", 0x33ff66, 26, 10, 1, "top", "emp", 2.5, [], { missile: 1.4 }),
  75: P("p4:1.2:45 l:-.8,0,.8,0 l:0,-.8,0,.8", 0x4488ff, 26, 8, 2, "side", undefined, undefined, ["aura", "fence"], { pulse: 1.4 }),
  76: P("l:-.4,-1.5,-.4,1.5 l:.4,-1.5,.4,1.5 c.3", 0xff3355, 26, 14, 1, "top", "rail", 3, [], { missile: 0.6 }),
  77: P("p4:.8:0 l:-.4,1,.4,1 l:-.3,0,.3,0", 0x66ff66, 20, 5, 1, "zig", undefined, undefined, ["battery"]),
  78: P("c1 l:0,1,0,1.5 l:0,-1,0,-1.5 l:1,0,1.5,0 l:-1,0,-1.5,0", 0xffaa66, 24, 10, 1, "hover", "aim:1:0:420", 2, ["repel"]),
  79: P("l:0,-1,0,1 l:-.6,1,.6,1 a:.6:20:160 a:1:20:160", 0xff4488, 24, 10, 1, "hover", "aim:1:0:420", 2, ["jam"]),
  80: P("c.6", 0xff66ff, 16, 4, 8, "snake", undefined, undefined, [], { shock: 1.4 }),
  // I. Rhythm and pattern
  81: P("l:0,1.5,0,-.6 p3:.5:-90@0,-.8", 0xffd860, 24, 10, 1, "pend", "aim:1:0:440", 0.47),
  82: P("c1 c.6 c.25", 0xff33b3, 28, 12, 1, "hover", "ring:14", 3.75, [], { chain: 1.4 }),
  83: P("l:-1,-1,-1,.5 l:-.5,-1,-.5,1 l:0,-1,0,.2 l:.5,-1,.5,.8 l:1,-1,1,-.2", 0x33ffaa, 30, 14, 1, "top", "down:5", 0.94),
  84: P("c1 l:-1,0,1,0 l:-.7,.7,.7,.7 l:-.7,-.7,.7,-.7 l:0,-1,0,1", 0xddddff, 26, 12, 1, "pend", "ring:10", 1.88, [], { laser: 0.4 }),
  85: P("l:-1,-1,-.5,-1 l:-.5,-1,-.5,-.5 l:-.5,-.5,0,-.5 l:0,-.5,0,0 l:0,0,.5,0 l:.5,0,.5,.5 l:.5,.5,1,.5", 0xff9933, 24, 10, 1, "stagger", "arp", 0.23, [], { pulse: 1.4 }),
  86: P("p4:1:45 p4:.5:45", 0xffffff, 24, 10, 1, "hover", "aim:3:12:460", 1.5, ["invisible"]),
  87: P("p4:1:45 l:-.5,-.5,-.5,.5 l:0,-.5,0,.5 l:.5,-.5,.5,.5", 0x66ccff, 24, 10, 1, "hover", "random", 2, [], { shock: 1.4 }),
  88: P("c1 c.3 l:0,0,.9,.4", 0xff66cc, 28, 12, 1, "hover", "reverse", 4, [], { missile: 1.4 }, ["drone", 4]),
  89: P("l:-1,-1,1,1 s5:.4:.4@1,1", 0xffd860, 20, 6, 1, "pend", undefined, undefined, ["buff"], undefined, ["drone", 4]),
  90: P("c.5", 0xff33b3, 14, 30, 13, "sinewall"),
  // J. Elites and oddities
  91: P("c1 l:-.4,1,-.6,1.4 l:.4,1,.6,1.4 l:-.6,1.4,.6,1.4", 0xffd860, 22, 10, 1, "flee", undefined, undefined, ["coins"], { chain: 1.4 }),
  92: P("l:0,1.2,-.9,-1 l:-.9,-1,0,-.5 l:0,-.5,.9,-1 l:.9,-1,0,1.2", 0x8844ff, 22, 14, 1, "dodge", "aim:1:0:600", 1.2, [], { shock: 1.5 }),
  93: P("l:-1,-1,1,1 l:-1,1,1,-1 c.3", 0xff2222, 20, 4, 3, "rush", undefined, undefined, ["explode"], { pulse: 1.4 }),
  94: P("l:-.8,1,.8,1 l:.8,1,-.8,-1 l:-.8,-1,.8,-1 l:.8,-1,-.8,1", 0xffcc88, 24, 10, 1, "hover", "aim:2:10:420", 2, ["slowAura"]),
  95: P("p4:1:45 c.15@-.4,.4 c.15@.4,-.4 c.15", 0xff4466, 24, 10, 1, "bounce", "random", 2),
  96: P("p4:1:45 p4:.6:45", 0x33ddff, 28, 14, 1, "hover", "aim:1:0:420", 2, ["phase"]),
  97: P("c.8 c.3", 0xaaccff, 20, 8, 2, "hover", "aim:1:0:420", 2, ["revive"]),
  98: P("c1 l:-.3,.4,.3,.4 l:.3,.4,.3,0 l:.3,0,0,0 l:0,0,0,-.3", 0xffffff, 22, 10, 1, "hover", "random", 2),
  99: P("c1 s8:.8:.5", 0xff8800, 24, 6, 1, "drift", undefined, undefined, ["explode", "volatile"]),
  100: P("l:-1.2,.3,0,-.2 l:0,-.2,1.2,.3 p3:.6 l:0,.6,0,1.2", 0xff5522, 28, 16, 1, "loop", "breath", 3, [], { lava: 0, shock: 1.5 }),
};

// --- Boss prototypes ---
export interface BossProtoSection { name: string; at: [number, number][]; r: number; hp: number; color: number; shape: string; attacks: string[] }
export interface BossProto { color: number; w: number; h: number; outline: string; move: string; minion: EnemyKind; tip: string; sections: BossProtoSection[] }
const S = (name: string, at: [number, number][], r: number, hp: number, color: number, shape: string, attacks: string[]): BossProtoSection => ({ name, at, r, hp, color, shape, attacks });
/** Numbered as in docs/concepts-bosses.md; outlines in units of 100 px. */
export const BOSS_PROTOS: Record<number, BossProto> = {
  1: { color: 0x22ccff, w: 260, h: 120, outline: "e:.6:.5 c.45@-.9,.25 c.4@-1.6,.45 c.35@-2.25,.4 c.3@-2.8,.2 l:.4,-.3,.7,-.6 l:-.4,-.3,-.7,-.6", move: "edges", minion: "squid", tip: "IT CIRCLES THE SCREEN - THE OPEN PART IS ALWAYS MOVING",
    sections: [S("TAIL FINS", [[-280, 20]], 36, 120, 0x66ffdd, "s4:1:.4", ["volley", "fan"]), S("SPINE PLATES", [[-160, 45], [-90, 25]], 32, 140, 0xffcc44, "p6:1", ["minions", "ring"]), S("HEAD", [[0, 0]], 46, 200, 0xff4f6a, "p3:1:-90 c.3", ["spiral", "volley", "minions"])] },
  2: { color: 0xff66cc, w: 260, h: 120, outline: "p3:.9:-90@-1.6,0 p3:.9:-90@1.6,0 l:-1.6,0,1.6,0", move: "sway", minion: "drone", tip: "TWO SHIPS, ONE BEAM - BRING THEM DOWN TOGETHER",
    sections: [S("WINGS", [[-210, -30], [210, -30]], 34, 120, 0x33ddff, "p4:1:45", ["grid", "volley"]), S("BEAM NODES", [[-110, 20], [110, 20]], 30, 140, 0xffffff, "c1 c.4", ["sweep", "fan"]), S("TWIN CORES", [[-160, 0], [160, 0]], 40, 200, 0xff66cc, "p3:1:-90 c.4", ["sweep", "grid", "spiral"])] },
  3: { color: 0xffaa33, w: 260, h: 260, outline: "c2.4 g24:2.6 l:0,0,0,1.8 l:0,0,1.2,0", move: "anchored", minion: "drone", tip: "CLOCK HANDS SWEEP AS LASERS - STAY BETWEEN THEM",
    sections: [S("HOUR MARKERS", [[0, 200], [200, 0], [0, -200], [-200, 0]], 28, 120, 0xffdd66, "p4:1:45", ["ring", "volley"]), S("HANDS", [[0, 110], [80, 0]], 32, 140, 0x66ccff, "p3:1", ["sweep", "grid"]), S("ESCAPEMENT", [[0, 0]], 46, 200, 0xff4f6a, "g12:1 c.4", ["sweep", "spiral", "minions"])] },
  4: { color: 0x66ff88, w: 220, h: 220, outline: "e:1.3:.9@0,.8 l:-.6,.2,-1.5,-1.2 l:0,.2,0,-1.7 l:.6,.2,1.5,-1.2", move: "sway", minion: "squid", tip: "THREE HEADS - BURN THE NECKS OR THEY GROW BACK",
    sections: [S("SIDE HEADS", [[-150, -120], [150, -120]], 40, 130, 0xffaa33, "p3:1:-90 c.3", ["acid", "fan"]), S("MIDDLE HEAD", [[0, -170]], 42, 140, 0x66ccff, "p3:1:-90 c.3", ["spiral", "volley"]), S("BODY", [[0, 80]], 56, 200, 0xff4f6a, "c1 c.5", ["ring", "acid", "minions"])] },
  5: { color: 0xddeeff, w: 220, h: 240, outline: "p4:1.6:90 s5:.6:.5@0,1.7 l:-1.6,0,1.6,0", move: "sway", minion: "fighter", tip: "SHE REFLECTS YOUR SHOTS - LAVA AND SHOCKWAVES GET THROUGH",
    sections: [S("SHARD SHIELD", [[-120, -90], [120, -90]], 32, 120, 0x99eeff, "p4:1", ["volley", "hide"]), S("MIRROR WINGS", [[-200, 40], [200, 40]], 40, 140, 0xffffff, "p3:1", ["fan", "minions"]), S("QUEEN", [[0, 0]], 48, 200, 0xff66cc, "s5:1:.5 c.4", ["spiral", "hide", "volley", "minions"])] },
  6: { color: 0x8899ff, w: 240, h: 240, outline: "c1.6 c2.3 sp", move: "drift", minion: "rock", tip: "IT PULLS YOU IN - FLY AGAINST THE PULL",
    sections: [S("MOONS", [[-230, 0], [230, 0], [0, 230]], 32, 120, 0xffdd88, "c1 c.5", ["pull", "mines"]), S("ACCRETION RING", [[-130, -130], [130, -130]], 34, 140, 0xff9944, "a:1:0:300", ["spiral", "pull", "ring"]), S("SINGULARITY", [[0, 0]], 50, 200, 0xffffff, "c1 c.6 c.2", ["pull", "spiral", "minions", "ring"])] },
  7: { color: 0xaaaaaa, w: 260, h: 200, outline: "e:1:.8 l:-.8,0,-2.2,1 l:-.8,-.2,-2.4,-.2 l:-.8,-.4,-2.2,-1.2 l:.8,0,2.2,1 l:.8,-.2,2.4,-.2 l:.8,-.4,2.2,-1.2", move: "edges", minion: "drone", tip: "WEBS SLOW YOU - SHOOT THEM AWAY",
    sections: [S("LEGS", [[-220, 90], [220, 90], [-230, -100], [230, -100]], 30, 120, 0xffcc44, "c1 l:-1,0,1,0", ["mines", "volley"]), S("TURRET", [[0, 60]], 38, 140, 0x66ccff, "p6:1 l:0,0,0,-1.5", ["broadside", "volley"]), S("BODY", [[0, -20]], 50, 200, 0xff4f6a, "e:1:.8 c.3", ["mines", "spiral", "minions"])] },
  8: { color: 0xff7733, w: 240, h: 200, outline: "l:-2.4,.6,0,-.2 l:0,-.2,2.4,.6 l:-1.6,1,-.4,.2 l:1.6,1,.4,.2 l:0,-.2,0,-1.4 l:-.4,1.6,0,.8 l:.4,1.6,0,.8", move: "dart", minion: "comet", tip: "IT DIVES IN FLAMES - AND RISES FROM ITS ASHES",
    sections: [S("FEATHERS", [[-200, 40], [200, 40]], 38, 120, 0xffdd66, "s3:1:.4", ["fan", "charge"]), S("TAIL", [[0, 170]], 34, 140, 0xffaa33, "s5:1:.4", ["ring", "minions"]), S("HEART", [[0, 0]], 46, 200, 0xff3355, "c1 s6:.7:.5", ["charge", "ring", "spiral", "minions"])] },
  9: { color: 0x33ff66, w: 200, h: 200, outline: "p4:1.6:45 p4:1.1:45 l:-1.6,0,-2,0 l:1.6,0,2,0 l:0,1.6,0,2", move: "blink", minion: "splitter", tip: "IT JUMPS ABOUT AND CORRUPTS THE SCREEN",
    sections: [S("FIREWALL SHARDS", [[-150, 0], [150, 0], [0, 150]], 30, 120, 0x66ffdd, "p4:1", ["grid", "volley"]), S("CORRUPTED NODES", [[-80, -80], [80, -80]], 32, 140, 0xff66cc, "p4:1:45 c.3", ["minions", "fan"]), S("KERNEL", [[0, 0]], 46, 200, 0xffffff, "p4:1:45 p4:.5", ["grid", "spiral", "minions"])] },
  10: { color: 0xaabbff, w: 260, h: 200, outline: "c1@-1,0 c1.2@0,.3 c1@1,0 c.7@-1.8,-.2 c.7@1.8,-.2", move: "sway", minion: "zapper", tip: "LIGHTNING RODS PROTECT IT - TAKE THEM OUT FIRST",
    sections: [S("LIGHTNING RODS", [[-220, -40], [220, -40], [-140, 120], [140, 120]], 28, 120, 0xffff66, "l:0,-1,0,1 l:-.4,.6,.4,.6", ["grid", "gust"]), S("CLOUD ARMS", [[-180, 40], [180, 40]], 40, 140, 0xcc66ff, "c1 c.5", ["missiles", "gust", "minions"]), S("EYE OF THE STORM", [[0, 0]], 48, 200, 0xffffff, "sp c1", ["grid", "ring", "gust", "minions"])] },
  11: { color: 0xffaa33, w: 280, h: 200, outline: "p6:1.5 l:-.6,.3,-.2,.3 l:.2,.3,.6,.3 l:-.5,-.5,.5,-.5 l:-2.6,-1.6,2.6,-1.6", move: "anchored", minion: "fighter", tip: "IT SINKS AND RISES - HIT THE FACE WHEN IT'S UP",
    sections: [S("HANDS", [[-240, -120], [240, -120]], 42, 130, 0xddaa55, "p5:1 l:-.5,1,-.5,1.4 l:0,1,0,1.5 l:.5,1,.5,1.4", ["grid", "acid"]), S("CROWN", [[0, 160]], 38, 140, 0xffdd66, "s5:1:.5", ["gust", "acid", "minions"]), S("FACE", [[0, 0]], 54, 200, 0xff4f6a, "p6:1 c.25@-.4,.2 c.25@.4,.2", ["hide", "acid", "ring", "gust"])] },
  12: { color: 0xff77aa, w: 240, h: 220, outline: "l:0,-1,0,1.6 l:0,.4,-1.2,1.4 l:0,.6,1.1,1.6 l:-1.2,1.4,-1.6,1.2 l:1.1,1.6,1.6,1.3 l:0,-.4,-1.4,-.2 l:0,-.2,1.5,0", move: "anchored", minion: "jelly", tip: "CORAL GROWS - KEEP YOUR PATHS OPEN",
    sections: [S("CORAL", [[-180, 60], [180, 60], [0, 180]], 34, 120, 0xffaa66, "s6:1:.6", ["mines", "ring"]), S("TENTACLES", [[-120, -90], [120, -90]], 32, 140, 0x66ffdd, "c1 l:0,-1,0,-1.6", ["fan", "minions"]), S("HEART", [[0, 0]], 46, 200, 0xff4f6a, "c1 c.5 c.2", ["ring", "mines", "minions", "spiral"])] },
  13: { color: 0xff88ff, w: 220, h: 220, outline: "e:1.4:1.1 l:-1.2,0,1.2,0 l:0,-1,0,1 l:-.8,.6,-.4,-.2 l:.8,.6,.4,-.2 a:1.8:20:160", move: "anchored", minion: "blinker", tip: "IT PLAYS ITS MINIONS LIKE PIECES - THIN THEM, THEN STRIKE",
    sections: [S("ANTENNAE", [[-150, 160], [150, 160]], 30, 120, 0x66ffdd, "c1 l:0,-1,0,-1.6", ["minions", "summon"]), S("DOME", [[0, -110]], 40, 140, 0xffffff, "a:1:180:360 l:-1,0,1,0", ["ring", "minions", "hide"]), S("BRAIN", [[0, 30]], 54, 200, 0xff66cc, "e:1:.8 l:0,-.8,0,.8", ["minions", "ring", "hide", "spiral"])] },
  14: { color: 0x5fd0ff, w: 320, h: 120, outline: "p3:.8:-90@-2.2,0 p4:.9:45@2.2,0 e:1.4:.6", move: "pass", minion: "fighter", tip: "THREE SHIPS - EACH ONE YOU SINK CHANGES THE FIGHT",
    sections: [S("FRIGATE", [[-220, 0]], 40, 130, 0x66ff88, "p3:1:-90 c.3", ["mines", "volley"]), S("DESTROYER", [[220, 0]], 40, 140, 0xffaa33, "p4:1:45 l:-1,0,1,0", ["broadside", "volley"]), S("CARRIER", [[0, 10]], 50, 200, 0xff4f6a, "e:1.3:.6 l:-1,0,1,0", ["minions", "broadside", "missiles"])] },
  15: { color: 0x99eeff, w: 220, h: 220, outline: "p3:1.4 p6:2.2", move: "sway", minion: "prism", tip: "ITS BEAMS SPLIT AND BOUNCE - READ THE RAINBOW",
    sections: [S("MIRROR SHARDS", [[-200, 0], [200, 0], [0, 200]], 30, 120, 0xffffff, "p4:1", ["fan", "volley"]), S("PRISM", [[0, -100]], 40, 140, 0xff66cc, "p3:1 l:0,1,0,-1", ["sweep", "fan"]), S("PRISM LORD", [[0, 40]], 48, 200, 0xffdd66, "s6:1:.5", ["sweep", "ring", "fan", "minions"])] },
  16: { color: 0xff5522, w: 240, h: 220, outline: "p7:1.6 l:-1.2,.4,-.4,-.2 l:.3,.8,.9,-.4 l:-.6,-1,.6,-.8", move: "sway", minion: "splitter", tip: "IT HEATS UP AS IT FIGHTS - HOT IS FRAGILE",
    sections: [S("LAVA FISTS", [[-210, -60], [210, -60]], 42, 130, 0xffaa33, "p5:1 c.4", ["charge", "acid"]), S("VENTS", [[-110, 130], [110, 130]], 32, 140, 0xff3355, "c1 l:-.5,0,.5,0", ["acid", "mines"]), S("CORE", [[0, 0]], 50, 200, 0xffdd66, "c1 s8:.7:.5", ["ring", "acid", "charge", "minions"])] },
  17: { color: 0xff4466, w: 240, h: 200, outline: "e:1:1.2 p3:.6@-1,1.2 p3:.6@1,1.2 p3:.6@0,1.4", move: "sway", minion: "drone", tip: "CARDS FLIP INTO ATTACKS - SHOOT THEM BEFORE THEY TURN",
    sections: [S("CARDS", [[-180, -40], [-60, -90], [60, -90], [180, -40]], 28, 120, 0xffffff, "p4:1.2:45", ["volley", "mines", "fan"]), S("HAT BELLS", [[-120, 150], [120, 150]], 28, 140, 0xffdd66, "c1 c.3", ["minions", "spiral"]), S("MASK", [[0, 30]], 48, 200, 0xff66cc, "e:1:1.2 c.2@-.4,.3 c.2@.4,.3", ["fan", "mines", "minions", "spiral"])] },
  18: { color: 0x66ffdd, w: 260, h: 220, outline: "p4:2.2:45 l:-1.2,-1.2,-.4,-1.5 l:1.2,-1.2,.4,-1.5 p3:.6@0,1.8", move: "anchored", minion: "drone", tip: "SHOOT THE BALLS BACK INTO IT",
    sections: [S("BUMPERS", [[-160, 60], [160, 60], [0, 160]], 32, 120, 0xffdd66, "c1 c.5", ["balls", "ring"]), S("FLIPPERS", [[-120, -140], [120, -140]], 30, 140, 0xff66cc, "e:1.2:.4", ["balls", "volley"]), S("WIZARD", [[0, 20]], 46, 200, 0x8866ff, "p3:1.2 c.3@0,-.4", ["balls", "spiral", "ring"])] },
  19: { color: 0x33ffee, w: 200, h: 200, outline: "p5:1.4 l:-1.6,.4,-.6,.2 l:1.4,-.6,.4,-.1 p3:.8:30@.4,.6", move: "blink", minion: "drone", tip: "ONLY ONE IS REAL - IT JUMPS AND REWINDS",
    sections: [S("GLITCH FRAGMENTS", [[-150, -60], [150, -60], [0, 140]], 30, 120, 0xff66cc, "p4:1:20", ["grid", "volley"]), S("SHELL", [[0, -120]], 38, 140, 0xffffff, "p5:1", ["hide", "minions"]), S("SOURCE", [[0, 0]], 46, 200, 0x33ffee, "p4:1 p4:.5:30", ["grid", "hide", "spiral", "minions"])] },
  20: { color: 0xffd860, w: 260, h: 220, outline: "e:.6:1.2@0,.4 l:-2.4,-1.6,2.4,-1.6 l:-2.2,-1.6,-2.2,-1.1 l:-1.6,-1.6,-1.6,-.8 l:1.6,-1.6,1.6,-.9 l:2.2,-1.6,2.2,-1.2", move: "anchored", minion: "drone", tip: "EVERY ATTACK LANDS ON THE BEAT - LISTEN",
    sections: [S("ORCHESTRA", [[-220, -60], [-110, -120], [110, -120], [220, -60]], 28, 120, 0x66ccff, "c1 l:-1,0,1,0", ["ring", "volley"]), S("BATON", [[120, 150]], 28, 140, 0xffffff, "l:-1,-1,1,1 s5:.5:.4@1,1", ["sweep", "fan"]), S("CONDUCTOR", [[0, 40]], 48, 200, 0xff66cc, "e:.6:1 c.4@0,1.2", ["ring", "sweep", "volley", "spiral"])] },
};

// --- The texts, read from the concept documents ---
export interface LabEntry { id: string; boss: boolean; num: number; name: string; family: string; header: string; lines: [string, string][] }
function parse(md: string, boss: boolean): LabEntry[] {
  const out: LabEntry[] = [];
  let family = boss ? "BOSSES" : "", cur: LabEntry | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    const fam = /^## ([A-Z])\. (.+)$/.exec(line);
    if (fam) { family = `${fam[1]}. ${fam[2].split(" —")[0]}`; continue; }
    const head = /^\*\*(\d+)\. (.+?)\*\*(?: · (.*))?$/.exec(line);
    if (head) { cur = { id: (boss ? "cb" : "p") + head[1], boss, num: +head[1], name: head[2], family, header: head[3] ?? "", lines: [] }; out.push(cur); continue; }
    const item = /^- ([A-Za-z ]+): (.+)$/.exec(line);
    if (item && cur) cur.lines.push([item[1], item[2]]);
    if (line.startsWith("## Ideas")) cur = null;
  }
  return out;
}
export const LAB: LabEntry[] = [...parse(enemiesMd, false), ...parse(bossesMd, true)];
