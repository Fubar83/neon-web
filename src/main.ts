// NEON in the browser: renderer + bloom, the level selector, the game loop, HUD, music and sound.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { setLineResolution } from "./neon";
import { NeonWorld, LOOK } from "./world";
import { initStore, getItem, setItem } from "./store";
import { activate, activeBonus, bonusOn, BONUS_NAME, canActivate, dayDone, dayNumber, markDone, streak, STREAK_NEEDED, weekday, WEEKDAY_BONUS, WEEKDAY_NAME, type DayBonus } from "./streak";
import { Game, LEVELS, dailyLevel, forSkill, HALF_H, HALF_W, UPGRADES, WEAPONS, type LevelDef } from "./game";
import { ADDONS, loadLoadout, saveLoadout, type Loadout } from "./loadout";
import { Panel } from "./panel";
import { hangarRows } from "./hangar";
import { shopRows } from "./shop";
import { Music, type MusicStyle, type MusicMode } from "./music";
import { initAudio, ctx, setRoom, sfx, musicBus } from "./audio";
import { Input } from "./util";
import { TouchControls } from "./touch";
import { enterFullscreen, fullscreenSupported, setupFullscreen } from "./fullscreen";
import { GALLERY, GALLERY_LEVEL, GALLERY_NOTE, type GalleryEntry } from "./gallery";
import { BOSS_PROTOS, LAB, PROTOS, weaponName } from "./lab";
import { setDemoWide, type DemoKind } from "./game";

// --- Renderer: a fixed 16:9 frame, letterboxed, looking straight down at the play field ---
const frame = document.getElementById("frame")!;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setClearColor(0x000000);
frame.prepend(renderer.domElement);
const scene = new THREE.Scene();
const FOV = 50;
const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 10, 8000);
camera.position.set(0, 0, HALF_H / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
camera.lookAt(0, 0, 0);
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.85, 0.32, 0.45);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const fw = Math.min(w, (h * 16) / 9), fh = (fw * 9) / 16;
  frame.style.width = `${fw}px`; frame.style.height = `${fh}px`;
  renderer.setSize(fw, fh);
  composer.setSize(fw, fh);
  bloom.resolution.set(fw, fh);
  const pr = renderer.getPixelRatio();
  setLineResolution(fw * pr, fh * pr);
  frame.style.fontSize = `${fh / 720}em`;
}
window.addEventListener("resize", resize);

// --- State ---
const input = new Input();
const touch = new TouchControls(input);
if (touch.enabled) document.body.classList.add("touch");
// On-screen buttons in the menus and panels (BACK, NEXT, RESUME, ...) act as key taps.
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
  if (b?.dataset.key) input.tap(b.dataset.key);
});
let world: NeonWorld | null = null;
let game: Game | null = null;
let music: Music | null = null;
// (Read from the saved data once it has been checked: see the start-up at the bottom.)
let musicMuted = false;
let skill = 1;
let menuIndex = 1;
let inMenu = true;
let inGallery = false;
let inHangar = false;
let inRadio = false;
let paused = false;
/** The "leave this run?" question is showing (the game is frozen meanwhile). */
let confirming = false;
let galleryIndex = 0;
let endTimer = 0;

const $ = (id: string) => document.getElementById(id)!;
const menuEl = $("menu"), listEl = $("list");
// --- The set-up (hangar, before a run: hull, colour) and the shop (a run's pause: coins buy weapons,
// add-ons and their upgrades for that run) share one side panel ---
let loadout = loadLoadout();
function setLoadout(l: Loadout) {
  loadout = l;
  saveLoadout(l);
  if (game && inHangar) game.applyLoadout(l, false);
}
const hangar = new Panel($("hangar"), () => ({
  title: "HANGAR", right: "",
  rows: hangarRows(loadout, setLoadout),
  note: "Weapons, add-ons and their upgrades are bought during a run in the shop (P), with coins from destroyed enemies; they last for that run.",
  help: `<span class="tapk" data-key="Escape">BACK</span> <span class="tapk" data-fs>FULL SCREEN</span> &nbsp; ARROWS move &nbsp; ENTER / SPACE pick &nbsp; ESC back`,
}));
const shop = new Panel($("hangar"), () => ({
  title: "PAUSED - SHOP", right: "COINS " + (game?.coins ?? 0).toLocaleString("en-US"),
  rows: game ? shopRows(game) : [],
  note: "Bought for this run only. Coins drop from destroyed enemies; fly close to collect them.",
  help: `<span class="tapk" data-key="KeyP">RESUME</span> <span class="tapk" data-key="LeaveRun">LEAVE RUN</span> <span class="tapk" data-fs>FULL SCREEN</span> &nbsp; ARROWS move &nbsp; ENTER / SPACE buy &nbsp; 1-3 or Q / E switch tab &nbsp; P or ESC resume (or tap the game)`,
}));
// --- Radio: every music style, a few songs each, and how hard it plays ---
const RADIO: { style: MusicStyle; name: string; from: string; seed: number }[] = [
  { style: "House", name: "HOUSE", from: "Plays in Clockwork Foundry.", seed: 101 },
  { style: "Chiptune", name: "CHIPTUNE", from: "Plays in Circuit Board.", seed: 202 },
  { style: "Synthwave", name: "SYNTHWAVE", from: "Plays in Synthwave Sunset.", seed: 303 },
  { style: "Bounce", name: "BOUNCE", from: "Plays in Sunny Synth.", seed: 4242 },
  { style: "Menu", name: "MENU", from: "Plays in the menu.", seed: 7 },
  { style: "Deep", name: "DEEP", from: "Plays in Abyss Ocean.", seed: 11 },
  { style: "Electro", name: "ELECTRO", from: "Radio only: rolling bass, square lead.", seed: 22 },
  { style: "Crystal", name: "CRYSTAL", from: "Plays in Crystal Caverns.", seed: 33 },
  { style: "Space", name: "SPACE", from: "Plays in Deep Space.", seed: 44 },
  { style: "Wobble", name: "WOBBLE", from: "Radio only: half-time with a wobble bass.", seed: 55 },
  { style: "Breakbeat", name: "BREAKBEAT", from: "Plays in Storm Front.", seed: 66 },
  { style: "Trance", name: "TRANCE", from: "Plays in Pyramid Dunes.", seed: 77 },
  { style: "Eurodance", name: "EURODANCE", from: "Radio only: bouncy octave bass, bright pulse lead.", seed: 88 },
  { style: "Techno", name: "TECHNO", from: "Plays in Neon City.", seed: 99 },
  { style: "FutureBass", name: "FUTURE BASS", from: "Radio only: half-time, big major chords, supersaws.", seed: 111 },
  { style: "Rave", name: "RAVE", from: "Plays in Rave Reactor.", seed: 122 },
  { style: "Garage", name: "GARAGE", from: "Radio only: swung broken beat, bells, dorian.", seed: 133 },
];
const MOODS: { name: string; mode: MusicMode; energy: number; desc: string }[] = [
  { name: "CALM", mode: "calm", energy: 0.2, desc: "The calm version: pads, bells and a soft hat. Plays in the shop and after a game over." },
  { name: "CRUISE", mode: "cruise", energy: 0.55, desc: "The main version, as at the start of a run." },
  { name: "CRUISE FULL", mode: "cruise", energy: 0.85, desc: "The main version, as later in a run." },
  { name: "BOSS", mode: "boss", energy: 1, desc: "The boss version: heavier drums, an octave bass, power chords, the melody low with a harmony, a bit faster." },
  { name: "TUNNEL", mode: "tunnel", energy: 1, desc: "The tunnel version: four on the floor, fast hats, a rolling bass, a sweeping filter." },
];
let radioStation = 0, radioTrack = 0, radioMood = 1, radioOn = false;
function radioPlay() {
  initAudio();
  ctx?.resume();
  const st = RADIO[radioStation];
  startMusic(st.style, radioTrack === 0 ? st.seed : st.seed + radioTrack * 7919, MOODS[radioMood].mode);
  musicBus.gain.value = 0.5;  // the radio plays even when music is off for runs
  radioOn = true;
  radioMoodSet();
}
function radioMoodSet() { if (music) { music.setMode(MOODS[radioMood].mode); music.energy = MOODS[radioMood].energy; music.tempoBoost = 0; } }
const radio = new Panel($("hangar"), () => ({
  title: "RADIO", right: radioOn ? `${RADIO[radioStation].name} ${radioTrack + 1}` : "STOPPED",
  rows: [
    { title: "STATION", items: RADIO.map((s, i) => ({ name: s.name, desc: s.from, selected: radioOn && radioStation === i, pick: () => { radioStation = i; radioTrack = 0; radioPlay(); return true; } })) },
    { title: "SONG", items: [0, 1, 2, 3, 4, 5].map((k) => ({ name: String(k + 1), desc: k === 0 ? "The station's own song (the one its level plays)." : "Another song in the same style.", selected: radioOn && radioTrack === k, pick: () => { radioTrack = k; radioPlay(); return true; } })) },
    { title: "VERSION", items: MOODS.map((m, i) => ({ name: m.name, desc: m.desc + " Switching fades over into it, as in a run.", selected: radioMood === i, pick: () => { radioMood = i; radioMoodSet(); return true; } })) },
    { title: "PLAYER", items: [
      { name: radioOn ? "STOP" : "PLAY", desc: "Start or stop the radio.", pick: () => { if (radioOn) { music?.stop(); music = null; radioOn = false; } else radioPlay(); return true; } },
      { name: "NEXT", desc: "The next song (then the next station).", pick: () => { if (++radioTrack > 5) { radioTrack = 0; radioStation = (radioStation + 1) % RADIO.length; } radioPlay(); return true; } },
      { name: musicMuted ? "MUSIC IN RUNS: OFF" : "MUSIC IN RUNS: ON", desc: "Music during runs and in the menu (sound effects stay on). Same as the M key.", selected: !musicMuted, pick: () => { musicMuted = !musicMuted; setItem("neon.muted", musicMuted ? "1" : "0"); return true; } },
    ] },
  ],
  note: "All music is made live in the browser: each song comes from its style and a seed, so it sounds the same every time.",
  help: `<span class="tapk" data-key="Escape">BACK</span> <span class="tapk" data-fs>FULL SCREEN</span> &nbsp; ARROWS move &nbsp; ENTER / SPACE pick &nbsp; ESC back`,
}));
function openRadio() {
  initAudio();
  ctx?.resume();
  sfx("menuSelect");
  inMenu = false;
  inRadio = true;
  menuEl.style.display = "none";
  $("hangar").style.display = "block";
  radio.reset();
  radioStation = 4; radioTrack = 0;
  radioPlay();
  radio.render();
}

