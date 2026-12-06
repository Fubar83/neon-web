// Balance runs: an autopilot plays whole levels headless (the real game logic, no drawing) with a fixed
// shopping order, and records what happened - time, damage and where it came from, deaths, tunnels,
// boss fights. Run by run.mjs (one Node process per CPU core); it prints one JSON line per run.
import { seedRandom } from "./stubs";
import { Game, LEVELS, forSkill, HALF_W, HALF_H, BOSS_DEFS } from "../../src/game";
import { shopRows } from "../../src/shop";

// --- Shopping orders: what the autopilot buys, in order, as soon as it can afford the next thing ---
//   "P:LASER" buys a primary (and switches it on), "OFF:PULSE GUN" switches the starting gun off,
//   "P:CHAIN LASER/+1 JUMP" one level of an upgrade, "A:..." add-ons, "S:..." secondaries, "SHIP/..." ship.
export const ORDERS: Record<string, string[]> = {
  pulse: ["P:PULSE GUN/DAMAGE +20%", "P:PULSE GUN/FIRE RATE +15%", "P:PULSE GUN/+1 GUN", "A:HOMING MISSILES", "SHIP/ARMOR +25", "P:PULSE GUN/DAMAGE +20%",
    "P:PULSE GUN/FIRE RATE +15%", "P:PULSE GUN/+1 GUN", "A:HOMING MISSILES/+1 MISSILE", "P:PULSE GUN/DAMAGE +20%", "P:PULSE GUN/WIDER FAN +4°", "P:PULSE GUN/PIERCE +1",
    "P:PULSE GUN/FIRE RATE +15%", "P:PULSE GUN/+1 GUN", "SHIP/EXTRA LIFE", "P:PULSE GUN/DAMAGE +20%", "A:HOMING MISSILES/DAMAGE +25%", "P:PULSE GUN/DAMAGE +20%",
    "P:PULSE GUN/FIRE RATE +15%", "A:HOMING MISSILES/+1 MISSILE", "SHIP/ARMOR +25", "P:PULSE GUN/PIERCE +1", "A:HOMING MISSILES/RELOAD -15%", "SHIP/EXTRA LIFE"],
  chain: ["P:CHAIN LASER", "OFF:PULSE GUN", "P:CHAIN LASER/RANGE +25%", "P:CHAIN LASER/+1 JUMP", "P:CHAIN LASER/DAMAGE +20%", "P:CHAIN LASER/FIRE RATE +15%",
    "P:CHAIN LASER/+1 JUMP", "SHIP/ARMOR +25", "P:CHAIN LASER/DAMAGE +20%", "P:CHAIN LASER/LESS FALLOFF", "P:CHAIN LASER/FIRE RATE +15%", "P:CHAIN LASER/DAMAGE +20%",
    "P:CHAIN LASER/+1 JUMP", "P:CHAIN LASER/RANGE +25%", "SHIP/EXTRA LIFE", "P:CHAIN LASER/DAMAGE +20%", "P:CHAIN LASER/FIRE RATE +15%", "P:CHAIN LASER/LESS FALLOFF",
    "SHIP/ARMOR +25", "P:CHAIN LASER/DAMAGE +20%", "SHIP/EXTRA LIFE"],
  laser: ["P:LASER", "OFF:PULSE GUN", "P:LASER/DAMAGE +20%", "P:LASER/WIDER BEAM +30%", "P:LASER/DAMAGE +20%", "SHIP/ARMOR +25", "P:LASER/PIERCE +1",
    "P:LASER/DAMAGE +20%", "A:HOMING MISSILES", "P:LASER/WIDER BEAM +30%", "P:LASER/DAMAGE +20%", "A:HOMING MISSILES/+1 MISSILE", "P:LASER/PIERCE +1",
    "SHIP/EXTRA LIFE", "P:LASER/DAMAGE +20%", "A:HOMING MISSILES/DAMAGE +25%", "SHIP/ARMOR +25", "A:HOMING MISSILES/+1 MISSILE", "SHIP/EXTRA LIFE"],
  lava: ["S:LAVA CANNON", "A:HOMING MISSILES", "S:LAVA CANNON/DAMAGE +25%", "A:HOMING MISSILES/+1 MISSILE", "S:LAVA CANNON/COOLDOWN -15%", "A:HOMING MISSILES/DAMAGE +25%",
    "S:LAVA CANNON/BLAST +20%", "P:PULSE GUN/DAMAGE +20%", "S:LAVA CANNON/DAMAGE +25%", "A:HOMING MISSILES/+1 MISSILE", "SHIP/ARMOR +25", "S:LAVA CANNON/+1 SIDE BALL",
    "S:LAVA CANNON/COOLDOWN -15%", "A:HOMING MISSILES/RELOAD -15%", "S:LAVA CANNON/DAMAGE +25%", "P:PULSE GUN/FIRE RATE +15%", "SHIP/EXTRA LIFE", "A:HOMING MISSILES/+1 MISSILE",
    "S:LAVA CANNON/DAMAGE +25%", "P:PULSE GUN/DAMAGE +20%", "SHIP/EXTRA LIFE"],
  defence: ["A:SHIELD REGEN", "SHIP/ARMOR +25", "P:PULSE GUN/DAMAGE +20%", "A:REPAIR DRONE", "SHIP/ARMOR +25", "P:PULSE GUN/FIRE RATE +15%", "A:SHIELD REGEN/+1 MAX",
    "P:PULSE GUN/DAMAGE +20%", "SHIP/EXTRA LIFE", "A:SHIELD REGEN/FASTER -3 s", "P:PULSE GUN/+1 GUN", "SHIP/ARMOR +25", "A:REPAIR DRONE/FASTER REPAIR",
    "P:PULSE GUN/FIRE RATE +15%", "P:PULSE GUN/DAMAGE +20%", "SHIP/EXTRA LIFE", "SHIP/ARMOR +25", "P:PULSE GUN/+1 GUN", "P:PULSE GUN/DAMAGE +20%"],
};
const ROW: Record<string, string> = { P: "PRIMARY", S: "SECONDARY", A: "ADD-ON" };

