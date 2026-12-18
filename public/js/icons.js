// Пиксельные иконки интерфейса, текстуры (кожа, пергамент, снег) и «бумажная» карта
import { TILE, makeCanvas, rng, hash2, shade } from "./util.js";
import { T } from "./world.js";
const hh = (x, y, s) => Math.floor(hash2(x, y, s) * 1e6);

const OUT = "#1a1020";

// рисуем иконку 16×16 «заливками», затем добавляем контур в 1 px
function icon(fn, size = 16, outline = OUT) {
  const [c, ctx] = makeCanvas(size, size);
  const P = {
    r: (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); },
    d: (cx, cy, rad, col) => {
      ctx.fillStyle = col;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= rad * rad) ctx.fillRect(x, y, 1, 1);
    },
    clr: (x, y, w = 1, h = 1) => ctx.clearRect(x, y, w, h),
    ctx,
  };
  fn(P);
  if (!outline) return c;
  const [o, octx] = makeCanvas(size + 2, size + 2);
  const src = ctx.getImageData(0, 0, size, size).data;
  const a = (x, y) => x >= 0 && y >= 0 && x < size && y < size && src[(y * size + x) * 4 + 3] > 40;
  octx.fillStyle = outline;
  for (let y = -1; y <= size; y++) for (let x = -1; x <= size; x++) {
    if (a(x, y)) continue;
    if (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1)) octx.fillRect(x + 1, y + 1, 1, 1);
  }
  octx.drawImage(c, 1, 1);
  return o;
}

