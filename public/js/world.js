// Тайлы, объекты мира, мебель, построение карт и пре-рендер земли
import { TILE, hash2, rng, shade, mix, makeCanvas } from "./util.js";

export const T = {
  SNOW: 0, PATH: 1, ICE: 2, ROCK: 3, WOOD: 4, PLAZA: 5, SKY: 6, WALL: 7, STAIRS: 8,
  HIDE: 9, CHECKER: 10, DOOR: 11, BORDER: 12, DEEP: 13, PISTE: 14, TRAIL: 15, RAIL: 16, PLATFORM: 17, TFLOOR: 18, TCARPET: 19, TCAB: 20,
};
const SOLID_TILES = new Set([T.ROCK, T.SKY, T.WALL, T.BORDER, T.DEEP, T.RAIL]);

// ---------- рисование ----------
const P = (ctx) => (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

export function outlineCanvas(c, rgba = [22, 26, 44, 220]) {
  const ctx = c.getContext("2d");
  const W = c.width, H = c.height;
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const out = new Uint8ClampedArray(d);
  const A = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[(y * W + x) * 4 + 3] > 40);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (A(x, y)) continue;
    if (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1)) {
      const i = (y * W + x) * 4;
      out[i] = rgba[0]; out[i + 1] = rgba[1]; out[i + 2] = rgba[2]; out[i + 3] = rgba[3];
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
  return c;
}

function shadowEllipse(ctx, cx, cy, rx, ry, a = 0.22) {
  ctx.fillStyle = `rgba(40,60,110,${a})`;
  for (let y = -ry; y <= ry; y++) {
    const w = Math.round(rx * Math.sqrt(1 - (y * y) / (ry * ry)));
    ctx.fillRect(cx - w, cy + y, w * 2, 1);
  }
}

// ---------- спрайты объектов ----------
function pineSprite(size, seed) {
  const W = [22, 28, 34][size], H = [36, 46, 56][size];
  const [c, ctx] = makeCanvas(W, H + 2);
  const p = P(ctx);
  const r = rng(seed);
  const cx = W / 2;
  const greens = r() < 0.5 ? ["#1d5a3e", "#24704d", "#2f8a5e", "#143d2c"] : ["#1b4f45", "#226356", "#2d7d68", "#12362f"];
  p(cx - 2, H - 7, 4, 7, "#5a3a24"); p(cx - 2, H - 7, 1, 7, "#7a5234");
  const layers = size === 0 ? 3 : 4;
  const top = 2;
  const bottom = H - 6;
  const lh = Math.floor((bottom - top) / layers) + 4;
  for (let i = 0; i < layers; i++) {
    const y0 = top + i * (lh - 5);
    const wb = Math.min(W - 2, 10 + i * ((W - 10) / layers) + 6);
    for (let row = 0; row < lh; row++) {
      const hw = Math.max(1, Math.round(((row + 1.5) / lh) * (wb / 2)));
      const y = y0 + row;
      if (y >= bottom) break;
      p(cx - hw, y, hw * 2, 1, greens[0]);
      p(cx - hw, y, Math.max(1, Math.floor(hw * 0.9)), 1, greens[1]);
      if (row > 1) p(cx - hw, y, 1, 1, greens[2]);
      if (row === lh - 1 || y === bottom - 1) p(cx - hw, y, hw * 2, 1, greens[3]);
      // снег
      if (row < 3) p(cx - hw, y, hw * 2 - (row === 2 ? 1 : 0), 1, row === 0 ? "#ffffff" : "#eef4ff");
      else if (row < lh - 1 && r() < 0.35) {
        const sx = Math.floor(cx - hw + r() * hw * 2);
        p(sx, y, 2, 1, "#f4f8ff");
      }
    }
    // снежные «лапы» по краю яруса
    const ey = y0 + lh - 2;
    if (ey < bottom) {
      const hw = Math.round(((lh - 0.5) / lh) * (wb / 2));
      p(cx - hw, ey - 1, 3, 1, "#f4f8ff");
      p(cx + hw - 4, ey - 1, 3, 1, "#dfe8f5");
    }
  }
  return outlineCanvas(c);
}

function bushSprite(seed) {
  const [c, ctx] = makeCanvas(18, 14);
  const p = P(ctx);
  const r = rng(seed);
  for (let y = 3; y < 13; y++) {
    const hw = Math.round(8 * Math.sin(((y - 2) / 11) * Math.PI));
    p(9 - hw, y, hw * 2, 1, y < 7 ? "#2f7a55" : "#1f5a3e");
  }
  for (let i = 0; i < 9; i++) p(3 + Math.floor(r() * 11), 3 + Math.floor(r() * 5), 3, 1, "#f4f8ff");
  p(4, 3, 10, 2, "#ffffff");
  if (r() < 0.5) for (let i = 0; i < 3; i++) p(4 + Math.floor(r() * 10), 7 + Math.floor(r() * 4), 1, 1, "#d63c3c");
  return outlineCanvas(c);
}

function rockSprite(seed, big) {
  const W = big ? 30 : 16, H = big ? 22 : 14;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const r = rng(seed);
  for (let y = 2; y < H; y++) {
    const t = (y - 2) / (H - 2);
    const hw = Math.round((W / 2 - 1) * Math.sqrt(Math.sin(Math.min(1, t * 1.1 + 0.15) * Math.PI)));
    p(W / 2 - hw, y, hw * 2, 1, y > H * 0.6 ? "#5e6778" : "#7a8496");
    p(W / 2 - hw, y, 2, 1, "#8f99aa");
  }
  for (let i = 0; i < W / 2; i++) {
    const x = 2 + Math.floor(r() * (W - 4));
    const y = 2 + Math.floor(r() * (H * 0.35));
    p(x, y, 3, 2, "#f4f8ff");
  }
  p(4, 2, W - 8, 2, "#ffffff");
  return outlineCanvas(c);
}

export const WALLS = {
  red: ["#b5483f", "#9a3a33"], blue: ["#4a6fa5", "#3c5b8a"], yellow: ["#e0b84f", "#c79e3e"], green: ["#4f8a5b", "#3f724a"],
  white: ["#e9e4da", "#cfc8bb"], teal: ["#3f8f8a", "#327470"], pink: ["#d98a9a", "#c27383"], wood: ["#8a5a3b", "#74492f"],
  cream: ["#efdcb6", "#d9c49a"], navy: ["#36477a", "#2b3964"],
};
const ROOFS = ["#5b3a3a", "#3c4a66", "#4a5a3a", "#6a3a2a", "#3a3a48"];
// палитры для «Колір будинку»
export const HOUSE_ROOFS = ["#5b3a3a", "#8a2f2f", "#6a3a2a", "#a8642a", "#4a5a3a", "#2f6a4a", "#3c4a66", "#2c4a9a", "#5a3a7a", "#3a3a48", "#6a6f7a", "#2a2a30"];
export const HOUSE_INNER = ["#d8c49a", "#f0e0b0", "#f2ece0", "#e0b8b8", "#f0c8d8", "#e6d6f0", "#c8c0e8", "#b9cfe0", "#a8c8e8", "#c6dcc0", "#a8d0b0", "#c9a27a"];

// Здание: дом / кафе / магазин / почта / избушка
function buildingSprite(o) {
  const wt = o.w;
  const BW = wt * 16;
  const pub = o.kind !== "house" && o.kind !== "cabin";
  const W = BW + 8, H = 96 + (o.tall ? 8 : 0) + (pub ? 14 : 0);
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const r = rng(o.seed || 1);
  const style = o.style || "plank";
  const [wc, wd] = WALLS[o.wall] || WALLS.red;
  const roofC = o.roof || ROOFS[(o.seed || 0) % ROOFS.length];
  const wallTop = H - 44;
  const cx = W / 2;

  // стены
  if (style === "log") {
    for (let y = wallTop; y < H; y += 6) {
      p(4, y, BW, 6, wc);
      p(4, y + 4, BW, 2, wd);
      p(4, y, BW, 1, shade(wc, 0.15));
      p(1, y, 4, 5, shade(wc, 0.1)); p(1, y + 1, 2, 3, "#c9a27a");
      p(W - 5, y, 4, 5, shade(wc, 0.1)); p(W - 3, y + 1, 2, 3, "#c9a27a");
    }
  } else {
    p(4, wallTop, BW, 44, wc);
    for (let y = wallTop + 4; y < H; y += 5) p(4, y, BW, 1, wd);
    for (let i = 0; i < BW / 6; i++) p(4 + Math.floor(r() * BW), wallTop + Math.floor(r() * 40), 2, 1, shade(wc, -0.08));
    p(4, wallTop, 2, 44, shade(wc, 0.1));
    p(W - 6, wallTop, 2, 44, wd);
  }
  p(4, H - 4, BW, 4, shade(wd, -0.25));

  // крыша
  const roofTop = (x) => Math.round(6 + Math.abs(x - cx) * (o.flat ? 0.08 : 0.32));
  const roofBot = wallTop + 6;
  for (let x = 0; x < W; x++) {
    const t = roofTop(x);
    p(x, t, 1, roofBot - t, roofC);
    for (let y = t + 2; y < roofBot; y += 4) p(x, y, 1, 1, shade(roofC, -0.25));
    // снег на крыше
    const sn = t + Math.round((roofBot - t) * 0.62 + Math.sin(x * 0.35 + (o.seed || 0)) * 2 + hash2(x, 1, o.seed) * 2);
    p(x, t, 1, sn - t, x < cx ? "#e4ecf7" : "#d5e0ee");
    p(x, t, 1, 3, "#f7fbff");
    p(x, sn - 3, 1, 2, x < cx ? "#d3deec" : "#c5d2e4");
    p(x, sn - 1, 1, 1, "#aebdd3");
    if (x % 3 === 0) p(x, t + 1, 1, 1, "#ffffff");
  }
  p(0, roofBot - 2, W, 2, shade(roofC, -0.35));
  // сосульки
  for (let x = 3; x < W - 3; x += 2 + Math.floor(r() * 4)) {
    const len = 1 + Math.floor(r() * 4);
    p(x, roofBot, 1, len, "#cdeaff");
    p(x, roofBot, 1, 1, "#ffffff");
  }
  // труба
  if (!o.noChimney) {
    const chx = Math.round(cx + BW * 0.25);
    const ct = roofTop(chx);
    p(chx, ct - 10, 8, 16, "#8a4a3a");
    for (let y = ct - 8; y < ct + 6; y += 3) p(chx + ((y / 3) % 2 ? 0 : 3), y, 1, 1, "#6e3a2e");
    p(chx - 1, ct - 12, 10, 3, "#ffffff");
    p(chx, ct - 13, 8, 1, "#f2f7ff");
    o._chimney = [chx + 4, ct - 13];
  }

  // окна
  const doorW = o.doorW || 16;
  const doorX = Math.round(cx - doorW / 2);
  const winY = wallTop + 10;
  const wins = [];
  const big = o.kind !== "house" && o.kind !== "cabin";
  const winW = big ? 22 : 16, winH = big ? 16 : 14;
  const slots = [];
  const leftSpace = doorX - 4, rightStart = doorX + doorW;
  const nSide = Math.max(1, Math.floor((leftSpace - 4) / (winW + 8)));
  for (let i = 0; i < nSide; i++) {
    const sx = Math.round(4 + (leftSpace - nSide * winW) / (nSide + 1) * (i + 1) + winW * i);
    slots.push(sx);
    slots.push(W - sx - winW);
  }
  void rightStart;
  for (const wx of slots) {
    p(wx - 1, winY - 1, winW + 2, winH + 2, o.trim || "#f2ead8");
    p(wx, winY, winW, winH, "#2b3f66");
    p(wx + 1, winY + 1, winW - 2, 3, "#3d5a8a");
    p(wx + 2, winY + 1, 2, 2, "#9fc3ef");
    p(wx + Math.floor(winW / 2), winY, 1, winH, o.trim || "#f2ead8");
    p(wx, winY + Math.floor(winH / 2), winW, 1, o.trim || "#f2ead8");
    p(wx - 2, winY + winH + 1, winW + 4, 2, "#ffffff");
    wins.push([wx, winY, winW, winH]);
    if (o.awning) {
      for (let i = 0; i < winW + 4; i++) p(wx - 2 + i, winY - 8, 1, 6, Math.floor(i / 3) % 2 ? o.awning : "#f5f0e8");
      p(wx - 2, winY - 9, winW + 4, 2, "#ffffff");
      p(wx - 2, winY - 2, winW + 4, 1, shade(o.awning, -0.3));
    }
  }
  o._windows = wins;

  // дверь
  const doorY = H - 26;
  p(doorX - 2, doorY - 2, doorW + 4, 28, o.trim || "#f2ead8");
  p(doorX, doorY, doorW, 26, o.doorColor || "#6e4429");
  for (let x = doorX + 3; x < doorX + doorW; x += 4) p(x, doorY + 1, 1, 24, shade(o.doorColor || "#6e4429", -0.2));
  if (doorW > 16) p(doorX + doorW / 2, doorY, 1, 26, "#3a2416");
  p(doorX + doorW - 4, doorY + 13, 2, 2, "#f0c544");
  p(doorX - 3, doorY - 4, doorW + 6, 2, "#ffffff");
  p(doorX - 2, H - 2, doorW + 4, 2, "#9aa3b0");
  if (o.kind === "house" || o.kind === "cabin") {
    // венок
    const wx = doorX + doorW / 2, wy = doorY + 7;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      p(Math.round(wx + Math.cos(ang) * 3.5) - 1, Math.round(wy + Math.sin(ang) * 3.5) - 1, 2, 2, a % 3 ? "#2f7a55" : "#1d5a3e");
    }
    p(wx - 1, wy + 3, 3, 2, "#d63c3c");
    // номер
    p(doorX + doorW + 4, doorY + 2, 7, 6, "#f2ead8");
    p(doorX + doorW + 5, doorY + 3, 5, 4, "#3d7fd9");
  }

  // вывеска
  if (o.sign) {
    const sw = 50, sx = Math.round(cx - sw / 2), sy = wallTop - 4;
    p(sx - 1, sy - 1, sw + 2, 16, "#f0c544"); p(sx, sy, sw, 14, "#3a2a22"); p(sx + 1, sy + 1, sw - 2, 12, "#5a3a24");
    p(sx + 2, sy + 2, sw - 4, 1, "#7a5234");
    drawSignIcon(p, o.sign, Math.round(cx) - 4, sy + 3);
    p(sx + 3, sy + 3, 1, 1, "#f0c544"); p(sx + sw - 4, sy + 3, 1, 1, "#f0c544"); p(sx + 3, sy + 10, 1, 1, "#f0c544"); p(sx + sw - 4, sy + 10, 1, 1, "#f0c544");
  }
  // громадські будівлі помітніші: прапорець, гірлянда, ліхтарі біля дверей
  if (pub) {
    const fx = Math.round(cx) - 1, ft = roofTop(cx);
    p(fx, ft - 16, 2, 17, "#5a5f6a"); p(fx - 1, ft - 18, 4, 2, "#f0c544");
    const fc = o.awning || "#d63c3c";
    for (let i = 0; i < 10; i++) p(fx + 2, ft - 15 + Math.floor(i / 3), 10 - i, 1, i % 3 === 0 ? shade(fc, 0.2) : fc);
    for (let x = 3; x < W - 3; x += 5) {
      const y = roofBot + 2 + Math.round(Math.sin(x * 0.4) * 1.2);
      p(x, y, 2, 2, ["#ffd25a", "#ff7a6a", "#7ad0ff", "#9dffc8", "#ff8ab8"][Math.floor(x / 5) % 5]);
    }
    const lan = [[doorX - 9, doorY + 4], [doorX + doorW + 4, doorY + 4]];
    for (const [lx, ly] of lan) {
      p(lx + 2, ly - 3, 1, 3, "#3a3d48"); p(lx, ly, 5, 7, "#3a3d48"); p(lx + 1, ly + 1, 3, 5, "#ffd86a"); p(lx, ly - 1, 5, 1, "#5a5f6a");
    }
    o._lanterns = lan.map(([lx, ly]) => [lx + 2, ly + 3]);
  }

  // сугробы у стен
  for (let i = 0; i < 6; i++) {
    const x = 4 + Math.floor(r() * (BW - 10));
    if (x > doorX - 8 && x < doorX + doorW + 2) continue;
    p(x, H - 5, 6 + Math.floor(r() * 6), 5, "#f4f8ff");
    p(x + 1, H - 6, 4, 1, "#ffffff");
  }
  o._doorX = doorX; o._doorW = doorW;
  return outlineCanvas(c);
}

function drawSignIcon(p, kind, x, y) {
  if (kind === "cafe") {
    p(x, y + 2, 6, 6, "#f2f2f2"); p(x + 6, y + 3, 2, 3, "#f2f2f2"); p(x, y + 2, 6, 1, "#6b3e1f"); p(x + 1, y, 1, 2, "#ffffff90"); p(x + 4, y - 1, 1, 2, "#ffffff90");
    p(x - 12, y + 3, 8, 4, "#f0c544"); p(x + 12, y + 3, 8, 4, "#f0c544");
  } else if (kind === "shop") {
    p(x, y + 1, 8, 7, "#d63c3c"); p(x + 3, y + 1, 2, 7, "#f0c544"); p(x, y + 3, 8, 2, "#f0c544");
    p(x - 12, y + 3, 8, 4, "#4caf6a"); p(x + 12, y + 3, 8, 4, "#4caf6a");
  } else if (kind === "post") {
    p(x - 1, y + 1, 10, 7, "#f2f2f2"); p(x - 1, y + 1, 1, 1, "#3d7fd9");
    for (let i = 0; i < 5; i++) { p(x - 1 + i, y + 1 + i, 1, 1, "#3d7fd9"); p(x + 8 - i, y + 1 + i, 1, 1, "#3d7fd9"); }
  } else if (kind === "furn") {
    // крісло на вивісці
    p(x, y + 1, 8, 3, "#c4622a"); p(x - 1, y + 3, 2, 4, "#a84e20"); p(x + 7, y + 3, 2, 4, "#a84e20"); p(x + 1, y + 4, 6, 2, "#e08a4a"); p(x, y + 7, 1, 2, "#5a3418"); p(x + 7, y + 7, 1, 2, "#5a3418");
    p(x - 12, y + 3, 8, 4, "#a8642a"); p(x + 12, y + 3, 8, 4, "#a8642a");
  } else if (kind === "station") {
    // вокзальний годинник
    p(x - 1, y - 1, 10, 10, "#1b1f2e"); p(x, y, 8, 8, "#f2ead8"); p(x + 3, y + 1, 2, 3, "#1b1f2e"); p(x + 4, y + 4, 3, 1, "#1b1f2e");
    p(x - 13, y + 3, 9, 4, "#2c4a9a"); p(x + 12, y + 3, 9, 4, "#2c4a9a"); p(x - 13, y + 5, 9, 1, "#f0c544"); p(x + 12, y + 5, 9, 1, "#f0c544");
  } else if (kind === "metro") {
    p(x - 1, y, 10, 9, "#3d7fd9"); p(x + 1, y + 2, 1, 5, "#fff"); p(x + 6, y + 2, 1, 5, "#fff"); p(x + 2, y + 3, 1, 1, "#fff"); p(x + 5, y + 3, 1, 1, "#fff"); p(x + 3, y + 4, 2, 1, "#fff");
  }
}

function lampSprite() {
  const [c, ctx] = makeCanvas(10, 36);
  const p = P(ctx);
  p(4, 10, 2, 24, "#2e3440"); p(4, 10, 1, 24, "#4a5262");
  p(2, 32, 6, 3, "#2e3440");
  p(2, 3, 6, 7, "#2e3440"); p(3, 4, 4, 5, "#ffe9a8"); p(3, 4, 1, 5, "#fff6d6");
  p(1, 2, 8, 2, "#2e3440"); p(1, 1, 8, 1, "#ffffff"); p(2, 0, 6, 1, "#f2f7ff");
  p(3, 11, 1, 1, "#d63c3c"); p(5, 12, 2, 1, "#1d5a3e");
  return outlineCanvas(c);
}

function benchSprite(variant = 0) {
  const [c, ctx] = makeCanvas(32, 18);
  const p = P(ctx);
  const w = variant ? "#5a3a24" : "#8a5a3b";
  p(2, 2, 28, 3, w); p(2, 6, 28, 3, w); p(2, 2, 28, 1, shade(w, 0.2));
  p(2, 10, 28, 3, w); p(2, 10, 28, 1, shade(w, 0.2));
  p(4, 13, 2, 4, "#2e3440"); p(26, 13, 2, 4, "#2e3440");
  p(3, 9, 26, 1, "#ffffff"); p(5, 1, 10, 1, "#ffffff"); p(18, 9, 7, 2, "#f4f8ff");
  return outlineCanvas(c);
}

function fenceSprite(vertical) {
  const [c, ctx] = makeCanvas(16, 20);
  const p = P(ctx);
  const w = "#7a5234";
  if (!vertical) {
    p(0, 8, 16, 2, w); p(0, 13, 16, 2, w);
    p(1, 4, 3, 14, "#6e4429"); p(1, 3, 3, 1, "#ffffff"); p(0, 7, 16, 1, "#ffffff");
  } else {
    p(6, 0, 3, 20, "#6e4429"); p(6, 0, 1, 20, "#8a5a3b"); p(6, 0, 3, 2, "#ffffff");
  }
  return outlineCanvas(c);
}

function boardSprite(vertical) {
  const [c, ctx] = makeCanvas(16, 14);
  const p = P(ctx);
  if (!vertical) {
    p(0, 4, 16, 9, "#f2f7ff"); p(0, 4, 16, 2, "#3d7fd9"); p(0, 11, 16, 2, "#d63c3c"); p(0, 3, 16, 1, "#ffffff");
    p(7, 6, 2, 5, "#dfe8f5");
  } else {
    p(5, 0, 6, 14, "#f2f7ff"); p(5, 0, 2, 14, "#3d7fd9"); p(5, 0, 6, 1, "#ffffff");
  }
  return outlineCanvas(c);
}

function xtreeSprite() {
  const W = 56, H = 88;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const r = rng(77);
  const cx = W / 2;
  p(cx - 4, H - 12, 8, 10, "#5a3a24");
  p(cx - 8, H - 6, 16, 5, "#a33a2f"); p(cx - 8, H - 6, 16, 1, "#f0c544");
  const lights = [];
  for (let i = 0; i < 5; i++) {
    const y0 = 8 + i * 14;
    const lh = 20;
    const wb = 14 + i * 9;
    for (let row = 0; row < lh; row++) {
      const hw = Math.max(1, Math.round(((row + 1) / lh) * (wb / 2)));
      const y = y0 + row;
      if (y > H - 12) break;
      p(cx - hw, y, hw * 2, 1, "#1d5a3e");
      p(cx - hw, y, Math.floor(hw * 0.9), 1, "#24704d");
      if (row < 2) p(cx - hw, y, hw * 2, 1, "#f4f8ff");
      if (row > 3 && r() < 0.28) {
        const sx = Math.round(cx - hw + 1 + r() * (hw * 2 - 2));
        const col = ["#d63c3c", "#f0c544", "#3d7fd9", "#d25a9c", "#f2f2f2"][Math.floor(r() * 5)];
        p(sx, y, 2, 2, col);
        p(sx, y, 1, 1, "#ffffff");
      }
      if (row === lh - 3) {
        for (let k = -hw + 2; k < hw - 1; k += 5) lights.push([cx + k, y]);
      }
    }
  }
  // звезда
  p(cx - 1, 0, 2, 8, "#f0c544"); p(cx - 4, 3, 8, 2, "#f0c544"); p(cx - 2, 2, 4, 4, "#ffe27a"); p(cx - 1, 3, 1, 1, "#ffffff");
  const out = outlineCanvas(c);
  out._lights = lights;
  return out;
}

