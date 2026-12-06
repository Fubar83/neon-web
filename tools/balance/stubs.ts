// Just enough of a browser for the game logic to run in Node (no drawing, no sound, no keyboard).
const g = globalThis as unknown as Record<string, unknown>;
const noop = () => {};
g.window = { innerWidth: 1280, innerHeight: 720, addEventListener: noop, removeEventListener: noop, devicePixelRatio: 1 };
g.document = { addEventListener: noop, createElement: () => ({ getContext: () => null, style: {} }), hidden: false };
g.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
g.requestAnimationFrame = noop;

/** A seeded Math.random, so each run is repeatable (the run number sets the seed). */
let state = 1;
export function seedRandom(seed: number) { state = (seed >>> 0) || 1; }
Math.random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
