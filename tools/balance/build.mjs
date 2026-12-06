// Bundles the simulator for Node (the concept docs are read as text, like Vite's ?raw).
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [path.join(here, "sim.ts"), path.join(here, "bossfight.ts")], bundle: true, platform: "node", format: "esm", outdir: path.join(here, "out"), outExtension: { ".js": ".mjs" }, logLevel: "warning",
  plugins: [{ name: "raw", setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\?raw$/, "")), namespace: "raw" }));
    b.onLoad({ filter: /.*/, namespace: "raw" }, (a) => ({ contents: readFileSync(a.path, "utf8"), loader: "text" }));
  } }],
});