const ROOMS: Record<string, [number, number]> = { Clockwork: [1.4, 0.8], Circuit: [0.6, 0.9], Synthwave: [2.2, 0.7], Crystal: [2.6, 1], Space: [3, 0.6], City: [1.2, 0.8], Ocean: [2.4, 0.5], Desert: [1.6, 0.9], Storm: [2, 0.7], Reactor: [1, 1] };

function setWorld(level: LevelDef) {
  if (world) { scene.remove(world.root); world.dispose(); }
  world = new NeonWorld(level.theme, level.seed);
  scene.add(world.root);
  scene.background = new THREE.Color(LOOK[level.theme].bg);
  bloom.strength = LOOK[level.theme].bloom;
  setRoom(...ROOMS[level.theme]);
}

function playMusic(style: Parameters<typeof startMusic>[0], seed: number) { startMusic(style, seed); }
function startMusic(style: ConstructorParameters<typeof Music>[0], seed: number, mode: MusicMode = "cruise") {
  music?.stop();
  music = null;
  if (!ctx) return;
  music = new Music(style, seed);
  music.mode = mode;  // starts straight in this version (no fade)
  music.start();
  musicBus.gain.value = musicMuted ? 0 : 0.5;
}

// --- Progress: each level opens once the one before it is cleared (on any difficulty). The kids' level and
// the daily challenge are always open. A secret password opens everything, plus the gallery, radio and lab. ---
const clearedKey = (id: string) => `neon.cleared.${id}`;
const isCleared = (id: string) => getItem(clearedKey(id)) === "1";
const allOpen = () => getItem("neon.unlockall") === "1";
/** The levels that unlock one after another (Neon Themes, then the Boss Worlds). */
const chain = () => LEVELS.filter((l) => l.group !== "FOR KIDS" && !l.id.startsWith("daily"));
/** The level to clear before this one, or null when it's open. */
function lockedBy(i: number): LevelDef | null {
  const l = LEVELS[i];
  if (!l || allOpen()) return null;
  const c = chain(), k = c.indexOf(l);
  return k > 0 && !isCleared(c[k - 1].id) ? c[k - 1] : null;
}
const EXTRAS = ["HANGAR: SHIP SET-UP", "GALLERY: ENEMIES & SHIP", "RADIO: MUSIC PLAYER", "CONCEPT LAB: 128 NEW IDEAS"];
/** The hangar is always there; the gallery, radio and lab only with the password. */
const extraShown = (k: number) => k === 0 || allOpen();
const entryShown = (i: number) => i < LEVELS.length || extraShown(i - LEVELS.length);
/** A short line under the title (unlock news, why a level is locked). */
let noteTimer = 0;
function noteMenu(s: string) { const el = $("menunote"); el.textContent = s; el.style.opacity = "1"; clearTimeout(noteTimer); noteTimer = window.setTimeout(() => { el.style.opacity = "0"; }, 3500); }
/** The secret password (typed on the menu; on touch screens tap the title five times). Kept as a hash. */
const PASSWORD_LEN = 9, PASSWORD_HASH = 194259457;
const hashWord = (s: string) => { let x = 5381; for (const c of s) x = ((x * 33) ^ c.charCodeAt(0)) >>> 0; return x; };
function tryPassword(word: string) {
  if (hashWord(word.toUpperCase().slice(-PASSWORD_LEN)) !== PASSWORD_HASH) return false;
  const on = !allOpen();
  setItem("neon.unlockall", on ? "1" : "0");
  sfx(on ? "powerUp" : "menuMove", 0, 0.8);
  noteMenu(on ? "ALL LEVELS, GALLERY, RADIO AND LAB UNLOCKED" : "LOCKS BACK ON");
  if (!entryShown(menuIndex)) menuIndex = 1;
  renderMenu();
  return true;
}
let typed = "";
window.addEventListener("keydown", (e) => { if (!inMenu || e.key.length !== 1 || !/[a-z]/i.test(e.key)) return; typed = (typed + e.key.toUpperCase()).slice(-PASSWORD_LEN); if (tryPassword(typed)) typed = ""; });
/** "X UNLOCKED", shown on the menu after the run. */
let unlockNews = "";
let titleTaps: number[] = [];
$("title").addEventListener("click", titleTapped);
function titleTapped() {
  const now = performance.now();
  titleTaps = [...titleTaps.filter((t) => now - t < 3000), now];
  if (titleTaps.length < 5) return;
  titleTaps = [];
  const w = window.prompt("Password");
  if (w && !tryPassword(w.trim())) noteMenu("WRONG PASSWORD");
}
/** Start what's chosen in the menu, unless it's locked. */
function chooseEntry() {
  const lock = lockedBy(menuIndex);
  if (lock) { sfx("menuMove", 0, 0.6); noteMenu(`LOCKED - CLEAR ${lock.name.replace(/^\d+\s+/, "").toUpperCase()} (${lock.group}) FIRST`); return; }
  if (!entryShown(menuIndex)) return;
  startLevel();
}

