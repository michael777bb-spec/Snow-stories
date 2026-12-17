// Панорама: небо, горы, северное сияние, монорельс (вид сбоку)
import { nightness, duskness, mix, rng, hash2, clamp } from "./util.js";

const STARS = (() => {
  const r = rng(4242);
  const a = [];
  for (let i = 0; i < 260; i++) a.push([r() * 4000, r(), r(), r()]);
  return a;
})();

// ---------- кеш шарів панорами ----------
const MOUNTAIN_F = [0.08, 0.18, 0.34];
const CHUNK = 1024;
const strips = new Map();
// смуга шару, що покриває [x0, x0 + w): перемальовується лише коли камера виходить за її межі або змінились кольори
function strip(id, key, sx, W, H, draw) {
  const k = id + "|" + key;
  let e = strips.get(k);
  const need0 = Math.floor(sx), need1 = need0 + W + 2;
  if (!e || need0 < e.x0 || need1 > e.x0 + e.w) {
    if (strips.size > 40) strips.clear();
    const x0 = Math.floor(need0 / CHUNK) * CHUNK - CHUNK / 2, w = W + CHUNK * 2;
    const c = document.createElement("canvas");
    c.width = w; c.height = Math.ceil(H);
    draw(c.getContext("2d"), x0, w);
    e = { c, x0, w };
    // старі кольори цього шару більше не потрібні
    for (const kk of strips.keys()) if (kk.startsWith(id + "|" + key.split("|").slice(0, 4).join("|")) && kk !== k) strips.delete(kk);
    strips.set(k, e);
  }
  return e;
}

function mountainLayers(H, lift, n, d) {
  const horizon = H * (0.5 + lift * 0.14);
  return [
    { f: 0.08, s: 1.3, amp: H * 0.42, base: horizon - H * 0.02, col: mix(mix("#9fb6d6", "#1a2346", n), "#c9a0b8", d * 0.4), snow: mix("#f4f8ff", "#5a6a9a", n * 0.85), line: 0.55 },
    { f: 0.18, s: 4.1, amp: H * 0.34, base: horizon + H * 0.08, col: mix(mix("#6f86ab", "#141c38", n), "#9a6a8a", d * 0.35), snow: mix("#eef4ff", "#4a5a88", n * 0.85), line: 0.5 },
    { f: 0.34, s: 7.7, amp: H * 0.22, base: horizon + H * 0.2, col: mix(mix("#4d6286", "#0e1530", n), "#7a4a6a", d * 0.3), snow: mix("#e8f0fb", "#3e4c78", n * 0.85), line: 0.42 },
  ];
}

function drawMountainLayer(ctx, li, X0, w, H, lift, n, d, ampK) {
  const L = mountainLayers(H, lift, n, d)[li];
  const glow = n > 0.2 ? clamp((n - 0.2) / 0.8, 0, 1) : 0;
  const amp = L.amp * ampK;
  const lit = mix(L.col, "#ffffff", 0.13), lit2 = mix(L.col, "#ffffff", 0.06), dark = mix(L.col, "#000000", 0.12);
  const snowShade = mix(L.snow, L.col, 0.3), glowCol = `rgba(80,255,170,${glow * 0.07})`;
  for (let i = 0; i < w; i++) {
    const X = X0 + i;
    const h = ridge(X, L.s);
    const slope = h - ridge(X - 1.5, L.s);
    const yTop = Math.floor(L.base - h * amp);
    ctx.fillStyle = L.col;
    ctx.fillRect(i, yTop, 1, H - yTop + 1);
    const band = Math.floor(amp * 0.4);
    const s = slope * 900;
    if (s > 0.15) {
      ctx.fillStyle = s > 0.6 ? lit : lit2; ctx.fillRect(i, yTop, 1, band);
      if (s > 0.6) { ctx.fillStyle = lit2; ctx.fillRect(i, yTop + band, 1, band >> 1); }
    } else if (s < -0.15) {
      ctx.fillStyle = dark; ctx.fillRect(i, yTop, 1, s < -0.6 ? band : band >> 1);
    }
    if (h > L.line) {
      const cap = Math.floor((h - L.line) * amp * 0.9 + hash2(Math.floor(X), 3, L.s * 10) * 3);
      ctx.fillStyle = slope > 0 ? L.snow : snowShade;
      ctx.fillRect(i, yTop, 1, cap);
    }
    if (glow > 0) { ctx.fillStyle = glowCol; ctx.fillRect(i, yTop, 1, 6); }
  }
}

