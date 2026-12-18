// Пиксельные олени и хаски
import { makeCanvas } from "./util.js";
import { outlineCanvas } from "./world.js";

const cache = new Map();

function reindeer(frame) {
  const [c, ctx] = makeCanvas(28, 26);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const B = "#8a6a4a", BD = "#6e5238", BL = "#a8855e", W = "#efe8dc", A = "#c9a27a";
  const lo = frame ? 1 : 0;
  // ноги
  p(6, 17, 2, 7 - lo, BD); p(9, 17, 2, 7 - (1 - lo), B); p(16, 17, 2, 7 - (1 - lo), BD); p(19, 17, 2, 7 - lo, B);
  p(6, 23 - lo, 2, 1, "#2a1d14"); p(9, 23 - (1 - lo), 2, 1, "#2a1d14"); p(16, 23 - (1 - lo), 2, 1, "#2a1d14"); p(19, 23 - lo, 2, 1, "#2a1d14");
  // тело
  p(4, 10, 18, 8, B); p(5, 9, 15, 1, B); p(5, 10, 14, 2, BL); p(6, 16, 14, 2, "#c9b291");
  p(3, 10, 2, 3, W);
  // шея и голова
  p(18, 5, 4, 8, B); p(18, 10, 4, 4, W); p(19, 3, 6, 5, B); p(23, 5, 3, 3, BL); p(25, 5, 1, 2, "#2a1d14");
  p(21, 4, 1, 1, "#1b1414"); p(18, 3, 2, 2, BD);
  // рога
  p(19, 0, 1, 3, A); p(17, 0, 2, 1, A); p(21, 0, 1, 3, A); p(22, -0, 2, 1, A); p(16, 1, 1, 1, A); p(23, 1, 1, 1, A);
  return outlineCanvas(c);
}

function husky(frame) {
  const [c, ctx] = makeCanvas(22, 16);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const G = "#5e6778", GL = "#8f99aa", W = "#f2f2f2";
  const lo = frame ? 1 : 0;
  p(4, 10, 2, 5 - lo, G); p(7, 10, 2, 5 - (1 - lo), GL); p(13, 10, 2, 5 - (1 - lo), G); p(16, 10, 2, 5 - lo, GL);
  p(3, 6, 15, 5, G); p(4, 9, 13, 2, W); p(4, 6, 12, 1, GL);
  p(1, 3, 2, 4, G); p(0, 2, 2, 2, W);
  p(15, 2, 6, 6, G); p(16, 4, 5, 4, W); p(20, 5, 2, 2, "#222"); p(17, 4, 1, 1, "#3d7fd9");
  p(15, 0, 2, 2, G); p(18, 0, 2, 2, G);
  return outlineCanvas(c);
}

// заєць-біляк
function hare(frame) {
  const [c, ctx] = makeCanvas(16, 14);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const up = frame ? 1 : 0;
  p(2, 6 - up, 9, 6, "#f4f8ff"); p(10, 4 - up, 4, 5, "#f4f8ff"); p(11, 0 - up, 1, 5, "#f4f8ff"); p(13, 0 - up, 1, 5, "#e6eef8");
  p(11, 0 - up, 1, 1, "#2a2a30"); p(13, 0 - up, 1, 1, "#2a2a30"); p(12, 6 - up, 1, 1, "#2a2a30"); p(14, 7 - up, 1, 1, "#f2a0a0");
  p(1, 7 - up, 2, 2, "#ffffff"); p(3, 12 - up, 3, 2 - up, "#dfe8f4"); p(8, 12 - up, 3, 2 - up, "#dfe8f4");
  p(2, 11 - up, 9, 1, "#cfdbeb");
  return outlineCanvas(c);
}

// лисиця
function fox(frame) {
  const [c, ctx] = makeCanvas(22, 14);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const O = "#e0793a", D = "#b85a24", W = "#f4f0e8";
  const lo = frame ? 1 : 0;
  p(5, 9, 2, 5 - lo, D); p(8, 9, 2, 5 - (1 - lo), O); p(13, 9, 2, 5 - (1 - lo), D); p(15, 9, 2, 5 - lo, O);
  p(4, 5, 13, 5, O); p(5, 8, 11, 2, W);
  p(0, 4, 5, 3, O); p(0, 3, 3, 2, W);
  p(15, 2, 6, 5, O); p(17, 5, 4, 2, W); p(20, 4, 2, 1, "#222"); p(18, 3, 1, 1, "#222");
  p(15, 0, 2, 2, D); p(18, 0, 2, 2, D);
  return outlineCanvas(c);
}