// --- The menu: four tabs, each a grid of cards ---
/** The menu's tabs, and which entries (level index, or LEVELS.length + k for the extras) each one holds. */
const CATS: { name: string; has: (i: number) => boolean }[] = [
  { name: "NEON THEMES", has: (i) => LEVELS[i]?.group === "NEON THEMES" },
  { name: "BOSS WORLDS", has: (i) => LEVELS[i]?.group === "BOSS WORLDS" },
  { name: "KIDS & DAILY", has: (i) => i < LEVELS.length && LEVELS[i].group !== "NEON THEMES" && LEVELS[i].group !== "BOSS WORLDS" },
  { name: "EXTRAS", has: (i) => i >= LEVELS.length },
];
const catOf = (i: number) => Math.max(0, CATS.findIndex((c) => c.has(i)));
const entriesOf = (c: number) => Array.from({ length: LEVELS.length + EXTRAS.length }, (_, i) => i).filter((i) => CATS[c].has(i) && entryShown(i));
/** Open a tab: on the first level still to clear there (else its first entry). */
function openCat(c: number) {
  const list = entriesOf(c);
  if (!list.length) return;
  menuIndex = list.find((i) => i < LEVELS.length && !lockedBy(i) && !isCleared(LEVELS[i].id)) ?? list[0];
  sfx("menuMove"); renderMenu(); previewTheme();
}
/** Just move the highlight (no rebuild, so a click is never lost under the pointer). */
function markSel() { listEl.querySelectorAll<HTMLElement>(".item").forEach((el) => el.classList.toggle("sel", Number(el.dataset.i) === menuIndex)); }

function renderMenu() {
  const cat = catOf(menuIndex), list = entriesOf(cat);
  // Tabs (only the ones with something in them).
  const tabs = $("tabs");
  tabs.innerHTML = "";
  CATS.forEach((c, k) => {
    if (!entriesOf(k).length) return;
    const t = document.createElement("div");
    t.className = "tab" + (k === cat ? " sel" : "");
    t.innerHTML = `<span class="tnum">${k + 1}</span>${c.name}`;
    t.onclick = () => { if (k !== catOf(menuIndex)) openCat(k); };
    tabs.appendChild(t);
  });
  // Cards: a grid filled down each column, so up / down go down the list.
  listEl.innerHTML = "";
  const w = menuEl.clientWidth || window.innerWidth, cols = cat === 1 ? (w < 760 ? 2 : 3) : cat === 0 ? 2 : 1;
  listEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  listEl.style.gridTemplateRows = `repeat(${Math.ceil(list.length / cols)}, auto)`;
  for (const i of list) {
    const d = document.createElement("div");
    d.dataset.i = String(i);
    if (i < LEVELS.length) {
      const l = LEVELS[i], lock = lockedBy(i), b = best(l.id, skill);
      d.className = "item" + (i === menuIndex ? " sel" : "") + (lock ? " locked" : isCleared(l.id) ? " cleared" : "");
      const status = lock ? "LOCKED" : [isCleared(l.id) ? "CLEARED" : "", b > 0 ? "BEST " + pts(b) : ""].filter(Boolean).join(" · ");
      d.innerHTML = `<div class="iname">${l.name.toUpperCase()}</div><div class="istat">${status || "&nbsp;"}</div>`;
    } else {
      d.className = "item" + (i === menuIndex ? " sel" : "");
      const [name, what] = EXTRAS[i - LEVELS.length].split(": ");
      d.innerHTML = `<div class="iname">${name}</div><div class="istat">${what}</div>`;
    }
    d.onclick = () => { menuIndex = i; markSel(); chooseEntry(); };
    d.onmouseenter = () => { if (menuIndex !== i) { menuIndex = i; markSel(); previewTheme(); } };
    listEl.appendChild(d);
  }
  if (cat === 2 && LEVELS.some((l) => l.id.startsWith("daily"))) { const s2 = streakInfo(); s2.style.gridColumn = "1 / -1"; listEl.style.gridTemplateRows = ""; listEl.appendChild(s2); }
  listEl.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  const names = ["EASY", "NORMAL", "HARD"], colors = ["#5f8", "#ffd860", "#f54"];
  const desc = ["about 7 min - 5 lives - weaker enemies, less damage, short boss fights", "about 10 min - 3 lives - the intended challenge", "about 13 min - 2 lives - tougher enemies, more damage, longer tunnels and boss fights"];
  $("skill").innerHTML = `<span class="tapk" data-key="ArrowLeft">&lt;</span>&nbsp;&nbsp; ${names[skill]} &nbsp;&nbsp;<span class="tapk" data-key="ArrowRight">&gt;</span>`;
  ($("skill") as HTMLElement).style.color = colors[skill];
  $("skilldesc").textContent = desc[skill];
}

// (The number of columns follows the screen size.)
window.addEventListener("resize", () => { if (inMenu) renderMenu(); });

// Best score per level and difficulty (the run is the same for everyone, so these compare).
const bestKey = (id: string, s: number) => `neon.bestscore.${id}.${s}`;
const pts = (n: number) => Math.floor(n).toLocaleString("en-US");
const best = (id: string, s: number) => Number(getItem(bestKey(id, s)) ?? 0);
const fmt = (m: number) => Math.floor(m).toLocaleString("en-US") + " m";

let previewId = "";
function previewTheme() {
  const l = LEVELS[menuIndex];
  if (l && l.theme + l.seed !== previewId) { previewId = l.theme + l.seed; setWorld(l); }
}

