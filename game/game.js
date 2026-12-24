"use strict";
/* ============================================================
   AETHERIA — Crystal Vale
   A complete open-world browser adventure in plain HTML/CSS/JS.
   No build step, no network calls, no external assets:
   every sprite is drawn with canvas paths and every sound is
   synthesized with WebAudio. Open index.html and play.
   ============================================================ */

// ---------------- Utilities ----------------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const TAU = Math.PI * 2;

// Deterministic RNG so the world is identical for every player.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261224);
const rand = (a, b) => a + rng() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];

// Smooth value-noise for biome blending and ground variation.
const NOISE_SIZE = 64, noiseGrid = [];
for (let i = 0; i < NOISE_SIZE * NOISE_SIZE; i++) noiseGrid.push(rng());
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const s = t => t * t * (3 - 2 * t);
  const g = (X, Y) => noiseGrid[((Y % NOISE_SIZE + NOISE_SIZE) % NOISE_SIZE) * NOISE_SIZE + ((X % NOISE_SIZE + NOISE_SIZE) % NOISE_SIZE)];
  return lerp(lerp(g(xi, yi), g(xi + 1, yi), s(xf)), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), s(xf)), s(yf));
}

// ---------------- World definition ----------------
const WORLD = 3600;                 // world is WORLD x WORLD pixels
const TILE = 60;
const VILLAGE = { x: 1800, y: 2380 };
const SHRINE = { x: 1800, y: 1560 };
const LAKE = { x: 2820, y: 2720, rx: 430, ry: 310 };

// Biome at a world position. Regions blend with noise at the edges.
function biomeAt(x, y) {
  const n = noise(x / 420, y / 420) * 260 - 130;
  const lakeD = Math.pow((x - LAKE.x) / LAKE.rx, 2) + Math.pow((y - LAKE.y) / LAKE.ry, 2);
  if (lakeD < 0.82) return "water";
  if (lakeD < 1.12) return "shore";
  if (y + n < 640) return "snow";                       // frozen north
  if (x + n > 2720 && y < 2350) return "desert";        // eastern dunes
  if (x - n < 760 && y > 2150) return "marsh";          // south-west marsh
  if (x - n < 1050 || (y + n < 1150 && x < 1900)) return "forest"; // western pines
  return "meadow";
}
const BIOME_COLORS = {
  meadow: ["#69b84e", "#62b047", "#71c155", "#5da843"],
  forest: ["#3f7d3a", "#397236", "#458740", "#356b31"],
  snow:   ["#eef4fb", "#e4eef9", "#f6fafd", "#dfeaf6"],
  desert: ["#ecd28f", "#e6c87e", "#f2daa0", "#e0bf72"],
  marsh:  ["#4d7a52", "#456f4a", "#557f57", "#406645"],
  shore:  ["#e8d9a8", "#e0cd96", "#efe2b4", "#dbc78c"],
  water:  ["#2e7fc2", "#2a76b8", "#3588cc", "#2770ae"]
};
const BIOME_NAMES = {
  meadow: "Sunmeadow", forest: "Pinewood Forest", snow: "Frostpeak North",
  desert: "Ember Dunes", marsh: "Gloomwater Marsh", shore: "Mirror Lake Shore",
  water: "Mirror Lake"
};

// Precompute ground tiles once.
const tiles = [];
for (let ty = 0; ty < WORLD / TILE; ty++) {
  tiles.push([]);
  for (let tx = 0; tx < WORLD / TILE; tx++) {
    const cx = tx * TILE + TILE / 2, cy = ty * TILE + TILE / 2;
    const b = biomeAt(cx, cy);
    const v = noise(tx / 3.1, ty / 3.1);
    tiles[ty].push({ biome: b, color: BIOME_COLORS[b][Math.min(3, Math.floor(v * 4))] });
  }
}

// ---------------- Entities ----------------
const obstacles = [];   // {x,y,r} circles the player cannot walk through
const decorations = []; // drawn scenery, sorted by y at render time
const houses = [];      // {x,y,w,h,color,roof}
const npcs = [];
const signs = [];
const chests = [];
const crystals = [];
const slimeSpawns = [];
let slimes = [];
let pickups = [];
let particles = [];
let floaters = [];      // floating text

function addObstacle(x, y, r) { obstacles.push({ x, y, r }); }
function clearOf(x, y, pad) {
  if (dist2(x, y, VILLAGE.x, VILLAGE.y) < 430 * 430) return false;
  if (dist2(x, y, SHRINE.x, SHRINE.y) < 240 * 240) return false;
  if (biomeAt(x, y) === "water") return false;
  for (const o of obstacles) if (dist2(x, y, o.x, o.y) < (o.r + pad) * (o.r + pad)) return false;
  return true;
}

function scatter(count, placer) {
  let placed = 0, guard = 0;
  while (placed < count && guard++ < count * 40) {
    const x = rand(90, WORLD - 90), y = rand(90, WORLD - 90);
    if (placer(x, y, biomeAt(x, y))) placed++;
  }
}

// Trees, pines, cacti, rocks, flowers, reeds, snowmen of the vale.
scatter(520, (x, y, b) => {
  if (b === "water" || b === "shore") return false;
  if (!clearOf(x, y, 26)) return false;
  if (b === "forest" || b === "meadow") {
    if (rng() < 0.82) { decorations.push({ kind: "tree", x, y, s: rand(0.85, 1.35), hue: rand(-8, 8) }); addObstacle(x, y + 6, 13); }
    else { decorations.push({ kind: "rock", x, y, s: rand(0.7, 1.3) }); addObstacle(x, y, 16); }
  } else if (b === "snow") {
    if (rng() < 0.75) { decorations.push({ kind: "pine", x, y, s: rand(0.9, 1.4) }); addObstacle(x, y + 6, 12); }
    else { decorations.push({ kind: "rock", x, y, s: rand(0.8, 1.5), snowy: true }); addObstacle(x, y, 17); }
  } else if (b === "desert") {
    if (rng() < 0.55) { decorations.push({ kind: "cactus", x, y, s: rand(0.8, 1.3) }); addObstacle(x, y, 12); }
    else if (rng() < 0.6) { decorations.push({ kind: "bones", x, y, s: rand(0.8, 1.2) }); }
    else { decorations.push({ kind: "rock", x, y, s: rand(0.7, 1.2), sandy: true }); addObstacle(x, y, 15); }
  } else if (b === "marsh") {
    if (rng() < 0.6) { decorations.push({ kind: "deadTree", x, y, s: rand(0.9, 1.3) }); addObstacle(x, y + 6, 12); }
    else decorations.push({ kind: "reeds", x, y, s: rand(0.8, 1.2) });
  }
  return true;
});
scatter(900, (x, y, b) => {  // ground detail, never blocks movement
  if (b === "meadow" || b === "forest") decorations.push({ kind: rng() < 0.5 ? "flower" : "grass", x, y, s: rand(0.7, 1.2), c: pick(["#ff8fb2", "#ffd75e", "#ffffff", "#c9a7ff"]) });
  else if (b === "marsh" || b === "shore") decorations.push({ kind: "reeds", x, y, s: rand(0.6, 1) });
  else if (b === "snow") decorations.push({ kind: "grass", x, y, s: rand(0.6, 1), c: "#cfe2f2" });
  else if (b === "desert") decorations.push({ kind: "grass", x, y, s: rand(0.6, 1), c: "#cbb26a" });
  else return false;
  return true;
});

// Village of Emberbrook.
const houseDefs = [
  { x: 1560, y: 2240, w: 150, h: 110, wall: "#f2e3c2", roof: "#b5533c" },
  { x: 1960, y: 2220, w: 160, h: 115, wall: "#e8dcc8", roof: "#7a4a8c" },
  { x: 1500, y: 2480, w: 140, h: 105, wall: "#f6ead0", roof: "#3c7a8c" },
  { x: 1990, y: 2500, w: 150, h: 110, wall: "#efe0c0", roof: "#b5533c" },
  { x: 1745, y: 2080, w: 170, h: 120, wall: "#f2e3c2", roof: "#8c5a2e" }
];
for (const h of houseDefs) {
  houses.push(h);
  addObstacle(h.x + h.w / 2, h.y + h.h / 2, Math.max(h.w, h.h) * 0.42);
}
// Village well + market stalls + lamps.
decorations.push({ kind: "well", x: 1800, y: 2380, s: 1 }); addObstacle(1800, 2380, 30);
decorations.push({ kind: "stall", x: 1660, y: 2400, s: 1, c: "#c94f6d" }); addObstacle(1660, 2400, 34);
decorations.push({ kind: "stall", x: 1945, y: 2405, s: 1, c: "#3c7a8c" }); addObstacle(1945, 2405, 34);
for (const [lx, ly] of [[1680, 2280], [1920, 2280], [1680, 2520], [1920, 2520], [1800, 2180]])
  decorations.push({ kind: "lamp", x: lx, y: ly, s: 1 });

// Sky Shrine: stone circle at the heart of the vale.
for (let i = 0; i < 8; i++) {
  const a = i / 8 * TAU;
  const x = SHRINE.x + Math.cos(a) * 150, y = SHRINE.y + Math.sin(a) * 150;
  decorations.push({ kind: "pillar", x, y, s: rand(0.95, 1.1) });
  addObstacle(x, y, 20);
}
decorations.push({ kind: "shrineAltar", x: SHRINE.x, y: SHRINE.y, s: 1 });
addObstacle(SHRINE.x, SHRINE.y, 34);

// The 12 Aether Crystals, spread across every region.
const crystalSpots = [
  [420, 420, "Frostpeak North"], [1500, 300, "Frostpeak North"], [2900, 480, "Frostpeak North"],
  [480, 1200, "Pinewood Forest"], [700, 1850, "Pinewood Forest"],
  [3100, 1100, "Ember Dunes"], [3250, 1950, "Ember Dunes"],
  [420, 2900, "Gloomwater Marsh"], [950, 3250, "Gloomwater Marsh"],
  [2450, 3050, "Mirror Lake Shore"], [1300, 2950, "Sunmeadow"], [2350, 1750, "Sunmeadow"]
];
crystalSpots.forEach(([x, y, region], i) => crystals.push({ id: i, x, y, region, taken: false, bob: rng() * TAU }));

