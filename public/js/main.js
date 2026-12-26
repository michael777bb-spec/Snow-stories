// Точка входа: меню, выбор карты, подключение
import { TILE, gameHour, makeCanvas, MAX_PLAYERS, escapeHtml, setHourOverride, hash2 } from "./util.js";
import { loadProfile, saveProfile, flushProfile } from "./profile.js";
import { UI, CharEditor, coinHtml, IS_TOUCH } from "./ui.js";
import { installTextures, ico, iconUrl } from "./icons.js";
import { Game, nextAvalanche } from "./game.js";
import { Net, fetchRooms } from "./net.js";
import { buildMap, MAP_INFO } from "./maps.js";
import { OBJ } from "./world.js";
import { drawPanorama } from "./panorama.js";
import { placeBankWidget } from "./bank.js";
const hh = (x, y, s) => Math.floor(hash2(x, y, s) * 1e6);

const $ = (s) => document.querySelector(s);
installTextures();
const profile = loadProfile();
const ui = new UI(profile);
let game = null, net = null, rooms = null, menuAnim = 0, editor = null;

// ---------- фон меню ----------
const bg = $("#menu-bg");
const [bgView, bgCtx] = makeCanvas(320, 180);
let menuLast = 0;
const COARSE = matchMedia("(pointer: coarse)").matches;
function animMenu() {
  if ($("#menu").classList.contains("hidden")) return;
  const now = performance.now();
  // на телефонах фон меню оновлюємо 30 разів на секунду
  if (COARSE && now - menuLast < 30) { menuAnim = requestAnimationFrame(animMenu); return; }
  menuLast = now;
  const t = now / 1000;
  const W = Math.ceil(320 * (innerWidth / innerHeight) / (16 / 9));
  if (bgView.width !== W) bgView.width = W;
  drawPanorama(bgCtx, 0, 0, bgView.width, 180, { t, hour: gameHour(), scroll: t * 8, lift: 0.7 });
  bgCtx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 80; i++) {
    const x = ((i * 97.3 + Math.sin(t * 0.7 + i) * 8 - t * (4 + (i % 5))) % bgView.width + bgView.width) % bgView.width;
    const y = ((i * 53.1 + t * (10 + (i % 7) * 3)) % 180);
    bgCtx.fillRect(Math.floor(x), Math.floor(y), i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1);
  }
  if (bg.width !== bgView.width || bg.height !== 180) { bg.width = bgView.width; bg.height = 180; }
  bg.getContext("2d").drawImage(bgView, 0, 0);
  menuAnim = requestAnimationFrame(animMenu);
}

// ---------- логотип: пиксельный шрифт со снежными шапками и сосульками ----------
function drawLogo() {
  const cv = $("#logo");
  const fs = 16, text = "SNOW STORIES", pad = 6;
  const [m, mctx] = makeCanvas(text.length * fs + pad * 2, fs + pad * 2 + 6);
  mctx.font = `${fs}px Arcade`;
  mctx.textBaseline = "top";
  mctx.fillStyle = "#fff";
  mctx.fillText(text, pad, pad);
  const W = m.width, H = m.height;
  const src = mctx.getImageData(0, 0, W, H).data;
  const A = (x, y) => x >= 0 && y >= 0 && x < W && y < H && src[(y * W + x) * 4 + 3] > 110;
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  const P = (x, y, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); };
  const split = pad + 5 * fs - 4;
  const ice = ["#ffffff", "#ffffff", "#eef9ff", "#d6f0ff", "#bfe6ff", "#a6dcff", "#8fd0ff", "#79c2fb", "#66b3f3", "#58a3ea", "#4b92de", "#4182d0", "#3a74c2", "#3468b4", "#2f5ea8", "#2a549c"];
  const aur = ["#ffffff", "#f4fff9", "#dcfff0", "#c2ffe6", "#a6ffdb", "#8af7cf", "#70ecc5", "#5fe0c0", "#55d2c2", "#4cc3c6", "#46b3ca", "#44a2cc", "#4490cc", "#4880c8", "#4c70c2", "#5062bb"];
  // тень
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A(x, y)) { P(x + 2, y + 2, "#0a1236"); P(x + 1, y + 2, "#0a1236"); }
  // контур
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (A(x, y)) continue;
    if (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1) || A(x - 1, y - 1) || A(x + 1, y + 1) || A(x + 1, y - 1) || A(x - 1, y + 1)) P(x, y, "#0b1440");
  }
  // заливка градиентом
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (A(x, y)) {
    const row = Math.max(0, Math.min(15, y - pad));
    P(x, y, (x > split ? aur : ice)[row]);
    if (!A(x - 1, y) && row > 3) P(x, y, "#ffffff");
  }
  // снежные шапки и сосульки
  for (let x = 0; x < W; x++) for (let y = 1; y < H - 1; y++) {
    if (A(x, y) && !A(x, y - 1)) {
      P(x, y - 1, "#ffffff");
      if (hh(x, y, 4) % 3 === 0) P(x, y - 2, "#ffffff");
      P(x, y, "#e8f6ff");
    }
    if (A(x, y) && !A(x, y + 1) && hh(x, y, 7) % 4 === 0) {
      const len = 1 + (hh(x, y, 9) % 4);
      for (let i = 1; i <= len; i++) P(x, y + i, i === len ? "#ffffff" : "#bfe9ff");
      P(x, y + len + 1, "#0b1440");
    }
  }
}

