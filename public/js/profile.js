// Профиль игрока: внешность, монеты, инвентарь, обстановка и цвет дома.
// Хранится сразу в localStorage и копией на сервере (облачное сохранение по коду игрока).
import { DEFAULT_LOOK } from "./util.js";

const KEY = "snowstories.profile.v1";

// улюбленці: хаскі (Northland), лисиця (Aurora), вівчарка (Amela).
// Можна мати до трьох — по одному кожного виду.
export const PET_ORDER = ["husky", "fox", "shepherd"];
export const PET_KINDS = {
  husky: { name: "Хаскі", acc: "хаскі", voice: "Гав!", where: "Northland", look: "petHusky", def: "Сніжок" },
  fox: { name: "Лисиця", acc: "лисицю", voice: "Тяв!", where: "Aurora", unique: "pounce", look: "petFox", def: "Руда" },
  shepherd: { name: "Вівчарка", acc: "вівчарку", voice: "Гав!", where: "Amela", unique: "guard", look: "petShepherd", def: "Рекс" },
};
export const petKind = (k) => (PET_KINDS[k] ? k : "husky");

// список улюбленців: старий профіль з одним «pet» переходить у «pets»; один вид — лише раз
export function normalizePets(p) {
  const src = Array.isArray(p.pets) ? p.pets : p.pet && typeof p.pet === "object" ? [p.pet] : [];
  const seen = new Set();
  const out = [];
  for (const it of src) {
    if (!it || typeof it !== "object") continue;
    const kind = petKind(it.kind);
    if (seen.has(kind)) continue;
    seen.add(kind);
    out.push({ name: String(it.name || PET_KINDS[kind].def).slice(0, 14), at: it.at === "shelter" ? "shelter" : "me", since: Number(it.since) || Date.now(), kind });
  }
  return out.sort((a, b) => PET_ORDER.indexOf(a.kind) - PET_ORDER.indexOf(b.kind));
}
const CODE_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const STARTER = {
  name: "",
  look: { ...DEFAULT_LOOK },
  coins: 50,
  inv: { coffee: 1, cocoa: 1 },
  furn: { bed: 1, rug: 1, lamp: 1, chair: 1, table: 1, plant: 1 },
  owned: [],
  layout: [],
  houseColor: null,
  stats: { laps: 0, fish: 0, deliveries: 0, cups: 0, shoveled: 0 },
  history: [],
  pets: [],
  earned: 0,
  spent: 0,
  gManual: false,
  since: 0,
  code: "",
};

export function newCode() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => CODE_ABC[x % CODE_ABC.length]).join("");
}
export function formatCode(c) { return String(c || "").replace(/(.{4})(?=.)/g, "$1-"); }
export function parseCode(s) {
  const c = String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$/.test(c) ? c : null;
}

// приводим сохранённые данные к актуальному формату
export function normalizeProfile(p) {
  const out = {
    ...structuredClone(STARTER), ...p,
    look: { ...DEFAULT_LOOK, ...(p.look || {}) },
    inv: { ...(p.inv || {}) }, furn: { ...(p.furn || {}) },
    stats: { ...STARTER.stats, ...(p.stats || {}) },
    owned: Array.isArray(p.owned) ? p.owned : [],
    layout: Array.isArray(p.layout) ? p.layout : [],
    history: Array.isArray(p.history) ? p.history.slice(-30) : [],
    houseColor: p.houseColor && typeof p.houseColor === "object" ? p.houseColor : null,
    // три слоти для збережених нарядів
    outfits: [0, 1, 2].map((i) => (Array.isArray(p.outfits) && p.outfits[i] && typeof p.outfits[i] === "object" ? p.outfits[i] : null)),
  };
  if (!["child", "teen", "adult"].includes(out.look.age)) out.look.age = "adult";
  out.pets = normalizePets(p);
  delete out.pet;
  delete out.savedAt;
  // коньки теперь есть у всех с самого начала — возвращаем деньги за купленные
  if (out.inv.skates) {
    out.coins += 40 * out.inv.skates;
    delete out.inv.skates;
  }
  if (!out.code) out.code = newCode();
  return out;
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = normalizeProfile(JSON.parse(raw));
      writeLocal(p);
      return p;
    }
  } catch { /* повреждённый профиль — начинаем заново */ }
  const p = { ...structuredClone(STARTER), since: Date.now(), code: newCode() };
  writeLocal(p);
  return p;
}

function writeLocal(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
}

// ---------- облако ----------
let cloudTimer = null, cloudBusy = false, cloudDirty = false;
export const cloud = { status: "idle", savedAt: 0, listeners: new Set() };
function setCloud(status) { cloud.status = status; for (const f of cloud.listeners) f(cloud); }

async function pushCloud(p, keepalive = false) {
  if (!p.code) return;
  if (cloudBusy && !keepalive) { cloudDirty = true; return; }
  cloudBusy = true; cloudDirty = false;
  setCloud("saving");
  try {
    const r = await fetch("/api/profile/" + p.code, { method: "PUT", body: JSON.stringify(p), keepalive, headers: { "content-type": "application/json" } });
    if (!r.ok) throw new Error(r.status);
    cloud.savedAt = (await r.json()).savedAt || Date.now();
    setCloud("saved");
  } catch {
    setCloud("offline");
  } finally {
    cloudBusy = false;
    if (cloudDirty) scheduleCloud(p, 1500);
  }
}
function scheduleCloud(p, ms = 2500) {
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => pushCloud(p), ms);
}
export function flushProfile(p) {
  writeLocal(p);
  clearTimeout(cloudTimer);
  pushCloud(p, true);
}
export async function fetchCloudProfile(code) {
  const r = await fetch("/api/profile/" + code, { cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("http " + r.status);
  return r.json();
}

// сохраняем сразу (без задержки), чтобы покупки не терялись при закрытии вкладки
export function saveProfile(p) {
  writeLocal(p);
  scheduleCloud(p);
}

// note — подпись для истории кошелька
export function addCoins(p, n, note) {
  n = Math.round(n);
  p.coins = Math.max(0, Math.round(p.coins + n));
  if (n > 0) p.earned = (p.earned || 0) + n; else p.spent = (p.spent || 0) - n;
  if (n) {
    p.history = p.history || [];
    p.history.push({ n, note: note || (n > 0 ? "дохід" : "покупка"), t: Date.now() });
    if (p.history.length > 30) p.history.splice(0, p.history.length - 30);
  }
  saveProfile(p);
}

export function invAdd(p, id, n = 1) {
  p.inv[id] = Math.max(0, (p.inv[id] || 0) + n);
  if (!p.inv[id]) delete p.inv[id];
  saveProfile(p);
}

export function furnAdd(p, id, n = 1) {
  p.furn[id] = Math.max(0, (p.furn[id] || 0) + n);
  if (!p.furn[id]) delete p.furn[id];
  saveProfile(p);
}
