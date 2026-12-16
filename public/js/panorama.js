// Панорама: небо, горы, северное сияние, монорельс (вид сбоку)
import { nightness, duskness, mix, rng, hash2, clamp } from "./util.js";

const STARS = (() => {
  const r = rng(4242);
  const a = [];
  for (let i = 0; i < 260; i++) a.push([r() * 4000, r(), r(), r()]);
  return a;
})();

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

  // звёзды
  if (n > 0.15) {
    for (const [sx, sy, b, ph] of STARS) {
      const x = ((sx - scroll * 0.02) % 4000 + 4000) % 4000;
      if (x > W) continue;
      const a = n * (0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + b) + ph * 10))) * (b > 0.85 ? 1 : 0.7);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      const sz = b > 0.93 ? 2 : 1;
      ctx.fillRect(dx + Math.floor(x), dy + Math.floor(sy * H * 0.55), sz, sz);
    }
  }

  // солнце / луна
  const horizon = dy + H * (0.5 + lift * 0.14);
  if (n < 0.95) {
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
  if (n > 0.3) {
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

  // северное сияние
  if (n > 0.2) {
    const a = clamp((n - 0.2) / 0.8, 0, 1);
    ctx.globalCompositeOperation = "lighter";
    const curtains = [
      { base: 0.16, amp: 0.07, len: 0.26, c1: [60, 255, 170], c2: [140, 90, 255], sp: 1 },
      { base: 0.1, amp: 0.05, len: 0.18, c1: [80, 220, 255], c2: [200, 80, 220], sp: -0.7 },
    ];
    for (const cu of curtains) {
      for (let i = 0; i < W; i += 2) {
        const X = i + scroll * 0.04;
        const y0 = H * (cu.base + Math.sin(X * 0.011 + t * 0.15 * cu.sp) * cu.amp + Math.sin(X * 0.031 - t * 0.3) * cu.amp * 0.4);
        const len = H * cu.len * (0.6 + 0.4 * Math.sin(X * 0.017 + t * 0.4 * cu.sp));
        const inten = a * (0.25 + 0.3 * (0.5 + 0.5 * Math.sin(X * 0.05 + t * 0.9 * cu.sp)) + 0.15 * Math.sin(X * 0.21 + t * 2));
        if (inten <= 0.02) continue;
        const steps = 8;
        for (let k = 0; k < steps; k++) {
          const f = k / steps;
          const c = cu.c1.map((v, j) => Math.round(v * (1 - f) + cu.c2[j] * f));
          const al = inten * (k === 0 ? 0.9 : (1 - f) * 0.7);
          ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al})`;
          ctx.fillRect(dx + i, Math.floor(dy + y0 + len * (1 - f) - len / steps), 2, Math.ceil(len / steps) + 1);
        }
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // горы — 3 слоя
  const glow = n > 0.2 ? clamp((n - 0.2) / 0.8, 0, 1) : 0;
  const layers = [
    { f: 0.08, s: 1.3, amp: H * 0.42, base: horizon - H * 0.02, col: mix(mix("#9fb6d6", "#1a2346", n), "#c9a0b8", d * 0.4), snow: mix("#f4f8ff", "#5a6a9a", n * 0.85), line: 0.55 },
    { f: 0.18, s: 4.1, amp: H * 0.34, base: horizon + H * 0.08, col: mix(mix("#6f86ab", "#141c38", n), "#9a6a8a", d * 0.35), snow: mix("#eef4ff", "#4a5a88", n * 0.85), line: 0.5 },
    { f: 0.34, s: 7.7, amp: H * 0.22, base: horizon + H * 0.2, col: mix(mix("#4d6286", "#0e1530", n), "#7a4a6a", d * 0.3), snow: mix("#e8f0fb", "#3e4c78", n * 0.85), line: 0.42 },
  ];
  const ampK = opts.backdrop ? 0.72 : 1;
  for (const L of layers) {
    const amp = L.amp * ampK;
    const lit = mix(L.col, "#ffffff", 0.13), lit2 = mix(L.col, "#ffffff", 0.06), dark = mix(L.col, "#000000", 0.12);
    for (let i = 0; i < W; i++) {
      const X = i + scroll * L.f;
      const h = ridge(X, L.s);
      const slope = h - ridge(X - 1.5, L.s);
      const yTop = Math.floor(L.base - h * amp);
      ctx.fillStyle = L.col;
      ctx.fillRect(dx + i, yTop, 1, dy + H - yTop);
      const band = Math.floor(amp * 0.4);
      const s = slope * 900;
      if (s > 0.15) {
        ctx.fillStyle = s > 0.6 ? lit : lit2; ctx.fillRect(dx + i, yTop, 1, band);
        if (s > 0.6) { ctx.fillStyle = lit2; ctx.fillRect(dx + i, yTop + band, 1, band >> 1); }
      } else if (s < -0.15) {
        ctx.fillStyle = dark; ctx.fillRect(dx + i, yTop, 1, s < -0.6 ? band : band >> 1);
      }
      if (h > L.line) {
        const cap = Math.floor((h - L.line) * amp * 0.9 + hash2(Math.floor(X), 3, L.s * 10) * 3);
        ctx.fillStyle = slope > 0 ? L.snow : mix(L.snow, L.col, 0.3);
        ctx.fillRect(dx + i, yTop, 1, cap);
      }
      if (glow > 0) {
        ctx.fillStyle = `rgba(80,255,170,${glow * 0.07})`;
        ctx.fillRect(dx + i, yTop, 1, 6);
      }
    }
  }

  // лес
  const forestY = opts.backdrop ? dy + H * 0.88 : horizon + H * 0.3;
  const fc = mix(mix("#2a5a4a", "#071510", n), "#3a2a3a", d * 0.3);
  ctx.fillStyle = fc;
  ctx.fillRect(dx, forestY, W, dy + H - forestY);
  for (let i = -10; i < W + 10; i++) {
    const X = Math.floor(i + scroll * 0.6);
    if (hash2(X, 7, 1) < 0.16) {
      const th = 6 + Math.floor(hash2(X, 8, 1) * 12);
      for (let k = 0; k < th; k++) {
        const hw = Math.floor((k / th) * 4) + 1;
        ctx.fillStyle = fc;
        ctx.fillRect(dx + i - hw, forestY - th + k, hw * 2, 1);
        if (k < 2 || (k % 4 === 0)) {
          ctx.fillStyle = mix("#e8f0fb", "#3a4a70", n * 0.85);
          ctx.fillRect(dx + i - hw, forestY - th + k, hw, 1);
        }
      }
    }
  }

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