function snowmanSprite(seed) {
  const [c, ctx] = makeCanvas(18, 28);
  const p = P(ctx);
  const ball = (cx, cy, r0) => {
    for (let y = -r0; y <= r0; y++) {
      const w = Math.round(Math.sqrt(r0 * r0 - y * y));
      p(cx - w, cy + y, w * 2, 1, y > r0 * 0.3 ? "#dfe8f5" : "#ffffff");
    }
  };
  ball(9, 21, 7); ball(9, 12, 5); ball(9, 6, 4);
  p(6, 0, 7, 3, "#2a2a35"); p(4, 3, 11, 1, "#2a2a35"); p(6, 2, 7, 1, "#d63c3c");
  p(7, 5, 1, 1, "#222"); p(10, 5, 1, 1, "#222"); p(9, 7, 4, 1, "#f08a2a"); p(9, 6, 2, 1, "#f08a2a");
  p(9, 11, 1, 1, "#222"); p(9, 14, 1, 1, "#222");
  const sc = ["#d63c3c", "#3d7fd9", "#4caf6a"][seed % 3];
  p(5, 9, 9, 2, sc); p(11, 11, 2, 4, sc);
  p(2, 11, 4, 1, "#6e4429"); p(1, 10, 1, 1, "#6e4429"); p(13, 11, 4, 1, "#6e4429"); p(16, 10, 1, 1, "#6e4429");
  return outlineCanvas(c);
}

function stallSprite(seed) {
  const [c, ctx] = makeCanvas(50, 46);
  const p = P(ctx);
  const r = rng(seed);
  const col = ["#d63c3c", "#4caf6a", "#3d7fd9", "#e0793a"][seed % 4];
  p(4, 14, 2, 30, "#5a3a24"); p(44, 14, 2, 30, "#5a3a24");
  p(2, 28, 46, 16, "#8a5a3b"); for (let y = 31; y < 44; y += 4) p(2, y, 46, 1, "#74492f");
  p(1, 26, 48, 3, "#a87446");
  for (let i = 0; i < 9; i++) {
    const gx = 4 + i * 5;
    p(gx, 22 + Math.floor(r() * 2), 4, 4, ["#f0c544", "#d63c3c", "#f2f2f2", "#b9783d", "#4caf6a"][Math.floor(r() * 5)]);
  }
  for (let x = 0; x < 50; x++) p(x, 6 + Math.floor(Math.abs(x - 25) * 0.08), 1, 9, Math.floor(x / 5) % 2 ? col : "#f5f0e8");
  for (let x = 0; x < 50; x += 5) p(x, 15, 5, 2, Math.floor(x / 5) % 2 ? col : "#f5f0e8");
  p(0, 3, 50, 5, "#ffffff"); p(2, 2, 46, 1, "#f2f7ff");
  p(23, 17, 4, 5, "#ffe9a8");
  return outlineCanvas(c);
}

function stationSprite() {
  const W = 104, H = 78;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  // платформа
  p(4, 44, 96, 34, "#9aa3b0"); p(4, 44, 96, 2, "#b8c0cc");
  for (let x = 8; x < 100; x += 12) p(x, 46, 1, 32, "#86909e");
  p(4, 74, 96, 4, "#6b7486");
  // колонны
  for (const x of [10, 50, 90]) { p(x, 14, 4, 32, "#c8d0dc"); p(x, 14, 1, 32, "#e8eef6"); }
  // стеклянная крыша
  p(0, 6, W, 12, "#7fb4d8"); p(0, 6, W, 2, "#ffffff");
  for (let x = 2; x < W; x += 8) p(x, 8, 1, 10, "#5a8fb8");
  p(0, 17, W, 2, "#4a5262");
  p(0, 2, W, 5, "#f2f7ff"); p(4, 1, W - 8, 1, "#ffffff");
  // вывеска
  p(42, 22, 20, 12, "#2c4a9a"); drawSignIcon(p, "metro", 48, 24);
  // скамейка и табло
  p(18, 52, 18, 3, "#8a5a3b"); p(19, 55, 2, 4, "#2e3440"); p(33, 55, 2, 4, "#2e3440");
  p(68, 24, 16, 8, "#1b1f2a"); p(70, 26, 4, 1, "#f0c544"); p(75, 26, 7, 1, "#4caf6a"); p(70, 29, 10, 1, "#f0c544");
  // жёлтая линия
  p(4, 62, 96, 2, "#f0c544");
  return outlineCanvas(c);
}

function kotaSprite(seed) {
  const W = 56, H = 62;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const cx = W / 2;
  const hide = ["#9a8a72", "#8a7a64", "#a89880"][seed % 3];
  // шесты
  for (let i = -3; i <= 3; i += 2) { p(cx + i * 2, 0, 1, 10, "#5a3a24"); }
  for (let y = 8; y < H - 2; y++) {
    const hw = Math.round(((y - 8) / (H - 10)) * (W / 2 - 2)) + 2;
    p(cx - hw, y, hw * 2, 1, hide);
    for (let k = -hw; k < hw; k += 7) p(cx + k, y, 1, 1, shade(hide, -0.18));
    if (y < 26) {
      const sn = Math.round(hw * 0.7);
      p(cx - hw, y, Math.max(1, hw - sn + 2), 1, "#f4f8ff");
      p(cx + sn - 2, y, hw - sn + 2, 1, "#e6eef8");
    }
    p(cx - hw, y, 1, 1, shade(hide, -0.3));
  }
  for (let y = 26; y < H - 2; y += 6) p(cx - 2 - (y - 26) / 2, y, (y - 26) + 4, 1, shade(hide, -0.1));
  // вход
  for (let y = 38; y < H - 2; y++) {
    const hw = Math.round((y - 38) * 0.4) + 2;
    p(cx - hw, y, hw * 2, 1, "#3a2a1e");
  }
  p(cx - 1, 38, 2, 2, "#ffb84a");
  // узор саамов
  for (let x = cx - 20; x < cx + 20; x += 4) { p(x, 48, 2, 2, "#d63c3c"); p(x + 2, 50, 2, 2, "#3d7fd9"); }
  p(2, H - 3, W - 4, 3, "#f4f8ff");
  return outlineCanvas(c);
}

function campfireSprite() {
  const [c, ctx] = makeCanvas(18, 14);
  const p = P(ctx);
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    p(Math.round(9 + Math.cos(ang) * 7) - 1, Math.round(8 + Math.sin(ang) * 4) - 1, 3, 2, a % 2 ? "#7a8496" : "#5e6778");
  }
  p(4, 7, 10, 2, "#6e4429"); p(6, 9, 7, 2, "#5a3a24"); p(5, 7, 1, 1, "#c9a27a");
  return outlineCanvas(c);
}

function telescopeSprite() {
  const [c, ctx] = makeCanvas(16, 24);
  const p = P(ctx);
  p(7, 10, 2, 12, "#3a3d48"); p(3, 20, 2, 3, "#3a3d48"); p(11, 20, 2, 3, "#3a3d48");
  p(4, 16, 1, 5, "#3a3d48"); p(11, 16, 1, 5, "#3a3d48");
  p(2, 4, 12, 5, "#c99a3a"); p(2, 4, 12, 1, "#f0c544"); p(0, 3, 3, 7, "#8a6a2a"); p(13, 5, 3, 3, "#8a6a2a");
  p(6, 9, 4, 2, "#2e3440");
  return outlineCanvas(c);
}

function woodpileSprite() {
  const [c, ctx] = makeCanvas(32, 20);
  const p = P(ctx);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5 - row; i++) {
      const x = 2 + row * 3 + i * 6, y = 14 - row * 5;
      p(x, y, 6, 5, "#7a5234"); p(x + 1, y + 1, 4, 3, "#c9a27a"); p(x + 2, y + 2, 2, 1, "#a87446");
    }
  }
  p(8, 3, 16, 2, "#ffffff"); p(4, 8, 6, 1, "#f4f8ff");
  return outlineCanvas(c);
}

function sleighSprite() {
  const [c, ctx] = makeCanvas(34, 22);
  const p = P(ctx);
  p(2, 18, 30, 2, "#f0c544"); p(30, 14, 2, 5, "#f0c544"); p(31, 13, 2, 2, "#f0c544");
  p(4, 15, 2, 3, "#c99a3a"); p(26, 15, 2, 3, "#c99a3a");
  p(3, 6, 26, 10, "#c0282d"); p(3, 6, 26, 2, "#e04a4a"); p(3, 14, 26, 2, "#8a1f2d");
  p(26, 2, 4, 6, "#c0282d"); p(3, 10, 26, 1, "#f0c544");
  p(7, 0, 7, 6, "#4caf6a"); p(10, 0, 1, 6, "#f0c544"); p(15, 2, 6, 4, "#3d7fd9"); p(17, 2, 1, 4, "#f2f2f2");
  return outlineCanvas(c);
}

function kennelSprite() {
  const [c, ctx] = makeCanvas(32, 30);
  const p = P(ctx);
  p(3, 12, 26, 16, "#8a5a3b"); for (let y = 15; y < 28; y += 4) p(3, y, 26, 1, "#74492f");
  for (let x = 0; x < 32; x++) { const t = 2 + Math.abs(x - 16) * 0.6; p(x, t, 1, 13 - t + 1, "#a33a2f"); p(x, t, 1, 4, "#ffffff"); }
  p(11, 17, 10, 11, "#2a1d14"); p(12, 16, 8, 1, "#2a1d14");
  p(12, 10, 8, 3, "#f2ead8");
  return outlineCanvas(c);
}

function signSprite() {
  const [c, ctx] = makeCanvas(20, 26);
  const p = P(ctx);
  p(9, 8, 2, 17, "#6e4429");
  p(1, 3, 18, 9, "#8a5a3b"); p(2, 4, 16, 1, "#a87446"); p(1, 2, 18, 2, "#ffffff");
  p(4, 6, 12, 1, "#3a2416"); p(4, 8, 8, 1, "#3a2416");
  return outlineCanvas(c);
}

function iceholeSprite() {
  const [c, ctx] = makeCanvas(16, 12);
  const p = P(ctx);
  for (let y = 0; y < 10; y++) {
    const w = Math.round(7 * Math.sqrt(1 - ((y - 5) / 5.2) ** 2));
    p(8 - w, y + 1, w * 2, 1, "#e8f6ff");
  }
  for (let y = 2; y < 9; y++) {
    const w = Math.round(5 * Math.sqrt(1 - ((y - 5.5) / 3.6) ** 2));
    p(8 - w, y + 1, w * 2, 1, y < 5 ? "#1b3a5a" : "#24507a");
  }
  p(5, 4, 3, 1, "#5a8fb8");
  return c;
}

function trackPillarSprite() {
  const [c, ctx] = makeCanvas(12, 30);
  const p = P(ctx);
  p(3, 0, 6, 28, "#b8c0cc"); p(3, 0, 2, 28, "#dde4ee"); p(8, 0, 1, 28, "#86909e");
  p(1, 26, 10, 4, "#86909e");
  return outlineCanvas(c);
}

// ----- интерьер -----
function counterSprite(w, seed) {
  const W = w * 16;
  const [c, ctx] = makeCanvas(W, 28);
  const p = P(ctx);
  p(0, 4, W, 6, "#c9a27a"); p(0, 4, W, 1, "#e0c39a"); p(0, 9, W, 1, "#8a5a3b");
  p(0, 10, W, 18, "#7a4e33");
  for (let x = 4; x < W; x += 8) p(x, 12, 1, 14, "#6a4229");
  p(0, 26, W, 2, "#4a2e1e");
  // кофемашина, касса, витрина
  if (seed !== 2) {
    p(6, -2 + 2, 12, 8, "#3a3d48"); p(7, 1, 10, 2, "#8a8f99"); p(10, 5, 2, 2, "#d63c3c"); p(14, 5, 2, 2, "#4caf6a");
    p(W - 18, 1, 12, 7, "#2e3440"); p(W - 17, 2, 10, 3, "#7fe0a0");
    if (W > 80) { p(30, 0, 30, 8, "#bfe3ff80"); p(32, 4, 5, 3, "#b9783d"); p(39, 4, 5, 3, "#d9a35b"); p(46, 4, 5, 3, "#f2f2f2"); p(53, 4, 4, 3, "#b9783d"); }
  } else {
    p(6, 0, 10, 8, "#c9a27a"); p(7, 2, 8, 1, "#d63c3c"); p(W - 20, 0, 14, 8, "#f2ead8");
  }
  return outlineCanvas(c);
}

function shelfSprite(kind, seed) {
  const [c, ctx] = makeCanvas(32, 30);
  const p = P(ctx);
  const r = rng(seed);
  p(1, 0, 30, 30, "#6e4429"); p(2, 1, 28, 28, "#4a2e1e");
  for (let s = 0; s < 3; s++) {
    const y = 2 + s * 9;
    p(2, y + 7, 28, 2, "#8a5a3b");
    for (let i = 0; i < 6; i++) {
      const col = kind === "post" ? ["#c9a27a", "#b9783d", "#e0c39a"][Math.floor(r() * 3)] : ["#d63c3c", "#3d7fd9", "#f0c544", "#4caf6a", "#d25a9c", "#f2f2f2"][Math.floor(r() * 6)];
      const h = 3 + Math.floor(r() * 4);
      p(3 + i * 4 + Math.floor(r() * 2), y + 7 - h, 3, h, col);
    }
  }
  return outlineCanvas(c);
}

function menuBoardSprite() {
  const [c, ctx] = makeCanvas(40, 22);
  const p = P(ctx);
  p(0, 0, 40, 22, "#6e4429"); p(2, 2, 36, 18, "#24332c");
  for (let i = 0; i < 4; i++) { p(5, 5 + i * 4, 18, 1, "#e8f0e8"); p(30, 5 + i * 4, 5, 1, "#f0c544"); }
  return c;
}

// ----- мебель для домов -----
export const FURN = {
  bed: { name: "Ліжко", price: 40, w: 1, h: 2, v: 12, cat: "bedroom" },
  sofa: { name: "Диван", price: 50, w: 2, h: 1, v: 12, cat: "living" },
  armchair: { name: "Крісло", price: 30, w: 1, h: 1, v: 12, cat: "living" },
  table: { name: "Стіл", price: 25, w: 2, h: 1, v: 5, cat: "kitchen" },
  chair: { name: "Стілець", price: 10, w: 1, h: 1, v: 5, cat: "kitchen" },
  rug: { name: "Килим", price: 20, w: 2, h: 2, flat: true, v: 12, cat: "decor" },
  fireplace: { name: "Камін", price: 80, w: 2, h: 1, light: true, v: 1, cat: "living" },
  xtree: { name: "Ялинка", price: 60, w: 1, h: 1, light: true, v: 1, cat: "decor" },
  plant: { name: "Фікус", price: 12, w: 1, h: 1, v: 5, cat: "decor" },
  shelf: { name: "Книжкова шафа", price: 35, w: 2, h: 1, v: 1, cat: "living" },
  lamp: { name: "Торшер", price: 18, w: 1, h: 1, light: true, v: 6, cat: "living" },
  tv: { name: "Телевізор", price: 70, w: 2, h: 1, v: 1, cat: "living" },
  piano: { name: "Піаніно", price: 120, w: 2, h: 1, v: 1, cat: "living" },
  cat: { name: "Котик у лежанці", price: 45, w: 1, h: 1, v: 3, cat: "decor" },
  gifts: { name: "Подарунки", price: 10, w: 1, h: 1, v: 12, cat: "decor" },
  globe: { name: "Сніжна куля", price: 15, w: 1, h: 1, v: 1, cat: "decor" },
  bear: { name: "Плюшевий ведмедик", price: 20, w: 1, h: 1, v: 2, cat: "bedroom" },
  window: { name: "Вікно з гірляндою", price: 25, w: 2, h: 1, flat: true, wall: true, v: 1, light: true, cat: "decor" },
  // кухня
  stove: { name: "Плита", price: 60, w: 1, h: 1, v: 6, ex: 8, cat: "kitchen" },
  fridge: { name: "Холодильник", price: 75, w: 1, h: 1, v: 6, ex: 16, cat: "kitchen" },
  sink: { name: "Кухонна мийка", price: 45, w: 1, h: 1, v: 5, ex: 8, cat: "kitchen" },
  counter: { name: "Кухонна тумба", price: 30, w: 1, h: 1, v: 5, ex: 10, cat: "kitchen" },
  roundtable: { name: "Круглий столик", price: 22, w: 1, h: 1, v: 5, ex: 6, cat: "kitchen" },
  // спальня
  wardrobe: { name: "Шафа", price: 65, w: 2, h: 1, v: 5, ex: 18, cat: "bedroom" },
  dresser: { name: "Комод", price: 40, w: 1, h: 1, v: 5, ex: 12, cat: "bedroom" },
  nightstand: { name: "Тумбочка з лампою", price: 28, w: 1, h: 1, v: 5, ex: 14, light: true, cat: "bedroom" },
  mirror: { name: "Дзеркало", price: 22, w: 1, h: 1, v: 5, ex: 8, flat: true, wall: true, cat: "bedroom" },
  coatrack: { name: "Вішалка", price: 20, w: 1, h: 1, v: 1, ex: 14, cat: "bedroom" },
  // вітальня
  clock: { name: "Годинник з маятником", price: 55, w: 1, h: 1, v: 5, ex: 18, cat: "living" },
  desk: { name: "Письмовий стіл", price: 50, w: 2, h: 1, v: 5, ex: 10, cat: "living" },
  pouf: { name: "Пуф", price: 15, w: 1, h: 1, v: 12, ex: 4, cat: "living" },
  aquarium: { name: "Акваріум", price: 85, w: 2, h: 1, v: 1, ex: 10, light: true, cat: "living" },
  // ванна
  bathtub: { name: "Ванна", price: 90, w: 2, h: 1, v: 6, ex: 6, cat: "bath" },
  washbasin: { name: "Умивальник", price: 30, w: 1, h: 1, v: 6, ex: 6, cat: "bath" },
  washer: { name: "Пральна машина", price: 60, w: 1, h: 1, v: 6, ex: 6, cat: "bath" },
  // декор
  garland: { name: "Гірлянда на стіну", price: 20, w: 2, h: 1, v: 4, ex: 6, flat: true, wall: true, light: true, cat: "decor" },
  picture: { name: "Картина", price: 18, w: 1, h: 1, v: 4, ex: 6, flat: true, wall: true, cat: "decor" },
  flowers: { name: "Вазон з квітами", price: 14, w: 1, h: 1, v: 5, ex: 10, cat: "decor" },
  woodbasket: { name: "Кошик з дровами", price: 16, w: 1, h: 1, v: 1, ex: 4, cat: "decor" },
  // сувеніри — у кожній крамниці свої
  gingerhouse: { name: "Пряниковий будиночок", price: 25, w: 1, h: 1, v: 1, souv: "amela" },
  nutcracker: { name: "Лускунчик", price: 30, w: 1, h: 1, v: 2, souv: "amela" },
  candle: { name: "Свічка-ялинка", price: 12, w: 1, h: 1, v: 1, light: true, souv: "amela" },
  wreath: { name: "Різдвяний вінок", price: 18, w: 1, h: 1, v: 1, flat: true, wall: true, souv: "amela" },
  deerfig: { name: "Фігурка оленя", price: 28, w: 1, h: 1, v: 1, souv: "winterfell" },
  huskytoy: { name: "Плюшевий хаскі", price: 22, w: 1, h: 1, v: 1, souv: "winterfell" },
  sdrum: { name: "Саамський бубон", price: 35, w: 1, h: 1, v: 1, flat: true, wall: true, souv: "winterfell" },
  aurorajar: { name: "Сяйво в банці", price: 40, w: 1, h: 1, v: 1, light: true, souv: "winterfell" },
  monomodel: { name: "Модель монорейки", price: 45, w: 2, h: 1, v: 1, souv: "aurora" },
  mountpic: { name: "Картина «Гори»", price: 30, w: 2, h: 1, v: 1, flat: true, wall: true, souv: "aurora" },
  rinkcup: { name: "Кубок ковзанки", price: 50, w: 1, h: 1, v: 1, souv: "aurora" },
  skiswall: { name: "Лижі на стіні", price: 30, w: 1, h: 1, v: 1, flat: true, wall: true, souv: "ski" },
  medal: { name: "Медаль «Спуск»", price: 20, w: 1, h: 1, v: 1, flat: true, wall: true, souv: "ski" },
  crystal: { name: "Гірський кришталь", price: 35, w: 1, h: 1, v: 1, light: true, souv: "ski" },
  minisled: { name: "Санчата-сувенір", price: 18, w: 1, h: 1, v: 1, souv: "ski" },
  snowboard: { name: "Сноуборд-стійка", price: 38, w: 1, h: 1, v: 2, souv: "ski" },
  carnmask: { name: "Карнавальна маска", price: 22, w: 1, h: 1, v: 2, flat: true, wall: true, souv: "carnival" },
  musicbox: { name: "Скринька-карусель", price: 40, w: 1, h: 1, v: 1, souv: "carnival" },
  ferrismodel: { name: "Колесо огляду (модель)", price: 45, w: 1, h: 1, v: 1, light: true, souv: "carnival" },
  carnbear: { name: "Ведмедик із тиру", price: 26, w: 1, h: 1, v: 2, souv: "carnival" },
  carnlamp: { name: "Паперовий ліхтарик", price: 15, w: 1, h: 1, v: 2, light: true, souv: "carnival" },
};
// категорії меблів у крамниці
export const FURN_CATS = [["living", "Вітальня"], ["bedroom", "Спальня"], ["kitchen", "Кухня"], ["bath", "Ванна"], ["decor", "Декор"]];
// назви наборів сувенірів
export const SOUV_SETS = { amela: "Сувеніри Amela", winterfell: "Сувеніри Northland", aurora: "Сувеніри Aurora", ski: "Сувеніри лижної траси", carnival: "Сувеніри зимового карнавалу" };
// поворот меблів r: 0 — до нас (вниз), 1 — ліворуч, 2 — від нас (вгору), 3 — праворуч
export const ROT_FACE = ["down", "left", "up", "right"];
// старі стільці зберігали напрям у v (колір + 2 × напрям)
export function chairFace(v, r) { return r != null ? ROT_FACE[r & 3] : ["down", "left", "right", "up"][Math.floor((v || 0) / 2) % 4]; }
export function seatFace(o) {
  if (o.type === "f_chair") return chairFace(o.v, o.r);
  if (o.type === "f_sofa" || o.type === "f_armchair") return ROT_FACE[(o.r || 0) & 3];
  return o.face || "down";
}
// розмір меблів з урахуванням повороту
export function furnDims(t, r) {
  const f = FURN[t];
  if (!f) return [1, 1];
  return (r || 0) % 2 && !f.wall ? [f.h, f.w] : [f.w, f.h];
}
const FCOL = ["#d63c3c", "#3d7fd9", "#4caf6a", "#d25a9c", "#e0793a", "#f0c544", "#7b4fcf", "#2f8f87", "#8a8f99", "#3a3d48", "#f2ead8", "#8a1f2d"];
const WOODS = ["#a87446", "#5a3a24", "#c9a27a", "#f2ead8", "#3a3d48"];
const POTS = ["#c9603c", "#3d7fd9", "#f2f2f2", "#4caf6a", "#d25a9c"];
const SHADES = ["#f2ead8", "#f0c544", "#e0793a", "#d25a9c", "#7ab0ff", "#9dffc8"];
const APPL = ["#eef0f4", "#3a3d48", "#d63c3c", "#7ab0ff", "#f0c544", "#8fd6b0"];
const PICS = ["#7ab0ff", "#e0793a", "#4caf6a", "#d25a9c"];
const BLOOMS = ["#d63c3c", "#f0c544", "#d25a9c", "#7ab0ff", "#f2f2f2"];
const BULBS = ["#ffd25a", "#ff6a6a", "#7ab0ff", "#9dffc8"];
const WOODEN = new Set(["table", "chair", "sink", "counter", "roundtable", "wardrobe", "dresser", "nightstand", "mirror", "clock", "desk"]);
const APPLIANCE = new Set(["stove", "fridge", "washer", "bathtub", "washbasin"]);
// колір-зразок для кнопок вибору кольору
export function furnSwatch(id, v) {
  if (WOODEN.has(id)) return WOODS[v % 5];
  if (APPLIANCE.has(id)) return APPL[v % 6];
  if (id === "picture") return PICS[v % 4];
  if (id === "flowers") return BLOOMS[v % 5];
  if (id === "garland") return BULBS[v % 4];
  if (id === "plant") return POTS[v % 5];
  if (id === "lamp") return SHADES[v % 6];
  if (id === "cat") return ["#e0793a", "#3a3d48", "#f2f2f2"][v % 3];
  if (id === "bear") return v ? "#f2ead8" : "#a87446";
  if (id === "nutcracker") return v ? "#2c4a9a" : "#d63c3c";
  if (id === "snowboard") return v ? "#5ff0b8" : "#ff8ab8";
  return FCOL[v % FCOL.length];
}