/** The weekly streak bonus, if this week has one for you. */
function applyBonus(g: Game, b: DayBonus | null) {
  if (!b) return;
  switch (b) {
    case "damage": g.damage *= 1.2; g.bonusDmg = 1.2; break;
    case "fire": g.fireRate *= 1.15; g.bonusRate = 1.15; break;
    case "weapon": if (g.weapon < 2) { g.weapon = 2; g.bonusLvl = 1; } break;
    case "life": if (!g.level.gentle?.endless) g.lives++; break;
    case "shield": g.shieldHits = Math.max(g.shieldHits, 3); break;
    case "coins": g.coinMul = 1.3; break;
    case "shop": g.priceMul = 0.75; break;
  }
  g.message = `STREAK BONUS: ${BONUS_NAME[b]}`; g.messageT = 3;
}

/** Short names for the weekday bonus list. */
const BONUS_SHORT: Record<DayBonus, string> = { shop: "SHOP -25%", coins: "COINS +30%", damage: "DAMAGE +20%", shield: "SHIELD x3", fire: "FIRE +15%", weapon: "WEAPON LV 2", life: "+1 LIFE" };

/** The streak line under the daily challenge: the last 7 days (finished ones lit), the streak, each
 *  weekday's bonus (today's marked), and the button to spend a 7-day streak on today's bonus. */
function streakInfo(): HTMLElement {
  const el = document.createElement("div");
  el.className = "dinfo";
  const today = dayNumber(), n = streak(today), now = activeBonus(today), wd = weekday(today);
  const dots = Array.from({ length: 7 }, (_, i) => { const day = today - 6 + i; return `<span class="dd${dayDone(day) ? " on" : ""}${day === today ? " today" : ""}">${WEEKDAY_NAME[weekday(day)][0]}</span>`; }).join("");
  const sched = WEEKDAY_BONUS.map((b, i) => `<span class="${i === wd ? "wd" : ""}">${WEEKDAY_NAME[i]} ${BONUS_SHORT[b]}</span>`).join(" · ");
  let line: string;
  if (now) line = `<div class="dnow">BONUS ACTIVE TODAY (all runs): ${BONUS_NAME[now]}</div>`;
  else if (canActivate(today)) line = `<div class="dgoal"><span class="tapk dact" data-key="ActivateBonus">ACTIVATE ${BONUS_NAME[bonusOn(today)]}</span> uses the streak (B)</div>`;
  else line = `<div class="dgoal">${STREAK_NEEDED - n} more day${STREAK_NEEDED - n === 1 ? "" : "s"} in a row to unlock a bonus - finish each day's challenge</div>`;
  el.innerHTML = `<div>STREAK <b class="dn">${n}</b> ${dots}</div>${line}<div class="dsched">${sched}</div>`;
  return el;
}

/** A new day brings a new daily level (if the game was left open past midnight UTC). */
function refreshDaily() {
  const i = LEVELS.findIndex((l) => l.id.startsWith("daily")), today = dailyLevel();
  if (i >= 0 && LEVELS[i].id !== today.id) LEVELS[i] = today;
}

function openMenu() {
  refreshDaily();
  hideEnd();
  ($("msg") as HTMLElement).style.opacity = "0";  // no leftover run message over the menu
  inMenu = true;
  inGallery = false;
  inHangar = false;
  inRadio = false;
  paused = false;
  setConfirm(false);
  $("gallery").style.display = "none"; $("gtoggle").style.display = "none"; setDemoWide(false);
  $("hangar").style.display = "none";
  $("msg").style.right = "0";
  if (game) { scene.remove(game.root); game.dispose(); game = null; }
  menuEl.style.display = "flex";
  if (!entryShown(menuIndex)) menuIndex = 1;
  $("menunote").style.opacity = "0";
  if (unlockNews) { noteMenu(unlockNews); unlockNews = ""; }
  for (const id of ["score", "lives", "coins", "hull", "weapons", "cdbar", "upgrades", "level", "dist", "bossbar"]) $(id).style.visibility = "hidden";
  renderMenu();
  previewId = "";
  previewTheme();
  playMusic("Menu", 7);
  if (music) music.energy = 0.2;
}

/** The end-of-run results: score (and a new best), distance, danger level, time. */
function showEnd() {
  if (!game) return;
  endShown = true;
  const g = game, el = $("endrun");
  $("endtitle").textContent = g.done ? "LEVEL COMPLETE" : "RUN OVER";
  const mins = Math.floor(g.runTime / 60), secs = Math.floor(g.runTime % 60);
  const rows: [string, string][] = [["SCORE", pts(g.score)], ["BEST", pts(Math.max(g.score, best(g.level.id, skill)))], ["DISTANCE", `${fmt(Math.min(g.dist, g.level.finish))} / ${fmt(g.level.finish)}`], ["DANGER LEVEL", String(g.minute + 1)], ["TIME", `${mins}:${String(secs).padStart(2, "0")}`], ["DIFFICULTY", ["EASY", "NORMAL", "HARD"][skill]]];
  $("endstats").innerHTML = (newBest ? '<div class="nb">NEW BEST!</div>' : "") + rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  el.style.display = "flex";
  requestAnimationFrame(() => { el.style.opacity = "1"; });
  sfx(g.done ? "powerUp" : "menuSelect", 0, 0.7);
}
function hideEnd() { endShown = false; const el = $("endrun"); el.style.display = "none"; el.style.opacity = "0"; }
function retryLevel() { if (!game) return; const id = game.level.id, i = LEVELS.findIndex((l) => l.id === id); if (i >= 0) { menuIndex = i; startLevel(); } }

function startLevel() {
  if (menuIndex === LEVELS.length) { openHangar(); return; }
  if (menuIndex === LEVELS.length + 1) { openGallery(); return; }
  if (menuIndex === LEVELS.length + 3) { openGallery(true); return; }
  if (menuIndex === LEVELS.length + 2) { openRadio(); return; }
  initAudio();
  ctx?.resume();
  const l = LEVELS[menuIndex];
  setItem("neon.menu", String(menuIndex));
  sfx("menuSelect");
  inMenu = false;
  inGallery = false;
  inHangar = false;
  paused = false;
  setConfirm(false);
  $("gallery").style.display = "none"; $("gtoggle").style.display = "none"; setDemoWide(false);
  $("hangar").style.display = "none";
  $("msg").style.right = "0";
  menuEl.style.display = "none";
  for (const id of ["score", "lives", "coins", "hull", "weapons", "cdbar", "upgrades", "level", "dist"]) $(id).style.visibility = "visible";
  saved = false; newBest = false;
  hideEnd();
  previewId = "";
  setWorld(l);
  if (game) { scene.remove(game.root); game.dispose(); }
  loadout = loadLoadout();
  game = new Game(forSkill(l, skill), skill, loadout);  // as long as the difficulty asks (about 7 / 10 / 13 min)
  scene.add(game.root);
  applyBonus(game, activeBonus());
  playMusic(l.music, l.seed);
  // Phones: go full screen (and sideways, where the browser allows it) when a level is tapped.
  if (touch.enabled) enterFullscreen();
  endTimer = 0;
}

