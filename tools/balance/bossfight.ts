// One boss fight on its own, flown by a "best case" autopilot: no reaction delay, no aiming noise, it
// sees every shot exactly, and it plans two moves ahead (where to go now, then where next) over 0.7 s.
// Every hit is put down to what fired it (the attack under way, the open part's pot shots between
// attacks, the minions, the poison areas). A hit is "no way out" when every plan it tried was hit.
//   node tools/balance/out/bossfight.mjs <level id> <skill 0-2> <phase 1|2> <runs> [shopping order] [buys]
import { seedRandom } from "./stubs";
import { Game, LEVELS, forSkill, HALF_W, HALF_H } from "../../src/game";
import { ORDERS, shopStep } from "./shopping";

type Any = any;
const [id = "bw01", skillS = "0", phaseS = "1", runsS = "4", orderName = "pulse", buysS = "6"] = process.argv.slice(2);
const skill = +skillS, phase = +phaseS, runs = +runsS, buys = +buysS;
const li = LEVELS.findIndex((l) => l.id === id);

// Moves: stop, 16 directions at full speed, 8 at half.
const DIRS: [number, number][] = [[0, 0]];
for (let a = 0; a < 16; a++) DIRS.push([Math.cos((a / 16) * Math.PI * 2), Math.sin((a / 16) * Math.PI * 2)]);
for (let a = 0; a < 8; a++) DIRS.push([0.5 * Math.cos((a / 8) * Math.PI * 2 + 0.2), 0.5 * Math.sin((a / 8) * Math.PI * 2 + 0.2)]);
/** Second moves: stop and 8 directions (enough to tell an escape from a trap). */
const DIRS2 = DIRS.slice(0, 17).filter((_, i) => i % 2 === 1 || i === 0);
const STEP = 1 / 30, FIRST = 0.2, HORIZON = 0.7;

function plan(g: Any, b: Any, tx: number, ty: number) {
  const speed = 760 * (g.speedMul ?? 1) * (g.slowT > 0 ? 0.5 : 1), hitR = g.hitR ?? 16;
  const pen = b?.def?.surround ? { x: b.x, y: b.y } : null;
  // Shots near enough to matter, moved forward in time (spin, gravity and stops included).
  const shots = (g.eshots as Any[]).filter((s) => s.dmg > 0 && s.life > 0 && Math.hypot(s.x - g.sx, s.y - g.sy) < 700);
  const N = Math.round(HORIZON / STEP), fut: Float32Array[] = [];
  for (const s of shots) {
    const a = new Float32Array(N * 2); let x = s.x, y = s.y, vx = s.vx, vy = s.vy, life = s.life, stop = s.stop;
    for (let k = 0; k < N; k++) {
      if (!s.held) for (let q = 0; q < 2; q++) { const dt = STEP / 2;
        if (s.spin) { const c = Math.cos(s.spin * dt), si = Math.sin(s.spin * dt), v0 = vx; vx = v0 * c - vy * si; vy = v0 * si + vy * c; }
        if (stop !== undefined) { stop -= dt; if (stop <= 0) { vx = vy = 0; stop = undefined; } }
        if (s.grav) vy -= s.grav * dt; x += vx * dt; y += vy * dt; life -= dt; }
      a[k * 2] = life > 0 ? x : 1e6; a[k * 2 + 1] = y;
    }
    fut.push(a);
  }
  const foes = (g.enemies as Any[]).filter((e) => e.dying <= 0 && !e.pr?.ghost).map((e) => ({ x: e.x, y: e.y, vx: e.pvx ?? 0, vy: e.pvy ?? 0, r: e.r }));
  const zones = (g.zones ?? []) as Any[], beams = [...(g.beams ?? []), ...(b?.beams ?? [])] as Any[];
  let best = DIRS[0], bc = 1e18, allHit = true;
  for (const d1 of DIRS) for (const d2 of DIRS2) {
    if (d2 !== DIRS[0] && d1 === DIRS[0] && d2[0] * d2[0] + d2[1] * d2[1] < 0.5) continue;
    let x = g.sx, y = g.sy, vx = g.vx ?? 0, vy = g.vy ?? 0, cost = 0, hitAt = -1;
    for (let k = 0; k < N; k++) {
      const t = (k + 1) * STEP, [mx, my] = t <= FIRST ? d1 : d2, a = 1 - Math.exp(-STEP / 0.07);
      vx += (mx * speed - vx) * a; vy += (my * speed - vy) * a;
      x = Math.max(-HALF_W + 50, Math.min(HALF_W - 50, x + vx * STEP)); y = Math.max(-HALF_H + 50, Math.min(HALF_H - 60, y + vy * STEP));
      if (pen) { const ex = x - pen.x, ey = y - pen.y, l = Math.hypot(ex, ey); if (l > 235) { x = pen.x + (ex / l) * 235; y = pen.y + (ey / l) * 235; } }
      const w = 1 / (1 + t * 2);
      for (let i = 0; i < fut.length; i++) {
        const dd = Math.hypot(fut[i][k * 2] - x, fut[i][k * 2 + 1] - y) - shots[i].r - hitR;
        if (dd < 2) { if (hitAt < 0) hitAt = t; cost += 5000 * w; } else if (dd < 30) cost += (30 - dd) * 4 * w;
      }
      for (const e of foes) { const dd = Math.hypot(e.x + e.vx * t - x, e.y + e.vy * t - y) - e.r - (g.ramR ?? 28); if (dd < 2) { if (hitAt < 0) hitAt = t; cost += 5000 * w; } else if (dd < 30) cost += (30 - dd) * 4 * w; }
      for (const bm of beams) {
        const ca = Math.cos(bm.ang), sa = Math.sin(bm.ang), px = x - bm.x, py = y - bm.y, along = px * ca + py * sa, perp = Math.abs(-px * sa + py * ca), dd = perp - bm.half - hitR;
        if (along > -20 && along < bm.len + 20) { if (dd < 2) { if (!bm.warn && hitAt < 0) hitAt = t; cost += (bm.warn ? 800 : 5000) * w; } else if (dd < 30) cost += (30 - dd) * 4 * w; }
      }
      for (const z of zones) { const dd = Math.hypot(z.x - x, z.y - y) - z.r - 10; if (dd < 0) cost += -dd * 3 * w; }
    }
    if (hitAt < 0 || hitAt > 0.35) allHit = false;
    cost += Math.abs(x - tx) * 0.6 + Math.abs(y - ty) * 0.3;
    if (cost < bc) { bc = cost; best = d1; }
  }
  return { x: best[0], y: best[1], trapped: allHit };
}

