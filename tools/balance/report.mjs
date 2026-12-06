// Turns out/results.jsonl into the balance report (docs/balance-report.html): per level and difficulty a
// 1-10 score for killing the enemies, damage taken, the boss fights and the tunnels (lower = easier),
// times, deaths and where, damage by source, worst 10 seconds, coins and firepower at each boss.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const runs = readFileSync(path.join(here, "out", "results.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const errors = runs.filter((r) => r.error);
const ok = runs.filter((r) => !r.error);
const SK = ["Easy", "Normal", "Hard"];
const ORDER_NAME = { pulse: "Pulse gun focus", chain: "Chain laser focus", laser: "Laser focus", lava: "Lava + missiles", defence: "Defence (shield regen, armour, repair)" };

// --- Scales: the raw value that scores 1 and the one that scores 10 (straight line between, clamped) ---
export const SCALE = {
  miss: [0.40, 0.95],        // share of enemies that got away (not destroyed)
  dmgMin: [20, 350],         // hull damage per minute of play (tunnels left out)
  bossDmgMin: [20, 400],     // hull damage per minute in boss fights
  bossTime: [30, 480],       // seconds per boss fight
  bossFail: [0, 0.5],        // share of boss fights not won
  crash: [0, 0.3],           // share of tunnels crashed
  tight: [0.35, 0.45],        // how much of the tube the obstacles block, on average
};
const sc = (v, [lo, hi]) => Math.max(1, Math.min(10, 1 + (9 * (v - lo)) / (hi - lo)));
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const r1 = (v) => Math.round(v * 10) / 10;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const pct = (v) => `${Math.round(v * 100)}%`;

const groups = new Map();
for (const r of ok) { const k = `${r.level}|${r.skill}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
const levelOrder = [...new Set(ok.map((r) => r.level))];

function stats(rs) {
  const play = (r) => Math.max(0.1, (r.time - r.tunnelTime) / 60);
  const bosses = rs.flatMap((r) => r.bosses);
  const tunnels = rs.flatMap((r) => r.tunnels);
  const deaths = rs.flatMap((r) => r.deaths);
  const S = {
    n: rs.length, done: rs.filter((r) => r.done).length,
    miss: 1 - avg(rs.map((r) => r.kills / Math.max(1, r.spawned))),
    dmgMin: avg(rs.map((r) => r.dmg / play(r))),
    bossDmgMin: avg(bosses.map((b) => b.dmg / Math.max(0.2, b.time / 60))),
    bossTime: avg(bosses.map((b) => b.time)),
    bossFail: bosses.length ? bosses.filter((b) => !b.killed).length / bosses.length : 0,
    crash: tunnels.length ? tunnels.filter((t) => t.crashed).length / tunnels.length : 0,
    tight: avg(tunnels.map((t) => t.tight)),
    time: rs.map((r) => r.time), tunnelTime: avg(rs.map((r) => r.tunnelTime)), bossTimeTotal: avg(rs.map((r) => r.bossTime)),
    deaths: avg(rs.map((r) => r.deaths.length)), lives: avg(rs.map((r) => r.lives ?? 0)), deathWhere: {}, deathSrc: {},
    worst10: rs.map((r) => r.worst10), unavoidable: avg(rs.map((r) => r.unavoidable)), hits: avg(rs.map((r) => r.hits)),
    coins: avg(rs.map((r) => r.coins)), dmg: rs.map((r) => r.dmg),
    src: {}, bosses, tunnels, rs,
  };
  for (const d of deaths) { S.deathWhere[d.seg] = (S.deathWhere[d.seg] ?? 0) + 1 / rs.length; S.deathSrc[d.src] = (S.deathSrc[d.src] ?? 0) + 1 / rs.length; }
  let tot = 0; for (const r of rs) for (const [k, v] of Object.entries(r.bySource)) { S.src[k] = (S.src[k] ?? 0) + v; tot += v; }
  for (const k of Object.keys(S.src)) S.src[k] /= Math.max(1, tot);
  S.kill = sc(S.miss, SCALE.miss);
  S.damage = sc(S.dmgMin, SCALE.dmgMin);
  S.boss = bosses.length ? 0.4 * sc(S.bossDmgMin, SCALE.bossDmgMin) + 0.3 * sc(S.bossTime, SCALE.bossTime) + 0.3 * sc(S.bossFail, SCALE.bossFail) : 0;
  S.tunnel = tunnels.length ? 0.7 * sc(S.crash, SCALE.crash) + 0.3 * sc(S.tight, SCALE.tight) : 0;
  return S;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const chip = (v) => { const c = v <= 3 ? "#2fbf71" : v <= 5.5 ? "#c9b52a" : v <= 7.5 ? "#e8873a" : "#e5484d"; return `<span class="chip" style="background:${c}">${Math.round(v)}</span>`; };
const spread = (a, f) => `${f(avg(a))} <small>(${f(Math.min(...a))}–${f(Math.max(...a))})</small>`;
const where = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${r1(v)}`).join(", ") || "—";