// --- Hangar: the loadout panel on the right, the ship flying it on the left ---
function openHangar() {
  initAudio();
  ctx?.resume();
  sfx("menuSelect");
  inMenu = false;
  inHangar = true;
  menuEl.style.display = "none";
  for (const id of ["score", "lives", "coins", "hull", "weapons", "cdbar", "upgrades", "level", "dist", "bossbar"]) $(id).style.visibility = "hidden";
  $("msg").style.right = "38%";
  previewId = "";
  setWorld(GALLERY_LEVEL);
  if (game) { scene.remove(game.root); game.dispose(); }
  loadout = loadLoadout();
  game = new Game(GALLERY_LEVEL, 1, loadout);
  game.setDemo("hangar");
  game.applyLoadout(loadout, false);
  scene.add(game.root);
  $("hangar").style.display = "block";
  hangar.reset();
  hangar.render();
}

/** The run's music follows the game: calm in the shop, the confirm question and after a game over; the
 *  boss and tunnel arrangements for those; otherwise the main one, harder as the run goes on. */
function musicFollow() {
  if (!music || !game) return;
  const mode = paused || confirming || game.over ? "calm" : game.tunnel ? "tunnel" : game.boss ? "boss" : "cruise";
  music.setMode(mode, mode === "boss" ? 2 : 3);
  music.energy = game.done ? 1 : game.bigFight ? 0.95 : 0.55 + 0.25 * Math.min(game.difficulty, 1);
  music.tempoBoost = mode === "cruise" && game.bigFight ? 0.05 : 0;
}

/** Pause a run: the shop comes up. */
function setConfirm(on: boolean) {
  if (confirming === on) return;
  confirming = on;
  $("confirm").style.display = on ? "flex" : "none";
  sfx("menuMove");
}

function setPaused(on: boolean) {
  paused = on;
  $("hangar").style.display = on ? "block" : "none";
  if (on) shop.render();
  sfx("menuMove");
}

/** Arrow keys and Enter / Space in the side panel (hangar or shop). */
function hangarKeys() {
  const p = inHangar ? hangar : inRadio ? radio : shop;
  if (input.hit("ArrowUp", "KeyW")) p.move(-1, 0);
  if (input.hit("ArrowDown", "KeyS")) p.move(1, 0);
  if (input.hit("ArrowLeft", "KeyA")) p.move(0, -1);
  if (input.hit("ArrowRight", "KeyD")) p.move(0, 1);
  if (input.hit("Enter", "NumpadEnter", "Space")) { if (p.pick()) sfx("menuMove"); else sfx("hurt", 0, 0.3); }
  if (input.hit("KeyE", "PageDown") && p.tab(null, 1)) sfx("menuMove");
  if (input.hit("KeyQ", "PageUp") && p.tab(null, -1)) sfx("menuMove");
  for (let k = 0; k < 4; k++) if (input.hit(`Digit${k + 1}`, `Numpad${k + 1}`) && p.tab(k)) sfx("menuMove");
}

// --- Concept lab: the 128 concept prototypes, shown like the gallery ---
const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
const ZONE_WORD: Record<string, string> = { poison: "green poison", fire: "red fire", frost: "blue frost", void: "purple void", static: "yellow static" };
const LAB_LIST: GalleryEntry[] = LAB.map((l) => ({
  kind: l.id as DemoKind, name: (l.boss ? "Boss: " : "") + l.name, color: hex(l.boss ? BOSS_PROTOS[l.num]?.color ?? 0xffffff : PROTOS[l.num]?.color ?? 0xffffff),
  stats: [["Family", l.family], ...(l.header ? [["Theme / threat", l.header] as [string, string]] : []), ["Concept", "#" + l.num + (l.boss ? " of 23 bosses" : " of 105 enemies")],
    ...(l.boss ? [["Signature", (BOSS_PROTOS[l.num]?.sig ?? "-").toUpperCase()], ["Areas", (BOSS_PROTOS[l.num]?.zones ?? []).map((z) => ZONE_WORD[z]).join(", ") || "none"],
      ...(BOSS_PROTOS[l.num]?.surround ? [["Arena", "SURROUNDS YOU - you're penned in the middle"]] : [])] as [string, string][] : [["Primary", weaponName(PROTOS[l.num]?.fire)], ["Secondary", weaponName(PROTOS[l.num]?.fire2)]] as [string, string][])],
  abilities: l.lines.map(([k, v]) => k.toUpperCase() + ": " + v),
}));
const LAB_NOTE = "PROTOTYPE, built from shared building blocks to try the idea: looks, moves and attacks follow the concept; some twists are simplified. Fly the ship (arrows / WASD, J fires) to test it - it can't be destroyed here. Every enemy fires both its weapons.";
/** The lab's wave test (V): off, waves of this concept, or (enemies) waves mixed from its family. */
let labWaveMode = 0;
function applyLabWaves() {
  if (!game || !labMode) return;
  const l = LAB[galleryIndex];
  if (labWaveMode === 0) { game.setLabWaves(null); return; }
  const pool = labWaveMode === 2 && !l.boss ? [l.id, ...LAB.filter((o) => !o.boss && o.family === l.family && o.id !== l.id).map((o) => o.id)] : [l.id];
  game.setLabWaves(pool, labWaveMode === 2);
}
let shownWave = "";
function updateLabWaveLine() {
  const g = game, el = $("gwave");
  const txt = !labMode || !g ? "" : !g.labWaves
    ? "WAVES: OFF - press V (or tap) to play this enemy in waves"
    : `WAVES: ${labWaveMode === 2 ? "FAMILY MIX" : "THIS CONCEPT"} - WAVE ${g.labWave} - SHOT DOWN ${g.labKills} - HITS TAKEN ${g.labHits}`;
  if (txt !== shownWave) { shownWave = txt; el.textContent = txt; el.style.display = txt ? "block" : "none"; }
}
let labMode = false;
/** The lab's info drawer: I (or the tab on its edge) hides it, centring the play and freeing the whole screen. */
let drawerHidden = false;
function setDrawer(hidden: boolean) {
  drawerHidden = hidden && labMode && inGallery;
  const show = inGallery && labMode, t = $("gtoggle") as HTMLElement;
  $("gallery").style.display = inGallery && !drawerHidden ? "block" : "none";
  t.style.display = show ? "block" : "none";
  t.style.right = drawerHidden ? "0" : $("gallery").offsetWidth + "px";
  t.textContent = drawerHidden ? "SHOW INFO (I)" : "HIDE INFO (I)";
  $("msg").style.right = inGallery && !drawerHidden ? "31%" : "0";
  setDemoWide(drawerHidden);
}
const gList = () => (labMode ? LAB_LIST : GALLERY);

// --- Gallery: one entry at a time, shown live on the left, described in the panel on the right ---
function openGallery(lab = false) {
  if (lab !== labMode) galleryIndex = 0;
  labMode = lab;
  $("gtitle").textContent = lab ? "CONCEPT LAB" : "GALLERY";
  initAudio();
  ctx?.resume();
  sfx("menuSelect");
  inMenu = false;
  inGallery = true;
  menuEl.style.display = "none";
  $("gallery").style.display = "block";
  for (const id of ["score", "lives", "coins", "hull", "weapons", "cdbar", "upgrades", "level", "dist", "bossbar"]) $(id).style.visibility = "hidden";
  $("msg").style.right = "31%";
  previewId = "";
  setWorld(GALLERY_LEVEL);
  const phase = game?.labPhase ?? 1;  // the boss phase picked in the lab stays picked
  if (game) { scene.remove(game.root); game.dispose(); }
  game = new Game(GALLERY_LEVEL, 1);
  game.labPhase = phase;
  scene.add(game.root);
  showEntry(galleryIndex);
  setDrawer(drawerHidden);
}