const DRAW = {
  coin(P) {
    P.d(8, 8, 7, "#8e9bb2");
    P.d(7.6, 7.6, 6.4, "#c9d6e8");
    P.d(8, 8, 5, "#e4edf8");
    P.r(4, 4, 2, 1, "#ffffff"); P.r(4, 5, 1, 2, "#ffffff");
    const f = "#5f7fb5";
    P.r(8, 4, 1, 9, f); P.r(4, 8, 9, 1, f);
    P.r(6, 6, 1, 1, f); P.r(10, 6, 1, 1, f); P.r(6, 10, 1, 1, f); P.r(10, 10, 1, 1, f);
    P.r(7, 5, 1, 1, f); P.r(9, 5, 1, 1, f); P.r(7, 11, 1, 1, f); P.r(9, 11, 1, 1, f);
  },
  wallet(P) {
    P.r(3, 1, 7, 4, "#7fc89a"); P.r(4, 2, 5, 1, "#4f9a6c"); P.r(5, 3, 3, 1, "#a8e0bb");
    P.d(11.5, 3.5, 2.6, "#c9d6e8"); P.r(11, 2, 1, 1, "#ffffff");
    P.r(0, 5, 16, 10, "#8a4f2a");
    P.r(0, 5, 16, 2, "#b0703f");
    P.r(0, 13, 16, 2, "#6a3a1c");
    for (let x = 1; x < 15; x += 2) { P.r(x, 7, 1, 1, "#e8c48e"); P.r(x, 12, 1, 1, "#e8c48e"); }
    P.r(9, 8, 7, 4, "#6a3a1c"); P.r(9, 8, 7, 1, "#7d4624");
    P.r(12, 9, 2, 2, "#f0c544"); P.r(12, 9, 1, 1, "#fff2a8");
  },
  bag(P) {
    P.r(6, 0, 4, 1, "#5a3418"); P.r(5, 1, 1, 2, "#5a3418"); P.r(10, 1, 1, 2, "#5a3418");
    P.r(2, 3, 12, 13, "#c47a3e"); P.clr(2, 15); P.clr(13, 15);
    P.r(13, 4, 1, 11, "#a35f2c");
    P.r(2, 3, 12, 6, "#8a4f2a"); P.r(3, 3, 10, 1, "#b0703f");
    P.clr(2, 3); P.clr(13, 3); P.r(2, 8, 1, 1, "#c47a3e"); P.r(13, 8, 1, 1, "#a35f2c");
    P.r(4, 3, 1, 8, "#5a3418"); P.r(11, 3, 1, 8, "#5a3418");
    P.r(3, 10, 3, 2, "#5a3418"); P.r(10, 10, 3, 2, "#5a3418");
    P.r(7, 6, 2, 2, "#f0c544"); P.r(7, 6, 1, 1, "#fff2a8");
    P.r(5, 11, 6, 4, "#a35f2c"); P.r(5, 11, 6, 1, "#8a4f2a");
    for (let x = 5; x < 11; x += 2) P.r(x, 13, 1, 1, "#e8c48e");
  },
  map(P) {
    P.r(0, 3, 5, 12, "#f3e3bb"); P.r(5, 1, 6, 12, "#e2cd98"); P.r(11, 3, 5, 12, "#f3e3bb");
    P.r(1, 5, 3, 3, "#7fb07a"); P.r(2, 4, 1, 1, "#7fb07a");
    P.r(6, 3, 1, 3, "#6fa8d8"); P.r(7, 6, 1, 3, "#6fa8d8"); P.r(8, 9, 1, 3, "#6fa8d8");
    P.r(1, 11, 1, 1, "#8a5530"); P.r(3, 10, 1, 1, "#8a5530"); P.r(5, 9, 1, 1, "#8a5530"); P.r(9, 8, 1, 1, "#8a5530");
    P.r(12, 7, 1, 1, "#d63c3c"); P.r(14, 7, 1, 1, "#d63c3c"); P.r(13, 8, 1, 1, "#d63c3c"); P.r(12, 9, 1, 1, "#d63c3c"); P.r(14, 9, 1, 1, "#d63c3c");
  },
  smile(P) {
    P.d(8, 8, 7.4, "#f0c544"); P.d(7, 7, 5.5, "#ffd86a");
    P.r(5, 5, 2, 3, "#3a2410"); P.r(10, 5, 2, 3, "#3a2410"); P.r(5, 5, 1, 1, "#ffffff"); P.r(10, 5, 1, 1, "#ffffff");
    P.r(3, 9, 2, 2, "#ff9a7a"); P.r(12, 9, 2, 2, "#ff9a7a");
    P.r(5, 11, 1, 1, "#3a2410"); P.r(6, 12, 5, 1, "#3a2410"); P.r(11, 11, 1, 1, "#3a2410");
  },
  house(P) {
    for (let i = 0; i < 7; i++) P.r(7 - i, 1 + i, 2 + i * 2, 1, i < 2 ? "#ffffff" : "#c44a3a");
    P.r(1, 7, 14, 1, "#ffffff"); P.r(3, 3, 2, 3, "#6a3a1c");
    P.r(2, 8, 12, 7, "#c98f4e"); P.r(2, 8, 12, 1, "#a8703a");
    P.r(7, 10, 3, 5, "#6a3a1c"); P.r(9, 12, 1, 1, "#f0c544");
    P.r(3, 10, 3, 3, "#ffd86a"); P.r(4, 10, 1, 3, "#c98f4e"); P.r(3, 11, 3, 1, "#c98f4e");
    P.r(11, 10, 2, 3, "#ffd86a");
  },
  help(P) {
    P.r(2, 1, 12, 14, "#3d6fc4"); P.r(2, 1, 2, 14, "#2c4a9a"); P.r(4, 13, 10, 2, "#f2ead8");
    P.r(7, 3, 4, 1, "#ffffff"); P.r(6, 4, 1, 2, "#ffffff"); P.r(11, 4, 1, 2, "#ffffff");
    P.r(10, 6, 1, 1, "#ffffff"); P.r(9, 7, 1, 1, "#ffffff"); P.r(8, 8, 1, 2, "#ffffff"); P.r(8, 11, 1, 1, "#ffffff");
  },
  exit(P) {
    P.r(2, 0, 10, 16, "#5a3418"); P.r(3, 1, 8, 15, "#a8673a");
    P.r(4, 2, 6, 5, "#8a4f2a"); P.r(4, 9, 6, 5, "#8a4f2a");
    P.r(9, 8, 1, 1, "#f0c544");
    P.r(12, 7, 3, 1, "#ffffff"); P.r(14, 6, 1, 3, "#ffffff"); P.r(13, 5, 1, 1, "#ffffff"); P.r(13, 9, 1, 1, "#ffffff");
  },
  chat(P) {
    P.r(1, 2, 14, 9, "#ffffff"); P.r(0, 3, 16, 7, "#ffffff");
    P.r(1, 9, 14, 2, "#dfe8f4");
    P.r(3, 11, 4, 1, "#dfe8f4"); P.r(3, 12, 3, 1, "#dfe8f4"); P.r(3, 13, 2, 1, "#dfe8f4");
    P.r(3, 5, 2, 2, "#3d7fd9"); P.r(7, 5, 2, 2, "#3d7fd9"); P.r(11, 5, 2, 2, "#3d7fd9");
  },
  hand(P) {
    const s = "#f1c39e", d = "#d9a077";
    P.r(3, 3, 2, 7, s); P.r(5, 1, 2, 8, s); P.r(7, 0, 2, 9, s); P.r(9, 1, 2, 8, s);
    P.r(11, 6, 2, 3, s); P.r(12, 5, 2, 2, s);
    P.r(3, 8, 10, 6, s); P.r(4, 14, 8, 2, s);
    P.r(5, 3, 1, 6, d); P.r(7, 2, 1, 7, d); P.r(9, 3, 1, 6, d);
    P.r(4, 13, 8, 1, d);
  },
  snowball(P) {
    P.d(8, 9, 6.5, "#cfe0f2"); P.d(7.2, 8.2, 5.4, "#ffffff");
    P.r(5, 6, 2, 1, "#ffffff"); P.r(10, 12, 2, 1, "#a9c4e4"); P.r(12, 10, 1, 2, "#a9c4e4");
    P.r(1, 1, 1, 1, "#bfe9ff"); P.r(14, 2, 1, 1, "#bfe9ff"); P.r(13, 0, 1, 1, "#ffffff");
  },
  run(P) {
    P.r(5, 2, 5, 8, "#d63c3c"); P.r(5, 2, 5, 1, "#ff7a6a");
    P.r(5, 9, 9, 4, "#d63c3c"); P.r(11, 10, 3, 3, "#b8302f");
    P.r(4, 13, 11, 2, "#ffffff"); P.r(6, 5, 3, 1, "#ffffff"); P.r(6, 7, 3, 1, "#ffffff");
    P.r(0, 6, 3, 1, "#bfe9ff"); P.r(1, 9, 3, 1, "#bfe9ff"); P.r(0, 12, 3, 1, "#bfe9ff");
  },
  sun(P) {
    P.d(8, 8, 4.2, "#ffd23c"); P.d(7.4, 7.4, 2.6, "#fff2a8");
    const c = "#ffb43c";
    P.r(7, 0, 2, 2, c); P.r(7, 14, 2, 2, c); P.r(0, 7, 2, 2, c); P.r(14, 7, 2, 2, c);
    P.r(2, 2, 2, 2, c); P.r(12, 2, 2, 2, c); P.r(2, 12, 2, 2, c); P.r(12, 12, 2, 2, c);
  },
  moon(P) {
    P.d(8, 8, 6.5, "#f3e9c0");
    P.ctx.globalCompositeOperation = "destination-out";
    P.d(11.5, 5.5, 5.2, "#000");
    P.ctx.globalCompositeOperation = "source-over";
    P.r(4, 9, 1, 1, "#d8cc9a"); P.r(6, 12, 2, 1, "#d8cc9a");
    P.r(13, 12, 1, 1, "#ffffff"); P.r(14, 2, 1, 1, "#ffffff");
  },
  thermo(P) {
    P.r(6, 0, 4, 12, "#ffffff"); P.d(8, 12.5, 3.6, "#ffffff");
    P.r(7, 5, 2, 8, "#e0453a"); P.d(8, 12.5, 2.5, "#e0453a"); P.r(7, 11, 1, 1, "#ff9a8a");
    P.r(11, 2, 2, 1, "#ffffff"); P.r(11, 5, 2, 1, "#ffffff"); P.r(11, 8, 2, 1, "#ffffff");
  },
  people(P) {
    P.d(5, 4, 2.6, "#f1c39e"); P.d(11, 4, 2.6, "#f1c39e");
    P.r(1, 8, 8, 7, "#3d7fd9"); P.r(8, 8, 7, 7, "#d63c3c");
    P.r(2, 7, 6, 1, "#3d7fd9"); P.r(9, 7, 6, 1, "#d63c3c");
  },
  pin(P) {
    P.d(8, 6, 5.5, "#d63c3c"); P.d(7, 5, 3.8, "#ff6a5a"); P.d(8, 6, 2, "#ffffff");
    P.r(7, 11, 3, 2, "#d63c3c"); P.r(8, 13, 1, 3, "#b8302f");
  },
  star(P) {
    const c = "#f0c544";
    P.r(7, 0, 2, 4, c); P.r(0, 5, 16, 3, c); P.r(2, 8, 12, 2, c); P.r(4, 10, 8, 2, c);
    P.r(3, 12, 4, 2, c); P.r(9, 12, 4, 2, c); P.r(2, 14, 3, 2, c); P.r(11, 14, 3, 2, c); P.r(6, 3, 4, 2, c);
    P.r(7, 4, 1, 3, "#fff2a8");
  },
  dice(P) {
    P.r(1, 1, 14, 14, "#ffffff"); P.r(1, 13, 14, 2, "#cfd8e8"); P.r(13, 1, 2, 14, "#cfd8e8");
    const d = "#d63c3c";
    P.r(3, 3, 2, 2, d); P.r(7, 7, 2, 2, d); P.r(11, 11, 1, 1, d); P.r(10, 10, 2, 2, d); P.r(10, 3, 2, 2, d); P.r(3, 10, 2, 2, d);
  },
  male(P) {
    P.d(6, 10, 4.6, "#5aa8e8");
    P.ctx.globalCompositeOperation = "destination-out"; P.d(6, 10, 2.4, "#000"); P.ctx.globalCompositeOperation = "source-over";
    P.r(9, 2, 5, 2, "#5aa8e8"); P.r(12, 2, 2, 5, "#5aa8e8"); P.r(9, 5, 2, 2, "#5aa8e8"); P.r(10, 4, 2, 2, "#5aa8e8");
  },
  female(P) {
    P.d(8, 6, 4.6, "#e27aa8");
    P.ctx.globalCompositeOperation = "destination-out"; P.d(8, 6, 2.4, "#000"); P.ctx.globalCompositeOperation = "source-over";
    P.r(7, 10, 2, 6, "#e27aa8"); P.r(5, 12, 6, 2, "#e27aa8");
  },
  heart(P) {
    const c = "#e0304a", l = "#ff7a9a";
    P.r(2, 3, 5, 5, c); P.r(9, 3, 5, 5, c); P.r(1, 4, 14, 5, c); P.r(2, 9, 12, 2, c); P.r(4, 11, 8, 2, c); P.r(6, 13, 4, 1, c); P.r(7, 14, 2, 1, c);
    P.r(3, 4, 2, 2, l); P.r(4, 6, 1, 1, "#ffffff");
  },
  laughface(P) {
    P.d(8, 8, 7.4, "#f0c544"); P.d(7, 7, 5.5, "#ffd86a");
    P.r(4, 5, 3, 1, "#3a2410"); P.r(9, 5, 3, 1, "#3a2410"); P.r(4, 4, 1, 1, "#3a2410"); P.r(11, 4, 1, 1, "#3a2410");
    P.r(4, 9, 8, 4, "#3a2410"); P.r(5, 9, 6, 1, "#ffffff"); P.r(5, 12, 6, 1, "#e0453a");
    P.r(1, 6, 2, 2, "#7ac8ff"); P.r(13, 6, 2, 2, "#7ac8ff");
  },
  wowface(P) {
    P.d(8, 8, 7.4, "#f0c544"); P.d(7, 7, 5.5, "#ffd86a");
    P.r(4, 4, 3, 3, "#ffffff"); P.r(9, 4, 3, 3, "#ffffff"); P.r(5, 5, 1, 1, "#3a2410"); P.r(10, 5, 1, 1, "#3a2410");
    P.d(8, 11, 2.3, "#3a2410");
  },
  question(P) {
    const c = "#5aa8e8";
    P.r(4, 1, 8, 2, c); P.r(3, 2, 2, 4, c); P.r(11, 2, 2, 5, c); P.r(9, 6, 3, 2, c); P.r(7, 7, 3, 2, c); P.r(7, 9, 2, 2, c); P.r(7, 13, 2, 2, c);
    P.r(5, 1, 3, 1, "#bfe9ff");
  },
  // людина сидить на землі
  sitdown(P) {
    const c = "#9fdcff";
    P.d(7, 3, 2.4, "#f1c39e"); P.r(5, 1, 5, 2, "#d63c3c");
    P.r(5, 6, 4, 5, "#3d7fd9"); P.r(4, 7, 1, 3, "#3d7fd9");
    P.r(5, 11, 8, 2, "#3a3d48"); P.r(12, 11, 2, 3, "#7a4e33");
    P.r(1, 14, 14, 1, c);
  },
  // лапа — дії з улюбленцем
  paw(P) {
    const c = "#e0793a";
    P.d(8, 10, 3.4, c); P.d(3, 6, 1.6, c); P.d(6, 3, 1.6, c); P.d(10, 3, 1.6, c); P.d(13, 6, 1.6, c);
    P.d(8, 10, 1.6, "#f4a868");
  },
  // щит — «охороняти»
  shield(P) {
    P.r(3, 1, 10, 8, "#3d7fd9"); P.r(4, 9, 8, 2, "#3d7fd9"); P.r(5, 11, 6, 2, "#3d7fd9"); P.r(7, 13, 2, 2, "#3d7fd9");
    P.r(7, 2, 2, 11, "#f0c544"); P.r(4, 5, 8, 2, "#f0c544");
  },
  zzz(P) {
    const c = "#c8b0ff";
    P.r(7, 1, 7, 2, c); P.r(11, 3, 2, 1, c); P.r(9, 4, 2, 1, c); P.r(7, 5, 7, 2, c);
    P.r(1, 8, 6, 2, c); P.r(4, 10, 2, 1, c); P.r(2, 11, 2, 1, c); P.r(1, 12, 6, 2, c);
  },
  note(P) {
    const c = "#ff8ab8";
    P.r(6, 1, 2, 10, c); P.r(8, 1, 5, 2, c); P.r(11, 3, 2, 2, c); P.d(5, 12, 3, c); P.r(4, 11, 2, 1, "#ffc2dc");
  },
  brr(P) {
    const c = "#7ac8ff";
    P.r(7, 0, 2, 16, c); P.r(0, 7, 16, 2, c);
    for (let i = 0; i < 5; i++) { P.r(2 + i * 2, 2 + i * 2, 2, 2, c); P.r(12 - i * 2, 2 + i * 2, 2, 2, c); }
    P.r(6, 6, 4, 4, "#ffffff");
  },
  sound(P) {
    P.r(1, 5, 4, 6, "#dfe8f4"); P.r(5, 3, 2, 10, "#dfe8f4"); P.r(7, 1, 2, 14, "#dfe8f4");
    P.r(11, 5, 1, 6, "#9fdcff"); P.r(13, 3, 1, 10, "#9fdcff");
  },
  mute(P) {
    P.r(1, 5, 4, 6, "#8a8f99"); P.r(5, 3, 2, 10, "#8a8f99"); P.r(7, 1, 2, 14, "#8a8f99");
    for (let i = 0; i < 5; i++) { P.r(10 + i, 5 + i, 1, 1, "#e0453a"); P.r(14 - i, 5 + i, 1, 1, "#e0453a"); }
  },
  key(P) {
    P.r(0, 1, 16, 14, "#e8eef8"); P.r(0, 12, 16, 3, "#a9b6cc"); P.r(1, 2, 14, 1, "#ffffff");
  },
};