// ---------- миниатюры карт ----------
const mapCache = {};
function getMap(id) { return (mapCache[id] ||= buildMap(id)); }

function thumb(id) {
  const map = getMap(id);
  const W = 256, H = 132;
  const focus = { amela: [35.5, 24], aurora: [36, 30], winterfell: [40, 24], carnival: [28, 20] }[id];
  const cx = Math.round(focus[0] * TILE - W / 2), cy = Math.round(focus[1] * TILE - H / 2);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = "#e8eef6"; ctx.fillRect(0, 0, W, H);
  if (map.backdrop && cy < map.backdrop.rows * TILE) drawPanorama(ctx, 0, -cy, W, map.backdrop.rows * TILE + 2, { t: 3, hour: 22, scroll: cx, lift: 1 });
  ctx.drawImage(map.ground, cx, cy, W, H, 0, 0, W, H);
  const objs = map.objects.filter((o) => !OBJ[o.type].flat && o.sx + o.sprite.width > cx && o.sx < cx + W && o.sy + o.sprite.height > cy && o.sy < cy + H).sort((a, b) => a.sortY - b.sortY);
  for (const o of objs) ctx.drawImage(o.sprite, o.sx - cx, o.sy - cy);
  // вечерний свет: окна и фонари
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = id === "aurora" ? "#8a9ad8" : id === "winterfell" ? "#a6b4e8" : id === "carnival" ? "#d8b8e8" : "#ffe2c8";
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  for (const o of objs) for (const l of o.lights || []) {
    const gr = ctx.createRadialGradient(l.x - cx, l.y - cy, 0, l.x - cx, l.y - cy, (l.r || 30) * 0.6);
    gr.addColorStop(0, `rgba(${l.c || "255,200,120"},0.35)`); gr.addColorStop(1, `rgba(${l.c || "255,200,120"},0)`);
    ctx.fillStyle = gr; ctx.fillRect(l.x - cx - 40, l.y - cy - 40, 80, 80);
  }
  ctx.globalCompositeOperation = "source-over";
  return c.toDataURL();
}