function drawForestLayer(ctx, X0, w, H, lift, backdrop, n, d) {
  const horizon = H * (0.5 + lift * 0.14);
  const forestY = backdrop ? H * 0.88 : horizon + H * 0.3;
  const fc = mix(mix("#2a5a4a", "#071510", n), "#3a2a3a", d * 0.3), cap = mix("#e8f0fb", "#3a4a70", n * 0.85);
  ctx.fillStyle = fc;
  ctx.fillRect(0, forestY, w, H - forestY + 1);
  for (let i = -10; i < w + 10; i++) {
    const X = X0 + i;
    if (hash2(X, 7, 1) < 0.16) {
      const th = 6 + Math.floor(hash2(X, 8, 1) * 12);
      for (let k = 0; k < th; k++) {
        const hw = Math.floor((k / th) * 4) + 1;
        ctx.fillStyle = fc;
        ctx.fillRect(i - hw, forestY - th + k, hw * 2, 1);
        if (k < 2 || (k % 4 === 0)) { ctx.fillStyle = cap; ctx.fillRect(i - hw, forestY - th + k, hw, 1); }
      }
    }
  }
}

// зірки й північне сяйво в своєму полотні
const auroras = new Map();
const CURTAINS = [
  { base: 0.16, amp: 0.07, len: 0.26, c1: [60, 255, 170], c2: [140, 90, 255], sp: 1 },
  { base: 0.1, amp: 0.05, len: 0.18, c1: [80, 220, 255], c2: [200, 80, 220], sp: -0.7 },
].map((cu) => ({ ...cu, spr: null }));
// одна «смужка» завіси: знизу яскраво (c1), вгору згасає до c2 — 8 сходинок, як і раніше
function curtainSprite(cu) {
  if (cu.spr) return cu.spr;
  const c = document.createElement("canvas"); c.width = 1; c.height = 32;
  const x = c.getContext("2d");
  for (let k = 0; k < 8; k++) {
    const f = k / 8, col = cu.c1.map((v, j) => Math.round(v * (1 - f) + cu.c2[j] * f)).join(",");
    x.fillStyle = `rgba(${col},${k === 0 ? 0.9 : (1 - f) * 0.7})`;
    x.fillRect(0, (7 - k) * 4, 1, 4);
  }
  return (cu.spr = c);
}
function nightLayer(W, H, t, scroll, n) {
  const sk = W + "x" + Math.round(H);
  const key = Math.floor(t * 5) + "|" + Math.floor(scroll * 0.02) + "|" + Math.round(n * 20);
  let e = auroras.get(sk);
  if (e && e.key === key) return e.c;
  if (!e) {
    if (auroras.size > 6) auroras.clear();
    const c = document.createElement("canvas"); c.width = W; c.height = Math.ceil(H);
    e = { c, ctx: c.getContext("2d"), key: "" }; auroras.set(sk, e);
  }
  e.key = key;
  const ctx = e.ctx;
  ctx.clearRect(0, 0, e.c.width, e.c.height);
  const tt = Math.floor(t * 5) / 5, sc = scroll;
  // зірки
  for (const [sx, sy, b, ph] of STARS) {
    const x = ((sx - Math.floor(sc * 0.02)) % 4000 + 4000) % 4000;
    if (x > W) continue;
    const al = n * (0.35 + 0.65 * Math.abs(Math.sin(tt * (0.6 + b) + ph * 10))) * (b > 0.85 ? 1 : 0.7);
    ctx.fillStyle = `rgba(255,255,255,${al.toFixed(2)})`;
    const sz = b > 0.93 ? 2 : 1;
    ctx.fillRect(Math.floor(x), Math.floor(sy * H * 0.55), sz, sz);
  }
  if (n <= 0.2) return e.c;
  ctx.globalCompositeOperation = "lighter";
  const a = clamp((n - 0.2) / 0.8, 0, 1);
  for (const cu of CURTAINS) {
    for (let i = 0; i < W; i += 2) {
      const X = i + Math.floor(sc * 0.02) * 2;
      const y0 = H * (cu.base + Math.sin(X * 0.011 + tt * 0.15 * cu.sp) * cu.amp + Math.sin(X * 0.031 - tt * 0.3) * cu.amp * 0.4);
      const len = H * cu.len * (0.6 + 0.4 * Math.sin(X * 0.017 + tt * 0.4 * cu.sp));
      const inten = a * (0.25 + 0.3 * (0.5 + 0.5 * Math.sin(X * 0.05 + tt * 0.9 * cu.sp)) + 0.15 * Math.sin(X * 0.21 + tt * 2));
      if (inten <= 0.02) continue;
      ctx.globalAlpha = Math.min(1, inten);
      ctx.drawImage(curtainSprite(cu), 0, 0, 1, 32, i, Math.floor(y0), 2, Math.ceil(len) + 1);
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  return e.c;
}

function ridge(x, s) {
  const peak = (v) => Math.pow(1 - Math.abs(Math.sin(v)), 1.6);
  return (
    0.58 * peak(x * 0.0052 + s) +
    0.26 * peak(x * 0.0149 + s * 2.1) +
    0.1 * Math.abs(Math.sin(x * 0.047 + s * 3.7)) +
    0.04 * Math.sin(x * 0.13 + s)
  );
}

export function skyColors(hour) {
  const n = nightness(hour), d = duskness(hour);
  let top = mix("#4f9be3", "#040818", n);
  let bot = mix("#cde8fa", "#16234f", n);
  top = mix(top, "#3b3f8a", d * 0.5);
  bot = mix(bot, "#f59a6a", d * 0.75);
  return { top, bot, n, d };
}

// Рисует панораму в прямоугольник (dx, dy, W, H).
// opts: t (сек), hour, scroll (мировой X левого края), lift (0..1), train, trainBob
export function drawPanorama(ctx, dx, dy, W, H, opts) {
  const { t = 0, hour = 12, scroll = 0, lift = 0.5 } = opts;
  const { top, bot, n, d } = skyColors(hour);
  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, W, H);
  ctx.clip();

  // небо полосами (пиксельный градиент)
  const bands = 24;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = mix(top, bot, i / (bands - 1));
    ctx.fillRect(dx, dy + Math.floor((i * H) / bands), W, Math.ceil(H / bands) + 1);
  }

  // звёзды и северное сияние — в окремому шарі, що оновлюється 6 разів на секунду
  if (n > 0.15) {
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(nightLayer(W, H, t, scroll, n), dx, dy);
    ctx.globalCompositeOperation = "source-over";
  }

  // солнце / луна
  const horizon = dy + H * (0.5 + lift * 0.14);
  if (n < 0.95 && !opts.noSun) {
    const sx = dx + W * 0.75 - (scroll * 0.01) % W;
    const sy = dy + H * (0.12 + d * 0.3);
    ctx.fillStyle = mix("#fff6c8", "#ffb070", d);
    ctx.globalAlpha = 1 - n;
    for (let y = -6; y <= 6; y++) {
      const w = Math.round(Math.sqrt(36 - y * y));
      ctx.fillRect(Math.floor(sx - w), Math.floor(sy + y), w * 2, 1);
    }
    ctx.globalAlpha = 1;
  }
  if (n > 0.3 && !opts.noSun) {
    const mx = dx + W * 0.2 - (scroll * 0.01) % W, my = dy + H * 0.12;
    ctx.fillStyle = `rgba(240,244,255,${n})`;
    for (let y = -5; y <= 5; y++) {
      const w = Math.round(Math.sqrt(25 - y * y));
      ctx.fillRect(Math.floor(mx - w), Math.floor(my + y), w * 2, 1);
    }
    ctx.fillStyle = mix(top, "#0b1230", 0.3);
    for (let y = -5; y <= 5; y++) {
      const w = Math.round(Math.sqrt(25 - y * y));
      ctx.fillRect(Math.floor(mx - w + 3), Math.floor(my + y - 1), w * 2, 1);
    }
  }

  // горы (3 слоя) и лес: малюються один раз у довгу смугу й далі лише копіюються зі зсувом
  const nq = Math.round(n * 20) / 20, dq = Math.round(d * 20) / 20;
  const ampK = opts.backdrop ? 0.72 : 1;
  const base = `${W}|${Math.round(H)}|${lift}|${opts.backdrop ? 1 : 0}|${nq}|${dq}`;
  for (let li = 0; li < 3; li++) {
    const f = MOUNTAIN_F[li], sx = scroll * f;
    const st = strip("m" + li, base, sx, W, H, (c, X0, w) => drawMountainLayer(c, li, X0, w, H, lift, nq, dq, ampK));
    ctx.drawImage(st.c, Math.floor(sx) - st.x0, 0, W, Math.ceil(H), dx, dy, W, Math.ceil(H));
  }
  const fsx = scroll * 0.6;
  const fst = strip("forest", base, fsx, W, H, (c, X0, w) => drawForestLayer(c, X0, w, H, lift, opts.backdrop, nq, dq));
  ctx.drawImage(fst.c, Math.floor(fsx) - fst.x0, 0, W, Math.ceil(H), dx, dy, W, Math.ceil(H));
  const glow = n > 0.2 ? clamp((n - 0.2) / 0.8, 0, 1) : 0;

  // снег на переднем плане
  const snowY = opts.backdrop ? dy + H * 0.97 : horizon + H * 0.4;
  ctx.fillStyle = mix("#e8f0fb", "#2a3760", n * 0.85);
  ctx.fillRect(dx, snowY, W, dy + H - snowY);
  if (glow > 0) {
    ctx.fillStyle = `rgba(80,255,170,${glow * 0.08})`;
    ctx.fillRect(dx, snowY, W, dy + H - snowY);
  }

  // монорельс
  if (opts.train) drawTrainScene(ctx, dx, dy, W, H, opts, n);

  ctx.restore();
}