const cache = new Map();
export function iconCanvas(name, scale = 1) {
  const key = name + "@" + scale;
  if (cache.has(key)) return cache.get(key);
  const base = cache.get(name) || icon(DRAW[name] || DRAW.coin);
  cache.set(name, base);
  if (scale === 1) return base;
  const [c, ctx] = makeCanvas(base.width * scale, base.height * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(base, 0, 0, c.width, c.height);
  cache.set(key, c);
  return c;
}
const urls = new Map();
export function iconUrl(name) {
  if (!urls.has(name)) urls.set(name, iconCanvas(name).toDataURL());
  return urls.get(name);
}
export function ico(name, cls = "") {
  return `<img class="pi ${cls}" src="${iconUrl(name)}" alt="" draggable="false">`;
}

// ---------- текстуры для CSS ----------
function noiseTex(w, h, base, spread, seed, extra) {
  const [c, ctx] = makeCanvas(w, h);
  const r = rng(seed);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = (r() - 0.5) * spread;
    ctx.fillStyle = shade(base, n);
    ctx.fillRect(x, y, 1, 1);
  }
  extra?.(ctx, r);
  return c.toDataURL();
}

function snowCap() {
  const [c, ctx] = makeCanvas(48, 10);
  const r = rng(77);
  for (let x = 0; x < 48; x++) {
    const h = 4 + Math.round(Math.sin(x * 0.35) * 1.2 + Math.sin(x * 0.9) * 0.8 + (r() < 0.12 ? 2 : 0));
    ctx.fillStyle = "#ffffff"; ctx.fillRect(x, 1, 1, h);
    ctx.fillStyle = "#dbe8f7"; ctx.fillRect(x, h, 1, 1);
    ctx.fillStyle = "#b5c9e2"; ctx.fillRect(x, h + 1, 1, 1);
    if (x % 13 === 5) { ctx.fillStyle = "#cfe6fb"; ctx.fillRect(x, h + 2, 1, 2); ctx.fillStyle = "#e9f6ff"; ctx.fillRect(x, h + 4, 1, 1); }
    if (x % 7 === 2) { ctx.fillStyle = "#ffffff"; ctx.fillRect(x, 0, 1, 1); }
  }
  return c.toDataURL();
}