function showEntry(i: number) {
  const list = gList();
  galleryIndex = (i + list.length) % list.length;
  const e = list[galleryIndex];
  game?.setDemo(e.kind);
  const tabs = $("gtabs");
  tabs.innerHTML = "";
  // In the lab: the families first (A-J and the bosses), then the current family's entries.
  let shown = list.map((t, j) => [t, j] as [GalleryEntry, number]);
  if (labMode) {
    const fam = (j: number) => LAB[j].family, cur = fam(galleryIndex), seen: string[] = [];
    for (let j = 0; j < LAB.length; j++) if (!seen.includes(fam(j))) {
      seen.push(fam(j));
      const f = document.createElement("span"), first = j;
      f.className = "gfam" + (fam(j) === cur ? " sel" : "");
      f.textContent = fam(j).split(".")[0].trim();
      f.title = fam(j);
      f.onclick = () => { sfx("menuMove"); showEntry(first); };
      tabs.appendChild(f);
    }
    tabs.appendChild(document.createElement("br"));
    shown = shown.filter(([, j]) => fam(j) === cur);
  }
  shown.forEach(([t, j]) => {
    const c = document.createElement("span");
    c.className = "gtab" + (j === galleryIndex ? " sel" : "");
    c.textContent = t.name.replace("Boss: ", "");
    c.style.color = t.color;
    c.onclick = () => { sfx("menuMove"); showEntry(j); };
    tabs.appendChild(c);
  });
  $("gname").textContent = e.name.toUpperCase();
  ($("gname") as HTMLElement).style.color = e.color;
  ($("gname") as HTMLElement).style.textShadow = `0 0 12px ${e.color}`;
  $("gcount").textContent = `${galleryIndex + 1} / ${list.length}`;
  $("gstats").innerHTML = e.stats.map(([k, v]) => `<div><span>${k}</span>${v}</div>`).join("");
  $("gabil").innerHTML = e.abilities.map((a) => `<li>${a}</li>`).join("");
  if (labMode) { if (e.kind.startsWith("cb") && labWaveMode === 2) labWaveMode = 1; applyLabWaves(); }
  const ph = $("gphase");
  ph.style.display = labMode && e.kind.startsWith("cb") ? "block" : "none";
  ph.textContent = game?.labPhase === 2 ? "PHASE 2: bigger, tougher, angrier, more areas - press 1 (or tap) for phase 1" : "PHASE 1 - press 2 (or tap) for phase 2: bigger, tougher, angrier";
  updateLabWaveLine();
  $("gnote").textContent = labMode ? LAB_NOTE : ["ship", "weapons", "fortress", "dreadnought", "warden"].includes(e.kind) ? "" : GALLERY_NOTE;
}

// --- HUD ---
let shownMsg = "";
let saved = false, newBest = false, endShown = false;
function updateHud() {
  if (!game) return;
  $("score").textContent = "SCORE " + pts(game.score);
  $("lives").textContent = game.level.gentle?.endless ? "LIVES  ∞" : "LIVES  " + "▲ ".repeat(Math.max(0, game.lives));
  const hp = game.hull / game.maxHull;
  ($("hullfill") as HTMLElement).style.width = `${Math.max(0, hp) * 100}%`;
  ($("hullfill") as HTMLElement).style.background = hp > 0.35 ? "#5df" : "#f54";
  $("coins").textContent = `COINS ${pts(game.coins)}   (P SHOP)`;
  const sec = game.secondary;
  const cd = game.secCool > 0 ? game.secCool.toFixed(1) + "s" : "READY";
  const adds = game.addons.map((a) => ADDONS[a].name).join(" + ");
  $("weapons").textContent = `${game.primaries.map((p) => WEAPONS[p].name).join(" + ")} LV ${game.weapon}   |   ` + (sec ? `${WEAPONS[sec].name} ${cd}` : "NO SECONDARY") + (adds ? `   |   ${adds}` : "") + (game.charge > 0 ? (game.charge01 >= 1 ? "   |   SUPER SHOT READY - LET GO" : `   |   CHARGING ${Math.round(game.charge01 * 100)}%`) : "");
  $("cdbar").style.visibility = sec ? "visible" : "hidden";
  if (sec) {
    ($("cdfill") as HTMLElement).style.width = `${Math.max(0, 1 - game.secCool / game.cooldown(sec)) * 100}%`;
    ($("cdfill") as HTMLElement).style.background = game.secCool > 0 ? "#a85" : "#ffd860";
  }
  $("upgrades").textContent = `FIRE x${game.fireRate.toFixed(2)}   DMG x${game.damage.toFixed(2)}` + (game.shieldHits > 0 ? `   SHIELD x${game.shieldHits}` : "");
  // The run: score (the result), the next bonus, the record; the bar shows the way to the finish line.
  const b = best(game.level.id, skill);
  const mins = Math.floor(game.runTime / 60), secs = Math.floor(game.runTime % 60);
  $("disttext").textContent = `NEXT BONUS ${pts(game.nextBonus)}: ${UPGRADES[game.nextUpgrade].name}     DANGER ${game.minute + 1}     ${mins}:${String(secs).padStart(2, "0")}     ${fmt(game.dist)} / ${fmt(game.level.finish)}` + (b > 0 ? `     BEST ${pts(b)}` : "");
  ($("distfill") as HTMLElement).style.width = `${game.progress * 100}%`;
  ($("distbest") as HTMLElement).style.display = "none";
  // Mini-boss health.
  $("bossbar").style.visibility = game.boss ? "visible" : "hidden";
  if (game.boss) { $("bossname").textContent = game.bossLabel; ($("bossfill") as HTMLElement).style.width = `${game.bossHealth * 100}%`; }
  // Save the record when the run ends.
  if ((game.done || game.over) && !saved) {
    saved = true;
    newBest = game.score > b;
    if (newBest) setItem(bestKey(game.level.id, skill), String(game.score));
    if (game.done && game.level.id.startsWith("daily")) markDone(game.level.id);  // counts for the weekly streak
    if (game.done && !isCleared(game.level.id)) {
      setItem(clearedKey(game.level.id), "1");
      const c = chain(), k = c.findIndex((l) => l.id === game!.level.id);
      if (k >= 0 && c[k + 1]) unlockNews = `${c[k + 1].name.replace(/^\d+\s+/, "").toUpperCase()} UNLOCKED`;
    }
  }
  $("level").textContent = touch.enabled
    ? (game.tunnel ? `TUNNEL RUN   ${Math.round(game.tunnel.progress * 100)}%` : game.level.name.replace(/^\d+\s+/, "").toUpperCase())
    : game.tunnel
    ? `TUNNEL RUN   ${Math.round(game.tunnel.speed * 0.036)} km/h   ${Math.round(game.tunnel.progress * 100)}%`
    : `${game.level.name.replace(/^\d+\s+/, "").toUpperCase()}   ${["EASY", "NORMAL", "HARD"][skill]}`;
  // (No messages over the play area: the play area is kept clear.)
  ($("msg") as HTMLElement).style.opacity = "0";
}