function furnSprite(id, v = 0, face = null) {
  const f = FURN[id];
  const W = f.w * 16, Hh = f.h * 16;
  const extra = f.ex ?? (id === "lamp" ? 16 : id === "xtree" ? 16 : id === "shelf" || id === "piano" || id === "fireplace" || id === "nutcracker" || id === "snowboard" ? 12 : id === "chair" ? 8 : 6);
  const [c, ctx] = makeCanvas(W, Hh + extra);
  const p = P(ctx);
  const o = extra;
  const col = FCOL[v % FCOL.length];
  const wood = WOODS[v % 5], wd = shade(wood, -0.3), ap = APPL[v % 6];
  const steel = "#a0a8b4", knob = "#f0c544";
  switch (id) {
    // ---------- кухня ----------
    case "stove":
      p(1, o - 6, 14, 7, "#c8ccd6"); p(1, o - 6, 14, 1, "#e4e8ee");
      for (const [x, y] of [[3, -5], [9, -5], [3, -2], [9, -2]]) { p(x, o + y, 4, 2, "#2a2d38"); }
      p(4, o - 5, 2, 1, "#ff6a3c"); p(10, o - 2, 2, 1, "#ff9a3c");
      p(1, o + 1, 14, 14, ap); p(14, o + 1, 1, 14, shade(ap, -0.15));
      for (let x = 3; x < 13; x += 3) p(x, o + 2, 2, 1, "#2a2d38");
      p(3, o + 4, 10, 1, steel); p(3, o + 6, 10, 7, "#2a2d38"); p(4, o + 7, 8, 1, "#5a5f6a"); p(4, o + 10, 8, 2, "#7a3a20");
      p(2, o + 15, 2, 1, "#2a2d38"); p(12, o + 15, 2, 1, "#2a2d38");
      break;
    case "fridge":
      p(1, o - 15, 14, 30, ap); p(1, o - 15, 14, 2, shade(ap, 0.15)); p(14, o - 15, 1, 30, shade(ap, -0.15));
      p(1, o - 5, 14, 1, shade(ap, -0.3)); p(12, o - 12, 1, 5, steel); p(12, o - 2, 1, 8, steel);
      p(3, o - 11, 2, 2, "#d63c3c"); p(6, o - 9, 2, 2, "#4caf6a"); p(3, o + 1, 4, 5, "#f2ead8"); p(4, o + 2, 2, 1, "#8a8f99"); p(4, o + 4, 2, 1, "#8a8f99"); p(8, o + 4, 2, 2, "#3d7fd9");
      break;
    case "sink":
      p(1, o + 1, 14, 14, wood); p(8, o + 3, 1, 10, wd); p(6, o + 7, 1, 1, knob); p(10, o + 7, 1, 1, knob); p(1, o + 1, 14, 1, wd);
      p(0, o - 5, 16, 6, "#d8dce4"); p(0, o - 5, 16, 1, "#f2f4f8"); p(3, o - 4, 10, 4, "#8a9aaa"); p(4, o - 3, 8, 2, "#6a7a8a");
      p(7, o - 8, 2, 4, steel); p(7, o - 8, 4, 1, steel); p(10, o - 7, 1, 1, "#7ac8ff");
      break;
    case "counter":
      p(1, o + 1, 14, 14, wood); p(1, o + 5, 14, 1, wd); p(1, o + 10, 14, 1, wd); p(6, o + 3, 4, 1, steel); p(6, o + 7, 4, 1, steel); p(6, o + 12, 4, 1, steel);
      p(0, o - 5, 16, 6, "#e8e0d0"); p(0, o - 5, 16, 1, "#fff8ea");
      p(2, o - 4, 6, 3, "#c9a27a"); p(3, o - 4, 4, 1, "#e0c08a");
      p(10, o - 8, 4, 5, "#d63c3c"); p(11, o - 9, 2, 1, "#3a3d48"); p(14, o - 6, 1, 1, "#d63c3c"); p(10, o - 8, 4, 1, "#ff7a6a");
      break;
    case "roundtable":
      for (let y = 0; y < 8; y++) { const w = Math.round(7 * Math.sqrt(Math.max(0, 1 - ((y - 3.5) / 4) ** 2))); p(8 - w, o - 2 + y, w * 2, 1, y < 2 ? shade(wood, 0.15) : wood); }
      p(2, o + 5, 12, 1, shade(wood, -0.25)); p(7, o + 6, 2, 7, wd); p(4, o + 13, 8, 2, wd);
      p(5, o - 1, 3, 2, "#f2f2f2"); p(8, o, 1, 1, "#f2f2f2"); p(10, o - 3, 2, 3, "#7ab0ff"); p(10, o - 5, 2, 2, "#d63c3c");
      break;
    // ---------- спальня ----------
    case "wardrobe":
      p(1, o - 17, 30, 32, wood); p(0, o - 18, 32, 3, shade(wood, -0.25)); p(0, o - 18, 32, 1, shade(wood, 0.1));
      p(3, o - 14, 11, 27, shade(wood, 0.08)); p(18, o - 14, 11, 27, shade(wood, 0.08)); p(15, o - 15, 2, 30, wd);
      p(3, o - 14, 11, 1, shade(wood, 0.22)); p(18, o - 14, 11, 1, shade(wood, 0.22));
      p(13, o - 4, 1, 4, knob); p(18, o - 4, 1, 4, knob); p(2, o + 15, 3, 1, wd); p(27, o + 15, 3, 1, wd);
      break;
    case "dresser":
      p(1, o - 6, 14, 21, wood); p(0, o - 7, 16, 2, shade(wood, 0.2));
      for (let i = 0; i < 3; i++) { const y = o - 3 + i * 6; p(2, y, 12, 5, shade(wood, 0.08)); p(2, y + 4, 12, 1, wd); p(7, y + 2, 2, 1, knob); }
      p(3, o - 10, 2, 3, "#7ab0ff"); p(3, o - 11, 2, 1, "#d63c3c"); p(9, o - 11, 5, 4, "#f2ead8"); p(10, o - 10, 3, 2, "#5a6f9a");
      break;
    case "nightstand":
      p(2, o - 2, 12, 17, wood); p(1, o - 3, 14, 2, shade(wood, 0.2)); p(3, o + 1, 10, 5, shade(wood, 0.08)); p(3, o + 8, 10, 5, shade(wood, 0.08)); p(7, o + 3, 2, 1, knob); p(7, o + 10, 2, 1, knob);
      p(7, o - 7, 2, 4, "#3a3d48"); p(5, o - 4, 6, 1, "#3a3d48"); p(4, o - 13, 8, 6, "#f2ead8"); p(5, o - 12, 6, 1, "#ffffff"); p(4, o - 8, 8, 1, "#d8c8a8");
      break;
    case "mirror":
      p(3, o - 8, 10, 21, wood); p(3, o - 8, 10, 1, shade(wood, 0.2)); p(4, o - 7, 8, 19, "#bfe3ff"); p(4, o + 6, 8, 6, "#9fc3ef");
      p(5, o - 6, 2, 7, "#ffffff"); p(8, o + 3, 1, 4, "#ffffff");
      break;
    case "coatrack":
      p(7, o - 12, 2, 26, "#5a3a24"); p(4, o + 13, 8, 2, "#5a3a24"); p(4, o - 12, 8, 1, "#5a3a24");
      p(2, o - 11, 5, 13, "#d63c3c"); p(2, o - 11, 5, 2, "#ff7a6a"); p(3, o - 7, 1, 1, "#f0c544"); p(3, o - 4, 1, 1, "#f0c544");
      p(9, o - 11, 3, 10, "#4caf6a"); p(9, o - 3, 3, 1, "#f2f2f2"); p(5, o - 15, 6, 3, "#3d7fd9"); p(5, o - 13, 6, 1, "#f2f2f2"); p(7, o - 16, 2, 1, "#f2f2f2");
      break;
    // ---------- вітальня ----------
    case "clock":
      p(4, o - 17, 8, 32, wood); p(3, o - 18, 10, 3, shade(wood, -0.2)); p(6, o - 19, 4, 1, shade(wood, -0.2));
      p(5, o - 15, 6, 6, "#f2ead8"); p(5, o - 15, 6, 1, "#ffffff"); p(8, o - 14, 1, 3, "#222"); p(8, o - 12, 2, 1, "#222");
      p(6, o - 7, 4, 15, "#2a1d1a"); p(7, o - 7, 2, 10, "#c8a030"); p(6, o + 2, 4, 3, knob);
      p(3, o + 13, 10, 2, shade(wood, -0.2));
      break;
    case "desk":
      p(1, o - 2, 30, 8, wood); p(1, o - 2, 30, 1, shade(wood, 0.2)); p(1, o + 5, 30, 2, shade(wood, -0.2));
      p(20, o + 7, 10, 8, shade(wood, -0.1)); p(20, o + 10, 10, 1, wd); p(24, o + 8, 2, 1, knob); p(24, o + 12, 2, 1, knob); p(2, o + 7, 2, 8, wd);
      p(9, o - 9, 9, 8, "#3a3d48"); p(10, o - 8, 7, 6, "#7ab0ff"); p(11, o - 7, 3, 1, "#bfe3ff"); p(8, o - 1, 11, 3, "#5a5f6a"); p(9, o, 9, 1, "#8a8f99");
      p(22, o - 4, 3, 3, "#d63c3c"); p(25, o - 3, 1, 1, "#d63c3c"); p(3, o - 1, 4, 3, "#f2f2f2"); p(4, o, 2, 1, "#8a8f99");
      break;
    case "pouf":
      p(3, o + 1, 10, 1, col); p(2, o + 2, 12, 12, col); p(3, o + 2, 10, 5, shade(col, 0.15)); p(7, o + 4, 2, 1, shade(col, -0.25));
      p(2, o + 10, 12, 4, shade(col, -0.2)); p(3, o + 14, 10, 1, shade(col, -0.3));
      break;
    case "aquarium": {
      p(1, o + 5, 30, 10, "#5a3a24"); p(1, o + 5, 30, 1, "#8a5a3b"); p(14, o + 7, 4, 6, "#4a2e1e");
      p(2, o - 9, 28, 1, "#3a3d48"); p(2, o - 8, 28, 13, "#2b6f9a"); p(2, o - 8, 28, 2, "#9fe0ff"); p(2, o + 2, 28, 3, "#e0c08a");
      p(5, o - 4, 2, 6, "#2f8a5e"); p(4, o - 2, 1, 3, "#4caf6a"); p(24, o - 5, 2, 7, "#4caf6a"); p(26, o - 2, 2, 4, "#2f8a5e"); p(17, o, 4, 2, "#8a8f99");
      p(10, o - 4, 3, 2, "#ff9a3c"); p(13, o - 4, 1, 2, "#ffb860"); p(18, o - 1, 3, 2, "#f0c544"); p(17, o - 1, 1, 2, "#fff2a8");
      p(20, o - 6, 1, 1, "#ffffff"); p(21, o - 4, 1, 1, "#ffffff"); p(3, o - 7, 1, 9, "#bfeaff");
      break;
    }
    // ---------- ванна ----------
    case "bathtub":
      p(1, o - 2, 30, 17, ap); p(1, o - 2, 30, 1, shade(ap, 0.15)); p(1, o + 10, 30, 5, shade(ap, -0.12));
      p(4, o, 24, 8, "#7ac8ff"); p(4, o, 24, 1, "#bfeaff"); p(6, o + 1, 4, 2, "#ffffff"); p(18, o + 3, 5, 2, "#ffffff"); p(12, o + 2, 3, 2, "#ffffff"); p(9, o + 4, 2, 1, "#ffffff");
      p(14, o - 5, 4, 3, steel); p(22, o + 1, 3, 2, "#f0c544"); p(24, o, 1, 1, "#ff9a3c");
      p(3, o + 15, 2, 1, "#c8a030"); p(27, o + 15, 2, 1, "#c8a030");
      break;
    case "washbasin":
      p(6, o + 3, 4, 12, ap); p(7, o + 3, 1, 12, shade(ap, 0.15)); p(4, o + 14, 8, 1, shade(ap, -0.2));
      p(2, o - 2, 12, 6, ap); p(2, o - 2, 12, 1, shade(ap, 0.15)); p(4, o - 1, 8, 3, "#bfe3ff"); p(2, o + 3, 12, 1, shade(ap, -0.2));
      p(7, o - 5, 2, 3, steel); p(7, o - 5, 3, 1, steel); p(12, o - 4, 2, 2, "#ff8ab8");
      break;
    case "washer":
      p(1, o - 4, 14, 19, ap); p(1, o - 4, 14, 4, shade(ap, -0.1)); p(14, o - 4, 1, 19, shade(ap, -0.15));
      p(3, o - 3, 2, 2, "#3a3d48"); p(10, o - 3, 3, 1, "#7ab0ff"); p(10, o - 2, 2, 1, "#4caf6a");
      p(4, o + 2, 8, 9, "#8a8f99"); p(5, o + 3, 6, 7, "#2b3f66"); p(5, o + 7, 6, 3, "#7ac8ff"); p(6, o + 4, 1, 2, "#ffffff"); p(8, o + 8, 2, 1, "#ffffff");
      break;
    // ---------- декор ----------
    case "garland": {
      const b0 = BULBS[v % 4];
      for (let x = 1; x < 31; x++) p(x, o + 2 + Math.round(Math.sin((x / 30) * Math.PI) * 4), 1, 1, "#2f5a3e");
      for (let i = 0; i < 7; i++) { const x = 3 + i * 4, y = o + 3 + Math.round(Math.sin((x / 30) * Math.PI) * 4); p(x, y, 2, 3, i % 2 ? b0 : "#ffffff"); p(x, y, 2, 1, "#2f5a3e"); }
      break;
    }
    case "picture": {
      p(2, o - 4, 12, 14, "#c8a030"); p(2, o - 4, 12, 1, "#f0d070"); p(3, o - 3, 10, 12, PICS[v % 4]);
      if (v % 4 === 0) { p(3, o + 4, 10, 5, "#f2f8ff"); p(5, o + 1, 5, 3, "#5a6f9a"); p(6, o, 3, 1, "#ffffff"); p(10, o - 2, 2, 2, "#ffffff"); }
      else if (v % 4 === 1) { p(6, o, 4, 4, "#ffd25a"); p(3, o + 5, 10, 4, "#2b3f66"); p(3, o + 5, 10, 1, "#ff9a3c"); }
      else if (v % 4 === 2) { p(3, o + 6, 10, 3, "#e8f0fa"); for (const x of [4, 8, 11]) { p(x, o + 1, 1, 6, "#1d5a3e"); p(x - 1, o + 3, 3, 3, "#24704d"); } }
      else { p(5, o + 1, 6, 7, "#3a3d48"); p(5, o - 1, 2, 2, "#3a3d48"); p(9, o - 1, 2, 2, "#3a3d48"); p(6, o + 2, 1, 1, "#9dffc8"); p(9, o + 2, 1, 1, "#9dffc8"); }
      break;
    }
    case "flowers": {
      const fc = BLOOMS[v % 5];
      p(4, o + 5, 8, 9, "#c9603c"); p(4, o + 5, 8, 2, "#e08060"); p(5, o + 14, 6, 1, "#8a3a20");
      p(5, o - 1, 6, 7, "#2f8a5e"); p(3, o + 1, 3, 3, "#24704d"); p(10, o, 3, 3, "#24704d");
      for (const [x, y] of [[4, -4], [9, -5], [6, -8], [11, -2]]) { p(x, o + y, 3, 3, fc); p(x + 1, o + y + 1, 1, 1, "#f0c544"); }
      break;
    }
    case "woodbasket":
      p(2, o + 4, 12, 10, "#a87446"); p(2, o + 7, 12, 1, "#7a5030"); p(2, o + 10, 12, 1, "#7a5030"); p(1, o + 3, 14, 2, "#c9a27a");
      for (const [x, y] of [[3, 0], [7, -2], [10, 0], [5, 1]]) { p(x, o + y, 4, 4, "#8a5532"); p(x + 1, o + y + 1, 2, 2, "#e0c08a"); }
      break;
    case "bed":
      p(1, o - 4, 14, 6, "#6e4429"); p(1, o + 2, 14, 28, "#8a5a3b");
      p(2, o + 2, 12, 26, "#f2f2f2"); p(3, o + 3, 10, 6, "#ffffff"); p(3, o + 8, 10, 1, "#dfe6ee");
      p(2, o + 11, 12, 17, col); p(2, o + 11, 12, 2, shade(col, 0.2)); for (let y = o + 15; y < o + 28; y += 4) p(2, y, 12, 1, shade(col, -0.15));
      break;
    case "sofa":
      p(1, o - 2, 30, 8, shade(col, -0.15)); p(1, o + 5, 30, 9, col); p(0, o + 1, 4, 13, shade(col, -0.25)); p(28, o + 1, 4, 13, shade(col, -0.25));
      p(4, o + 6, 12, 6, shade(col, 0.1)); p(16, o + 6, 12, 6, shade(col, 0.05)); p(15, o + 6, 1, 6, shade(col, -0.3));
      p(3, o + 14, 2, 2, "#3a2416"); p(27, o + 14, 2, 2, "#3a2416");
      break;
    case "armchair":
      p(2, o - 3, 12, 8, shade(col, -0.15)); p(2, o + 4, 12, 9, col); p(0, o, 3, 12, shade(col, -0.25)); p(13, o, 3, 12, shade(col, -0.25));
      p(3, o + 5, 10, 5, shade(col, 0.12)); p(3, o + 13, 2, 2, "#3a2416"); p(11, o + 13, 2, 2, "#3a2416");
      break;
    case "table":
      p(1, o + 1, 30, 9, WOODS[v % 5]); p(1, o + 1, 30, 1, shade(WOODS[v % 5], 0.2));
      p(3, o + 10, 2, 5, "#4a2e1e"); p(27, o + 10, 2, 5, "#4a2e1e");
      p(10, o + 2, 10, 5, "#f2f2f2"); p(22, o - 1, 4, 4, "#f0c544"); p(23, o - 3, 2, 2, "#ff9a3c");
      break;
    case "chair": {
      const back = WOODS[v % 5], seat = shade(WOODS[v % 5], 0.18);
      face = face || chairFace(v);
      if (face === "down") {
        p(3, o - 4, 10, 8, back); p(4, o - 3, 8, 1, shade(back, 0.2));
        p(3, o + 4, 10, 5, seat); p(4, o + 9, 2, 5, "#4a2e1e"); p(10, o + 9, 2, 5, "#4a2e1e");
      } else if (face === "up") {
        p(3, o + 1, 10, 4, shade(seat, 0.1)); p(4, o + 9, 2, 5, "#4a2e1e"); p(10, o + 9, 2, 5, "#4a2e1e");
        p(3, o + 3, 10, 8, back); p(4, o + 4, 8, 1, shade(back, 0.2)); p(4, o + 7, 8, 1, shade(back, -0.2));
      } else {
        const L = face === "left";
        p(2, o + 4, 12, 4, seat); p(2, o + 4, 12, 1, shade(seat, 0.2));
        p(L ? 11 : 2, o - 5, 3, 13, back); p(L ? 11 : 2, o - 5, 3, 1, shade(back, 0.25));
        p(3, o + 8, 2, 6, "#4a2e1e"); p(11, o + 8, 2, 6, "#4a2e1e");
      }
      break;
    }
    case "gingerhouse":
      p(2, o + 4, 12, 10, "#b9783d"); for (let i = 0; i < 6; i++) p(8 - i - 1, o - 2 + i, i * 2 + 2, 1, "#f2f2f2");
      p(1, o + 3, 14, 2, "#f2f2f2"); p(6, o + 8, 4, 6, "#6e4429"); p(3, o + 6, 2, 2, "#ffd86a"); p(11, o + 6, 2, 2, "#ffd86a");
      p(4, o + 11, 1, 1, "#d63c3c"); p(11, o + 10, 1, 1, "#4caf6a"); p(7, o + 1, 2, 2, "#d63c3c");
      break;
    case "nutcracker": {
      const cc = v ? "#2c4a9a" : "#d63c3c";
      p(5, o - 6, 6, 4, "#1b1f2e"); p(5, o - 7, 6, 1, "#f0c544"); p(5, o - 2, 6, 4, "#f1c39e"); p(6, o, 4, 2, "#f2f2f2");
      p(4, o + 2, 8, 6, cc); p(4, o + 4, 8, 1, "#f0c544"); p(3, o + 2, 1, 5, cc); p(12, o + 2, 1, 5, cc);
      p(5, o + 8, 2, 5, "#1b1f2e"); p(9, o + 8, 2, 5, "#1b1f2e"); p(4, o + 13, 8, 1, "#3a2416");
      break;
    }
    case "candle":
      p(6, o - 2, 4, 14, "#f2ead8"); p(7, o - 6, 2, 3, "#ffd25a"); p(7, o - 4, 2, 2, "#ff8a3c"); p(3, o + 10, 10, 4, "#24704d");
      p(4, o + 9, 2, 2, "#d63c3c"); p(10, o + 9, 2, 2, "#d63c3c");
      break;
    case "wreath":
      for (let a = 0; a < 16; a++) { const ang = (a / 16) * Math.PI * 2; p(Math.round(8 + Math.cos(ang) * 5) - 1, Math.round(o + 5 + Math.sin(ang) * 5) - 1, 3, 3, a % 3 ? "#2f7a55" : "#1d5a3e"); }
      p(6, o + 9, 4, 3, "#d63c3c"); p(4, o + 1, 2, 2, "#f0c544"); p(11, o + 6, 2, 2, "#f0c544");
      break;
    case "deerfig":
      p(3, o + 3, 10, 5, "#8a5532"); p(10, o - 1, 4, 5, "#8a5532"); p(11, o - 4, 1, 3, "#c9a27a"); p(13, o - 4, 1, 3, "#c9a27a"); p(10, o - 5, 2, 1, "#c9a27a");
      p(4, o + 8, 2, 4, "#6a3e20"); p(10, o + 8, 2, 4, "#6a3e20"); p(2, o + 12, 12, 2, "#f2ead8"); p(12, o, 1, 1, "#222");
      break;
    case "huskytoy":
      p(3, o + 3, 10, 9, "#8a8f99"); p(4, o + 5, 8, 7, "#f2f2f2"); p(3, o - 2, 10, 6, "#8a8f99"); p(3, o - 4, 2, 3, "#8a8f99"); p(11, o - 4, 2, 3, "#8a8f99");
      p(5, o, 6, 4, "#f2f2f2"); p(6, o, 1, 1, "#5aa8e8"); p(9, o, 1, 1, "#5aa8e8"); p(7, o + 2, 2, 1, "#222"); p(4, o + 12, 3, 2, "#8a8f99"); p(9, o + 12, 3, 2, "#8a8f99");
      break;
    case "sdrum":
      for (let y = 0; y < 12; y++) { const w = Math.round(6 * Math.sqrt(1 - ((y - 5.5) / 6) ** 2)); p(8 - w, o + y, w * 2, 1, "#e0c08a"); }
      p(3, o + 5, 10, 1, "#b8302f"); p(7, o + 1, 2, 10, "#b8302f"); p(4, o + 2, 2, 2, "#2c4a9a"); p(10, o + 8, 2, 2, "#2c4a9a");
      break;
    case "aurorajar":
      p(4, o, 8, 12, "#bfe3ff80"); p(4, o, 8, 12, "#24325c"); p(5, o + 2, 6, 2, "#5ff0b8"); p(5, o + 5, 6, 2, "#8affd8"); p(6, o + 7, 4, 2, "#a07aff");
      p(5, o - 2, 6, 2, "#a87446"); p(4, o + 12, 8, 1, "#9fc3ef"); p(5, o + 1, 1, 9, "#ffffff40");
      break;
    case "monomodel":
      p(2, o + 9, 28, 2, "#8a8f99"); p(6, o + 11, 2, 4, "#5a5f6a"); p(24, o + 11, 2, 4, "#5a5f6a"); p(1, o + 14, 30, 1, "#3a2416");
      p(6, o + 1, 20, 8, "#3d7fd9"); p(6, o + 1, 20, 2, "#7ab0ff"); for (let x = 9; x < 24; x += 5) p(x, o + 3, 3, 3, "#bfe3ff"); p(4, o + 4, 2, 4, "#2c5aa8"); p(26, o + 4, 2, 4, "#2c5aa8");
      break;
    case "mountpic":
      p(1, o - 2, 30, 16, "#8a5a3b"); p(3, o, 26, 12, "#9fc3ef");
      for (let x = 3; x < 29; x++) { const hgt = Math.round(9 - Math.abs(((x * 0.7) % 9) - 4.5) * 1.6); p(x, o + 12 - hgt, 1, hgt, "#5a6f9a"); p(x, o + 12 - hgt, 1, Math.min(2, hgt), "#ffffff"); }
      p(3, o + 1, 26, 2, "#5ff0b860");
      break;
    case "rinkcup":
      p(4, o - 2, 8, 7, "#f0c544"); p(4, o - 2, 8, 1, "#fff2a8"); p(2, o - 1, 2, 4, "#f0c544"); p(12, o - 1, 2, 4, "#f0c544");
      p(6, o + 5, 4, 3, "#c8a030"); p(4, o + 8, 8, 3, "#6e4429"); p(3, o + 11, 10, 3, "#4a2e1e"); p(7, o, 2, 2, "#ffffff");
      break;
    case "skiswall":
      p(4, o - 2, 3, 15, "#d63c3c"); p(9, o - 2, 3, 15, "#d63c3c"); p(4, o - 2, 3, 2, "#ffffff"); p(9, o - 2, 3, 2, "#ffffff"); p(2, o + 6, 12, 2, "#5a3a24");
      p(5, o, 1, 12, "#b8302f"); p(10, o, 1, 12, "#b8302f");
      break;
    case "medal":
      p(5, o - 2, 2, 6, "#3d7fd9"); p(9, o - 2, 2, 6, "#d63c3c"); p(4, o + 4, 8, 8, "#f0c544"); p(5, o + 5, 6, 6, "#ffd86a"); p(7, o + 6, 2, 4, "#c8a030");
      break;
    case "crystal":
      p(6, o - 3, 4, 14, "#9fe0ff"); p(3, o + 1, 4, 10, "#7ac8ff"); p(10, o + 2, 3, 9, "#bfeaff"); p(7, o - 3, 1, 12, "#ffffff"); p(2, o + 11, 12, 3, "#6a6f7a");
      break;
    case "carnmask": {
      const mc = v ? "#3d7fd9" : "#d63c3c";
      p(2, o + 4, 12, 7, mc); p(1, o + 5, 14, 4, mc); p(3, o + 4, 10, 1, shade(mc, 0.3));
      p(4, o + 6, 3, 2, "#1b1f2e"); p(9, o + 6, 3, 2, "#1b1f2e"); p(7, o + 8, 2, 2, shade(mc, -0.25));
      p(2, o + 2, 2, 3, "#f0c544"); p(12, o + 2, 2, 3, "#f0c544"); p(13, o - 2, 1, 5, "#ff8ab8"); p(14, o - 3, 1, 3, "#9dffc8");
      break;
    }
    case "musicbox":
      p(2, o + 9, 12, 5, "#8a5a3b"); p(2, o + 9, 12, 1, "#c9a27a"); p(7, o, 2, 10, "#f0c544");
      for (let x = 0; x < 12; x++) p(2 + x, o - 2 + Math.abs(x - 6) / 2, 1, 3, x % 4 < 2 ? "#d63c3c" : "#f2f2f2");
      p(3, o + 5, 3, 3, "#f2f2f2"); p(10, o + 6, 3, 3, "#e0793a"); p(4, o + 4, 1, 4, "#c8a030"); p(11, o + 5, 1, 4, "#c8a030");
      break;
    case "ferrismodel":
      p(3, o + 12, 10, 2, "#5a3a24");
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; p(Math.round(8 + Math.cos(a) * 5), Math.round(o + 4 + Math.sin(a) * 5), 1, 1, "#d8dde6"); }
      p(5, o + 6, 1, 7, "#9aa3b2"); p(10, o + 6, 1, 7, "#9aa3b2"); p(7, o + 3, 2, 2, "#f0c544");
      for (const [x, y, cc] of [[8, -2, "#d63c3c"], [13, 4, "#3d7fd9"], [8, 9, "#4caf6a"], [2, 4, "#f0c544"]]) p(x - 1, o + y, 2, 2, cc);
      break;
    case "carnbear": {
      const bc = v ? "#e8d6b8" : "#a8743e";
      p(4, o + 4, 8, 9, bc); p(5, o - 1, 6, 6, bc); p(4, o - 2, 2, 2, bc); p(10, o - 2, 2, 2, bc);
      p(6, o + 1, 1, 1, "#1b1f2e"); p(9, o + 1, 1, 1, "#1b1f2e"); p(7, o + 2, 2, 2, shade(bc, -0.3)); p(5, o + 5, 6, 2, "#d63c3c"); p(7, o + 5, 2, 3, "#f0c544");
      p(3, o + 11, 3, 3, bc); p(10, o + 11, 3, 3, bc);
      break;
    }
    case "carnlamp": {
      const lc = v ? "#ff8ab8" : "#ff9a3c";
      p(7, o - 6, 2, 3, "#3a3d48"); p(3, o - 3, 10, 13, lc); p(4, o - 2, 8, 11, shade(lc, 0.25)); p(3, o, 10, 1, shade(lc, -0.2)); p(3, o + 5, 10, 1, shade(lc, -0.2));
      p(5, o - 1, 2, 4, "#fff2c8"); p(5, o + 10, 6, 2, "#3a3d48"); p(7, o + 12, 2, 2, lc);
      break;
    }
    case "minisled":
      p(2, o + 4, 12, 4, "#d63c3c"); p(2, o + 4, 12, 1, "#ff7a6a"); p(1, o + 9, 14, 1, "#8a8f99"); p(0, o + 7, 2, 2, "#8a8f99"); p(3, o + 8, 1, 1, "#8a8f99"); p(12, o + 8, 1, 1, "#8a8f99");
      p(4, o + 11, 8, 2, "#f2ead8");
      break;
    case "snowboard": {
      const bc = v ? "#5ff0b8" : "#ff8ab8";
      p(5, o - 6, 6, 18, bc); p(6, o - 7, 4, 1, bc); p(6, o + 12, 4, 1, bc); p(6, o - 4, 4, 2, "#1b1f2e"); p(6, o + 6, 4, 2, "#1b1f2e"); p(7, o - 1, 2, 5, "#ffffff");
      p(3, o + 12, 10, 2, "#6a6f7a");
      break;
    }
    case "rug":
      p(1, o + 1, 30, 30, col); p(3, o + 3, 26, 26, shade(col, 0.2)); p(5, o + 5, 22, 22, col);
      for (let i = 0; i < 4; i++) { p(8 + i * 5, o + 14, 3, 3, "#f2f2f2"); }
      for (let x = 2; x < 30; x += 3) { p(x, o, 1, 1, "#f2ead8"); p(x, o + 31, 1, 1, "#f2ead8"); }
      break;
    case "fireplace":
      p(0, o - 12, 32, 28, "#7a8496"); for (let y = o - 10; y < o + 16; y += 5) for (let x = (y % 2) * 4; x < 32; x += 8) p(x, y, 7, 4, "#8f99aa");
      p(-0, o - 12, 32, 3, "#6e4429"); p(8, o + 1, 16, 14, "#1b1414"); p(10, o + 11, 12, 3, "#5a3a24");
      p(4, o - 16, 3, 4, "#d63c3c"); p(25, o - 16, 3, 4, "#3d7fd9");
      break;
    case "xtree": {
      const cx = 8;
      p(cx - 1, o + 10, 3, 4, "#5a3a24"); p(cx - 4, o + 12, 9, 3, "#a33a2f");
      for (let y = 0; y < 26; y++) { const hw = Math.round(((y % 9) + 2 + Math.floor(y / 9) * 2) * 0.6); p(cx - hw, y + 0, hw * 2 + 1, 1, y % 9 < 2 ? "#f4f8ff" : "#24704d"); }
      p(cx - 1, 0, 3, 3, "#f0c544"); p(4, 10, 2, 2, "#d63c3c"); p(10, 15, 2, 2, "#3d7fd9"); p(6, 20, 2, 2, "#f0c544"); p(11, 23, 2, 2, "#d63c3c");
      break;
    }
    case "plant":
      p(4, o + 5, 8, 9, POTS[v % 5]); p(4, o + 5, 8, 2, shade(POTS[v % 5], 0.2));
      p(6, o - 4, 4, 10, "#2f8a5e"); p(2, o - 2, 5, 3, "#24704d"); p(9, o - 6, 5, 3, "#24704d"); p(3, o + 2, 4, 2, "#2f8a5e"); p(9, o + 1, 5, 2, "#2f8a5e");
      break;
    case "shelf":
      p(1, o - 12, 30, 27, "#6e4429"); p(2, o - 11, 28, 25, "#4a2e1e");
      for (let s = 0; s < 3; s++) {
        const y = o - 11 + s * 8; p(2, y + 7, 28, 1, "#8a5a3b");
        for (let i = 0; i < 9; i++) p(3 + i * 3, y + 2 + ((i * 7) % 3), 2, 5 - ((i * 7) % 3), ["#d63c3c", "#3d7fd9", "#f0c544", "#4caf6a", "#f2f2f2"][(i + s) % 5]);
      }
      break;
    case "lamp":
      p(7, 6, 2, 18 + o - 16, "#3a3d48"); p(4, o + 12, 8, 2, "#3a3d48");
      p(3, 0, 10, 8, SHADES[v % 6]); p(4, 1, 8, 1, "#ffffff"); p(3, 7, 10, 1, shade(SHADES[v % 6], -0.2));
      break;
    case "tv":
      p(1, o + 6, 30, 9, "#6e4429"); p(4, o - 6, 24, 13, "#1b1f2a"); p(6, o - 4, 20, 9, "#3d7fd9"); p(7, o - 3, 6, 2, "#bfe3ff"); p(15, o + 7, 2, 2, "#4caf6a");
      break;
    case "piano":
      p(1, o - 12, 30, 26, "#1b1b22"); p(2, o - 11, 28, 1, "#3a3a48"); p(2, o, 28, 5, "#f2f2f2");
      for (let x = 3; x < 30; x += 3) p(x, o, 1, 5, "#c8c8d0"); for (let x = 4; x < 29; x += 6) { p(x, o, 2, 3, "#1b1b22"); p(x + 3, o, 1, 3, "#1b1b22"); }
      p(3, o + 5, 2, 9, "#1b1b22"); p(27, o + 5, 2, 9, "#1b1b22"); p(12, o - 9, 8, 5, "#f2ead8");
      break;
    case "cat": {
      p(1, o + 4, 14, 10, "#8a5a3b"); p(2, o + 5, 12, 7, "#d25a9c");
      const cc = ["#e0793a", "#3a3d48", "#f2f2f2"][v % 3];
      p(4, o + 3, 9, 6, cc); p(4, o + 1, 4, 4, cc); p(4, o, 1, 2, cc); p(7, o, 1, 2, cc); p(12, o + 5, 2, 4, cc);
      p(5, o + 2, 1, 1, "#222"); p(7, o + 2, 1, 1, "#222");
      break;
    }
    case "gifts": {
      const c1 = FCOL[v % FCOL.length], c2 = FCOL[(v + 3) % FCOL.length];
      p(1, o + 3, 8, 9, c1); p(4, o + 3, 2, 9, "#f0c544"); p(1, o + 6, 8, 2, "#f0c544");
      p(8, o + 6, 7, 7, c2); p(11, o + 6, 1, 7, "#f2f2f2"); p(8, o + 9, 7, 1, "#f2f2f2");
      p(5, o - 1, 7, 5, "#4caf6a"); p(8, o - 1, 1, 5, "#d63c3c");
      break;
    }
    case "globe":
      p(3, o + 8, 10, 6, "#6e4429"); p(4, o + 6, 8, 3, "#5a3a24");
      for (let y = 0; y < 10; y++) { const w = Math.round(5 * Math.sqrt(1 - ((y - 5) / 5.2) ** 2)); p(8 - w, o - 3 + y, w * 2, 1, "#bfe3ff"); }
      p(6, o + 3, 4, 3, "#ffffff"); p(7, o + 1, 2, 3, "#24704d"); p(5, o - 1, 1, 1, "#ffffff"); p(10, o, 1, 1, "#ffffff");
      break;
    case "bear": {
      const bc = v ? "#f2ead8" : "#a87446";
      p(4, o + 4, 8, 9, bc); p(3, o - 2, 10, 7, bc); p(3, o - 4, 3, 3, bc); p(10, o - 4, 3, 3, bc);
      p(6, o, 1, 1, "#222"); p(9, o, 1, 1, "#222"); p(7, o + 2, 2, 1, "#3a2416"); p(5, o + 6, 6, 1, "#d63c3c");
      p(2, o + 6, 2, 4, bc); p(12, o + 6, 2, 4, bc); p(4, o + 12, 3, 3, bc); p(9, o + 12, 3, 3, bc);
      break;
    }
    case "window":
      p(2, o - 2, 28, 16, "#f2ead8"); p(4, o, 24, 12, "#2b3f66"); p(15, o, 2, 12, "#f2ead8");
      break;
  }
  return outlineCanvas(c);
}

