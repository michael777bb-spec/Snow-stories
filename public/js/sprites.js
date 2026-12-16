// Процедурные пиксельные спрайты персонажей и иконки предметов
import { PAL, shade, makeCanvas, mix } from "./util.js";

export const CW = 22, CH = 30;      // размер холста спрайта
export const CAX = 11, CAY = 28;    // «якорь» — точка между ног на земле
const OX = 3, OY = 4;
const OUTLINE = [24, 22, 38, 255];

const cache = new Map();

function lookColors(look) {
  const cloth = (i, d) => PAL.cloth[i] ?? d;
  return {
    skin: PAL.skin[look.skin] ?? PAL.skin[1],
    hair: PAL.hair[look.hairColor] ?? PAL.hair[2],
    hat: cloth(look.hatColor, "#d63c3c"),
    coat: cloth(look.coatColor, "#3d7fd9"),
    scarf: look.scarf >= 0 ? cloth(look.scarf, null) : null,
    pants: cloth(look.pants, "#3a3d48"),
    boots: cloth(look.boots, "#7a4e33"),
  };
}

const AURORA_ROWS = ["#2fd6b5", "#36e0a0", "#4fe88a", "#5fd0c8", "#5aa8e8", "#7b7ee8", "#9a6fe0", "#b866d6", "#9a5cc8", "#7a52b8", "#5d46a0"];