// Treasure chests with bonus loot.
[[900, 900], [2600, 800], [3300, 1500], [600, 2500], [1500, 3300], [2700, 3300], [2100, 900], [1150, 1500]]
  .forEach(([x, y], i) => { chests.push({ id: i, x, y, opened: false }); addObstacle(x, y, 20); });

// Signs the player can read.
signs.push(
  { x: 1800, y: 2620, title: "Emberbrook", lines: ["Emberbrook — population 6, plus you.", "North: Sky Shrine & Frostpeak. East: Ember Dunes.", "West: Pinewood & Gloomwater Marsh. South-east: Mirror Lake."] },
  { x: 1800, y: 1760, title: "Sky Shrine", lines: ["The Sky Shrine. When all 12 Aether Crystals are gathered,", "stand before the altar and the vale will be whole again."] },
  { x: 2620, y: 1500, title: "Ember Dunes", lines: ["Beware: dune slimes bask in the heat.", "Merchant Zara keeps a camp by the oasis shore."] },
  { x: 1250, y: 760, title: "Frostpeak North", lines: ["Frost slimes ahead. Sprint (Shift) to cross the snowfields quickly.", "Old Odde the hermit lives somewhere up here."] },
  { x: 980, y: 2380, title: "Gloomwater Marsh", lines: ["The marsh glows at night. So do its slimes.", "Watch your step — and your hearts."] }
);
for (const s of signs) { decorations.push({ kind: "sign", x: s.x, y: s.y, s: 1 }); addObstacle(s.x, s.y, 10); }

// Villagers and wanderers. Dialog can react to quest progress.
npcs.push(
  { name: "Elder Mira", role: "elder", x: 1800, y: 2300, homeX: 1800, homeY: 2300, color: "#7a4a8c", hair: "#e8e8f0", wander: 60 },
  { name: "Bram the Smith", role: "smith", x: 2050, y: 2380, homeX: 2050, homeY: 2380, color: "#8c5a2e", hair: "#4a3220", wander: 50 },
  { name: "Sella the Innkeeper", role: "inn", x: 1600, y: 2380, homeX: 1600, homeY: 2380, color: "#c94f6d", hair: "#2e2e3a", wander: 50 },
  { name: "Finn the Fisher", role: "fisher", x: 2480, y: 2620, homeX: 2480, homeY: 2620, color: "#3c7a8c", hair: "#d8a03c", wander: 70 },
  { name: "Zara the Merchant", role: "merchant", x: 3060, y: 2380, homeX: 3060, homeY: 2380, color: "#d8912a", hair: "#1e1e28", wander: 60 },
  { name: "Odde the Hermit", role: "hermit", x: 1500, y: 430, homeX: 1500, homeY: 430, color: "#5a6e8c", hair: "#f0f0f0", wander: 80 }
);
for (const n of npcs) { n.dir = 1; n.phase = rng() * TAU; n.tx = n.x; n.ty = n.y; n.wait = rand(0, 3); }

// Slime spawn points per biome (they respawn, so the world stays lively).
scatter(30, (x, y, b) => {
  if (b === "water" || b === "shore") return false;
  if (dist2(x, y, VILLAGE.x, VILLAGE.y) < 520 * 520) return false;
  if (dist2(x, y, SHRINE.x, SHRINE.y) < 300 * 300) return false;
  slimeSpawns.push({ x, y, biome: b });
  return true;
});
const SLIME_TYPES = {
  meadow: { color: "#58c95e", dark: "#37913f", hp: 2, speed: 62, dmg: 1, xp: 6 },
  forest: { color: "#3fae6a", dark: "#26734a", hp: 3, speed: 66, dmg: 1, xp: 8 },
  snow:   { color: "#7fd4f2", dark: "#4a9ec4", hp: 3, speed: 58, dmg: 1, xp: 10 },
  desert: { color: "#f2b04a", dark: "#c47e26", hp: 3, speed: 78, dmg: 1, xp: 10 },
  marsh:  { color: "#9a6ae0", dark: "#6d42b8", hp: 4, speed: 70, dmg: 2, xp: 14 },
  shore:  { color: "#58c95e", dark: "#37913f", hp: 2, speed: 62, dmg: 1, xp: 6 }
};
function spawnSlime(sp) {
  const t = SLIME_TYPES[sp.biome] || SLIME_TYPES.meadow;
  return {
    x: sp.x + rand(-40, 40), y: sp.y + rand(-40, 40), spawn: sp, biome: sp.biome,
    hp: t.hp, maxHp: t.hp, speed: t.speed * rand(0.9, 1.1), dmg: t.dmg, xp: t.xp,
    color: t.color, dark: t.dark, vx: 0, vy: 0, hop: rng() * TAU,
    state: "idle", tx: sp.x, ty: sp.y, wait: rand(0, 2), flash: 0, dead: false, respawn: 0
  };
}

// ---------------- Audio (all synthesized, no files) ----------------
let audioCtx = null, soundOn = true;
function initAudio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (!audioCtx || !soundOn) return;
  const t0 = audioCtx.currentTime + (delay || 0);
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = type || "sine"; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol || 0.12, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}
const sfx = {
  swing() { tone(700, 0.12, "sawtooth", 0.04, 180); },
  hit() { tone(220, 0.1, "square", 0.1, 90); },
  slimeDie() { tone(520, 0.22, "sine", 0.14, 70); tone(780, 0.18, "triangle", 0.08, 140, 0.05); },
  hurt() { tone(160, 0.2, "sawtooth", 0.14, 70); },
  coin() { tone(1180, 0.09, "square", 0.06); tone(1560, 0.14, "square", 0.06, null, 0.07); },
  heart() { tone(660, 0.14, "sine", 0.12); tone(880, 0.2, "sine", 0.12, null, 0.1); },
  crystal() { [880, 1174, 1568, 2093].forEach((f, i) => tone(f, 0.35, "sine", 0.12, null, i * 0.09)); },
  chest() { [523, 659, 784].forEach((f, i) => tone(f, 0.25, "triangle", 0.12, null, i * 0.08)); },
  levelup() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, "triangle", 0.13, null, i * 0.1)); },
  talk() { tone(440 + Math.random() * 160, 0.07, "square", 0.035); },
  win() { [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, 0.55, "triangle", 0.14, null, i * 0.14)); },
  bird() { const f = 2200 + Math.random() * 900; tone(f, 0.09, "sine", 0.025, f * 1.25); tone(f * 1.1, 0.08, "sine", 0.02, f * 0.9, 0.13); }
};

// ---------------- Game state ----------------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const minimap = document.getElementById("minimap");
const mmCtx = minimap.getContext("2d");
let viewW = 0, viewH = 0, DPR = 1;

const player = {
  x: VILLAGE.x, y: VILLAGE.y + 120, r: 16, speed: 215,
  dirX: 0, dirY: 1, facing: Math.PI / 2, moving: false, walkPhase: 0,
  hp: 10, maxHp: 10, stamina: 100, level: 1, xp: 0, xpNext: 40,
  coins: 0, kills: 0, crystals: 0, attackCd: 0, attackAnim: 0, iframes: 0
};
const game = {
  mode: "title",           // title | play | pause | dialog | win | dead
  time: 0,                 // seconds played this run
  dayLength: 300,          // full day/night cycle in seconds
  dayTime: 0.32,           // 0..1, 0.25 = sunrise-ish morning start
  day: 1, talkedToElder: false, won: false, keepExploring: false,
  biome: "meadow", biomeToastCd: 0, rain: 0, rainTimer: 40, birdTimer: 4,
  shake: 0, saveTimer: 0
};
const camera = { x: player.x, y: player.y };
const keys = {};
const touch = { active: false, dx: 0, dy: 0, sprint: false };
let dialogState = null;    // {name, lines, index, onDone}
let toastTimer = null;

function resetWorld() {
  player.x = VILLAGE.x; player.y = VILLAGE.y + 120;
  player.hp = player.maxHp = 10; player.stamina = 100;
  player.level = 1; player.xp = 0; player.xpNext = 40;
  player.coins = 0; player.kills = 0; player.crystals = 0;
  player.attackCd = 0; player.iframes = 0;
  crystals.forEach(c => c.taken = false);
  chests.forEach(c => c.opened = false);
  slimes = slimeSpawns.map(spawnSlime);
  pickups = []; particles = []; floaters = [];
  game.time = 0; game.dayTime = 0.32; game.day = 1;
  game.talkedToElder = false; game.won = false; game.keepExploring = false;
  camera.x = player.x; camera.y = player.y;
  updateHUD(); updateObjective();
}

// Optional local save (same-device only, never leaves the browser).
const SAVE_KEY = "aetheria-crystal-vale-save-v1";
function saveGame() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      x: player.x, y: player.y, hp: player.hp, maxHp: player.maxHp,
      level: player.level, xp: player.xp, xpNext: player.xpNext,
      coins: player.coins, kills: player.kills,
      crystals: crystals.map(c => c.taken), chests: chests.map(c => c.opened),
      talkedToElder: game.talkedToElder, day: game.day, time: game.time
    }));
  } catch (e) { /* storage unavailable: play session-only */ }
}
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    resetWorld();
    player.x = clamp(s.x, 60, WORLD - 60); player.y = clamp(s.y, 60, WORLD - 60);
    player.hp = s.hp; player.maxHp = s.maxHp; player.level = s.level;
    player.xp = s.xp; player.xpNext = s.xpNext; player.coins = s.coins; player.kills = s.kills;
    crystals.forEach((c, i) => c.taken = !!s.crystals[i]);
    player.crystals = crystals.filter(c => c.taken).length;
    chests.forEach((c, i) => c.opened = !!s.chests[i]);
    game.talkedToElder = !!s.talkedToElder; game.day = s.day || 1; game.time = s.time || 0;
    camera.x = player.x; camera.y = player.y;
    updateHUD(); updateObjective();
    return true;
  } catch (e) { return false; }
}
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }

// ---------------- HUD / UI ----------------
const $ = id => document.getElementById(id);
function updateHUD() {
  let hearts = "";
  for (let i = 0; i < player.maxHp / 2; i++) {
    const v = player.hp - i * 2;
    hearts += `<span class="${v >= 2 ? "heart-full" : "heart-empty"}">${v === 1 ? "♥" : "♥"}</span>`;
    if (v === 1) hearts = hearts.replace(/♥<\/span>$/, "♡</span>");
  }
  $("hearts").innerHTML = hearts;
  $("stamina-fill").style.width = clamp(player.stamina, 0, 100) + "%";
  $("stat-crystals").textContent = `◆ ${player.crystals}/12`;
  $("stat-coins").textContent = `● ${player.coins}`;
  $("stat-kills").textContent = `✦ ${player.kills}`;
}
function objectiveText() {
  if (game.won) return "✦ The Crystal Vale is whole again — explore freely!";
  if (!game.talkedToElder) return "Talk to Elder Mira in Emberbrook (E)";
  if (player.crystals < 12) return `Recover the Aether Crystals — ${player.crystals}/12 found (◆ on minimap)`;
  return "All 12 crystals found! Carry them to the Sky Shrine altar (north of Emberbrook)";
}
function updateObjective() { $("objective").textContent = objectiveText(); }
function toast(msg, ms) {
  const el = $("toast");
  el.textContent = msg; el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), ms || 3200);
}
function floater(x, y, text, color) {
  floaters.push({ x, y, text, color: color || "#fff", life: 1.15, vy: -46 });
}
function burst(x, y, color, n, speed) {
  for (let i = 0; i < (n || 14); i++) {
    const a = Math.random() * TAU, sp = (speed || 130) * (0.35 + Math.random() * 0.85);
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: rand(0.35, 0.8), maxLife: 0.8, color, size: rand(2, 4.6), grav: 260 });
  }
}

// ---------------- Dialog ----------------
function npcLines(npc) {
  const c = player.crystals;
  switch (npc.role) {
    case "elder":
      if (!game.talkedToElder) return [
        "Ah, a traveler with a sword and kind eyes. You felt the sky-quake too, yes?",
        "The Aether Crystal shattered into 12 shards, scattered across every corner of the vale.",
        "Recover them all — the ◆ marks on your map show where their light still burns — then bring them to the Sky Shrine, north of here.",
        "Talk to everyone. Bram, Sella, Finn, Zara, old Odde… each knows a corner of this vale. And mind the slimes, dear."
      ];
      if (c < 12) return [`${c} of 12 shards recovered. The vale already breathes easier.`, "Check your minimap for the remaining ◆ marks, and rest at Sella's inn if you're hurt."];
      return ["All twelve! The shrine altar awaits you, hero. Go — restore the vale!"];
    case "smith":
      return [
        "Name's Bram. That sword of yours? Space or J to swing it. Click works too.",
        "Slimes hop straight at you — sidestep, then strike. Marsh slimes hit twice as hard, mind.",
        "Every slime you fell makes you stronger. Level up, and your heart grows with you."
      ];
    case "inn":
      if (player.hp < player.maxHp && player.coins >= 5) return ["You look half-melted, love. Five coins for a hot meal and a soft bed?", "There we go — good as new. (Healed for 5 coins)"];
      if (player.hp < player.maxHp) return ["You're hurt, love, but a meal costs 5 coins. Slimes and chests are full of them."];
      return ["Welcome to the Emberbrook inn! Hurt out there? Come back and I'll patch you up for 5 coins.", "Chests hide in odd corners of the vale. Worth opening every one."];
    case "fisher":
      return [
        "Finn. I fish Mirror Lake. Saw a crystal shard splash down on the south shore, plain as day.",
        "Another glitters in the Sunmeadow south-west of here. And the lake slimes? Barely a bother."
      ];
    case "merchant":
      return [
        "Zara, trader of the Ember Dunes. Two shards fell in my desert — north-east and far east.",
        "Dune slimes are fast, darling. Sprint with Shift, but watch your stamina bar."
      ];
    case "hermit":
      return [
        "Odde. I live where the world turns white. Three shards sleep in Frostpeak, traveler.",
        "Frost slimes are slow but sturdy. And at night, everything out there moves a little faster…"
      ];
  }
  return ["Safe travels!"];
}
function startDialog(name, lines, onDone) {
  dialogState = { name, lines, index: 0, onDone: onDone || null };
  game.mode = "dialog";
  $("dialog-name").textContent = name;
  $("dialog-text").textContent = lines[0];
  $("dialog").classList.remove("hidden");
  sfx.talk();
}
function advanceDialog() {
  if (!dialogState) return;
  dialogState.index++;
  if (dialogState.index >= dialogState.lines.length) {
    const done = dialogState.onDone;
    dialogState = null;
    $("dialog").classList.add("hidden");
    game.mode = "play";
    if (done) done();
  } else {
    $("dialog-text").textContent = dialogState.lines[dialogState.index];
    sfx.talk();
  }
}

// ---------------- Gameplay ----------------
function gainXP(amount) {
  player.xp += amount;
  while (player.xp >= player.xpNext) {
    player.xp -= player.xpNext;
    player.level++;
    player.xpNext = Math.floor(player.xpNext * 1.45);
    if (player.level % 2 === 0 && player.maxHp < 20) player.maxHp += 2;
    player.hp = player.maxHp;
    floater(player.x, player.y - 44, `LEVEL ${player.level}!`, "#ffd75e");
    burst(player.x, player.y, "#ffd75e", 26, 170);
    toast(`Level ${player.level}! Fully healed${player.level % 2 === 0 ? ", max health up" : ""}.`);
    sfx.levelup();
  }
  updateHUD();
}
function hurtPlayer(dmg, fromX, fromY) {
  if (player.iframes > 0 || game.mode !== "play") return;
  player.hp -= dmg;
  player.iframes = 1.0;
  game.shake = 7;
  const a = Math.atan2(player.y - fromY, player.x - fromX);
  player.x += Math.cos(a) * 26; player.y += Math.sin(a) * 26;
  burst(player.x, player.y, "#ff4d6d", 10, 120);
  sfx.hurt(); updateHUD();
  if (player.hp <= 0) {
    player.hp = 0;
    game.mode = "dead";
    $("death-screen").classList.remove("hidden");
    saveGame();
  }
}
function collide(x, y, r, fromX, fromY) {
  if (x < 46 + r || y < 46 + r || x > WORLD - 46 - r || y > WORLD - 46 - r) return true;
  // Water blocks entry, but never traps an entity already in it (knockback).
  if (biomeAt(x, y) === "water" && biomeAt(fromX, fromY) !== "water") return true;
  for (const o of obstacles) {
    const rr = o.r + r - 4;
    const dNew = dist2(x, y, o.x, o.y);
    if (dNew < rr * rr) {
      // Already inside this obstacle's radius: allow moving away from it
      // so knockback or spawning can never wedge an entity in place.
      const dFrom = dist2(fromX, fromY, o.x, o.y);
      if (dFrom < rr * rr && dNew >= dFrom) continue;
      return true;
    }
  }
  return false;
}
function moveEntity(e, dx, dy, r) {
  if (!collide(e.x + dx, e.y, r, e.x, e.y)) e.x += dx;
  if (!collide(e.x, e.y + dy, r, e.x, e.y)) e.y += dy;
}

function attack() {
  if (player.attackCd > 0 || game.mode !== "play") return;
  player.attackCd = 0.34; player.attackAnim = 0.2;
  sfx.swing();
  const range = 78;
  for (const s of slimes) {
    if (s.dead) continue;
    const d = Math.sqrt(dist2(player.x, player.y, s.x, s.y));
    if (d > range + 20) continue;
    const ang = Math.atan2(s.y - player.y, s.x - player.x);
    let diff = Math.abs(ang - player.facing);
    if (diff > Math.PI) diff = TAU - diff;
    if (diff > 1.25 && d > 34) continue;
    s.hp -= 1; s.flash = 0.14; s.state = "chase";
    s.vx += Math.cos(ang) * 260; s.vy += Math.sin(ang) * 260;
    floater(s.x, s.y - 30, "1", "#ffffff");
    burst(s.x, s.y, s.color, 8, 110);
    sfx.hit();
    if (s.hp <= 0) killSlime(s);
  }
}
function killSlime(s) {
  s.dead = true; s.respawn = 26;
  player.kills++;
  burst(s.x, s.y, s.color, 22, 160);
  floater(s.x, s.y - 36, `+${s.xp} XP`, "#c9a7ff");
  sfx.slimeDie();
  gainXP(s.xp);
  const roll = Math.random();
  if (roll < 0.34) pickups.push({ kind: "coin", x: s.x + rand(-14, 14), y: s.y + rand(-10, 10), vx: rand(-40, 40), vy: rand(-60, -10), bob: rng() * TAU });
  else if (roll < 0.5) pickups.push({ kind: "heart", x: s.x, y: s.y, vx: 0, vy: -30, bob: rng() * TAU });
  updateHUD();
}