// ---------- повернуті меблі ----------
// скільки рядків зверху (відносно підлоги речі) лишається як спереду, коли річ стоїть задом: кришка плити, раковина, лампа...
const BACK_KEEP = { stove: 1, sink: 1, counter: 1, washbasin: 4, dresser: -6, nightstand: -2, bathtub: 10, washer: 0, cat: 4, gifts: 3 };
function backView(base, cut) {
  const W = base.width, H = base.height;
  const [c, ctx] = makeCanvas(W, H);
  ctx.drawImage(base, 0, 0);
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const isLine = (i) => d[i + 3] === 220 && d[i] === 22 && d[i + 1] === 26 && d[i + 2] === 44;
  // основний колір задньої стінки — найчастіший колір під лінією зрізу
  const count = new Map();
  let best = null, bn = 0;
  for (let y = Math.max(0, cut); y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (d[i + 3] < 200 || isLine(i)) continue;
    const k = (d[i] >> 3) + "," + (d[i + 1] >> 3) + "," + (d[i + 2] >> 3);
    const n = (count.get(k) || 0) + 1; count.set(k, n);
    if (n > bn) { bn = n; best = [d[i], d[i + 1], d[i + 2]]; }
  }
  if (!best) return base;
  const dark = best.map((x) => Math.round(x * 0.82)), light = best.map((x) => Math.min(255, Math.round(x * 1.12 + 10)));
  for (let x = 0; x < W; x++) {
    let first = true;
    for (let y = Math.max(0, cut); y < H; y++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] < 200 || isLine(i)) { first = true; continue; }
      const col = first ? light : (x % 8 === 0 ? dark : best);
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2];
      first = false;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
