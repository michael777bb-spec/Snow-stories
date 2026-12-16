// Профиль игрока: внешность, монеты, инвентарь, обстановка дома (localStorage)
import { DEFAULT_LOOK } from "./util.js";

const KEY = "snowstories.profile.v1";

const STARTER = {
  name: "",
  look: { ...DEFAULT_LOOK },
  coins: 50,
  inv: { coffee: 1, cocoa: 1 },
  furn: { bed: 1, rug: 1, lamp: 1, chair: 1, table: 1, plant: 1 },
  owned: [],
  layout: [],
  stats: { laps: 0, fish: 0, deliveries: 0, cups: 0, shoveled: 0 },
  history: [],
  earned: 0,
  spent: 0,
  gManual: false,
  since: 0,
};

export function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        ...structuredClone(STARTER), ...p,
        look: { ...DEFAULT_LOOK, ...(p.look || {}) },
        inv: { ...(p.inv || {}) }, furn: { ...(p.furn || {}) },
        stats: { ...STARTER.stats, ...(p.stats || {}) },
        owned: Array.isArray(p.owned) ? p.owned : [],
        layout: Array.isArray(p.layout) ? p.layout : [],
        history: Array.isArray(p.history) ? p.history.slice(-30) : [],
      };
    }
  } catch { /* повреждённый профиль — начинаем заново */ }
  return { ...structuredClone(STARTER), since: Date.now() };
}

let saveTimer = null;
export function saveProfile(p) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
  }, 150);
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