function nearestInteractable() {
  let best = null, bestD = 92 * 92;
  for (const n of npcs) {
    const d = dist2(player.x, player.y, n.x, n.y);
    if (d < bestD) { bestD = d; best = { kind: "npc", obj: n, label: `Press E to talk to ${n.name}` }; }
  }
  for (const s of signs) {
    const d = dist2(player.x, player.y, s.x, s.y);
    if (d < bestD) { bestD = d; best = { kind: "sign", obj: s, label: "Press E to read the sign" }; }
  }
  for (const c of chests) {
    if (c.opened) continue;
    const d = dist2(player.x, player.y, c.x, c.y);
    if (d < bestD) { bestD = d; best = { kind: "chest", obj: c, label: "Press E to open the chest" }; }
  }
  return best;
}
function interact() {
  const target = nearestInteractable();
  if (!target) return;
  if (target.kind === "npc") {
    const npc = target.obj;
    player.facing = Math.atan2(npc.y - player.y, npc.x - player.x);
    startDialog(npc.name, npcLines(npc), () => {
      if (npc.role === "elder" && !game.talkedToElder) {
        game.talkedToElder = true; updateObjective(); saveGame();
        toast("Quest updated: recover the 12 Aether Crystals ◆");
      }
      if (npc.role === "inn" && player.hp < player.maxHp && player.coins >= 5) {
        player.coins -= 5; player.hp = player.maxHp;
        burst(player.x, player.y, "#ff8fb2", 18, 120); sfx.heart(); updateHUD(); saveGame();
      }
    });
  } else if (target.kind === "sign") {
    startDialog("🪧 " + target.obj.title, target.obj.lines);
  } else if (target.kind === "chest") {
    const chest = target.obj;
    chest.opened = true;
    const coins = randInt(8, 18);
    player.coins += coins;
    if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 2);
    floater(chest.x, chest.y - 40, `+${coins} coins`, "#ffd75e");
    burst(chest.x, chest.y - 10, "#ffd75e", 24, 150);
    toast(`Chest opened: +${coins} coins${player.hp < player.maxHp ? " and a little healing" : ""}!`);
    sfx.chest(); updateHUD(); saveGame();
  }
}

function checkShrineWin() {
  if (game.won || player.crystals < 12) return;
  if (dist2(player.x, player.y, SHRINE.x, SHRINE.y) < 120 * 120) {
    game.won = true;
    game.mode = "win";
    const mins = Math.floor(game.time / 60), secs = Math.floor(game.time % 60);
    $("win-stats").innerHTML =
      `You restored the Aether Crystal in <b>${mins}m ${secs}s</b> of exploring, ` +
      `reaching <b>level ${player.level}</b>, defeating <b>${player.kills} slimes</b> ` +
      `and gathering <b>${player.coins} coins</b> across ${game.day} day${game.day > 1 ? "s" : ""} in the vale.`;
    $("win-screen").classList.remove("hidden");
    for (let i = 0; i < 5; i++)
      setTimeout(() => burst(SHRINE.x + rand(-160, 160), SHRINE.y + rand(-140, 60), pick(["#7df0ff", "#ffd75e", "#ff8fb2", "#b6f09c"]), 30, 220), i * 220);
    sfx.win(); updateObjective(); saveGame();
  }
}

function update(dt) {
  // Clock / day-night
  game.time += dt;
  const prevDayTime = game.dayTime;
  game.dayTime = (game.dayTime + dt / game.dayLength) % 1;
  if (game.dayTime < prevDayTime) { game.day++; toast(`☀ Day ${game.day} dawns over the vale`); }
  const isDay = game.dayTime > 0.22 && game.dayTime < 0.78;
  game.birdTimer -= dt;
  if (isDay && game.birdTimer <= 0) { sfx.bird(); game.birdTimer = rand(3, 9); }
  game.rainTimer -= dt;
  if (game.rainTimer <= 0) { game.rain = game.rain > 0 ? 0 : rand(18, 34); game.rainTimer = rand(45, 95); }
  if (game.rain > 0) game.rain -= dt;

  // Player movement
  let mx = 0, my = 0;
  if (keys["KeyA"] || keys["ArrowLeft"]) mx -= 1;
  if (keys["KeyD"] || keys["ArrowRight"]) mx += 1;
  if (keys["KeyW"] || keys["ArrowUp"]) my -= 1;
  if (keys["KeyS"] || keys["ArrowDown"]) my += 1;
  if (touch.active && (Math.abs(touch.dx) > 0.15 || Math.abs(touch.dy) > 0.15)) { mx = touch.dx; my = touch.dy; }
  const len = Math.hypot(mx, my);
  player.moving = len > 0.1;
  const wantSprint = (keys["ShiftLeft"] || keys["ShiftRight"] || touch.sprint) && player.moving;
  const sprinting = wantSprint && player.stamina > 1;
  if (sprinting) player.stamina = Math.max(0, player.stamina - 30 * dt);
  else player.stamina = Math.min(100, player.stamina + 20 * dt);
  if (player.moving) {
    const nx = mx / (len || 1), ny = my / (len || 1);
    player.dirX = nx; player.dirY = ny;
    player.facing = Math.atan2(ny, nx);
    const speed = player.speed * (sprinting ? 1.55 : 1);
    moveEntity(player, nx * speed * dt, ny * speed * dt, player.r);
    player.walkPhase += dt * (sprinting ? 13 : 9.5);
    if (Math.random() < dt * 7)
      particles.push({ x: player.x + rand(-8, 8), y: player.y + 16, vx: rand(-14, 14), vy: rand(-26, -8), life: 0.4, maxLife: 0.4, color: "rgba(255,255,255,0.5)", size: rand(2, 3.6), grav: -30 });
  }
  player.attackCd = Math.max(0, player.attackCd - dt);
  player.attackAnim = Math.max(0, player.attackAnim - dt);
  player.iframes = Math.max(0, player.iframes - dt);
  game.shake = Math.max(0, game.shake - dt * 26);

  // Region discovery toast
  const b = biomeAt(player.x, player.y);
  game.biomeToastCd -= dt;
  if (b !== game.biome && b !== "water" && game.biomeToastCd <= 0) {
    game.biome = b; game.biomeToastCd = 6;
    toast("📍 " + BIOME_NAMES[b], 2200);
  } else if (b !== "water") game.biome = b;

  // Crystals
  for (const c of crystals) {
    if (c.taken) continue;
    if (dist2(player.x, player.y, c.x, c.y) < 44 * 44) {
      c.taken = true; player.crystals++;
      burst(c.x, c.y - 16, "#7df0ff", 34, 200);
      floater(c.x, c.y - 52, "◆ AETHER CRYSTAL", "#7df0ff");
      toast(player.crystals >= 12
        ? "◆ All 12 crystals! Return to the Sky Shrine altar!"
        : `◆ Aether Crystal recovered (${player.crystals}/12) — ${c.region}`);
      sfx.crystal(); gainXP(15); updateHUD(); updateObjective(); saveGame();
    }
  }
  checkShrineWin();

  // NPC wandering
  for (const n of npcs) {
    n.wait -= dt;
    const d = Math.hypot(n.tx - n.x, n.ty - n.y);
    if (d < 6 || n.wait < -6) {
      n.tx = n.homeX + rand(-n.wander, n.wander);
      n.ty = n.homeY + rand(-n.wander, n.wander);
      n.wait = rand(1.5, 4.5);
    } else if (n.wait <= 0) {
      const a = Math.atan2(n.ty - n.y, n.tx - n.x);
      n.dir = Math.cos(a) >= 0 ? 1 : -1;
      n.phase += dt * 7;
      moveEntity(n, Math.cos(a) * 42 * dt, Math.sin(a) * 42 * dt, 14);
    }
  }

  // Slimes
  const nightBoost = isDay ? 1 : 1.18;
  for (const s of slimes) {
    if (s.dead) {
      s.respawn -= dt;
      if (s.respawn <= 0 && dist2(player.x, player.y, s.spawn.x, s.spawn.y) > 620 * 620) {
        Object.assign(s, spawnSlime(s.spawn));
      }
      continue;
    }
    s.flash = Math.max(0, s.flash - dt);
    s.hop += dt * (s.state === "chase" ? 9 : 5);
    const pd = Math.sqrt(dist2(player.x, player.y, s.x, s.y));
    if (pd < 300) s.state = "chase";
    else if (pd > 460) s.state = "idle";
    let vx = 0, vy = 0;
    if (s.state === "chase") {
      const a = Math.atan2(player.y - s.y, player.x - s.x);
      const hopBoost = 0.55 + Math.abs(Math.sin(s.hop)) * 0.75;
      vx = Math.cos(a) * s.speed * nightBoost * hopBoost;
      vy = Math.sin(a) * s.speed * nightBoost * hopBoost;
      if (pd < 40) hurtPlayer(s.dmg, s.x, s.y);
    } else {
      s.wait -= dt;
      if (Math.hypot(s.tx - s.x, s.ty - s.y) < 8 || s.wait < -5) {
        s.tx = s.spawn.x + rand(-170, 170); s.ty = s.spawn.y + rand(-170, 170);
        s.wait = rand(1, 3.5);
      } else if (s.wait <= 0) {
        const a = Math.atan2(s.ty - s.y, s.tx - s.x);
        vx = Math.cos(a) * s.speed * 0.4; vy = Math.sin(a) * s.speed * 0.4;
      }
    }
    s.vx *= Math.pow(0.0015, dt); s.vy *= Math.pow(0.0015, dt); // knockback decay
    moveEntity(s, (vx + s.vx) * dt, (vy + s.vy) * dt, 15);
  }

  // Pickups (magnet toward player)
  for (const p of pickups) {
    p.bob += dt * 5;
    const d = Math.sqrt(dist2(player.x, player.y, p.x, p.y));
    if (d < 110) {
      const a = Math.atan2(player.y - p.y, player.x - p.x);
      p.vx += Math.cos(a) * 900 * dt; p.vy += Math.sin(a) * 900 * dt;
    }
    p.vx *= Math.pow(0.01, dt); p.vy *= Math.pow(0.01, dt);
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (d < 30) {
      p.collected = true;
      if (p.kind === "coin") { player.coins++; floater(player.x, player.y - 34, "+1 coin", "#ffd75e"); sfx.coin(); }
      else { player.hp = Math.min(player.maxHp, player.hp + 2); floater(player.x, player.y - 34, "+1 ♥", "#ff8fb2"); sfx.heart(); }
      updateHUD();
    }
  }
  pickups = pickups.filter(p => !p.collected);

  // Particles & floaters
  for (const p of particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav || 0) * dt;
  }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaters) { f.life -= dt; f.y += f.vy * dt; }
  floaters = floaters.filter(f => f.life > 0);

  // Camera follow
  camera.x = lerp(camera.x, player.x, 1 - Math.pow(0.001, dt));
  camera.y = lerp(camera.y, player.y, 1 - Math.pow(0.001, dt));

  // Interact hint + periodic autosave
  const target = nearestInteractable();
  const hint = $("interact-hint");
  if (target) { hint.textContent = target.label; hint.classList.remove("hidden"); }
  else hint.classList.add("hidden");
  $("stamina-fill").style.width = clamp(player.stamina, 0, 100) + "%";
  game.saveTimer -= dt;
  if (game.saveTimer <= 0) { game.saveTimer = 12; saveGame(); }
}