// лисиця сидить (хвіст обвитий довкола лап)
function foxSit() {
  const [c, ctx] = makeCanvas(20, 18);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const O = "#e0793a", D = "#b85a24", W = "#f4f0e8";
  p(3, 9, 9, 7, O); p(4, 10, 7, 2, "#ec9358");
  p(0, 14, 12, 3, O); p(0, 14, 3, 3, W); p(3, 16, 9, 1, D);
  p(10, 7, 4, 9, O); p(11, 9, 3, 7, W); p(10, 15, 2, 2, "#3a2416"); p(13, 15, 2, 2, "#3a2416");
  p(10, 2, 7, 6, O); p(12, 5, 6, 3, W); p(17, 5, 2, 1, "#222"); p(14, 4, 1, 1, "#222");
  p(10, 0, 2, 3, D); p(15, 0, 2, 3, D); p(11, 1, 1, 1, "#3a2416"); p(16, 1, 1, 1, "#3a2416");
  return outlineCanvas(c);
}

// вівчарка: рудо-підпалий окрас із чорним «чепраком» і чорною мордою
function shepherd(frame) {
  const [c, ctx] = makeCanvas(24, 17);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const T = "#c08a4a", TL = "#d9a868", K = "#2a2420", KL = "#4a3e36";
  const lo = frame ? 1 : 0;
  p(5, 11, 2, 5 - lo, T); p(8, 11, 2, 5 - (1 - lo), TL); p(15, 11, 2, 5 - (1 - lo), T); p(18, 11, 2, 5 - lo, TL);
  p(5, 15 - lo, 2, 1, K); p(8, 15 - (1 - lo), 2, 1, K); p(15, 15 - (1 - lo), 2, 1, K); p(18, 15 - lo, 2, 1, K);
  p(4, 6, 16, 6, T); p(5, 10, 14, 2, TL);
  p(6, 5, 12, 4, K); p(7, 5, 10, 1, KL);           // чепрак
  p(0, 6, 5, 2, T); p(0, 7, 2, 3, K); p(1, 5, 3, 1, T); // пухнастий хвіст
  p(17, 2, 6, 6, T); p(20, 5, 4, 3, K); p(23, 5, 1, 1, "#111"); p(19, 4, 1, 1, "#222");
  p(17, 0, 2, 3, K); p(20, 0, 2, 3, K); p(18, 1, 1, 1, KL);
  return outlineCanvas(c);
}
function shepherdSit() {
  const [c, ctx] = makeCanvas(22, 20);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const T = "#c08a4a", TL = "#d9a868", K = "#2a2420";
  p(3, 11, 10, 7, T); p(4, 11, 8, 3, K);
  p(0, 16, 6, 2, T); p(0, 17, 3, 1, K);
  p(11, 8, 4, 10, T); p(12, 10, 3, 7, TL); p(11, 17, 2, 2, K); p(14, 17, 2, 2, K);
  p(11, 3, 7, 6, T); p(15, 6, 5, 3, K); p(19, 6, 1, 1, "#111"); p(14, 5, 1, 1, "#222");
  p(11, 0, 2, 4, K); p(15, 0, 2, 4, K);
  p(16, 9, 2, 2, "#e86a7a");
  return outlineCanvas(c);
}

// хаскі сидить
function huskySit() {
  const [c, ctx] = makeCanvas(22, 18);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const G = "#5e6778", GL = "#8f99aa", W = "#f2f2f2";
  p(4, 10, 9, 7, G); p(5, 11, 7, 3, GL); p(2, 15, 4, 2, G); p(0, 13, 3, 2, G); p(0, 12, 2, 1, W);
  p(11, 8, 4, 9, G); p(12, 9, 3, 7, W); p(11, 15, 2, 2, GL); p(14, 15, 2, 2, GL);
  p(12, 2, 7, 7, G); p(13, 4, 6, 5, W); p(18, 5, 2, 2, "#222"); p(14, 4, 1, 1, "#3d7fd9"); p(12, 0, 2, 3, G); p(16, 0, 2, 3, G);
  p(17, 8, 2, 2, "#e86a7a");
  return outlineCanvas(c);
}

export function animalSprite(kind, frame, left) {
  const key = kind + frame + (left ? "L" : "R");
  let s = cache.get(key);
  if (s) return s;
  const base = kind === "reindeer" ? reindeer(frame) : kind === "hare" ? hare(frame) : kind === "huskysit" ? huskySit()
    : kind === "fox" ? fox(frame) : kind === "foxsit" ? foxSit() : kind === "shepherd" ? shepherd(frame) : kind === "shepherdsit" ? shepherdSit() : husky(frame);
  if (!left) s = base;
  else {
    const [c, ctx] = makeCanvas(base.width, base.height);
    ctx.translate(base.width, 0); ctx.scale(-1, 1); ctx.drawImage(base, 0, 0);
    s = c;
  }
  cache.set(key, s);
  return s;
}