type Any = any;  // the autopilot reads the game's private state
function shopStep(g: Any, step: string): "done" | "wait" {
  const rows = shopRows(g);
  const find = (title: string, item: string) => rows.find((r) => r.title.replace(/  \(on\)$/, "") === title)?.items.find((i) => i.name === item);
  if (step.startsWith("OFF:")) { const it = find(`PRIMARY · ${step.slice(4)}`, step.slice(4)); if (it?.selected && g.primaries.length > 1) it.pick(); return "done"; }
  let title: string, item: string;
  if (step.startsWith("SHIP/")) { title = "SHIP"; item = step.slice(5); }
  else { const [k, rest] = [step[0], step.slice(2)], [w, mod] = rest.split("/"); title = `${ROW[k]} · ${w}`; item = mod ?? w; }
  const it = find(title, item);
  if (!it) return "done";
  if (!step.includes("/") && step[0] !== "S" && it.selected) return "done";  // already on
  if (step[0] === "S" && !step.includes("/") && g.secondary) { /* owned and set */ if (g.owned.has(step.slice(2) === "LAVA CANNON" ? "lava" : "shock")) return "done"; }
  if (it.tag?.includes("MAX")) return "done";
  if (it.off) {
    // Not affordable yet (or not available: then skip it).
    const price = Number((it.tag ?? "").replace(/.*?([\d,]+)c$/, "$1").replace(/,/g, ""));
    return Number.isFinite(price) && price > 0 && g.coins < price ? "wait" : "done";
  }
  it.pick();
  return "done";
}