// --- Loop ---
let lastT = performance.now();
function frameLoop(now: number) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  // Away: everything stands still. The key or tap that brings the game back does nothing else.
  if (away || swallow) { swallow = false; input.endFrame(); requestAnimationFrame(frameLoop); return; }
  tick(dt);
  input.endFrame();
  requestAnimationFrame(frameLoop);
}

/** One frame: input, menus or the game, HUD, touch controls, drawing. */
function tick(dt: number) {

  if (input.hit("KeyM")) {
    musicMuted = !musicMuted;
    setItem("neon.muted", musicMuted ? "1" : "0");
    if (ctx) musicBus.gain.value = musicMuted ? 0 : 0.5;
  }
  if (inHangar && game) {
    if (input.hit("Escape", "Backspace")) { sfx("menuMove"); openMenu(); return; }
    hangarKeys();
    game.update(dt, input);
    world?.update(dt, 120);
    updateGalleryMsg();
  } else if (inGallery && game) {
    if (input.hit("Escape", "Backspace")) { sfx("menuMove"); openMenu(); return; }
    // Q / E (or Page Up / Down, Tab) switch entries; arrows and WASD fly the ship.
    if (input.hit("KeyE", "PageDown", "Tab", "GalNext")) { sfx("menuMove"); showEntry(galleryIndex + 1); }
    if (input.hit("KeyQ", "PageUp", "GalPrev")) { sfx("menuMove"); showEntry(galleryIndex - 1); }
    if (input.hit("KeyH")) game.showHits = !game.showHits;
    if (labMode && input.hit("KeyI", "LabDrawer")) { sfx("menuMove"); setDrawer(!drawerHidden); }
    // Boss phase: 1 / 2 pick it (F is full screen), tapping the phase line toggles it.
    if (labMode && LAB[galleryIndex].boss) {
      const want = input.hit("Digit1", "Numpad1") ? 1 : input.hit("Digit2", "Numpad2") ? 2 : input.hit("LabPhase") ? (game.labPhase === 2 ? 1 : 2) : 0;
      if (want && want !== game.labPhase) { game.labPhase = want; sfx("menuSelect"); showEntry(galleryIndex); }
    }
    if (labMode && input.hit("KeyV", "LabWaves")) { labWaveMode = (labWaveMode + 1) % (LAB[galleryIndex].boss ? 2 : 3); sfx("menuSelect"); applyLabWaves(); }
    game.update(dt, input);
    world?.update(dt, 120);
    updateGalleryMsg();
    updateLabWaveLine();
  } else if (inRadio) {
    if (input.hit("Escape", "Backspace")) { sfx("menuMove"); openMenu(); return; }
    hangarKeys();
    world?.update(dt, 120);
  } else if (inMenu) {
    const step = (d: number) => { const list = entriesOf(catOf(menuIndex)), k = list.indexOf(menuIndex); menuIndex = list[(k + d + list.length) % list.length] ?? menuIndex; sfx("menuMove"); markSel(); listEl.querySelector(".sel")?.scrollIntoView({ block: "nearest" }); previewTheme(); };
    const shown = CATS.map((_, k) => k).filter((k) => entriesOf(k).length), ci = shown.indexOf(catOf(menuIndex));
    if (input.hit("Tab", "PageDown", "MenuNextTab")) openCat(shown[(ci + 1) % shown.length]);
    if (input.hit("PageUp")) openCat(shown[(ci - 1 + shown.length) % shown.length]);
    for (let k = 0; k < 4; k++) if (input.hit(`Digit${k + 1}`, `Numpad${k + 1}`) && shown.includes(k) && k !== ci) openCat(k);
    if (input.hit("ArrowUp", "KeyW")) step(-1);
    if (input.hit("ArrowDown", "KeyS")) step(1);
    if (input.hit("ArrowLeft", "KeyA")) { skill = Math.max(0, skill - 1); setItem("neon.skill", String(skill)); sfx("menuMove"); renderMenu(); }
    if (input.hit("ArrowRight", "KeyD")) { skill = Math.min(2, skill + 1); setItem("neon.skill", String(skill)); sfx("menuMove"); renderMenu(); }
    if (input.hit("Enter", "KeyJ", "NumpadEnter")) chooseEntry();
    if (input.hit("KeyB", "ActivateBonus")) { const b = activate(); if (b) { sfx("powerUp", 0, 0.8); renderMenu(); } }
    world?.update(dt, 120);
  } else if (game) {
    // Leaving a run asks first; Esc in the shop just goes back to the game.
    if (confirming) {
      if (input.hit("Enter", "NumpadEnter", "KeyY", "LeaveYes")) { openMenu(); return; }
      if (input.hit("Escape", "KeyN", "LeaveNo")) setConfirm(false);
      musicFollow(); updateHud(); touch.update("hidden", null, 0); render(); return;
    }
    if (input.hit("Escape")) {
      if (paused) setPaused(false);
      else if (game.done || game.over) openMenu();
      else setConfirm(true);
      return;
    }
    if (input.hit("LeaveRun")) { setConfirm(true); return; }
    if (input.hit("KeyP", "Tab") && !game.tunnel && !game.done && !game.over) setPaused(!paused);
    if (paused) { hangarKeys(); musicFollow(); updateHud(); touch.update("hidden", null, 0); render(); return; }
    if (input.hit("KeyH")) game.showHits = !game.showHits;
    const mv = input.move();
    if (input.anyHeld() || Math.abs(mv.x) + Math.abs(mv.y) > 0.1 || input.fire()) lastActive = performance.now();
    else if (!game.done && !game.over && performance.now() - lastActive > IDLE_MS) { goAway(); return; }
    game.update(dt, input);
    if (!game.tunnel) world?.update(dt, game.level.speed * 10);
    musicFollow();
    updateHud();
    if (game.done || game.over) {
      // The results, once the explosion (or the finish) has had a moment; play again or back to the menu.
      endTimer += dt;
      if (endTimer > 1.6 && !endShown) showEnd();
      if (endShown && input.hit("Enter", "NumpadEnter", "KeyR", "EndRetry")) { retryLevel(); return; }
      if (input.hit("EndMenu")) { openMenu(); return; }
    }
  }
  // Touch controls: shown while playing (steering only in tunnels), hidden in menus and the pause.
  // (In the gallery the ship can be flown too, while an enemy or mini-boss is shown.)
  const galleryFly = inGallery && !["ship", "weapons"].includes(gList()[galleryIndex].kind);
  const playing = !!game && !inMenu && (!inGallery || galleryFly) && !inHangar && !paused && !game.done && !game.over;
  const sec = game?.secondary ?? null;
  touch.update(!playing ? "hidden" : game!.tunnel ? "tunnel" : "play", sec ? WEAPONS[sec].name.replace(" CANNON", "") : null, sec && game ? 1 - game.secCool / game.cooldown(sec) : 0, game?.charge01 ?? 0);
  render();
}

function updateGalleryMsg() {
  const msg = game && game.messageT > 0 ? game.message : "";
  if (msg !== shownMsg) { shownMsg = msg; $("msg").textContent = msg; }
  ($("msg") as HTMLElement).style.opacity = msg ? "1" : "0";
}

