// Runs the balance batch: every level (not the daily one) on Easy, Normal and Hard, 10 runs each
// (5 shopping orders x 2 autopilot temperaments), spread over the CPU cores. Writes out/results.jsonl.
//   node tools/balance/build.mjs && node tools/balance/run.mjs [levels e.g. 0-33] [runsPerOrder]
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { cpus } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [a, b] = (process.argv[2] ?? "0-33").split("-").map(Number);
const per = Number(process.argv[3] ?? 2);
const ORDERS = ["pulse", "chain", "laser", "lava", "defence"];
const jobs = [];
for (let level = a; level <= (b ?? a); level++) for (let skill = 0; skill < 3; skill++) for (const order of ORDERS) for (let r = 0; r < per; r++) jobs.push({ level, skill, order, run: r });
const workers = Math.max(1, cpus().length - 1), batches = Array.from({ length: workers }, () => []);
jobs.forEach((j, i) => batches[i % workers].push(j));
const out = createWriteStream(path.join(here, "out", "results.jsonl"));
let done = 0;
const t0 = Date.now();
await Promise.all(batches.filter((x) => x.length).map((batch) => new Promise((res) => {
  const p = spawn(process.execPath, [path.join(here, "out", "sim.mjs"), JSON.stringify(batch)]);
  let buf = "";
  p.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      out.write(buf.slice(0, i + 1)); buf = buf.slice(i + 1); done++;
      if (done % 25 === 0) console.log(`${done}/${jobs.length}  ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  });
  p.stderr.on("data", (d) => process.stderr.write(d));
  p.on("close", res);
})));
out.end();
console.log(`all ${done} runs in ${Math.round((Date.now() - t0) / 1000)} s`);