// --- The autopilot ---
interface Pilot { delay: number; noise: number; greed: number; margin: number; rng: () => number }
const DIRS: [number, number][] = [[0, 0]];
for (let a = 0; a < 16; a++) DIRS.push([Math.cos((a / 16) * Math.PI * 2), Math.sin((a / 16) * Math.PI * 2)]);
for (let a = 0; a < 8; a++) DIRS.push([0.45 * Math.cos((a / 8) * Math.PI * 2 + 0.2), 0.45 * Math.sin((a / 8) * Math.PI * 2 + 0.2)]);

/** One flight decision: the move with the least predicted danger, then closest to where it wants to be.
 *  Also says whether every move was predicted to be hit (a "no way out" moment). */
const lastPos = new WeakMap<object, [number, number, number, number]>();
function flightMove(g: Any, P: Pilot): { x: number; y: number; trapped: boolean } {
  const b = g.boss;
  // Enemy velocities, from where they were last frame.
  for (const e of g.enemies) { const l = lastPos.get(e); const vx = l ? (e.x - l[0]) * 60 : 0, vy = l ? (e.y - l[1]) * 60 : 0; lastPos.set(e, [e.x, e.y, l ? l[2] * 0.6 + vx * 0.4 : vx, l ? l[3] * 0.6 + vy * 0.4 : vy]); }
  let tx = g.sx, ty = -300;
  if (b) {
    const open = b.parts.filter((q: Any) => q.alive && q.stage === b.stage);
    const clear = (q: Any) => !b.parts.some((o: Any) => o !== q && o.alive && o.oy < q.oy && Math.abs(o.ox - q.ox) < o.r + 10);
    const sur = BOSS_DEFS[b.kind as keyof typeof BOSS_DEFS].surround;
    // (Surrounding bosses: the open part highest up the ring, from low in the pen.)
    const p = sur ? [...open].sort((a: Any, c: Any) => c.oy - a.oy)[0] : open.find(clear) ?? open[0];
    if (p) tx = b.x + p.ox;
    // Surrounding: wait under the top of the ring for the open part to come round, then follow it.
    if (sur) { ty = b.y - 170; if (!p || p.oy < 40) tx = b.x + (p && p.ox * (b.spinDir ?? 1) > 0 ? -60 : 60) * 0; tx = Math.max(b.x - 220, Math.min(b.x + 220, tx)); }
  } else {
    let best = -1e9;
    for (const e of g.enemies) {
      if (e.dying > 0 || e.y > HALF_H + 20 || e.y < g.sy + 140) continue;
      const v = lastPos.get(e)!, sc = -Math.abs(e.x - g.sx) * 0.6 - Math.abs(e.y - 60) * 0.25;
      if (sc > best) { best = sc; tx = e.x + v[2] * 0.3; }
    }
    let cd = 260 * P.greed;
    for (const c of g.coinDrops) { const d = Math.hypot(c.x - g.sx, c.y - g.sy); if (d < cd && c.y < 150) { cd = d; tx = c.x; ty = Math.max(-380, c.y); } }
  }
  const speed = 760 * (g.speedMul ?? 1) * (g.slowT > 0 ? 0.5 : 1);
  const n = () => (P.rng() - 0.5) * 2 * P.noise;
  const shots = g.eshots.filter((s: Any) => s.dmg > 0).map((s: Any) => ({ x: s.x + n(), y: s.y + n(), vx: s.vx, vy: s.vy, r: s.r, held: s.held, grav: s.grav }));
  const beams = [...(g.beams ?? []), ...(b?.beams ?? [])];
  const pen = !!(b && BOSS_DEFS[b.kind as keyof typeof BOSS_DEFS].surround && b.age > 2.5);
  let bestMove: [number, number] = [0, 0], bc = 1e18, trapped = true;
  for (const [dx, dy] of DIRS) {
    let cost = 0, hit = false;
    for (const T of [0.12, 0.25, 0.4]) {
      let x = Math.max(-HALF_W + 40, Math.min(HALF_W - 40, g.sx + dx * speed * T)), y = Math.max(-HALF_H + 40, Math.min(HALF_H - 50, g.sy + dy * speed * T));
      if (pen) { const ex = x - b.x, ey = y - b.y, l = Math.hypot(ex, ey); if (l > 235) { x = b.x + (ex / l) * 235; y = b.y + (ey / l) * 235; } }
      for (const s of shots) {
        const sx = s.held ? s.x : s.x + s.vx * T, sy = s.held ? s.y : s.y + s.vy * T - (s.grav ? 0.5 * s.grav * T * T : 0);
        const d = Math.hypot(sx - x, sy - y) - s.r - 16;
        if (d < 40 + P.margin) { cost += (40 + P.margin - d) * (d < 0 ? 40 : 3) / T; if (d < 0 && T < 0.3) hit = true; }
      }
      for (const bm of beams) {
        const ca = Math.cos(bm.ang), sa = Math.sin(bm.ang), px = x - bm.x, py = y - bm.y, along = px * ca + py * sa, perp = Math.abs(-px * sa + py * ca);
        if (along > 0 && along < bm.len && perp < bm.half + 40) { cost += (bm.half + 40 - perp) * (bm.warn ? 6 : 30); if (!bm.warn && perp < bm.half + 16 && T < 0.3) hit = true; }
      }
      if (b && !BOSS_DEFS[b.kind as keyof typeof BOSS_DEFS].surround) { const D = BOSS_DEFS[b.kind as keyof typeof BOSS_DEFS], sc = b.scale ?? 1, ox = Math.abs(x - b.x) - D.w * sc - 30, oy = Math.abs(y - b.y) - D.h * sc - 30; if (ox < 0 && oy < 0) { cost += -Math.max(ox, oy) * 8; if (T < 0.3) hit = true; } }
      for (const e of g.enemies) { if (e.dying > 0 || e.pr?.ghost) continue; const v = lastPos.get(e)!, d = Math.hypot(e.x + v[2] * T - x, e.y + v[3] * T - y) - e.r - (g.ramR ?? 28) - 4; if (d < 45 + P.margin) { cost += (45 + P.margin - d) * (d < 0 ? 40 : 4) / T; if (d < 0 && T < 0.3) hit = true; } }
      for (const z of g.zones ?? []) { const d = Math.hypot(z.x - x, z.y - y) - z.r - 24; if (d < 0) cost += -d * 20; }
    }
    if (!hit) trapped = false;
    const x1 = g.sx + dx * 120, y1 = g.sy + dy * 120;
    cost += Math.abs(x1 - tx) * (b ? 0.45 : 0.25) + Math.abs(y1 - ty) * 0.12 + P.rng() * 2;
    if (cost < bc) { bc = cost; bestMove = [dx, dy]; }
  }
  return { x: bestMove[0], y: bestMove[1], trapped };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const SHIP_HALF = 70 / 420, BINS = 120;
/** Tunnel: plan the angle through the next few gates (each a ring of blocks at one place along the tube). */
function tunnelMove(run: Any, P: Pilot): { x: number; tight: number } {
  const s = run.s, v = Math.max(run.speed, 4200), th = run.theta;
  const ahead = (run.arcs as Any[]).filter((a) => a.s1 > s && a.s0 < s + v * 2.2).sort((a, b) => a.s0 - b.s0);
  const gates: Any[][] = [];
  for (const a of ahead) { const gt = gates[gates.length - 1]; if (gt && a.s0 - gt[0].s0 < 120) gt.push(a); else gates.push([a]); }
  if (!gates.length) return { x: 0, tight: 0 };
  const G = gates.slice(0, 4), ang = (i: number) => -Math.PI + ((i + 0.5) * 2 * Math.PI) / BINS;
  const free = G.map((gt) => Array.from({ length: BINS }, (_, i) => gt.every((a) => Math.abs(wrap(ang(i) - a.mid)) >= a.half + SHIP_HALF + P.margin * 0.004)));
  const reach = (t: number) => 3.4 * 0.85 * Math.max(0, t);
  let cost = free[G.length - 1].map((f) => (f ? 0 : 1e9));
  for (let k = G.length - 2; k >= 0; k--) {
    const r = reach((G[k + 1][0].s0 - G[k][0].s1) / v);
    cost = free[k].map((f, i) => {
      if (!f) return 1e9;
      let m = 1e9;
      for (let j = 0; j < BINS; j++) { const d = Math.abs(wrap(ang(j) - ang(i))); if (d <= r) m = Math.min(m, cost[j] + d); }
      return m;
    });
  }
  const t0 = (G[0][0].s0 - s) / v - 0.06, r0 = reach(t0);
  let best = th, bc = 1e18, nFree = 0;
  for (let i = 0; i < BINS; i++) {
    if (free[0][i]) nFree++;
    const d = Math.abs(wrap(ang(i) - th));
    if (t0 > 0 && d > r0) continue;
    const c = cost[i] + d * 1.2;
    if (c < bc) { bc = c; best = ang(i); }
  }
  if (bc >= 1e9) { // nothing reachable is safe: head for the nearest free angle anyway
    let md = 1e9; for (let i = 0; i < BINS; i++) if (free[0][i]) { const d = Math.abs(wrap(ang(i) - th)); if (d < md) { md = d; best = ang(i); } }
  }
  return { x: Math.max(-1, Math.min(1, wrap(best - th) * 5)), tight: 1 - nFree / BINS };
}

// --- One run ---
export interface Job { level: number; skill: number; order: string; run: number }
const segName = (g: Any) => (g.tunnel ? "tunnel" : g.boss ? (g.boss.phase === 2 ? "boss p2" : "boss p1") : "waves");
const SOURCE: Record<string, string> = { updateShots: "shots", updateBeams: "lasers", updateEnemies: "ramming", updateBoss: "boss body", updateTentacles: "boss body",
  updatePunch: "boss body", fireAttack: "boss body", updateZones: "zones", dotHurt: "zones", protoMove: "enemy tricks", siphonSteal: "enemy tricks" };

export function runOne(job: Job) {
  seedRandom(job.level * 1000003 + job.skill * 7919 + job.run * 104729 + job.order.length);
  const prng = (() => { let st = (job.run * 2654435761 + job.level * 97 + job.skill) >>> 0 || 1; return () => { st = (st + 0x6d2b79f5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const P: Pilot = { delay: 3 + Math.floor(prng() * 4), noise: 4 + prng() * 14, greed: 0.6 + prng() * 0.8, margin: prng() * 16, rng: prng };
  if (process.env.PILOT) Object.assign(P, JSON.parse(process.env.PILOT));
  const L = LEVELS[job.level], level = forSkill(L, job.skill);
  const g: Any = new Game(level, job.skill);
  const order = ORDERS[job.order];
  let oi = 0;
  // Damage: who hit us, where and when.
  const R = {
    level: L.id, name: L.name, group: L.group, skill: job.skill, order: job.order, run: job.run,
    done: false, over: false, timeout: false, time: 0, tunnelTime: 0, bossTime: 0, waveTime: 0,
    dmg: 0, hits: 0, shieldHits: 0, unavoidable: 0, deaths: [] as { seg: string; t: number; src: string }[],
    bySource: {} as Record<string, number>, bySeg: {} as Record<string, number>, worst10: 0,
    spawned: 0, kills: 0, coins: 0, tunnels: [] as { t: number; crashed: boolean; tight: number }[],
    bosses: [] as Any[], buys: 0,
  };
  const events: [number, number][] = [];
  let lastSrc = "?";
  const hurt0 = Object.getPrototypeOf(g).hurt;
  g.hurt = function (dmg: number, dot = false) {
    const hull = this.hull, sh = this.shieldHits, lives = this.lives;
    const m = /at (?:\S+\.)?(\w+) /.exec((new Error().stack ?? "").split("\n")[2] ?? "");
    const src = dot ? "zones" : SOURCE[m?.[1] ?? ""] ?? (m?.[1] ?? "?");
    const r = hurt0.call(this, dmg, dot);
    const lost = Math.max(0, hull - Math.max(0, this.hull)) + (this.lives < lives ? Math.max(0, this.hull > 0 ? 0 : 0) : 0);
    if (this.shieldHits < sh) { R.shieldHits++; R.hits++; }
    else if (lost > 0) {
      R.hits++; R.dmg += lost; events.push([this.runTime, lost]);
      R.bySource[src] = (R.bySource[src] ?? 0) + lost;
      const sg = segName(this); R.bySeg[sg] = (R.bySeg[sg] ?? 0) + lost;
      if (cur) { cur.dmg += lost; cur.hits++; }
      if (!dot && trappedRecent > 0) R.unavoidable++;
    }
    lastSrc = src;
    return r;
  };
  const spawn0 = Object.getPrototypeOf(g).spawn, kill0 = Object.getPrototypeOf(g).kill;
  g.spawn = function (...a: Any[]) { R.spawned++; return spawn0.apply(this, a); };
  g.kill = function (e: Any, scored: boolean) { if (scored) R.kills++; return kill0.call(this, e, scored); };

  const queue: Any[] = [];
  const startLives = g.lives;
  let extra = 0;
  let planned = { x: 0, y: 0 }, trappedRecent = 0, cur: Any = null, curBoss: Any = null, tun: Any = null, prevCoins = 0, lives = g.lives, frame = 0;
  const input: Any = {
    move: () => planned, fire: () => false, fire2: () => !!(g.boss || g.enemies.length), down: () => false, hit: () => false, endFrame: () => {},
  };
  const dt = 1 / 60;
  while (!g.done && !g.over) {
    frame++;
    // Shopping: once a second, outside tunnels.
    if (frame % 60 === 0 && !g.tunnel) {
      if (g.hull < g.maxHull * 0.4) shopStep(g, "SHIP/REPAIR");
      for (let k = 0; k < 4 && oi < order.length; k++) { const r = shopStep(g, order[oi]); if (r === "wait") break; oi++; R.buys++; }
    }
    prevCoins = g.coins;
    // Decide (on what it saw a few frames ago: reaction time).
    if (g.tunnel) {
      const tm = tunnelMove(g.tunnel, P);
      queue.push({ x: tm.x, y: 0, tight: tm.tight });
    } else {
      const fm = flightMove(g, P);
      trappedRecent = fm.trapped ? 24 : Math.max(0, trappedRecent - 1);
      let mx = fm.x, my = fm.y;
      if (g.revT > 0 && g.revT < 2.5) { mx = -mx; my = -my; }  // reversed controls: caught on after a moment
      queue.push({ x: mx, y: my });
    }
    while (queue.length > (g.tunnel ? 3 : P.delay)) queue.shift();
    planned = queue[0];
    const inTunnel = !!g.tunnel, weapon0 = g.weapon;
    if (inTunnel && !tun) tun = { t0: g.runTime, tight: 0, n: 0 };
    if (tun && inTunnel) { tun.tight += planned.tight ?? 0; tun.n++; }
    g.update(dt, input);
    // Coins earned (spending happens only in the shop, above).
    if (g.coins > prevCoins) R.coins += g.coins - prevCoins;
    // Time per part of the run.
    if (inTunnel) R.tunnelTime += dt; else if (g.boss || cur) R.bossTime += dt; else R.waveTime += dt;
    if (tun && !g.tunnel) { R.tunnels.push({ t: g.runTime - tun.t0, crashed: g.lives < lives, tight: tun.tight / Math.max(1, tun.n) }); tun = null; }
    // Deaths.
    if (g.lives < lives) {
      const seg = inTunnel ? "tunnel" : cur ? (cur.phase === 2 ? "boss p2" : "boss p1") : "waves";
      R.deaths.push({ seg, t: Math.round(g.runTime), src: inTunnel ? "tunnel walls" : lastSrc });
      if (inTunnel) { R.bySource["tunnel walls"] = (R.bySource["tunnel walls"] ?? 0) + 100; R.bySeg.tunnel = (R.bySeg.tunnel ?? 0) + 100; }
      if (cur) cur.deaths++;
    }
    // Keep going after the last life (so the whole level is measured); whether it would have been finished is worked out at the end.
    // (Past the real game over, a death no longer costs a weapon level: no death spiral in the extra time.)
    if (g.lives < lives && R.deaths.length > startLives + (g.bought?.life ?? 0)) g.weapon = weapon0;
    if (g.lives < 2) { g.lives += 5; extra += 5; }
    lives = g.lives;
    // Boss fights.
    if (g.boss && g.boss !== curBoss) {
      curBoss = g.boss;
      cur = { kind: g.boss.kind, phase: g.boss.phase, t0: g.runTime, hp: Math.round(g.boss.parts.reduce((a: number, p: Any) => a + p.maxHp, 0)),
        fp: Math.round(g.firepower(true)), coins: R.coins, dmg: 0, hits: 0, deaths: 0, killed: false, time: 0 };
      R.bosses.push(cur);
    }
    if (cur && g.boss !== curBoss) { cur.time = g.runTime - cur.t0; cur.killed = curBoss.parts.every((p: Any) => !p.alive); cur = null; curBoss = null; }
    if (g.runTime > 30 * 60) { R.timeout = true; break; }
    if (process.env.TRACE && g.boss && frame % 120 === 0) console.error(Math.round(g.runTime), "ship", Math.round(g.sx), Math.round(g.sy), "boss", Math.round(g.boss.x), Math.round(g.boss.y), "st", g.boss.stage, g.boss.parts.map((p: Any) => (p.alive ? (p.stage === g.boss.stage ? "O" : "s") : "-") + Math.round(p.ox) + "," + Math.round(p.oy) + ":" + Math.round(p.hp)).join(" "), "att", g.boss.attack?.kind);
  }
  if (cur) { cur.time = g.runTime - cur.t0; cur.killed = false; }
  R.over = g.over; R.time = g.runTime;
  R.lives = startLives + (g.bought?.life ?? 0);
  R.reachedEnd = g.done;
  R.done = g.done && R.deaths.length < R.lives;
  // The worst 10 seconds.
  for (let i = 0, j = 0, sum = 0; j < events.length; j++) { sum += events[j][1]; while (events[j][0] - events[i][0] > 10) sum -= events[i++][1]; R.worst10 = Math.max(R.worst10, sum); }
  for (const k of Object.keys(R.bySource)) R.bySource[k] = Math.round(R.bySource[k]);
  for (const k of Object.keys(R.bySeg)) R.bySeg[k] = Math.round(R.bySeg[k]);
  R.dmg = Math.round(R.dmg); R.worst10 = Math.round(R.worst10);
  for (const t of R.tunnels) { t.t = Math.round(t.t * 10) / 10; t.tight = Math.round(t.tight * 100) / 100; }
  for (const b of R.bosses) { b.time = Math.round(b.time * 10) / 10; b.dmg = Math.round(b.dmg); }
  g.dispose?.();
  return R;
}

// As a worker: jobs as JSON on the command line, one result line each.
const jobs: Job[] = JSON.parse(process.argv[2] ?? "[]");
for (const j of jobs) {
  const t = Date.now();
  let r: Any;
  try { r = runOne(j); } catch (e) { r = { ...j, error: String((e as Error).stack ?? e).slice(0, 600) }; }
  r.ms = Date.now() - t;
  process.stdout.write(JSON.stringify(r) + "\n");
}