let rows = "", details = "";
const summary = [];
for (const id of levelOrder) {
  const name = ok.find((r) => r.level === id).name.replace(/^\d+\s+/, ""), group = ok.find((r) => r.level === id).group;
  let det = "";
  for (let s = 0; s < 3; s++) {
    const rs = groups.get(`${id}|${s}`); if (!rs) continue;
    const S = stats(rs);
    summary.push({ id, name, group, skill: s, S });
    const byOrder = Object.keys(ORDER_NAME).map((o) => [o, rs.filter((r) => r.order === o)]).filter(([, a]) => a.length);
    const best = byOrder.map(([o, a]) => [o, avg(a.map((r) => r.deaths.length * 100 + r.dmg)) - a.filter((r) => r.done).length * 500]).sort((a, b) => a[1] - b[1])[0]?.[0];
    rows += `<tr class="${s === 0 ? "first" : ""}"><td>${s === 0 ? `<b>${esc(name)}</b><br><small>${esc(group)} · ${esc(id)}</small>` : ""}</td><td>${SK[s]}</td>
      <td>${S.done}/${S.n}</td><td>${chip(S.kill)} <small>${pct(S.miss)} got away</small></td><td>${chip(S.damage)} <small>${Math.round(S.dmgMin)}/min</small></td>
      <td>${S.bosses.length ? chip(S.boss) : "—"} <small>${S.bosses.length ? `${Math.round(S.bossTime)} s, ${pct(1 - S.bossFail)} won` : ""}</small></td>
      <td>${S.tunnels.length ? chip(S.tunnel) : "—"} <small>${S.tunnels.length ? `${pct(S.crash)} crash` : ""}</small></td>
      <td>${spread(S.time, mmss)}</td><td>${mmss(S.tunnelTime)}</td><td>${mmss(S.bossTimeTotal)}</td>
      <td>${r1(S.deaths)} <small>of ${r1(S.lives)} · ${esc(where(S.deathWhere))}</small></td><td>${spread(S.worst10, Math.round)}</td><td>${r1(S.unavoidable)} <small>of ${Math.round(S.hits)}</small></td>
      <td><small>${esc(ORDER_NAME[best] ?? "")}</small></td></tr>`;
    // Details: boss by boss, damage by source, shopping orders.
    const bossIdx = Math.max(...rs.map((r) => r.bosses.length));
    let bt = "";
    for (let i = 0; i < bossIdx; i++) {
      const bs = rs.map((r) => r.bosses[i]).filter(Boolean);
      if (!bs.length) continue;
      bt += `<tr><td>${i + 1}. ${esc(bs[0].kind)}${bs[0].kind.startsWith("cb") ? ` phase ${bs[0].phase}` : ""}</td><td>${bs.length}/${rs.length}</td><td>${pct(bs.filter((b) => b.killed).length / bs.length)}</td>
        <td>${spread(bs.map((b) => b.time), Math.round)} s</td><td>${spread(bs.map((b) => b.dmg), Math.round)}</td><td>${r1(avg(bs.map((b) => b.deaths)))}</td>
        <td>${Math.round(avg(bs.map((b) => b.hp)))}</td><td>${Math.round(avg(bs.map((b) => b.fp)))}</td><td>${Math.round(avg(bs.map((b) => b.hp / Math.max(1, b.fp))))} s</td><td>${Math.round(avg(bs.map((b) => b.coins)))}</td></tr>`;
    }
    const ot = byOrder.map(([o, a]) => `<tr><td>${esc(ORDER_NAME[o])}</td><td>${a.filter((r) => r.done).length}/${a.length}</td><td>${Math.round(avg(a.map((r) => r.dmg)))}</td><td>${r1(avg(a.map((r) => r.deaths.length)))}</td>
      <td>${pct(avg(a.map((r) => r.kills / Math.max(1, r.spawned))))}</td><td>${mmss(avg(a.map((r) => r.time)))}</td><td>${Math.round(avg(a.map((r) => r.bossTime)))} s</td></tr>`).join("");
    det += `<h4>${SK[s]}</h4>
      <p>Damage by source: ${Object.entries(S.src).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} ${pct(v)}`).join(" · ") || "none"}.
      Lives lost per run: ${r1(S.deaths)} (${esc(where(S.deathWhere))}; caused by ${esc(where(S.deathSrc))}). Hull damage per run: ${spread(S.dmg, Math.round)}. Coins earned: ${Math.round(S.coins)}.
      Tunnels: ${S.tunnels.length ? `${pct(S.crash)} crashed, ${pct(S.tight)} of the tube blocked on average, ${r1(avg(S.tunnels.map((t) => t.t)))} s each` : "none"}.</p>
      <table class="sub"><tr><th>Boss</th><th>Reached</th><th>Won</th><th>Fight time</th><th>Damage taken</th><th>Lives lost</th><th>Boss HP</th><th>Your DPS</th><th>HP ÷ DPS</th><th>Coins by then</th></tr>${bt}</table>
      <table class="sub"><tr><th>Shopping order</th><th>Finished</th><th>Damage</th><th>Lives lost</th><th>Enemies killed</th><th>Total time</th><th>Boss time</th></tr>${ot}</table>`;
  }
  details += `<details><summary>${esc(name)} <small>(${esc(group)})</small></summary>${det}</details>`;
}

// Group averages, for the overview.
const groupAvg = {};
for (const x of summary) { const k = `${x.group}|${x.skill}`; (groupAvg[k] ??= []).push(x.S); }
let ga = "";
for (const [k, Ss] of Object.entries(groupAvg)) {
  const [g, s] = k.split("|");
  ga += `<tr><td>${esc(g)}</td><td>${SK[s]}</td><td>${pct(avg(Ss.map((S) => S.done / S.n)))}</td><td>${chip(avg(Ss.map((S) => S.kill)))}</td><td>${chip(avg(Ss.map((S) => S.damage)))}</td><td>${chip(avg(Ss.filter((S) => S.bosses.length).map((S) => S.boss)))}</td><td>${chip(avg(Ss.filter((S) => S.tunnels.length).map((S) => S.tunnel)))}</td>
    <td>${mmss(avg(Ss.map((S) => avg(S.time))))}</td><td>${r1(avg(Ss.map((S) => S.deaths)))}</td></tr>`;
}
const notes = readFileSync(path.join(here, "notes.html"), "utf8");
// Before / after: the previous batch's summary, if kept (out/summary-before.json).
let compare = "";
const beforeFile = path.join(here, "out", "summary-before.json");
if (existsSync(beforeFile)) {
  const before = JSON.parse(readFileSync(beforeFile, "utf8")), key = (x) => `${x.id}|${x.skill}`, B = new Map(before.map((x) => [key(x), x]));
  const arrow = (b, a2, lowerBetter = true) => { const d = a2 - b; if (Math.abs(d) < 0.05) return `${r1(a2)}`; const good = lowerBetter ? d < 0 : d > 0; return `<span style="color:${good ? "#2fbf71" : "#e5484d"}">${r1(b)} → ${r1(a2)}</span>`; };
  const rowsOf = (pick) => summary.filter(pick).map((x) => { const S = x.S, b = B.get(key(x)); if (!b) return "";
    return `<tr><td>${esc(x.name)}</td><td>${SK[x.skill]}</td><td>${arrow(b.done, S.done, false)}/10</td><td>${arrow(b.kill, S.kill)}</td><td>${arrow(b.damage, S.damage)}</td><td>${arrow(b.boss, S.boss)}</td>
      <td>${arrow(b.bossFail, S.bossFail * 100)}%</td><td>${arrow(b.deaths, S.deaths)}</td><td>${arrow(b.time / 60, avg(S.time) / 60)} min</td></tr>`; }).join("");
  const grp = {};
  for (const x of summary) { const b = B.get(key(x)); if (!b) continue; const k = `${x.group}|${x.skill}`; (grp[k] ??= []).push([b, x.S]); }
  const gr = Object.entries(grp).map(([k, v]) => { const [g, sk] = k.split("|"), m = (f) => avg(v.map(f));
    return `<tr><td>${esc(g)}</td><td>${SK[sk]}</td><td>${arrow(m(([b]) => b.done), m(([, S]) => S.done), false)}/10</td><td>${arrow(m(([b]) => b.kill), m(([, S]) => S.kill))}</td><td>${arrow(m(([b]) => b.damage), m(([, S]) => S.damage))}</td>
      <td>${arrow(m(([b]) => b.boss), m(([, S]) => S.boss))}</td><td>${arrow(m(([b]) => b.bossFail), m(([, S]) => S.bossFail * 100))}%</td><td>${arrow(m(([b]) => b.deaths), m(([, S]) => S.deaths))}</td><td>${arrow(m(([b]) => b.time / 60), m(([, S]) => avg(S.time) / 60))} min</td></tr>`; }).join("");
  const head = "<tr><th></th><th>Difficulty</th><th>Finished</th><th>Killing enemies</th><th>Damage taken</th><th>Boss fight</th><th>Boss fights not won</th><th>Lives lost</th><th>Total time</th></tr>";
  compare = `<h2>Before → after the fixes</h2><p>Green = easier than the previous batch, red = harder.</p>
    <h4>By group</h4><table>${head}${gr}</table>
    <h4>Jackpot Runner</h4><table>${head}${rowsOf((x) => x.id === "bw23")}</table>
    <h4>Every level on Hard</h4><div class="wrap"><table>${head}${rowsOf((x) => x.skill === 2)}</table></div>`;
}
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>NEON balance report</title><style>
body{font:14px/1.45 system-ui,sans-serif;background:#0b0d17;color:#dfe6f3;margin:24px}h1,h2{color:#7fe8ff}h4{margin:14px 0 4px;color:#ffd27a}
table{border-collapse:collapse;margin:8px 0 16px}td,th{border-bottom:1px solid #24283a;padding:5px 8px;text-align:left;vertical-align:top}th{color:#9fb0cc;font-weight:600;position:sticky;top:0;background:#0b0d17}
tr.first td{border-top:2px solid #3a4060}small{color:#8b95ab}.chip{display:inline-block;min-width:22px;text-align:center;border-radius:4px;color:#000;font-weight:700;padding:0 4px}
details{margin:4px 0;padding:6px 10px;background:#11152a;border-radius:6px}summary{cursor:pointer;font-weight:600}table.sub td,table.sub th{font-size:12.5px}.wrap{overflow-x:auto}
</style></head><body><h1>NEON — balance report</h1>
<p>${ok.length} autopilot runs: ${levelOrder.length} levels × Easy / Normal / Hard × 10 runs (5 shopping orders × 2 autopilot temperaments)${errors.length ? `, ${errors.length} runs failed with errors` : ""}.
Scores are 1–10, <b>lower = easier</b>: ${chip(2)} easy ${chip(5)} medium ${chip(7)} hard ${chip(9)} very hard.</p>
${notes}
${compare}
<h2>By group</h2><table><tr><th>Group</th><th>Difficulty</th><th>Finished</th><th>Killing enemies</th><th>Damage taken</th><th>Boss fights</th><th>Tunnels</th><th>Total time</th><th>Lives lost</th></tr>${ga}</table>
<h2>Every level</h2><div class="wrap"><table><tr><th>Level</th><th>Difficulty</th><th>Finished</th><th>Killing enemies</th><th>Damage taken</th><th>Boss fight</th><th>Tunnels</th><th>Total time <small>(best–worst)</small></th><th>Tunnel time</th><th>Boss time</th><th>Lives lost / run <small>where</small></th><th>Worst 10 s <small>(hull)</small></th><th>No-way-out hits</th><th>Best shopping order</th></tr>${rows}</table></div>
<h2>Details per level</h2>${details}
<h2>How it was measured</h2>
<ul><li><b>Killing enemies</b>: share of enemies that got away (not destroyed). 1 = ${pct(SCALE.miss[0])} or fewer escape, 10 = ${pct(SCALE.miss[1])} or more.</li>
<li><b>Damage taken</b>: hull damage per minute of play outside tunnels (a life is 100 hull). 1 = ${SCALE.dmgMin[0]}/min, 10 = ${SCALE.dmgMin[1]}/min.</li>
<li><b>Boss fight</b>: 40% damage per minute in the fight (${SCALE.bossDmgMin.join("–")}), 30% fight length (${SCALE.bossTime.join("–")} s), 30% fights not won (${SCALE.bossFail.map(pct).join("–")}).</li>
<li><b>Tunnels</b>: 70% crash rate (${SCALE.crash.map(pct).join("–")}), 30% how much of the tube the obstacles block (${SCALE.tight.map(pct).join("–")}).</li>
<li><b>No-way-out hits</b>: hits taken when, in the moment before, every move the autopilot could make was predicted to be hit.</li>
<li><b>HP ÷ DPS</b>: the boss's health over your firepower against one target when it appears — the shortest fight possible if every shot hit.</li>
<li><b>Worst 10 s</b>: the most hull damage taken in any 10 seconds.</li></ul>
<p>Shopping orders: ${Object.values(ORDER_NAME).map(esc).join("; ")}. Every order also buys a hull repair when the hull is below 40%.</p>
</body></html>`;
const outFile = path.join(here, "..", "..", "docs", "balance-report.html");
writeFileSync(outFile, html);
writeFileSync(path.join(here, "out", "summary.json"), JSON.stringify(summary.map(({ id, name, group, skill, S }) => ({ id, name, group, skill, done: S.done, n: S.n, kill: r1(S.kill), damage: r1(S.damage), boss: r1(S.boss), tunnel: r1(S.tunnel),
  miss: r1(S.miss * 100), dmgMin: Math.round(S.dmgMin), bossDmgMin: Math.round(S.bossDmgMin), bossTime: Math.round(S.bossTime), bossFail: r1(S.bossFail * 100), crash: r1(S.crash * 100), tight: r1(S.tight * 100),
  time: Math.round(avg(S.time)), tunnelTime: Math.round(S.tunnelTime), bossTimeTotal: Math.round(S.bossTimeTotal), deaths: r1(S.deaths), deathWhere: S.deathWhere, src: S.src, worst10: Math.round(avg(S.worst10)), unavoidable: r1(S.unavoidable), coins: Math.round(S.coins) })), null, 1));
console.log("report:", outFile, "runs", ok.length, "errors", errors.length);
if (errors.length) console.log(errors.slice(0, 3).map((e) => e.error).join("\n---\n"));