const thumbs = {};
const TAGS = {
  amela: ["Ялинка", "Ярмарок", "Ставок"],
  aurora: ["Монорейка", "Ковзанка", "Сяйво"],
  winterfell: ["Олені", "Риболовля", "Сяйво"],
  carnival: ["Квести щодня", "Карусель", "P/C"],
};
function renderMaps() {
  const box = $("#maps");
  box.innerHTML = "";
  const max = rooms?.max || MAX_PLAYERS;
  let total = 0;
  for (const id of ["amela", "aurora", "winterfell", "carnival"]) {
    const info = MAP_INFO[id];
    const n = rooms?.rooms?.[id];
    if (n) total += n;
    const full = n >= max;
    const card = document.createElement("button");
    card.className = "map-card" + (full ? " full" : "");
    card.style.setProperty("--accent", info.color);
    const seats = Array.from({ length: max }, (_, i) => `<i class="${n != null && i < n ? "on" : ""}"></i>`).join("");
    card.innerHTML = `
      <div class="map-thumb">
        <img src="${(thumbs[id] ||= thumb(id))}" alt="">
        <div class="map-tags">${TAGS[id].map((t) => `<span>${t}</span>`).join("")}</div>
        <div class="map-name">${escapeHtml(info.name)}${info.sub ? `<small>${escapeHtml(info.sub)}</small>` : ""}</div>
      </div>
      <div class="map-info">
        <div class="map-desc">${escapeHtml(info.desc)}</div>
        <div class="map-foot">
          <div class="seats" title="Гравці на карті">${seats}</div>
          <span class="map-count">${n == null ? "—" : `${n}/${max}`}</span>
          <span class="play">${full ? "Місць немає" : "Грати &gt;"}</span>
        </div>
      </div>`;
    card.onclick = () => { if (!full) play(id); else ui.toast("На карті вже 10 гравців — оберіть іншу"); };
    box.appendChild(card);
  }
  $("#online-total").innerHTML = rooms ? `<i class="live"></i>${total} онлайн` : "";
  $("#menu-wallet").innerHTML = `${ico("wallet")}<span>${profile.coins}</span>`;
}

async function refreshRooms() {
  if ($("#menu").classList.contains("hidden")) return;
  const r = await fetchRooms();
  if (r) { rooms = r; renderMaps(); }
}

// планшети й ноутбуки: якщо меню все ж не влазить по висоті — трохи зменшуємо його
function fitMenu() {
  const m = $("#menu"), parts = [$(".title"), $(".menu-main"), $("#menu-foot")];
  for (const e of parts) e.style.zoom = "";
  if (m.classList.contains("hidden") || innerWidth < 700 || innerHeight < 600) return;
  let k = 1;
  for (let i = 0; i < 6; i++) {
    const over = Math.max(m.scrollHeight - m.clientHeight, ...[...document.querySelectorAll(".menu-left .editor, .menu-right .maps")].map((e) => e.scrollHeight - e.clientHeight));
    if (over <= 1) break;
    k = Math.max(0.55, k * Math.min(0.97, m.clientHeight / (m.clientHeight + over)));
    for (const e of parts) e.style.zoom = k;
  }
}
addEventListener("resize", () => requestAnimationFrame(fitMenu));
$("#menu").addEventListener("click", () => setTimeout(fitMenu, 30));

function showMenu() {
  $("#menu").classList.remove("hidden");
  document.body.classList.remove("in-game");
  $("#game").classList.add("hidden");
  editor = new CharEditor($("#editor"), profile);
  renderMaps();
  refreshRooms();
  cancelAnimationFrame(menuAnim);
  animMenu();
  requestAnimationFrame(fitMenu);
}

function loading(text) {
  $("#loading").classList.toggle("hidden", !text);
  if (text) $("#loading-text").textContent = text;
}

