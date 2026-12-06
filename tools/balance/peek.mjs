// Prints a short line per run from sim output (stdin).
import readline from "node:readline";
readline.createInterface({ input: process.stdin }).on("line", (l) => {
  const r = JSON.parse(l);
  if (r.error) { console.log("ERROR", r.level, r.error); return; }
  console.log(r.level, ["E", "N", "H"][r.skill], r.order, r.done ? "DONE" : "OVER", "t", Math.round(r.time), "dmg", r.dmg, "deaths", r.deaths.map((d) => d.seg + ":" + d.src).join(","), "kills", r.kills + "/" + r.spawned, JSON.stringify(r.bySource),
    "|", r.bosses.map((b) => b.kind + "p" + b.phase + " " + b.time + "s hp" + b.hp + " fp" + b.fp + " dmg" + b.dmg + (b.killed ? " K" : " x")).join(" | "), r.ms + "ms");
});