// коробка в перспективі 3/4: кришка (top) і торець, що дивиться на нас (front)
function sbox(p, o, hgt, top, front, x = 1, w = 14, y = 2, d = 28) {
  p(x, o + y - hgt, w, d, top); p(x, o + y + d - hgt, w, hgt, front);
  p(x, o + y - hgt, w, 1, shade(top, 0.15));
}
const SIDE_VIEWS = {
  // ---------- речі на одну клітинку: та сама висота, що й спереду; бокова стінка + деталі з боку, куди дивиться річ ----------
  stove: [8, (p, o, L, v) => {
    const ap = APPL[v % 6];
    p(1, o - 6, 14, 7, "#c8ccd6"); p(1, o - 6, 14, 1, "#e4e8ee");
    for (const [x, y] of [[3, -5], [9, -5], [3, -2], [9, -2]]) p(x, o + y, 4, 2, "#2a2d38");
    p(4, o - 5, 2, 1, "#ff6a3c");
    p(1, o + 1, 14, 14, ap); p(L ? 13 : 1, o + 1, 2, 14, shade(ap, -0.15));
    p(L ? 0 : 14, o + 5, 2, 8, "#2a2d38"); p(L ? 0 : 15, o + 8, 1, 3, "#ff9a3c"); p(L ? 2 : 13, o + 5, 1, 8, "#a0a8b4");
    for (let y = o + 2; y < o + 5; y += 2) p(L ? 0 : 15, y, 1, 1, "#2a2d38");
    p(2, o + 15, 2, 1, "#2a2d38"); p(12, o + 15, 2, 1, "#2a2d38");
  }],
  fridge: [16, (p, o, L, v) => {
    const ap = APPL[v % 6];
    p(2, o - 15, 12, 30, ap); p(2, o - 15, 12, 2, shade(ap, 0.15)); p(L ? 12 : 2, o - 13, 2, 28, shade(ap, -0.12));
    p(2, o - 5, 12, 1, shade(ap, -0.08));
    p(L ? 1 : 14, o - 12, 1, 5, "#a0a8b4"); p(L ? 1 : 14, o - 2, 1, 8, "#a0a8b4"); p(L ? 1 : 14, o - 5, 1, 1, shade(ap, -0.3));
  }],
  sink: [8, (p, o, L, v) => {
    const w = WOODS[v % 5];
    p(1, o + 1, 14, 14, w); p(L ? 12 : 1, o + 1, 3, 14, shade(w, -0.15));
    p(L ? 0 : 14, o + 3, 2, 11, shade(w, 0.12)); p(L ? 0 : 15, o + 7, 1, 2, "#f0c544");
    p(0, o - 5, 16, 6, "#d8dce4"); p(0, o - 5, 16, 1, "#f2f4f8"); p(4, o - 4, 8, 4, "#8a9aaa"); p(5, o - 3, 6, 2, "#6a7a8a");
    p(L ? 12 : 2, o - 8, 2, 5, "#a0a8b4"); p(L ? 10 : 4, o - 8, 2, 1, "#a0a8b4"); p(L ? 10 : 5, o - 7, 1, 1, "#7ac8ff");
  }],
  counter: [10, (p, o, L, v) => {
    const w = WOODS[v % 5];
    p(1, o + 1, 14, 14, w); p(L ? 12 : 1, o + 1, 3, 14, shade(w, -0.15));
    for (const y of [2, 6, 11]) { p(L ? 0 : 14, o + y, 2, 3, shade(w, 0.12)); p(L ? 0 : 15, o + y + 1, 1, 1, "#a0a8b4"); }
    p(0, o - 5, 16, 6, "#e8e0d0"); p(0, o - 5, 16, 1, "#fff8ea");
    p(L ? 8 : 2, o - 4, 6, 3, "#c9a27a"); p(L ? 2 : 9, o - 8, 5, 5, "#d63c3c"); p(L ? 3 : 10, o - 9, 3, 1, "#3a3d48"); p(L ? 1 : 14, o - 6, 1, 1, "#d63c3c");
  }],
  dresser: [12, (p, o, L, v) => {
    const w = WOODS[v % 5];
    p(2, o - 6, 12, 21, w); p(L ? 11 : 2, o - 6, 3, 21, shade(w, -0.15)); p(1, o - 7, 14, 2, shade(w, 0.2));
    for (let i = 0; i < 3; i++) { p(L ? 1 : 13, o - 3 + i * 6, 2, 5, shade(w, 0.1)); p(L ? 0 : 15, o - 1 + i * 6, 1, 1, "#f0c544"); }
    p(L ? 9 : 5, o - 10, 2, 3, "#7ab0ff"); p(L ? 9 : 5, o - 11, 2, 1, "#d63c3c"); p(L ? 4 : 11, o - 11, 1, 4, "#f2ead8"); p(L ? 5 : 10, o - 8, 1, 1, "#3a2416");
  }],
  nightstand: [14, (p, o, L, v) => {
    const w = WOODS[v % 5];
    p(3, o - 2, 10, 17, w); p(L ? 10 : 3, o - 2, 3, 17, shade(w, -0.15)); p(2, o - 3, 12, 2, shade(w, 0.2));
    p(L ? 2 : 12, o + 1, 2, 5, shade(w, 0.1)); p(L ? 2 : 12, o + 8, 2, 5, shade(w, 0.1)); p(L ? 1 : 14, o + 3, 1, 1, "#f0c544"); p(L ? 1 : 14, o + 10, 1, 1, "#f0c544");
    p(7, o - 7, 2, 4, "#3a3d48"); p(5, o - 4, 6, 1, "#3a3d48"); p(4, o - 13, 8, 6, "#f2ead8"); p(5, o - 12, 6, 1, "#ffffff"); p(4, o - 8, 8, 1, "#d8c8a8");
  }],
  clock: [18, (p, o, L, v) => {
    const w = WOODS[v % 5];
    p(5, o - 17, 6, 32, w); p(L ? 9 : 5, o - 17, 2, 32, shade(w, -0.15)); p(4, o - 18, 8, 3, shade(w, -0.2)); p(6, o - 19, 4, 1, shade(w, -0.2));
    p(L ? 3 : 11, o - 15, 2, 6, "#f2ead8"); p(L ? 3 : 12, o - 13, 1, 2, "#222");
    p(L ? 4 : 11, o - 7, 1, 15, "#2a1d1a"); p(L ? 4 : 11, o + 2, 1, 3, "#f0c544");
    p(4, o + 13, 8, 2, shade(w, -0.2));
  }],
  washbasin: [8, (p, o, L, v) => {
    const ap = APPL[v % 6];
    p(6, o + 3, 4, 12, ap); p(L ? 6 : 9, o + 3, 1, 12, shade(ap, -0.15)); p(4, o + 14, 8, 1, shade(ap, -0.2));
    p(3, o - 3, 10, 7, ap); p(3, o - 3, 10, 1, shade(ap, 0.15)); p(4, o - 2, 8, 4, "#bfe3ff"); p(3, o + 4, 10, 1, shade(ap, -0.2));
    p(L ? 11 : 3, o - 7, 2, 5, "#a0a8b4"); p(L ? 9 : 5, o - 7, 2, 1, "#a0a8b4");
  }],
  washer: [6, (p, o, L, v) => {
    const ap = APPL[v % 6];
    p(1, o - 4, 14, 19, ap); p(1, o - 4, 14, 4, shade(ap, -0.1)); p(L ? 12 : 1, o, 3, 15, shade(ap, -0.15));
    p(L ? 10 : 2, o - 3, 4, 1, "#3a3d48"); p(L ? 7 : 7, o - 3, 2, 1, "#7ab0ff");
    p(L ? 0 : 14, o + 1, 2, 11, "#8a8f99"); p(L ? 0 : 15, o + 3, 1, 7, "#2b3f66"); p(L ? 0 : 15, o + 6, 1, 3, "#7ac8ff");
  }],
  tv: [24, (p, o, L) => {
    sbox(p, o, 8, "#8a5a3b", "#6e4429"); p(2, o + 26, 12, 1, "#4a2e1e");
    p(5, o + 10, 6, 3, "#3a3d48");
    p(6, o - 16, 4, 22, "#2a2d38"); p(6, o + 6, 4, 6, "#1b1f2a"); p(6, o - 16, 4, 1, "#5a5f6a");
    p(L ? 5 : 10, o - 15, 1, 26, "#3d7fd9"); p(L ? 5 : 10, o - 13, 1, 6, "#bfe3ff");
  }],
  piano: [20, (p, o, L) => {
    sbox(p, o, 16, "#2a2a34", "#1b1b22", L ? 5 : 1, 10);
    const kx = L ? 1 : 11;
    p(kx, o + 4, 4, 20, "#f2f2f2"); p(kx, o + 24, 4, 2, "#c8c8d0");
    for (let y = o + 5; y < o + 23; y += 3) p(L ? kx : kx + 2, y, 2, 1, "#1b1b22");
    p(L ? 6 : 2, o - 10, 8, 5, "#f2ead8");
  }],
  shelf: [20, (p, o, L) => {
    sbox(p, o, 16, "#8a5a3b", "#6e4429", 2, 12); p(3, o + 16, 10, 1, "#4a2e1e"); p(3, o + 22, 10, 1, "#4a2e1e");
    const cols = ["#d63c3c", "#3d7fd9", "#f0c544", "#4caf6a", "#f2f2f2"];
    for (let i = 0; i < 12; i++) p(L ? 1 : 13, o - 12 + i * 2, 2, 2, cols[i % 5]);
  }],
  fireplace: [20, (p, o, L) => {
    sbox(p, o, 16, "#8f99aa", "#7a8496");
    for (let y = o + 16; y < o + 30; y += 4) p(1, y, 14, 1, "#6a7486");
    p(1, o - 14, 14, 3, "#6e4429");
    p(L ? 0 : 11, o - 2, 5, 18, "#1b1414"); p(L ? 1 : 12, o + 8, 3, 6, "#ff9a3c"); p(L ? 1 : 12, o + 11, 3, 2, "#ffd25a");
    p(6, o - 13, 3, 3, "#d63c3c"); p(6, o + 6, 3, 3, "#3d7fd9");
  }],
  wardrobe: [24, (p, o, L, v) => {
    const w = WOODS[v % 5];
    sbox(p, o, 20, shade(w, -0.1), w, 2, 12); p(2, o - 18, 12, 2, shade(w, -0.3));
    p(L ? 1 : 13, o - 15, 2, 26, shade(w, 0.12)); p(L ? 1 : 13, o - 2, 2, 1, "#4a2e1e");
    p(L ? 0 : 15, o - 6, 1, 3, "#f0c544"); p(L ? 0 : 15, o + 2, 1, 3, "#f0c544");
  }],
  desk: [14, (p, o, L, v) => {
    const w = WOODS[v % 5];
    sbox(p, o, 8, shade(w, 0.1), shade(w, -0.15), 1, 14, 2, 22);
    p(2, o + 24, 2, 6, shade(w, -0.3)); p(12, o + 24, 2, 6, shade(w, -0.3)); p(1, o + 16, 14, 8, shade(w, -0.1)); p(6, o + 19, 4, 1, "#f0c544");
    p(4, o - 2, 8, 9, "#5a5f6a"); p(5, o - 1, 6, 7, "#8a8f99");
    p(L ? 11 : 3, o - 9, 2, 14, "#3a3d48"); p(L ? 11 : 4, o - 8, 1, 12, "#7ab0ff");
    p(5, o + 9, 3, 3, "#d63c3c");
  }],
  aquarium: [20, (p, o) => {
    sbox(p, o, 20, "#7ac8ef", "#2b6f9a", 2, 12);
    p(2, o - 18, 12, 1, "#3a3d48"); p(3, o - 16, 1, 24, "#bfeaff");
    p(6, o - 12, 3, 2, "#ff9a3c"); p(9, o - 2, 3, 2, "#f0c544"); p(5, o + 4, 1, 1, "#ffffff"); p(10, o - 8, 1, 1, "#ffffff");
    p(2, o + 18, 12, 4, "#e0c08a"); p(10, o + 12, 1, 7, "#4caf6a"); p(4, o + 13, 1, 6, "#2f8a5e"); p(6, o + 14, 3, 2, "#ff9a3c");
    p(1, o + 22, 14, 8, "#5a3a24"); p(1, o + 22, 14, 1, "#8a5a3b"); p(6, o + 24, 4, 4, "#4a2e1e");
  }],
  bathtub: [12, (p, o, L, v) => {
    const ap = APPL[v % 6];
    sbox(p, o, 10, ap, shade(ap, -0.12));
    p(3, o - 6, 10, 22, "#7ac8ff"); p(3, o - 6, 10, 1, "#bfeaff");
    p(4, o - 4, 3, 2, "#ffffff"); p(8, o + 4, 4, 2, "#ffffff"); p(5, o + 10, 2, 2, "#ffffff");
    p(6, o - 11, 4, 3, "#a0a8b4"); p(9, o + 8, 3, 2, "#f0c544"); p(11, o + 8, 1, 1, "#ff9a3c");
    p(2, o + 30, 2, 1, "#c8a030"); p(12, o + 30, 2, 1, "#c8a030");
  }],
  monomodel: [14, (p, o, L) => {
    p(6, o + 2, 4, 28, "#8a8f99"); p(2, o + 28, 12, 2, "#3a2416"); p(7, o + 10, 2, 18, "#5a5f6a");
    sbox(p, o, 10, "#7ab0ff", "#3d7fd9", 3, 10, 0, 22);
    for (let y = o - 6; y < o + 10; y += 5) p(L ? 3 : 12, y, 1, 3, "#bfe3ff");
  }],
};
const SYMMETRIC = new Set(["musicbox", "ferrismodel", "carnlamp", "plant", "lamp", "xtree", "gifts", "globe", "candle", "crystal", "rug", "aurorajar", "gingerhouse", "pouf", "roundtable", "flowers", "woodbasket", "coatrack"]);
function furnRotSprite(id, v, r) {
  const f = FURN[id];
  if (id === "chair" && r == null) return furnSprite(id, v % 2, chairFace(v));
  r = (r || 0) & 3;
  if (id === "chair") return r == null ? furnSprite(id, v % 2, chairFace(v)) : furnSprite(id, v, chairFace(v, r));
  if (!r || f.wall) return furnSprite(id, v);
  const col = FCOL[v % FCOL.length];
  const custom = (W, H, o, draw) => { const [c, ctx] = makeCanvas(W, H + o); draw(P(ctx), o); return outlineCanvas(c); };
  // крісло: ззаду / збоку
  if (id === "armchair") return custom(16, 16, 6, (p, o) => {
    if (r === 2) { p(2, o + 1, 12, 4, shade(col, 0.1)); p(0, o, 3, 12, shade(col, -0.25)); p(13, o, 3, 12, shade(col, -0.25)); p(2, o + 4, 12, 9, shade(col, -0.15)); p(3, o + 5, 10, 1, shade(col, 0.05)); p(3, o + 13, 2, 2, "#3a2416"); p(11, o + 13, 2, 2, "#3a2416"); }
    else { const L = r === 1; p(1, o + 3, 14, 8, col); p(1, o + 3, 14, 2, shade(col, 0.15)); p(L ? 11 : 0, o - 4, 5, 15, shade(col, -0.2)); p(L ? 11 : 0, o - 4, 5, 2, shade(col, 0.05)); p(2, o + 11, 2, 3, "#3a2416"); p(12, o + 11, 2, 3, "#3a2416"); }
  });
  // диван
  if (id === "sofa") {
    if (r === 2) return custom(32, 16, 6, (p, o) => { p(1, o + 1, 30, 5, shade(col, 0.1)); p(0, o, 4, 13, shade(col, -0.25)); p(28, o, 4, 13, shade(col, -0.25)); p(1, o + 5, 30, 9, shade(col, -0.15)); p(2, o + 6, 28, 1, shade(col, 0.05)); p(3, o + 14, 2, 2, "#3a2416"); p(27, o + 14, 2, 2, "#3a2416"); });
    const L = r === 1;
    return custom(16, 32, 6, (p, o) => {
      p(1, o + 1, 14, 30, col); p(1, o + 1, 14, 2, shade(col, 0.15)); p(2, o + 15, 10, 1, shade(col, -0.3));
      p(L ? 11 : 0, o - 4, 5, 34, shade(col, -0.2)); p(L ? 11 : 0, o - 4, 5, 2, shade(col, 0.05));
      p(0, o - 1, 16, 4, shade(col, -0.25)); p(0, o + 27, 16, 4, shade(col, -0.25));
      p(2, o + 31, 2, 2, "#3a2416"); p(12, o + 31, 2, 2, "#3a2416");
    });
  }
  // ліжко: подушка там, куди «головою»
  if (id === "bed") {
    if (r === 2) return custom(16, 32, 6, (p, o) => { p(1, o + 26, 14, 8, "#6e4429"); p(1, o, 14, 28, "#8a5a3b"); p(2, o + 1, 12, 26, "#f2f2f2"); p(3, o + 20, 10, 6, "#ffffff"); p(2, o + 1, 12, 17, col); p(2, o + 1, 12, 2, shade(col, 0.2)); for (let y = o + 5; y < o + 18; y += 4) p(2, y, 12, 1, shade(col, -0.15)); });
    const L = r === 1;
    return custom(32, 16, 6, (p, o) => {
      p(L ? 26 : 0, o - 6, 6, 20, "#6e4429"); p(1, o + 1, 30, 13, "#8a5a3b"); p(2, o + 1, 28, 11, "#f2f2f2");
      p(L ? 22 : 3, o + 2, 7, 8, "#ffffff"); p(L ? 2 : 11, o + 2, 17, 10, col); p(L ? 2 : 11, o + 2, 17, 1, shade(col, 0.2));
      for (let x = (L ? 5 : 14); x < (L ? 19 : 28); x += 4) p(x, o + 2, 1, 10, shade(col, -0.15));
      p(2, o + 14, 2, 2, "#4a2e1e"); p(28, o + 14, 2, 2, "#4a2e1e");
    });
  }
  // стіл
  if (id === "table" && r % 2) return custom(16, 32, 6, (p, o) => {
    p(1, o + 1, 14, 26, WOODS[v % 5]); p(1, o + 1, 14, 1, shade(WOODS[v % 5], 0.2));
    p(2, o + 27, 2, 5, "#4a2e1e"); p(12, o + 27, 2, 5, "#4a2e1e");
    p(4, o + 5, 7, 9, "#f2f2f2"); p(6, o + 18, 4, 4, "#f0c544"); p(7, o + 16, 2, 2, "#ff9a3c");
  });
  // довгі високі речі збоку: справжній вигляд збоку (кришка + торець), а не покладена картинка
  if (r % 2 && SIDE_VIEWS[id]) {
    const L = r === 1;
    const [ex, draw] = SIDE_VIEWS[id];
    return custom(16, f.w === f.h ? 16 : 32, ex, (p, o) => draw(p, o, L, v));
  }
  const base = furnSprite(id, v);
  if (r === 2) {
    if (SYMMETRIC.has(id) || id === "table" || id === "aquarium") return base;
    // вигляд ззаду: задня стінка без ручок, дверцят і екранів (верх лишається видно)
    return backView(base, base.height - f.h * 16 + (BACK_KEEP[id] ?? -99));
  }
  if (f.w === f.h) {
    if (r === 1) return base;
    const [c, ctx] = makeCanvas(base.width, base.height);
    ctx.translate(base.width, 0); ctx.scale(-1, 1); ctx.drawImage(base, 0, 0);
    return c;
  }
  // довгі речі збоку: поворот на 90°
  const [c, ctx] = makeCanvas(base.height, base.width);
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(r === 1 ? -Math.PI / 2 : Math.PI / 2); ctx.drawImage(base, -base.width / 2, -base.height / 2);
  return c;
}

// ---------- нові об'єкти: Aurora, тераса, підйомник ----------
function benchBackSprite() {
  // лавка, повернута спинкою до камери (сидять обличчям на північ)
  const [c, ctx] = makeCanvas(32, 18);
  const p = P(ctx);
  const w = "#8a5a3b";
  p(2, 3, 28, 4, shade(w, 0.12)); p(2, 3, 28, 1, "#ffffff");
  p(2, 8, 28, 3, w); p(2, 12, 28, 3, w); p(2, 8, 28, 1, shade(w, 0.2)); p(2, 12, 28, 1, shade(w, 0.2));
  p(4, 15, 2, 3, "#2e3440"); p(26, 15, 2, 3, "#2e3440"); p(6, 7, 1, 8, "#5a3a24"); p(25, 7, 1, 8, "#5a3a24");
  p(3, 2, 12, 1, "#ffffff");
  return outlineCanvas(c);
}

function iglooSprite() {
  const [c, ctx] = makeCanvas(48, 34);
  const p = P(ctx);
  for (let y = 0; y < 30; y++) {
    const w = Math.round(23 * Math.sqrt(Math.max(0, 1 - ((30 - y) / 30) ** 2)));
    p(24 - w, y + 4, w * 2, 1, y < 6 ? "#ffffff" : "#e8f0fa");
    if (y % 6 === 5) p(24 - w, y + 4, w * 2, 1, "#c8d6ea");
  }
  for (let y = 10; y < 34; y += 6) for (let x = (y / 6) % 2 ? 6 : 10; x < 44; x += 9) p(x, y, 1, 5, "#c8d6ea");
  p(17, 20, 14, 14, "#c8d6ea"); p(19, 22, 10, 12, "#2b3048"); p(20, 22, 8, 2, "#ffb860");
  p(8, 8, 3, 2, "#ffffff");
  return outlineCanvas(c);
}

function photoFrameSprite() {
  const [c, ctx] = makeCanvas(32, 40);
  const p = P(ctx);
  const w = "#8a5a3b";
  p(1, 4, 4, 36, w); p(27, 4, 4, 36, w); p(1, 4, 30, 4, w); p(1, 24, 30, 3, w);
  p(1, 3, 30, 2, "#ffffff");
  for (let x = 3; x < 30; x += 4) p(x, 9, 2, 2, ["#d63c3c", "#f0c544", "#4caf6a", "#3d7fd9"][(x / 4) % 4]);
  p(9, 0, 14, 6, "#3d7fd9"); p(10, 1, 12, 4, "#5ff0b8"); p(11, 2, 10, 2, "#ffffff");
  return outlineCanvas(c);
}

function skiRackSprite() {
  const [c, ctx] = makeCanvas(32, 34);
  const p = P(ctx);
  p(1, 20, 30, 3, "#6e4429"); p(2, 30, 2, 4, "#4a2e1e"); p(28, 30, 2, 4, "#4a2e1e"); p(1, 28, 30, 2, "#6e4429");
  const cols = ["#d63c3c", "#3d7fd9", "#f0c544", "#4caf6a", "#d25a9c", "#f2f2f2"];
  for (let i = 0; i < 6; i++) { const x = 3 + i * 5; p(x, 2 + (i % 2) * 2, 3, 30, cols[i]); p(x, 2 + (i % 2) * 2, 3, 2, "#ffffff"); p(x + 1, 6, 1, 24, shade(cols[i], -0.2)); }
  p(0, 0, 32, 2, "#ffffff");
  return outlineCanvas(c);
}

function sledRackSprite() {
  const [c, ctx] = makeCanvas(32, 26);
  const p = P(ctx);
  for (let i = 0; i < 3; i++) {
    const y = 4 + i * 6;
    p(3, y, 26, 4, i % 2 ? "#3d7fd9" : "#d63c3c"); p(3, y, 26, 1, "#ffffff40");
    p(1, y + 4, 30, 1, "#8a8f99"); p(0, y + 2, 2, 3, "#8a8f99");
  }
  p(3, 2, 20, 2, "#ffffff");
  return outlineCanvas(c);
}

function liftStationSprite() {
  const [c, ctx] = makeCanvas(64, 56);
  const p = P(ctx);
  p(4, 24, 56, 32, "#c9a27a"); for (let y = 26; y < 56; y += 5) p(4, y, 56, 1, "#a87446");
  p(10, 34, 12, 10, "#2b3f66"); p(11, 35, 4, 3, "#9fc3ef"); p(42, 34, 12, 10, "#2b3f66"); p(43, 35, 4, 3, "#9fc3ef");
  for (let x = 0; x < 64; x++) { const t = 10 + Math.abs(x - 32) * 0.3; p(x, Math.round(t), 1, 26 - Math.round(t), "#3c4a66"); p(x, Math.round(t), 1, 3, "#f2f7ff"); }
  p(0, 24, 64, 2, "#2c3650");
  // велике колесо підйомника
  for (let a = 0; a < 24; a++) { const ang = (a / 24) * Math.PI * 2; p(Math.round(32 + Math.cos(ang) * 9), Math.round(8 + Math.sin(ang) * 4), 2, 2, "#8a8f99"); }
  p(31, 6, 2, 6, "#5a5f6a");
  p(24, 44, 16, 12, "#6e4429"); p(38, 50, 1, 1, "#f0c544");
  p(26, 26, 12, 6, "#f0c544"); p(28, 28, 8, 2, "#3a2416");
  return outlineCanvas(c);
}

function liftPostSprite() {
  const [c, ctx] = makeCanvas(24, 64);
  const p = P(ctx);
  p(10, 6, 4, 58, "#6a6f7a"); p(10, 6, 1, 58, "#8a8f99");
  p(0, 4, 24, 3, "#5a5f6a"); p(0, 3, 24, 1, "#ffffff");
  p(1, 7, 3, 3, "#3a3d48"); p(20, 7, 3, 3, "#3a3d48");
  p(8, 60, 8, 4, "#5a5f6a");
  return outlineCanvas(c);
}

function poleSprite(v) {
  const [c, ctx] = makeCanvas(6, 24);
  const p = P(ctx);
  const col = v ? "#3d7fd9" : "#e0793a";
  for (let y = 0; y < 22; y += 4) p(2, y, 2, 4, (y / 4) % 2 ? "#1b1f2e" : col);
  p(1, 22, 4, 2, "#5a5f6a");
  return outlineCanvas(c);
}

function gazeboSprite() {
  const [c, ctx] = makeCanvas(56, 70);
  const p = P(ctx);
  // підлога
  p(4, 54, 48, 12, "#a87446"); for (let x = 4; x < 52; x += 6) p(x, 54, 1, 12, "#8a5a3b");
  p(4, 66, 48, 2, "#6e4429");
  // стовпчики
  for (const x of [6, 24, 46]) { p(x, 26, 4, 30, "#f2ead8"); p(x, 26, 1, 30, "#ffffff"); }
  // перила
  p(6, 46, 44, 2, "#f2ead8"); for (let x = 9; x < 48; x += 4) p(x, 48, 1, 6, "#e8dcc4");
  // дах
  for (let y = 0; y < 26; y++) { const w = Math.round(4 + y * 1.0); p(28 - w, y + 2, w * 2, 1, y < 10 ? "#f2f7ff" : "#3a5a3a"); if (y % 4 === 3 && y > 10) p(28 - w, y + 2, w * 2, 1, "#2f4a2f"); }
  p(26, 0, 4, 4, "#f0c544");
  // гірлянда
  for (let x = 3; x < 54; x += 5) p(x, 29 + Math.round(Math.sin(x * 0.35) * 2), 2, 2, ["#ffd25a", "#ff7a6a", "#7ad0ff", "#9dffc8"][Math.floor(x / 5) % 4]);
  return outlineCanvas(c);
}

function heaterSprite() {
  const [c, ctx] = makeCanvas(14, 36);
  const p = P(ctx);
  p(6, 8, 2, 24, "#8a8f99"); p(3, 32, 8, 4, "#5a5f6a");
  p(1, 2, 12, 4, "#8a8f99"); p(0, 1, 14, 1, "#c8ccd8"); p(4, 6, 6, 3, "#ff8a3c"); p(5, 7, 4, 1, "#ffd25a");
  p(0, 0, 14, 1, "#ffffff");
  return outlineCanvas(c);
}

function liftChairSprite(occupied) {
  const [c, ctx] = makeCanvas(18, 22);
  const p = P(ctx);
  p(8, 0, 2, 10, "#3a3d48");
  p(2, 10, 14, 2, "#3a3d48"); p(2, 10, 2, 8, "#3a3d48"); p(14, 10, 2, 8, "#3a3d48");
  p(3, 15, 12, 3, occupied ? "#d63c3c" : "#3d7fd9"); p(3, 12, 12, 3, occupied ? "#b8302f" : "#2c5aa8");
  p(3, 20, 12, 1, "#3a3d48");
  return outlineCanvas(c);
}
function mailboxSprite() {
  const [c, ctx] = makeCanvas(16, 28);
  const p = P(ctx);
  p(6, 16, 3, 12, "#3a3d48");
  p(2, 4, 12, 13, "#2c5aa8"); p(2, 4, 12, 2, "#5a8ae0"); p(3, 2, 10, 3, "#2c5aa8"); p(4, 1, 8, 1, "#ffffff");
  p(4, 8, 8, 2, "#1b1f2e"); p(5, 12, 6, 3, "#f0c544"); p(6, 13, 4, 1, "#c8a030"); p(12, 6, 1, 8, "#1e4a8a");
  return outlineCanvas(c);
}

function trailSignSprite() {
  const [c, ctx] = makeCanvas(28, 36);
  const p = P(ctx);
  p(12, 10, 3, 26, "#6e4429");
  p(2, 4, 22, 8, "#a87446"); p(22, 5, 4, 6, "#a87446"); p(26, 7, 1, 2, "#a87446"); p(2, 4, 22, 1, "#c9a27a");
  p(4, 7, 14, 2, "#3a2416");
  p(1, 14, 18, 8, "#8a5a3b"); p(0, 15, 1, 6, "#8a5a3b"); p(1, 14, 18, 1, "#a87446");
  p(4, 17, 4, 2, "#2f7a4a"); p(10, 16, 2, 4, "#2f7a4a"); p(14, 17, 3, 2, "#2f7a4a");
  p(2, 2, 22, 2, "#ffffff"); p(1, 13, 18, 1, "#ffffff");
  return outlineCanvas(c);
}

