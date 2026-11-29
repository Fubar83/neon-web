// Saved data (best scores, daily streaks, settings), signed so it can't simply be edited or copied.
//
// Each saved value carries a signature: an HMAC-SHA256 of the value and its own name, made with a key that
// is created on this device the first time the game runs. The key is a non-extractable WebCrypto key kept
// in IndexedDB: the browser uses it, but nothing (not even the game) can read it out. So
//  - editing a value in the browser's storage breaks its signature, and the game ignores it;
//  - copying the saved data to another computer doesn't work there: that computer has its own key (the
//    per-device key is the "salt");
//  - a value can't be moved to another name (one level's best score onto another): the name is signed too.
// Saved data from before signing is taken over once and signed. Where the browser offers no WebCrypto or
// IndexedDB (some private modes), values are saved unsigned.
// This keeps honest players honest; it can't stop someone running their own code in the page - that would
// need a server.
const PREFIX = "neon.", SEP = "~";
let key: CryptoKey | null = null;
const cache = new Map<string, string>();
/** The newest write per name (an older one finishing its signature late mustn't win). */
const version = new Map<string, number>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("neon-store", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("keys");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function dbGet<T>(db: IDBDatabase, k: string): Promise<T | undefined> {
  return new Promise((res, rej) => { const q = db.transaction("keys").objectStore("keys").get(k); q.onsuccess = () => res(q.result as T); q.onerror = () => rej(q.error); });
}
function dbPut(db: IDBDatabase, k: string, v: unknown): Promise<void> {
  return new Promise((res, rej) => { const t = db.transaction("keys", "readwrite"); t.objectStore("keys").put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

async function signature(name: string, value: string): Promise<string> {
  const data = new TextEncoder().encode(name + "\u0000" + value);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key!, data));
  let s = ""; for (const b of mac) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Load this device's key (making it the first time), then read and check everything saved. Call (and
 *  wait for) this before using getItem. */
export async function initStore() {
  let migrated = true;
  try {
    const db = await timeout(openDb(), 2000);
    key = (await dbGet<CryptoKey>(db, "hmac")) ?? null;
    migrated = !!(await dbGet<boolean>(db, "migrated"));
    if (!key) {
      key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
      await dbPut(db, "hmac", key);
    }
    if (!migrated) await dbPut(db, "migrated", true);
  } catch { key = null; }
  let names: string[] = [];
  try { names = Object.keys(localStorage).filter((n) => n.startsWith(PREFIX)); } catch { return; }
  for (const name of names) {
    const raw = localStorage.getItem(name) ?? "", i = raw.lastIndexOf(SEP);
    if (!key) { cache.set(name, i >= 0 ? raw.slice(0, i) : raw); continue; }
    if (i >= 0 && (await signature(name, raw.slice(0, i))) === raw.slice(i + 1)) { cache.set(name, raw.slice(0, i)); continue; }
    // Saved before signing (no signature at all): taken over once, on the first run with signing. A value
    // signed elsewhere (copied from another computer) never is.
    if (!migrated && i < 0) { cache.set(name, raw); setItem(name, raw); continue; }
    localStorage.removeItem(name);  // edited, or copied from elsewhere: not accepted
  }
}

export function getItem(name: string): string | null { return cache.get(name) ?? null; }

export function setItem(name: string, value: string) {
  cache.set(name, value);
  const v = (version.get(name) ?? 0) + 1;
  version.set(name, v);
  const write = (s: string) => { try { localStorage.setItem(name, s); } catch { /* not saved (private mode, full) */ } };
  if (!key) { write(value); return; }
  signature(name, value).then((sig) => { if (version.get(name) === v) write(value + SEP + sig); }).catch(() => {});
}