// ---------------- Rendering ----------------
function drawGround(camX, camY) {
  const x0 = Math.max(0, Math.floor((camX - viewW / 2) / TILE));
  const y0 = Math.max(0, Math.floor((camY - viewH / 2) / TILE));
  const x1 = Math.min(WORLD / TILE - 1, Math.ceil((camX + viewW / 2) / TILE));
  const y1 = Math.min(WORLD / TILE - 1, Math.ceil((camY + viewH / 2) / TILE));
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      ctx.fillStyle = tiles[ty][tx].color;
      ctx.fillRect(tx * TILE - camX + viewW / 2, ty * TILE - camY + viewH / 2, TILE + 1, TILE + 1);
    }
  // Village plaza + paths
  ctx.fillStyle = "#d9c49a";
  ctx.beginPath(); ctx.ellipse(VILLAGE.x - camX + viewW / 2, VILLAGE.y - camY + viewH / 2, 300, 230, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = "#cbb483"; ctx.lineWidth = 34; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(VILLAGE.x - camX + viewW / 2, VILLAGE.y - 200 - camY + viewH / 2);
  ctx.lineTo(SHRINE.x - camX + viewW / 2, SHRINE.y + 190 - camY + viewH / 2);
  ctx.stroke();
  ctx.beginPath(); ctx.ellipse(SHRINE.x - camX + viewW / 2, SHRINE.y - camY + viewH / 2, 195, 195, 0, 0, TAU);
  ctx.fillStyle = "#b9c4d4"; ctx.fill();
  ctx.beginPath(); ctx.ellipse(SHRINE.x - camX + viewW / 2, SHRINE.y - camY + viewH / 2, 165, 165, 0, 0, TAU);
  ctx.fillStyle = "#cdd7e6"; ctx.fill();
  // Lake sparkle
  const t = performance.now() / 900;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399 + Math.sin(t + i) * 0.14, rr = ((i * 137) % 100) / 100;
    const lx = LAKE.x + Math.cos(a) * LAKE.rx * 0.78 * rr - camX + viewW / 2;
    const ly = LAKE.y + Math.sin(a) * LAKE.ry * 0.78 * rr - camY + viewH / 2;
    if (lx > -20 && lx < viewW + 20 && ly > -20 && ly < viewH + 20)
      ctx.fillRect(lx, ly, 16 + 8 * Math.sin(t * 2 + i), 2.5);
  }
  // World edge mountains
  ctx.fillStyle = "#5a6e8c";
  const edge = 44;
  ctx.fillRect(0, 0, viewW, Math.max(0, edge - camY + viewH / 2));
  ctx.fillRect(0, Math.min(viewH, WORLD - edge - camY + viewH / 2), viewW, viewH);
  ctx.fillRect(0, 0, Math.max(0, edge - camX + viewW / 2), viewH);
  ctx.fillRect(Math.min(viewW, WORLD - edge - camX + viewW / 2), 0, viewW, viewH);
}