function frostPattern() {
  const [c, ctx] = makeCanvas(32, 32);
  const r = rng(5);
  for (let i = 0; i < 9; i++) {
    const x = Math.floor(r() * 32), y = Math.floor(r() * 32);
    ctx.fillStyle = `rgba(190,233,255,${0.05 + r() * 0.08})`;
    ctx.fillRect(x, y, 1, 1);
  }
  return c.toDataURL();
}

export function installTextures() {
  const st = document.documentElement.style;
  st.setProperty("--tex-leather", `url(${noiseTex(48, 48, "#7a4424", 0.16, 11, (ctx, r) => {
    for (let i = 0; i < 40; i++) { ctx.fillStyle = "rgba(40,16,6,0.25)"; ctx.fillRect(Math.floor(r() * 48), Math.floor(r() * 48), 2, 1); }
  })})`);
  st.setProperty("--tex-leather-dark", `url(${noiseTex(48, 48, "#55290f", 0.18, 12)})`);
  st.setProperty("--tex-canvas", `url(${noiseTex(32, 32, "#b67a42", 0.1, 13, (ctx) => {
    for (let y = 0; y < 32; y += 2) { ctx.fillStyle = "rgba(60,30,10,0.08)"; ctx.fillRect(0, y, 32, 1); }
    for (let x = 0; x < 32; x += 2) { ctx.fillStyle = "rgba(255,230,190,0.05)"; ctx.fillRect(x, 0, 1, 32); }
  })})`);
  st.setProperty("--tex-paper", `url(${noiseTex(64, 64, "#f1e2bc", 0.07, 14, (ctx, r) => {
    for (let i = 0; i < 30; i++) { ctx.fillStyle = "rgba(150,110,50,0.08)"; ctx.fillRect(Math.floor(r() * 64), Math.floor(r() * 64), 1 + Math.floor(r() * 3), 1); }
  })})`);
  st.setProperty("--tex-snowcap", `url(${snowCap()})`);
  st.setProperty("--tex-frost", `url(${frostPattern()})`);
  st.setProperty("--ico-coin", `url(${iconUrl("coin")})`);
}