function waterfallSprite() {
  const [c, ctx] = makeCanvas(64, 72);
  const p = P(ctx);
  for (let x = 0; x < 64; x++) {
    const t = 4 + Math.round(Math.abs(Math.sin(x * 0.21)) * 10);
    p(x, t, 1, 70 - t, "#5e6778"); if (x % 5 === 0) p(x, t + 6, 1, 30, "#4e5768");
    p(x, t, 1, 3, "#f2f7ff");
  }
  // крижаний каскад
  for (let x = 20; x < 44; x++) {
    const w = (x - 20) % 6 < 3 ? "#bfeaff" : "#9fdcff";
    p(x, 14, 1, 52, w);
    if (x % 4 === 0) p(x, 14 + ((x * 7) % 20), 1, 12, "#ffffff");
  }
  for (let x = 16; x < 48; x += 3) p(x, 62 + (x % 2), 3, 8, "#e6f6ff");
  p(14, 66, 36, 6, "#f4fbff");
  return outlineCanvas(c);
}

function feederSprite() {
  const [c, ctx] = makeCanvas(32, 34);
  const p = P(ctx);
  p(4, 12, 2, 22, "#6e4429"); p(26, 12, 2, 22, "#6e4429");
  for (let x = 0; x < 32; x++) { const t = Math.round(Math.abs(x - 16) * 0.5); p(x, 2 + t, 1, 10 - t, "#8a5a3b"); p(x, 2 + t, 1, 2, "#f4f8ff"); }
  p(6, 22, 20, 7, "#a87446"); p(7, 18, 18, 5, "#d9b86a"); for (let x = 8; x < 24; x += 3) p(x, 17, 1, 3, "#e8cc80");
  p(6, 29, 20, 2, "#6e4429");
  return outlineCanvas(c);
}

function caveSprite() {
  const [c, ctx] = makeCanvas(56, 48);
  const p = P(ctx);
  for (let x = 0; x < 56; x++) { const t = 2 + Math.round(Math.abs(x - 28) * 0.35 + Math.sin(x * 0.5) * 2); p(x, t, 1, 48 - t, "#6a6f7a"); p(x, t, 1, 3, "#f2f7ff"); if (x % 6 === 0) p(x, t + 8, 1, 20, "#5a5f6a"); }
  for (let y = 0; y < 26; y++) { const w = Math.round(12 * Math.sqrt(1 - ((y - 26) / 26) ** 2)); p(28 - w, 22 + y, w * 2, 1, "#14161f"); }
  for (let x = 18; x < 40; x += 4) p(x, 22, 1, 4, "#cfeaff");
  return outlineCanvas(c);
}

function birchSprite(v) {
  const [c, ctx] = makeCanvas(24, 52);
  const p = P(ctx);
  // стовбур
  p(11, 14, 3, 38, "#f2f2ee"); p(13, 14, 1, 38, "#cfcfc8");
  for (let y = 16; y < 50; y += 5 + (y % 3)) p(11 + (y % 2), y, 2, 1, "#2a2a30");
  // гілки й рідка крона
  const crown = v === 1 ? "#c9a46a" : "#6e7a5a";
  for (let i = 0; i < 26; i++) { const a = (i * 2.4) % 6.28, r = 3 + (i % 5) * 1.6; p(Math.round(12 + Math.cos(a) * r * 1.3), Math.round(13 + Math.sin(a) * r * 1.4), 2, 2, i % 4 ? crown : "#5a4a3a"); }
  p(8, 18, 4, 1, "#3a3a40"); p(14, 24, 5, 1, "#3a3a40"); p(7, 30, 4, 1, "#3a3a40");
  for (let i = 0; i < 12; i++) p(4 + ((i * 7) % 16), 3 + ((i * 5) % 18), 2, 1, "#ffffff");
  return outlineCanvas(c);
}

function stumpSprite() {
  const [c, ctx] = makeCanvas(16, 16);
  const p = P(ctx);
  p(3, 6, 10, 9, "#7a5234"); p(3, 6, 2, 9, "#5a3a24"); p(3, 4, 10, 3, "#f4f8ff"); p(4, 6, 8, 1, "#c9a27a"); p(1, 14, 14, 2, "#e6eef8");
  return outlineCanvas(c);
}

function logSprite() {
  const [c, ctx] = makeCanvas(32, 16);
  const p = P(ctx);
  p(2, 6, 28, 8, "#7a5234"); p(2, 6, 28, 2, "#8a6240"); p(2, 12, 28, 2, "#5a3a24");
  p(26, 6, 4, 8, "#c9a27a"); p(27, 8, 2, 4, "#a87446");
  p(2, 3, 26, 4, "#f4f8ff"); p(6, 2, 10, 1, "#ffffff");
  for (let x = 6; x < 24; x += 6) p(x, 9, 3, 1, "#5a3a24");
  return outlineCanvas(c);
}

function lanternPostSprite() {
  const [c, ctx] = makeCanvas(12, 30);
  const p = P(ctx);
  p(5, 8, 2, 22, "#6e4429"); p(5, 6, 6, 2, "#6e4429");
  p(8, 8, 4, 6, "#3a2416"); p(9, 9, 2, 4, "#ffd86a"); p(8, 7, 4, 1, "#f4f8ff");
  p(3, 28, 6, 2, "#e6eef8");
  return outlineCanvas(c);
}

// ---------- зимовий карнавал ----------
// карусель: основа й смугастий купол (коники й лампочки малюються наживо в game.js)
function carouselSprite() {
  const [c, ctx] = makeCanvas(80, 74);
  const p = P(ctx);
  // платформа
  for (let y = 0; y < 14; y++) { const w = Math.round(38 * Math.sqrt(1 - ((y - 7) / 7.5) ** 2)); p(40 - w, 56 + y, w * 2, 1, y < 3 ? "#f0c544" : y < 10 ? "#a33a2f" : "#6e2a20"); }
  p(4, 62, 72, 1, "#ffe08a");
  // центральна колона
  p(37, 20, 6, 40, "#f0c544"); p(38, 20, 2, 40, "#fff2a8");
  // купол: червоно-білі смуги
  for (let y = 0; y < 22; y++) {
    const w = Math.round(4 + y * 1.75);
    for (let x = -w; x < w; x++) p(40 + x, 4 + y, 1, 1, (Math.floor((x + 80) / 6) + Math.floor(y / 30)) % 2 ? "#f2f2f2" : "#d63c3c");
  }
  // фестони
  for (let i = 0; i < 9; i++) { const x = 3 + i * 8.4; p(Math.round(x), 26, 8, 3, i % 2 ? "#d63c3c" : "#f0c544"); p(Math.round(x) + 2, 29, 4, 1, i % 2 ? "#a33a2f" : "#c8a030"); }
  p(39, 0, 2, 5, "#5a5f6a"); p(41, 0, 6, 3, "#3d7fd9");
  return outlineCanvas(c);
}
// колесо огляду (велике, R = 80): передні опори, вісь і посадковий майданчик; обід, спиці й кабінки крутяться в game.js
export const FERRIS = { w: 192, h: 212, hx: 96, hy: 96, R: 80, n: 8, period: 40 };
function ferrisSprite() {
  const { w, h, hx, hy } = FERRIS;
  const [c, ctx] = makeCanvas(w, h);
  const p = P(ctx);
  // посадковий майданчик з поручнями й сходинками
  p(58, h - 22, 76, 18, "#8a5a3b"); p(58, h - 22, 76, 2, "#c9a27a"); for (let x = 60; x < 134; x += 8) p(x, h - 20, 1, 16, "#6e4429");
  p(58, h - 5, 76, 5, "#5a3a24");
  for (let i = 0; i < 3; i++) p(64 + i * 4, h - 4 + 0, 64 - i * 8, 1, "#a87446");
  p(56, h - 34, 2, 14, "#c8a030"); p(134, h - 34, 2, 14, "#c8a030"); p(56, h - 34, 22, 2, "#f0c544"); p(114, h - 34, 22, 2, "#f0c544");
  // дві пари опор: А-подібна рама від осі до землі
  const leg = (x0, x1, col, hi) => {
    for (let y = hy; y < h - 4; y++) {
      const u = (y - hy) / (h - 4 - hy), x = Math.round(x0 + (x1 - x0) * u);
      p(x - 2, y, 5, 1, col); p(x - 1, y, 1, 1, hi);
      if ((y - hy) % 18 === 0 && y > hy + 6) p(Math.min(x, Math.round(hx + (hx - x))) , y, Math.abs(Math.round(hx + (hx - x)) - x), 1, "#4a4f5c");
    }
  };
  leg(hx, hx - 66, "#d8dde6", "#ffffff");
  leg(hx, hx + 66, "#d8dde6", "#ffffff");
  // бетонні опори
  p(hx - 74, h - 6, 16, 6, "#7a8496"); p(hx + 58, h - 6, 16, 6, "#7a8496");
  // вісь
  p(hx - 7, hy - 7, 14, 14, "#5d6370"); p(hx - 5, hy - 5, 10, 10, "#f0c544"); p(hx - 2, hy - 2, 4, 4, "#fff2a8");
  // каса
  p(150, h - 34, 24, 30, "#d63c3c"); p(150, h - 34, 24, 3, "#f2f2f2"); p(154, h - 27, 16, 9, "#bfe3ff"); p(155, h - 26, 6, 2, "#ffffff"); p(148, h - 38, 28, 5, "#f0c544");
  return outlineCanvas(c);
}
// крижана гірка: вежа зі сходами, жолоб плавно сходить до землі й переходить у льодяну доріжку
export const SLIDE = { w: 144, h: 84, towerX: 2, towerW: 28, top: 52, chuteX0: 28, chuteLen: 100 };
export function slideHeight(u) { return SLIDE.top * (1 - u) * (1 - u) * (1 - u * 0.15); }
function iceSlideSprite() {
  const { w, h, towerX, towerW, top, chuteX0, chuteLen } = SLIDE;
  const [c, ctx] = makeCanvas(w, h);
  const p = P(ctx);
  const g = h - 1; // лінія землі
  // опори під жолобом
  for (let k = 1; k < 7; k++) {
    const u = k / 7.5, x = Math.round(chuteX0 + u * chuteLen), y = Math.round(g - slideHeight(u));
    if (g - y > 6) { p(x, y + 4, 2, g - y - 4, "#8a5a3b"); p(x, y + 4, 1, g - y - 4, "#a87446"); }
  }
  // вежа: снігова кладка, майданчик з бортиком і прапорцями
  p(towerX, g - top, towerW, top + 1, "#dfe8f4"); p(towerX + towerW - 5, g - top, 5, top + 1, "#c4d2e6");
  for (let y = g - top + 6; y < g; y += 7) { p(towerX, y, towerW, 1, "#c4d2e6"); for (let x = towerX + ((y / 7) % 2 ? 0 : 6); x < towerX + towerW; x += 12) p(x, y - 6, 1, 6, "#c4d2e6"); }
  // сходи спереду (видно сходинки)
  for (let k = 0; k < 9; k++) { const y = g - 4 - k * 6; p(towerX + 6, y, 13, 4, "#a87446"); p(towerX + 6, y, 13, 1, "#d6b08a"); p(towerX + 6, y + 3, 13, 1, "#6e4429"); }
  p(towerX + 4, g - top, 2, top, "#6e4429"); p(towerX + 19, g - top, 2, top, "#6e4429");
  p(towerX - 2, g - top - 4, towerW + 4, 5, "#a87446"); p(towerX - 2, g - top - 4, towerW + 4, 1, "#d6b08a");
  for (let x = towerX - 2; x < towerX + towerW + 2; x += 4) p(x, g - top - 10, 1, 6, "#8a5a3b");
  p(towerX - 2, g - top - 10, towerW + 4, 1, "#a87446");
  p(towerX, g - top - 26, 1, 16, "#5a5f6a"); p(towerX + 1, g - top - 26, 7, 5, "#d63c3c");
  p(towerX + towerW - 1, g - top - 24, 1, 14, "#5a5f6a"); p(towerX + towerW, g - top - 24, 6, 4, "#3d7fd9");
  // жолоб: верхня поверхня (світла) і бокова стінка, внизу — плавний вихід на землю
  for (let i = 0; i <= chuteLen; i++) {
    const u = i / chuteLen, x = chuteX0 + i, y = Math.round(g - slideHeight(u)) - 6;
    p(x, y, 1, 2, "#e8f8ff"); p(x, y + 2, 1, 3, "#9ad8ff"); p(x, y + 5, 1, 2, "#4a8cc0");
    if (i % 9 === 0) p(x, y + 2, 1, 1, "#ffffff");
  }
  // бортики
  for (let i = 0; i <= chuteLen; i += 1) { const u = i / chuteLen, y = Math.round(g - slideHeight(u)) - 8; p(chuteX0 + i, y, 1, 2, "#7ac8ff"); }
  // кінець жолоба: язик, що лягає на лід
  p(chuteX0 + chuteLen - 2, g - 6, 14, 2, "#bfeaff"); p(chuteX0 + chuteLen - 2, g - 4, 14, 2, "#7ac8ff");
  return outlineCanvas(c);
}
// сцена: дощата підлога на подіумі (передня стінка з LED-смугою, сходинки з боків),
// задник — великий LED-екран у рамі з ферм; бічні ферми з колонками й прожекторами — окремий об'єкт
export const STAGE = { w: 12, floorRows: 4 };
function stageFloorSprite() {
  const W = STAGE.w * 16, H = 5 * 16;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const top = H - 16; // передній край подіуму
  // підлога: темні дошки зі швами й легким глянцем
  p(0, 0, W, top, "#3a2a22");
  for (let y = 0; y < top; y += 5) { p(0, y, W, 1, "#2a1d17"); for (let x = (y * 7) % 37; x < W; x += 37) p(x, y + 1, 1, 4, "#2a1d17"); }
  for (let y = 2; y < top; y += 10) p(0, y, W, 1, "#4a3628");
  // розмітка й килимова доріжка посередині
  p(W / 2 - 18, 0, 36, top, "#8a1f2a"); p(W / 2 - 18, 0, 2, top, "#b8302f"); p(W / 2 + 16, 0, 2, top, "#b8302f");
  for (const x of [20, W - 24]) { p(x, top - 10, 4, 1, "#f0c544"); p(x + 1, top - 11, 2, 3, "#f0c544"); }
  // передній край: окантовка, стінка подіуму з чорною тканиною й LED-смугою
  p(0, top, W, 2, "#c9a27a"); p(0, top + 2, W, 14, "#15121a");
  for (let x = 2; x < W; x += 6) p(x, top + 3, 1, 12, "#221d28");
  for (let x = 4; x < W - 4; x += 5) p(x, top + 6, 3, 2, ["#ff5a7a", "#ffe08a", "#7ad0ff"][(x / 5) % 3 | 0]);
  // сходинки з обох боків
  for (const x0 of [0, W - 16]) for (let k = 0; k < 3; k++) { p(x0, top + 2 + k * 5, 16, 5, k % 2 ? "#8a5a3b" : "#a87446"); p(x0, top + 2 + k * 5, 16, 1, "#d6b08a"); }
  // моніторні колонки на авансцені
  for (const x of [22, W - 36]) { p(x, top - 9, 14, 9, "#1b1b22"); p(x + 1, top - 8, 12, 1, "#3a3a46"); p(x + 3, top - 6, 4, 4, "#3a3a46"); p(x + 8, top - 6, 4, 4, "#3a3a46"); }
  return c;
}
function stageBackSprite() {
  const W = STAGE.w * 16, H = 112;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  // рама з ферм
  const truss = (x, y, w, h) => { p(x, y, w, h, "#9aa3b2"); p(x + 1, y + 1, w - 2, h - 2, "#2a2e38"); for (let k = 0; k < Math.max(w, h); k += 6) { if (w > h) { p(x + k, y + 1, 1, h - 2, "#9aa3b2"); } else { p(x + 1, y + k, w - 2, 1, "#9aa3b2"); } } };
  truss(0, 4, 8, H - 4); truss(W - 8, 4, 8, H - 4); truss(0, 0, W, 8);
  // екран
  p(10, 12, W - 20, H - 22, "#050812"); p(10, 12, W - 20, 1, "#3a4466");
  // куліси
  for (let x = 8; x < 22; x += 3) { p(x, 10, 3, H - 10, x % 6 ? "#7a1520" : "#a32030"); p(W - x - 3, 10, 3, H - 10, x % 6 ? "#7a1520" : "#a32030"); }
  p(8, 8, W - 16, 6, "#a32030"); for (let x = 8; x < W - 8; x += 8) p(x + 2, 14, 4, 3, "#7a1520");
  return outlineCanvas(c);
}
// бічні вежі-ферми з колонками внизу й прожекторами на консолях нагорі (без поперечної балки — не закриває екран)
function stageTrussSprite() {
  const W = (STAGE.w + 2) * 16, H = 136;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const tower = (x, dir) => {
    p(x + 2, 10, 12, H - 10, "#9aa3b2");
    p(x + 4, 10, 8, H - 10, "#20242e");
    for (let y = 12; y < H; y += 8) { p(x + 4, y, 8, 1, "#9aa3b2"); p(x + 4 + ((y / 8) % 2 ? 0 : 6), y, 2, 8, "#6a7384"); }
    // консоль із двома прожекторами
    const ax = dir > 0 ? x + 14 : x - 16;
    p(ax, 10, 18, 4, "#9aa3b2"); p(ax + 1, 11, 16, 2, "#20242e");
    for (const k of [0, 1]) { const lx = ax + 2 + k * 9; p(lx, 14, 7, 7, "#1b1b22"); p(lx + 1, 20, 5, 2, "#fff6d0"); p(lx + 2, 12, 2, 3, "#5a5f6a"); }
    // колонки
    p(x, H - 44, 16, 22, "#16161c"); p(x + 1, H - 43, 14, 1, "#3a3a46"); p(x + 4, H - 40, 8, 8, "#2e2e38"); p(x + 6, H - 38, 4, 4, "#4a4a58"); p(x + 5, H - 29, 6, 5, "#2e2e38");
    p(x, H - 22, 16, 22, "#16161c"); p(x + 1, H - 21, 14, 1, "#3a3a46"); p(x + 3, H - 18, 10, 10, "#2e2e38"); p(x + 6, H - 15, 4, 4, "#4a4a58");
  };
  tower(0, 1); tower(W - 16, -1);
  return outlineCanvas(c);
}
function carnGateSprite() {
  const [c, ctx] = makeCanvas(96, 70);
  const p = P(ctx);
  const post = (x) => { for (let y = 12; y < 70; y++) p(x, y, 8, 1, Math.floor(y / 5) % 2 ? "#f2f2f2" : "#d63c3c"); p(x - 1, 8, 10, 5, "#f0c544"); };
  post(2); post(86);
  p(0, 0, 96, 12, "#2c4a9a"); p(0, 0, 96, 2, "#7ab0ff"); p(0, 10, 96, 2, "#1f3570");
  for (let x = 4; x < 92; x += 7) p(x, 5, 3, 3, (x / 7) % 3 === 0 ? "#ff8ab8" : (x / 7) % 3 === 1 ? "#ffe08a" : "#9dffc8");
  for (let i = 0; i < 12; i++) { const x = 8 + i * 7; p(x, 12, 5, 3, ["#d63c3c", "#f0c544", "#4caf6a", "#3d7fd9"][i % 4]); p(x + 1, 15, 3, 2, ["#d63c3c", "#f0c544", "#4caf6a", "#3d7fd9"][i % 4]); p(x + 2, 17, 1, 1, ["#d63c3c", "#f0c544", "#4caf6a", "#3d7fd9"][i % 4]); }
  return outlineCanvas(c);
}
function questBoardSprite() {
  const [c, ctx] = makeCanvas(32, 40);
  const p = P(ctx);
  p(4, 24, 2, 16, "#5a3a24"); p(26, 24, 2, 16, "#5a3a24");
  p(0, 6, 32, 22, "#8a5a3b"); p(2, 8, 28, 18, "#c9a27a");
  p(-0, 2, 32, 5, "#a33a2f"); p(0, 2, 32, 1, "#ffffff");
  p(4, 10, 8, 7, "#f2ead8"); p(14, 9, 7, 9, "#fff8e8"); p(22, 11, 6, 6, "#f2ead8"); p(6, 19, 9, 5, "#fff8e8");
  for (const [x, y] of [[5, 12], [15, 11], [23, 13], [7, 21]]) p(x, y, 5, 1, "#8a8f99");
  p(14, 0, 4, 4, "#f0c544"); p(15, 1, 2, 2, "#fff2a8");
  return outlineCanvas(c);
}
function targetSprite() {
  const [c, ctx] = makeCanvas(16, 28);
  const p = P(ctx);
  p(7, 14, 2, 14, "#5a3a24"); p(4, 26, 8, 2, "#5a3a24");
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
    const d = Math.hypot(x - 6.5, y - 6.5);
    if (d < 7) p(1 + x, 1 + y, 1, 1, d < 2 ? "#d63c3c" : d < 4 ? "#f2f2f2" : d < 5.6 ? "#d63c3c" : "#f2f2f2");
  }
  return outlineCanvas(c);
}
// паперовий ліхтарик на стовпчику: незапалений (запалює гравець, малюється в game.js)
function carnLanternSprite() {
  const [c, ctx] = makeCanvas(16, 36);
  const p = P(ctx);
  p(7, 6, 2, 30, "#3a3d48"); p(4, 33, 8, 3, "#3a3d48"); p(7, 4, 6, 2, "#3a3d48");
  p(10, 8, 6, 9, "#8a92a8"); p(10, 8, 6, 1, "#5a5f6a"); p(10, 16, 6, 1, "#5a5f6a"); p(11, 10, 1, 5, "#a8b0c4");
  return outlineCanvas(c);
}
function tirSprite() {
  const [c, ctx] = makeCanvas(96, 30);
  const p = P(ctx);
  p(0, 10, 96, 20, "#8a5a3b"); p(0, 10, 96, 3, "#c9a27a");
  for (let x = 0; x < 96; x += 12) p(x, 13, 6, 17, "#d63c3c");
  p(0, 0, 4, 30, "#5a3a24"); p(92, 0, 4, 30, "#5a3a24");
  for (let i = 0; i < 5; i++) { p(12 + i * 16, 4, 8, 6, "#f2f2f2"); p(13 + i * 16, 5, 6, 4, "#3d7fd9"); }
  return outlineCanvas(c);
}

