// What the autopilots buy, and how (shared by sim.ts and bossfight.ts).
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
export function shopStep(g: Any, step: string): "done" | "wait" {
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