function drawCharInto(ctx, look, dir, frame, sit, skate) {
  const c = lookColors(look);
  const bob = !sit && (frame === 1 || frame === 3) ? 1 : 0;
  const sy = sit ? 3 : 0;
  const p = (x, y, w, h, col) => { if (!col) return; ctx.fillStyle = col; ctx.fillRect(OX + x, OY + y + sy, w, h); };
  const u = (x, y, w, h, col) => p(x, y + bob, w, h, col);

  const coatD = shade(c.coat, -0.22), coatL = shade(c.coat, 0.18);
  const hairD = shade(c.hair, -0.25), hairL = shade(c.hair, 0.2);
  const hatD = shade(c.hat, -0.25), hatL = shade(c.hat, 0.25);
  const pantsD = shade(c.pants, -0.12);
  const bootsD = shade(c.boots, -0.3);
  const fur = "#ece4d2", furD = "#cfc3a8";
  const eye = "#2a1d1a";
  const mitt = c.scarf || hatD;
  const coatStyle = look.coat || "puffer";
  const isAurora = coatStyle === "aurora";

  // ----- ноги -----
  const leg = (x, lift, col, w = 4, toe = 0) => {
    if (sit) {
      p(x, 17, w, 2, col);
      p(x + toe, 19, w, 1, c.boots);
      return;
    }
    p(x, 17, w, 4 - lift, col);
    p(x + toe, 21 - lift, w, 2, c.boots);
    p(x + toe, 22 - lift, w, 1, bootsD);
    if (skate) p(x + toe, 23 - lift, w, 1, "#c8d4e6");
  };
  if (dir === 0 || dir === 3) {
    leg(4, frame === 1 ? 1 : 0, c.pants);
    leg(8, frame === 3 ? 1 : 0, pantsD);
  } else {
    if (frame === 1) { leg(5, 1, pantsD, 3); leg(8, 0, c.pants, 3, 1); }
    else if (frame === 3) { leg(8, 1, pantsD, 3, 1); leg(5, 0, c.pants, 3); }
    else { leg(6, 0, c.pants, 4, 1); p(7, 17, 1, 4, pantsD); }
  }

  // ----- тело -----
  const bx = dir === 0 || dir === 3 ? 3 : 5;
  const bw = dir === 0 || dir === 3 ? 10 : 6;
  const long = coatStyle === "coat" || coatStyle === "parka";
  const bh = long ? 10 : 9;
  if (isAurora) {
    for (let i = 0; i < bh; i++) u(bx, 9 + i, bw, 1, AURORA_ROWS[i]);
    u(bx + 2, 11, 1, 1, "#ffffff"); u(bx + bw - 3, 14, 1, 1, "#ffffff"); u(bx + 1, 16, 1, 1, "#e8f7ff");
  } else {
    u(bx, 9, bw, bh, c.coat);
  }
  const bodyD = isAurora ? "#4a3a90" : coatD;
  const bodyL = isAurora ? "#9ff5e0" : coatL;
  u(bx, 9, 1, bh, bodyD);
  u(bx + bw - 1, 9, 1, bh, bodyD);
  u(bx + 1, 9, 1, bh - 1, bodyL);
  if (coatStyle === "puffer" || isAurora) {
    u(bx + 1, 12, bw - 2, 1, bodyD);
    u(bx + 1, 15, bw - 2, 1, bodyD);
  }
  if (dir === 0) {
    if (coatStyle === "puffer" || coatStyle === "parka" || isAurora) u(7, 10, 2, bh - 1, shade(isAurora ? "#5aa8e8" : c.coat, -0.1));
    if (coatStyle === "puffer" || coatStyle === "parka" || isAurora) u(7, 10, 1, bh - 1, bodyL);
    if (coatStyle === "coat") { u(6, 11, 1, 1, "#2a2a2a"); u(6, 14, 1, 1, "#2a2a2a"); u(9, 11, 1, 1, "#2a2a2a"); u(9, 14, 1, 1, "#2a2a2a"); u(3, 15, 10, 1, coatD); }
    if (coatStyle === "parka") { u(4, 14, 2, 2, coatD); u(10, 14, 2, 2, coatD); }
  }
  if (coatStyle === "sweater") {
    u(bx + 1, 12, bw - 2, 2, "#f2f2f2");
    for (let i = bx + 1; i < bx + bw - 1; i += 2) u(i, 12 + (i % 4 === 0 ? 0 : 1), 1, 1, coatD);
    u(bx + 1, 16, bw - 2, 1, coatD);
  }
  if (coatStyle === "parka") u(bx, 9, bw, 1, fur);

  // ----- руки -----
  const sw = sit ? 0 : frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const armC = isAurora ? "#5aa8e8" : coatD;
  if (dir === 0 || dir === 3) {
    u(1, 10 + Math.max(0, sw), 2, 6, armC);
    u(1, 16 + Math.max(0, sw), 2, 1, mitt);
    u(13, 10 + Math.max(0, -sw), 2, 6, armC);
    u(13, 16 + Math.max(0, -sw), 2, 1, mitt);
    u(1, 10 + Math.max(0, sw), 1, 6, shade(armC, -0.15));
    u(14, 10 + Math.max(0, -sw), 1, 6, shade(armC, -0.15));
  }

  // ----- шарф -----
  if (c.scarf) {
    const scD = shade(c.scarf, -0.25);
    if (dir === 0) { u(4, 9, 8, 2, c.scarf); u(4, 10, 8, 1, scD); u(9, 11, 2, 4, c.scarf); u(9, 15, 2, 1, shade(c.scarf, 0.3)); u(10, 11, 1, 4, scD); }
    else if (dir === 3) { u(4, 9, 8, 2, c.scarf); u(4, 10, 8, 1, scD); u(5, 11, 2, 3, c.scarf); }
    else { u(5, 9, 6, 2, c.scarf); u(5, 10, 6, 1, scD); u(4 - (frame % 2), 10, 2, 4, c.scarf); u(4 - (frame % 2), 13, 2, 1, scD); }
  } else if (dir !== 3) {
    u(dir === 0 ? 5 : 6, 9, dir === 0 ? 6 : 4, 1, shade(c.skin, -0.1));
  }

  // ----- голова -----
  const hairStyle = look.hair | 0;
  if (dir === 0 || dir === 3) {
    u(4, 2, 8, 7, c.skin);
    u(4, 8, 8, 1, shade(c.skin, -0.12));
  } else {
    u(5, 2, 7, 7, c.skin);
    u(5, 8, 7, 1, shade(c.skin, -0.12));
    u(12, 5, 1, 2, c.skin); // нос
  }

  if (dir === 0) {
    u(6, 5, 1, 2, eye); u(9, 5, 1, 2, eye);
    u(6, 5, 1, 1, "#4a3a3a");
    u(5, 7, 1, 1, "#f2a0a0"); u(10, 7, 1, 1, "#f2a0a0");
  } else if (dir === 2) {
    u(10, 5, 1, 2, eye);
    u(10, 7, 1, 1, "#f2a0a0");
  }

  // ----- волосы -----
  const H = (x, y, w, h) => u(x, y, w, h, c.hair);
  if (dir === 0) {
    switch (hairStyle) {
      case 0: H(4, 1, 8, 3); H(3, 2, 1, 4); H(12, 2, 1, 4); H(4, 4, 2, 1); H(10, 4, 1, 1); break;
      case 1: H(4, 1, 8, 3); H(3, 2, 1, 10); H(12, 2, 1, 10); H(4, 4, 1, 6); H(11, 4, 1, 6); H(4, 4, 2, 1); break;
      case 2: H(4, 1, 8, 3); H(3, 2, 1, 4); H(12, 2, 1, 4); H(6, -1, 4, 2); H(4, 4, 3, 1); break;
      case 3: H(4, 1, 8, 2); H(4, 0, 1, 1); H(6, -1, 1, 2); H(8, 0, 1, 1); H(10, -1, 1, 2); H(3, 2, 1, 2); H(12, 2, 1, 2); H(4, 3, 1, 1); H(11, 3, 1, 1); break;
      case 4: H(4, 1, 8, 3); H(3, 2, 1, 5); H(12, 2, 1, 5); H(4, 4, 2, 1); H(2, 6, 2, 7); H(12, 6, 2, 7); u(2, 10, 2, 1, c.hat); u(12, 10, 2, 1, c.hat); u(2, 8, 1, 1, hairD); u(13, 8, 1, 1, hairD); break;
      case 5: H(4, 1, 8, 3); H(3, 2, 1, 7); H(12, 2, 1, 7); H(4, 4, 8, 1); H(4, 5, 1, 3); H(11, 5, 1, 3); break;
      default: break;
    }
    if (hairStyle !== 6) u(5, 1, 3, 1, hairL);
  } else if (dir === 3) {
    if (hairStyle === 6) { u(4, 2, 8, 6, shade(c.skin, -0.05)); }
    else {
      H(4, 1, 8, 7); H(3, 2, 1, 5); H(12, 2, 1, 5);
      if (hairStyle === 1) { H(3, 2, 10, 10); }
      if (hairStyle === 2) H(6, -1, 4, 2);
      if (hairStyle === 3) { H(4, 0, 1, 1); H(6, -1, 1, 2); H(8, 0, 1, 1); H(10, -1, 1, 2); }
      if (hairStyle === 4) { H(4, 8, 2, 6); H(10, 8, 2, 6); u(4, 12, 2, 1, c.hat); u(10, 12, 2, 1, c.hat); }
      if (hairStyle === 5) H(3, 1, 10, 8);
      u(5, 2, 6, 1, hairL);
      u(4, 6, 8, 1, hairD);
    }
  } else {
    switch (hairStyle) {
      case 0: H(5, 1, 7, 3); H(4, 2, 1, 5); H(5, 4, 3, 3); H(11, 3, 1, 1); break;
      case 1: H(5, 1, 7, 3); H(4, 2, 3, 10); H(5, 4, 3, 3); H(11, 3, 1, 1); break;
      case 2: H(5, 1, 7, 3); H(4, 2, 1, 5); H(5, 4, 3, 3); H(2, 0, 3, 3); break;
      case 3: H(5, 1, 7, 2); H(5, 0, 1, 1); H(7, -1, 1, 2); H(9, 0, 1, 1); H(11, 0, 1, 1); H(4, 2, 1, 4); H(5, 3, 2, 3); break;
      case 4: H(5, 1, 7, 3); H(4, 2, 1, 5); H(5, 4, 3, 3); H(3, 6, 2, 8); u(3, 11, 2, 1, c.hat); break;
      case 5: H(4, 1, 8, 3); H(4, 3, 4, 6); H(11, 3, 1, 1); break;
      default: u(7, 5, 1, 2, shade(c.skin, -0.15)); break;
    }
    if (hairStyle !== 6) u(6, 1, 3, 1, hairL);
  }

  // ----- головной убор -----
  const hat = look.hat || "none";
  const side = dir === 1 || dir === 2;
  const hx = side ? 4 : 3, hw = side ? 9 : 10;
  const beanie = () => {
    u(hx, 0, hw, 3, c.hat); u(hx + 1, -1, hw - 2, 1, c.hat);
    u(hx, 3, hw, 1, hatD); u(hx + 2, 0, 2, 1, hatL);
  };
  switch (hat) {
    case "beanie": beanie(); break;
    case "pompom":
      beanie(); u(hx, 1, hw, 1, hatL);
      u(hx + (side ? 3 : 3), -3, 4, 2, "#fafafa"); u(hx + 4, -4, 2, 1, "#ffffff"); u(hx + 3, -2, 1, 1, "#dfe6ee");
      break;
    case "ushanka":
      u(hx, -1, hw, 4, c.hat); u(hx + 1, -2, hw - 2, 1, c.hat); u(hx + 2, -1, 3, 1, hatL);
      u(hx - 1, 2, hw + 2, 2, fur); u(hx - 1, 3, hw + 2, 1, furD);
      if (side) { u(5, 4, 3, 5, c.hat); u(5, 8, 3, 1, fur); }
      else { u(2, 4, 2, 5, c.hat); u(12, 4, 2, 5, c.hat); u(2, 8, 2, 1, fur); u(12, 8, 2, 1, fur); }
      break;
    case "earmuffs":
      if (side) { u(7, 0, 2, 1, "#3a3d48"); u(8, 1, 1, 3, "#3a3d48"); u(6, 4, 3, 4, c.hat); u(6, 4, 1, 1, hatL); }
      else if (dir === 0) { u(4, 0, 8, 1, "#3a3d48"); u(3, 1, 1, 3, "#3a3d48"); u(12, 1, 1, 3, "#3a3d48"); u(2, 4, 2, 4, c.hat); u(12, 4, 2, 4, c.hat); u(2, 4, 1, 1, hatL); u(12, 4, 1, 1, hatL); }
      else { u(4, 0, 8, 1, "#3a3d48"); u(2, 4, 2, 4, c.hat); u(12, 4, 2, 4, c.hat); }
      break;
    case "hood":
      if (dir === 0) {
        u(3, -1, 10, 1, c.hat); u(2, 0, 12, 3, c.hat); u(2, 3, 2, 7, c.hat); u(12, 3, 2, 7, c.hat);
        u(3, 2, 10, 1, fur); u(3, 3, 1, 6, fur); u(12, 3, 1, 6, fur); u(4, 0, 3, 1, hatL);
      } else if (dir === 3) {
        u(3, -1, 10, 1, c.hat); u(2, 0, 12, 10, c.hat); u(3, 1, 10, 1, hatL); u(4, 8, 8, 2, hatD);
      } else {
        u(4, -1, 8, 1, c.hat); u(3, 0, 9, 3, c.hat); u(3, 3, 4, 7, c.hat); u(12, 1, 1, 7, fur); u(4, 0, 3, 1, hatL); u(3, 9, 4, 1, hatD);
      }
      break;
    case "santa": {
      const R = "#d42e2e";
      u(hx, 0, hw, 3, R); u(hx + 1, -1, hw - 3, 1, R); u(hx + 2, 0, 2, 1, "#ef5a5a");
      if (dir === 1 || dir === 2) { u(2, -1, 3, 2, R); u(1, 0, 2, 2, "#ffffff"); }
      else { u(11, -1, 2, 2, R); u(13, 0, 1, 2, R); u(13, 2, 2, 2, "#ffffff"); }
      u(hx - 1, 3, hw + 2, 1, "#ffffff"); u(hx - 1, 2, hw + 2, 1, "#eef2f6");
      break;
    }
    case "antlers": {
      const A = "#8a5a32", AL = "#a87446";
      if (side) {
        u(6, 1, 6, 1, "#6b4226");
        u(8, -3, 1, 4, A); u(7, -3, 1, 1, AL); u(9, -2, 2, 1, A); u(10, -4, 1, 2, AL);
      } else {
        u(4, 1, 8, 1, "#6b4226");
        u(4, -2, 1, 3, A); u(3, -3, 1, 1, AL); u(2, -2, 1, 1, A); u(5, -3, 1, 1, AL);
        u(11, -2, 1, 3, A); u(12, -3, 1, 1, AL); u(13, -2, 1, 1, A); u(10, -3, 1, 1, AL);
        if (dir === 0) u(7, 6, 2, 1, "#e83a3a");
      }
      break;
    }
    case "crown": {
      const I = "#bde9ff", IL = "#effbff";
      const cx = side ? 5 : 4, cw = side ? 7 : 8;
      u(cx, 0, cw, 2, I); u(cx, 1, cw, 1, "#8fd0f0");
      u(cx, -1, 1, 1, IL); u(cx + 2, -2, 1, 2, IL); u(cx + cw - 3, -2, 1, 2, IL); u(cx + cw - 1, -1, 1, 1, IL);
      if (!side || dir === 2) u(cx + Math.floor(cw / 2) - 1, 0, 2, 1, "#4aa0ff");
      break;
    }
    default: break;
  }

  // ----- очки -----
  const gl = look.glasses || "none";
  if (gl === "round") {
    const F = "#2a2a35", L = "#bfe3ff";
    if (dir === 0) { u(5, 5, 2, 2, L); u(9, 5, 2, 2, L); u(7, 5, 2, 1, F); u(5, 4, 2, 1, F); u(9, 4, 2, 1, F); u(6, 5, 1, 2, eye); u(9, 5, 1, 2, eye); }
    else if (dir === 2) { u(10, 5, 2, 2, L); u(9, 5, 1, 1, F); u(10, 4, 2, 1, F); u(10, 5, 1, 2, eye); }
  } else if (gl === "ski") {
    if (dir === 0) { u(3, 4, 10, 1, "#222"); u(4, 4, 8, 3, "#222"); u(5, 5, 6, 1, "#ff9a3c"); u(5, 4, 6, 1, "#ffd23c"); }
    else if (dir === 3) { u(3, 4, 10, 1, "#222"); }
    else if (dir === 2) { u(4, 4, 8, 1, "#222"); u(9, 4, 4, 3, "#222"); u(10, 5, 3, 1, "#ff9a3c"); u(10, 4, 3, 1, "#ffd23c"); }
  }

  // руки в профиль поверх тела
  if (side) {
    const ax = 7 + sw;
    u(ax, 10, 2, 6, isAurora ? "#5aa8e8" : coatD);
    u(ax, 16, 2, 1, mitt);
    u(ax, 10, 2, 1, isAurora ? "#9ff5e0" : coatL);
  }
}

