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

export function animalSprite(kind, frame, left) {
  const key = kind + frame + (left ? "L" : "R");
  let s = cache.get(key);
  if (s) return s;
  const base = kind === "reindeer" ? reindeer(frame) : husky(frame);
  if (!left) s = base;
  else {
    const [c, ctx] = makeCanvas(base.width, base.height);
    ctx.translate(base.width, 0); ctx.scale(-1, 1); ctx.drawImage(base, 0, 0);
    s = c;
  }
  cache.set(key, s);
  return s;
}