// ---------- хокей на ковзанці ----------
// розмітка льоду (прозора — лягає поверх льоду): центральна червона лінія, сині лінії, кола вкидання, воротарські зони
export const RINK = { w: 15, h: 11 };
function rinkMarksSprite() {
  const W = RINK.w * 16, H = RINK.h * 16;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  const cy = H / 2;
  const red = "rgba(214,60,60,0.75)", blue = "rgba(61,110,217,0.7)";
  p(W / 2 - 1, 0, 2, H, red);
  for (let y = 2; y < H; y += 6) p(W / 2 - 1, y, 2, 2, "rgba(255,255,255,0.5)");
  p(Math.round(W * 0.33), 0, 2, H, blue); p(Math.round(W * 0.67) - 2, 0, 2, H, blue);
  p(14, 0, 1, H, red); p(W - 15, 0, 1, H, red);
  const circle = (x0, y0, r, col) => { for (let k = 0; k < r * 7; k++) { const a = (k / (r * 7)) * Math.PI * 2; p(Math.round(x0 + Math.cos(a) * r), Math.round(y0 + Math.sin(a) * r * 0.8), 1, 1, col); } };
  circle(W / 2, cy, 22, blue); p(W / 2 - 1, cy - 1, 3, 3, blue);
  for (const [x, y] of [[40, cy - 38], [40, cy + 38], [W - 40, cy - 38], [W - 40, cy + 38]]) { circle(x, y, 13, red); p(x - 1, y - 1, 3, 3, red); }
  // воротарські зони
  for (const side of [0, 1]) for (let y = -16; y <= 16; y++) {
    const w = Math.round(Math.sqrt(256 - y * y) * 0.9);
    const x0 = side ? W - 15 - w : 15;
    p(x0, cy + y, w, 1, "rgba(120,180,255,0.35)");
  }
  return c;
}
// ворота: червоні стійки й поперечина, біла сітка (v: 0 — ліві, відкриті праворуч; 1 — праві)
function hockeyGoalSprite(right) {
  const [c, ctx] = makeCanvas(16, 38);
  const p = P(ctx);
  // сітка
  p(1, 3, 13, 32, "rgba(240,244,250,0.55)");
  for (let y = 4; y < 35; y += 3) p(1, y, 13, 1, "rgba(255,255,255,0.9)");
  for (let x = 2; x < 14; x += 3) p(x, 3, 1, 32, "rgba(255,255,255,0.9)");
  p(1, 3, 3, 32, "rgba(150,160,180,0.6)");
  // рама
  p(1, 2, 14, 2, "#d63c3c"); p(1, 34, 14, 2, "#d63c3c"); p(13, 2, 2, 34, "#d63c3c"); p(1, 2, 1, 34, "#a32a2a");
  p(1, 2, 14, 1, "#ff7a6a");
  const out = outlineCanvas(c);
  if (!right) return out;
  const [m, mctx] = makeCanvas(out.width, out.height);
  mctx.translate(out.width, 0); mctx.scale(-1, 1); mctx.drawImage(out, 0, 0);
  return m;
}
// табло над ковзанкою (цифри малюються наживо)
function hockeyScoreSprite() {
  const [c, ctx] = makeCanvas(64, 52);
  const p = P(ctx);
  p(8, 28, 3, 24, "#3a3d48"); p(53, 28, 3, 24, "#3a3d48");
  p(0, 0, 64, 30, "#1b1f2e"); p(1, 1, 62, 28, "#0b0f1e"); p(0, 0, 64, 2, "#f0c544");
  p(3, 4, 24, 6, "#d63c3c"); p(37, 4, 24, 6, "#3d6ed9");
  p(29, 13, 6, 2, "#f0c544"); p(31, 11, 2, 6, "#f0c544");
  return outlineCanvas(c);
}
function stickRackSprite() {
  const [c, ctx] = makeCanvas(32, 30);
  const p = P(ctx);
  p(1, 10, 30, 3, "#8a5a3b"); p(1, 10, 30, 1, "#c9a27a"); p(2, 10, 2, 20, "#6e4429"); p(28, 10, 2, 20, "#6e4429"); p(1, 26, 30, 3, "#8a5a3b");
  for (let i = 0; i < 5; i++) {
    const x = 5 + i * 5, tape = i % 2 ? "#3d6ed9" : "#d63c3c";
    p(x, 2, 2, 24, "#c9a27a"); p(x, 2, 2, 3, "#1b1f2e"); p(x, 18, 2, 4, tape); p(x - 2, 24, 5, 2, "#1b1f2e");
  }
  return outlineCanvas(c);
}

// ---------- вагон потяга ----------
// крісло вагона збоку: face "left" — спинка праворуч (сидять обличчям ліворуч, за ходом руху)
function trainSeatSprite(face, driver) {
  const [c, ctx] = makeCanvas(16, 30);
  const p = P(ctx), o = 14;
  const U = driver ? "#3a3d48" : "#2c4a9a", UL = driver ? "#5d6370" : "#4f7fd0", UD = driver ? "#24262e" : "#1f3570";
  const R = face === "right";
  const bx = R ? 1 : 10; // спинка
  p(4, o + 9, 8, 5, "#3a3d48"); p(3, o + 13, 10, 1, "#2a2d38");               // опора
  p(2, o + 1, 12, 8, U); p(2, o + 1, 12, 2, UL); p(2, o + 8, 12, 1, UD);       // сидіння
  p(bx, o - 12, 5, 21, U); p(bx + (R ? 0 : 4), o - 12, 1, 21, UD); p(bx + (R ? 4 : 0), o - 12, 1, 21, UL);
  if (!driver) { p(bx, o - 13, 5, 7, "#f2f2f2"); p(bx, o - 7, 5, 1, "#c8ced8"); } // білий чохол підголівника
  p(bx + 2, o - 11, 1, 1, "#f0c544");
  p(R ? 6 : 1, o - 1, 9, 2, "#8a8f99");                                       // підлокітник
  return outlineCanvas(c);
}
// відкидний столик між кріслами (на 2 клітинки вниз) з чаєм у підстаканниках
function trainTableSprite() {
  const [c, ctx] = makeCanvas(16, 38);
  const p = P(ctx), o = 6;
  p(7, o + 12, 2, 18, "#5a5f6a");
  p(2, o - 2, 12, 22, "#d8dce4"); p(2, o - 2, 12, 2, "#f2f4f8"); p(2, o + 19, 12, 2, "#9aa1ad"); p(13, o - 2, 1, 22, "#b8bec8");
  const tea = (x, y) => { p(x, y, 4, 5, "#c87a30"); p(x, y, 4, 1, "#e8a860"); p(x - 1, y + 3, 6, 3, "#a0a8b4"); p(x - 1, y + 3, 6, 1, "#d0d6de"); p(x + 4, y + 2, 2, 2, "#a0a8b4"); };
  tea(4, o + 1); tea(8, o + 11);
  p(9, o + 3, 3, 2, "#f2ead8");
  return outlineCanvas(c);
}
// перегородка вагона (тонка стінка заввишки з людину); v=1 — скляна
function trainPanelSprite(glass) {
  const [c, ctx] = makeCanvas(16, 42);
  const p = P(ctx);
  if (glass === 2) {
    // зачинені двері кабіни машиніста: віконце, ручка, червона табличка
    p(5, 1, 6, 40, "#b8c0cc"); p(5, 1, 1, 40, "#e4e8ee"); p(10, 1, 1, 40, "#8a92a0");
    p(6, 6, 4, 9, "#5f86c0"); p(6, 6, 1, 9, "#bfe3ff"); p(6, 18, 4, 4, "#d63c3c"); p(7, 19, 2, 1, "#ffffff");
    p(9, 25, 2, 3, "#3a3d48");
  } else if (glass) { p(6, 2, 4, 38, "#9fc3ef"); p(6, 2, 1, 38, "#dff0ff"); p(9, 2, 1, 38, "#7aa0cf"); p(6, 2, 4, 2, "#8a8f99"); p(6, 38, 4, 2, "#8a8f99"); }
  else { p(6, 2, 4, 38, "#d2d8e2"); p(6, 2, 1, 38, "#eef2f8"); p(9, 2, 1, 38, "#aab2c0"); p(6, 26, 4, 2, "#2c4a9a"); }
  return outlineCanvas(c);
}
// перемичка над розсувними дверима
function trainDoorSprite() {
  const [c, ctx] = makeCanvas(16, 42);
  const p = P(ctx);
  p(5, 0, 6, 7, "#d2d8e2"); p(5, 0, 6, 1, "#eef2f8"); p(5, 6, 6, 1, "#8a8f99"); p(6, 2, 4, 2, "#ff9a3c");
  return outlineCanvas(c);
}
// «титан» — котел з окропом у тамбурі провідниці
function titanSprite() {
  const [c, ctx] = makeCanvas(16, 38);
  const p = P(ctx);
  p(2, 30, 12, 6, "#5a3a24"); p(2, 30, 12, 1, "#8a5a3b");
  p(3, 4, 10, 26, "#b8c0cc"); p(3, 4, 2, 26, "#e4e8ee"); p(11, 4, 2, 26, "#8a92a0"); p(3, 2, 10, 3, "#8a92a0");
  p(6, 10, 4, 4, "#f2f2f2"); p(7, 11, 2, 1, "#d63c3c"); p(8, 12, 1, 1, "#222");
  p(10, 20, 4, 2, "#5a5f6a"); p(12, 22, 2, 2, "#5a5f6a"); p(5, 17, 2, 2, "#ff3c3c");
  return outlineCanvas(c);
}
// пульт машиніста вздовж лобового вікна
function trainControlSprite() {
  const [c, ctx] = makeCanvas(16, 70);
  const p = P(ctx), o = 6;
  p(1, o, 14, 62, "#3a3d48"); p(1, o, 14, 2, "#5a5f6a"); p(14, o, 1, 62, "#2a2d38");
  p(3, o + 4, 9, 10, "#0e1a10"); p(4, o + 5, 7, 8, "#2a8f4a"); for (let i = 0; i < 3; i++) p(5, o + 6 + i * 2, 5, 1, "#9dffc8");
  p(3, o + 18, 9, 8, "#0e1424"); p(4, o + 19, 7, 6, "#3d7fd9"); p(5, o + 21, 4, 1, "#bfe3ff");
  p(4, o + 30, 3, 3, "#d63c3c"); p(8, o + 30, 3, 3, "#f0c544"); p(4, o + 35, 3, 3, "#4caf6a");
  p(5, o + 42, 2, 10, "#a0a8b4"); p(4, o + 41, 4, 2, "#d63c3c"); p(9, o + 44, 2, 8, "#a0a8b4"); p(8, o + 43, 4, 2, "#222");
  p(3, o + 56, 9, 4, "#1b1d26"); p(4, o + 57, 2, 1, "#ff9a3c");
  return outlineCanvas(c);
}

function railSprite(vertical) {
  const [c, ctx] = makeCanvas(16, vertical ? 20 : 16);
  const p = P(ctx);
  const w = "#8a5a3b";
  if (!vertical) { p(0, 6, 16, 2, w); p(1, 4, 2, 10, "#6e4429"); p(13, 4, 2, 10, "#6e4429"); p(0, 5, 16, 1, "#f4f8ff"); }
  else { p(7, 0, 2, 20, w); p(6, 1, 4, 2, "#6e4429"); p(6, 15, 4, 2, "#6e4429"); p(7, 0, 2, 1, "#f4f8ff"); }
  return outlineCanvas(c);
}

// замерзлий водоспад заввишки h тайлів: тече зі скелі вниз
function frozenFallSprite(hTiles) {
  const W = 64, H = hTiles * 16 + 20;
  const [c, ctx] = makeCanvas(W, H);
  const p = P(ctx);
  // кам'яні боки
  for (let y = 0; y < H - 16; y++) { const e = 6 + Math.round(Math.sin(y * 0.3) * 2); p(0, y, e, 1, "#565e70"); p(W - e, y, e, 1, "#565e70"); }
  // крижані струмені
  for (let x = 8; x < W - 8; x++) {
    const band = Math.floor((x - 8) / 4) % 3;
    const col = band === 0 ? "#bfeaff" : band === 1 ? "#9fdcff" : "#d8f4ff";
    p(x, 2, 1, H - 18, col);
    if (x % 5 === 0) for (let y = 6 + ((x * 13) % 20); y < H - 22; y += 26) p(x, y, 1, 8, "#ffffff");
    if (x % 7 === 3) p(x, 2, 1, 4 + ((x * 3) % 6), "#ffffff");
  }
  // наплив льоду внизу
  for (let x = 2; x < W - 2; x++) { const hh = 10 + Math.round(Math.abs(Math.sin(x * 0.4)) * 6); p(x, H - hh - 2, 1, hh, x % 3 ? "#e6f6ff" : "#c8ecff"); }
  p(4, H - 4, W - 8, 4, "#f4fbff");
  // сніг на краю скелі
  p(4, 0, W - 8, 3, "#f4f8ff");
  return outlineCanvas(c);
}

export function liftChair(occ) { return cached("liftchair" + (occ ? 1 : 0), () => liftChairSprite(occ)); }

// ---------- реестр объектов ----------
const spriteCache = new Map();
function cached(key, fn) {
  let s = spriteCache.get(key);
  if (!s) { s = fn(); spriteCache.set(key, s); }
  return s;
}

// fp — размер подножия в тайлах; spr(o) -> canvas; ox/oy — смещение спрайта от подножия
export const OBJ = {
  pine: { fp: [1, 1], spr: (o) => cached("pine" + o.v + "_" + (o.seed % 6), () => pineSprite(o.v, o.seed % 6 + 1)) },
  bush: { fp: [1, 1], spr: (o) => cached("bush" + (o.seed % 5), () => bushSprite(o.seed % 5 + 3)) },
  rock: { fp: [1, 1], spr: (o) => cached("rock" + (o.seed % 4), () => rockSprite(o.seed % 4 + 9, false)) },
  boulder: { fp: [2, 1], spr: (o) => cached("boulder" + (o.seed % 3), () => rockSprite(o.seed % 3 + 19, true)) },
  building: { fp: null, spr: (o) => cached("bld" + o.key + "|" + o.wall + "|" + (o.roof || ""), () => buildingSprite(o)) },
  lamp: { fp: [1, 1], spr: () => cached("lamp", lampSprite), light: (o) => [{ x: o.px + 8, y: o.py - 18, r: 52, c: "255,196,118", night: true }] },
  bench: { fp: [2, 1], spr: (o) => (o.face === "up" ? cached("benchUp", benchBackSprite) : cached("bench", () => benchSprite(0))), sit: true },
  igloo: { fp: [3, 2], spr: () => cached("igloo", iglooSprite), light: (o) => [{ x: o.px + 24, y: o.py + 22, r: 30, c: "255,184,96", night: true }] },
  photoframe: { fp: [2, 1], spr: () => cached("photoframe", photoFrameSprite) },
  skirack: { fp: [2, 1], spr: () => cached("skirack", skiRackSprite) },
  sledrack: { fp: [2, 1], spr: () => cached("sledrack", sledRackSprite) },
  liftstation: { fp: [3, 2], spr: () => cached("liftstation", liftStationSprite), light: (o) => [{ x: o.px + 32, y: o.py + 6, r: 50, c: "255,214,140", night: true }] },
  mailbox: { fp: [1, 1], spr: () => cached("mailbox", mailboxSprite) },
  birch: { fp: [1, 1], spr: (o) => cached("birch" + (o.v || 0), () => birchSprite(o.v || 0)) },
  stump: { fp: [1, 1], spr: () => cached("stump", stumpSprite) },
  logseat: { fp: [2, 1], spr: () => cached("logseat", logSprite), sit: true },
  lanternpost: { fp: [1, 1], spr: () => cached("lanternpost", lanternPostSprite), light: (o) => [{ x: o.px + 11, y: o.py - 10, r: 46, c: "255,200,110", night: true }] },
  railh: { fp: [1, 1], spr: () => cached("railh", () => railSprite(false)) },
  railv: { fp: [1, 1], spr: () => cached("railv", () => railSprite(true)) },
  carousel: { fp: [5, 3], spr: () => cached("carousel", carouselSprite), light: (o) => [{ x: o.px + 40, y: o.py + 8, r: 60, c: "255,214,140", night: true }] },
  ferris: { fp: [12, 2], nosolid: true, spr: () => cached("ferris", ferrisSprite), light: (o) => [{ x: o.sx + FERRIS.hx, y: o.sy + FERRIS.hy, r: 110, c: "255,170,220", night: true }, { x: o.sx + FERRIS.hx, y: o.sy + FERRIS.h - 16, r: 60, c: "255,214,140", night: true }] },
  iceslide: { fp: [9, 2], nosolid: true, spr: () => cached("iceslide", iceSlideSprite), light: (o) => [{ x: o.px + 16, y: o.py - 30, r: 40, c: "170,220,255", night: true }] },
  stagefloor: { fp: [STAGE.w, 5], flat: true, nosolid: true, spr: () => cached("stagefloor", stageFloorSprite) },
  stageback: { fp: [STAGE.w, 1], spr: () => cached("stageback", stageBackSprite), light: (o) => [{ x: o.px + STAGE.w * 8, y: o.py - 20, r: 90, c: "160,140,255", night: true }] },
  stagetruss: { fp: [STAGE.w + 2, 1], nosolid: true, spr: () => cached("stagetruss", stageTrussSprite), light: (o) => [0, 1, 2, 3].map((i) => ({ x: o.px + 40 + i * Math.round((STAGE.w * 16 - 48) / 3), y: o.py - 30, r: 50, c: ["255,120,160", "255,220,140", "140,200,255"][i % 3], night: true })) },
  carngate: { fp: [6, 1], nosolid: true, spr: () => cached("carngate", carnGateSprite), light: (o) => [{ x: o.px + 48, y: o.py - 30, r: 60, c: "255,190,220", night: true }] },
  questboard: { fp: [2, 1], spr: () => cached("questboard", questBoardSprite) },
  rinkmarks: { fp: [RINK.w, RINK.h], flat: true, nosolid: true, spr: () => cached("rinkmarks", rinkMarksSprite) },
  hgoal: { fp: [1, 2], spr: (o) => cached("hgoal" + (o.v || 0), () => hockeyGoalSprite(!!o.v)) },
  hscore: { fp: [4, 1], nosolid: true, spr: () => cached("hscore", hockeyScoreSprite), light: (o) => [{ x: o.px + 32, y: o.py - 30, r: 40, c: "255,220,140", night: true }] },
  stickrack: { fp: [2, 1], spr: () => cached("stickrack", stickRackSprite) },
  ctarget: { fp: [1, 1], spr: () => cached("ctarget", targetSprite) },
  clantern: { fp: [1, 1], spr: () => cached("clantern", carnLanternSprite) },
  tir: { fp: [6, 1], spr: () => cached("tir", tirSprite) },
  tseat: { fp: [1, 1], sit: true, spr: (o) => cached("tseat" + o.face + (o.v || 0), () => trainSeatSprite(o.face, !!o.v)) },
  ttable: { fp: [1, 2], spr: () => cached("ttable", trainTableSprite) },
  tpanel: { fp: [1, 1], spr: (o) => cached("tpanel" + (o.v || 0), () => trainPanelSprite(o.v || 0)) },
  tdoor: { fp: [1, 1], nosolid: true, spr: () => cached("tdoor", trainDoorSprite) },
  ttitan: { fp: [1, 1], spr: () => cached("ttitan", titanSprite) },
  tcontrol: { fp: [1, 4], spr: () => cached("tcontrol", trainControlSprite) },
  frozenfall: { fp: [4, 1], spr: (o) => cached("frozenfall" + o.hgt, () => frozenFallSprite(o.hgt)), nosolid: true },
  trailsign: { fp: [2, 1], spr: () => cached("trailsign", trailSignSprite) },
  waterfall: { fp: [4, 2], spr: () => cached("waterfall", waterfallSprite) },
  feeder: { fp: [2, 1], spr: () => cached("feeder", feederSprite) },
  cave: { fp: [3, 2], spr: () => cached("cave", caveSprite) },
  liftpost: { fp: [1, 1], spr: () => cached("liftpost", liftPostSprite), nosolid: true },
  pole: { fp: [1, 1], spr: (o) => cached("pole" + (o.v || 0), () => poleSprite(o.v || 0)), nosolid: true },
  gazebo: { fp: [3, 2], spr: () => cached("gazebo", gazeboSprite), light: (o) => [{ x: o.px + 24, y: o.py - 10, r: 54, c: "255,214,150", night: true }] },
  heater: { fp: [1, 1], spr: () => cached("heater", heaterSprite), light: (o) => [{ x: o.px + 8, y: o.py - 12, r: 40, c: "255,150,70", flicker: true }], warm: true },
  fence: { fp: [1, 1], spr: () => cached("fenceH", () => fenceSprite(false)) },
  fencev: { fp: [1, 1], spr: () => cached("fenceV", () => fenceSprite(true)) },
  board: { fp: [1, 1], spr: () => cached("boardH", () => boardSprite(false)) },
  boardv: { fp: [1, 1], spr: () => cached("boardV", () => boardSprite(true)) },
  xtree: { fp: [3, 2], spr: () => cached("xtree", xtreeSprite) },
  snowman: { fp: [1, 1], spr: (o) => cached("snowman" + (o.seed % 3), () => snowmanSprite(o.seed % 3)) },
  stall: { fp: [3, 2], spr: (o) => cached("stall" + (o.seed % 4), () => stallSprite(o.seed % 4)), light: (o) => [{ x: o.px + 25, y: o.py - 6, r: 30, c: "255,200,120", night: true }] },
  station: { fp: [6, 3], spr: () => cached("station", stationSprite), light: (o) => [{ x: o.px + 30, y: o.py + 10, r: 60, c: "200,230,255", night: true }, { x: o.px + 70, y: o.py + 10, r: 60, c: "200,230,255", night: true }] },
  kota: { fp: [3, 2], spr: (o) => cached("kota" + (o.seed % 3), () => kotaSprite(o.seed % 3)), light: (o) => [{ x: o.px + 24, y: o.py + 14, r: 26, c: "255,170,80", night: true }], smoke: (o) => [o.px + 24, o.py - 28] },
  campfire: { fp: [1, 1], spr: () => cached("campfire", campfireSprite), light: (o) => [{ x: o.px + 8, y: o.py + 4, r: 70, c: "255,150,60", flicker: true }], fire: true, warm: true },
  telescope: { fp: [1, 1], spr: () => cached("telescope", telescopeSprite) },
  woodpile: { fp: [2, 1], spr: () => cached("woodpile", woodpileSprite) },
  sleigh: { fp: [2, 1], spr: () => cached("sleigh", sleighSprite) },
  kennel: { fp: [2, 1], spr: () => cached("kennel", kennelSprite) },
  sign: { fp: [1, 1], spr: () => cached("sign", signSprite) },
  icehole: { fp: [1, 1], spr: () => cached("icehole", iceholeSprite), flat: true, nosolid: true },
  pillar: { fp: [1, 1], spr: () => cached("pillar", trackPillarSprite), nosolid: true },
  counter: { fp: null, spr: (o) => cached("counter" + o.w + "_" + (o.v || 0), () => counterSprite(o.w, o.v || 0)) },
  shelfI: { fp: [2, 1], spr: (o) => cached("shelfI" + (o.v || ""), () => shelfSprite(o.v, 5)) },
  menuboard: { fp: [1, 1], spr: () => cached("menuboard", menuBoardSprite), nosolid: true, flat: true },
};
for (const id of Object.keys(FURN)) {
  const f = FURN[id];
  OBJ["f_" + id] = {
    fp: [f.w, f.h],
    furn: id,
    flat: !!f.flat,
    nosolid: !!f.flat,
    sit: id === "chair" || id === "sofa" || id === "armchair" || id === "pouf",
    sleep: id === "bed",
    spr: (o) => cached("f_" + id + "_" + (o.v || 0) + "_" + (o.r ?? "n"), () => furnRotSprite(id, o.v || 0, o.r)),
    light: f.light
      ? (o) => [{ x: o.px + (o.fw || f.w) * 8, y: o.py + ((o.fh || f.h) - 1) * 8 + (id === "lamp" ? -10 : id === "nightstand" ? -8 : id === "fireplace" ? 6 : 0), r: id === "fireplace" ? 64 : id === "aquarium" ? 40 : 44, c: id === "fireplace" ? "255,150,60" : id === "xtree" ? "255,220,160" : id === "aquarium" ? "120,200,255" : "255,214,140", flicker: id === "fireplace" }]
      : null,
    fire: id === "fireplace",
    warm: id === "fireplace",
  };
}
export function furnIcon(id, v = 0, r) {
  const f = FURN[id];
  return OBJ["f_" + id].spr({ v, w: f.w, r });
}