function outline(ctx) {
  const img = ctx.getImageData(0, 0, CW, CH);
  const d = img.data;
  const out = new Uint8ClampedArray(d);
  const A = (x, y) => (x < 0 || y < 0 || x >= CW || y >= CH ? 0 : d[(y * CW + x) * 4 + 3]);
  for (let y = 0; y < CH; y++) {
    for (let x = 0; x < CW; x++) {
      if (A(x, y) > 0) continue;
      if (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1)) {
        const i = (y * CW + x) * 4;
        out[i] = OUTLINE[0]; out[i + 1] = OUTLINE[1]; out[i + 2] = OUTLINE[2]; out[i + 3] = 230;
      }
    }
  }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

function lookKey(look) {
  return [look.skin, look.hair, look.hairColor, look.hat, look.hatColor, look.coat, look.coatColor, look.scarf, look.pants, look.boots, look.glasses].join(",");
}

export function getCharSprite(look, dir, frame = 0, sit = false, skate = false) {
  const key = lookKey(look) + "|" + dir + "|" + frame + "|" + (sit ? 1 : 0) + (skate ? 1 : 0);
  let c = cache.get(key);
  if (c) return c;
  if (cache.size > 1500) cache.clear();
  let ctx;
  [c, ctx] = makeCanvas(CW, CH);
  if (dir === 1) {
    // влево — зеркальная копия вправо
    const right = getCharSprite(look, 2, frame, sit, skate);
    ctx.translate(CW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(right, 0, 0);
  } else {
    drawCharInto(ctx, look, dir, frame, sit, skate);
    outline(ctx);
  }
  cache.set(key, c);
  return c;
}

// ---------- предметы ----------
export const ITEMS = {
  coffee: { name: "Кофе", price: 8, warmth: 30, speed: 60, color: "#6b3e1f", desc: "Бодрит: +скорость на 60 сек, +30 тепла" },
  cocoa: { name: "Какао с зефиром", price: 10, warmth: 50, color: "#8a5532", desc: "+50 тепла" },
  tea: { name: "Чай с облепихой", price: 6, warmth: 28, color: "#e39a2a", desc: "+28 тепла" },
  mors: { name: "Ягодный морс", price: 9, warmth: 40, color: "#b8233f", desc: "Горячий морс, +40 тепла" },
  cookie: { name: "Имбирный пряник", price: 5, warmth: 10, color: "#b9783d", desc: "+10 тепла, хрустит" },
  bun: { name: "Булочка с корицей", price: 7, warmth: 15, color: "#d9a35b", desc: "+15 тепла" },
  fish: { name: "Рыба", price: 0, sell: 6, color: "#7fa7c9", desc: "Можно продать в кафе" },
  goldfish: { name: "Золотая рыбка", price: 0, sell: 30, color: "#f0c544", desc: "Редкий улов! Продай в кафе" },
};
export const DRINKS = ["coffee", "cocoa", "tea", "mors"];

export function itemIcon(id, scale = 3) {
  const [c, ctx] = makeCanvas(12 * scale, 12 * scale);
  ctx.scale(scale, scale);
  const p = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const it = ITEMS[id];
  if (DRINKS.includes(id)) {
    const cup = id === "coffee" ? "#f2f2f2" : id === "cocoa" ? "#d63c3c" : id === "tea" ? "#f0c544" : "#4caf6a";
    p(1, 1, 1, 2, "#ffffff80"); p(4, 0, 1, 2, "#ffffff80"); p(7, 1, 1, 2, "#ffffff80");
    p(1, 4, 8, 7, cup); p(2, 11, 6, 1, shade(cup, -0.3)); p(9, 5, 2, 1, cup); p(10, 6, 1, 3, cup); p(9, 8, 2, 1, cup);
    p(1, 4, 8, 1, it.color); p(1, 4, 1, 7, shade(cup, -0.2));
    if (id === "cocoa") { p(3, 3, 2, 2, "#fff"); p(6, 3, 2, 1, "#ffe6f0"); }
    if (id === "coffee") p(4, 7, 2, 2, "#6b3e1f");
  } else if (id === "cookie") {
    p(4, 0, 4, 4, it.color); p(2, 4, 8, 3, it.color); p(3, 7, 6, 3, it.color); p(2, 10, 3, 2, it.color); p(7, 10, 3, 2, it.color);
    p(5, 1, 1, 1, "#222"); p(7, 1, 1, 1, "#222"); p(5, 5, 2, 1, "#fff"); p(5, 8, 2, 1, "#fff"); p(2, 5, 1, 1, "#fff"); p(9, 5, 1, 1, "#fff");
  } else if (id === "bun") {
    p(2, 3, 8, 7, it.color); p(1, 5, 10, 4, it.color); p(3, 4, 5, 1, "#8a5532"); p(4, 6, 4, 1, "#8a5532"); p(5, 8, 3, 1, "#8a5532"); p(3, 2, 6, 1, "#f5f0e8");
  } else if (id === "fish" || id === "goldfish") {
    p(1, 4, 7, 4, it.color); p(2, 3, 5, 6, it.color); p(8, 3, 3, 2, it.color); p(8, 7, 3, 2, it.color); p(8, 5, 1, 2, it.color);
    p(3, 5, 1, 1, "#222"); p(2, 7, 5, 1, shade(it.color, -0.25));
  } else if (id === "parcel") {
    p(1, 3, 10, 8, "#c9a27a"); p(5, 3, 2, 8, "#d63c3c"); p(1, 6, 10, 2, "#d63c3c"); p(4, 1, 2, 2, "#d63c3c"); p(6, 1, 2, 2, "#d63c3c");
  } else {
    p(2, 2, 8, 8, "#888");
  }
  return c;
}

// маленькая пиксельная снежинка — иконка валюты
export function flakeIcon(scale = 2, color = "#bfe9ff") {
  const [c, ctx] = makeCanvas(9 * scale, 9 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  const px = [[4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [4, 5], [4, 6], [4, 7], [4, 8], [0, 4], [1, 4], [2, 4], [3, 4], [5, 4], [6, 4], [7, 4], [8, 4],
    [1, 1], [2, 2], [7, 1], [6, 2], [1, 7], [2, 6], [7, 7], [6, 6], [3, 1], [5, 1], [3, 7], [5, 7], [1, 3], [1, 5], [7, 3], [7, 5]];
  for (const [x, y] of px) ctx.fillRect(x, y, 1, 1);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(4, 4, 1, 1);
  return c;
}

// предмет в руке (в мире, 1px = 1px)
export function drawHeld(ctx, id, x, y, t) {
  const it = ITEMS[id];
  if (!it) return;
  const p = (a, b, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x + a, y + b, w, h); };
  if (DRINKS.includes(id)) {
    const cup = id === "coffee" ? "#f2f2f2" : id === "cocoa" ? "#d63c3c" : id === "tea" ? "#f0c544" : "#4caf6a";
    p(0, 0, 4, 4, cup); p(0, 0, 4, 1, it.color); p(4, 1, 1, 2, cup);
    const s = Math.floor(t * 2) % 2;
    ctx.globalAlpha = 0.6; p(1 + s, -3, 1, 2, "#ffffff"); ctx.globalAlpha = 1;
  } else if (id === "parcel") {
    p(-1, -1, 6, 5, "#c9a27a"); p(1, -1, 1, 5, "#d63c3c"); p(-1, 1, 6, 1, "#d63c3c");
  } else {
    p(0, 0, 4, 4, it.color);
  }
}

export function mixColor(a, b, t) { return mix(a, b, t); }