// ---------- бумажная карта ----------
export const PAPER = { ink: "#4a3220", paper: "#f1e2bc", paper2: "#e6d2a2" };

export function drawPaperMap(map, s = 4) {
  const W = map.w * s, H = map.h * s;
  const [c, ctx] = makeCanvas(W, H);
  const r = rng(hh(map.w, map.h) + 3);
  const tile = (x, y) => map.tiles[y * map.w + x];
  const P = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };

  // бумага
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x += 2) {
    const n = hh(x >> 1, y) % 100;
    P(x, y, 2, 1, n < 6 ? "#e9d6aa" : n > 94 ? "#f7ecd0" : PAPER.paper);
  }
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    const t = tile(x, y), X = x * s, Y = y * s;
    const nb = (dx, dy, set) => { const xx = x + dx, yy = y + dy; return xx >= 0 && yy >= 0 && xx < map.w && yy < map.h && set.includes(tile(xx, yy)); };
    if (t === T.PATH || t === T.PLAZA || t === T.STAIRS || t === T.CHECKER) {
      P(X, Y, s, s, t === T.PLAZA ? "#d9bd86" : "#dcc08a");
      const road = [T.PATH, T.PLAZA, T.STAIRS, T.CHECKER, T.DOOR, T.WOOD];
      if (!nb(0, -1, road)) P(X, Y, s, 1, "#a8844e");
      if (!nb(0, 1, road)) P(X, Y + s - 1, s, 1, "#a8844e");
      if (!nb(-1, 0, road)) P(X, Y, 1, s, "#a8844e");
      if (!nb(1, 0, road)) P(X + s - 1, Y, 1, s, "#a8844e");
    } else if (t === T.ICE) {
      P(X, Y, s, s, "#a9d0e0");
      if ((x * 3 + y * 5) % 7 === 0) P(X + 1, Y + 1, 2, 1, "#6fa4c2");
      if (!nb(0, -1, [T.ICE])) P(X, Y, s, 1, "#5f93b0");
      if (!nb(0, 1, [T.ICE])) P(X, Y + s - 1, s, 1, "#5f93b0");
      if (!nb(-1, 0, [T.ICE])) P(X, Y, 1, s, "#5f93b0");
      if (!nb(1, 0, [T.ICE])) P(X + s - 1, Y, 1, s, "#5f93b0");
    } else if (t === T.ROCK) {
      P(X, Y, s, s, "#cdb68a");
      if ((x + y) % 2 === 0) P(X, Y + s - 1, s, 1, "#9c7f52");
      if (hh(x, y) % 9 === 0) { P(X + 1, Y + 1, 1, 1, PAPER.ink); P(X + 2, Y, 1, 1, PAPER.ink); P(X + 3, Y + 1, 1, 1, PAPER.ink); }
    } else if (t === T.WOOD) {
      P(X, Y, s, s, "#c49a64"); P(X, Y + s - 1, s, 1, "#9a7040");
    } else if (t === T.RAIL) {
      P(X, Y, s, s, "#b8a888");
      if (x % 2 === 0) P(X, Y + 1, 1, s - 2, PAPER.ink);
      P(X, Y + (y % 2 ? 0 : s - 1), s, 1, PAPER.ink);
    } else if (t === T.PLATFORM) {
      P(X, Y, s, s, "#e2d8c0");
    } else if (t === T.PISTE) {
      P(X, Y, s, s, "#fbfdff");
      if (y % 2 === 0) P(X + 1, Y + 1, 1, 1, "#9fc3ef");
    } else if (t === T.SKY) {
      P(X, Y, s, s, "#d9e2e8");
    }
  }
  // горы на фоне (Aurora)
  if (map.backdrop) {
    const rows = map.backdrop.rows * s;
    P(0, 0, W, rows, "#e4e2d4");
    for (let x = -10; x < W + 10; x += 22) {
      const h = rows * (0.55 + (hh(x, 9) % 40) / 100), base = rows - 1;
      for (let i = 0; i < h; i++) {
        const half = Math.round(i * 0.9);
        P(x - half, base - h + i, half * 2 + 1, 1, i < h * 0.3 ? "#ffffff" : "#b8a98a");
        P(x - half, base - h + i, 1, 1, PAPER.ink); P(x + half, base - h + i, 1, 1, PAPER.ink);
      }
    }
  }
  // объекты
  const objs = [...map.objects].sort((a, b) => a.y - b.y);
  for (const o of objs) {
    const X = o.x * s, Y = o.y * s;
    if (o.type === "pine") {
      const cx = X + s / 2, by = Y + s;
      P(cx - 0.5, by - 1, 1, 1, "#5a3a20");
      P(cx - 2, by - 3, 4, 2, "#3f6b4a"); P(cx - 1, by - 5, 2, 2, "#3f6b4a"); P(cx - 0.5, by - 6, 1, 1, "#3f6b4a");
      P(cx + 1, by - 3, 1, 2, "#2c4e36");
    } else if (o.type === "bush") {
      P(X + 1, Y + 1, 3, 2, "#6e9a64"); P(X + 1, Y + 3, 3, 1, "#4a7044");
    } else if (o.type === "building") {
      const w = o.fw * s, h = o.fh * s;
      const roof = o.kind === "cafe" ? "#d9822b" : o.kind === "shop" ? "#3d7fd9" : o.kind === "post" ? "#2f8f87" : o.kind === "furn" ? "#8a4fb0" : o.kind === "cabin" ? "#8a5530" : "#b5483f";
      P(X, Y + 1, w, h - 1, PAPER.ink);
      P(X + 1, Y + 2, w - 2, h - 3, "#f6e8c8");
      P(X + 1, Y + 2, w - 2, Math.ceil((h - 3) * 0.55), roof);
      P(X + 1, Y + 2, w - 2, 1, shade(roof, 0.25));
      P(X + Math.floor(w / 2) - 1, Y + h - 3, 2, 2, PAPER.ink);
    } else if (o.type === "station") {
      P(X, Y, o.fw * s, o.fh * s, PAPER.ink); P(X + 1, Y + 1, o.fw * s - 2, o.fh * s - 2, "#3d7fd9");
    } else if (o.type === "kota") {
      const w = o.fw * s, cx = X + w / 2;
      for (let i = 0; i < o.fh * s; i++) P(cx - i * 0.55, Y + i, i * 1.1 + 1, 1, i === 0 ? PAPER.ink : "#a8703a");
    } else if (o.type === "xtree") {
      const cx = X + (o.fw * s) / 2;
      for (let i = 0; i < 9; i++) P(cx - i * 0.5, Y - 3 + i, i + 1, 1, "#2f7a4a");
      P(cx - 0.5, Y - 4, 1, 1, "#f0c544");
    } else if (o.type === "campfire") {
      P(X + 1, Y + 1, 2, 2, "#e0793a"); P(X + 1, Y, 1, 1, "#f0c544");
    } else if (o.type === "icehole") {
      P(X + 1, Y + 1, 2, 2, "#2c5a7a");
    } else if (o.type === "liftstation" || o.type === "gazebo" || o.type === "igloo") {
      const w = o.fw * s, h = o.fh * s;
      P(X, Y, w, h, PAPER.ink); P(X + 1, Y + 1, w - 2, h - 2, o.type === "liftstation" ? "#e0793a" : o.type === "gazebo" ? "#3f8a4a" : "#ffffff");
    } else if (o.type === "pole") {
      P(X + s / 2, Y, 1, s, o.v ? "#3d7fd9" : "#e0793a");
    } else if (o.type === "fence") {
      P(X, Y + s / 2, s, 1, "#8a5530");
    }
  }
  // монорельс
  if (map.track) {
    const x = Math.round(map.track.x / TILE * s);
    for (let y = Math.round(map.track.y0 / TILE * s); y < map.track.y1 / TILE * s; y++) {
      P(x - 1, y, 3, 1, "#7a8494");
      if (y % 4 === 0) P(x - 2, y, 5, 1, PAPER.ink);
    }
  }
  // крісельний підйомник
  if (map.lift) {
    const x = Math.round(map.lift.x / TILE * s);
    for (let y = Math.round(map.lift.y0 / TILE * s); y < map.lift.y1 / TILE * s; y += 3) P(x - 1, y, 3, 2, PAPER.ink);
  }
  // лёгкие пятна времени
  for (let i = 0; i < 6; i++) {
    const cx = r() * W, cy = r() * H, rad = 10 + r() * 30;
    const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    gr.addColorStop(0, "rgba(160,110,40,0.10)"); gr.addColorStop(1, "rgba(160,110,40,0)");
    ctx.fillStyle = gr; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  return c;
}