function drawTrainScene(ctx, dx, dy, W, H, opts, n) {
  const { t = 0, scroll = 0 } = opts;
  const ty = dy + Math.floor(H * 0.74);
  const p = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.floor(x), Math.floor(y), w, h); };
  // балка
  p(dx, ty + 12, W, 5, mix("#c8d0dc", "#3a4460", n * 0.8));
  p(dx, ty + 12, W, 1, mix("#ffffff", "#5a6a90", n * 0.8));
  p(dx, ty + 17, W, 1, mix("#6b7486", "#1a2036", n * 0.8));
  const off = (scroll * 1.6) % 70;
  for (let x = -off; x < W + 70; x += 70) {
    p(dx + x, ty + 17, 6, H, mix("#b8c0cc", "#2a3350", n * 0.8));
    p(dx + x, ty + 17, 2, H, mix("#dde4ee", "#3a4670", n * 0.8));
  }
  // вагон
  const cw = 76, ch = 24;
  const cx = dx + W / 2 - cw / 2;
  const cy = ty - ch + 12 + (Math.sin(t * 9) > 0.92 ? 1 : 0);
  p(cx + 4, cy, cw - 8, 2, "#e8eef6");
  p(cx, cy + 2, cw, ch - 4, "#f2f5fa");
  p(cx - 4, cy + 6, 4, ch - 10, "#f2f5fa");
  p(cx + cw, cy + 6, 4, ch - 10, "#f2f5fa");
  p(cx, cy + ch - 7, cw, 3, "#c0282d");
  p(cx, cy + ch - 2, cw, 2, "#8a909c");
  const winC = n > 0.4 ? "#ffd27a" : "#3d5a8a";
  for (let i = 0; i < 5; i++) {
    p(cx + 6 + i * 14, cy + 5, 10, 8, winC);
    if (n <= 0.4) p(cx + 7 + i * 14, cy + 6, 3, 2, "#9fc3ef");
  }
  // пассажир-силуэт в одном окне
  p(cx + 36, cy + 8, 4, 5, n > 0.4 ? "#7a5a3a" : "#1b2a44");
  p(cx + 36, cy + 6, 4, 3, n > 0.4 ? "#c08a5a" : "#1b2a44");
  // фары
  p(cx + cw + 2, cy + 10, 2, 3, "#fff6c8");
  if (n > 0.3) {
    const g = ctx.createRadialGradient(cx + cw + 6, cy + 11, 1, cx + cw + 6, cy + 11, 40);
    g.addColorStop(0, `rgba(255,240,200,${0.5 * n})`);
    g.addColorStop(1, "rgba(255,240,200,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx + cw, cy - 30, 60, 80);
  }
}