function fight(run: number) {
  seedRandom(li * 1000003 + skill * 7919 + run * 104729 + 17);
  const g: Any = new Game(forSkill(LEVELS[li], skill), skill);
  // Kit: the first few buys of a shopping order, paid for.
  g.coins = 1e6; const order = ORDERS[orderName]; for (let i = 0; i < Math.min(buys, order.length); i++) shopStep(g, order[i]); g.coins = 0;
  // Straight to the boss: no waves, tunnels behind us.
  const at = g.level.bosses.find((x: Any) => (x.phase ?? 1) === phase) ?? g.level.bosses[0];
  g.bossIndex = g.level.bosses.indexOf(at); g.tunnelIndex = g.level.tunnels.length; g.dist = at.at - 1; g.nextWave = 1e12;
  const born = new WeakMap<object, [number, number, number]>(), tags = new WeakMap<object, string>(), last = new WeakMap<object, [number, number]>();
  const R = { hits: 0, noWayOut: 0, by: {} as Record<string, number>, trappedBy: {} as Record<string, number>, time: 0, killed: false, hp: 0, fp: 0, attackTime: {} as Record<string, number> };
  let trapped = 0, cur = "pot shots";
  const hurt0 = Object.getPrototypeOf(g).hurt;
  g.hurt = function (dmg: number, dot = false) {
    const before = this.hull + this.shieldHits * 1000, inv = this.invuln;
    hurt0.call(this, dmg, dot);
    if (dot || this.hull + this.shieldHits * 1000 >= before || inv > 0) return;
    let what = "?", bd = 1e9, hitShot: Any = null;
    for (const s of this.eshots) { const d = Math.hypot(s.x - this.sx, s.y - this.sy) - s.r; if (d < bd) { bd = d; what = tags.get(s) ?? "?"; hitShot = s; } }
    if (bd > 30) { const st = new Error().stack ?? ""; what = /updateEnemies/.test(st) ? "ramming minions" : /updateZones/.test(st) ? "poison area" : /updateBeams/.test(st) ? "lasers" : "boss body/other"; }
    if (process.env.TRACE && hitShot && born.has(hitShot)) { const [cx, cy, t] = born.get(hitShot)!; console.error(`hit by ${what} at ${Math.round(this.runTime)}s: shot ${(this.runTime - t).toFixed(2)}s old, ship ${Math.round(Math.hypot(this.sx - cx, this.sy - cy))}px from where it was aimed, attack now ${this.boss?.attack ? this.boss.attack.kind + "/" + this.boss.attack.phase : "none"}, ${trapped > 0 ? "NO WAY OUT" : "avoidable"}`); }
    if (process.env.TRACE && what === "lasers") console.error(`laser hit at ${Math.round(this.runTime)}s, attack ${this.boss?.attack ? this.boss.attack.kind + "/" + this.boss.attack.phase + " " + this.boss.attack.t.toFixed(2) : "none"}, beams ${this.beams.map((q: Any) => (q.warn ? "warn" : "live") + " life " + q.life.toFixed(2)).join("; ")}, ship ${Math.round(this.sx)},${Math.round(this.sy)} pen-centre dist ${Math.round(Math.hypot(this.sx - this.boss.x, this.sy - this.boss.y))}, ${trapped > 0 ? "NO WAY OUT" : "avoidable"}`);
    R.hits++; R.by[what] = (R.by[what] ?? 0) + 1;
    if (trapped > 0) { R.noWayOut++; R.trappedBy[what] = (R.trappedBy[what] ?? 0) + 1; }
  };
  const dotHurt0 = Object.getPrototypeOf(g).dotHurt;
  let dot = 0; g.dotHurt = function (d: number) { dot += d; return dotHurt0.call(this, d); };
  let mv = { x: 0, y: 0 }, started = false, t0 = 0;
  const input: Any = { move: () => mv, fire: () => false, fire2: () => !!g.boss, down: () => false, hit: () => false, endFrame: () => {} };
  for (let f = 0; f < 60 * 900; f++) {
    const b = g.boss;
    if (b && !started) { started = true; t0 = g.runTime; R.hp = Math.round(b.parts.reduce((a: number, p: Any) => a + p.maxHp, 0)); R.fp = Math.round(g.firepower(true)); }
    if (started && !g.boss) { R.killed = !b?.leaving; break; }
    if (g.over || g.done) break;
    for (const e of g.enemies) { const l = last.get(e); if (l) { e.pvx = (e.x - l[0]) * 60; e.pvy = (e.y - l[1]) * 60; } last.set(e, [e.x, e.y]); }
    if (b) {
      b.def = { surround: !!b.kind && [1, 3, 6].includes(+b.kind.slice(2)) && b.kind.startsWith("cb") };
      const open = b.parts.filter((q: Any) => q.alive && q.stage === b.stage).sort((p: Any, q: Any) => q.oy - p.oy)[0];
      // Aim: under the open part (for a ring boss, the top of the pen when it's up there).
      let tx = open ? b.x + open.ox : 0, ty = b.def.surround ? b.y - 120 : -300;
      // (STILL=coil: hold where it is during a coil - the rings close on where you were and stop short of it.)
      if (process.env.STILL && b.attack?.kind === process.env.STILL && b.attack.phase === "fire") { tx = g.sx; ty = g.sy; }
      const p = plan(g, b, Math.max(b.x - 200, Math.min(b.x + 200, tx)), ty);
      mv = p; trapped = p.trapped ? 30 : Math.max(0, trapped - 1);
      cur = b.attack?.phase === "fire" ? b.attack.kind : "pot shots";
      R.attackTime[cur] = (R.attackTime[cur] ?? 0) + 1 / 60;
    } else mv = { x: 0, y: -0.3 };
    const n0 = new Set(g.eshots);
    g.update(1 / 60, input);
    for (const s of g.eshots) if (!n0.has(s) && !tags.has(s)) {
      const fromFoe = (g.enemies as Any[]).some((e) => Math.hypot(e.x - s.x, e.y - s.y) < e.r + 30);
      born.set(s, [g.sx, g.sy, g.runTime]);
      tags.set(s, fromFoe && cur === "pot shots" ? "minion shots" : cur);
    }
    if (g.lives < 3) g.lives = 5;
  }
  R.time = Math.round(g.runTime - t0);
  (R as Any).poison = Math.round(dot);
  for (const k in R.attackTime) R.attackTime[k] = Math.round(R.attackTime[k]);
  return R;
}

for (let r = 0; r < runs; r++) console.log(JSON.stringify({ id, skill, phase, order: orderName, run: r, ...fight(r) }));