/** The tunnel's gap radar, drawn over the view while diving. */
const radar = document.createElement("canvas");
radar.id = "radar";
frame.appendChild(radar);
const radarCtx = radar.getContext("2d")!;

/** Damage numbers (and SHIELDED / ARMOUR) over mini-boss parts: they pop up and float away. */
function drawPopups() {
  if (!game || game.popups.length === 0) return;
  const box = $("pops");
  for (const p of game.popups) {
    const el = document.createElement("span");
    el.className = "pop" + (/^\d/.test(p.text) ? "" : " word");
    el.textContent = p.text;
    el.style.color = p.color;
    el.style.left = `${((p.x + HALF_W) / (2 * HALF_W)) * 100}%`;
    el.style.top = `${((HALF_H - p.y) / (2 * HALF_H)) * 100}%`;
    el.addEventListener("animationend", () => el.remove());
    setTimeout(() => el.remove(), 1200);  // (also when the page isn't animating)
    box.appendChild(el);
  }
  game.popups.length = 0;
}

/** Draws the play field, or the tunnel when diving; a white flash on the way in and out. */
function render() {
  drawPopups();
  const t = game?.tunnel;
  radar.style.display = t ? "block" : "none";
  if (t) {
    const w = frame.clientWidth, h = frame.clientHeight;
    if (radar.width !== w || radar.height !== h) { radar.width = w; radar.height = h; }
    t.drawRadar(radarCtx, w, h);
  }
  if (game?.tunnel) { renderPass.scene = game.tunnel.scene; renderPass.camera = game.tunnel.camera; }
  else { renderPass.scene = scene; renderPass.camera = camera; }
  ($("flash") as HTMLElement).style.opacity = String(Math.max(game ? game.flash * 0.8 : 0, (world?.flash ?? 0) * 0.2));
  composer.render();
}

/** For tests: run the game for some seconds at 60 steps a second, steering left and right and firing, then draw once. */
function simulate(seconds: number) {
  if (!game) return;
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) {
    const t = game.runTime;
    const fake = { move: () => ({ x: Math.sin(t * 1.3), y: game!.debugShipY() > -280 ? -1 : 0 }), fire: () => true, fire2: () => true, down: () => false, hit: () => false, endFrame: () => {} } as unknown as Input;
    game.update(1 / 60, fake);
    if (!game.tunnel) world?.update(1 / 60, game.level.speed * 10);
  }
  updateHud();
  render();
}

// Audio needs a gesture first. Phones only count some events as one (a touch's pointerdown doesn't on
// Android; iOS wants touchend / click), so every key, tap and click tries to start (or restart) it until it
// runs. It also stops when the phone locks or the browser goes to the background; the next tap restarts it.
let silentEl: HTMLAudioElement | null = null;
const unlock = () => {
  lastActive = performance.now();
  if (away) { comeBack(); return; }
  const fresh = !ctx;
  initAudio();
  if (ctx!.state !== "running") ctx!.resume().catch(() => {});
  // Older iPhones: a playing (silent) media element moves the page's sound off the ringer, past the silent switch.
  if (!silentEl) {
    silentEl = new Audio(silentWav());
    silentEl.loop = true;
    silentEl.play().catch(() => { silentEl = null; });
  }
  if (fresh && inMenu) { playMusic("Menu", 7); if (music) music.energy = 0.2; }
};
for (const ev of ["keydown", "pointerdown", "pointerup", "touchend", "click"]) window.addEventListener(ev, unlock, true);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !away && ctx && ctx.state !== "running") ctx.resume().catch(() => {}); });

// Away: the page loses focus or is hidden (another window or tab, the phone locks), or a run gets no input
// for a while. The game freezes and all sound stops until a key, tap or click brings it back.
const IDLE_MS = 30000;
let away = false, swallow = false, lastActive = performance.now();
function goAway() {
  if (away) return;
  away = true;
  $("away").style.display = "flex";
  if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
}
function comeBack() {
  if (!away || document.hidden) return;
  away = false; swallow = true;
  $("away").style.display = "none";
  lastActive = performance.now();
  if (ctx) ctx.resume().catch(() => {});
}
window.addEventListener("blur", goAway);
window.addEventListener("pagehide", goAway);
document.addEventListener("visibilitychange", () => { if (document.hidden) goAway(); });
for (const ev of ["pointermove", "touchmove", "wheel"]) window.addEventListener(ev, () => { lastActive = performance.now(); }, { passive: true });
/** A short silent WAV, made here. */
function silentWav(): string {
  const n = 4410, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  let bin = ""; for (const x of b) bin += String.fromCharCode(x);
  return "data:audio/wav;base64," + btoa(bin);
}

// Tapping the game beside the shop closes it.
$("stage").addEventListener("pointerdown", (e) => {
  if (!paused || confirming || inMenu || inHangar || inGallery) return;
  if ((e.target as HTMLElement).closest("#hangar, #confirm")) return;
  setPaused(false);
});
setupFullscreen();
if (touch.enabled && !fullscreenSupported) $("fshint").textContent = "Full screen on iPhone: Share, then Add to Home Screen, and start NEON from there.";
resize();
// Start once the saved data has been checked (signed scores and settings, see store.ts).
initStore().catch(() => {}).then(() => {
  musicMuted = getItem("neon.muted") === "1";
  skill = Number(getItem("neon.skill") ?? 1);
  menuIndex = Number(getItem("neon.menu") ?? 1);
  loadout = loadLoadout();
  openMenu();
  requestAnimationFrame(frameLoop);
});

// For automated checks: window.neon exposes a little state.
(window as unknown as { neon: unknown }).neon = {
  get game() { return game; }, get inMenu() { return inMenu; }, startLevel: (i: number) => { menuIndex = i; startLevel(); }, simulate,
  gallery: (i: number) => { galleryIndex = i; openGallery(); },
  lab: (i: number) => { openGallery(true); showEntry(i); },
  labDrawer: (hidden: boolean) => setDrawer(hidden),
  labWaves: (mode: number) => { labWaveMode = mode; applyLabWaves(); },
  labPhase: (p: number) => { if (game) { game.labPhase = p; showEntry(galleryIndex); } },
  hangar: () => { menuIndex = LEVELS.length; startLevel(); },
  touch,
  get loadout() { return loadout; },
  shop: () => shop, hangarPanel: () => hangar,
  get paused() { return paused; },
  get skill() { return skill; }, set skill(v: number) { skill = v; },
  /** For tests: what P does in a run. */
  togglePause: () => { if (game && !inMenu && !inGallery && !inHangar) setPaused(!paused); },
  /** For tests: one frame with the real keyboard input. */
  /** For tests: one whole frame (menus too) with the real input. */
  tick: (dt = 1 / 60) => { tick(dt); input.endFrame(); },
  step: () => { game?.update(1 / 60, input); input.endFrame(); if (!inGallery) updateHud(); },
  /** Whole frames (menus, HUD and all) for some seconds, for when the page isn't drawing. */
  frames: (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) { tick(1 / 60); input.endFrame(); } },
  /** For tests: run the gallery demo for some seconds, then draw once. */
  galleryRun: (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) game?.update(1 / 60, input); updateGalleryMsg(); render(); },
};