function shadow(x, y, rx) {
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.36, 0, 0, TAU); ctx.fill();
}
function drawDecoration(d, sx, sy, t) {
  const s = d.s || 1;
  switch (d.kind) {
    case "flower":
      ctx.strokeStyle = "#3f7d3a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 8 * s); ctx.stroke();
      ctx.fillStyle = d.c; ctx.beginPath(); ctx.arc(sx, sy - 10 * s, 4 * s, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff3b0"; ctx.beginPath(); ctx.arc(sx, sy - 10 * s, 1.8 * s, 0, TAU); ctx.fill();
      break;
    case "grass":
      ctx.strokeStyle = d.c || "#4e9440"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(sx + i * 4 * s, sy);
        ctx.quadraticCurveTo(sx + i * 6 * s, sy - 9 * s, sx + i * 8 * s + Math.sin(t * 2 + d.x) * 2, sy - 14 * s);
        ctx.stroke();
      }
      break;
    case "reeds":
      ctx.strokeStyle = "#5d8a4e"; ctx.lineWidth = 2.4; ctx.lineCap = "round";
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(sx + i * 4, sy);
        ctx.lineTo(sx + i * 5 + Math.sin(t * 1.6 + d.x + i) * 3, sy - 26 * s); ctx.stroke();
      }
      ctx.fillStyle = "#8c5a2e"; ctx.fillRect(sx - 2, sy - 32 * s, 4, 10 * s);
      break;
    case "tree": {
      shadow(sx, sy + 8, 26 * s);
      ctx.fillStyle = "#6e4a26"; ctx.fillRect(sx - 5 * s, sy - 16 * s, 10 * s, 24 * s);
      const sway = Math.sin(t * 1.3 + d.x * 0.05) * 2;
      for (const [ox, oy, r, col] of [[0, -52, 30, "#2f6e33"], [-20, -36, 22, "#37803c"], [20, -36, 22, "#37803c"], [0, -38, 24, "#41934a"]]) {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(sx + ox * s + sway, sy + oy * s, r * s, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = "rgba(255,120,140,0.85)";
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(sx + Math.sin(d.x + i * 2.4) * 20 * s + sway, sy - 44 * s + Math.cos(d.y + i * 1.7) * 14 * s, 3 * s, 0, TAU); ctx.fill(); }
      break;
    }
    case "pine": {
      shadow(sx, sy + 8, 22 * s);
      ctx.fillStyle = "#5a3d20"; ctx.fillRect(sx - 4 * s, sy - 12 * s, 8 * s, 20 * s);
      for (let i = 0; i < 3; i++) {
        const w = (34 - i * 8) * s, yBase = sy - (10 + i * 22) * s;
        ctx.fillStyle = i % 2 ? "#27684a" : "#2f7a56";
        ctx.beginPath(); ctx.moveTo(sx - w, yBase); ctx.lineTo(sx + w, yBase); ctx.lineTo(sx, yBase - 34 * s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath(); ctx.moveTo(sx - w * 0.45, yBase - 17 * s); ctx.lineTo(sx + w * 0.45, yBase - 17 * s); ctx.lineTo(sx, yBase - 34 * s); ctx.closePath(); ctx.fill();
      }
      break;
    }
    case "deadTree":
      shadow(sx, sy + 8, 20 * s);
      ctx.strokeStyle = "#4a4038"; ctx.lineWidth = 6 * s; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(sx, sy + 6); ctx.quadraticCurveTo(sx + 4 * s, sy - 30 * s, sx - 2 * s, sy - 56 * s); ctx.stroke();
      ctx.lineWidth = 3.4 * s;
      ctx.beginPath(); ctx.moveTo(sx, sy - 34 * s); ctx.lineTo(sx - 24 * s, sy - 52 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + 2 * s, sy - 44 * s); ctx.lineTo(sx + 26 * s, sy - 60 * s); ctx.stroke();
      ctx.fillStyle = "rgba(154,106,224,0.8)";
      ctx.beginPath(); ctx.arc(sx - 24 * s, sy - 54 * s, 3.4 * s, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 26 * s, sy - 62 * s, 3.4 * s, 0, TAU); ctx.fill();
      break;
    case "cactus":
      shadow(sx, sy + 6, 16 * s);
      ctx.fillStyle = "#3e8a4e";
      ctx.beginPath(); ctx.roundRect(sx - 8 * s, sy - 48 * s, 16 * s, 54 * s, 8 * s); ctx.fill();
      ctx.beginPath(); ctx.roundRect(sx - 22 * s, sy - 36 * s, 10 * s, 22 * s, 5 * s); ctx.fill();
      ctx.beginPath(); ctx.roundRect(sx + 12 * s, sy - 42 * s, 10 * s, 26 * s, 5 * s); ctx.fill();
      ctx.fillStyle = "#ff8fb2"; ctx.beginPath(); ctx.arc(sx, sy - 50 * s, 4.4 * s, 0, TAU); ctx.fill();
      break;
    case "rock":
      shadow(sx, sy + 6, 20 * s);
      ctx.fillStyle = d.sandy ? "#c9a86a" : "#8a94a6";
      ctx.beginPath();
      ctx.moveTo(sx - 20 * s, sy + 6 * s); ctx.lineTo(sx - 12 * s, sy - 14 * s);
      ctx.lineTo(sx + 4 * s, sy - 20 * s); ctx.lineTo(sx + 19 * s, sy - 6 * s);
      ctx.lineTo(sx + 16 * s, sy + 7 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = d.snowy ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.28)";
      ctx.beginPath(); ctx.moveTo(sx - 12 * s, sy - 14 * s); ctx.lineTo(sx + 4 * s, sy - 20 * s); ctx.lineTo(sx + 10 * s, sy - 10 * s); ctx.lineTo(sx - 4 * s, sy - 8 * s); ctx.closePath(); ctx.fill();
      break;
    case "bones":
      ctx.strokeStyle = "#f2ead8"; ctx.lineWidth = 4 * s; ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(sx + (i - 1) * 13 * s, sy, 12 * s, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      }
      break;
    case "well":
      shadow(sx, sy + 16, 34);
      ctx.fillStyle = "#8a94a6"; ctx.beginPath(); ctx.ellipse(sx, sy + 8, 32, 20, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#2e4a66"; ctx.beginPath(); ctx.ellipse(sx, sy + 4, 24, 14, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#6e4a26"; ctx.fillRect(sx - 30, sy - 44, 6, 52); ctx.fillRect(sx + 24, sy - 44, 6, 52);
      ctx.fillStyle = "#b5533c";
      ctx.beginPath(); ctx.moveTo(sx - 40, sy - 42); ctx.lineTo(sx + 40, sy - 42); ctx.lineTo(sx, sy - 66); ctx.closePath(); ctx.fill();
      break;
    case "stall":
      shadow(sx, sy + 20, 42);
      ctx.fillStyle = "#8c5a2e"; ctx.fillRect(sx - 38, sy - 6, 76, 26);
      ctx.fillStyle = "#f2e3c2"; ctx.fillRect(sx - 38, sy - 14, 76, 10);
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? "#ffffff" : d.c; ctx.fillRect(sx - 44 + i * 18, sy - 52, 18, 20); }
      ctx.fillStyle = "#6e4a26"; ctx.fillRect(sx - 42, sy - 52, 5, 46); ctx.fillRect(sx + 37, sy - 52, 5, 46);
      ctx.fillStyle = "#ff8fb2"; ctx.beginPath(); ctx.arc(sx - 18, sy - 10, 6, 0, TAU); ctx.fill();
      ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(sx + 2, sy - 10, 6, 0, TAU); ctx.fill();
      ctx.fillStyle = "#7df0ff"; ctx.beginPath(); ctx.arc(sx + 20, sy - 10, 6, 0, TAU); ctx.fill();
      break;
    case "lamp": {
      ctx.fillStyle = "#3a3f4a"; ctx.fillRect(sx - 2.5, sy - 46, 5, 48);
      const glow = 0.55 + Math.sin(t * 7 + d.x) * 0.12;
      const grad = ctx.createRadialGradient(sx, sy - 52, 2, sx, sy - 52, 44);
      grad.addColorStop(0, `rgba(255,214,120,${glow})`); grad.addColorStop(1, "rgba(255,214,120,0)");
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(sx, sy - 52, 44, 0, TAU); ctx.fill();
      ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(sx, sy - 52, 6.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#3a3f4a"; ctx.lineWidth = 2; ctx.stroke();
      break;
    }
    case "pillar":
      shadow(sx, sy + 10, 22 * s);
      ctx.fillStyle = "#9fb0c4"; ctx.fillRect(sx - 11 * s, sy - 78 * s, 22 * s, 86 * s);
      ctx.fillStyle = "#b9c9dc"; ctx.fillRect(sx - 15 * s, sy - 88 * s, 30 * s, 12 * s);
      ctx.fillRect(sx - 15 * s, sy + 2 * s, 30 * s, 10 * s);
      ctx.fillStyle = "rgba(125,240,255,0.85)";
      ctx.beginPath(); ctx.arc(sx, sy - 52 * s, 4.6 * s, 0, TAU); ctx.fill();
      break;
    case "shrineAltar": {
      shadow(sx, sy + 22, 46);
      ctx.fillStyle = "#8fa2ba"; ctx.fillRect(sx - 42, sy - 6, 84, 30);
      ctx.fillStyle = "#aebfd6"; ctx.fillRect(sx - 34, sy - 22, 68, 18);
      const ready = player.crystals >= 12;
      const pulse = 0.7 + Math.sin(t * 3.2) * 0.3;
      if (ready || game.won) {
        const grad = ctx.createLinearGradient(sx, sy - 340, sx, sy - 30);
        grad.addColorStop(0, "rgba(125,240,255,0)");
        grad.addColorStop(1, `rgba(125,240,255,${0.5 * pulse})`);
        ctx.fillStyle = grad; ctx.fillRect(sx - 17, sy - 340, 34, 312);
      }
      ctx.save(); ctx.translate(sx, sy - 52 - Math.sin(t * 2) * 5); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = ready || game.won ? "#7df0ff" : "#5a7a94";
      const cs = 17 + pulse * 3;
      ctx.fillRect(-cs / 2, -cs / 2, cs, cs);
      ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.fillRect(-cs / 2, -cs / 2, cs / 2, cs / 2);
      ctx.restore();
      break;
    }
    case "sign":
      shadow(sx, sy + 8, 14);
      ctx.fillStyle = "#6e4a26"; ctx.fillRect(sx - 3, sy - 30, 6, 38);
      ctx.fillStyle = "#a8743c"; ctx.beginPath(); ctx.roundRect(sx - 24, sy - 52, 48, 26, 4); ctx.fill();
      ctx.strokeStyle = "#6e4a26"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#fff3d6"; ctx.font = "bold 15px Georgia, serif"; ctx.textAlign = "center";
      ctx.fillText("!", sx, sy - 33);
      break;
  }
}
function drawHouse(h, sx, sy) {
  shadow(sx + h.w / 2, sy + h.h + 8, h.w * 0.58);
  ctx.fillStyle = h.wall; ctx.fillRect(sx, sy, h.w, h.h);
  ctx.strokeStyle = "rgba(110,74,38,0.5)"; ctx.lineWidth = 3; ctx.strokeRect(sx, sy, h.w, h.h);
  ctx.fillStyle = h.roof;
  ctx.beginPath();
  ctx.moveTo(sx - 14, sy + 6); ctx.lineTo(sx + h.w / 2, sy - h.h * 0.52); ctx.lineTo(sx + h.w + 14, sy + 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath(); ctx.moveTo(sx - 14, sy + 6); ctx.lineTo(sx + h.w / 2, sy - h.h * 0.52); ctx.lineTo(sx + h.w / 2, sy + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#6e4a26"; ctx.beginPath(); ctx.roundRect(sx + h.w / 2 - 15, sy + h.h - 52, 30, 52, 6); ctx.fill();
  ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(sx + h.w / 2 + 8, sy + h.h - 26, 3, 0, TAU); ctx.fill();
  for (const wx of [sx + 22, sx + h.w - 44]) {
    ctx.fillStyle = "#ffe9a3"; ctx.fillRect(wx, sy + 34, 22, 24);
    ctx.strokeStyle = "#6e4a26"; ctx.lineWidth = 2.4; ctx.strokeRect(wx, sy + 34, 22, 24);
    ctx.beginPath(); ctx.moveTo(wx + 11, sy + 34); ctx.lineTo(wx + 11, sy + 58); ctx.stroke();
  }
  ctx.fillStyle = "#8a94a6"; ctx.fillRect(sx + h.w - 38, sy - h.h * 0.42, 16, 30);
}
function drawChest(c, sx, sy, t) {
  shadow(sx, sy + 12, 24);
  if (!c.opened) {
    const glow = ctx.createRadialGradient(sx, sy - 8, 2, sx, sy - 8, 46);
    glow.addColorStop(0, `rgba(255,215,94,${0.32 + Math.sin(t * 3 + c.x) * 0.12})`);
    glow.addColorStop(1, "rgba(255,215,94,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy - 8, 46, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = "#8c5a2e"; ctx.beginPath(); ctx.roundRect(sx - 24, sy - 14, 48, 28, 5); ctx.fill();
  ctx.fillStyle = c.opened ? "#6e4520" : "#a8743c";
  ctx.beginPath(); ctx.roundRect(sx - 24, sy - (c.opened ? 30 : 26), 48, 16, 7); ctx.fill();
  ctx.fillStyle = "#ffd75e"; ctx.fillRect(sx - 5, sy - 18, 10, 14);
  ctx.strokeStyle = "#5a3d20"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(sx - 24, sy - 14, 48, 28, 5); ctx.stroke();
}
function drawCrystal(c, sx, sy, t) {
  const bobY = Math.sin(t * 2.2 + c.bob) * 7;
  shadow(sx, sy + 14, 18);
  const glow = ctx.createRadialGradient(sx, sy - 26 + bobY, 2, sx, sy - 26 + bobY, 64);
  glow.addColorStop(0, "rgba(125,240,255,0.55)"); glow.addColorStop(1, "rgba(125,240,255,0)");
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy - 26 + bobY, 64, 0, TAU); ctx.fill();
  ctx.strokeStyle = "rgba(125,240,255,0.5)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(sx, sy + 12, 26 + Math.sin(t * 3 + c.bob) * 5, 9, 0, 0, TAU); ctx.stroke();
  ctx.save(); ctx.translate(sx, sy - 28 + bobY); ctx.rotate(Math.sin(t * 1.6 + c.bob) * 0.22);
  ctx.fillStyle = "#37c8e8";
  ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(15, -4); ctx.lineTo(0, 26); ctx.lineTo(-15, -4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#aef4ff";
  ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(15, -4); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(-4, -14, 3.4, 0, TAU); ctx.fill();
  ctx.restore();
  if (Math.random() < 0.1)
    particles.push({ x: c.x + rand(-22, 22), y: c.y - rand(0, 44), vx: rand(-8, 8), vy: rand(-34, -14), life: 0.7, maxLife: 0.7, color: "#aef4ff", size: rand(1.6, 3), grav: -40 });
}
function drawCharacter(x, y, opts) {
  const { color, hair, dir, phase, moving, isPlayer } = opts;
  const bob = moving ? Math.abs(Math.sin(phase)) * 4 : Math.sin(performance.now() / 600 + x) * 1.2;
  shadow(x, y + 20, 17);
  // legs
  ctx.fillStyle = "#3a3f5a";
  const legSwing = moving ? Math.sin(phase) * 8 : 0;
  ctx.beginPath(); ctx.roundRect(x - 10 + legSwing * 0.6, y + 6 - bob * 0.4, 8, 15, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 2 - legSwing * 0.6, y + 6 - bob * 0.4, 8, 15, 3); ctx.fill();
  // body / tunic
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x - 13, y - 16 - bob, 26, 26, 9); ctx.fill();
  ctx.fillStyle = "rgba(255,215,94,0.95)"; ctx.fillRect(x - 13, y + 2 - bob, 26, 4.6);
  // arms
  ctx.fillStyle = color;
  const armSwing = moving ? Math.sin(phase) * 6 : 0;
  ctx.beginPath(); ctx.roundRect(x - 19, y - 13 - bob + armSwing * 0.5, 8, 18, 4); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 11, y - 13 - bob - armSwing * 0.5, 8, 18, 4); ctx.fill();
  ctx.fillStyle = "#f2c79b";
  ctx.beginPath(); ctx.arc(x - 15, y + 6 - bob + armSwing * 0.5, 4.4, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 15, y + 6 - bob - armSwing * 0.5, 4.4, 0, TAU); ctx.fill();
  // head
  ctx.fillStyle = "#f2c79b"; ctx.beginPath(); ctx.arc(x, y - 27 - bob, 12.5, 0, TAU); ctx.fill();
  ctx.fillStyle = hair;
  ctx.beginPath(); ctx.arc(x, y - 31 - bob, 12.8, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(x - 12.8, y - 32 - bob, 25.6, 6);
  if (isPlayer) { // hero headband
    ctx.fillStyle = "#c94f6d"; ctx.fillRect(x - 12.8, y - 34 - bob, 25.6, 5);
    ctx.beginPath(); ctx.moveTo(x - 12, y - 32 - bob); ctx.lineTo(x - 22, y - 22 - bob + Math.sin(performance.now() / 180) * 3); ctx.lineTo(x - 11, y - 26 - bob); ctx.closePath(); ctx.fill();
  }
  // eyes look toward facing
  const ex = clamp(dir.x, -1, 1) * 3.4, ey = clamp(dir.y, -1, 1) * 2;
  ctx.fillStyle = "#26262e";
  ctx.beginPath(); ctx.arc(x - 4.6 + ex, y - 25 - bob + ey, 1.9, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 4.6 + ex, y - 25 - bob + ey, 1.9, 0, TAU); ctx.fill();
  ctx.strokeStyle = "rgba(160,90,60,0.8)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x + ex, y - 20.4 - bob + ey, 3.4, 0.25, Math.PI - 0.25); ctx.stroke();
}
function drawPlayer(sx, sy) {
  if (player.iframes > 0 && Math.floor(performance.now() / 90) % 2 === 0) ctx.globalAlpha = 0.45;
  drawCharacter(sx, sy, {
    color: "#2e7d6e", hair: "#4a3220",
    dir: { x: player.dirX, y: player.dirY },
    phase: player.walkPhase, moving: player.moving, isPlayer: true
  });
  ctx.globalAlpha = 1;
  // Sword (resting or swinging arc)
  const handX = sx + Math.cos(player.facing) * 15, handY = sy - 6 + Math.sin(player.facing) * 10;
  if (player.attackAnim > 0) {
    const p = 1 - player.attackAnim / 0.2;
    const a0 = player.facing - 1.25 + p * 2.5;
    ctx.strokeStyle = "rgba(190,240,255,0.55)"; ctx.lineWidth = 15; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(sx, sy - 6, 56, player.facing - 1.25, a0); ctx.stroke();
    ctx.strokeStyle = "#e8f4ff"; ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.lineTo(sx + Math.cos(a0) * 66, sy - 6 + Math.sin(a0) * 66);
    ctx.stroke();
    ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(handX, handY, 4.4, 0, TAU); ctx.fill();
  } else {
    const a = player.facing + 0.85;
    ctx.strokeStyle = "#dfe9f5"; ctx.lineWidth = 4.2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(handX, handY);
    ctx.lineTo(handX + Math.cos(a) * 34, handY + Math.sin(a) * 34); ctx.stroke();
    ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(handX, handY, 4, 0, TAU); ctx.fill();
  }
}
function drawSlime(s, sx, sy) {
  const squash = 1 + Math.sin(s.hop) * 0.16;
  const w = 24 * squash, h = 20 / squash;
  shadow(sx, sy + 14, 20);
  ctx.fillStyle = s.flash > 0 ? "#ffffff" : s.color;
  ctx.beginPath(); ctx.ellipse(sx, sy + 12 - h * 0.55, w, h, 0, Math.PI, TAU); ctx.fill();
  ctx.fillRect(sx - w, sy + 12 - h * 0.55, w * 2, h * 0.55);
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.beginPath(); ctx.ellipse(sx - w * 0.38, sy - h * 0.72, w * 0.3, h * 0.24, -0.5, 0, TAU); ctx.fill();
  const lookX = clamp((player.x - s.x) / 120, -1, 1) * 3.4;
  ctx.fillStyle = "#1e2a1e";
  ctx.beginPath(); ctx.arc(sx - 7 + lookX, sy - h * 0.42, 3, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 7 + lookX, sy - h * 0.42, 3, 0, TAU); ctx.fill();
  ctx.strokeStyle = s.dark; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(sx + lookX, sy - h * 0.2, 4.6, 0.3, Math.PI - 0.3); ctx.stroke();
  if (s.hp < s.maxHp) {
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(sx - 18, sy - h - 16, 36, 5.4);
    ctx.fillStyle = "#ff4d6d"; ctx.fillRect(sx - 17, sy - h - 15, 34 * (s.hp / s.maxHp), 3.6);
  }
}
function drawNPC(n, sx, sy, t) {
  drawCharacter(sx, sy, {
    color: n.color, hair: n.hair,
    dir: { x: n.dir, y: 0.35 }, phase: n.phase,
    moving: n.wait <= 0, isPlayer: false
  });
  // name + quest marker
  ctx.font = "700 12.5px 'Segoe UI', system-ui, sans-serif"; ctx.textAlign = "center";
  const label = n.name;
  const w = ctx.measureText(label).width + 14;
  ctx.fillStyle = "rgba(10,14,28,0.62)";
  ctx.beginPath(); ctx.roundRect(sx - w / 2, sy - 66, w, 19, 9); ctx.fill();
  ctx.fillStyle = "#ffe9b8"; ctx.fillText(label, sx, sy - 52.5);
  if (n.role === "elder" && !game.talkedToElder) {
    ctx.fillStyle = "#ffd75e"; ctx.font = "900 24px Georgia, serif";
    ctx.fillText("!", sx, sy - 74 + Math.sin(t * 4) * 3.4);
  }
}

function render() {
  const t = performance.now() / 1000;
  const shakeX = game.shake ? rand(-game.shake, game.shake) : 0;
  const shakeY = game.shake ? rand(-game.shake, game.shake) : 0;
  const camX = clamp(camera.x, viewW / 2 - 60, WORLD - viewW / 2 + 60) + shakeX;
  const camY = clamp(camera.y, viewH / 2 - 60, WORLD - viewH / 2 + 60) + shakeY;
  const toScreenX = x => x - camX + viewW / 2;
  const toScreenY = y => y - camY + viewH / 2;
  const onScreen = (x, y, pad) => {
    const sx = toScreenX(x), sy = toScreenY(y);
    return sx > -pad && sx < viewW + pad && sy > -pad && sy < viewH + pad;
  };

  drawGround(camX, camY);

  // Y-sorted world objects so depth feels right.
  const drawList = [];
  for (const d of decorations) if (onScreen(d.x, d.y, 130)) drawList.push({ y: d.y, fn: () => drawDecoration(d, toScreenX(d.x), toScreenY(d.y), t) });
  for (const h of houses) if (onScreen(h.x + h.w / 2, h.y + h.h / 2, 280)) drawList.push({ y: h.y + h.h, fn: () => drawHouse(h, toScreenX(h.x), toScreenY(h.y)) });
  for (const c of chests) if (onScreen(c.x, c.y, 90)) drawList.push({ y: c.y + 8, fn: () => drawChest(c, toScreenX(c.x), toScreenY(c.y), t) });
  for (const c of crystals) if (!c.taken && onScreen(c.x, c.y, 110)) drawList.push({ y: c.y + 10, fn: () => drawCrystal(c, toScreenX(c.x), toScreenY(c.y), t) });
  for (const n of npcs) if (onScreen(n.x, n.y, 90)) drawList.push({ y: n.y + 14, fn: () => drawNPC(n, toScreenX(n.x), toScreenY(n.y), t) });
  for (const s of slimes) if (!s.dead && onScreen(s.x, s.y, 80)) drawList.push({ y: s.y + 14, fn: () => drawSlime(s, toScreenX(s.x), toScreenY(s.y)) });
  drawList.push({ y: player.y + 16, fn: () => drawPlayer(toScreenX(player.x), toScreenY(player.y)) });
  drawList.sort((a, b) => a.y - b.y);
  for (const item of drawList) item.fn();

  // Pickups
  for (const p of pickups) {
    const sx = toScreenX(p.x), sy = toScreenY(p.y) + Math.sin(p.bob) * 3.4;
    shadow(sx, toScreenY(p.y) + 8, 9);
    if (p.kind === "coin") {
      ctx.fillStyle = "#ffd75e"; ctx.beginPath(); ctx.arc(sx, sy, 8, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#c4901e"; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = "#c4901e"; ctx.font = "900 10px Georgia, serif"; ctx.textAlign = "center";
      ctx.fillText("¢", sx, sy + 3.6);
    } else {
      ctx.fillStyle = "#ff4d6d"; ctx.font = "20px Georgia, serif"; ctx.textAlign = "center";
      ctx.fillText("♥", sx, sy + 7);
    }
  }
  // Particles
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / (p.maxLife || 0.8), 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(toScreenX(p.x), toScreenY(p.y), p.size, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Floating text
  ctx.textAlign = "center";
  for (const f of floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.font = "800 16px 'Segoe UI', system-ui, sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,0.65)"; ctx.lineWidth = 3.4;
    const sx = toScreenX(f.x), sy = toScreenY(f.y);
    ctx.strokeText(f.text, sx, sy);
    ctx.fillStyle = f.color; ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1;

  // Day / night lighting
  const sun = Math.sin((game.dayTime - 0.25) / 0.5 * Math.PI); // 1 at noon, -1 at midnight
  const darkness = clamp(0.62 - sun * 0.62, 0, 0.66);
  if (darkness > 0.02) {
    ctx.fillStyle = `rgba(10,14,44,${darkness})`;
    ctx.fillRect(0, 0, viewW, viewH);
    // warm light around the player and village lamps
    const px = toScreenX(player.x), py = toScreenY(player.y);
    const grad = ctx.createRadialGradient(px, py, 30, px, py, 250);
    grad.addColorStop(0, `rgba(255,196,96,${0.24 * darkness + 0.05})`);
    grad.addColorStop(1, "rgba(255,196,96,0)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(px, py, 250, 0, TAU); ctx.fill();
    // fireflies
    ctx.fillStyle = "rgba(214,255,150,0.9)";
    for (let i = 0; i < 34; i++) {
      const fx = ((i * 373 + Math.sin(t * 0.7 + i * 2.1) * 60 + camX * 0.92) % (viewW + 80) + viewW + 80) % (viewW + 80) - 40;
      const fy = ((i * 211 + Math.cos(t * 0.9 + i * 1.7) * 44 + camY * 0.92) % (viewH + 80) + viewH + 80) % (viewH + 80) - 40;
      if (Math.sin(t * 2.4 + i * 3.3) > 0.25) { ctx.beginPath(); ctx.arc(fx, fy, 2.1, 0, TAU); ctx.fill(); }
    }
  }
  // Golden-hour tint
  const golden = clamp(1 - Math.abs(sun) * 2.6, 0, 1) * (game.dayTime > 0.2 && game.dayTime < 0.85 ? 1 : 0);
  if (golden > 0.03) {
    ctx.fillStyle = `rgba(255,150,60,${golden * 0.13})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }
  // Rain
  if (game.rain > 0) {
    ctx.fillStyle = "rgba(70,90,130,0.16)"; ctx.fillRect(0, 0, viewW, viewH);
    ctx.strokeStyle = "rgba(190,220,255,0.55)"; ctx.lineWidth = 1.6; ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < 110; i++) {
      const rx = ((i * 167 + t * 620) % (viewW + 60) + viewW + 60) % (viewW + 60) - 30;
      const ry = ((i * 251 + t * 980) % (viewH + 60) + viewH + 60) % (viewH + 60) - 30;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 17);
    }
    ctx.stroke();
  }
  // Vignette
  const vg = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.42, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(4,6,16,0.34)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, viewW, viewH);
}

// Minimap: biome colors prerendered once, markers drawn per frame.
const mmBase = document.createElement("canvas");
mmBase.width = 148; mmBase.height = 148;
(function paintMinimapBase() {
  const g = mmBase.getContext("2d");
  const cell = 148 / (WORLD / TILE);
  for (let ty = 0; ty < WORLD / TILE; ty++)
    for (let tx = 0; tx < WORLD / TILE; tx++) {
      g.fillStyle = tiles[ty][tx].color;
      g.fillRect(tx * cell, ty * cell, cell + 1, cell + 1);
    }
})();
function drawMinimap() {
  const scale = 148 / WORLD;
  mmCtx.drawImage(mmBase, 0, 0);
  const dot = (x, y, r, color) => {
    mmCtx.fillStyle = color;
    mmCtx.beginPath(); mmCtx.arc(x * scale, y * scale, r, 0, TAU); mmCtx.fill();
  };
  dot(VILLAGE.x, VILLAGE.y, 4, "#ffd75e");
  dot(SHRINE.x, SHRINE.y, 4.4, "#ffffff");
  const pulse = 2.6 + Math.sin(performance.now() / 280) * 1.1;
  for (const c of crystals) if (!c.taken) dot(c.x, c.y, pulse, "#7df0ff");
  for (const n of npcs) dot(n.x, n.y, 2.2, "#ffb3c8");
  dot(player.x, player.y, 4.2, "#ffffff");
  mmCtx.strokeStyle = "#c94f6d"; mmCtx.lineWidth = 2;
  mmCtx.beginPath(); mmCtx.arc(player.x * scale, player.y * scale, 5.4, 0, TAU); mmCtx.stroke();
  const phase = game.dayTime < 0.25 || game.dayTime > 0.8 ? "☾ Night"
    : game.dayTime < 0.36 ? "☀ Morning" : game.dayTime < 0.64 ? "☀ Midday" : "☀ Evening";
  $("clock").textContent = `${phase} · Day ${game.day} · Lv ${player.level}`;
}

// ---------------- Input & flow ----------------
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  viewW = window.innerWidth; viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * DPR);
  canvas.height = Math.floor(viewH * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener("resize", resize);
resize();

function showScreen(id) {
  for (const s of ["title-screen", "pause-screen", "win-screen", "death-screen"])
    $(s).classList.toggle("hidden", s !== id);
}
function startGame(continueSave) {
  initAudio();
  if (continueSave && loadGame()) toast("Welcome back to the vale!");
  else { resetWorld(); }
  game.mode = "play";
  showScreen(null);
  $("hud").classList.remove("hidden");
  if ("ontouchstart" in window) $("touch-controls").classList.remove("hidden");
  updateHUD(); updateObjective();
  if (!continueSave) toast("Welcome to Emberbrook! Talk to Elder Mira (E).", 4200);
}
function togglePause(force) {
  if (game.mode === "play" || force === true) {
    if (game.mode !== "play" && force !== true) return;
    game.mode = "pause"; showScreen("pause-screen");
  } else if (game.mode === "pause") {
    game.mode = "play"; showScreen(null);
  }
}
function toggleSound() {
  soundOn = !soundOn;
  $("btn-sound").textContent = soundOn ? "♪" : "✕";
  toast(soundOn ? "Sound on ♪" : "Sound off");
}

window.addEventListener("keydown", e => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  initAudio();
  if (game.mode === "title" && (e.code === "Enter" || e.code === "Space")) { startGame(hasSave()); return; }
  if (game.mode === "dialog" && (e.code === "KeyE" || e.code === "Enter" || e.code === "Space")) { advanceDialog(); return; }
  if (e.code === "KeyN") toggleSound();
  if (game.mode === "play") {
    if (e.code === "Space" || e.code === "KeyJ") attack();
    if (e.code === "KeyE") interact();
    if (e.code === "KeyP" || e.code === "Escape" || e.code === "KeyH") togglePause();
  } else if (game.mode === "pause" && (e.code === "KeyP" || e.code === "Escape" || e.code === "KeyH")) {
    togglePause();
  }
});
window.addEventListener("keyup", e => { keys[e.code] = false; });
canvas.addEventListener("mousedown", e => {
  initAudio();
  if (game.mode === "dialog") { advanceDialog(); return; }
  if (game.mode !== "play") return;
  player.facing = Math.atan2(e.clientY - viewH / 2, e.clientX - viewW / 2);
  player.dirX = Math.cos(player.facing); player.dirY = Math.sin(player.facing);
  attack();
});
$("dialog").addEventListener("click", () => { if (game.mode === "dialog") advanceDialog(); });
$("btn-play").addEventListener("click", () => startGame(hasSave()));
$("btn-resume").addEventListener("click", () => togglePause());
$("btn-restart").addEventListener("click", () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} startGame(false); });
$("btn-pause").addEventListener("click", () => { if (game.mode === "play" || game.mode === "pause") togglePause(); });
$("btn-help").addEventListener("click", () => { if (game.mode === "play") togglePause(); });
$("btn-sound").addEventListener("click", () => { initAudio(); toggleSound(); });
$("btn-respawn").addEventListener("click", () => {
  player.x = VILLAGE.x; player.y = VILLAGE.y + 120;
  player.hp = player.maxHp; player.iframes = 2;
  camera.x = player.x; camera.y = player.y;
  game.mode = "play"; showScreen(null); updateHUD();
  toast("You wake up in Emberbrook, crystals safe in your pack.");
});
$("btn-play-again").addEventListener("click", () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} startGame(false); });
$("btn-keep-exploring").addEventListener("click", () => {
  game.keepExploring = true; game.mode = "play"; showScreen(null);
  toast("Free explore: the vale is yours. ✦");
});

// Touch joystick + buttons
(function setupTouch() {
  const joy = $("joystick"), knob = $("joystick-knob");
  let joyId = null;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(calc(-50% + ${dx * 36}px), calc(-50% + ${dy * 36}px))`; };
  joy.addEventListener("touchstart", e => { joyId = e.changedTouches[0].identifier; touch.active = true; e.preventDefault(); }, { passive: false });
  window.addEventListener("touchmove", e => {
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      const rect = joy.getBoundingClientRect();
      let dx = (t.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      let dy = (t.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      touch.dx = dx; touch.dy = dy; setKnob(dx, dy);
    }
  }, { passive: false });
  const endTouch = e => {
    for (const t of e.changedTouches)
      if (t.identifier === joyId) { joyId = null; touch.active = false; touch.dx = 0; touch.dy = 0; setKnob(0, 0); }
  };
  window.addEventListener("touchend", endTouch);
  window.addEventListener("touchcancel", endTouch);
  const bind = (id, down, up) => {
    const el = $(id);
    el.addEventListener("touchstart", e => { e.preventDefault(); initAudio(); down(); }, { passive: false });
    if (up) el.addEventListener("touchend", e => { e.preventDefault(); up(); }, { passive: false });
  };
  bind("touch-attack", () => { if (game.mode === "dialog") advanceDialog(); else attack(); });
  bind("touch-interact", () => { if (game.mode === "dialog") advanceDialog(); else interact(); });
  bind("touch-sprint", () => { touch.sprint = true; }, () => { touch.sprint = false; });
})();

// Title-screen backdrop: slow pan across the vale behind the panel.
let lastTs = 0, mmTimer = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  if (game.mode === "title") {
    const a = ts / 26000;
    camera.x = 1800 + Math.cos(a) * 780;
    camera.y = 2050 + Math.sin(a) * 620;
    game.dayTime = 0.42 + Math.sin(ts / 30000) * 0.1;
    for (const n of npcs) n.phase += dt * 2;
  } else if (game.mode === "play") {
    update(dt);
  } else if (game.mode === "dialog" || game.mode === "win" || game.mode === "dead") {
    for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav || 0) * dt; }
    particles = particles.filter(p => p.life > 0);
    for (const f of floaters) { f.life -= dt; f.y += f.vy * dt; }
    floaters = floaters.filter(f => f.life > 0);
  }
  render();
  mmTimer -= dt;
  if (game.mode !== "title" && mmTimer <= 0) { mmTimer = 0.12; drawMinimap(); }
}

// Boot
slimes = slimeSpawns.map(spawnSlime);
updateHUD(); updateObjective();
if (hasSave()) $("btn-play").innerHTML = "▶ &nbsp;Continue Exploring";
requestAnimationFrame(frame);

// Exposed for automated smoke tests; harmless in normal play.
window.__aetheria = { player, game, crystals, chests, npcs, slimes: () => slimes, startGame, attack, interact, advanceDialog, biomeAt, WORLD };
