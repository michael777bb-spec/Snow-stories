// Общие утилиты, палитры, время суток
export const TILE = 16;
export const DAY_MS = 16 * 60 * 1000; // сутки в игре = 16 минут реального времени
export const MAX_PLAYERS = 10;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

export function hash2(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function rng(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
}
// shade(color, +0.2) светлее, -0.2 темнее
export function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  if (amt >= 0) return rgbToHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
  return rgbToHex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
}
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

// ---------- время суток ----------
let timeOffset = 0;
export function setServerTime(serverNow) {
  timeOffset = serverNow - Date.now();
}
export function now() {
  return Date.now() + timeOffset;
}
let hourOverride = null;
export function setHourOverride(h) { hourOverride = h; }
export function gameHour() {
  if (hourOverride != null) return hourOverride;
  return (((now() % DAY_MS) / DAY_MS) * 24 + 9) % 24;
}
export function clockText(h = gameHour()) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
}
// 0 — день, 1 — глубокая ночь
export function nightness(h = gameHour()) {
  if (h >= 8 && h < 16.5) return 0;
  if (h >= 16.5 && h < 19.5) return smooth((h - 16.5) / 3);
  if (h >= 19.5 || h < 5) return 1;
  return 1 - smooth((h - 5) / 3);
}
// насколько сейчас «золотой час» (закат/рассвет)
export function duskness(h = gameHour()) {
  const d1 = 1 - Math.min(1, Math.abs(h - 17.5) / 1.8);
  const d2 = 1 - Math.min(1, Math.abs(h - 6.5) / 1.6);
  return Math.max(0, d1, d2);
}

// ---------- палитры внешности ----------
export const PAL = {
  skin: ["#fbe0c9", "#f1c39e", "#d9a077", "#a86d47", "#7a4a2e", "#553220"],
  hair: ["#2b1d14", "#5a3620", "#8b5a2b", "#d9a35b", "#f3dc8b", "#e8e8ee", "#b8432f", "#e27aa8", "#5a7be0", "#3fae8a"],
  cloth: [
    "#d63c3c", "#e0793a", "#f0c544", "#4caf6a", "#2f8f87", "#3d7fd9",
    "#2c4a9a", "#7b4fcf", "#d25a9c", "#f2f2f2", "#8a8f99", "#3a3d48",
    "#7a4e33", "#c9a27a", "#1f6b4a", "#8a1f2d",
  ],
};

export const HAIR_STYLES = ["Коротка", "Довга", "Пучок", "Їжачок", "Кіски", "Каре", "Лисина"];
export const HATS = [
  { id: "none", name: "Немає" },
  { id: "beanie", name: "Шапка" },
  { id: "pompom", name: "З помпоном" },
  { id: "ushanka", name: "Вушанка" },
  { id: "earmuffs", name: "Навушники" },
  { id: "hood", name: "Каптур" },
  { id: "santa", name: "Ковпак Санти", price: 60 },
  { id: "antlers", name: "Оленячі ріжки", price: 90 },
  { id: "crown", name: "Крижана корона", price: 250 },
];
export const COATS = [
  { id: "puffer", name: "Пуховик" },
  { id: "coat", name: "Пальто" },
  { id: "sweater", name: "Светр" },
  { id: "parka", name: "Парка" },
  { id: "aurora", name: "Куртка «Сяйво»", price: 180 },
];
export const GLASSES = [
  { id: "none", name: "Немає" },
  { id: "round", name: "Круглі" },
  { id: "ski", name: "Лижна маска", price: 45 },
];

export const DEFAULT_LOOK = {
  skin: 1, hair: 0, hairColor: 2, hat: "pompom", hatColor: 0,
  coat: "puffer", coatColor: 5, scarf: 3, pants: 11, boots: 12, glasses: "none", g: "m", age: "adult",
};
// вік персонажа
export const AGES = [["child", "Дитина"], ["teen", "Підліток"], ["adult", "Дорослий"]];
// предмети одягу, що входять у «наряд»
export const OUTFIT_KEYS = ["hat", "hatColor", "coat", "coatColor", "scarf", "pants", "boots", "glasses"];

export function randomLook() {
  const r = Math.random;
  const pick = (a) => a[Math.floor(r() * a.length)];
  const free = (a) => a.filter((x) => !x.price);
  return {
    skin: Math.floor(r() * PAL.skin.length),
    hair: Math.floor(r() * (HAIR_STYLES.length - 1)),
    hairColor: Math.floor(r() * 7),
    hat: pick(free(HATS)).id,
    hatColor: Math.floor(r() * PAL.cloth.length),
    coat: pick(free(COATS)).id,
    coatColor: Math.floor(r() * PAL.cloth.length),
    scarf: Math.floor(r() * (PAL.cloth.length + 1)) - 1,
    pants: Math.floor(r() * PAL.cloth.length),
    boots: 12,
    glasses: "none",
  };
}
export function randomLookKeep(prev) {
  return { ...randomLook(), boots: prev.boots, g: prev.g, age: prev.age || "adult" };
}

// ---------- род: автоматические окончания ----------
const MALE_A = new Set(["микола", "ілля", "сава", "мусій", "никита", "илья", "кузьма", "фома", "лука", "савва", "данила", "гаврила", "саша", "миша", "гриша", "паша", "лёша", "леша", "дима", "ваня", "коля", "толя", "петя", "вова", "федя", "сеня", "стёпа", "степа", "гоша", "жора", "лёва", "лева", "яша", "костя", "витя", "серёжа", "сережа", "алёша", "алеша", "nikita", "luca", "luka", "sasha", "misha", "ilya", "jonah", "joshua", "elijah", "noah"]);
const FEMALE_X = new Set(["любовь", "нинель", "эсфирь", "рахиль", "юдифь", "alice", "kate", "rose", "grace", "elise", "chloe", "zoe", "sophie", "jane", "anne", "marie", "mary", "ruth", "lily", "emily", "lucy", "molly", "ellie", "nicole", "isabelle", "michelle", "josephine", "caroline"]);
export function guessGender(name) {
  const n = String(name || "").trim().toLowerCase().split(/\s+/)[0] || "";
  if (!n) return "m";
  if (MALE_A.has(n)) return "m";
  if (FEMALE_X.has(n)) return "f";
  return /[аяa]$/.test(n) ? "f" : "m";
}
// g("приехал", "приехала", look) — слово в нужном роде
export function g(m, f, look) { return look && look.g === "f" ? f : m; }

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}
