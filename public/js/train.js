// Потяг Amela ⇄ Northland: розклад (однаковий у всіх гравців — від часу сервера) і вигляд ззовні
import { makeCanvas, shade } from "./util.js";
import { outlineCanvas } from "./world.js";

// цикл у секундах: прибуває, стоїть на пероні, відправляється, далі його немає
export const TRAIN = { cycle: 120, arrive: 9, depart: 70, gone: 79, ride: 150, len: 328, h: 42 };
// двері вагонів (зсув від лівого краю потяга)
export const TRAIN_DOORS = [111, 201, 227, 317];

// де зараз потяг: { idx, t, state, x } — x лівого краю (світові пікселі) або null
export function trainState(sec, stopX) {
  const C = TRAIN.cycle;
  const idx = Math.floor(sec / C), t = sec - idx * C;
  if (t < TRAIN.arrive) {
    const u = t / TRAIN.arrive;
    return { idx, t, state: "arriving", x: stopX + Math.pow(1 - u, 2.2) * 1200 };
  }
  if (t < TRAIN.depart) return { idx, t, state: "boarding", x: stopX, left: TRAIN.depart - t };
  if (t < TRAIN.gone) {
    const u = (t - TRAIN.depart) / (TRAIN.gone - TRAIN.depart);
    return { idx, t, state: "departing", x: stopX - u * u * 1200 };
  }
  return { idx, t, state: "away", x: null, next: C - t + TRAIN.arrive };
}
// коли відправляється рейс idx (секунди світового часу)
export const departAt = (idx) => idx * TRAIN.cycle + TRAIN.depart;

const cache = {};
export function trainSprite(night) {
  const k = night ? "n" : "d";
  if (cache[k]) return cache[k];
  const W = TRAIN.len, H = TRAIN.h;
  const [c, ctx] = makeCanvas(W + 2, H + 2);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x + 1, y + 1, w, h); };
  const BODY = "#1f3a7a", BAND = "#4f7fd0", STRIPE = "#f2c230", ROOF = "#d6dde8", SKIRT = "#2a2d38";
  const GLASS = night ? "#ffd98a" : "#2b3f66", GLASS_HI = night ? "#fff2c8" : "#5f86c0";
  const wheels = (x0) => {
    for (const wx of [x0, x0 + 12]) {
      p(wx - 4, 33, 9, 8, "#1b1d26"); p(wx - 3, 34, 7, 6, "#4a4f5c"); p(wx - 1, 36, 3, 2, "#8a8f99");
    }
    p(x0 - 6, 33, 24, 2, "#3a3d48");
  };
  // ---------- локомотив (ліворуч, кабіна спереду) ----------
  const L = 96;
  wheels(16); wheels(66);
  for (let y = 0; y < 26; y++) {
    const nose = Math.max(0, Math.round(16 - y * 0.9)); // скошений ніс
    p(nose, 8 + y, L - nose, 1, y < 6 ? BAND : BODY);
  }
  p(10, 4, L - 12, 4, ROOF); p(10, 4, L - 12, 1, "#f2f6fb");
  // пантограф
  p(44, 0, 2, 4, "#5a5f6a"); p(40, -1, 12, 1, "#5a5f6a"); p(56, 1, 2, 3, "#5a5f6a"); p(48, 0, 10, 1, "#5a5f6a");
  // лобове скло і жовта «маска»
  for (let y = 0; y < 9; y++) p(Math.round(15 - y * 0.9), 10 + y, 12, 1, GLASS);
  p(13, 11, 4, 1, GLASS_HI);
  for (let y = 0; y < 8; y++) p(Math.round(6 - y * 0.6), 22 + y, 14, 1, STRIPE);
  p(1, 29, 6, 2, "#fff6c8"); p(1, 25, 3, 2, "#fff6c8"); // фари
  // смуги по боці
  p(16, 23, L - 16, 1, "#ffffff"); p(14, 24, L - 14, 3, STRIPE);
  // кабіна: віконце й двері
  p(24, 12, 10, 8, GLASS); p(25, 13, 3, 1, GLASS_HI);
  p(38, 11, 9, 19, shade(BODY, -0.15)); p(39, 12, 7, 6, GLASS); p(45, 20, 1, 3, STRIPE);
  // емблема: сніжинка в колі
  const ex = 70, ey = 16;
  p(ex - 5, ey - 5, 11, 11, "#ffffff"); p(ex - 4, ey - 4, 9, 9, BODY);
  p(ex, ey - 3, 1, 7, "#ffffff"); p(ex - 3, ey, 7, 1, "#ffffff"); p(ex - 2, ey - 2, 1, 1, "#ffffff"); p(ex + 2, ey + 2, 1, 1, "#ffffff"); p(ex + 2, ey - 2, 1, 1, "#ffffff"); p(ex - 2, ey + 2, 1, 1, "#ffffff");
  p(56, 28, 32, 3, SKIRT);
  p(0, 33, L, 1, SKIRT);
  // ---------- два вагони ----------
  const car = (x0) => {
    wheels(x0 + 14); wheels(x0 + 86);
    p(x0, 8, 112, 26, BODY); p(x0, 8, 112, 5, BAND);
    p(x0 + 2, 4, 108, 4, ROOF); p(x0 + 2, 4, 108, 1, "#f2f6fb");
    for (let rx = x0 + 8; rx < x0 + 106; rx += 10) p(rx, 5, 1, 3, "#b8c0cc");
    // вікна
    for (let wx = x0 + 22; wx < x0 + 90; wx += 14) { p(wx, 14, 10, 8, GLASS); p(wx + 1, 15, 3, 1, GLASS_HI); p(wx, 22, 10, 1, shade(BODY, -0.3)); }
    // смуги
    p(x0, 23, 112, 1, "#ffffff"); p(x0, 24, 112, 3, STRIPE);
    // двері з обох кінців
    for (const dx of [x0 + 6, x0 + 96]) {
      p(dx, 10, 10, 23, STRIPE); p(dx + 1, 11, 8, 21, shade(BODY, -0.12)); p(dx + 2, 13, 6, 7, GLASS); p(dx + 4, 22, 2, 9, shade(BODY, -0.3));
    }
    p(x0, 31, 112, 2, SKIRT);
    p(x0, 33, 112, 1, SKIRT);
  };
  p(L, 20, 4, 6, "#3a3d48"); // зчіпка
  car(L + 4);
  p(L + 116, 20, 4, 6, "#3a3d48");
  car(L + 120);
  cache[k] = outlineCanvas(c);
  return cache[k];
}
