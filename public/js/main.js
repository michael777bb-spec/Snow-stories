// Точка входа: меню, выбор карты, подключение
import { TILE, gameHour, makeCanvas, MAX_PLAYERS, escapeHtml, setHourOverride } from "./util.js";
import { loadProfile, saveProfile } from "./profile.js";
import { UI, CharEditor, coinHtml } from "./ui.js";
import { Game } from "./game.js";
import { Net, fetchRooms } from "./net.js";
import { buildMap, MAP_INFO } from "./maps.js";
import { OBJ } from "./world.js";
import { drawPanorama } from "./panorama.js";

const $ = (s) => document.querySelector(s);
const profile = loadProfile();
const ui = new UI(profile);
let game = null, net = null, rooms = null, menuAnim = 0, editor = null;

// ---------- фон меню ----------
const bg = $("#menu-bg");
const [bgView, bgCtx] = makeCanvas(320, 180);
function animMenu() {
  if ($("#menu").classList.contains("hidden")) return;
  const t = performance.now() / 1000;
  const W = Math.ceil(320 * (innerWidth / innerHeight) / (16 / 9));
  if (bgView.width !== W) bgView.width = W;
  drawPanorama(bgCtx, 0, 0, bgView.width, 180, { t, hour: gameHour(), scroll: t * 8, lift: 0.7 });
  bgCtx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 80; i++) {
    const x = ((i * 97.3 + Math.sin(t * 0.7 + i) * 8 - t * (4 + (i % 5))) % bgView.width + bgView.width) % bgView.width;
    const y = ((i * 53.1 + t * (10 + (i % 7) * 3)) % 180);
    bgCtx.fillRect(Math.floor(x), Math.floor(y), i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1);
  }
  bg.width = bgView.width; bg.height = 180;
  bg.getContext("2d").drawImage(bgView, 0, 0);
  menuAnim = requestAnimationFrame(animMenu);
}

// ---------- миниатюры карт ----------
const mapCache = {};
function getMap(id) { return (mapCache[id] ||= buildMap(id)); }

function thumb(id) {
  const map = getMap(id);
  const W = 224, H = 120;
  const focus = { amela: [35.5, 24], aurora: [35.5, 14], winterfell: [40, 24] }[id];
  const cx = Math.round(focus[0] * TILE - W / 2), cy = Math.round(focus[1] * TILE - H / 2);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = "#e8eef6"; ctx.fillRect(0, 0, W, H);
  if (map.backdrop && cy < map.backdrop.rows * TILE) drawPanorama(ctx, 0, -cy, W, map.backdrop.rows * TILE + 2, { t: 3, hour: 22, scroll: cx, lift: 1 });
  ctx.drawImage(map.ground, cx, cy, W, H, 0, 0, W, H);
  const objs = map.objects.filter((o) => !OBJ[o.type].flat && o.sx + o.sprite.width > cx && o.sx < cx + W && o.sy + o.sprite.height > cy && o.sy < cy + H).sort((a, b) => a.sortY - b.sortY);
  for (const o of objs) ctx.drawImage(o.sprite, o.sx - cx, o.sy - cy);
  return c.toDataURL();
}

function renderMaps() {
  const box = $("#maps");
  box.innerHTML = "";
  for (const id of ["amela", "aurora", "winterfell"]) {
    const info = MAP_INFO[id];
    const n = rooms?.rooms?.[id];
    const full = n >= (rooms?.max || MAX_PLAYERS);
    const card = document.createElement("button");
    card.className = "map-card" + (full ? " full" : "");
    card.style.setProperty("--accent", info.color);
    card.innerHTML = `
      <img src="${thumb(id)}" alt="">
      <div class="map-info">
        <div class="map-name">${escapeHtml(info.name)}<small>${escapeHtml(info.sub)}</small></div>
        <div class="map-desc">${escapeHtml(info.desc)}</div>
        <div class="map-count">${n == null ? "Игроки: —" : `Игроки: ${n}/${rooms.max || MAX_PLAYERS}`}${full ? " · заполнена" : ""}</div>
      </div>`;
    card.onclick = () => { if (!full) play(id); else ui.toast("На карте уже 10 игроков — выберите другую"); };
    box.appendChild(card);
  }
  $("#menu-coins").innerHTML = "Монеты: " + coinHtml(profile.coins);
}

async function refreshRooms() {
  if ($("#menu").classList.contains("hidden")) return;
  const r = await fetchRooms();
  if (r) { rooms = r; renderMaps(); }
}

function showMenu() {
  $("#menu").classList.remove("hidden");
  $("#game").classList.add("hidden");
  editor = new CharEditor($("#editor"), profile);
  renderMaps();
  refreshRooms();
  cancelAnimationFrame(menuAnim);
  animMenu();
}

function loading(text) {
  $("#loading").classList.toggle("hidden", !text);
  if (text) $("#loading-text").textContent = text;
}

// ---------- игра ----------
async function play(mapId) {
  profile.name = (profile.name || "").trim();
  if (!profile.name) {
    ui.toast("Сначала введите имя персонажа");
    $("#editor input")?.focus();
    return;
  }
  saveProfile(profile);
  loading("Подключение к " + MAP_INFO[mapId].name + "...");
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

  const hello = () => ({ name: profile.name, look: profile.look, x: game.player.x, y: game.player.y, sc: game.sceneId });
  net.hello = hello;
  const res = await net.connect(hello);
  loading(null);
  if (res.ok) {
    game.onWelcome(res.welcome);
  } else if (res.reason === "full") {
    exitToMenu();
    ui.toast(`На карте уже ${MAX_PLAYERS} игроков. Выберите другую карту.`);
  } else {
    ui.toast("Сервер недоступен — одиночный режим (без мультиплеера)");
  }
}

let reconnecting = false;
async function reconnect() {
  if (reconnecting || !game) return;
  reconnecting = true;
  ui.toast("Связь потеряна, переподключаемся...");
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
      ui.toast("Снова в сети!");
      reconnecting = false;
      return;
    }
    if (res.reason === "full") break;
  }
  reconnecting = false;
  if (game) ui.toast("Не удалось переподключиться — одиночный режим");
}

function exitToMenu() {
  game?.destroy();
  game = null;
  net?.close();
  net = null;
  ui.detach();
  showMenu();
}

// отладка из консоли: snow.hour(22), snow.game.player
window.snow = { get game() { return game; }, hour: setHourOverride, profile };

window.addEventListener("beforeunload", () => net?.close());
setInterval(refreshRooms, 6000);
document.fonts?.load("12px Arcade").finally(() => showMenu());