// ---------- игра ----------
async function play(mapId, opts = {}) {
  profile.name = (profile.name || "").trim();
  if (!profile.name) {
    ui.toast("Спершу введіть ім'я персонажа");
    $("#editor input")?.focus();
    return;
  }
  saveProfile(profile);
  document.body.classList.add("in-game");
  if (IS_TOUCH && !opts.arrive) document.documentElement.requestFullscreen?.().catch(() => {});
  loading(opts.arrive ? "Потяг прибуває до " + MAP_INFO[mapId].name + "..." : "Підключення до " + MAP_INFO[mapId].name + "...");
  cancelAnimationFrame(menuAnim);
  $("#menu").classList.add("hidden");
  const canvas = $("#game");
  canvas.classList.remove("hidden");

  net = new Net(mapId, {
    message: (m) => game?.onNet(m),
    disconnected: () => reconnect(),
  });
  game = new Game({ canvas, ui, profile, mapId, net, outdoor: getMap(mapId) });
  ui.attach(game);
  ui.onExit = exitToMenu;
  ui.onTravel = travel;
  setTimeout(placeBankWidget, 50);
  // приїхали потягом — з'являємось на пероні
  const rail = game.outdoor.rail;
  if (opts.arrive && rail) {
    game.player.x = rail.arrive.x; game.player.y = rail.arrive.y; game.player.dir = 0;
    game.placePets(rail.arrive.x, rail.arrive.y);
  }

  const hello = () => ({ name: profile.name, look: profile.look, x: game.player.x, y: game.player.y, sc: game.sceneId });
  net.hello = hello;
  const res = await net.connect(hello);
  loading(null);
  if (res.ok) {
    game.onWelcome(res.welcome);
  } else if (res.reason === "full") {
    exitToMenu();
    ui.toast(`На карті вже ${MAX_PLAYERS} гравців. Оберіть іншу карту.`);
  } else {
    ui.toast("Сервер недоступний — одиночний режим (без мультиплеєра)");
  }
  if (opts.arrive) ui.toast(`Ласкаво просимо до ${MAP_INFO[mapId].name}! Потяг назад — з цього ж перону`);
  else if (IS_TOUCH && innerHeight > innerWidth) ui.toast("Порада: поверніть телефон горизонтально — так зручніше");
}

let reconnecting = false;
async function reconnect() {
  if (reconnecting || !game) return;
  reconnecting = true;
  ui.toast("Зв'язок втрачено, перепідключаємося...");
  for (let i = 0; i < 6 && game; i++) {
    await new Promise((r) => setTimeout(r, 1500 + i * 1500));
    if (!game) break;
    const n2 = new Net(net.room, { message: (m) => game?.onNet(m), disconnected: () => { reconnecting = false; reconnect(); } });
    const res = await n2.connect(net.hello);
    if (res.ok && game) {
      net = n2;
      game.net = n2;
      game.remotes.clear();
      game.houses.clear();
      game.myHouse = null;
      game.onWelcome(res.welcome);
      ui.toast("Знову в мережі!");
      reconnecting = false;
      return;
    }
    if (res.reason === "full") break;
  }
  reconnecting = false;
  if (game) ui.toast("Не вдалося перепідключитися — одиночний режим");
}

// поїздка потягом на іншу карту: нове з'єднання з кімнатою тієї карти
async function travel(mapId) {
  if (!game) return;
  saveProfile(profile);
  game.destroy();
  game = null;
  net?.close();
  net = null;
  ui.closeModal?.();
  await play(mapId, { arrive: true });
}

function exitToMenu() {
  setTimeout(placeBankWidget, 50);
  game?.destroy();
  game = null;
  net?.close();
  net = null;
  ui.detach();
  showMenu();
}

// отладка из консоли: snow.hour(22), snow.game.player
window.snow = { get game() { return game; }, hour: setHourOverride, profile, nextAvalanche };

window.addEventListener("beforeunload", () => net?.close());
// при закрытии вкладки или сворачивании приложения — сразу сохраняем в облако
window.addEventListener("pagehide", () => flushProfile(profile));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushProfile(profile); });
saveProfile(profile);
$("#menu-restore").onclick = () => ui.openRestore(() => { editor = new CharEditor($("#editor"), profile); renderMaps(); });
$("#menu-wallet").onclick = () => ui.openWallet();
document.querySelectorAll("[data-ico]").forEach((e) => (e.innerHTML = ico(e.dataset.ico)));
$("#menu-foot").innerHTML = IS_TOUCH
  ? "Джойстик — ліворуч · Дія та сніжки — праворуч · Чат — кнопка з хмаринкою"
  : ["<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> ходити", "<kbd>E</kbd> дія", "<kbd>Enter</kbd> чат", "<kbd>F</kbd> сніжка", "<kbd>M</kbd> карта", "<kbd>I</kbd> рюкзак", "<kbd>B</kbd> облаштувати будинок"].map((x) => `<span>${x}</span>`).join("");
setInterval(refreshRooms, 6000);
document.fonts?.load("16px Arcade").finally(() => { drawLogo(); showMenu(); });