export function objSprite(o) {
  const def = OBJ[o.type];
  return def.spr(o);
}

// ---------- карта ----------
export class MapBuilder {
  constructor(id, w, h, base = T.SNOW) {
    this.id = id;
    this.w = w; this.h = h;
    this.tiles = new Uint8Array(w * h).fill(base);
    this.occ = new Uint8Array(w * h);
    this.objects = [];
    this.interacts = [];
    this.labels = [];
    this.decals = [];
    this.seed = 1;
  }
  inb(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.inb(x, y) ? this.tiles[y * this.w + x] : T.ROCK; }
  set(x, y, t) { if (this.inb(x, y)) this.tiles[y * this.w + x] = t; }
  rect(x, y, w, h, t) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, t); }
  ellipse(cx, cy, rx, ry, t) {
    for (let j = Math.floor(cy - ry); j <= cy + ry; j++) for (let i = Math.floor(cx - rx); i <= cx + rx; i++) {
      if (((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cy) / ry) ** 2 <= 1) this.set(i, j, t);
    }
  }
  path(points, wdt, t) {
    for (let k = 0; k < points.length - 1; k++) {
      const [x0, y0] = points[k], [x1, y1] = points[k + 1];
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s = 0; s <= n; s++) {
        const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n);
        this.rect(x - Math.floor(wdt / 2), y - Math.floor(wdt / 2), wdt, wdt, t);
      }
    }
  }
  isFree(x, y, w, h) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (!this.inb(i, j) || this.occ[j * this.w + i]) return false;
    }
    return true;
  }
  mark(x, y, w, h, v = 1) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.inb(i, j)) this.occ[j * this.w + i] = v; }
  reserve(x, y, w, h) { this.mark(x, y, w, h, 2); }

  add(type, x, y, props = {}) {
    const def = OBJ[type];
    const o = { type, x, y, seed: this.seed++, ...props };
    const fp = def.furn ? furnDims(def.furn, o.r) : def.fp || [o.w || 1, o.h || 1];
    o.fw = fp[0]; o.fh = fp[1];
    o.px = x * TILE; o.py = y * TILE;
    this.objects.push(o);
    if (!def.flat || !def.nosolid) this.mark(x, y, o.fw, o.fh, def.nosolid ? 2 : 1);
    return o;
  }

  building(kind, x, y, w, props = {}) {
    const o = this.add("building", x, y, { kind, w, h: 3, key: `${this.id}_${x}_${y}`, ...props });
    const dx = x + Math.floor(w / 2);
    o.door = { tx: dx, ty: y + 3 };
    this.reserve(dx, y + 3, 1, 1);
    return o;
  }

  scatter(type, n, x0, y0, x1, y1, cond, props = () => ({})) {
    const r = rng(this.seed * 31 + n);
    let placed = 0, tries = 0;
    while (placed < n && tries < n * 30) {
      tries++;
      const x = Math.floor(x0 + r() * (x1 - x0)), y = Math.floor(y0 + r() * (y1 - y0));
      if (!this.isFree(x, y, 1, 1)) continue;
      if (cond && !cond(this.get(x, y), x, y)) continue;
      this.add(type, x, y, props(r));
      placed++;
    }
  }

  interact(tx, ty, kind, label, data = {}, r = 14) {
    this.interacts.push({ x: tx * TILE + 8, y: ty * TILE + 8, tx, ty, kind, label, r, ...data });
  }
  label(tx, ty, text) { this.labels.push({ x: tx * TILE, y: ty * TILE, text }); }

  build(extra = {}) {
    const solid = new Uint8Array(this.w * this.h);
    for (let i = 0; i < solid.length; i++) solid[i] = SOLID_TILES.has(this.tiles[i]) || this.occ[i] === 1 ? 1 : 0;
    const map = {
      id: this.id, w: this.w, h: this.h, tiles: this.tiles, solid, objects: this.objects,
      interacts: this.interacts, labels: this.labels, decals: this.decals, ...extra,
    };
    for (const o of map.objects) prepareObject(o);
    map.ground = renderGround(map);
    return map;
  }
}

export function makeObject(type, x, y, props = {}) {
  const def = OBJ[type];
  const o = { type, x, y, seed: x * 7 + y * 13, ...props };
  const fp = def.furn ? furnDims(def.furn, o.r) : def.fp || [o.w || 1, o.h || 1];
  o.fw = fp[0]; o.fh = fp[1];
  o.px = x * TILE; o.py = y * TILE;
  return prepareObject(o);
}

export function prepareObject(o) {
  const def = OBJ[o.type];
  o.sprite = def.spr(o);
  const sw = o.sprite.width, sh = o.sprite.height;
  const fpw = o.fw * TILE, fph = o.fh * TILE;
  if (o.type === "building") {
    o.sx = o.px - 4; o.sy = o.py + fph - sh;
  } else if (def.flat) {
    o.sx = o.px + Math.round((fpw - sw) / 2); o.sy = o.py + Math.round((fph - sh) / 2);
  } else {
    o.sx = o.px + Math.round((fpw - sw) / 2); o.sy = o.py + fph - sh + (o.type === "pine" || o.type === "lamp" || o.type === "snowman" || o.type === "telescope" || o.type === "sign" ? 2 : 0);
    if (o.type === "counter") o.sy = o.py + fph - sh + 6;
    if (o.type === "menuboard") { o.sx = o.px; o.sy = o.py - 2; }
  }
  o.sortY = def.flat ? -1e9 : o.py + fph;
  if (o.type === "pillar") o.sortY = o.py + fph;
  o.lights = def.light ? def.light(o) : [];
  if (o.type === "building") {
    o.lights = (o._windows || []).map(([wx, wy, ww, wh]) => ({ x: o.sx + wx + ww / 2, y: o.sy + wy + wh / 2 + 6, r: 34, c: "255,200,120", night: true }));
    for (const [lx, ly] of o._lanterns || []) o.lights.push({ x: o.sx + lx, y: o.sy + ly, r: 30, c: "255,214,130", night: true });
    if (o._chimney) o.smoke = [o.sx + o._chimney[0], o.sy + o._chimney[1]];
  }
  if (def.smoke) o.smoke = def.smoke(o);
  if (o.type === "xtree") o.lights = (o.sprite._lights || []).map(([lx, ly], i) => ({ x: o.sx + lx, y: o.sy + ly, r: 10, c: ["255,80,80", "255,220,90", "90,160,255", "255,120,220"][i % 4], blink: i }));
  return o;
}

// ---------- пре-рендер земли ----------
export function renderGround(map) {
  const [c, ctx] = makeCanvas(map.w * TILE, map.h * TILE);
  const p = P(ctx);
  const get = (x, y) => (x < 0 || y < 0 || x >= map.w || y >= map.h ? -1 : map.tiles[y * map.w + x]);
  const wallC = map.wallColor || "#c9a27a";
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      const t = get(x, y);
      const X = x * TILE, Y = y * TILE;
      const h = (i) => hash2(x, y, i);
      switch (t) {
        case T.SNOW:
        case T.DEEP: {
          p(X, Y, 16, 16, t === T.DEEP ? "#dde8f5" : "#eaf1fa");
          for (let i = 0; i < 6; i++) p(X + Math.floor(h(i) * 15), Y + Math.floor(h(i + 9) * 15), 2, 1, "#d6e2f0");
          for (let i = 0; i < 3; i++) p(X + Math.floor(h(i + 20) * 16), Y + Math.floor(h(i + 30) * 16), 1, 1, "#ffffff");
          if (h(50) < 0.08) p(X + Math.floor(h(51) * 14), Y + Math.floor(h(52) * 14), 1, 1, "#bfe3ff");
          if (h(53) < 0.15) { const sx = X + Math.floor(h(54) * 10), sy = Y + Math.floor(h(55) * 12); p(sx, sy, 6, 2, "#f6faff"); p(sx + 1, sy + 2, 5, 1, "#d6e2f0"); }
          break;
        }
        case T.PATH: {
          p(X, Y, 16, 16, "#cfd8e4");
          for (let i = 0; i < 8; i++) p(X + Math.floor(h(i) * 15), Y + Math.floor(h(i + 9) * 15), 2, 1, "#b9c4d3");
          for (let i = 0; i < 3; i++) p(X + Math.floor(h(i + 40) * 15), Y + Math.floor(h(i + 41) * 15), 1, 1, "#a8917a");
          break;
        }
        case T.PLAZA: {
          p(X, Y, 16, 16, "#c2cad6");
          for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
            const off = j % 2 ? 2 : 0;
            const col = h(i + j * 4) < 0.5 ? "#9aa4b4" : "#a9b2c1";
            p(X + i * 4 + off, Y + j * 4, 3, 3, col);
            p(X + i * 4 + off, Y + j * 4, 3, 1, "#b8c0cd");
          }
          if (h(60) < 0.4) p(X + Math.floor(h(61) * 12), Y + Math.floor(h(62) * 12), 4, 2, "#eef4fb");
          break;
        }
        case T.ICE: {
          p(X, Y, 16, 16, "#a9d9f2");
          for (let i = 0; i < 3; i++) {
            const sx = Math.floor(h(i) * 16), sy = Math.floor(h(i + 5) * 16);
            for (let k = 0; k < 5; k++) p(X + ((sx + k) % 16), Y + ((sy + k) % 16), 1, 1, "#d2efff");
          }
          if (h(70) < 0.2) p(X + Math.floor(h(71) * 12), Y + Math.floor(h(72) * 14), 4, 1, "#8cc4e4");
          if (h(73) < 0.3) p(X + Math.floor(h(74) * 15), Y + Math.floor(h(75) * 15), 1, 1, "#ffffff");
          if (map.forest) {
            // засніжені береги річки
            const bank = (dx, dy) => { const t2 = get(x + dx, y + dy); return t2 !== T.ICE && t2 !== T.WOOD && t2 !== -1; };
            if (bank(0, -1)) { p(X, Y, 16, 3, "#f4f8ff"); p(X, Y + 3, 16, 1, "#7fb6d6"); }
            if (bank(0, 1)) { p(X, Y + 14, 16, 2, "#e6eef8"); }
            if (bank(-1, 0)) { p(X, Y, 2, 16, "#f4f8ff"); p(X + 2, Y, 1, 16, "#8cc4e4"); }
            if (bank(1, 0)) { p(X + 14, Y, 2, 16, "#f4f8ff"); p(X + 13, Y, 1, 16, "#8cc4e4"); }
          }
          break;
        }
        case T.ROCK: {
          p(X, Y, 16, 16, "#6b7486");
          for (let i = 0; i < 5; i++) p(X + Math.floor(h(i) * 13), Y + Math.floor(h(i + 7) * 13), 3, 2, h(i + 3) < 0.5 ? "#5a6273" : "#7d8698");
          if (get(x, y - 1) !== T.ROCK && get(x, y - 1) !== T.SKY) { p(X, Y, 16, 5, "#f2f7ff"); p(X, Y + 5, 16, 1, "#c8d4e4"); for (let i = 0; i < 4; i++) p(X + Math.floor(h(i + 30) * 15), Y + 5, 2, 1 + Math.floor(h(i + 31) * 3), "#f2f7ff"); }
          if (get(x, y + 1) !== T.ROCK) {
            if (map.forest) {
              // прямовисна стіна скелі з бурульками
              p(X, Y + 6, 16, 10, "#565e70");
              for (let i = 0; i < 4; i++) p(X + Math.floor(h(i + 50) * 15), Y + 6, 1, 10, "#454c5c");
              p(X, Y + 6, 16, 1, "#7d8698");
              for (let i = 0; i < 3; i++) { const ix = X + Math.floor(h(i + 60) * 14); p(ix, Y + 14, 1, 2 + Math.floor(h(i + 61) * 3), "#cdeaff"); }
            } else p(X, Y + 13, 16, 3, "#4a5262");
          }
          if (h(80) < 0.25) p(X + Math.floor(h(81) * 10), Y + 6 + Math.floor(h(82) * 6), 5, 2, "#f2f7ff");
          break;
        }
        case T.STAIRS: {
          p(X, Y, 16, 16, "#9aa3b0");
          for (let j = 0; j < 16; j += 4) { p(X, Y + j, 16, 3, "#b8c0cc"); p(X, Y + j + 3, 16, 1, "#6b7486"); p(X + 2 + Math.floor(h(j) * 10), Y + j, 4, 1, "#ffffff"); }
          break;
        }
        case T.TRAIL: {
          // утоптана лісова стежка зі слідами
          p(X, Y, 16, 16, "#d3dce9");
          for (let i = 0; i < 5; i++) p(X + Math.floor(h(i) * 15), Y + Math.floor(h(i + 9) * 15), 2, 1, "#c3cfe0");
          if (h(40) < 0.55) { const fx = X + 4 + Math.floor(h(41) * 6), fy = Y + 3 + Math.floor(h(42) * 8); p(fx, fy, 2, 3, "#aebdd3"); p(fx + 4, fy + 2, 2, 3, "#aebdd3"); }
          const edge = (dx, dy) => { const t2 = get(x + dx, y + dy); return t2 !== T.TRAIL && t2 !== -1; };
          if (edge(-1, 0)) p(X, Y, 1, 16, "#e8eff8"); if (edge(1, 0)) p(X + 15, Y, 1, 16, "#e8eff8");
          if (edge(0, -1)) p(X, Y, 16, 1, "#e8eff8"); if (edge(0, 1)) p(X, Y + 15, 16, 1, "#e8eff8");
          if (h(43) < 0.08) p(X + Math.floor(h(44) * 13), Y + Math.floor(h(45) * 13), 3, 2, "#8a6a4a");
          break;
        }
        case T.RAIL: {
          // залізниця: щебінь, шпали, дві рейки (колія займає два ряди)
          const top = get(x, y - 1) !== T.RAIL;
          p(X, Y, 16, 16, "#8a8478");
          for (let i = 0; i < 6; i++) p(X + Math.floor(h(10 + i) * 15), Y + Math.floor(h(20 + i) * 15), 1, 1, h(30 + i) < 0.5 ? "#a39d90" : "#6e695f");
          for (let sx = (x * 16) % 6 === 0 ? 0 : 6 - ((x * 16) % 6); sx < 16; sx += 6) p(X + sx, Y, 3, 16, "#5a3e2a");
          const ry = top ? 9 : 5;
          p(X, Y + ry, 16, 2, "#c8ced8"); p(X, Y + ry + 2, 16, 1, "#5a5f6a"); p(X, Y + ry, 16, 1, "#eef2f8");
          if (top) { p(X, Y, 16, 1, "#6e695f"); }
          if (get(x, y + 1) !== T.RAIL) p(X, Y + 15, 16, 1, "#6e695f");
          break;
        }
        case T.TFLOOR: {
          // підлога вагона: сірий лінолеум зі швами
          p(X, Y, 16, 16, "#8b93a1");
          for (let i = 0; i < 5; i++) p(X + Math.floor(h(40 + i) * 15), Y + Math.floor(h(50 + i) * 15), 1, 1, h(60 + i) < 0.5 ? "#99a1ae" : "#7d8593");
          if (x % 2 === 0) p(X, Y, 1, 16, "#7f8795");
          if (get(x, y - 1) === T.WALL) p(X, Y, 16, 2, "#5d6472");
          break;
        }
        case T.TCAB: {
          // підлога кабіни: рифлений темний метал
          p(X, Y, 16, 16, "#4a4f5c");
          for (let j = 0; j < 16; j += 4) for (let i = (j / 4) % 2 ? 2 : 0; i < 16; i += 4) p(X + i, Y + j, 2, 1, "#5d6370");
          break;
        }
        case T.TCARPET: {
          // доріжка в проході: синя з жовтими краями
          p(X, Y, 16, 16, "#2b3f7a");
          p(X, Y + 1, 16, 1, "#f0c544"); p(X, Y + 14, 16, 1, "#f0c544");
          p(X, Y, 16, 1, "#1c2a55"); p(X, Y + 15, 16, 1, "#1c2a55");
          if (x % 2 === 0) { p(X + 7, Y + 6, 2, 4, "#3d55a0"); p(X + 6, Y + 7, 4, 2, "#3d55a0"); }
          break;
        }
        case T.PLATFORM: {
          // перон: світла плитка, край — жовта смуга безпеки
          p(X, Y, 16, 16, "#c9cdd6");
          p(X, Y, 16, 1, "#dde1e8"); p(X, Y, 1, 16, "#b6bac4");
          if ((x + y) % 2 === 0) p(X + 1, Y + 1, 15, 15, "#d2d6de");
          if (get(x, y + 1) === T.RAIL) { p(X, Y + 11, 16, 3, "#f0c544"); p(X, Y + 14, 16, 2, "#7a7e88"); for (let i = 0; i < 16; i += 4) p(X + i, Y + 11, 2, 3, "#e0b030"); }
          break;
        }
        case T.PISTE: {
          // укатана лижна траса «вельвет»
          p(X, Y, 16, 16, "#f2f7fd");
          for (let i = 0; i < 16; i += 2) p(X + i, Y, 1, 16, (x + i) % 4 === 0 ? "#e2ebf7" : "#eaf1fa");
          if (h(3) < 0.25) p(X + Math.floor(h(4) * 14), Y + Math.floor(h(5) * 14), 2, 1, "#ffffff");
          const side = (dx) => { const t2 = get(x + dx, y); return t2 !== T.PISTE && t2 !== -1; };
          if (side(-1)) { p(X, Y, 2, 16, "#d6e2f0"); }
          if (side(1)) { p(X + 14, Y, 2, 16, "#d6e2f0"); }
          break;
        }
        case T.WOOD: {
          const dark = map.interior ? "#8a5a3b" : "#8a6448";
          p(X, Y, 16, 16, dark);
          for (let j = 0; j < 16; j += 4) {
            p(X, Y + j, 16, 1, map.interior ? "#74492f" : "#6e4f38");
            const seam = Math.floor(h(j) * 16);
            p(X + seam, Y + j, 1, 4, map.interior ? "#6a4229" : "#6e4f38");
            p(X + Math.floor(h(j + 1) * 14), Y + j + 2, 2, 1, map.interior ? "#9a6a48" : "#9a7458");
          }
          if (!map.interior && h(90) < 0.4) p(X + Math.floor(h(91) * 10), Y + Math.floor(h(92) * 12), 6, 2, "#f2f7ff");
          break;
        }
        case T.CHECKER: {
          for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) p(X + i * 8, Y + j * 8, 8, 8, (i + j + x + y) % 2 ? "#f2ead8" : "#3a4a5a");
          break;
        }
        case T.HIDE: {
          p(X, Y, 16, 16, "#6e5a44");
          for (let i = 0; i < 6; i++) p(X + Math.floor(h(i) * 14), Y + Math.floor(h(i + 7) * 14), 3, 1, "#7d684f");
          break;
        }
        case T.DOOR: {
          p(X, Y, 16, 16, map.floorBase || "#8a5a3b");
          p(X + 1, Y + 2, 14, 12, "#a33a2f"); p(X + 2, Y + 3, 12, 10, "#c0503f");
          for (let i = 0; i < 6; i++) p(X + 3 + i * 2, Y + 5, 1, 6, "#a33a2f");
          break;
        }
        case T.WALL: {
          p(X, Y, 16, 16, wallC);
          const above = get(x, y - 1);
          if (above !== T.WALL) { p(X, Y, 16, 4, "#3b2c25"); p(X, Y + 4, 16, 1, "#5a4436"); }
          for (let i = 0; i < 16; i += 4) p(X + i + (map.wallPattern ? 2 : 0), Y + 6, 1, 1, shade(wallC, -0.12));
          for (let i = 0; i < 16; i += 4) p(X + i, Y + 11, 1, 1, shade(wallC, -0.12));
          if (get(x, y + 1) !== T.WALL && get(x, y + 1) !== T.BORDER) { p(X, Y + 10, 16, 6, "#7a4e33"); p(X, Y + 10, 16, 1, "#a87446"); p(X, Y + 15, 16, 1, "#4a2e1e"); }
          break;
        }
        case T.BORDER: {
          p(X, Y, 16, 16, "#2a1f1a");
          p(X, Y, 16, 1, "#3b2c25");
          break;
        }
        case T.SKY: break;
        default: p(X, Y, 16, 16, "#ff00ff");
      }
      // мягкие края снега на дорожках/льду
      if (t === T.PATH || t === T.PLAZA || t === T.ICE || t === T.STAIRS) {
        const snowy = (tt) => tt === T.SNOW || tt === T.DEEP;
        if (snowy(get(x, y - 1))) for (let i = 0; i < 16; i += 2) p(X + i, Y, 2, 1 + Math.floor(h(i + 100) * 3), "#eaf1fa");
        if (snowy(get(x, y + 1))) for (let i = 0; i < 16; i += 2) { const d = 1 + Math.floor(h(i + 120) * 2); p(X + i, Y + 16 - d, 2, d, "#eaf1fa"); }
        if (snowy(get(x - 1, y))) for (let i = 0; i < 16; i += 2) p(X, Y + i, 1 + Math.floor(h(i + 140) * 3), 2, "#eaf1fa");
        if (snowy(get(x + 1, y))) for (let i = 0; i < 16; i += 2) { const d = 1 + Math.floor(h(i + 160) * 2); p(X + 16 - d, Y + i, d, 2, "#eaf1fa"); }
        if (t === T.ICE) {
          if (get(x, y - 1) !== T.ICE) p(X, Y, 16, 1, "#ffffff");
          if (get(x, y + 1) !== T.ICE) p(X, Y + 15, 16, 1, "#7fb4d8");
        }
      }
    }
  }
  // декали
  for (const d of map.decals || []) {
    if (d.type === "arctic") {
      for (let x = d.x0 * TILE; x < d.x1 * TILE; x += 8) p(x, d.y * TILE + 7, 5, 2, "#3d7fd9");
    }
    if (d.type === "shadow") shadowEllipse(ctx, d.x, d.y, d.rx, d.ry, d.a);
  }
  // тени под объектами
  for (const o of map.objects) {
    if (OBJ[o.type].flat) continue;
    const cx = o.px + (o.fw * TILE) / 2, cy = o.py + o.fh * TILE - 2;
    if (o.type === "pine") shadowEllipse(ctx, cx + 2, cy, 9 + o.v * 2, 3, 0.18);
    else if (o.type === "building") shadowEllipse(ctx, cx + 4, cy + 3, o.fw * 8 + 2, 4, 0.2);
    else if (o.type !== "pillar") shadowEllipse(ctx, cx + 1, cy, Math.max(4, o.fw * 6), 2, 0.15);
  }
  // плоские объекты пишем прямо в землю
  for (const o of map.objects) {
    if (!OBJ[o.type].flat || OBJ[o.type].furn) continue;
    ctx.drawImage(o.sprite, o.sx, o.sy);
  }
  return c;
}

export function isSolid(map, px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return true;
  return map.solid[ty * map.w + tx] === 1;
}
export function tileAt(map, px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return -1;
  return map.tiles[ty * map.w + tx];
}

export { mix };
