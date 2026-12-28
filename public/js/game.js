// Игровой движок: цикл, движение, отрисовка, свет, мультиплеер, работы
import { TILE, clamp, lerp, smooth, makeCanvas, gameHour, nightness, duskness, dist, setServerTime, now as worldNow, DAY_MS, mix, g as gw, PAL, hash2, clockText } from "./util.js";
import { iconCanvas, drawPaperMap } from "./icons.js";
import { getCharSprite, CAX, CAY, drawHeld, ITEMS, itemIcon, ageDrop } from "./sprites.js";
import { T, OBJ, FURN, isSolid, tileAt, makeObject, prepareObject, renderGround, seatFace, furnDims, liftChair, furnIcon, FERRIS, SLIDE, slideHeight } from "./world.js";
import { buildMap, buildInterior, MAP_INFO } from "./maps.js";
import { drawPanorama, skyColors } from "./panorama.js";
import { animalSprite } from "./animals.js";
import { saveProfile, addCoins, invAdd, furnAdd, PET_KINDS, PET_ORDER, petKind } from "./profile.js";
import { sfx } from "./sfx.js";
import { TRAIN, TRAIN_DOORS, trainState, trainSprite, departAt } from "./train.js";
import { bankEarn } from "./bank.js";

const WALK = 56, RUN = 86;
const RIDE_TIME = 12;
// профессии над головой: [он, она, цвет, иконка]
export const ROLES = {
  barista: ["Бариста", "Бариста", "#8a5530", "coin"],
  fisher: ["Рибалка", "Рибачка", "#2f6fa8", "snowball"],
  post: ["Листоноша", "Листоноша", "#2f8f87", "map"],
  herder: ["Оленяр", "Оленярка", "#3f8a4a", "star"],
};
const EMOTES = { music: "♪", heart: "♥", laugh: "ХА-ХА", wave: "Привіт!", star: "★", what: "?", wow: "!", zzz: "Z", cold: "Брр!", dance: "♪" };
// маленькі піксельні малюнки для анімацій емоцій
const BM = {
  heart: [" XX XX ", "XXXXXXX", "XXXXXXX", " XXXXX ", "  XXX  ", "   X   "],
  star: ["   X   ", "  XXX  ", "XXXXXXX", " XXXXX ", " XX XX ", "X     X"],
  flake: ["X  X  X", " X X X ", "  XXX  ", "XXXXXXX", "  XXX  ", " X X X ", "X  X  X"],
};
// шрифт Arcade уже завантажено? (до того таблички не кешуємо)
let FONTS_OK = !document.fonts;
function fontsReady() {
  if (!FONTS_OK && document.fonts.status === "loaded" && document.fonts.check("8px Arcade")) FONTS_OK = true;
  return FONTS_OK;
}

// готові «плями світла» (радіальний градієнт) — малюються з globalAlpha замість нового градієнта щокадру
const LIGHT_SPR = new Map();
function lightSprite(c, r, halo) {
  const key = c + "|" + r + "|" + halo;
  let s = LIGHT_SPR.get(key);
  if (s) return s;
  if (LIGHT_SPR.size > 300) LIGHT_SPR.clear();
  const [cv, x] = makeCanvas(r * 2, r * 2);
  const g = x.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, `rgba(${c},1)`);
  if (!halo) g.addColorStop(0.45, `rgba(${c},0.55)`);
  g.addColorStop(1, `rgba(${c},0)`);
  x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2);
  LIGHT_SPR.set(key, cv);
  return cv;
}

// ---------- лавина й буран ----------
// розклад однаковий для всіх гравців кімнати (від часу сервера): у кожному 15-хвилинному проміжку
// подія буває з імовірністю ~50%; спершу попередження, потім буран, посеред бурану сходить лавина
const AVA = { slot: 900, warn: 45, storm: 110, waveAt: 45, waveDur: 7 };
const MAP_NUM = { amela: 1, aurora: 2, winterfell: 3 };
function avalancheAt(sec, mapId) {
  if (!MAP_NUM[mapId]) return null; // на карнавалі гір немає — і лавин теж
  const slot = Math.floor(sec / AVA.slot);
  for (const k of [slot, slot - 1]) {
    if (hash2(k, MAP_NUM[mapId] || 0, 31) >= 0.5) continue;
    const start = k * AVA.slot + 200 + Math.floor(hash2(k, MAP_NUM[mapId] || 0, 47) * 500);
    const rel = sec - start;
    if (rel >= -AVA.warn && rel < AVA.storm) return { rel, start, phase: rel < 0 ? "warn" : "storm" };
  }
  return null;
}
export function nextAvalanche(sec, mapId) {
  if (!MAP_NUM[mapId]) return null;
  for (let k = Math.floor(sec / AVA.slot); k < Math.floor(sec / AVA.slot) + 40; k++) {
    if (hash2(k, MAP_NUM[mapId] || 0, 31) >= 0.5) continue;
    const start = k * AVA.slot + 200 + Math.floor(hash2(k, MAP_NUM[mapId] || 0, 47) * 500);
    if (start > sec) return start;
  }
  return null;
}

// улюбленці: хаскі (Northland), лисиця (Aurora), вівчарка (Amela) — до трьох, по одному кожного виду
export { PET_KINDS };
const PET_ACTS = ["fetch", "sit", "stand", "spin", "jump", "pet", "treat", "pounce", "guard"];

// улюбленці іншого гравця з його look: нові версії шлють ім'я кожного виду, старі — одного «pet»
function remotePetList(look) {
  if (!look) return [];
  if (PET_ORDER.some((k) => typeof look[PET_KINDS[k].look] === "string")) {
    return PET_ORDER.filter((k) => look[PET_KINDS[k].look]).map((k) => ({ kind: k, name: look[PET_KINDS[k].look] }));
  }
  return look.pet ? [{ kind: petKind(look.petKind), name: look.pet }] : [];
}

// ---------- зимовий карнавал: щоденні квести ----------
// новий квест щодня взимку (1 грудня — кінець лютого) за київським часом; нагорода: +100 сніжинок і +25 P/C у банку Planetar
export const CARNIVAL_REWARD = { coins: 100, pc: 25 };
const CARN_QUESTS = [
  { id: "candy", title: "Льодяники для гостей", text: (n) => `Знайдіть і зберіть ${n} льодяників, розкиданих по карнавалу.`, unit: "льодяників", n: (h) => 8 + Math.floor(h * 5) },
  { id: "lanterns", title: "Вогники свята", text: (n) => `Запаліть усі ${n} паперових ліхтариків довкола площі.`, unit: "ліхтариків", n: () => 6 },
  { id: "slide", title: "Королі гірки", text: (n) => `Скотіться з крижаної гірки ${n} рази.`, unit: "спусків", n: (h) => 3 + Math.floor(h * 3) },
  { id: "targets", title: "Влучний стрілок", text: (n) => `Влучте сніжками в ${n} мішеней у тирі (F або Shift+клік, на телефоні — кнопка сніжки).`, unit: "влучань", n: (h) => 5 + Math.floor(h * 4) },
  { id: "carousel", title: "Веселий круг", text: (n) => `Покатайтеся на каруселі ${n} рази.`, unit: "поїздок", n: (h) => 2 + Math.floor(h * 2) },
  { id: "dance", title: "Зірка сцени", text: (n) => `Станцюйте на сцені ${n} секунд (емоція «Танець» у колесі Q).`, unit: "секунд", n: (h) => 10 + Math.floor(h * 6) },
  { id: "hockey", title: "Хокейний матч", text: (n) => `Закиньте ${n} шайби у ворота на ковзанці (ключки — на стійці біля входу на лід).`, unit: "голів", n: (h) => 2 + Math.floor(h * 2) },
  { id: "gifts", title: "Подарунки ельфів", text: (n) => `Ельфи розгубили ${n} подарунків по всьому карнавалу — знайдіть їх!`, unit: "подарунків", n: () => 5 },
];
let KYIV_FMT;
function kyivDay(ms) {
  if (KYIV_FMT === undefined) {
    KYIV_FMT = null;
    for (const tz of ["Europe/Kyiv", "Europe/Kiev"]) {
      try { KYIV_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }); break; } catch { /* стара база часових поясів */ }
    }
  }
  if (KYIV_FMT) { const k = KYIV_FMT.format(new Date(ms)); if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return k; }
  const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
let CT_CACHE = null;
export function carnivalToday(ms) {
  const sec = Math.floor(ms / 1000);
  if (CT_CACHE && CT_CACHE.sec === sec) return CT_CACHE.v;
  const v = carnivalTodayCalc(ms);
  CT_CACHE = { sec, v };
  return v;
}
function carnivalTodayCalc(ms) {
  const key = kyivDay(ms);
  const [y, m, d] = key.split("-").map(Number);
  const dayNum = Math.round(Date.UTC(y, m - 1, d) / 864e5);
  const winter = m === 12 || m === 1 || m === 2;
  const def = CARN_QUESTS[((dayNum * 5) % CARN_QUESTS.length + CARN_QUESTS.length) % CARN_QUESTS.length];
  return { key, dayNum, winter, def, n: def.n(hash2(dayNum, 7, 5)), month: m, day: d };
}

function emoteState(pl, now) {
  const em = pl.emote;
  if (!em || now >= em.until) return null;
  return { e: em.e, t: now - (em.until - 3) };
}

export class Game {
  constructor({ canvas, ui, profile, mapId, net, outdoor }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.eco = Game.perfMode() === "eco";
    this.ui = ui;
    this.profile = profile;
    this.mapId = mapId;
    this.net = net;
    this.outdoor = outdoor || buildMap(mapId);
    this.scenes = new Map([["out", this.outdoor]]);
    this.sceneId = "out";
    this.map = this.outdoor;
    const sp = this.outdoor.spawn;
    this.player = {
      x: sp.x, y: sp.y, dir: 0, frame: 0, anim: 0, moving: false, vx: 0, vy: 0,
      sit: null, held: "", heldUntil: 0, speedUntil: 0, warmth: 85, emote: null, bubble: null,
    };
    this.remotes = new Map();
    this.houses = new Map();
    this.myHouse = null;
    this.pendingHouse = null;
    this.keys = new Set();
    this.parts = [];
    this.snowballs = [];
    this.footprints = [];
    this.flakes = [];
    this.npcs = new Map();
    this.time = 0;
    this.cutscene = null;
    this.build = null;
    this.mouse = { x: 0, y: 0, active: false, down: false };
    this.touchVec = { x: 0, y: 0 };
    this.lastSend = 0;
    this.lastSentKey = "";
    this.returnPos = null;
    this.jobs = { rinkNext: -1, rinkCount: 0, piles: [], shovel: null, fishing: null, parcel: null, feedAt: 0, lastFootX: 0, lastFootY: 0 };
    this.current = null;
    this.running = true;
    this.coldWarned = 0;
    this.camX = 0; this.camY = 0;

    for (let i = 0; i < 160; i++) this.flakes.push({ x: Math.random() * 2000, y: Math.random() * 2000, z: 0.3 + Math.random() * 0.9, ph: Math.random() * 6.28 });
    this.initNpcs("out", this.outdoor);
    if (this.outdoor.jobs?.shovel) for (let i = 0; i < 8; i++) this.spawnPile();
    // карта кешируется между играми — возвращаем домам цвета по умолчанию
    for (const o of this.outdoor.objects) if (o.houseId) {
      o._def = o._def || { wall: o.wall, roof: o.roof };
      if (o.wall !== o._def.wall || o.roof !== o._def.roof) { o.wall = o._def.wall; o.roof = o._def.roof; prepareObject(o); }
    }
    this.paperMap = outdoor?._paper || drawPaperMap(this.outdoor);
    this.outdoor._paper = this.paperMap;
    this.touchRun = false;
    this.touchUI = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    // улюбленці, що ходять за гравцем (до трьох, по одному кожного виду)
    this.pets = new Map();
    for (const pp of this.myPets()) if (pp.at === "me") this.pets.set(pp.kind, this.newPetState(pp.kind));
    this.placePets(sp.x, sp.y);
    this.applyPetLook();
    this.lastShovel = -99;
    this.vignette = null;
    this.giftFx = [];
    this.floats = [];

    [this.view, this.vctx] = makeCanvas(320, 180);
    [this.light, this.lctx] = makeCanvas(320, 180);
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.bindInput();
    this.last = performance.now();
    this._raf = requestAnimationFrame((t) => this.tick(t));
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("keydown", this._kd);
    window.removeEventListener("keyup", this._ku);
    window.removeEventListener("blur", this._blur);
  }

  // ---------- економний режим для телефонів ----------
  // eco: 30 кадрів/с і менша роздільність полотна (піксель-арт однаково чіткий), батарея та процесор відпочивають
  static perfMode() {
    const v = localStorage.getItem("snow.perf");
    if (v === "eco" || v === "smooth") return v;
    return matchMedia("(pointer: coarse)").matches ? "eco" : "smooth";
  }
  setPerf(mode) {
    localStorage.setItem("snow.perf", mode);
    this.eco = mode === "eco";
    this.resize();
  }

  // ---------- размеры ----------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.eco ? 1.5 : 2);
    const w = Math.floor(window.innerWidth * dpr), h = Math.floor(window.innerHeight * dpr);
    this.canvas.width = w; this.canvas.height = h;
    this.dpr = dpr;
    this.zoom = Math.max(2, Math.round(Math.min(w / (28 * TILE), h / (17 * TILE))));
    this.vw = Math.ceil(w / this.zoom); this.vh = Math.ceil(h / this.zoom);
    this.view.width = this.vw; this.view.height = this.vh;
    this.light.width = this.vw; this.light.height = this.vh;
    this.vctx.imageSmoothingEnabled = false;
    this.ctx.imageSmoothingEnabled = false;
  }

  // ---------- ввод ----------
  bindInput() {
    const typing = (e) => {
      // поля всередині Shadow DOM (вікно банку Planetar) — справжня ціль у composedPath
      const t = (e.composedPath && e.composedPath()[0]) || e.target;
      if (t && t.closest && t.closest("[data-planetar-bank]")) return true;
      if (e.target && e.target.hasAttribute && e.target.hasAttribute("data-planetar-bank")) return true;
      return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    this._kd = (e) => {
      if (!this.running || typing(e)) return;
      const k = e.key.toLowerCase();
      if (this.ui.onGameKey(e, k)) return;
      if (this.player.wheel && [" ", "e", "у", "v", "м", "enter"].includes(k)) { e.preventDefault(); if (!this.keys.has(k)) this.toggleWheelView(); this.keys.add(k); return; }
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (this.cutscene) {
        if ((k === "escape" || k === " " || k === "e" || k === "у" || k === "enter") && this.cutscene.t > 1.2 && this.cutscene.type !== "fade") this.cutscene.t = this.cutscene.dur ?? 1e9;
        return;
      }
      if (!this.keys.has(k) && (k === "e" || k === "у")) this.onInteractKey();
      if (!this.keys.has(k) && (k === "f" || k === "а")) this.throwSnowball();
      if (k === "r" || k === "к") { if (this.build) this.rotateBuild(); }
      if (k === "c" || k === "с") { if (this.build) this.cycleVariant(); }
      if ((k === "delete" || k === "backspace") && this.build) this.returnTarget();
      this.keys.add(k);
    };
    this._ku = (e) => this.keys.delete(e.key.toLowerCase());
    this._blur = () => this.keys.clear();
    window.addEventListener("keydown", this._kd);
    window.addEventListener("keyup", this._ku);
    window.addEventListener("blur", this._blur);
    const pos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * this.dpr;
      this.mouse.y = (e.clientY - r.top) * this.dpr;
      this.mouse.active = true;
    };
    this.canvas.addEventListener("mousemove", pos);
    this.canvas.addEventListener("mouseleave", () => (this.mouse.active = false));
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("mousedown", (e) => {
      pos(e);
      if (this.build) { this.buildClick(e.button === 2); return; }
      if (e.button === 0 && e.shiftKey) this.throwSnowball(true);
    });
  }
  held(...ks) { return ks.some((k) => this.keys.has(k)); }

  // ---------- главный цикл ----------
  tick(now) {
    if (!this.running) return;
    // економний режим: не частіше 30 разів на секунду
    if (this.eco && now - this.last < 1000 / 30 - 4) { this._raf = requestAnimationFrame((t) => this.tick(t)); return; }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    try {
      this.update(dt);
      if (!this.running) return; // гру замінено (поїздка на іншу карту)
      this.render();
    } catch (err) {
      console.error(err);
    }
    this._raf = requestAnimationFrame((t) => this.tick(t));
  }

  update(dt) {
    this.time += dt;
    const p = this.player;
    if (this.cutscene) { this.updateCutscene(dt); if (!this.running) return; }
    else if (p.lift) this.updateLift(dt);
    else if (p.ride) this.updateDescent(dt);
    else this.updatePlayer(dt);
    this.updatePet(dt);
    this.updateTrain(dt);
    this.updateAvalanche(dt);
    if (this.map.carnival) { this.updateCarnival(dt); this.updateHockey(dt); }
    this.updateWarmth(dt);
    this.updateJobs(dt);
    this.updateRemotes(dt);
    this.updateNpcs(dt);
    this.updateParticles(dt);
    this.updateGiftFx(dt);
    if (p.held && this.time > p.heldUntil) p.held = "";
    if (p.emote && this.time > p.emote.until) p.emote = null;
    if (p.bubble && this.time > p.bubble.until) p.bubble = null;
    this.sendState();
    this.ui.updateHud(this);
  }

  // ---------- игрок ----------
  inputVec() {
    let x = 0, y = 0;
    if (this.held("a", "arrowleft", "ф")) x -= 1;
    if (this.held("d", "arrowright", "в")) x += 1;
    if (this.held("w", "arrowup", "ц")) y -= 1;
    if (this.held("s", "arrowdown", "ы", "і")) y += 1;
    x += this.touchVec.x; y += this.touchVec.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    if (this.ui.blocksMovement()) return { x: 0, y: 0 };
    return { x, y };
  }

  blocked(x, y) {
    const m = this.map;
    const pts = [[x - 5, y - 3], [x + 5, y - 3], [x - 5, y], [x + 5, y]];
    for (const [px, py] of pts) {
      if (isSolid(m, px, py)) return true;
      if (m.dyn) {
        const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
        if (m.dyn[ty * m.w + tx]) return true;
      }
    }
    return false;
  }

  updatePlayer(dt) {
    const p = this.player;
    // карусель і гірка ведуть персонажа самі (він там «сидить»)
    if (p.carnRide) { this.updateCarnRide(dt); return; }
    if (p.wheel) { this.updateWheel(dt); return; }
    const iv = this.inputVec();
    const has = Math.abs(iv.x) + Math.abs(iv.y) > 0.05;
    if (this.jobs.fishing) {
      if (has) { this.jobs.fishing = null; this.ui.toast("Вудку змотано"); }
      else return;
    }
    if (p.sit) {
      this.current = null;
      this.ui.setPrompt("[E] Встати");
      if (has) this.standUp();
      else return;
    }
    if (p.buried) {
      this.current = null; p.moving = false; p.vx = p.vy = 0;
      this.ui.setPrompt("Вас засипало снігом!");
      return;
    }
    if (p.climb) {
      this.updateClimb(dt, has);
      return;
    }

    if (p.sleep) {
      this.current = null; p.moving = false;
      const { n, total, need } = this.sleepCount();
      this.ui.setPrompt(this.isNightHour() ? (total > 1 ? `Ви спите… сплять ${n} з ${total} (треба ${need}) · E — прокинутися` : "Ви спите… · E — прокинутися") : "Уже ранок! · E — встати");
      if (has) { this.wakeUp(); return; }
      // одиночна гра: ніч мине сама
      if (!this.net?.online && this.isNightHour() && this.time - p.sleep.t0 > 3.5 && !this.cutscene) {
        const dh = (7 - gameHour() + 24) % 24;
        setServerTime(worldNow() + Math.round((dh / 24) * DAY_MS));
        this.nightSkipped({ total: 1 });
      }
      return;
    }
    const onIce = tileAt(this.map, p.x, p.y) === T.ICE;
    const cold = this.avalanche?.phase === "storm" && this.isOutside() ? 0.6 : 1; // проти вітру йти важко
    const boost = this.time < p.speedUntil ? 1.3 : 1;
    const running = this.held("shift") || this.touchRun;
    if (onIce) {
      p.vx += iv.x * 260 * dt; p.vy += iv.y * 260 * dt;
      const f = Math.pow(0.4, dt);
      p.vx *= f; p.vy *= f;
      const sp = Math.hypot(p.vx, p.vy), max = 135 * boost * 1.35; // ковзани є в усіх із самого початку
      if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
    } else {
      const sp = (running ? RUN : WALK) * cold * boost * (p.mount ? 1.8 : 1);
      p.vx = iv.x * sp; p.vy = iv.y * sp;
    }
    const nx = p.x + p.vx * dt;
    // если персонаж всё-таки оказался внутри препятствия — даём из него выйти
    const stuck = this.blocked(p.x, p.y);
    if (stuck || !this.blocked(nx, p.y)) p.x = nx; else p.vx = onIce ? -p.vx * 0.3 : 0;
    const ny = p.y + p.vy * dt;
    if (stuck || !this.blocked(p.x, ny)) p.y = ny; else p.vy = onIce ? -p.vy * 0.3 : 0;

    const ax = has ? iv.x : p.vx, ay = has ? iv.y : p.vy;
    if (has || (onIce && Math.hypot(p.vx, p.vy) > 15)) {
      if (Math.abs(ax) > Math.abs(ay)) p.dir = ax < 0 ? 1 : 2;
      else if (Math.abs(ay) > 0.01) p.dir = ay < 0 ? 3 : 0;
    }
    const speed = Math.hypot(p.vx, p.vy);
    p.moving = speed > 8;
    p.skate = onIce;
    if (p.moving) p.anim += dt * (onIce ? (has ? 5 : 0) : speed / WALK * 8);
    p.frame = p.moving ? Math.floor(p.anim) % 4 : 0;
    if (onIce && !has) p.frame = 0;
    if (p.moving && p.held === "" && this.jobs.parcel) p.held = "parcel";

    // следы на снегу
    if (p.moving && this.sceneId === "out") this.addFootprint(p.x, p.y, p.dir, onIce);

    // взаимодействие
    this.current = this.findInteraction();
    if (this.build) this.ui.setPrompt("");
    else if (this.jobs.shovel) this.ui.setPrompt("Прибираємо сніг...", this.jobs.shovel.t / 1.2);
    else if (p.mount) this.ui.setPrompt(this.rideThrough(this.current) ? "[E] " + this.promptFor(this.current) + " верхи" : "[E] Злізти з оленя");
    else if (this.current) this.ui.setPrompt("[E] " + this.promptFor(this.current));
    else if (this.map.train) {
      const e = this.trainElapsed(), dest = this.map.train.from === "amela" ? "Northland" : "Amela";
      this.ui.setPrompt(e < 0 ? `Відправлення до ${dest} через ${Math.ceil(-e)} с` : e < TRAIN.ride ? `У дорозі до ${dest} · ще ${Math.max(1, Math.ceil(TRAIN.ride - e))} с` : `Прибуваємо до ${dest}`);
    } else this.ui.setPrompt("");
  }

  addFootprint(x, y, dir, ice) {
    const j = this.jobs;
    if (Math.hypot(x - j.lastFootX, y - j.lastFootY) < 7) return;
    j.lastFootX = x; j.lastFootY = y;
    const t = tileAt(this.map, x, y);
    if (t !== T.SNOW && t !== T.DEEP && !(ice && t === T.ICE)) return;
    j.side = !j.side;
    const horiz = dir === 1 || dir === 2;
    this.footprints.push({ x: x + (horiz ? 0 : j.side ? -2 : 2), y: y - 1 + (horiz ? (j.side ? -1 : 1) : 0), t: this.time, ice, horiz, sc: this.sceneId });
    if (!ice) sfx("step");
    if (this.footprints.length > 500) this.footprints.shift();
  }

  // ---------- взаимодействия ----------
  findInteraction() {
    const p = this.player;
    const fx = p.x, fy = p.y - 4;
    let best = null, bd = 1e9;
    const consider = (it, d) => { if (d < bd) { bd = d; best = it; } };
    for (const it of this.map.interacts) {
      const d = dist(fx, fy, it.x, it.y);
      if (d < it.r + 8) consider(it, d);
    }
    const objs = this.sceneObjects();
    for (const o of objs) {
      const def = OBJ[o.type];
      if (o.type === "clantern" && this.map.carnival) {
        const i = this.map.carnival.lanterns.findIndex((l) => l.tx === o.x && l.ty === o.y);
        const d = dist(fx, fy, o.px + 8, o.py + 18);
        if (i >= 0 && d < 22 && !this.carnivalState().lit.includes(i)) consider({ kind: "lantern", i }, d + 1);
        continue;
      }
      if (o.type === "xtree" && this.sceneId === "out") {
        const d = dist(fx, fy, o.px + 24, o.py + 34);
        if (d < 30) consider({ kind: "climb", o }, d + 2);
        continue;
      }
      if (!def.sit && !def.sleep) continue;
      const cx = o.px + o.fw * 8, cy = o.py + o.fh * 8;
      const d = Math.max(0, Math.abs(fx - cx) - o.fw * 8) + Math.max(0, Math.abs(fy - cy) - o.fh * 8);
      if (d < 12) consider({ kind: def.sleep ? "sleep" : "sit", o }, d + 2);
    }
    // двері потяга на пероні
    const rail = this.map.rail;
    if (rail && this.sceneId === "out") {
      const st = trainState(worldNow() / 1000, rail.stopX);
      if (st.state === "boarding") for (const off of TRAIN_DOORS) {
        const d = dist(fx, fy, st.x + off, rail.platformY);
        if (d < 22) consider({ kind: "train", st }, d);
      }
    }
    // тварини й люди
    for (const nn of this.npcs.get(this.sceneId) || []) {
      if (nn.hidden) continue;
      const d = dist(fx, fy + 4, nn.x, nn.y);
      // машиніст за дверима кабіни: з ним говорять від дверей (пріоритет над кріслами поруч)
      if (nn.talk && d < 26) consider({ kind: "talk", npc: nn }, d + 3);
      if (nn.kind === "reindeer" && d < 20) consider({ kind: "ride", npc: nn }, d + 1);
      // приручити можна вид, якого у вас ще немає (двох однакових — ні)
      if ((nn.kind === "husky" || nn.tame) && d < 18 && !this.petInfo(petKind(nn.kind))) consider({ kind: "tame", npc: nn }, d + 1);
    }
    for (const [k, pet] of this.pets) {
      const d = dist(fx, fy + 4, pet.x, pet.y);
      if (d < 18) consider({ kind: "petpet", pet: k }, d + 3);
    }
    if (this.sceneId === "out") {
      for (const pile of this.jobs.piles) {
        const d = dist(fx, fy, pile.x, pile.y);
        if (d < 20) consider({ kind: "pile", pile }, d);
      }
    }
    return best;
  }

  promptFor(it) {
    switch (it.kind) {
      case "house": {
        const h = this.houses.get(it.house);
        if (this.jobs.parcel && this.jobs.parcel.house === it.house) return `Доставити посилку (будинок №${it.num})`;
        if (!h) return this.myHouse ? `Переїхати в будинок №${it.num} (вільний)` : `Заселитися в будинок №${it.num} (вільний)`;
        if (this.isMine(h)) return `Увійти додому (№${it.num})`;
        if (this.isMate(h)) return `Увійти додому (№${it.num}, ви сусід)`;
        if (this.isGuest(h) || !this.net?.online) return `Зайти в гості — будинок №${it.num}, ${gw("господар", "господиня", this.ownerLook(h))}: ${h.name}`;
        return `Постукати — будинок №${it.num}, ${gw("господар", "господиня", this.ownerLook(h))}: ${h.name}`;
      }
      case "door": return it.place === "forest" ? `Піти в похід: ${it.name}` : `Увійти: ${it.name}`;
      case "exit": return this.map.forest ? "Повернутися в селище" : "Вийти надвір";
      case "station": return it.label;
      case "telescope": return "Дивитися на гори";
      case "shop": return it.label;
      case "barista": return "Стати до кавомашини (робота)";
      case "fish": return this.jobs.fishing ? "Підсікти!" : "Порибалити";
      case "post": return this.jobs.parcel ? "Посилка вже у вас" : "Взяти посилку для доставки";
      case "reindeer": return this.time < this.jobs.feedAt ? "Олені ситі (зачекайте)" : "Погодувати оленів (+3)";
      case "sit": return "Сісти";
      case "rent": return it.label;
      case "lift": return it.label;
      case "ride": return "Покататися на олені";
      case "tame": return `Приручити ${PET_KINDS[petKind(it.npc.kind)].acc}`;
      case "petpet": return `Грати з ${this.petInfo(it.pet)?.name || "улюбленцем"}`;
      case "shelter": {
        const list = this.myPets();
        if (list.length !== 1) return "Притулок для улюбленців";
        const pt = list[0];
        return pt.at === "shelter" ? `Забрати ${pt.name} з притулку` : `Залишити ${pt.name} у притулку`;
      }
      case "sleep": return "Поспати";
      case "climb": return "Залізти на ялинку";
      case "cashier": return "Каса: запитати про квитки";
      case "routemap": return "Подивитися карту залізниці";
      case "train": return `Сісти в потяг до ${this.map.rail.destName} (відправлення через ${Math.max(1, Math.ceil(it.st.left))} с)`;
      case "timetable": return "Розклад потягів";
      case "talk": return it.npc.talk === "host" ? "Квест дня від ведучої" : it.npc.talk === "conductor" ? "Попросити чаю в провідниці" : "Поговорити з машиністом";
      case "lantern": return "Запалити ліхтарик";
      case "hockey": return this.player.hk ? "Хокей: повернути ключку" : "Хокей: взяти ключку";
      case "carousel": return "Покататися на каруселі";
      case "ferris": return "Сісти в кабінку колеса огляду";
      case "slide": return "Піднятися й скотитися з гірки";
      case "pile": return "Прибрати сніг (тримати E, +3)";
    }
    return it.label || "";
  }

  isMine(h) { return h && (h.owner === this.net?.id || h.owner === "me"); }
  isMate(h) { return !!(h && this.net?.id != null && (h.mates || []).includes(this.net.id)); }
  isGuest(h) { return !!(h && this.net?.id != null && (h.guests || []).includes(this.net.id)); }
  mateHouse() { for (const [id, h] of this.houses) if (this.isMate(h)) return id; return null; }

  // господар відповідає на стук: guest / mate / deny / revoke
  answerKnock(house, id, role) {
    this.net?.send({ t: "admit", house, id, role });
  }

  onInteractKey() {
    if (this.build) return;
    if (this.player.wheel) { this.toggleWheelView(); return; }
    if (this.player.hk && this.puckMine()) { this.shootPuck(false); return; }
    if (this.player.carnRide) return;
    if (this.player.sit) { this.standUp(); return; }
    if (this.player.sleep) { this.wakeUp("Ви прокинулися"); return; }
    if (this.player.climb) { this.climbDown(); return; }
    if (this.player.mount && !this.rideThrough(this.current)) { this.dismount(true); return; }
    if (this.jobs.fishing) { this.hookFish(); return; }
    const it = this.current;
    if (!it) return;
    const p = this.player;
    switch (it.kind) {
      case "door": this.enterScene(it.to, { tx: it.tx, ty: it.ty }); break;
      case "exit":
        if (this.map.train && this.trainElapsed() >= 0) { this.ui.toast("Двері зачинені — потяг у дорозі"); sfx("error"); break; }
        if (this.avalanche && !this.map.forest) this.ui.toast("Обережно: надворі буран і лавина! Краще перечекати всередині");
        this.exitInterior(); break;
      case "train": this.boardTrain(it.st); break;
      case "timetable": this.showTimetable(); break;
      case "talk": this.talkTo(it.npc); break;
      case "cabdoor": this.switchScene(it.to, 8 * TILE + 8, 4 * TILE + 8); this.ui.toast("Машиніст дозволив зазирнути до кабіни. Сідайте в крісло помічника!"); break;
      case "cabback": this.switchScene(it.to, 2 * TILE + 8, 4 * TILE + 8); break;
      case "house": this.houseDoor(it); break;
      case "station": this.startRide(it.dir); break;
      case "telescope": this.cutscene = { type: "view", t: 0, scroll: p.x * 2 }; break;
      case "shop": this.ui.openShop(it.shop, this.map.name); break;
      case "barista": this.ui.openBarista(); break;
      case "fish": this.startFishing(it); break;
      case "post": this.takeParcel(); break;
      case "reindeer": this.feedReindeer(); break;
      case "sit": this.sitOn(it.o); break;
      case "climb": this.climbUp(it.o); break;
      case "lantern": this.lightLantern(it.i); break;
      case "hockey": if (this.player.hk) this.returnStick(); else this.ui.openHockey(this); break;
      case "carousel": this.startCarnRide("carousel"); break;
      case "slide": this.startCarnRide("slide"); break;
      case "ferris": this.boardWheel(); break;
      case "cashier": this.talkTo(this.npcs.get(this.sceneId)?.find((n) => n.talk === "cashier") || { talk: "cashier" }); break;
      case "routemap": this.ui.openRouteMap(); break;
      case "rent": this.startDescent(it.gear); break;
      case "lift": this.startLift(it.dir); break;
      case "ride": this.mountDeer(it.npc); break;
      case "tame": this.ui.openTame((name) => this.tamePet(name, petKind(it.npc.kind)), petKind(it.npc.kind)); break;
      case "petpet": {
        const k = it.pet;
        if (this.petInfo(k)) this.ui.openPetMenu(this.petInfo(k), (a) => (a === "release" ? this.releasePet(k) : this.petAction(k, a)), this.petSitting(k));
        break;
      }
      case "shelter": this.shelterAction(); break;
      case "sleep": this.sleep(it.o); break;
      case "pile": this.jobs.shovel = { pile: it.pile, t: 0 }; break;
    }
  }

  // встать: возвращаемся туда, откуда сели, или в ближайшую свободную точку рядом
  standUp() {
    const p = this.player;
    if (!p.sit) return;
    const b = p.sit.back;
    p.sit = null;
    if (!this.blocked(b.x, b.y)) { p.x = b.x; p.y = b.y; return; }
    const ox = p.x, oy = p.y;
    for (let r = 8; r <= 64; r += 4) {
      for (let a = 0; a < 16; a++) {
        const ang = Math.PI / 2 + (a * Math.PI) / 8;
        const x = ox + Math.cos(ang) * r, y = oy + Math.sin(ang) * r;
        if (!this.blocked(x, y)) { p.x = x; p.y = y; return; }
      }
    }
  }

  sitOn(o) {
    const p = this.player;
    if (p.sit) return;
    const back = this.blocked(p.x, p.y) ? { x: p.x, y: p.y + 12 } : { x: p.x, y: p.y };
    let sx = o.px + o.fw * 8;
    if (o.fw > 1) sx = clamp(p.x, o.px + 8, o.px + o.fw * 16 - 8);
    const face = seatFace(o);
    p.sit = { o, back, face };
    sfx("sit");
    p.x = sx;
    if (o.fh > 1) { p.y = clamp(back.y, o.py + 14, o.py + o.fh * 16 - 4); p.dir = { down: 0, left: 1, up: 3, right: 2 }[face]; p.vx = p.vy = 0; p.moving = false; return; }
    p.y = face === "up" ? o.py + o.fh * 16 - 7 : face === "down" ? o.py + o.fh * 16 - 3 : o.py + o.fh * 16 - 4;
    p.dir = { down: 0, left: 1, right: 2, up: 3 }[face] ?? 0;
    p.vx = p.vy = 0; p.moving = false;
  }

  // ---------- лижі та санки ----------
  startDescent(gear) {
    const ski = this.outdoor.ski;
    if (!ski) return;
    const p = this.player;
    this.dismount();
    p.sit = null;
    p.ride = { gear, vy: 30 };
    p.x = ski.start.x; p.y = ski.start.y; p.dir = 0; p.vx = 0;
    this.ui.toast(gear === "ski" ? "Лижі! ← → — кермувати, ↑ — гальмувати" : "Санки! ← → — кермувати, ↑ — гальмувати");
    sfx("throw");
  }

  updateDescent(dt) {
    const p = this.player, r = p.ride, ski = this.outdoor.ski;
    const iv = this.inputVec();
    const max = r.gear === "ski" ? 180 : 140, acc = r.gear === "ski" ? 140 : 105;
    r.vy = Math.min(max, r.vy + acc * dt);
    if (iv.y < -0.3) r.vy = Math.max(25, r.vy - 280 * dt);
    const steer = (r.gear === "ski" ? 125 : 85) * iv.x;
    p.vx += (steer - p.vx) * Math.min(1, dt * 6);
    const ok = (x, y) => { const t = tileAt(this.map, x, y); return t === T.PISTE || t === T.PLAZA; };
    let nx = p.x + p.vx * dt;
    const ny = p.y + r.vy * dt;
    if (!ok(nx - 4, ny) || !ok(nx + 4, ny)) { nx = p.x; p.vx = -p.vx * 0.4; r.vy *= 0.9; }
    p.x = nx; p.y = ny;
    p.dir = Math.abs(p.vx) > 50 ? (p.vx < 0 ? 1 : 2) : 0;
    p.moving = true; p.frame = 0;
    if (Math.random() < dt * (r.vy / 6)) this.parts.push({ type: "snow", x: p.x + (Math.random() - 0.5) * 10, y: p.y - 2, vx: (Math.random() - 0.5) * 50 - p.vx * 0.3, vy: -Math.random() * 40, t: 0, life: 0.45 });
    this.current = null;
    this.ui.setPrompt("");
    if (p.y >= ski.endY) {
      p.ride = null;
      p.vx = p.vy = 0;
      p.x = clamp(p.x, ski.finish.x - 50, ski.finish.x + 50); p.y = ski.finish.y;
      p.moving = false;
      this.earn(3, r.gear === "ski" ? "спуск на лижах" : "спуск на санках");
    }
  }

  // ---------- крісельний підйомник ----------
  startLift(dir) {
    const p = this.player;
    this.dismount();
    p.sit = null;
    p.lift = { t: 0, dur: 11, dir };
    sfx("sit");
  }

  updateLift(dt) {
    const p = this.player, f = p.lift, L = this.outdoor.lift;
    f.t += dt;
    const u = clamp(f.t / f.dur, 0, 1);
    const from = f.dir === "up" ? L.y1 : L.y0, to = f.dir === "up" ? L.y0 : L.y1;
    p.x = L.x + (f.dir === "up" ? -6 : 6);
    p.y = lerp(from, to, u);
    p.dir = f.dir === "up" ? 3 : 0;
    p.moving = false;
    this.current = null;
    this.ui.setPrompt(f.dir === "up" ? "Підйомник везе нагору..." : "Підйомник везе вниз...");
    if (u >= 1) {
      p.lift = null;
      const e = f.dir === "up" ? L.top : L.bottom;
      p.x = e.x; p.y = e.y; p.dir = 0;
      this.ui.toast(f.dir === "up" ? "Лижна база: беріть лижі чи санки!" : "Ви біля фінішу траси");
    }
  }

  // ---------- зимовий карнавал ----------
  carnivalToday() { return carnivalToday(worldNow()); }
  // стан квесту на сьогодні (у профілі; щодня — новий)
  carnivalState() {
    const td = this.carnivalToday();
    let c = this.profile.carnival;
    if (!c || c.day !== td.key) {
      c = this.profile.carnival = { day: td.key, q: td.def.id, n: td.n, prog: 0, coins: false, bank: false, lit: [], got: [] };
      saveProfile(this.profile);
    }
    c.lit = c.lit || []; c.got = c.got || [];
    return Object.assign(c, { def: td.def, winter: td.winter, today: td });
  }
  carnivalDone() { const c = this.carnivalState(); return c.prog >= c.n; }

  progressQuest(kind, amt = 1) {
    const c = this.carnivalState();
    if (!c.winter || c.q !== kind || c.prog >= c.n) return;
    const before = Math.floor(c.prog);
    c.prog = Math.min(c.n, c.prog + amt);
    saveProfile(this.profile);
    if (c.prog >= c.n) {
      sfx("e_star");
      this.ui.toast(`Квест «${c.def.title}» виконано! Ведуча Соломія чекає біля дошки квестів з нагородою`);
    } else if (Math.floor(c.prog) !== before && kind !== "dance") this.ui.toast(`${c.def.title}: ${Math.floor(c.prog)}/${c.n}`);
  }

  // льодяники й подарунки сьогоднішнього дня (однакові місця в усіх гравців)
  carnivalItems() {
    const c = this.carnivalState();
    if (!c.winter || (c.q !== "candy" && c.q !== "gifts")) return [];
    const key = c.day + c.q;
    if (this._carnItemsKey !== key) {
      this._carnItemsKey = key;
      const m = this.map, [ax, ay, bx, by] = m.carnival.area, out = [];
      let seed = c.today.dayNum * 7919 + (c.q === "gifts" ? 13 : 7);
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let tries = 0; out.length < c.n && tries < 4000; tries++) {
        const tx = Math.floor(ax + rnd() * (bx - ax)), ty = Math.floor(ay + rnd() * (by - ay));
        if (m.solid[ty * m.w + tx]) continue;
        const x = tx * TILE + 8, y = ty * TILE + 10;
        if (out.some((o) => dist(o.x, o.y, x, y) < 5 * TILE)) continue;
        out.push({ i: out.length, x, y, kind: c.q });
      }
      this._carnItems = out;
    }
    return this._carnItems.filter((it) => !c.got.includes(it.i));
  }

  lightLantern(i) {
    const c = this.carnivalState();
    if (c.lit.includes(i)) return;
    c.lit.push(i);
    saveProfile(this.profile);
    this.applyLanterns();
    sfx("spark");
    for (let k = 0; k < 10; k++) { const l = this.map.carnival.lanterns[i]; this.parts.push({ type: "spark", x: l.x + 5, y: l.y - 18, vx: (Math.random() - 0.5) * 50, vy: -Math.random() * 40, t: 0, life: 0.6 }); }
    this.progressQuest("lanterns");
  }
  // світло запалених ліхтариків (бачить лише той, хто запалив)
  applyLanterns() {
    const cm = this.map.carnival; if (!cm) return;
    const lit = this.carnivalState().lit;
    for (const o of this.map.objects) {
      if (o.type !== "clantern") continue;
      const i = cm.lanterns.findIndex((l) => l.tx === o.x && l.ty === o.y);
      o._lit = lit.includes(i);
      o.lights = o._lit ? [{ x: o.px + 13, y: o.py - 6, r: 40, c: "255,160,90", flicker: true }] : [];
    }
  }

  // карусель і крижана гірка
  startCarnRide(kind) {
    const p = this.player;
    if (p.carnRide || p.mount || p.climb) return;
    const o = this.map.objects.find((x) => x.type === (kind === "carousel" ? "carousel" : "iceslide"));
    if (!o) return;
    p.sit = null;
    p.carnRide = { kind, o, t: 0, back: { x: p.x, y: p.y } };
    sfx(kind === "carousel" ? "ride" : "throw");
    if (kind === "carousel") this.ui.toast("Кружляємо! Карусель зупиниться сама");
  }

  updateCarnRide(dt) {
    const p = this.player, R = p.carnRide, o = R.o;
    R.t += dt;
    this.current = null; p.vx = p.vy = 0;
    this.ui.setPrompt(R.kind === "carousel" ? "Карусель кружляє..." : "Ух!");
    if (R.kind === "carousel") {
      // їдемо на коникові по колу
      const a = this.time * 1.4, cx = o.px + 40, cy = o.sy + 60;
      p.x = cx + Math.cos(a) * 30; p.y = cy + Math.sin(a) * 8 + 2;
      p.sit = { o: null, back: R.back, face: Math.sin(a) > 0 ? (Math.cos(a) > 0 ? "left" : "left") : "right" };
      p.dir = Math.sin(a) > 0 ? 1 : 2;
      if (R.t > 5) { p.sit = null; p.carnRide = null; p.x = R.back.x; p.y = R.back.y; p.dir = 0; this.progressQuest("carousel"); this.ui.toast("Яка весела поїздка!"); }
      return;
    }
    // гірка: сходами на вежу, жолобом униз (плавно сходить до землі) і далі по льодяній доріжці
    const g = o.py + 32 - 1, bx = o.px + SLIDE.towerX + 14, x0 = o.px + SLIDE.chuteX0;
    const CLIMB = 1.3, SEAT = 0.35, SLIDE_T = 1.15, RUN = 1.1;
    p.moving = false;
    if (R.t < CLIMB) {
      const u = R.t / CLIMB;
      p.sit = null; p.x = bx; p.y = g + 2 - u * (SLIDE.top + 2); p.dir = 3; p.moving = true; p.anim += dt * 9; p.frame = Math.floor(p.anim) % 4;
      return;
    }
    if (R.t < CLIMB + SEAT) {
      const u = (R.t - CLIMB) / SEAT;
      p.x = lerp(bx, x0 + 2, u); p.y = g - SLIDE.top - 3; p.dir = 2;
      p.sit = u > 0.5 ? { o: null, back: R.back, face: "right" } : null;
      return;
    }
    if (R.t < CLIMB + SEAT + SLIDE_T) {
      const k = (R.t - CLIMB - SEAT) / SLIDE_T, u = Math.min(1, k * k * 0.55 + k * 0.45);
      p.x = x0 + 2 + u * (SLIDE.chuteLen - 2); p.y = g - slideHeight(u) - 3 * (1 - u); p.dir = 2;
      p.sit = { o: null, back: R.back, face: "right" };
      if (!R.whoosh && u > 0.05) { R.whoosh = true; sfx("throw"); }
      if (Math.random() < 0.6) this.parts.push({ type: "snow", x: p.x - 6, y: p.y - 2, vx: -30 - Math.random() * 30, vy: -Math.random() * 20, t: 0, life: 0.35 });
      return;
    }
    // по льоду: швидкість спадає, потім встаємо
    const k = Math.min(1, (R.t - CLIMB - SEAT - SLIDE_T) / RUN);
    p.x = x0 + SLIDE.chuteLen + 4 + 100 * (1 - (1 - k) * (1 - k)); p.y = g;
    p.sit = k < 0.85 ? { o: null, back: R.back, face: "right" } : null; p.dir = 2;
    if (k < 0.7 && Math.random() < 0.5) this.parts.push({ type: "snow", x: p.x - 4, y: p.y - 1, vx: -20 - Math.random() * 20, vy: -Math.random() * 15, t: 0, life: 0.3 });
    if (k >= 1) {
      p.sit = null; p.carnRide = null; p.dir = 0;
      this.progressQuest("slide");
    }
  }

  // ---------- хокей на ковзанці ----------
  hockey() {
    const R = this.map.carnival?.rink;
    if (!this.hk) this.hk = { r: 0, b: 0, seq: 0, puck: null, reported: -1, changed: 0, noTake: 0, sendT: 0 };
    if (R && !this.hk.puck) this.hk.puck = { x: R.cx, y: R.cy, vx: 0, vy: 0, c: 0 };
    return this.hk;
  }
  myNetId() { return this.net?.online ? this.net.id : -1; }
  puckMine() { const H = this.hk; return !!(H && H.puck && H.puck.c && H.puck.c === this.myNetId()); }
  // де лезо ключки в гравця (туди «прилипає» шайба)
  bladePos(pl, self) {
    const d = self ? pl.dir : pl.d | 0;
    const o = [[5, 4], [-12, 1], [12, 1], [-5, -6]][d] || [5, 4];
    return { x: pl.x + o[0], y: pl.y + o[1] };
  }
  sendPuck(extra = {}) {
    const P = this.hk.puck;
    if (!this.net?.online) return;
    this.net.send({ t: "puck", x: Math.round(P.x), y: Math.round(P.y), vx: Math.round(P.vx), vy: Math.round(P.vy), c: P.c ? 1 : 0, ...extra });
  }

  joinHockey(team) {
    const p = this.player;
    this.dismount(); p.sit = null;
    p.hk = team;
    this.hockey();
    this.sendState();
    sfx("buy");
    this.ui.toast(`Ви граєте за ${team === "r" ? "червоних" : "синіх"}! Підведіть ключку до шайби, ${this.touchUI ? "кнопка «Удар»" : "F / E"} — кидок. ${team === "r" ? "Ваші ворота — ліві, бийте в праві" : "Ваші ворота — праві, бийте в ліві"}`);
  }
  returnStick(note) {
    const p = this.player;
    if (!p.hk) return;
    if (this.puckMine()) { const P = this.hk.puck; P.c = 0; P.vx = P.vy = 0; this.sendPuck(); }
    p.hk = "";
    this.ui.toast(note || "Ключку повернуто на стійку");
  }

  shootPuck(toMouse) {
    const H = this.hockey(), P = H.puck, p = this.player;
    if (!this.puckMine()) {
      const B = this.bladePos(p, true);
      if (!P.c && dist(B.x, B.y, P.x, P.y) < 14) this.takePuck(); else return;
    }
    let dx, dy;
    if (toMouse && this.mouse.active) { dx = this.camX + this.mouse.x / this.zoom - P.x; dy = this.camY + this.mouse.y / this.zoom - P.y; }
    else {
      const iv = this.inputVec();
      if (Math.hypot(iv.x, iv.y) > 0.3) { dx = iv.x; dy = iv.y; }
      else { const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][p.dir]; dx = d[0]; dy = d[1]; }
    }
    const l = Math.hypot(dx, dy) || 1, sp = 270;
    P.c = 0; P.vx = (dx / l) * sp + (p.vx || 0) * 0.3; P.vy = (dy / l) * sp + (p.vy || 0) * 0.3;
    H.noTake = this.time + 0.4; H.changed = this.time;
    sfx("hit");
    for (let k = 0; k < 6; k++) this.parts.push({ type: "snow", x: P.x, y: P.y, vx: (Math.random() - 0.5) * 50, vy: -Math.random() * 30, t: 0, life: 0.3 });
    this.sendPuck();
  }
  takePuck(steal) {
    const H = this.hk, P = H.puck;
    P.c = this.myNetId(); P.vx = P.vy = 0; H.changed = this.time;
    sfx("click");
    this.sendPuck(steal ? { steal: 1 } : {});
  }

  onPuck(m) {
    const H = this.hockey(), me = this.myNetId();
    H.seq = m.seq;
    // своє ж повідомлення (ведення чи удар) — локальна шайба вже там, де треба
    if (m.by === me && m.by !== 0) return;
    const was = H.puck?.c || 0;
    H.puck = { x: m.x, y: m.y, vx: m.vx, vy: m.vy, c: m.c || 0 };
    if ((m.c || 0) !== was || !m.c) H.changed = this.time;
  }

  onGoal(m) {
    const H = this.hockey(), R = this.map.carnival?.rink, me = this.myNetId();
    H.seq = m.seq; H.r = m.score.r; H.b = m.score.b;
    if (R) H.puck = { x: R.cx, y: R.cy, vx: 0, vy: 0, c: 0 };
    H.noTake = this.time + 1.2;
    H.fx = { t: this.time, team: m.team, name: (m.own ? "автогол: " : "") + (m.name || (m.team === "r" ? "червоні" : "сині")), win: m.win, score: m.score };
    if (R && this.sceneId === "out" && dist(this.player.x, this.player.y, R.cx, R.cy) < 420) {
      sfx("horn", 0.7);
      const gx = m.team === "r" ? R.x1 - 6 : R.x0 + 6;
      for (let k = 0; k < 40; k++) this.parts.push({ type: "fw", x: gx, y: R.cy, vx: (Math.random() - 0.5) * 140, vy: -Math.random() * 120, t: 0, life: 1 + Math.random() * 0.6, c: m.team === "r" ? "255,90,90" : "110,160,255" });
    }
    const tn = m.team === "r" ? "червоні" : "сині";
    this.ui.addChat({ sys: true, text: `Хокей: ГОЛ ${m.team === "r" ? "червоних" : "синіх"}!${m.name ? ` ${m.own ? "Автогол — " : ""}${m.name}` : ""} — рахунок ${m.score.r}:${m.score.b}` });
    if (m.by === me && !m.own) { this.earn(5, "гол у хокеї"); this.progressQuest("hockey"); }
    if (m.win) {
      this.ui.toast(`Матч завершено: перемогли ${m.win === "r" ? "червоні" : "сині"} ${m.score.r}:${m.score.b}! Новий матч — з рахунку 0:0`);
      if (this.player.hk === m.win) this.earn(10, "перемога в хокейному матчі");
      H.r = 0; H.b = 0;
    }
  }

  // гол зараховує сервер (щоб не було подвійних); без мережі — рахуємо самі
  reportGoal(team) {
    const H = this.hk;
    if (H.reported === H.seq) return;
    H.reported = H.seq;
    if (this.net?.online) { this.net.send({ t: "goal", team, seq: H.seq }); return; }
    if (!this.player.hk) return;
    const sc = { r: H.r + (team === "r" ? 1 : 0), b: H.b + (team === "b" ? 1 : 0) };
    const win = sc[team] >= 5 ? team : null;
    this.onGoal({ team, by: -1, name: this.profile.name, own: this.player.hk !== team, score: sc, seq: H.seq + 1, win });
  }

  updateHockey(dt) {
    const R = this.map.carnival?.rink;
    if (!R || this.sceneId !== "out") return;
    const H = this.hockey(), P = H.puck, p = this.player, me = this.myNetId();
    // пішли з ковзанки з ключкою — повертаємо її
    if (p.hk && (p.x < R.area[0] || p.x > R.area[2] || p.y < R.area[1] || p.y > R.area[3])) this.returnStick("Ключку повернуто на стійку — хокей лише на ковзанці");
    if (P.c && P.c === me) {
      // ведемо шайбу
      const B = this.bladePos(p, true);
      P.x = clamp(B.x, R.x0 + 3, R.x1 - 3); P.y = clamp(B.y, R.y0 + 2, R.y1 - 2);
      if (this.time > H.sendT + 0.09 && (Math.abs(P.x - (H.sx || 0)) > 1 || Math.abs(P.y - (H.sy || 0)) > 1)) { H.sendT = this.time; H.sx = P.x; H.sy = P.y; this.sendPuck(); }
    } else if (P.c) {
      const r = this.remotes.get(P.c);
      if (r && r.hk) { const B = this.bladePos(r, false); P.x += (clamp(B.x, R.x0 + 3, R.x1 - 3) - P.x) * Math.min(1, dt * 14); P.y += (clamp(B.y, R.y0 + 2, R.y1 - 2) - P.y) * Math.min(1, dt * 14); }
      else if (!r) P.c = 0;
    } else {
      // шайба ковзає льодом, відбивається від бортів, а в ворота — заїжджає
      P.x += P.vx * dt; P.y += P.vy * dt;
      const k = Math.exp(-0.6 * dt); P.vx *= k; P.vy *= k;
      if (Math.hypot(P.vx, P.vy) < 4) P.vx = P.vy = 0;
      if (P.y < R.y0) { P.y = R.y0; P.vy = Math.abs(P.vy) * 0.75; sfx("clack", 0.3); }
      if (P.y > R.y1) { P.y = R.y1; P.vy = -Math.abs(P.vy) * 0.75; sfx("clack", 0.3); }
      const inMouth = Math.abs(P.y - R.cy) < R.goal;
      if (P.x < R.x0 + R.depth) {
        if (inMouth && P.x < R.x0 + R.depth - 3) { P.x = Math.max(P.x, R.x0 + 2); P.vx = 0; P.vy *= 0.5; this.reportGoal("b"); }
        else if (!inMouth && Math.abs(P.y - R.cy) < R.goal + 4) { P.vy = (P.y > R.cy ? 1 : -1) * Math.abs(P.vy || 20) * 0.7; if (P.x < R.x0 + R.depth - 3) P.x = R.x0 + R.depth - 3; }
        else if (P.x < R.x0) { P.x = R.x0; P.vx = Math.abs(P.vx) * 0.75; sfx("clack", 0.3); }
      }
      if (P.x > R.x1 - R.depth) {
        if (inMouth && P.x > R.x1 - R.depth + 3) { P.x = Math.min(P.x, R.x1 - 2); P.vx = 0; P.vy *= 0.5; this.reportGoal("r"); }
        else if (!inMouth && Math.abs(P.y - R.cy) < R.goal + 4) { P.vy = (P.y > R.cy ? 1 : -1) * Math.abs(P.vy || 20) * 0.7; if (P.x > R.x1 - R.depth + 3) P.x = R.x1 - R.depth + 3; }
        else if (P.x > R.x1) { P.x = R.x1; P.vx = -Math.abs(P.vx) * 0.75; sfx("clack", 0.3); }
      }
    }
    // підбір і відбір шайби ключкою
    if (p.hk && !p.sit && !this.puckMine() && this.time > H.noTake) {
      const B = this.bladePos(p, true);
      if (dist(B.x, B.y, P.x, P.y) < 9) {
        if (!P.c) this.takePuck(false);
        else if (this.time - H.changed > 0.7) this.takePuck(true);
      }
    }
  }

  // шайба: тінь, чорний диск із відблиском
  drawPuck(v, X, Y) {
    const P = this.hk.puck, x = X(P.x), y = Y(P.y);
    v.fillStyle = "rgba(40,60,110,0.3)"; v.fillRect(x - 3, y + 1, 7, 2);
    v.fillStyle = "#0b0d14"; v.fillRect(x - 3, y - 2, 7, 3); v.fillRect(x - 2, y - 3, 5, 5);
    v.fillStyle = "#3a3f52"; v.fillRect(x - 1, y - 3, 3, 1);
  }

  // ключка в руках і кольорове коло команди під ногами
  drawHockeyRing(v, x, y, team) {
    v.fillStyle = team === "r" ? "rgba(230,60,60,0.75)" : "rgba(60,120,240,0.75)";
    for (let k = 0; k < 28; k++) { const a = (k / 28) * Math.PI * 2; v.fillRect(Math.round(x + Math.cos(a) * 9), Math.round(y + Math.sin(a) * 3.5), 1, 1); }
  }
  drawStick(v, pl, X, Y, dir, team) {
    const fx = X(pl.x), fy = Y(pl.y);
    const H = [[5, -12], [-4, -12], [4, -12], [-4, -13]][dir], B = [[5, 4], [-11, 1], [11, 1], [-5, -6]][dir];
    const hx = fx + H[0], hy = fy + H[1], bx = fx + B[0], by = fy + B[1];
    const n = Math.max(Math.abs(bx - hx), Math.abs(by - hy));
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = Math.round(hx + (bx - hx) * u), y = Math.round(hy + (by - hy) * u);
      v.fillStyle = "#1b1f2e"; v.fillRect(x - 1, y, 3, 1);
      v.fillStyle = u > 0.7 ? (team === "r" ? "#d63c3c" : "#3d6ed9") : "#c9a27a"; v.fillRect(x, y, 1, 1);
    }
    const bl = dir === 1 ? -1 : 1;
    v.fillStyle = "#1b1f2e";
    if (dir === 0 || dir === 3) v.fillRect(bx - 2, by, 6, 2);
    else v.fillRect(Math.min(bx, bx + bl * 5), by, 6, 2);
  }

  // ---------- колесо огляду ----------
  wheelInfo() {
    const o = this.map.objects.find((x) => x.type === "ferris");
    if (!o) return null;
    return { o, cx: o.sx + FERRIS.hx, cy: o.sy + FERRIS.hy, R: FERRIS.R, n: FERRIS.n, w: (Math.PI * 2) / FERRIS.period };
  }
  // кут кабінки k зараз (однаковий у всіх гравців — від серверного часу); π/2 — внизу
  cabinAngle(W, k, ms = worldNow()) { return ((ms / 1000) * W.w) % (Math.PI * 2) + (k * Math.PI * 2) / W.n; }
  cabinPos(W, k, ms) { const a = this.cabinAngle(W, k, ms); return { a, x: W.cx + Math.cos(a) * W.R, y: W.cy + Math.sin(a) * W.R }; }

  boardWheel() {
    const W = this.wheelInfo(), p = this.player;
    if (!W || p.wheel || p.carnRide) return;
    // сідаємо в кабінку, що зараз найближче до майданчика
    let best = 0, bd = 1e9;
    for (let k = 0; k < W.n; k++) {
      let d = this.cabinAngle(W, k) - Math.PI / 2;
      d = ((d % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
      if (Math.abs(d) < bd) { bd = Math.abs(d); best = k; }
    }
    let rel = this.cabinAngle(W, best) - Math.PI / 2;
    rel = ((rel % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    this.dismount();
    p.sit = null;
    p.wheel = { k: best, t: 0, dur: (Math.PI * 2 - rel) / W.w, view: true, back: { x: p.x, y: p.y } };
    this._aerial = null;
    sfx("sit");
    this.ui.toast("Кабінка рушила! E / пробіл — перемкнути вигляд");
  }

  toggleWheelView() {
    const w = this.player.wheel;
    if (!w) return;
    w.view = !w.view;
    sfx("click");
  }

  updateWheel(dt) {
    const p = this.player, w = p.wheel, W = this.wheelInfo();
    w.t += dt;
    p.vx = p.vy = 0; p.moving = false; p.dir = 0;
    this.current = null;
    const c = this.cabinPos(W, w.k);
    p.x = c.x; p.y = c.y + 30;
    const hgt = Math.round(((1 - Math.sin(c.a)) / 2) * 34);
    this.ui.setPrompt(w.view ? `Висота ${hgt} м · E — вигляд збоку` : `Колесо огляду · E — вигляд з кабінки`);
    if (w.t >= w.dur) {
      p.wheel = null;
      p.x = W.cx; p.y = W.o.py + 2 * TILE + 10; p.dir = 0;
      this.ui.toast("Яке видовище! Кабінка повернулася на майданчик");
      this.progressQuest("wheel");
    }
  }

  // вигляд з кабінки: каркас, скло з відблисками, лавка, гравець (і сусіди по кабінці) збоку, а за склом — карнавал і гори
  renderWheelView(hour) {
    const v = this.vctx, vw = this.vw, vh = this.vh, W = this.wheelInfo(), w = this.player.wheel;
    const c = this.cabinPos(W, w.k);
    const h = (1 - Math.sin(c.a)) / 2;
    const night = nightness(hour);
    const sway = Math.round(Math.sin(this.time * 1.3) * 1.5);
    // небо й гори
    const hor = Math.round(vh * (0.56 - 0.26 * h));
    const H2 = Math.round(vh * 1.3);
    drawPanorama(v, 0, hor - Math.round(H2 * 0.5), vw, H2, { t: this.time, hour, scroll: this.player.wheel.k * 300 + this.time * 3, lift: 0 });
    // карнавал унизу в перспективі
    const A = this.aerialMap(hour);
    const nearY = A.y0 + 10, farY = A.y1, cxN = W.cx, cxF = this.map.w * TILE / 2;
    const wN = 200 + h * 180, wF = this.map.w * TILE * 1.05;
    for (let yy = hor; yy < vh; yy++) {
      const d = (yy - hor + 1) / (vh - hor);
      const u = Math.pow(1 - d, 2.2);
      const sy = Math.round(lerp(nearY, farY, u)) - A.y0;
      const sw = lerp(wN, wF, u), sx = lerp(cxN, cxF, u) - sw / 2;
      if (sy < 0 || sy >= A.c.height) continue;
      v.drawImage(A.c, sx, sy, sw, 1, 0, yy, vw, 1);
    }
    // серпанок біля обрію
    const gr = v.createLinearGradient(0, hor - 4, 0, hor + 26);
    gr.addColorStop(0, `rgba(${night > 0.5 ? "30,40,90" : "220,232,250"},0.75)`); gr.addColorStop(1, `rgba(${night > 0.5 ? "30,40,90" : "220,232,250"},0)`);
    v.fillStyle = gr; v.fillRect(0, hor - 4, vw, 30);
    for (const f of this.flakes) {
      const fx = (((f.x - this.time * 6 * f.z) % vw) + vw) % vw, fy = (((f.y + this.time * (12 + f.z * 16)) % vh) + vh) % vh;
      v.fillStyle = "rgba(255,255,255,0.8)"; v.fillRect(Math.floor(fx), Math.floor(fy), 1, 1);
    }
    // кабінка
    const cabCols = ["#d63c3c", "#3d7fd9", "#4caf6a", "#e0a020", "#d25a9c", "#e0793a", "#7b4fcf", "#2f8f87"];
    const col = cabCols[w.k % cabCols.length];
    const shade = night > 0.4 ? 0.55 : 1;
    const dark = (hex, k) => { const n = parseInt(hex.slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`; };
    const wx0 = Math.round(vw * 0.06), wx1 = Math.round(vw * 0.94), wy0 = Math.round(vh * 0.1) + sway, wy1 = Math.round(vh * 0.66) + sway, rr = 8;
    // стіни довкола вікна
    v.fillStyle = dark(col, 0.55 * shade);
    v.fillRect(0, 0, vw, wy0); v.fillRect(0, wy1, vw, vh - wy1); v.fillRect(0, wy0, wx0, wy1 - wy0); v.fillRect(wx1, wy0, vw - wx1, wy1 - wy0);
    for (let k = 0; k < rr; k++) { const cut = Math.round(rr - Math.sqrt(rr * rr - (rr - k) * (rr - k))); v.fillRect(wx0, wy0 + k, cut, 1); v.fillRect(wx1 - cut, wy0 + k, cut, 1); v.fillRect(wx0, wy1 - 1 - k, cut, 1); v.fillRect(wx1 - cut, wy1 - 1 - k, cut, 1); }
    // скло: легкий відтінок, відблиски, іній у кутках
    v.fillStyle = "rgba(170,210,255,0.08)"; v.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    v.fillStyle = "rgba(255,255,255,0.10)";
    for (let k = 0; k < 2; k++) { const bx0 = wx0 + 18 + k * 26 + ((this.time * 4) % 6); for (let y = wy0; y < wy1; y++) v.fillRect(Math.round(bx0 + (wy1 - y) * 0.5), y, 7 - k * 3, 1); }
    v.fillStyle = "rgba(255,255,255,0.55)";
    for (let k = 0; k < 26; k++) { const a = hash2(k, 3, 9), b2 = hash2(k, 5, 9); v.fillRect(wx0 + 2 + Math.round(a * a * 18), wy1 - 3 - Math.round(b2 * b2 * 12), 1, 1); v.fillRect(wx1 - 3 - Math.round(b2 * b2 * 18), wy0 + 2 + Math.round(a * a * 10), 1, 1); }
    // рама й імпости
    v.fillStyle = "#c8ced8"; v.fillRect(wx0 - 2, wy0 - 2, wx1 - wx0 + 4, 2); v.fillRect(wx0 - 2, wy1, wx1 - wx0 + 4, 3); v.fillRect(wx0 - 2, wy0, 2, wy1 - wy0); v.fillRect(wx1, wy0, 2, wy1 - wy0);
    v.fillStyle = "#8a93a3"; const mx = Math.round((wx0 + wx1) / 2); v.fillRect(mx - 1, wy0, 3, wy1 - wy0); v.fillRect(wx0, Math.round(wy0 + (wy1 - wy0) * 0.18), wx1 - wx0, 2);
    v.fillStyle = "#ffffff"; v.fillRect(wx0 - 2, wy0 - 2, wx1 - wx0 + 4, 1);
    // стеля з плафоном, підлога, лавка з подушкою
    v.fillStyle = dark(col, 0.85 * shade); v.fillRect(0, 0, vw, 6 + sway);
    v.fillStyle = night > 0.4 ? "#ffe9a8" : "#f2f2f2"; v.fillRect(mx - 10, 2 + sway, 20, 3);
    const by = Math.round(vh * 0.8) + sway;
    v.fillStyle = "#2a2e38"; v.fillRect(0, by + 10, vw, vh - by - 10);
    v.fillStyle = dark("#8a5a3b", shade); v.fillRect(Math.round(vw * 0.03), by, Math.round(vw * 0.94), 10);
    v.fillStyle = dark("#c9a27a", shade); v.fillRect(Math.round(vw * 0.03), by, Math.round(vw * 0.94), 2);
    v.fillStyle = dark(col, 0.9 * shade); v.fillRect(Math.round(vw * 0.05), by - 4, Math.round(vw * 0.9), 5);
    // вигляд «через плече»: свій персонаж великим планом зі спини ліворуч унизу, сусіди по кабінці — праворуч, усі дивляться у вікно
    const mates = [];
    for (const r of this.remotes.values()) if (r.sc === "out" && r.a === "wheel" + w.k) mates.push(r);
    const drawBack = (look, x, scale, turn) => {
      const spr = getCharSprite(look, 3, 0, true, false);
      const sw = spr.width * scale, sh = spr.height * scale;
      const bob = Math.round(Math.sin(this.time * 1.3 + x) * 1);
      const yTop = Math.round(vh - sh * 0.9) + sway + bob;
      v.drawImage(spr, Math.round(x - sw / 2), yTop, sw, sh);
      void turn;
    };
    const big = Math.max(3, Math.round(vh / 58));
    mates.slice(0, 2).forEach((r, i) => drawBack(r.look, vw * (0.8 - i * 0.2), big - 1, -1));
    drawBack(this.profile.look, vw * (this.touchUI ? 0.34 : 0.24), big, 1);
    // увечері в кабінці напівтемно — пасажирів видно силуетами
    if (night > 0.4) { v.fillStyle = "rgba(10,14,40,0.2)"; v.fillRect(0, Math.round(vh * 0.4), vw, vh); }
    if (night > 0.4) { v.fillStyle = "rgba(10,14,40,0.25)"; v.fillRect(0, 0, vw, vh); }
    // на екран
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.view, 0, 0, vw * this.zoom, vh * this.zoom);
    const Wc = this.canvas.width, Hc = this.canvas.height;
    const fs = Math.max(12, Math.round(this.zoom * 3.2));
    const fadeA = Math.max(0, 1 - w.t / 0.6, (w.t - (w.dur - 0.6)) / 0.6);
    if (fadeA > 0) { ctx.fillStyle = `rgba(5,8,20,${clamp(fadeA, 0, 1)})`; ctx.fillRect(0, 0, Wc, Hc); }
    this.text(ctx, "Колесо огляду", Wc / 2, Hc * 0.05 + fs * 1.2, fs, "#ffffff");
    this.text(ctx, `Висота ${Math.round(h * 34)} м${mates.length ? ` · у кабінці: ${mates.map((r) => r.name).slice(0, 2).join(", ")}` : ""}`, Wc / 2, Hc * 0.05 + fs * 2.6, fs * 0.65, "#bfe9ff");
  }

  // карнавал «з висоти» для вигляду з колеса (перемальовується раз на кілька секунд)
  aerialMap(hour) {
    const W = this.wheelInfo();
    if (this._aerial && this.time - this._aerial.t < 4) return this._aerial;
    const map = this.map, y0 = Math.max(0, W.o.py), y1 = map.h * TILE;
    const cw = map.w * TILE, ch = y1 - y0;
    const prev = this._aerial;
    const [c, ctx] = prev && prev.c.width === cw && prev.c.height === ch ? [prev.c, prev.c.getContext("2d")] : makeCanvas(cw, ch);
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(map.ground, 0, y0, cw, ch, 0, 0, cw, ch);
    const objs = map.objects.filter((o) => !OBJ[o.type].flat && o.sy + o.sprite.height > y0 && o.type !== "ferris").sort((a, b) => a.sortY - b.sortY);
    for (const o of objs) ctx.drawImage(o.sprite, o.sx, o.sy - y0);
    for (const r of this.remotes.values()) if (r.sc === "out" && !String(r.a).startsWith("wheel") && r.a !== "lift") { const spr = getCharSprite(r.look, r.d | 0, 0, false, false); ctx.drawImage(spr, r.x - CAX, r.y - CAY - y0); }
    const night = nightness(hour);
    if (night > 0.05) {
      ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = `rgba(${Math.round(255 - night * 170)},${Math.round(255 - night * 160)},${Math.round(255 - night * 90)},1)`; ctx.fillRect(0, 0, cw, ch);
      ctx.globalCompositeOperation = "lighter";
      for (const o of objs) for (const l of o.lights || []) {
        const gr = ctx.createRadialGradient(l.x, l.y - y0, 0, l.x, l.y - y0, (l.r || 30) * 0.8);
        gr.addColorStop(0, `rgba(${l.c || "255,200,120"},${0.45 * night})`); gr.addColorStop(1, `rgba(${l.c || "255,200,120"},0)`);
        ctx.fillStyle = gr; ctx.fillRect(l.x - 60, l.y - y0 - 60, 120, 120);
      }
      ctx.globalCompositeOperation = "source-over";
    }
    this._aerial = { c, y0, y1, t: this.time };
    return this._aerial;
  }

  updateCarnival(dt) {
    if (!this._carnInit) {
      this._carnInit = true;
      this.applyLanterns();
      const c = this.carnivalState();
      setTimeout(() => this.ui.toast(c.winter ? `Квест дня: «${c.def.title}». ${c.def.text(c.n)} Нагорода — у ведучої Соломії біля воріт` : "Карнавал відпочиває до зими: щоденні квести — з 1 грудня до кінця лютого"), 900);
    }
    const p = this.player, c = this.carnivalState();
    if (!c.winter || this.sceneId !== "out") return;
    // збирання льодяників і подарунків
    for (const it of this.carnivalItems()) {
      if (dist(p.x, p.y - 4, it.x, it.y) < 13) {
        c.got.push(it.i);
        sfx("coin");
        for (let k = 0; k < 8; k++) this.parts.push({ type: "spark", x: it.x, y: it.y - 6, vx: (Math.random() - 0.5) * 50, vy: -Math.random() * 50, t: 0, life: 0.5 });
        this.progressQuest(it.kind);
      }
    }
    // танець на сцені
    const st = this.map.carnival.stage, es = emoteState(p, this.time);
    if (c.q === "dance" && es?.e === "dance" && p.x > st[0] && p.x < st[2] && p.y > st[1] && p.y < st[3] + 8) this.progressQuest("dance", dt);
  }

  // нагорода: сніжинки одразу, P/C — через банк Planetar (якщо не вийшло — можна повторити)
  async claimCarnival() {
    const c = this.carnivalState();
    if (!c.winter || c.prog < c.n) return { ok: false };
    if (!c.coins) {
      addCoins(this.profile, CARNIVAL_REWARD.coins, "квест карнавалу: " + c.def.title);
      c.coins = true; saveProfile(this.profile);
      this.floats.push({ x: this.player.x, y: this.player.y - 30, t: 0, text: `+${CARNIVAL_REWARD.coins}`, coin: true });
      sfx("coin");
    }
    if (!c.bank) {
      const r = await bankEarn(CARNIVAL_REWARD.pc, `Snow Stories — квест карнавалу «${c.def.title}»`);
      if (r.ok) { c.bank = true; saveProfile(this.profile); sfx("e_star"); this.ui.toast(`+${CARNIVAL_REWARD.pc} P/C зараховано на ваш рахунок Planetar!`); }
      else this.ui.toast(`P/C поки не зараховано: ${r.error || "банк не відповів"}. Спробуйте ще раз у ведучої`);
      return r;
    }
    return { ok: true };
  }

  // ---------- малювання карнавалу ----------
  drawCarouselRide(v, o, sx, sy, night, t) {
    // коники кружляють довкола колони, лампочки на куполі мерехтять
    const cx = sx + 40, cy = sy + 58, cols = ["#f2f2f2", "#e0793a", "#5a3a24", "#f0c544", "#9dd0ff", "#d25a9c"];
    const horses = [];
    for (let i = 0; i < 6; i++) { const a = t * 1.4 + (i * Math.PI * 2) / 6; horses.push({ a, x: cx + Math.cos(a) * 30, y: cy + Math.sin(a) * 8, bob: Math.round(Math.sin(t * 3 + i) * 2), c: cols[i] }); }
    horses.sort((h1, h2) => h1.y - h2.y);
    for (const h of horses) {
      const back = Math.sin(h.a) < 0, x = Math.round(h.x), y = Math.round(h.y) - 10 + h.bob, left = Math.cos(h.a + Math.PI / 2) < 0;
      v.fillStyle = "#c8a030"; v.fillRect(x, sy + 28, 1, y - sy - 28 + 4);
      v.globalAlpha = back ? 0.7 : 1;
      v.fillStyle = "#1b1f2e"; v.fillRect(x - 6, y - 1, 13, 7);
      v.fillStyle = h.c; v.fillRect(x - 5, y, 11, 5); v.fillRect(left ? x - 7 : x + 4, y - 4, 4, 5);
      v.fillStyle = "#d63c3c"; v.fillRect(x - 2, y - 1, 4, 2);
      v.fillStyle = "#1b1f2e"; v.fillRect(x - 4, y + 5, 1, 3); v.fillRect(x + 3, y + 5, 1, 3);
      v.globalAlpha = 1;
    }
    for (let i = 0; i < 9; i++) { const on = (Math.floor(t * 3) + i) % 3 !== 0; v.fillStyle = on ? (i % 2 ? "#ffe08a" : "#ff8ab8") : "#6a5a40"; v.fillRect(sx + 6 + i * 8.4, sy + 30, 2, 2); }
  }

  drawFerris(v, o, sx, sy, night, t) {
    const W = this.wheelInfo();
    const cx = sx + FERRIS.hx, cy = sy + FERRIS.hy, R = FERRIS.R, rot = this.cabinAngle(W, 0);
    // задній обід, спиці й розтяжки
    // контрастний сталевий обід (темний контур + світла смуга), щоб колесо читалося на бруківці
    const ring = (r, col, w) => { v.fillStyle = col; const n = Math.round(r * 6.4); for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; v.fillRect(Math.round(cx + Math.cos(a) * r - w / 2), Math.round(cy + Math.sin(a) * r - w / 2), w, w); } };
    // спиці
    for (let k = 0; k < 16; k++) {
      const a = rot + (k / 16) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (let r = 8; r < R; r += 1) { v.fillStyle = "#2a2e38"; v.fillRect(Math.round(cx + ca * r), Math.round(cy + sa * r), 2, 2); }
      for (let r = 8; r < R; r += 1) { v.fillStyle = "#c8ced8"; v.fillRect(Math.round(cx + ca * r), Math.round(cy + sa * r), 1, 1); }
    }
    ring(R, "#2a2e38", 4); ring(R, "#eef2f8", 2);
    ring(R - 9, "#2a2e38", 3); ring(R - 9, "#b8c0cc", 1);
    // ферма між двома ободами
    for (let k = 0; k < 32; k++) { const a = rot + (k / 32) * Math.PI * 2, b2 = rot + ((k + 1) / 32) * Math.PI * 2; for (let q = 0; q <= 8; q++) { const u = q / 8, aa = a + (b2 - a) * u, rr = R - 9 + (k % 2 ? u : 1 - u) * 9; v.fillStyle = "#8a93a3"; v.fillRect(Math.round(cx + Math.cos(aa) * rr), Math.round(cy + Math.sin(aa) * rr), 1, 1); } }
    ring(26, "#2a2e38", 3); ring(26, "#d63c3c", 1);
    // вогники на ободі
    if (night > 0.15) for (let k = 0; k < 32; k++) { const a = rot + (k / 32) * Math.PI * 2; v.fillStyle = (Math.floor(t * 3) + k) % 3 ? ["#ffe08a", "#ff8ab8", "#7ad0ff"][k % 3] : "#5a4a3a"; v.fillRect(Math.round(cx + Math.cos(a) * R), Math.round(cy + Math.sin(a) * R), 2, 2); }
    v.drawImage(o.sprite, sx, sy);
    // кабінки висять униз, у вікнах видно пасажирів
    const riders = new Map();
    if (this.player.wheel) riders.set(this.player.wheel.k, [{ look: this.profile.look }]);
    for (const r of this.remotes.values()) if (r.sc === "out" && String(r.a).startsWith("wheel")) { const k = +String(r.a).slice(5); if (!riders.has(k)) riders.set(k, []); riders.get(k).push(r); }
    const cabs = ["#d63c3c", "#3d7fd9", "#4caf6a", "#e0a020", "#d25a9c", "#e0793a", "#7b4fcf", "#2f8f87"];
    for (let k = 0; k < FERRIS.n; k++) {
      const a = rot + (k / FERRIS.n) * Math.PI * 2, x = Math.round(cx + Math.cos(a) * R), y = Math.round(cy + Math.sin(a) * R);
      const swing = Math.round(Math.sin(t * 1.2 + k) * 1);
      v.fillStyle = "#3a3d48"; v.fillRect(x, y, 1, 4);
      const bx = x - 12 + swing, by = y + 4;
      // дах
      v.fillStyle = "#1b1f2e"; v.fillRect(bx + 1, by - 1, 22, 4); v.fillStyle = cabs[k]; v.fillRect(bx + 2, by, 20, 2); v.fillStyle = "#ffffff"; v.fillRect(bx + 2, by, 20, 1);
      // корпус і скло
      v.fillStyle = "#1b1f2e"; v.fillRect(bx, by + 2, 24, 25);
      v.fillStyle = cabs[k]; v.fillRect(bx + 1, by + 3, 22, 23);
      v.fillStyle = night > 0.35 ? "#ffe9a8" : "#bfe3ff"; v.fillRect(bx + 3, by + 5, 18, 11);
      const rs = riders.get(k);
      if (rs) {
        v.save(); v.beginPath(); v.rect(bx + 3, by + 5, 18, 11); v.clip();
        rs.slice(0, 2).forEach((r, i) => { const spr = getCharSprite(r.look || this.profile.look, 0, 0, true, false); v.drawImage(spr, bx + 12 + (rs.length > 1 ? (i ? 4 : -4) : 0) - CAX, by + 5 + 34 - CAY); });
        v.restore();
      }
      v.fillStyle = "rgba(255,255,255,0.35)"; v.fillRect(bx + 4, by + 6, 2, 9);
      v.fillStyle = "#1b1f2e"; v.fillRect(bx + 11, by + 5, 2, 11);
      v.fillStyle = "rgba(0,0,0,0.18)"; v.fillRect(bx + 1, by + 17, 22, 9);
      v.fillStyle = "#f0c544"; v.fillRect(bx + 1, by + 17, 22, 1);
    }
  }

  // прожектори сцени ввечері: кольорові промені, що гойдаються
  drawStageLights(v, X, Y, t, night) {
    const st = this.map.carnival?.stage;
    if (!st || night < 0.25) return;
    const top = st[3] + 16 - 128, n = 4;
    v.save();
    v.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const lx = i < 2 ? st[0] - 4 + i * 10 : st[2] - 6 + (i - 2) * 10;
      const tx = lx + Math.sin(t * 0.9 + i * 1.7) * 40, ty = st[1] + 30 + Math.cos(t * 0.7 + i) * 14;
      const col = ["255,90,140", "255,220,120", "120,200,255"][i % 3];
      v.fillStyle = `rgba(${col},${0.10 * night})`;
      v.beginPath(); v.moveTo(X(lx) - 2, Y(top)); v.lineTo(X(lx) + 2, Y(top)); v.lineTo(X(tx) + 14, Y(ty)); v.lineTo(X(tx) - 14, Y(ty)); v.closePath(); v.fill();
      v.fillStyle = `rgba(${col},${0.22 * night})`;
      v.beginPath(); v.ellipse(X(tx), Y(ty), 14, 5, 0, 0, Math.PI * 2); v.fill();
    }
    v.restore();
  }

  // LED-екран на задній стіні сцени: еквалайзер і сніжинка
  drawStageScreen(v, o, sx, sy, t) {
    const x0 = sx + 22, y0 = sy + 18, w = o.sprite.width - 44, h = o.sprite.height - 34;
    const cols = ["#ff5a8a", "#ffb04a", "#ffe08a", "#7ad0ff", "#9dffc8"];
    const bars = Math.floor(w / 6);
    for (let i = 0; i < bars; i++) {
      const lv = Math.round((0.35 + 0.65 * Math.abs(Math.sin(t * 3.1 + i * 0.7) * Math.cos(t * 1.7 + i * 0.31))) * (h - 26));
      for (let y = 0; y < lv; y += 3) { v.fillStyle = cols[Math.min(cols.length - 1, Math.floor((y / (h - 26)) * cols.length))]; v.fillRect(x0 + i * 6 + 1, y0 + h - 2 - y, 4, 2); }
    }
    // сніжинка, що крутиться
    const cx = x0 + w / 2, cy = y0 + 16, r = 11, a0 = t * 0.6;
    v.fillStyle = "#ffffff";
    for (let k = 0; k < 6; k++) { const a = a0 + (k * Math.PI) / 3; for (let d = 0; d <= r; d++) v.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 1, 1); const bx = cx + Math.cos(a) * r * 0.6, by = cy + Math.sin(a) * r * 0.6; for (const s2 of [-1, 1]) { const b2 = a + s2 * 0.8; v.fillRect(Math.round(bx + Math.cos(b2) * 3), Math.round(by + Math.sin(b2) * 3), 1, 1); } }
  }

  drawCarnItem(v, it, X, Y) {
    const x = X(it.x), y = Y(it.y) - 4 - Math.round(Math.abs(Math.sin(this.time * 3 + it.i)) * 3);
    v.fillStyle = "rgba(40,60,110,0.25)"; v.fillRect(x - 4, Y(it.y), 9, 2);
    if (it.kind === "candy") {
      // льодяник-паличка
      v.fillStyle = "#1b1f2e"; v.fillRect(x - 1, y - 9, 6, 13); v.fillRect(x - 3, y - 10, 8, 4);
      v.fillStyle = "#f2f2f2"; v.fillRect(x, y - 8, 2, 11); v.fillRect(x - 2, y - 9, 6, 2); v.fillRect(x + 2, y - 8, 2, 2);
      v.fillStyle = "#d63c3c"; v.fillRect(x, y - 6, 2, 2); v.fillRect(x, y - 2, 2, 2); v.fillRect(x, y + 2, 2, 1); v.fillRect(x - 1, y - 9, 2, 1); v.fillRect(x + 3, y - 8, 1, 2);
    } else {
      // подарунок
      v.fillStyle = "#1b1f2e"; v.fillRect(x - 5, y - 8, 11, 11);
      v.fillStyle = ["#d63c3c", "#3d7fd9", "#4caf6a", "#d25a9c", "#7b4fcf"][it.i % 5]; v.fillRect(x - 4, y - 7, 9, 9);
      v.fillStyle = "#f0c544"; v.fillRect(x, y - 7, 1, 9); v.fillRect(x - 4, y - 4, 9, 1); v.fillRect(x - 2, y - 9, 2, 2); v.fillRect(x + 1, y - 9, 2, 2);
    }
    if (Math.floor(this.time * 4 + it.i) % 4 === 0) { v.fillStyle = "#ffffff"; v.fillRect(x + 4, y - 11, 1, 1); }
  }

  drawGarlands(v, X, Y, t) {
    const cols = ["#ff5a7a", "#ffe08a", "#7ad0ff", "#9dffc8"];
    for (const [x1, y1, x2, y2] of this.map.garlands) {
      if (Math.max(x1, x2) < this.camX - 20 || Math.min(x1, x2) > this.camX + this.vw + 20) continue;
      const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(6, Math.round(len / 6)), sag = Math.min(26, len * 0.08);
      for (let k = 0; k <= n; k++) {
        const u = k / n, x = lerp(x1, x2, u), y = lerp(y1, y2, u) + Math.sin(u * Math.PI) * sag;
        v.fillStyle = "#2f3a2a"; v.fillRect(X(x), Y(y), 1, 1);
        if (k % 2 === 0) { const on = (Math.floor(t * 2) + k) % 3 !== 0; v.fillStyle = on ? cols[(k / 2) % 4] : "#4a4a50"; v.fillRect(X(x) - 1, Y(y) + 1, 2, 2); }
      }
    }
  }

  // ---------- лавина ----------
  isOutside() { return !this.map.interior && !this.map.train; }

  updateAvalanche(dt) {
    const sec = worldNow() / 1000;
    const av = avalancheAt(sec, this.mapId);
    const prev = this.avalanche;
    this.avalanche = av;
    const p = this.player, outside = this.isOutside();
    const chat = (text) => this.ui.addChat({ sys: true, text });
    // переходи між фазами
    const ph = av ? av.phase : null, pph = prev ? prev.phase : null;
    if (ph !== pph) {
      if (ph === "warn") { chat("⚠ Штормове попередження! Наближається буран, з гір може зійти лавина. Сховайтеся в будь-якому приміщенні"); sfx("siren"); }
      else if (ph === "storm") { chat("❄ Почався сильний буран! Не виходьте надвір"); sfx("wind"); }
      else if (!ph && pph === "storm") { chat("Буран минув. Можна виходити — обережно, багато снігу!"); this.ui.toast("Буран минув!"); }
    }
    if (!av) { this.ui.setAlert(null); return; }
    // лавина: снігова хвиля котиться з гір униз по всій карті
    av.waveY = null;
    if (ph === "storm" && av.rel >= AVA.waveAt && av.rel < AVA.waveAt + AVA.waveDur && outside) {
      const u = (av.rel - AVA.waveAt) / AVA.waveDur;
      av.waveY = lerp(-120, this.map.h * TILE + 120, u);
      if (!this._rumbled) { this._rumbled = true; sfx("rumble"); }
      if (!p.buried && !this.cutscene && Math.abs(p.y - av.waveY) < 28) this.bury();
    }
    if (av.rel > AVA.waveAt + AVA.waveDur) this._rumbled = false;
    // вітер
    this._windT = (this._windT || 0) - dt;
    if (ph === "storm" && this._windT <= 0) { this._windT = outside ? 1.4 : 3; sfx("wind", outside ? 1 : 0.3); }
    // засипаний: через 2 с — рятувальники
    if (p.buried && this.time - p.buried.t0 > 2 && !p.buried.rescuing) {
      p.buried.rescuing = true;
      this.cutscene = { type: "fade", t: 0, dur: 3, text: "Вас засипало лавиною . . .", mid: () => this.rescue() };
    }
    // банер
    const left = Math.max(0, Math.ceil(av.phase === "warn" ? -av.rel : AVA.storm - av.rel));
    if (ph === "warn") this.ui.setAlert(`ЗАГРОЗА ЛАВИНИ! Буран за ${left} с — сховайтеся в приміщенні (кафе, крамниця, вокзал, будинок)`, "warn");
    else if (av.waveY != null) this.ui.setAlert("ЛАВИНА СХОДИТЬ! Тікайте всередину!", "danger");
    else if (outside) this.ui.setAlert(`БУРАН! Ви надворі — швидше всередину! (ще ${left} с)`, "danger");
    else this.ui.setAlert(`За вікном буран — залишайтеся всередині (ще ${left} с)`, "safe");
  }

  bury() {
    const p = this.player;
    this.dismount(); p.sit = null; p.climb = null; p.held = ""; p.lift = null; p.ride = null; p.sleep = null;
    p.buried = { t0: this.time };
    sfx("hit");
    this.ui.toast("Вас накрило лавиною!");
  }

  // рятувальники відкопують і відводять у найближче приміщення
  rescue() {
    const p = this.player;
    p.buried = null;
    if (this.sceneId !== "out") this.exitInterior();
    const kinds = ["cafe", "station", "shop", "post", "kota"];
    const pl = this.outdoor.places.filter((x) => kinds.includes(x.kind) && x.door)
      .sort((a, b) => dist(p.x, p.y, a.door.tx * TILE, a.door.ty * TILE) - dist(p.x, p.y, b.door.tx * TILE, b.door.ty * TILE))[0];
    const fee = Math.min(10, this.profile.coins);
    if (fee) addCoins(this.profile, -fee, "рятувальникам (лавина)");
    if (pl) this.enterScene(pl.scene, pl.door);
    this.ui.toast(`Рятувальники відкопали вас і відвели в «${pl?.name || "укриття"}»${fee ? ` (−${fee} ❄ за порятунок)` : ""}. Перечекайте буран тут!`);
  }

  // засипаний снігом: видно лише голову з кучугури
  drawBuried(v, pl, X, Y) {
    const look = pl.look || this.profile.look;
    const spr = getCharSprite(look, 0, 0, false, false);
    const dr = ageDrop(look), x0 = X(pl.x), y0 = Y(pl.y);
    // голова визирає з кучугури
    v.drawImage(spr, 0, dr, spr.width, 15, x0 - CAX, y0 - 23, spr.width, 15);
    const mound = (rw, rh, oy, col) => { v.fillStyle = col; for (let y = 0; y < rh; y++) { const w = Math.round(rw * Math.sqrt(1 - ((y - rh + 1) / rh) ** 2)); v.fillRect(x0 - w, y0 - rh + oy + y, w * 2, 1); } };
    mound(15, 13, 1, "#7f96bb");
    mound(14, 12, 1, "#f4f8ff");
    v.fillStyle = "#dfe8f4"; v.fillRect(x0 - 12, y0 - 1, 24, 2);
    v.fillStyle = "#c8d6ea"; v.fillRect(x0 - 7, y0 - 6, 3, 1); v.fillRect(x0 + 4, y0 - 4, 4, 1);
    if (Math.floor(this.time * 3) % 2) { v.fillStyle = "#ffffff"; v.fillRect(x0 + 8, y0 - 16, 2, 2); }
  }

  // буран надворі: білий серпанок, косий сніг, снігова хвиля лавини
  drawStorm(v, X, Y, night, t) {
    const av = this.avalanche;
    if (!av || !this.isOutside()) return;
    const vw = this.vw, vh = this.vh;
    const k = av.phase === "warn" ? clamp((av.rel + AVA.warn) / AVA.warn, 0, 1) * 0.3
      : clamp(av.rel / 6, 0.3, 1) * clamp((AVA.storm - av.rel) / 10, 0, 1);
    v.fillStyle = night > 0.5 ? `rgba(150,165,205,${0.5 * k})` : `rgba(236,241,249,${0.58 * k})`;
    v.fillRect(0, 0, vw, vh);
    const n = Math.round(420 * k);
    v.fillStyle = "rgba(255,255,255,0.92)";
    for (let i = 0; i < n; i++) {
      const sp = 1 + (i % 5) * 0.3;
      const x = ((i * 97.13 + t * 240 * sp) % (vw + 60)) - 30, y = ((i * 53.71 + t * 80 * sp + i * 13) % (vh + 20)) - 10;
      v.fillRect(Math.floor(x), Math.floor(y), i % 3 === 0 ? 4 : 2, 1);
    }
    if (av.waveY != null) {
      // снігова маса з чітким фронтом, тінню попереду й грудками, що летять
      const wy = Y(av.waveY);
      v.fillStyle = "rgba(40,60,110,0.28)"; v.fillRect(0, wy, vw, 10);
      for (let x = 0; x < vw; x += 2) {
        const edge = Math.round(wy + Math.sin(x * 0.13 + t * 9) * 5 + hash2(x, 3, 9) * 6);
        v.fillStyle = "#d4e0f1"; v.fillRect(x, edge - 110, 2, 110);
        v.fillStyle = "#eef4fc"; v.fillRect(x, edge - 110, 2, 60);
        // смуги руху снігової маси
        for (let k = 0; k < 6; k++) { const sy = edge - 100 + ((k * 17 + Math.floor(t * 70) + (x >> 3) * 3) % 96); v.fillStyle = k % 2 ? "#b8c9e2" : "#ffffff"; v.fillRect(x, sy, 2, 2); }
        v.fillStyle = "#a8bcd9"; v.fillRect(x, edge - 16 + Math.round(hash2(x, 7, 9) * 6), 2, 4);
        v.fillStyle = "#5f789f"; v.fillRect(x, edge - 4, 2, 4);
        if (hash2(x, 5, 9) < 0.2) { v.fillStyle = "#9fb4d4"; v.fillRect(x, edge - 60 + Math.round(hash2(x, 6, 9) * 40), 2, 4); }
      }
      for (let i = 0; i < 60; i++) {
        const bx = (i * 37 + t * 90 * (1 + (i % 3))) % vw, by = wy - 8 + ((i * 17 + t * 160) % 30);
        v.fillStyle = "#7f96bb"; v.fillRect(Math.floor(bx), Math.floor(by) + 1, 4, 3);
        v.fillStyle = "#ffffff"; v.fillRect(Math.floor(bx), Math.floor(by), 4, 3);
      }
      v.fillStyle = "rgba(255,255,255,0.3)"; v.fillRect(0, 0, vw, Math.max(0, wy - 110));
    }
  }

  // ---------- лазити на ялинку й гойдатися ----------
  treeTop(o) { return { x: o.sx + 37, y: o.sy + 25 }; } // на верхній гілці поруч із зіркою
  treeBase(o) { return { x: o.px + 24, y: o.py + 34 }; }
  // наскільки зараз відхилилась верхівка ялинки (якщо на ній хтось сидить)
  treeSway(o) { return o._occ ? Math.sin(this.time * 2.4 + o.x * 0.7) * 6 : 0; }
  swayAt(o, y) { return this.treeSway(o) * Math.pow(Math.max(0, 1 - y / 76), 1.4); }

  climbUp(o) {
    const p = this.player;
    if (p.climb) return;
    this.dismount(); p.sit = null; p.held = "";
    p.climb = { o, phase: "up", t: 0, back: { x: p.x, y: p.y } };
    sfx("shovel", 0.5);
    this.ui.toast("Ви лізете на ялинку! Гойдайтеся скільки хочете — «Злізти» на кнопці «Дія» (E)");
  }

  climbDown() {
    const p = this.player;
    if (!p.climb || p.climb.phase === "down") return;
    p.climb.phase = "down"; p.climb.t = 0;
  }

  updateClimb(dt, has) {
    const p = this.player, c = p.climb;
    this.current = null; p.moving = false; p.vx = p.vy = 0;
    const top = this.treeTop(c.o), base = this.treeBase(c.o);
    c.t += dt;
    if (c.phase === "up") {
      const u = Math.min(1, c.t / 1.1);
      p.x = lerp(base.x, top.x, u); p.y = lerp(base.y, top.y, smooth(u));
      p.dir = 3; p.frame = Math.floor(c.t * 8) % 4;
      this.ui.setPrompt("Лізете вгору...");
      if (u >= 1) { c.phase = "top"; c.t = 0; p.dir = 0; p.frame = 0; sfx("e_star", 0.6); this.ui.toast("Ви на самій верхівці! Ялинка гойдається"); }
    } else if (c.phase === "top") {
      p.x = top.x; p.y = top.y; p.dir = 0;
      // гойдаємось скільки завгодно — злізти лише кнопкою «Дія» (E)
      this.ui.setPrompt("[E] Злізти з ялинки");
      void has;
    } else {
      const u = Math.min(1, c.t / 0.7);
      p.x = lerp(top.x, base.x, u); p.y = lerp(top.y, base.y, u * u);
      p.dir = 3; p.frame = Math.floor(c.t * 10) % 4;
      this.ui.setPrompt("");
      if (u >= 1) {
        const b = c.back;
        p.climb = null; p.x = b.x; p.y = b.y; p.dir = 0;
        if (this.blocked(p.x, p.y)) p.y += 12;
      }
    }
  }

  // ялинка, на якій сидить гравець (свій чи чужий)
  treeOf(pl, self) {
    if (self) return pl.climb?.o || null;
    if (pl.a !== "climb") return null;
    if (pl._tree && dist(pl.x, pl.y, this.treeTop(pl._tree).x, this.treeTop(pl._tree).y) < 90) return pl._tree;
    pl._tree = this.visibleObjects(60).find((o) => o.type === "xtree" && Math.abs(pl.x - (o.px + 24)) < 40 && pl.y > o.sy - 10 && pl.y < o.py + 48) || null;
    return pl._tree;
  }

  // ---------- потяг ----------
  boardTrain(st) {
    const rail = this.map.rail;
    const scene = `train:${this.mapId}:${st.idx}`;
    const p = this.player;
    this.enterScene(scene, { tx: Math.floor(p.x / TILE), ty: Math.floor(p.y / TILE) - 1 });
    this._trainAnnounced = false;
    this.ui.toast(`Ласкаво просимо на борт! Потяг до ${rail.destName}, відправлення через ${Math.ceil(st.left)} с. Займайте місце`);
  }

  // скільки секунд минуло від відправлення поточного рейсу (від'ємне — ще стоїмо)
  trainElapsed() {
    const idx = +this.sceneId.split(":")[2];
    return worldNow() / 1000 - departAt(idx);
  }

  // пройдена відстань (для краєвиду у вікнах): розгін, рух, гальмування
  trainDist(e) {
    const R = TRAIN.ride, V = 170, A = 10;
    if (e <= 0) return 0;
    if (e < A) return (V / A) * e * e / 2;
    if (e < R - A) return (V * A) / 2 + V * (e - A);
    const r = Math.min(A, R - e);
    return V * (R - A) - (V / A) * r * r / 2;
  }

  updateTrain(dt) {
    const map = this.map;
    if (map.rail && this.sceneId === "out") {
      // гудок, коли потяг під'їжджає чи рушає
      const st = trainState(worldNow() / 1000, map.rail.stopX);
      const key = st.idx + st.state;
      if (this._trainKey !== key) {
        if (this._trainKey && (st.state === "arriving" || st.state === "departing")) sfx("horn", Math.max(0.15, 1 - Math.abs(this.player.y - map.rail.y) / 500));
        this._trainKey = key;
      }
      return;
    }
    if (!map.train) return;
    const e = this.trainElapsed();
    const dest = map.train.from === "amela" ? "Northland" : "Amela";
    if (e >= 0 && !this._trainAnnounced) {
      this._trainAnnounced = true;
      if (e < 3) { sfx("horn", 0.7); this.ui.toast(`Потяг рушає! Наступна зупинка — ${dest}. Приємної подорожі!`); }
    }
    if (e > 0 && e < TRAIN.ride) {
      this._clack = (this._clack || 0) - dt * Math.min(1, this.trainDist(e + 0.5) - this.trainDist(e) > 40 ? 1 : 0.5);
      if (this._clack <= 0) { this._clack = 0.9; sfx("clack", 0.45); }
    }
    if (e >= TRAIN.ride && !this._trainArrived && !this.cutscene) {
      this._trainArrived = true;
      const to = map.train.from === "amela" ? "winterfell" : "amela";
      sfx("horn", 0.7);
      this.cutscene = { type: "fade", t: 0, dur: 3, text: `Прибуття: ${dest}`, mid: () => this.ui.onTravel?.(to) };
    }
  }

  // стіни вагона: вікна з краєвидом з обох боків, полиці з багажем, табло, двері в кабіну, туалет
  drawTrainWalls(v, X, Y, t, hour) {
    const map = this.map;
    if (map.train.cab) return this.drawCabWalls(v, X, Y, t, hour);
    const W = map.w * TILE, by = (map.h - 1) * TILE;
    const view = 100000 - this.trainDist(this.trainElapsed());
    const r = (x, y, w, h, c) => { v.fillStyle = c; v.fillRect(X(x), Y(y), w, h); };
    // верхня стіна: світлі панелі й синя смуга з жовтою лінією внизу
    r(16, 0, W - 32, 48, "#e3e7ee"); r(16, 0, W - 32, 3, "#c4cbd6");
    for (let x = 16; x < W - 16; x += 48) r(x, 3, 1, 37, "#d0d6e0");
    r(16, 40, W - 32, 8, "#2c4a9a"); r(16, 41, W - 32, 1, "#f0c544");
    // вікна: одне велике над кожною групою «крісло — столик — крісло»
    for (const gx of map.train.groups) {
      const wx = gx * TILE + 3, wy = 11, ww = 42, wh = 22;
      r(wx - 2, wy - 2, ww + 4, wh + 4, "#8a92a0");
      drawPanorama(v, X(wx), Y(wy), ww, wh, { t, hour, scroll: view + wx, lift: 0.55, noSun: true });
      for (const [cx, cy] of [[wx, wy], [wx + ww - 1, wy], [wx, wy + wh - 1], [wx + ww - 1, wy + wh - 1]]) r(cx, cy, 1, 1, "#8a92a0");
      v.fillStyle = "rgba(255,255,255,0.22)"; v.fillRect(X(wx + 3), Y(wy + 2), 1, wh - 6); v.fillRect(X(wx + 5), Y(wy + 2), 1, wh - 12);
      if (gx % 2 === 0) { r(wx, wy, ww, 6, "#c9d1dc"); r(wx, wy + 5, ww, 1, "#8a92a0"); }
      // полиця для багажу над групою
      r(gx * TILE, 35, 48, 2, "#a0a8b4"); r(gx * TILE, 37, 48, 1, "#6e7684"); r(gx * TILE + 2, 35, 1, 7, "#6e7684"); r(gx * TILE + 45, 35, 1, 7, "#6e7684");
    }
    const bags = [[4.2, 9, 5, "#d63c3c"], [5.6, 7, 4, "#3a3d48"], [7.3, 11, 6, "#4caf6a"], [10.4, 8, 5, "#e0793a"], [13.1, 10, 4, "#7b4fcf"], [14.3, 7, 6, "#3d7fd9"], [16.6, 12, 5, "#c9a27a"]];
    for (const [bx, bw, bh, c] of bags) { r(bx * 16, 35 - bh, bw, bh, c); r(bx * 16, 35 - bh, bw, 1, "rgba(255,255,255,0.35)"); r(bx * 16 + 2, 34 - bh, bw - 4, 1, "#3a3d48"); }
    // двері в кабіну машиніста (у передньому тамбурі)
    r(16 + 6, 10, 22, 38, "#8a92a0"); r(16 + 7, 11, 20, 37, "#b8c0cc"); r(16 + 7, 11, 1, 37, "#dfe4ec");
    r(16 + 11, 15, 12, 9, "#5f86c0"); r(16 + 12, 16, 3, 1, "#bfe3ff");
    r(16 + 10, 27, 14, 6, "#d63c3c"); r(16 + 12, 29, 10, 1, "#ffffff"); r(16 + 24, 35, 2, 4, "#3a3d48");
    // табло над дверима в тамбур, двері туалету, вогнегасник
    r(19 * 16 - 26, 3, 68, 9, "#1b1d26"); r(19 * 16 - 25, 4, 66, 7, "#0b0c10");
    r(22 * 16 + 1, 14, 13, 34, "#b8c0cc"); r(22 * 16 + 2, 15, 11, 32, "#c9d1dc"); r(22 * 16 + 11, 30, 1, 4, "#5a5f6a");
    r(22 * 16 + 5, 18, 5, 5, "#2c4a9a"); r(22 * 16 + 6, 19, 1, 3, "#ffffff"); r(22 * 16 + 8, 19, 1, 3, "#ffffff");
    r(20 * 16 + 11, 22, 3, 8, "#d63c3c"); r(20 * 16 + 11, 21, 3, 1, "#3a3d48");
    // нижня стіна — інший бік вагона, теж із вікнами
    r(16, by, W - 32, 16, "#cfd5df"); r(16, by, W - 32, 3, "#2c4a9a"); r(16, by + 1, W - 32, 1, "#f0c544");
    for (const gx of map.train.groups) {
      const wx = gx * TILE + 4;
      r(wx - 1, by + 4, 42, 11, "#8a92a0");
      drawPanorama(v, X(wx), Y(by + 5), 40, 9, { t, hour, scroll: view * 1.3 + 40000 + wx, lift: 1, noSun: true });
    }
    const ex = 21 * 16;
    r(ex, by, 16, 16, "#9aa1ad"); r(ex + 1, by + 1, 14, 15, "#b8c0cc"); r(ex + 4, by + 3, 8, 6, "#5f86c0"); r(ex, by, 1, 16, "#f0c544"); r(ex + 15, by, 1, 16, "#f0c544");
  }

  // кабіна в локомотиві: заокруглений ніс, лобове скло вздовж носа, пульт, бічне вікно з краєвидом
  drawCabWalls(v, X, Y, t, hour) {
    const map = this.map, W = map.w * TILE, H = map.h * TILE, by = (map.h - 1) * TILE;
    const dist = this.trainDist(this.trainElapsed()), view = 100000 - dist;
    const night = nightness(hour), sky = skyColors(hour);
    const r = (x, y, w, h, c) => { v.fillStyle = c; v.fillRect(X(x), Y(y), w, h); };
    // стіни кабіни
    r(16, 0, W - 32, 48, "#d8dde6"); r(16, 0, W - 32, 3, "#b8c0cc"); r(16, 40, W - 32, 8, "#2c4a9a"); r(16, 41, W - 32, 1, "#f0c544");
    r(16, by, W - 32, 16, "#c9cfd9"); r(16, by, W - 32, 3, "#2c4a9a");
    // бічне вікно кабіни: краєвид пропливає повз, як і у вагоні
    const wx = 4 * TILE - 4, wy = 9, ww = 54, wh = 26;
    r(wx - 2, wy - 2, ww + 4, wh + 4, "#3a3d48");
    drawPanorama(v, X(wx), Y(wy), ww, wh, { t, hour, scroll: view + wx, lift: 0.55, noSun: true });
    v.fillStyle = "rgba(255,255,255,0.22)"; v.fillRect(X(wx + 3), Y(wy + 2), 1, wh - 6);
    // двері назад у вагон
    const dx = 8 * TILE;
    r(dx - 3, 10, 22, 38, "#8a92a0"); r(dx - 2, 11, 20, 37, "#b8c0cc"); r(dx + 2, 15, 12, 9, "#5f86c0"); r(dx + 13, 33, 2, 4, "#3a3d48");
    // заокруглений ніс: ззовні темрява, по контуру — синя обшивка з жовтою смугою
    const R = 46;
    const inset = (y) => (y < R ? R - Math.sqrt(R * R - (R - y) * (R - y)) : y > H - 1 - R ? R - Math.sqrt(Math.max(0, R * R - (y - (H - 1 - R)) ** 2)) : 0);
    for (let y = 0; y < H; y++) {
      const ix = Math.round(inset(y));
      r(0, y, ix + 2, 1, "#07090f");
      r(ix + 2, y, 5, 1, y > 40 && y < 46 ? "#f0c544" : "#1f3a7a");
      // лобове скло вздовж носа (дивиться вперед; збоку видно лише його край)
      if (y > 6 && y < H - 6) {
        const g = mix(sky.bot, "#ffffff", 0.25);
        r(ix + 7, y, 4, 1, g);
        if ((y + Math.floor(dist / 6)) % 9 === 0) r(ix + 8, y, 2, 1, "rgba(255,255,255,0.85)"); // сніжинки б'ються об скло
      }
      r(ix + 11, y, 1, 1, "#3a3d48");
    }
    // пульт уздовж скла
    for (let y = 48; y < by; y++) { const ix = Math.round(inset(y)) + 12; r(ix, y, Math.max(0, 32 - ix), 1, "#3a3d48"); }
    for (const cy of [48, by - 16]) {
      for (let j = 0; j < 16; j++) { const k = cy === 48 ? j : 15 - j; r(32, cy + j, Math.max(2, 16 - Math.round(k * 0.6)), 1, "#3a3d48"); }
      r(34, cy + 5, 4, 4, "#1b1d26"); r(35, cy + 6, 2, 2, cy === 48 ? "#4caf6a" : "#f0c544");
    }
    r(16, 48, 32, 2, "#5a5f6a");
    r(19, 54, 10, 10, "#0e1a10"); r(20, 55, 8, 8, "#2a8f4a"); for (let i = 0; i < 3; i++) r(21, 56 + i * 2, 6, 1, "#9dffc8");
    r(19, 68, 10, 8, "#0e1424"); r(20, 69, 8, 6, "#3d7fd9"); r(21, 71, 5, 1, "#bfe3ff");
    r(20, 80, 3, 3, "#d63c3c"); r(25, 80, 3, 3, "#f0c544"); r(20, 85, 3, 3, "#4caf6a");
    r(26, 90, 2, 10, "#a0a8b4"); r(25, 89, 4, 2, "#d63c3c"); r(21, 92, 2, 8, "#a0a8b4"); r(20, 91, 4, 2, "#1b1d26");
    void night;
  }

  // зал очікування: велике табло відправлень, годинник, карта залізниці
  drawStationWalls(v, X, Y, t, hour) {
    const r = (x, y, w, h, c) => { v.fillStyle = c; v.fillRect(X(x), Y(y), w, h); };
    // табло
    r(6 * 16 - 2, 3, 104, 38, "#3a3d48"); r(6 * 16, 5, 100, 34, "#0b0c10");
    for (let i = 0; i < 3; i++) r(6 * 16 + 2, 15 + i * 8, 96, 1, "#1b1d26");
    // годинник з реальним ігровим часом
    const cx = 4 * 16, cy = 18, h = gameHour();
    r(cx - 9, cy - 9, 18, 18, "#3a3d48"); r(cx - 8, cy - 8, 16, 16, "#f2ead8");
    const hand = (len, ang, col) => { for (let k = 0; k <= len; k++) r(cx + Math.round(Math.sin(ang) * k), cy - Math.round(Math.cos(ang) * k), 1, 1, col); };
    hand(4, ((h % 12) / 12) * Math.PI * 2, "#1b1d26"); hand(6, ((h % 1)) * Math.PI * 2, "#d63c3c");
    // карта залізниці на стіні
    const mx = 13 * 16 - 4, my = 6;
    r(mx - 2, my - 2, 44, 34, "#5a4630"); r(mx, my, 40, 30, "#e9d9b0");
    v.strokeStyle = "#3a2a1a"; v.lineWidth = 1; v.beginPath(); v.moveTo(X(mx + 6) + 0.5, Y(my + 24) + 0.5); v.quadraticCurveTo(X(mx + 20), Y(my + 22), X(mx + 33) + 0.5, Y(my + 8) + 0.5); v.stroke();
    r(mx + 4, my + 22, 4, 4, "#d63c3c"); r(mx + 31, my + 6, 4, 4, "#f0c544");
    for (let i = 0; i < 4; i++) r(mx + 26 + i * 3, my + 20 - (i % 2) * 2, 2, 2, "#9a8a70");
  }

  // перехід між вагоном і кабіною (обидва — частини одного рейсу)
  switchScene(scene, x, y) {
    sfx("door");
    let map = this.scenes.get(scene);
    if (!map) {
      map = buildInterior(scene);
      if (!map) return;
      this.scenes.set(scene, map);
      this.initNpcs(scene, map);
    }
    this.sceneId = scene;
    this.map = map;
    const p = this.player;
    p.x = x; p.y = y; p.dir = 0; p.vx = p.vy = 0; p.sit = null;
    this.parts = []; this.snowballs = [];
    this.placePets(p.x, p.y);
    this.ui.onSceneChange(this);
  }

  // де зараз потяг Amela → Northland на маршруті (0..1) — для карти залізниці
  railNow() {
    const sec = worldNow() / 1000, idx = Math.floor(sec / TRAIN.cycle);
    for (const k of [idx, idx - 1, idx - 2]) {
      const e = sec - departAt(k);
      if (e >= 0 && e < TRAIN.ride) return { u: this.trainDist(e) / this.trainDist(TRAIN.ride) };
    }
    return null;
  }

  showTimetable() {
    const rail = this.outdoor.rail;
    const st = trainState(worldNow() / 1000, rail.stopX);
    const ride = Math.round(TRAIN.ride / 60 * 10) / 10;
    let msg;
    if (st.state === "boarding") msg = `Потяг до ${rail.destName} на пероні! Відправлення через ${Math.ceil(st.left)} с`;
    else if (st.state === "arriving") msg = `Потяг до ${rail.destName} прибуває просто зараз`;
    else msg = `Наступний потяг до ${rail.destName} прибуде через ${Math.ceil(st.next ?? TRAIN.cycle - st.t + TRAIN.arrive)} с`;
    this.ui.toast(`${msg}. Дорога ≈ ${String(ride).replace(".", ",")} хв, квиток безкоштовний`);
  }

  talkTo(n) {
    const t = this.time;
    if (n.talk === "host") { this.ui.openCarnival(this); return; }
    if (n.talk === "cashier") {
      const rail = this.outdoor.rail, st = trainState(worldNow() / 1000, rail.stopX);
      const lines = st.state === "boarding"
        ? [`Потяг до ${rail.destName} уже на пероні — біжіть, ще ${Math.ceil(st.left)} с!`, "Квиток безкоштовний — заходьте у будь-який вагон!"]
        : [`Наступний до ${rail.destName} — за ${Math.ceil(st.next ?? 60)} с`, "Квитки безкоштовні, гарної дороги!", "Під час бурану чекайте тут — у залі тепло"];
      n.say = { text: lines[Math.floor(t * 3) % lines.length], until: t + 3.5 };
      sfx("chat");
      return;
    }
    if (n.talk === "conductor") {
      if (this._teaScene === this.sceneId) { n.say = { text: "Ще чаю? Ви вже маєте!", until: t + 2.5 }; return; }
      this._teaScene = this.sceneId;
      invAdd(this.profile, "tea", 1);
      n.say = { text: "Чай у підстаканнику!", until: t + 3 };
      sfx("buy");
      this.ui.toast("Провідниця подала гарячий чай — він у рюкзаку (кишеня «Їжа й напої»)");
      return;
    }
    const e = this.trainElapsed();
    const dest = this.map.train?.from === "amela" ? "Northland" : "Amela";
    const lines = e < 0
      ? [`Відправляємось за ${Math.ceil(-e)} с!`, "Займайте місця, скоро рушаємо"]
      : [`Наступна зупинка — ${dest}!`, "Подивіться у вікно — гори!", "Їдемо чітко за розкладом", "Тримайтеся, поворот!"];
    n.say = { text: lines[Math.floor(t * 7) % lines.length], until: t + 3 };
    sfx("chat");
  }

  // ---------- олень ----------
  // верхи можна піти в похід і повернутися з нього
  rideThrough(it) {
    return !!(it && ((it.kind === "door" && it.place === "forest") || (it.kind === "exit" && this.map.forest)));
  }

  mountDeer(n) {
    const p = this.player;
    if (p.mount || n.hidden) return;
    p.sit = null;
    n.hidden = true;
    p.mount = { kind: "reindeer", npc: n, left: n.left };
    p.x = n.x; if (!this.blocked(p.x, n.y)) p.y = n.y;
    sfx("e_star", 0.6);
    this.ui.toast("Ви верхи на олені! E — злізти");
  }

  dismount(say) {
    const p = this.player;
    if (!p.mount) return;
    const n = p.mount.npc;
    n.hidden = false;
    n.x = n.tx = n.homeX; n.y = n.ty = n.homeY;
    p.mount = null;
    if (this.blocked(p.x, p.y)) p.y += 10;
    if (say) this.ui.toast("Олень повернувся на ферму");
  }

  // ---------- улюбленці ----------
  myPets() {
    if (!Array.isArray(this.profile.pets)) this.profile.pets = [];
    return this.profile.pets;
  }
  petInfo(kind) { return this.myPets().find((p) => p.kind === kind) || null; }

  newPetState(kind, extra = {}) {
    const p = this.player;
    return { x: p.x - 14, y: p.y + 4, left: false, anim: 0, moving: false, kind, ...extra };
  }

  // порядок у «зграї» завжди однаковий: хаскі, лисиця, вівчарка
  orderPets() {
    this.pets = new Map(PET_ORDER.filter((k) => this.pets.has(k)).map((k) => [k, this.pets.get(k)]));
    this.profile.pets = this.myPets().slice().sort((a, b) => PET_ORDER.indexOf(a.kind) - PET_ORDER.indexOf(b.kind));
  }

  // поставити улюбленців поруч із гравцем (після переходу між сценами чи картами)
  placePets(x, y) {
    let i = 0;
    for (const pet of this.pets.values()) {
      const o = [[-12, 2], [-24, 8], [12, 8]][i++] || [-12, 2];
      pet.x = x + o[0]; pet.y = y + o[1];
    }
  }

  tamePet(name, kind = "husky") {
    kind = petKind(kind);
    if (this.petInfo(kind)) { this.ui.toast(`${PET_KINDS[kind].name} у вас уже є. Двох однакових улюбленців мати не можна`); return; }
    const entry = { name: (name || PET_KINDS[kind].def).slice(0, 14), at: "me", since: Date.now(), kind };
    this.myPets().push(entry);
    this.pets.set(kind, this.newPetState(kind, { emote: this.time + 3 }));
    this.orderPets();
    this.syncPetLook();
    sfx("house");
    const n = this.myPets().length;
    this.ui.toast(`${entry.name} тепер з вами! ${PET_KINDS[kind].name} ходитиме за вами на всіх картах` + (n > 1 ? `. Улюбленців: ${n}` : ""));
  }

  // відпустити улюбленця на волю (тоді цей вид можна приручити знову)
  releasePet(kind) {
    const pp = this.petInfo(kind);
    if (!pp) return;
    this.profile.pets = this.myPets().filter((x) => x !== pp);
    this.pets.delete(kind);
    this.syncPetLook();
    this.ui.toast(`${pp.name} — знову на волі. ${PET_KINDS[kind].name} можна приручити знову`);
  }

  // що бачать інші гравці: ім'я кожного улюбленця, який іде з вами
  applyPetLook() {
    const look = this.profile.look;
    const withMe = this.myPets().filter((p) => p.at === "me");
    for (const k of PET_ORDER) look[PET_KINDS[k].look] = withMe.find((p) => p.kind === k)?.name || "";
    // для гравців зі старою версією гри — перший улюбленець
    look.pet = withMe[0]?.name || "";
    look.petKind = withMe[0]?.kind || "";
  }

  syncPetLook() {
    this.applyPetLook();
    saveProfile(this.profile);
    this.ui.lookChanged();
  }

  shelterAction() {
    const list = this.myPets();
    if (!list.length) { this.ui.toast("Приручіть улюбленця: хаскі тут, лисицю в Aurora або вівчарку в Amela"); return; }
    if (list.length === 1) { this.toggleShelter(list[0].kind); return; }
    // кілька улюбленців — обираємо, хто лишається, а хто йде з вами
    this.ui.openShelter(() => this.myPets(), (k) => this.toggleShelter(k));
  }

  toggleShelter(kind) {
    const pp = this.petInfo(kind);
    if (!pp) return;
    if (pp.at === "shelter") {
      pp.at = "me";
      const sh = this.shelterPets().find((st) => st.kind === kind);
      this.pets.set(kind, this.newPetState(kind, { emote: this.time + 3, ...(sh ? { x: sh.x, y: sh.y } : {}) }));
      this.orderPets();
      this.ui.toast(`${pp.name} знову з вами!`);
      sfx("e_heart");
    } else {
      pp.at = "shelter";
      this.pets.delete(kind);
      this.ui.toast(`${pp.name} чекатиме вас у притулку Northland. Заберіть будь-коли`);
    }
    this.syncPetLook();
  }

  // улюбленець біжить за господарем (свій і чужі); slot — місце в «зграї»: 0 — позаду, 1 і 2 — позаду обабіч
  followPet(pet, ox, oy, dir, dt, slot = 0) {
    const back = [[0, -14], [14, 4], [-14, 4], [0, 14]][dir ?? 0] || [0, -14];
    const L = Math.hypot(back[0], back[1]) || 1;
    const k = slot ? 1.3 : 1, side = slot === 1 ? 12 : slot === 2 ? -12 : 0;
    const tx = ox + back[0] * k - (back[1] / L) * side, ty = oy + back[1] * k + (back[0] / L) * side;
    const d = dist(pet.x, pet.y, tx, ty);
    if (d > 240) { pet.x = tx; pet.y = ty; }
    else if (d > 6) {
      const sp = Math.min(220, Math.max(40, d * 3));
      pet.x += ((tx - pet.x) / d) * sp * dt; pet.y += ((ty - pet.y) / d) * sp * dt;
      if (Math.abs(tx - pet.x) > 2) pet.left = tx < pet.x;
      pet.moving = true; pet.anim += dt * 8;
    } else pet.moving = false;
  }

  // улюбленці, які чекають у притулку (видно лише на карті з притулком)
  shelterPets() {
    const sh = this.map.shelter;
    if (!sh || this.sceneId !== "out") return [];
    const list = this.myPets().filter((p) => p.at === "shelter");
    this._shelterPets = this._shelterPets || new Map();
    return list.map((pp, i) => {
      let st = this._shelterPets.get(pp.kind);
      if (!st) { st = { x: sh.x, y: sh.y, left: false, anim: 0, moving: false, kind: pp.kind }; this._shelterPets.set(pp.kind, st); }
      st.x = sh.x + (i - (list.length - 1) / 2) * 16; st.y = sh.y;
      st.left = Math.floor(this.time / 4 + i) % 2 === 0;
      st.name = pp.name;
      return st;
    });
  }

  // де сидить улюбленець іншого гравця (або null)
  remoteSitPos(r, kind, legacyKind) {
    if (Array.isArray(r.pk)) {
      const v = r.pk[PET_ORDER.indexOf(kind)];
      return Array.isArray(v) ? v : null;
    }
    return kind === legacyKind && Array.isArray(r.ps) ? r.ps : null;
  }

  updatePet(dt) {
    const p = this.player;
    let i = 0;
    for (const pet of this.pets.values()) {
      if (!this.updatePetAct(pet, p, dt)) this.followPet(pet, p.x, p.y, p.dir, dt, i);
      i++;
    }
    for (const r of this.remotes.values()) {
      const want = remotePetList(r.look);
      if (!want.length) { r.petSts = null; continue; }
      r.petSts = r.petSts || new Map();
      for (const k of [...r.petSts.keys()]) if (!want.some((w) => w.kind === k)) r.petSts.delete(k);
      want.forEach((w, j) => {
        let st = r.petSts.get(w.kind);
        if (!st) { st = { x: r.x, y: r.y, left: false, anim: 0, moving: false, kind: w.kind }; r.petSts.set(w.kind, st); }
        st.name = w.name;
        // сидить, доки господар не скаже «Встати!» (видно й тим, хто зайшов пізніше)
        if (st.seq !== r.petSeq) {
          st.seq = r.petSeq;
          const pos = this.remoteSitPos(r, w.kind, want[0].kind);
          const sitting = st.act?.a === "sit";
          if (pos) { st.x = pos[0]; st.y = pos[1]; if (!sitting) st.act = { a: "sit", t0: this.time }; }
          else if (sitting) st.act = null;
        }
        if (!this.updatePetAct(st, r, dt)) this.followPet(st, r.x, r.y, r.d, dt, j);
      });
      if ([...r.petSts.keys()].join() !== want.map((w) => w.kind).join()) r.petSts = new Map(want.map((w) => [w.kind, r.petSts.get(w.kind)]));
    }
  }

  // ---------- ігри з хаскі ----------
  petSitting(kind) { return this.pets.get(kind)?.act?.a === "sit"; }

  petAction(kind, a) {
    const pet = this.pets.get(kind);
    if (!pet) return;
    if (this.petSitting(kind) && !["stand", "pet", "treat", "sit"].includes(a)) { this.ui.toast(`${this.petInfo(kind)?.name || "Улюбленець"} сидить. Спершу скажіть «Встати!»`); return; }
    if (a === "treat") {
      const food = ["cookie", "bun", "croissant", "donut", "pancakes"].find((id) => (this.profile.inv[id] || 0) > 0);
      if (!food) { this.ui.toast("Потрібні ласощі з кафе: пряник, булочка, круасан чи пончик"); return; }
      invAdd(this.profile, food, -1);
    }
    this.startPetAct(pet, this.player, this.player.dir, a);
    // «pfetch.1» — дія й номер виду (0 хаскі, 1 лисиця, 2 вівчарка)
    this.net?.send({ t: "emote", e: "p" + a + "." + PET_ORDER.indexOf(kind) });
  }

  startPetAct(pet, owner, dir, a) {
    const t = this.time;
    const near = owner === this.player ? 1 : this.hearVol(owner.x, owner.y);
    const kind = petKind(pet.kind), voice = PET_KINDS[kind].voice, bark = kind === "fox" ? "yip" : "bark";
    // унікальні дії: лисиця «мишкує» (стрибок і пірнання в сніг), вівчарка оббігає господаря колом і охороняє
    if (a === "pounce" && kind === "fox") { pet.act = { a, t0: t, x0: pet.x, y0: pet.y, dx: pet.left ? -34 : 34 }; sfx(bark, near); return; }
    if (a === "guard" && kind === "shepherd") { pet.act = { a, t0: t, until: t + 2.6, ang: Math.atan2(pet.y - owner.y, pet.x - owner.x) }; pet.say = { text: "Гав! Гав!", until: t + 1.2 }; sfx("bark", near); return; }
    const wasSit = pet.act?.a === "sit";
    if (wasSit && (a === "pet" || a === "treat")) {
      pet.emote = t + 2.5;
      if (a === "treat") pet.say = { text: "Ням!", until: t + 1.6 };
      sfx(a === "pet" ? "e_heart" : bark, near);
      return;
    }
    pet.act = { a, t0: t };
    if (a === "pet") { pet.emote = t + 2.5; pet.act = null; sfx("e_heart", near); return; }
    if (a === "treat") { pet.emote = t + 2.5; pet.say = { text: "Ням!", until: t + 1.6 }; pet.act = { a: "spin", t0: t, until: t + 1.2 }; sfx(bark, near); return; }
    if (a === "sit") { pet.say = { text: voice, until: t + 1 }; sfx(bark, near); return; } // сидить, доки не скажуть «Встати!»
    if (a === "stand") { pet.act = null; pet.hop = 0; pet.emote = t + 1.5; pet.say = { text: voice + " " + voice, until: t + 1.2 }; sfx(bark, near); return; }
    if (a === "spin") { pet.act.until = t + 1.5; return; }
    if (a === "jump") { pet.act.until = t + 1.6; pet.emote = t + 1.6; sfx(bark, near); return; }
    if (a === "fetch") {
      const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][dir ?? 0] || [0, 1];
      let L = 110;
      while (L > 20 && isSolid(this.map, owner.x + d[0] * L, owner.y + d[1] * L)) L -= 10;
      pet.act = { a, t0: t, phase: "fly", x0: owner.x, y0: owner.y - 14, x1: owner.x + d[0] * L, y1: owner.y + d[1] * L, dur: Math.max(0.3, L / 220) };
      sfx("throw", near);
      return;
    }
    pet.act = null;
  }

  // повертає true, якщо хаскі зараз зайнятий і не йде слідом
  updatePetAct(pet, owner, dt) {
    pet.hop = 0;
    const A = pet.act;
    if (!A) return false;
    const t = this.time;
    if (A.until && t > A.until) { pet.act = null; return false; }
    if (A.a === "sit") { pet.moving = false; return true; }
    if (A.a === "spin") { pet.left = Math.floor((t - A.t0) / 0.12) % 2 === 0; pet.moving = false; pet.hop = Math.abs(Math.sin((t - A.t0) * 9)) * 3; return true; }
    if (A.a === "jump") { pet.hop = Math.abs(Math.sin((t - A.t0) * 8)) * 8; pet.moving = false; return true; }
    if (A.a === "pounce") {
      // мишкування: стрибок дугою, пірнання носом у сніг, хвіст стирчить, вистрибує з хмаркою снігу
      const e = t - A.t0;
      pet.moving = false;
      if (e < 0.7) { const u = e / 0.7; pet.x = A.x0 + A.dx * u; pet.y = A.y0; pet.hop = Math.sin(u * Math.PI) * 22; A.phase = "air"; return true; }
      if (e < 1.9) {
        if (A.phase !== "dive") { A.phase = "dive"; for (let i = 0; i < 16; i++) this.parts.push({ type: "snow", x: pet.x + (Math.random() - 0.5) * 10, y: pet.y - 2, vx: (Math.random() - 0.5) * 80, vy: -Math.random() * 70, t: 0, life: 0.6 }); sfx("shovel", 0.5); }
        return true;
      }
      if (A.phase !== "out") { A.phase = "out"; pet.emote = t + 2; pet.say = { text: "Тяв!", until: t + 1.2 }; for (let i = 0; i < 12; i++) this.parts.push({ type: "snow", x: pet.x + (Math.random() - 0.5) * 12, y: pet.y - 4, vx: (Math.random() - 0.5) * 90, vy: -Math.random() * 90, t: 0, life: 0.6 }); }
      pet.hop = e < 2.3 ? Math.sin(((e - 1.9) / 0.4) * Math.PI) * 6 : 0;
      if (e > 2.4) { pet.act = null; return false; }
      return true;
    }
    if (A.a === "guard") {
      // оббігає господаря колом
      const e = t - A.t0, ang = A.ang + e * 3.4;
      const tx = owner.x + Math.cos(ang) * 30, ty = owner.y + 4 + Math.sin(ang) * 18;
      pet.left = Math.sin(ang) > 0; pet.x = tx; pet.y = ty; pet.moving = true; pet.anim += dt * 12;
      if (e > 1.3 && !A.barked) { A.barked = true; pet.say = { text: "Гав!", until: t + 1 }; sfx("bark", owner === this.player ? 0.8 : 0.4); }
      if (e > 2.5) pet.emote = t + 2;
      return true;
    }
    if (A.a === "fetch") {
      if (A.phase === "fly") { if (t - A.t0 >= A.dur) A.phase = "run"; return true; }
      const tx = A.phase === "run" ? A.x1 : owner.x, ty = A.phase === "run" ? A.y1 : owner.y + 6;
      const d = dist(pet.x, pet.y, tx, ty);
      if (t - A.t0 > 12) { pet.act = null; pet.carry = false; return false; }
      if (d < 8) {
        if (A.phase === "run") { A.phase = "back"; pet.carry = true; }
        else {
          pet.carry = false; pet.act = null; pet.emote = t + 2; pet.say = { text: PET_KINDS[petKind(pet.kind)].voice, until: t + 1.2 };
          sfx(pet.kind === "fox" ? "yip" : "bark", owner === this.player ? 1 : this.hearVol(owner.x, owner.y));
          return false;
        }
      } else {
        const sp = 190;
        pet.x += ((tx - pet.x) / d) * sp * dt; pet.y += ((ty - pet.y) / d) * sp * dt;
        pet.left = tx < pet.x; pet.moving = true; pet.anim += dt * 12;
      }
      return true;
    }
    return false;
  }

  // ---------- подарунки ----------
  nearbyPlayers(r = 110) {
    const p = this.player;
    return [...this.remotes.values()].filter((o) => o.sc === this.sceneId && dist(o.x, o.y, p.x, p.y) < r).sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
  }

  giveTo(id, g) {
    const p = this.profile, r = this.remotes.get(id);
    if (!r || !this.net?.online) { this.ui.toast("Гравця поруч немає"); return false; }
    if (r.sc !== this.sceneId || dist(r.x, r.y, this.player.x, this.player.y) > 140) { this.ui.toast("Підійдіть ближче до гравця"); return false; }
    const n = Math.max(1, Math.floor(g.n));
    if (g.k === "coin") { if (p.coins < n) { this.ui.toast("Бракує сніжинок"); return false; } addCoins(p, -n, "подарунок: " + r.name); }
    else if (g.k === "inv") { if ((p.inv[g.id] || 0) < n) return false; invAdd(p, g.id, -n); if (!(p.inv[g.id] > 0) && this.player.held === g.id) { this.player.held = ""; this.player.heldUntil = 0; } }
    else if (g.k === "furn") { if ((p.furn[g.id] || 0) < n) return false; furnAdd(p, g.id, -n); }
    else return false;
    this.net.send({ t: "gift", to: id, g: { k: g.k, id: g.id || "", n } });
    this.addGiftFx("me", id, { k: g.k, id: g.id, n });
    sfx("gift");
    return true;
  }

  receiveGift(m) {
    const p = this.profile, g = m.g, n = g.n;
    let what = "";
    if (g.k === "coin") { addCoins(p, n, "подарунок від " + m.name); what = `${n} сніжинок`; }
    else if (g.k === "inv" && ITEMS[g.id]) { invAdd(p, g.id, n); what = ITEMS[g.id].name + (n > 1 ? ` ×${n}` : ""); }
    else if (g.k === "furn" && FURN[g.id]) { furnAdd(p, g.id, n); what = FURN[g.id].name + (n > 1 ? ` ×${n}` : ""); }
    else return;
    this.ui.toast(`${m.name} ${gw("подарував", "подарувала", m.look)} вам: ${what}`, g.k === "coin" ? "coin" : "");
    sfx("coin");
  }

  playerById(id) {
    if (id === "me" || (this.net?.id != null && id === this.net.id)) return this.player;
    return this.remotes.get(id) || null;
  }

  addGiftFx(from, to, g) {
    const a = this.playerById(from), b = this.playerById(to);
    if (!a || !b) return;
    if (a !== this.player && a.sc !== this.sceneId) return;
    // повертаються одне до одного
    const face = (pl, o) => { const dx = o.x - pl.x, dy = o.y - pl.y; return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0; };
    a.faceDir = face(a, b); a.faceUntil = this.time + 1.8;
    b.faceDir = face(b, a); b.faceUntil = this.time + 1.8;
    if (a === this.player && !a.moving) a.dir = a.faceDir;
    if (b === this.player && !b.moving) b.dir = b.faceDir;
    const count = g.k === "coin" ? Math.min(6, Math.max(1, Math.ceil(g.n / 5))) : 1;
    for (let i = 0; i < count; i++) this.giftFx.push({ a, b, g, t: -i * 0.12, dur: 0.85, last: i === count - 1 });
  }

  updateGiftFx(dt) {
    for (const f of this.giftFx) {
      f.t += dt;
      if (f.t >= f.dur && !f.done) {
        f.done = true;
        for (let i = 0; i < 8; i++) this.parts.push({ type: "spark", x: f.b.x, y: f.b.y - 16, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 40, t: 0, life: 0.7 });
        if (f.last) this.floats.push({ x: f.b.x, y: f.b.y - 34, t: 0, text: f.g.k === "coin" ? `+${f.g.n}` : "+1", coin: f.g.k === "coin" });
      }
    }
    this.giftFx = this.giftFx.filter((f) => !f.done);
    for (const fl of this.floats) fl.t += dt;
    this.floats = this.floats.filter((fl) => fl.t < 1.4);
  }

  giftIcon(g) {
    const key = g.k + ":" + g.id;
    this._giftIcons = this._giftIcons || new Map();
    if (this._giftIcons.has(key)) return this._giftIcons.get(key);
    let c;
    if (g.k === "coin") c = iconCanvas("coin");
    else if (g.k === "inv") c = itemIcon(g.id, 1);
    else {
      const s0 = furnIcon(g.id, 0), k = 14 / Math.max(s0.width, s0.height);
      [c] = makeCanvas(Math.max(1, Math.round(s0.width * k)), Math.max(1, Math.round(s0.height * k)));
      const cx = c.getContext("2d"); cx.imageSmoothingEnabled = false; cx.drawImage(s0, 0, 0, c.width, c.height);
    }
    this._giftIcons.set(key, c);
    return c;
  }

  drawGiftFx(v, X, Y) {
    for (const f of this.giftFx) {
      if (f.t < 0) continue;
      const u = clamp(f.t / f.dur, 0, 1);
      const x = lerp(f.a.x, f.b.x, u), y = lerp(f.a.y - 16, f.b.y - 16, u) - Math.sin(u * Math.PI) * 18;
      const ic = this.giftIcon(f.g);
      const sc = f.g.k === "coin" ? 0.6 : 1;
      v.drawImage(ic, Math.round(X(x) - (ic.width * sc) / 2), Math.round(Y(y) - (ic.height * sc) / 2), Math.round(ic.width * sc), Math.round(ic.height * sc));
    }
  }

  // ---------- сон і пропуск ночі ----------
  isNightHour(h = gameHour()) { return h >= 16.5 || h < 5.5; } // від заходу сонця до світанку

  sleep(o) {
    const p = this.player;
    if (!o || !this.isNightHour()) {
      // вдень — коротка дрімота
      this.cutscene = { type: "fade", t: 0, dur: 2.4, text: "Z z z . . .", mid: () => { this.ui.toast("Ви трохи подрімали. Ще рано — лягти на ніч можна із заходом сонця, з 16:30"); } };
      return;
    }
    this.dismount();
    const head = this.bedHead(o);
    p.sleep = { o, back: { x: p.x, y: p.y }, t0: this.time };
    p.x = head.x; p.y = head.y + 14; p.dir = head.dir; p.vx = p.vy = 0; p.moving = false; p.held = "";
    sfx("sit");
    const { n, total, need } = this.sleepCount();
    this.ui.toast(total > 1 ? `Ви лягли спати. Ніч мине, коли спатиме більшість: ${n}/${need}` : "Ви лягли спати… На добраніч!");
  }

  wakeUp(say) {
    const p = this.player;
    if (!p.sleep) return;
    const b = p.sleep.back;
    p.sleep = null;
    p.x = b.x; p.y = b.y; p.dir = 0;
    if (this.blocked(p.x, p.y)) p.y += 12;
    if (say) this.ui.toast(say);
  }

  // скільки гравців кімнати спить і скільки треба для пропуску ночі
  sleepCount() {
    let n = this.player.sleep ? 1 : 0, total = 1;
    if (this.net?.online) for (const r of this.remotes.values()) { total++; if (r.a === "sleep") n++; }
    return { n, total, need: Math.floor(total / 2) + 1 };
  }

  // де на ліжку голова (залежить від повороту ліжка)
  bedHead(o) {
    const r = (o.r || 0) & 3, px = o.px, py = o.py;
    if (r === 1) return { x: px + 25, y: py + 6, dir: 1 };
    if (r === 3) return { x: px + 6, y: py + 6, dir: 2 };
    if (r === 2) return { x: px + 8, y: py + 23, dir: 3 };
    return { x: px + 8, y: py + 7, dir: 0 };
  }

  bedOf(pl, self) {
    if (self) return pl.sleep?.o || null;
    if (pl._bed && pl._bedAt === pl.x + "," + pl.y && this.sceneObjects().includes(pl._bed)) return pl._bed;
    pl._bedAt = pl.x + "," + pl.y;
    pl._bed = this.sceneObjects().find((o) => OBJ[o.type]?.sleep && pl.x >= o.px && pl.x <= o.px + o.fw * TILE && pl.y - 14 >= o.py - 2 && pl.y - 14 <= o.py + o.fh * TILE + 2) || null;
    return pl._bed;
  }

  // ніч минула (сервер або одиночна гра)
  nightSkipped(m) {
    const p = this.player;
    const who = m.total > 1 ? ` — спала більшість гравців (${m.sleepers}/${m.total})` : "";
    if (p.sleep) {
      this.cutscene = { type: "fade", t: 0, dur: 2.6, text: "Ніч минає . . .", mid: () => { this.wakeUp(); sfx("e_star", 0.6); this.ui.toast(`Доброго ранку!${who}`); } };
    } else this.ui.toast(`Ніч минула${who}. Доброго ранку!`);
  }

  // ---------- сцены ----------
  houseInfo(id) { return this.outdoor.houses.find((h) => h.id === id); }

  enterScene(scene, door) {
    sfx("door");
    if (!scene.startsWith("forest:")) this.dismount();
    let map = this.scenes.get(scene);
    if (!map) {
      const [kind, key] = scene.split(":");
      map = buildInterior(scene, kind === "house" ? this.houseInfo(key) : null);
      if (!map) return;
      const place = this.outdoor.places.find((pl) => pl.scene === scene);
      if (place) { map.name = place.name; map.souv = place.souv; }
      this.scenes.set(scene, map);
      this.initNpcs(scene, map);
    }
    this.returnPos = door ? { x: door.tx * TILE + 8, y: door.ty * TILE + 14 } : { x: this.player.x, y: this.player.y + 10 };
    if (map.forest) { this.hike = { scene, seen: new Set() }; setTimeout(() => this.ui.toast(`${map.name}: пройдіть ${map.pois.length} точок маршруту — за кожну +2, за весь похід +10${this.player.mount ? ". Ви верхи на олені!" : ""}`), 400); }
    this.sceneId = scene;
    this.map = map;
    const p = this.player;
    p.x = map.spawn.x; p.y = map.spawn.y; p.dir = 3; p.vx = p.vy = 0; p.sit = null;
    this.jobs.fishing = null;
    this.parts = []; this.snowballs = [];
    this.placePets(p.x, p.y);
    if (map.interior === "house") this.refreshFurniture();
    this.ui.onSceneChange(this);
  }

  exitInterior() {
    sfx("door");
    if (this.build) this.toggleBuild(false);
    const scene = this.sceneId;
    this.sceneId = "out";
    this.map = this.outdoor;
    const p = this.player;
    let pos = this.returnPos;
    const [kind, key] = scene.split(":");
    const h = kind === "house" ? this.houseInfo(key) : this.outdoor.places.find((pl) => pl.scene === scene);
    if (h && h.door) pos = { x: h.door.tx * TILE + 8, y: h.door.ty * TILE + 14 };
    if (pos) { p.x = pos.x; p.y = pos.y; }
    p.dir = 0; p.sit = null;
    this.parts = []; this.snowballs = [];
    this.placePets(p.x, p.y);
    this.ui.onSceneChange(this);
  }

  async houseDoor(it) {
    const id = it.house;
    if (this.jobs.parcel && this.jobs.parcel.house === id) { this.deliverParcel(); return; }
    const h = this.houses.get(id);
    if (!h) {
      if (this.myHouse && this.myHouse !== id) {
        const ok = await this.ui.confirm(`Переїхати в будинок №${it.num}? Ваша обстановка переїде разом із вами, а старий будинок стане вільним.`);
        if (!ok) return;
      }
      if (!this.net?.online) {
        if (this.myHouse) { this.houses.delete(this.myHouse); this.applyHouseColor(this.myHouse, null); }
        this.houses.set(id, { owner: "me", name: this.profile.name, layout: this.profile.layout, color: this.profile.houseColor });
        this.myHouse = id;
        this.applyHouseColor(id, this.profile.houseColor);
        this.ui.toast(`Тепер будинок №${it.num} — ваш! Натисніть «Облаштувати» (B) усередині.`); sfx("house");
        this.enterScene("house:" + id, { tx: it.tx, ty: it.ty });
      } else {
        this.pendingHouse = { id, it, at: this.time };
        this.net.send({ t: "claim", house: id, layout: this.profile.layout, color: this.profile.houseColor });
      }
      return;
    }
    if (this.isMine(h) || this.isMate(h)) this.enterScene("house:" + id, { tx: it.tx, ty: it.ty });
    else if (this.isGuest(h) || !this.net?.online) { this.enterScene("house:" + id, { tx: it.tx, ty: it.ty }); this.ui.toast(`Ви в гостях! ${gw("Господар", "Господиня", this.ownerLook(h))}: ${h.name}`); }
    else {
      this.pendingKnock = { id, it, at: this.time };
      this.net.send({ t: "knock", house: id });
      sfx("door", 0.5);
    }
  }

  ownerLook(h) { return h && (h.owner === "me" || h.owner === this.net?.id ? this.profile.look : this.remotes.get(h.owner)?.look); }

  currentHouseId() {
    const [kind, key] = this.sceneId.split(":");
    return kind === "house" ? key : null;
  }

  refreshFurniture() {
    const map = this.map;
    const hid = this.currentHouseId();
    if (!hid) return;
    const h = this.houses.get(hid);
    const layout = this.isMine(h) ? this.profile.layout : h?.layout || [];
    this.applyInterior(map, this.isMine(h) ? this.profile.houseColor : h?.color);
    map.furn = layout.filter((it) => FURN[it.t]).map((it) => makeObject("f_" + it.t, it.x, it.y, { v: it.v || 0, r: it.r }));
    map.dyn = new Uint8Array(map.w * map.h);
    for (const o of map.furn) {
      if (OBJ[o.type].nosolid) continue;
      for (let j = 0; j < o.fh; j++) for (let i = 0; i < o.fw; i++) map.dyn[(o.y + j) * map.w + o.x + i] = 1;
    }
  }

  sceneObjects() {
    return this.map.furn ? this.map.objects.concat(this.map.furn) : this.map.objects;
  }

  // ---------- обустройство дома ----------
  canBuild() {
    const hid = this.currentHouseId();
    const h = this.houses.get(hid);
    return !!hid && (this.isMine(h) || this.isMate(h));
  }

  // чий макет меблів редагуємо: свій (зберігається в профілі) чи будинку, де ми сусід
  buildingAsMate() { const h = this.houses.get(this.currentHouseId()); return !!h && !this.isMine(h) && this.isMate(h); }
  editLayout() {
    const h = this.houses.get(this.currentHouseId());
    if (h && !this.isMine(h) && this.isMate(h)) return (h.layout = h.layout || []);
    return this.profile.layout;
  }

  toggleBuild(on = !this.build) {
    if (on) this.wakeUp();
    if (on && !this.canBuild()) { this.ui.toast("Облаштовувати можна свій будинок або той, де ви сусід"); return; }
    if (!on && this.build?.carry) this.editLayout().push(this.build.carry); // сусід не доніс річ — повертаємо на місце
    this.build = on ? { sel: null, v: 0, r: 0, preview: null, target: null } : null;
    this.ui.showBuild(!!this.build, this);
  }

  buildTile() {
    const wx = this.camX + this.mouse.x / this.zoom, wy = this.camY + this.mouse.y / this.zoom;
    return { tx: Math.floor(wx / TILE), ty: Math.floor(wy / TILE) };
  }

  placementOk(t, x, y, r = 0, ignore = -1) {
    const f = FURN[t];
    const map = this.map;
    const [w, h] = furnDims(t, r);
    const [ax, ay, aw, ah] = map.floorArea;
    if (f.wall) {
      if (y !== 1 || x < 1 || x + w > map.w - 1) return false;
    } else if (x < ax || y < ay || x + w > ax + aw || y + h > ay + ah) return false;
    const spawnTx = Math.floor(map.spawn.x / TILE), spawnTy = Math.floor(map.spawn.y / TILE);
    const ptx = Math.floor(this.player.x / TILE), pty = Math.floor(this.player.y / TILE);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = x + i, Y = y + j;
      if (!f.flat && ((X === spawnTx && Y === spawnTy) || (X === ptx && Y === pty))) return false;
    }
    for (let k = 0; k < this.editLayout().length; k++) {
      if (k === ignore) continue;
      const it = this.editLayout()[k], g = FURN[it.t];
      if (!g || !!g.flat !== !!f.flat || !!g.wall !== !!f.wall) continue;
      const [gw2, gh2] = furnDims(it.t, it.r);
      if (x < it.x + gw2 && x + w > it.x && y < it.y + gh2 && y + h > it.y) return false;
    }
    return true;
  }

  itemAt(tx, ty) {
    const L = this.editLayout();
    const hit = (it) => { const [w, h] = furnDims(it.t, it.r); return tx >= it.x && tx < it.x + w && ty >= it.y && ty < it.y + h; };
    for (let i = L.length - 1; i >= 0; i--) if (FURN[L[i].t] && !FURN[L[i].t].flat && hit(L[i])) return i;
    for (let i = L.length - 1; i >= 0; i--) if (FURN[L[i].t] && hit(L[i])) return i;
    return -1;
  }

  // клік / дотик у режимі облаштування
  buildClick(remove) {
    const b = this.build;
    const { tx, ty } = this.buildTile();
    const idx = this.itemAt(tx, ty);
    if (remove) { if (idx >= 0) { b.target = idx; this.returnTarget(); } return; }
    // клік по поставленій речі — вибираємо її (річ у руках відкладаємо)
    if (b.sel && idx >= 0 && !(b.preview && b.preview.tx === tx && b.preview.ty === ty) && !this.placementOk(b.sel, tx, FURN[b.sel].wall ? 1 : ty, b.r)) {
      b.sel = null; b.preview = null; b.target = idx;
      this.ui.showBuild(true, this);
      return;
    }
    if (b.sel) {
      const f = FURN[b.sel];
      const y = f.wall ? 1 : ty;
      // на телефоні спершу показуємо, де й як стане річ
      if (this.touchUI && !(b.preview && b.preview.tx === tx && b.preview.ty === y)) { b.preview = { tx, ty: y }; this.ui.showBuild(true, this); return; }
      this.placeSel(tx, y);
      return;
    }
    b.target = idx >= 0 ? idx : null;
    this.ui.showBuild(true, this);
  }

  placeSel(x, y) {
    const b = this.build, f = FURN[b.sel];
    if (!b.carry && (this.profile.furn[b.sel] || 0) <= 0) { this.ui.toast("Немає в рюкзаку — купіть у каталозі"); return false; }
    if (!this.placementOk(b.sel, x, y, b.r)) { this.ui.toast("Сюди не поставити"); sfx("error"); return false; }
    if (this.editLayout().length >= 60) { this.ui.toast("Забагато меблів"); return false; }
    this.editLayout().push({ t: b.sel, x, y, v: b.v % (f.v || 1), r: f.wall ? 0 : b.r });
    sfx("place");
    b.preview = null;
    if (b.carry) { b.carry = null; b.sel = null; }
    else {
      furnAdd(this.profile, b.sel, -1);
      if ((this.profile.furn[b.sel] || 0) <= 0) b.sel = null;
    }
    this.layoutChanged();
    return true;
  }

  confirmPreview() {
    const b = this.build;
    if (b?.sel && b.preview) this.placeSel(b.preview.tx, b.preview.ty);
  }

  // повернути річ у руках або вибрану
  rotateBuild() {
    const b = this.build;
    if (b.sel) {
      if (FURN[b.sel].wall) return;
      b.r = (b.r + 1) % 4;
      this.ui.showBuild(true, this);
      return;
    }
    const idx = b.target ?? this.itemAt(this.buildTile().tx, this.buildTile().ty);
    if (idx == null || idx < 0) return;
    const it = this.editLayout()[idx];
    if (FURN[it.t].wall) return;
    const nr = ((it.r || 0) + 1) % 4;
    if (!this.placementOk(it.t, it.x, it.y, nr, idx)) { this.ui.toast("Так не поміститься — посуньте річ"); sfx("error"); return; }
    it.r = nr;
    b.target = idx;
    sfx("place");
    this.layoutChanged();
  }

  // змінити колір речі в руках або вибраної
  setVariant(v) {
    const b = this.build;
    if (b.sel) { b.v = v; this.ui.showBuild(true, this); return; }
    const it = this.editLayout()[b.target];
    if (!it) return;
    it.v = v;
    this.layoutChanged();
  }

  cycleVariant() {
    const b = this.build;
    if (b.sel) { this.setVariant((b.v + 1) % (FURN[b.sel].v || 1)); return; }
    const idx = b.target ?? this.itemAt(this.buildTile().tx, this.buildTile().ty);
    if (idx == null || idx < 0) return;
    b.target = idx;
    const it = this.editLayout()[idx];
    this.setVariant(((it.v || 0) + 1) % (FURN[it.t].v || 1));
  }

  // взяти вибрану річ у руки, щоб переставити
  moveTarget() {
    const b = this.build, it = this.editLayout()[b.target];
    if (!it) return;
    this.editLayout().splice(b.target, 1);
    // сусід переносить річ господаря «в руках», не кладучи в свій рюкзак
    if (this.buildingAsMate()) b.carry = { ...it };
    else furnAdd(this.profile, it.t, 1);
    b.sel = it.t; b.v = it.v || 0; b.r = it.r || 0; b.target = null;
    b.preview = this.touchUI ? { tx: it.x, ty: it.y } : null;
    this.layoutChanged();
  }

  returnTarget() {
    const b = this.build, it = this.editLayout()[b.target];
    if (!it) return;
    if (this.buildingAsMate()) { this.ui.toast("Прибрати річ у рюкзак може лише господар"); return; }
    this.editLayout().splice(b.target, 1);
    furnAdd(this.profile, it.t, 1);
    b.target = null;
    sfx("place");
    this.ui.toast(`${FURN[it.t].name} — у рюкзаку`);
    this.layoutChanged();
  }

  sellPrice(t) { return Math.max(1, Math.floor((FURN[t]?.price || 0) / 2)); }

  sellTarget() {
    const b = this.build, it = this.editLayout()[b.target];
    if (!it) return;
    if (this.buildingAsMate()) { this.ui.toast("Продати річ може лише господар"); return; }
    this.editLayout().splice(b.target, 1);
    b.target = null;
    this.earn(this.sellPrice(it.t), "продано: " + FURN[it.t].name);
    this.layoutChanged();
  }

  // продати одну таку річ з рюкзака
  sellFromBag(t) {
    if ((this.profile.furn[t] || 0) <= 0) return false;
    furnAdd(this.profile, t, -1);
    this.earn(this.sellPrice(t), "продано: " + FURN[t].name);
    if (this.build && this.build.sel === t && !(this.profile.furn[t] > 0)) { this.build.sel = null; this.build.preview = null; }
    return true;
  }

  cancelBuildSel() {
    const b = this.build;
    if (!b) return;
    if (b.carry) { this.editLayout().push(b.carry); b.carry = null; this.layoutChanged(); }
    b.sel = null; b.preview = null; b.target = null;
    this.ui.showBuild(true, this);
  }

  layoutChanged() {
    saveProfile(this.profile);
    this.refreshFurniture();
    const hid = this.currentHouseId();
    const h = this.houses.get(hid);
    if (this.buildingAsMate()) {
      // сусід: зміни йдуть господарю через сервер
      if (this.net?.online) this.net.send({ t: "layout", house: hid, layout: h.layout });
    } else {
      if (h) h.layout = this.profile.layout;
      if (this.net?.online) this.net.send({ t: "layout", layout: this.profile.layout });
    }
    this.ui.showBuild(true, this);
  }

  // ---------- монорельс ----------
  startRide(dir) {
    sfx("ride");
    this.dismount();
    this.cutscene = { type: "ride", dir, t: 0, dur: RIDE_TIME };
    this.player.sit = null;
    this.ui.setPrompt("");
  }

  updateCutscene(dt) {
    const c = this.cutscene;
    c.t += dt;
    if (c.type === "view") {
      const iv = this.inputVec();
      c.scroll += iv.x * 120 * dt + 6 * dt;
      this.ui.setPrompt("← → — роззирнутися, Esc — назад");
      if (c.t >= (c.dur ?? 1e9)) this.cutscene = null;
      return;
    }
    if (c.type === "fade") {
      if (!c.midDone && c.t > c.dur / 2) { c.midDone = true; c.mid?.(); }
      if (c.t >= c.dur) this.cutscene = null;
      return;
    }
    if (c.type === "ride") {
      this.ui.setPrompt("Пробіл — пропустити");
      if (c.t >= c.dur) {
        const st = this.outdoor.stations[c.dir === "down" ? "bottom" : "top"];
        this.player.x = st.x; this.player.y = st.y; this.player.dir = 0;
        this.cutscene = null;
        this.ui.toast(c.dir === "down" ? "Станція «Підніжжя»" : "Станція «Вершина»");
      }
    }
  }

  // ---------- тепло ----------
  nearFire() {
    const p = this.player;
    for (const o of this.sceneObjects()) {
      if (!OBJ[o.type].warm) continue;
      if (dist(p.x, p.y, o.px + o.fw * 8, o.py + o.fh * 8) < 56) return true;
    }
    return false;
  }

  // тепла в грі більше немає
  updateWarmth() {}

  // речі: ліхтарик, гітара, кулька, бенгальський вогник, фотоапарат
  useGear(id) {
    const it = ITEMS[id];
    const p = this.player;
    if (!it?.gear || (this.profile.inv[id] || 0) <= 0) return;
    if (it.gear === "hold") {
      if (p.held === id) { p.held = ""; p.heldUntil = 0; this.ui.toast(`${it.name}: сховано в рюкзак`); return; }
      if (this.jobs.parcel) { this.ui.toast("Руки зайняті посилкою"); return; }
      p.held = id; p.heldUntil = 1e12;
      if (id === "guitar") this.sendEmote("music");
      this.ui.toast(`${it.name} у руках`);
    } else if (it.gear === "spark") {
      if (this.jobs.parcel) { this.ui.toast("Руки зайняті посилкою"); return; }
      invAdd(this.profile, id, -1);
      p.held = id; p.heldUntil = this.time + 30;
      sfx("spark");
      this.ui.toast("Бенгальський вогник запалено! 30 секунд свята");
    } else if (it.gear === "photo") {
      this.takePhoto();
    }
  }

  takePhoto() {
    sfx("photo");
    this.flashUntil = this.time + 0.35;
    requestAnimationFrame(() => {
      try {
        const a = document.createElement("a");
        a.download = `snow-stories-${Date.now()}.png`;
        a.href = this.canvas.toDataURL("image/png");
        a.click();
        this.ui.toast("Клац! Фото збережено");
      } catch { this.ui.toast("Не вдалося зберегти фото"); }
    });
  }

  useItem(id) {
    const it = ITEMS[id];
    if (it?.gear) { this.useGear(id); return; }
    if (!it || !it.food) return;
    if ((this.profile.inv[id] || 0) <= 0) return;
    invAdd(this.profile, id, -1);
    const p = this.player;
    p.held = id; p.heldUntil = this.time + 45;
    if (it.speed) p.speedUntil = this.time + it.speed;
    this.profile.stats.cups = (this.profile.stats.cups || 0) + 1;
    this.ui.toast(`${it.name}: смакота!${it.speed ? ` Бадьорість на ${it.speed} с` : ""}`);
  }

  // ---------- работы ----------
  roleId() {
    const j = this.jobs;
    if (this.ui.baristaOn) return "barista";
    if (j.fishing) return "fisher";
    if (j.parcel) return "post";
    if (j.feedAt && this.time < j.feedAt - 30) return "herder";
    return "";
  }

  earn(n, why) {
    sfx("coin");
    addCoins(this.profile, n, why);
    this.ui.toast(`+${n} ❄ — ${why}`, "coin");
    const p = this.player;
    for (let i = 0; i < 8; i++) this.parts.push({ type: "spark", x: p.x, y: p.y - 20, vx: (Math.random() - 0.5) * 60, vy: -30 - Math.random() * 40, t: 0, life: 0.8 });
  }

  spawnPile() {
    const m = this.outdoor;
    const r = Math.random;
    for (let k = 0; k < 60; k++) {
      const tx = Math.floor(r() * m.w), ty = Math.floor(r() * m.h);
      const t = m.tiles[ty * m.w + tx];
      if ((t !== T.PATH && t !== T.PLAZA) || m.solid[ty * m.w + tx]) continue;
      const x = tx * TILE + 8, y = ty * TILE + 10;
      if (this.jobs.piles.some((pp) => dist(pp.x, pp.y, x, y) < 48)) continue;
      this.jobs.piles.push({ x, y, seed: Math.floor(r() * 1000) });
      return;
    }
  }

  updateJobs(dt) {
    const j = this.jobs, p = this.player, m = this.outdoor;
    // уборка снега
    if (j.shovel) {
      if (!this.held("e", "у") || dist(p.x, p.y - 4, j.shovel.pile.x, j.shovel.pile.y) > 24) j.shovel = null;
      else {
        j.shovel.t += dt;
        if (Math.random() < 0.5) this.parts.push({ type: "snow", x: j.shovel.pile.x + (Math.random() - 0.5) * 10, y: j.shovel.pile.y - 4, vx: (Math.random() - 0.5) * 50, vy: -40 - Math.random() * 30, t: 0, life: 0.6 });
        if (j.shovel.t >= 1.2) {
          j.piles = j.piles.filter((x) => x !== j.shovel.pile);
          j.shovel = null;
          this.profile.stats.shoveled++;
          this.lastShovel = this.time;
          sfx("shovel");
          this.earn(3, "доріжку розчищено");
          setTimeout(() => this.spawnPile(), 8000 + Math.random() * 8000);
        }
      }
    }
    // похід: відмітки на маршруті
    if (this.map.forest && this.map.pois) {
      if (!this.hike || this.hike.scene !== this.sceneId) this.hike = { scene: this.sceneId, seen: new Set() };
      this.map.pois.forEach((poi, i) => {
        if (this.hike.seen.has(i) || dist(p.x, p.y, poi.x, poi.y) > 46) return;
        this.hike.seen.add(i);
        this.earn(2, poi.name);
        if (this.hike.seen.size === this.map.pois.length) setTimeout(() => this.earn(10, "похід завершено!"), 700);
      });
    }
    // каток
    if (m.jobs?.rink && this.sceneId === "out") {
      const cps = m.jobs.rink.cps;
      const bx = cps.map((c) => c.x), byy = cps.map((c) => c.y);
      const onIce = tileAt(m, p.x, p.y) === T.ICE && p.x > Math.min(...bx) - 60 && p.x < Math.max(...bx) + 60 && p.y > Math.min(...byy) - 60 && p.y < Math.max(...byy) + 60;
      if (!onIce) { j.rinkNext = -1; j.rinkCount = 0; }
      else {
        for (let i = 0; i < cps.length; i++) {
          if (dist(p.x, p.y, cps[i].x, cps[i].y) < 26) {
            if (j.rinkNext === -1) { j.rinkStart = i; j.rinkNext = (i + 1) % cps.length; j.rinkCount = 1; }
            else if (i === j.rinkNext) {
              j.rinkNext = (i + 1) % cps.length; j.rinkCount++;
              if (j.rinkCount > cps.length) {
                j.rinkCount = 1;
                this.profile.stats.laps++;
                this.earn(m.jobs.rink.reward, "коло на ковзанці!");
              }
            }
          }
        }
      }
    }
    // рыбалка
    if (j.fishing) {
      const f = j.fishing;
      f.t += dt;
      if (!f.bite && f.t > f.biteAt) { f.bite = true; f.biteT = f.t; sfx("bite"); }
      if (f.bite && f.t > f.biteT + 1.0) {
        f.bite = false; f.biteAt = f.t + 2 + Math.random() * 4;
        this.ui.toast("Клювало, але зірвалося... чекаємо далі");
      }
    }
    if (this.pendingHouse && this.time - this.pendingHouse.at > 5) { this.pendingHouse = null; this.ui.toast("Сервер не відповів, спробуйте ще раз"); }
  }

  startFishing(it) {
    const p = this.player;
    this.jobs.fishing = { it, t: 0, biteAt: 2 + Math.random() * 4, bite: false };
    p.dir = p.y < it.y ? 0 : 3;
    if (Math.abs(p.x - it.x) > Math.abs(p.y - it.y)) p.dir = p.x < it.x ? 2 : 1;
    this.ui.toast("Чекайте на клювання й тисніть E, коли з'явиться «!»");
  }

  hookFish() {
    const f = this.jobs.fishing;
    if (!f.bite) { f.biteAt = f.t + 2 + Math.random() * 4; this.ui.toast("Зарано! Риба злякалася"); return; }
    const r = Math.random();
    this.jobs.fishing = null;
    sfx("splash");
    if (r < 0.1) { invAdd(this.profile, "goldfish"); this.ui.toast("Ого! Золота рибка! Продайте її в кафе", "coin"); }
    else if (r < 0.92) { invAdd(this.profile, "fish"); this.ui.toast("Спіймано рибу! Продайте її в кафе"); }
    else { this.ui.toast("Це старий валянок... викинули назад"); }
    this.profile.stats.fish++;
  }

  takeParcel() {
    if (this.jobs.parcel) { this.ui.toast(`Віднесіть посилку в будинок №${this.jobs.parcel.num}`); return; }
    const hs = this.outdoor.houses;
    const h = hs[Math.floor(Math.random() * hs.length)];
    this.jobs.parcel = { house: h.id, num: h.num, door: h.door };
    this.player.held = "parcel"; this.player.heldUntil = 1e12;
    this.ui.toast(`Посилка для будинку №${h.num}. Йдіть за стрілкою!`);
  }

  deliverParcel() {
    this.jobs.parcel = null;
    this.player.held = ""; this.player.heldUntil = 0;
    this.profile.stats.deliveries++;
    this.earn(12, "посилку доставлено");
  }

  feedReindeer() {
    if (this.time < this.jobs.feedAt) { this.ui.toast("Олені вже ситі, зазирніть пізніше"); return; }
    this.jobs.feedAt = this.time + 45;
    for (const n of this.npcs.get("out") || []) if (n.kind === "reindeer") n.heart = this.time + 3;
    this.earn(3, "оленів нагодовано");
  }

  baristaReward(n) { if (n > 0) this.earn(n, "зміна бариста"); }

  // ---------- снежки ----------
  throwSnowball(toMouse) {
    if (this.sceneId !== "out" || this.cutscene || this.build) return;
    // з ключкою в руках — замість сніжки удар по шайбі
    if (this.player.hk && this.map.carnival?.rink) { this.shootPuck(toMouse); return; }
    if (this.time < (this.snowCd || 0)) return;
    this.snowCd = this.time + 0.5;
    const p = this.player;
    let tx, ty;
    if (toMouse && this.mouse.active) { tx = this.camX + this.mouse.x / this.zoom; ty = this.camY + this.mouse.y / this.zoom; }
    else {
      const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][p.dir];
      tx = p.x + d[0] * 80; ty = p.y + d[1] * 80;
    }
    this.addSnowball(p.x, p.y - 14, tx, ty, true);
    sfx("throw");
    this.net?.send({ t: "snow", x: p.x, y: p.y - 14, tx, ty });
  }

  addSnowball(x, y, tx, ty, mine = false) {
    const d = dist(x, y, tx, ty);
    this.snowballs.push({ x0: x, y0: y, x1: tx, y1: ty, t: 0, dur: Math.max(0.25, d / 170), h: Math.min(30, d * 0.25), mine });
  }

  // ---------- частицы ----------
  updateParticles(dt) {
    for (const s of this.snowballs) {
      s.t += dt;
      if (s.t >= s.dur && !s.done) {
        s.done = true;
        sfx("hit", this.hearVol(s.x1, s.y1));
        for (let i = 0; i < 10; i++) this.parts.push({ type: "snow", x: s.x1, y: s.y1, vx: (Math.random() - 0.5) * 70, vy: -Math.random() * 60, t: 0, life: 0.5 });
        const hitR = (x, y) => dist(x, y - 10, s.x1, s.y1) < 12;
        for (const r of this.remotes.values()) if (r.sc === this.sceneId && hitR(r.x, r.y)) r.splat = this.time + 1.5;
        if (hitR(this.player.x, this.player.y)) this.player.splat = this.time + 1.5;
        // мішені тиру на карнавалі
        if (this.map.carnival && this.sceneId === "out") for (const tg of this.map.carnival.targets) {
          if ((tg.down || 0) > this.time || Math.abs(tg.x - s.x1) > 11 || Math.abs(tg.y - s.y1) > 18) continue;
          tg.down = this.time + 2.5;
          sfx("e_star", 0.6);
          if (s.mine) this.progressQuest("targets");
        }
      }
    }
    this.snowballs = this.snowballs.filter((s) => !s.done);
    // дым из труб
    if (this.sceneId === "out" && Math.random() < dt * 30) {
      const objs = this.visibleObjects(60).filter((o) => o.smoke);
      if (objs.length) {
        const o = objs[Math.floor(Math.random() * objs.length)];
        this.parts.push({ type: "smoke", x: o.smoke[0] + (Math.random() - 0.5) * 3, y: o.smoke[1], vx: 4 + Math.random() * 4, vy: -10 - Math.random() * 6, t: 0, life: 3 + Math.random() * 2, s: 2 });
      }
    }
    // искры костров
    for (const o of this.visibleObjects(20)) {
      if (OBJ[o.type].fire && Math.random() < dt * 10) {
        const cx = o.px + o.fw * 8, cy = o.py + (o.type === "campfire" ? 6 : 8);
        this.parts.push({ type: "ember", x: cx + (Math.random() - 0.5) * 6, y: cy, vx: (Math.random() - 0.5) * 10, vy: -20 - Math.random() * 20, t: 0, life: 0.9 });
      }
    }
    const holders = [[this.player, this.player.held, this.sceneId], ...[...this.remotes.values()].map((r) => [r, r.h, r.sc])];
    for (const [pl, h, sc] of holders) {
      if (sc !== this.sceneId) continue;
      const hx = pl.x + ((pl.dir ?? pl.d) === 1 ? -8 : (pl.dir ?? pl.d) === 2 ? 4 : -8);
      if (h === "sparkler" && Math.random() < dt * 40) this.parts.push({ type: "fire", x: hx + 1, y: pl.y - 14, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 50, t: 0, life: 0.35 + Math.random() * 0.3 });
      if (h === "guitar" && Math.random() < dt * 2.2) this.parts.push({ type: "note", x: pl.x + (Math.random() - 0.5) * 8, y: pl.y - 30, vx: (Math.random() - 0.5) * 10, vy: -14, t: 0, life: 1.8 });
    }
    for (const q of this.parts) {
      q.t += dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.type === "snow" || q.type === "spark" || q.type === "fire") q.vy += 160 * dt;
      if (q.type === "fw") { q.vy += 30 * dt; q.vx *= 0.985; }
      if (q.type === "smoke") { q.vx += Math.sin(this.time + q.y * 0.05) * 2 * dt; q.s += dt * 1.5; }
    }
    // феєрверки над карнавалом увечері
    if (this.map.fireworks && this.sceneId === "out" && nightness(gameHour()) > 0.35) {
      this._fwT = (this._fwT || 0) - dt;
      if (this._fwT <= 0) {
        this._fwT = 0.8 + Math.random() * 1.4;
        const cx = this.camX + 30 + Math.random() * (this.vw - 60), cy = this.camY + 20 + Math.random() * this.vh * 0.32;
        const col = ["255,90,120", "255,214,90", "120,220,255", "160,255,170", "220,140,255"][Math.floor(Math.random() * 5)];
        for (let k = 0; k < 34; k++) { const a = (k / 34) * Math.PI * 2, sp = 34 + Math.random() * 26; this.parts.push({ type: "fw", x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: 1.2 + Math.random() * 0.5, c: col }); }
        sfx("spark", 0.25);
      }
    }
    this.parts = this.parts.filter((q) => q.t < q.life);
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
    const now = this.time;
    if (this.footprints.length && now - this.footprints[0].t > 30) this.footprints = this.footprints.filter((f) => now - f.t < 30);
  }

  // ---------- NPC ----------
  initNpcs(scene, map) {
    const list = (map.npcSpawns || []).map((s, i) => ({ ...s, id: i, homeX: s.x, homeY: s.y, tx: s.x, ty: s.y, dir: s.dir ?? 0, anim: 0, wait: Math.random() * 3, left: Math.random() < 0.5 }));
    this.npcs.set(scene, list);
  }

  updateNpcs(dt) {
    const list = this.npcs.get(this.sceneId) || [];
    const p = this.player;
    for (const n of list) {
      if (n.hidden) continue;
      if (n.static && n.sit) continue;
      if (n.static) {
        const d = dist(n.x, n.y, p.x, p.y);
        n.dir = d < 64 ? (Math.abs(p.x - n.x) > Math.abs(p.y - n.y) ? (p.x < n.x ? 1 : 2) : p.y < n.y ? 3 : 0) : 0;
        continue;
      }
      n.wait -= dt;
      const d = dist(n.x, n.y, n.tx, n.ty);
      if (d < 2) {
        n.moving = false;
        if (n.wait <= 0) {
          const [x0, y0, x1, y1] = n.bounds;
          n.tx = x0 + Math.random() * (x1 - x0); n.ty = y0 + Math.random() * (y1 - y0);
          n.wait = 2 + Math.random() * 5;
        }
      } else {
        const sp = n.kind === "husky" ? 30 : 18;
        const nx = n.x + ((n.tx - n.x) / d) * sp * dt, ny = n.y + ((n.ty - n.y) / d) * sp * dt;
        if (!isSolid(this.map, nx, ny)) { n.x = nx; n.y = ny; } else { n.tx = n.x; n.ty = n.y; }
        n.left = n.tx < n.x;
        n.moving = true;
        n.anim += dt * 6;
      }
    }
  }

  // ---------- сеть ----------
  onTime(m) {
    setServerTime(m.now);
    if (m.skip) this.nightSkipped(m);
  }

  onWelcome(m) {
    setServerTime(m.now);
    if (m.hockey) { const H = m.hockey; this.hk = { r: H.r | 0, b: H.b | 0, seq: H.seq | 0, puck: H.puck ? { ...H.puck } : null, reported: -1, changed: 0, noTake: 0, sendT: 0 }; }
    for (const pl of m.players) this.addRemote(pl);
    for (const [id, h] of Object.entries(m.houses || {})) { this.houses.set(id, h); this.applyHouseColor(id, h.color); }
  }

  // ---------- цвет будинку ----------
  applyHouseColor(id, color) {
    const o = this.outdoor.objects.find((x) => x.houseId === id);
    if (!o) return;
    o._def = o._def || { wall: o.wall, roof: o.roof };
    const wall = color?.wall || o._def.wall, roof = color?.roof || o._def.roof;
    if (o.wall === wall && o.roof === roof) return;
    o.wall = wall; o.roof = roof;
    prepareObject(o);
  }

  applyInterior(map, color) {
    if (map._defInner === undefined) map._defInner = map.wallColor;
    const c = color?.inner || map._defInner;
    if (map.wallColor === c) return;
    map.wallColor = c;
    map.ground = renderGround(map);
  }

  setHouseColor(color) {
    const p = this.profile;
    p.houseColor = color && (color.wall || color.roof || color.inner) ? color : null;
    saveProfile(p);
    if (!this.myHouse) return;
    const h = this.houses.get(this.myHouse);
    if (h) h.color = p.houseColor;
    this.applyHouseColor(this.myHouse, p.houseColor);
    if (this.currentHouseId() === this.myHouse) this.applyInterior(this.map, p.houseColor);
    if (this.net?.online) this.net.send({ t: "hcolor", color: p.houseColor });
  }

  addRemote(pl) {
    const r = { ...pl, tx: pl.x, ty: pl.y, anim: 0, bubble: null, emote: null };
    this.remotes.set(pl.id, r);
    return r;
  }

  onNet(m) {
    switch (m.t) {
      case "join": {
        this.addRemote(m.p);
        this.ui.addChat({ sys: true, text: `${m.p.name} ${gw("приїхав", "приїхала", m.p.look)} до ${MAP_INFO[this.mapId].name}` });
        break;
      }
      case "time": this.onTime(m); break;
      case "leave": {
        const r = this.remotes.get(m.id);
        if (r) this.ui.addChat({ sys: true, text: `${r.name} ${gw("поїхав", "поїхала", r.look)}` });
        this.remotes.delete(m.id);
        break;
      }
      case "s": {
        let r = this.remotes.get(m.id);
        if (!r) return;
        if (r.sc !== m.sc) { r.x = m.x; r.y = m.y; }
        r.tx = m.x; r.ty = m.y; r.d = m.d; r.m = m.m; r.sc = m.sc; r.a = m.a; r.h = m.h; r.r = m.r; r.hk = m.hk || "";
        // хто з улюбленців сидить (застосовується в updatePet)
        const pkKey = JSON.stringify([m.pk || 0, m.ps || 0]);
        if (pkKey !== r.pkKey) { r.pkKey = pkKey; r.pk = Array.isArray(m.pk) ? m.pk : null; r.ps = Array.isArray(m.ps) ? m.ps : null; r.petSeq = (r.petSeq || 0) + 1; }
        break;
      }
      case "look": {
        const r = this.remotes.get(m.id);
        if (r) { r.look = m.look; r.name = m.name; }
        break;
      }
      case "chat": {
        const r = this.remotes.get(m.id);
        if (r && r.sc === this.sceneId) r.bubble = { text: m.text, me: m.me, until: this.time + 6 };
        sfx("chat", r && r.sc === this.sceneId ? 1 : 0.5);
        this.ui.addChat({ name: m.name, text: m.text, me: m.me, away: r && r.sc !== this.sceneId });
        break;
      }
      case "gift": this.receiveGift(m); break;
      case "giftfx": this.addGiftFx(m.from, m.to, m.g); break;
      case "emote": {
        const r = this.remotes.get(m.id);
        const pm = typeof m.e === "string" ? /^p([a-z]+)(?:\.([0-2]))?$/.exec(m.e) : null;
        if (pm && PET_ACTS.includes(pm[1])) {
          if (r?.petSts && r.sc === this.sceneId) {
            const kind = pm[2] != null ? PET_ORDER[+pm[2]] : remotePetList(r.look)[0]?.kind;
            const st = kind && r.petSts.get(kind);
            if (st) this.startPetAct(st, r, r.d, pm[1]);
          }
          break;
        }
        if (r) {
          r.emote = { e: m.e, until: this.time + 3 };
          if (r.sc === this.sceneId) sfx("e_" + m.e, 0.6 * this.hearVol(r.x, r.y));
        }
        break;
      }
      case "puck": this.onPuck(m); break;
      case "goal": this.onGoal(m); break;
      case "snow": {
        if (m.sc === this.sceneId) { this.addSnowball(m.x, m.y, m.tx, m.ty); sfx("throw", 0.7 * this.hearVol(m.x, m.y)); }
        break;
      }
      case "house": {
        const prev = this.houses.get(m.house);
        if (m.owner == null) {
          this.houses.delete(m.house);
          if (this.myHouse === m.house) this.myHouse = null;
          this.applyHouseColor(m.house, null);
          if (prev && this.currentHouseId() === m.house && !this.isMine(prev)) this.ui.toast(`${gw("Господар поїхав", "Господиня поїхала", this.ownerLook(prev))} — будинок знову вільний`);
        } else {
          this.houses.set(m.house, { owner: m.owner, name: m.name, layout: m.layout || [], color: m.color || null, guests: m.guests || [], mates: m.mates || [] });
          // сусід переставив меблі в нашому будинку — приймаємо (обстановка зберігається в нашому профілі)
          if (m.layoutBy && m.owner === this.net?.id && m.layoutBy !== this.net?.id) {
            this.profile.layout = (m.layout || []).map((it) => ({ ...it }));
            this.houses.get(m.house).layout = this.profile.layout;
            saveProfile(this.profile);
            const who = this.remotes.get(m.layoutBy)?.name || "Сусід";
            if (!this._mateToastT || this.time - this._mateToastT > 8) { this._mateToastT = this.time; this.ui.toast(`${who} облаштовує ваш спільний будинок`); }
          }
          if (m.heir && m.owner === this.net?.id) {
            // господар поїхав, і будинок перейшов до нас як до сусіда
            this.myHouse = m.house;
            this.net.send({ t: "layout", layout: this.profile.layout });
            this.net.send({ t: "hcolor", color: this.profile.houseColor });
            this.ui.toast(`Господар поїхав — тепер будинок №${m.house.slice(1)} ваш!`);
            sfx("house");
          }
          this.applyHouseColor(m.house, m.color);
          if (m.owner === this.net?.id) {
            if (this.myHouse && this.myHouse !== m.house) this.houses.delete(this.myHouse);
            this.myHouse = m.house;
            if (this.pendingHouse && this.pendingHouse.id === m.house) {
              const it = this.pendingHouse.it;
              this.pendingHouse = null;
              this.ui.toast(`Тепер будинок №${it.num} — ваш! Натисніть «Облаштувати» (B) усередині.`); sfx("house");
              this.enterScene("house:" + m.house, { tx: it.tx, ty: it.ty });
            }
          }
        }
        if (this.currentHouseId() === m.house) this.refreshFurniture();
        break;
      }
      case "knock": {
        this.ui.showKnock(m, (role) => this.answerKnock(m.house, m.from, role));
        sfx("door");
        break;
      }
      case "knocked": {
        const h = this.houses.get(m.house);
        this.ui.toast(`Тук-тук! Чекаємо, поки ${h?.name || "господар"} відчинить...`);
        break;
      }
      case "enter":
      case "admitted": {
        const k = this.pendingKnock;
        if (m.t === "admitted") this.ui.toast(m.role === "mate" ? `Тепер ви сусід у будинку №${m.house.slice(1)} — це і ваш дім!` : `${m.owner || "Господар"} запрошує вас у гості!`);
        if (k && k.id === m.house && this.sceneId === "out" && dist(this.player.x, this.player.y, k.it.tx * TILE + 8, k.it.ty * TILE + 8) < 60) {
          this.pendingKnock = null;
          this.enterScene("house:" + m.house, { tx: k.it.tx, ty: k.it.ty });
        }
        break;
      }
      case "denied": {
        this.pendingKnock = null;
        this.ui.toast(`${m.owner || "Господар"} зараз не може прийняти гостей`);
        break;
      }
      case "revoked": {
        this.ui.toast(`${m.owner || "Господар"} забрав дозвіл заходити в будинок №${m.house.slice(1)}`);
        if (this.currentHouseId() === m.house) this.exitInterior();
        break;
      }
      case "err": {
        if (m.code === "taken") { this.pendingHouse = null; this.ui.toast("Цей будинок щойно зайняли!"); }
        break;
      }
    }
  }

  sendState() {
    if (!this.net?.online) return;
    const p = this.player;
    const sc = this.cutscene?.type === "ride" ? "ride" : this.sceneId;
    const st = { x: Math.round(p.x), y: Math.round(p.y), d: p.dir, m: p.moving ? 1 : 0, sc, hk: p.hk || "", a: p.wheel ? "wheel" + p.wheel.k : p.carnRide ? (p.sit ? "carns" : "carn") : p.buried ? "buried" : p.climb ? "climb" : p.sleep ? "sleep" : p.lift ? "lift" : p.ride ? p.ride.gear : p.mount ? "deer" : p.sit ? (p.sit.face === "up" ? "situp" : "sit") : this.jobs.fishing ? "fish" : "", h: p.held || "", r: this.roleId() };
    const pk = PET_ORDER.map((k) => (this.petSitting(k) ? [Math.round(this.pets.get(k).x), Math.round(this.pets.get(k).y)] : 0));
    if (pk.some(Boolean)) {
      st.pk = pk;
      const lk = this.profile.look.petKind; // для старих версій гри
      if (lk && this.petSitting(lk)) st.ps = pk[PET_ORDER.indexOf(lk)];
    }
    const key = JSON.stringify(st);
    const now = this.time;
    if ((key !== this.lastSentKey && now - this.lastSend > 0.09) || now - this.lastSend > 2) {
      this.lastSend = now;
      this.lastSentKey = key;
      this.net.send({ t: "s", ...st });
    }
  }

  sendChat(text) {
    text = text.trim().slice(0, 140);
    if (!text) return;
    let me = false;
    if (text.startsWith("/me ")) { me = true; text = text.slice(4); }
    else if (text.startsWith("/")) {
      this.ui.addChat({ sys: true, text: "Команди: /me дія — RP-дія від імені персонажа" });
      return;
    }
    this.player.bubble = { text, me, until: this.time + 6 };
    this.ui.addChat({ name: this.profile.name, text, me, self: true });
    this.net?.send({ t: "chat", text, me });
  }

  // гучність чужого звуку залежно від відстані
  hearVol(x, y) { return Math.max(0, 1 - dist(x, y, this.player.x, this.player.y) / 320); }

  // сісти просто на землю обличчям туди, куди дивимось
  sitGround() {
    const p = this.player;
    if (p.sit) { this.standUp(); return; }
    if (p.mount || p.climb || p.ride || p.lift || p.sleep || p.buried || this.cutscene || this.build) { this.ui.toast("Зараз сісти не вийде"); return; }
    p.sit = { o: null, back: { x: p.x, y: p.y }, face: ["down", "left", "right", "up"][p.dir] || "down" };
    p.vx = p.vy = 0; p.moving = false; p.frame = 0;
    sfx("sit");
  }

  sendEmote(e) {
    if (e === "sit") { this.sitGround(); return; }
    this.player.emote = { e, until: this.time + 3 };
    sfx("e_" + e);
    this.net?.send({ t: "emote", e });
  }

  updateRemotes(dt) {
    const k = Math.min(1, dt * 10);
    for (const r of this.remotes.values()) {
      if (Math.abs(r.tx - r.x) > 200 || Math.abs(r.ty - r.y) > 200) { r.x = r.tx; r.y = r.ty; }
      r.x += (r.tx - r.x) * k; r.y += (r.ty - r.y) * k;
      if (r.m) r.anim += dt * 8;
      if (r.bubble && this.time > r.bubble.until) r.bubble = null;
      if (r.emote && this.time > r.emote.until) r.emote = null;
      if (r.m && r.sc === this.sceneId && this.sceneId === "out") {
        r._fx = r._fx || 0;
        if (Math.hypot(r.x - (r._lx || 0), r.y - (r._ly || 0)) > 7) {
          r._lx = r.x; r._ly = r.y; r._side = !r._side;
          const t = tileAt(this.map, r.x, r.y);
          if (t === T.SNOW || t === T.DEEP) this.footprints.push({ x: r.x + (r._side ? -2 : 2), y: r.y - 1, t: this.time, sc: "out" });
        }
      }
    }
  }

  // ======================= ОТРИСОВКА =======================
  visibleObjects(margin = 0) {
    // один прохід по всіх об'єктах за кадр (із запасом 90), далі лише фільтруємо
    const objs = this.sceneObjects();
    const key = this.camX + "," + this.camY + "," + this.vw + "," + this.vh + "," + objs.length;
    if (this._visKey !== key || this._visObjs !== objs) {
      this._visKey = key; this._visObjs = objs;
      const M = 90, X0 = this.camX - M, Y0 = this.camY - M, X1 = this.camX + this.vw + M, Y1 = this.camY + this.vh + M;
      const list = [];
      for (const o of objs) { const s = o.sprite; if (!(o.sx + s.width < X0 || o.sx > X1 || o.sy + s.height < Y0 || o.sy > Y1)) list.push(o); }
      this._vis = list;
    }
    if (margin >= 90) return this._vis;
    const x0 = this.camX - margin, y0 = this.camY - margin, x1 = this.camX + this.vw + margin, y1 = this.camY + this.vh + margin;
    const out = [];
    for (const o of this._vis) {
      const s = o.sprite;
      if (o.sx + s.width < x0 || o.sx > x1 || o.sy + s.height < y0 || o.sy > y1) continue;
      out.push(o);
    }
    return out;
  }

  render() {
    const v = this.vctx, map = this.map, p = this.player;
    const vw = this.vw, vh = this.vh;
    const t = this.time, hour = gameHour();
    const night = nightness(hour), dusk = duskness(hour);

    if (this.cutscene && (this.cutscene.type === "ride" || this.cutscene.type === "view")) {
      this.renderCutscene(hour);
      return;
    }
    if (p.wheel && p.wheel.view && this.wheelInfo()) {
      this.renderWheelView(hour);
      return;
    }

    // камера
    const mw = map.w * TILE, mh = map.h * TILE;
    // в обустройстве на сенсорному екрані камера дивиться на підлогу кімнати (персонаж стоїть)
    const fa = this.build && this.touchUI && map.floorArea;
    const fx = fa ? (fa[0] + fa[2] / 2) * TILE : p.x, fy = fa ? (fa[1] + fa[3] / 2) * TILE + 12 : p.y;
    let cx = fx - vw / 2, cy = fy - 12 - vh / 2;
    cx = mw <= vw ? (mw - vw) / 2 : clamp(cx, 0, mw - vw);
    const top = map.backdrop ? -56 : 0;
    const inset = this.build ? ((this.viewInsetBottom || 0) * this.dpr) / this.zoom : 0;
    cy += inset / 2;
    cy = mh <= vh - inset ? (mh - vh) / 2 + inset / 2 : clamp(cy, top, mh - vh + inset);
    const avw = this.avalanche?.waveY;
    if (avw != null && this.isOutside()) { const d = Math.abs(avw - p.y); if (d < 260) { const k = (1 - d / 260) * 3; cx += Math.round(Math.sin(t * 47) * k); cy += Math.round(Math.cos(t * 39) * k); } }
    if (map.train) { const e = this.trainElapsed(); if (e > 0 && e < TRAIN.ride - 3) cy += Math.floor(t * 3.1) % 7 === 0 ? 1 : 0; }
    this.camX = Math.round(cx); this.camY = Math.round(cy);
    const X = (x) => Math.round(x - this.camX), Y = (y) => Math.round(y - this.camY);

    v.globalCompositeOperation = "source-over";
    v.globalAlpha = 1;
    v.fillStyle = map.interior ? "#120c0a" : "#e8eef6";
    v.fillRect(0, 0, vw, vh);

    if (map.backdrop && this.camY < map.backdrop.rows * TILE) {
      const fence = map.backdrop.rows * TILE - this.camY;
      const H = clamp(fence, 96, 170);
      drawPanorama(v, 0, fence - H, vw, H + 2, { t, hour, scroll: this.camX, lift: -0.1, backdrop: true });
    }
    // земля
    const sx = Math.max(0, this.camX), sy = Math.max(0, this.camY);
    const sw = Math.min(mw - sx, vw - (sx - this.camX)), sh = Math.min(mh - sy, vh - (sy - this.camY));
    if (sw > 0 && sh > 0) v.drawImage(map.ground, sx, sy, sw, sh, sx - this.camX, sy - this.camY, sw, sh);

    // стіни вагона з вікнами
    if (map.train) this.drawTrainWalls(v, X, Y, t, hour);
    if (map.interior === "station") this.drawStationWalls(v, X, Y, t, hour);
    // окна в интерьере
    if (map.wallWindows) {
      const sky = skyColors(hour);
      for (const w of map.wallWindows) {
        v.fillStyle = "#f2ead8"; v.fillRect(X(w.x - 2), Y(w.y - 2), w.w + 4, w.h + 4);
        const g = v.createLinearGradient(0, Y(w.y), 0, Y(w.y + w.h));
        g.addColorStop(0, sky.top); g.addColorStop(1, sky.bot);
        v.fillStyle = g; v.fillRect(X(w.x), Y(w.y), w.w, w.h);
        if (night > 0.3) for (let i = 0; i < 4; i++) { v.fillStyle = `rgba(255,255,255,${night * (0.5 + 0.5 * Math.sin(t * 2 + i * 3))})`; v.fillRect(X(w.x + 3 + i * 7), Y(w.y + 3 + (i % 2) * 5), 1, 1); }
        v.fillStyle = "#ffffff"; v.fillRect(X(w.x), Y(w.y + w.h - 3), w.w, 3);
        v.fillStyle = "#f2ead8"; v.fillRect(X(w.x + w.w / 2 - 1), Y(w.y), 2, w.h); v.fillRect(X(w.x), Y(w.y + w.h / 2 - 1), w.w, 2);
        if (this.avalanche?.phase === "storm") {
          v.fillStyle = "rgba(240,245,252,0.75)"; v.fillRect(X(w.x), Y(w.y), w.w, w.h);
          v.fillStyle = "#ffffff"; for (let i = 0; i < 10; i++) v.fillRect(X(w.x) + Math.floor((i * 7 + t * 60) % w.w), Y(w.y) + (i * 5) % w.h, 3, 1);
        }
        v.fillStyle = "#a33a2f"; v.fillRect(X(w.x - 4), Y(w.y - 4), 5, w.h + 8); v.fillRect(X(w.x + w.w - 1), Y(w.y - 4), 5, w.h + 8);
      }
    }

    // плоская мебель (ковры)
    if (map.furn) for (const o of map.furn) if (OBJ[o.type].flat) v.drawImage(o.sprite, X(o.sx), Y(o.sy));

    // следы
    for (const f of this.footprints) {
      if (f.sc !== this.sceneId) continue;
      const a = 1 - (t - f.t) / 30;
      if (a <= 0) continue;
      v.fillStyle = f.ice ? `rgba(255,255,255,${a * 0.5})` : `rgba(150,170,200,${a * 0.55})`;
      v.fillRect(X(f.x) - 1, Y(f.y), f.horiz ? 3 : 2, f.horiz ? 1 : 2);
    }

    // сугробы для уборки
    if (this.sceneId === "out") for (const pile of this.jobs.piles) {
      const px = X(pile.x), py = Y(pile.y);
      if (px < -20 || py < -20 || px > vw + 20 || py > vh + 20) continue;
      v.fillStyle = "#d6e2f2"; v.fillRect(px - 8, py - 2, 16, 4);
      v.fillStyle = "#ffffff"; v.fillRect(px - 6, py - 5, 12, 4); v.fillRect(px - 3, py - 7, 6, 2);
      v.fillStyle = "#bfe3ff"; if (Math.sin(t * 4 + pile.seed) > 0.7) v.fillRect(px + 2, py - 6, 1, 1);
      v.fillStyle = "#7a5234"; v.fillRect(px + 7, py - 12, 1, 10); v.fillStyle = "#8a8f99"; v.fillRect(px + 5, py - 3, 5, 3);
    }

    // каток: контрольные флажки
    if (this.sceneId === "out" && map.jobs?.rink && this.jobs.rinkNext >= 0) {
      map.jobs.rink.cps.forEach((c, i) => {
        const on = i === this.jobs.rinkNext;
        const px = X(c.x), py = Y(c.y);
        v.fillStyle = on ? `rgba(255,220,90,${0.5 + 0.5 * Math.sin(t * 6)})` : "rgba(255,255,255,0.35)";
        v.fillRect(px - 6, py - 1, 12, 3);
        v.fillStyle = "#3a3d48"; v.fillRect(px, py - 14, 1, 14);
        v.fillStyle = on ? "#f0c544" : "#d63c3c"; v.fillRect(px + 1, py - 14, 6, 4);
      });
    }

    // тень монорельса
    if (map.track && this.sceneId === "out") this.drawTrack(v, X, Y, true);

    // сортируемые объекты
    const draw = [];
    for (const o of this.visibleObjects(8)) if (!OBJ[o.type].flat) draw.push({ y: o.sortY, o });
    const fishing = this.jobs.fishing;
    // хто спить — малюємо одразу після свого ліжка (голова на подушці)
    // хто на ялинці — малюємо поверх неї, і ялинка гойдається
    for (const o of this.visibleObjects(60)) if (o.type === "xtree") o._occ = false;
    const treeY = (pl, self) => { const tr = this.treeOf(pl, self); if (!tr) return null; tr._occ = true; return tr.sortY + 0.2; };
    const sortY = (pl, self) => { if (self && pl.carnRide) return pl.carnRide.o.sortY + 0.3; if (!self && (pl.a === "carn" || pl.a === "carns")) return pl.y + 140; const ty = treeY(pl, self); if (ty != null) return ty; const bed = (self ? pl.sleep : pl.a === "sleep") && this.bedOf(pl, self); return bed ? bed.sortY + 0.1 : null; };
    if (!(this.cutscene && this.cutscene.type === "ride") && !p.lift && !p.wheel) draw.push({ y: sortY(p, true) ?? p.y + (p.sit ? 8 : 0), pl: p, self: true });
    for (const r of this.remotes.values()) if (r.sc === this.sceneId && r.a !== "lift" && !String(r.a).startsWith("wheel")) draw.push({ y: sortY(r, false) ?? r.y + (r.a === "sit" || r.a === "situp" ? 8 : 0), pl: r });
    for (const n of this.npcs.get(this.sceneId) || []) if (!n.hidden) draw.push({ y: n.y + (n.sit ? 8 : 0), npc: n });
    if (!(this.cutscene && this.cutscene.type === "ride")) for (const pet of this.pets.values()) draw.push({ y: pet.y, pet });
    for (const r of this.remotes.values()) if (r.petSts && r.sc === this.sceneId) for (const pet of r.petSts.values()) draw.push({ y: pet.y, pet });
    for (const pet of this.shelterPets()) draw.push({ y: pet.y, pet });
    if (map.carnival && this.sceneId === "out") for (const it of this.carnivalItems()) draw.push({ y: it.y, item: it });
    if (map.carnival?.rink && this.sceneId === "out" && this.hk?.puck) draw.push({ y: this.hk.puck.y + 0.5, puck: true });
    let trainNow = null;
    if (map.rail && this.sceneId === "out") {
      trainNow = trainState(worldNow() / 1000, map.rail.stopX);
      if (trainNow.x != null && trainNow.x < this.camX + vw + 20 && trainNow.x + TRAIN.len > this.camX - 20) draw.push({ y: map.rail.y + 30, train: trainNow });
    }
    draw.sort((a, b) => a.y - b.y);

    for (const d of draw) {
      if (d.o) this.drawObject(v, d.o, X, Y, night, t);
      else if (d.pl) this.drawPerson(v, d.pl, X, Y, d.self);
      else if (d.npc) this.drawNpc(v, d.npc, X, Y);
      else if (d.pet) this.drawPet(v, d.pet, X, Y);
      else if (d.item) this.drawCarnItem(v, d.item, X, Y);
      else if (d.puck) this.drawPuck(v, X, Y);
      else if (d.train) { const spr = trainSprite(night > 0.35); v.drawImage(spr, X(d.train.x) - 1, Y(map.rail.y + 26) - spr.height + 1); }
    }
    if (map.garlands && this.sceneId === "out") { this.drawGarlands(v, X, Y, t); this.drawStageLights(v, X, Y, t, night); }
    // сидячих гравців видно навіть крізь те, що стоїть перед ними (напівпрозорий силует)
    v.globalAlpha = 0.5;
    for (const d of draw) if (d.pl && (d.self ? d.pl.sit : d.pl.a === "sit" || d.pl.a === "situp")) this.drawPerson(v, d.pl, X, Y, d.self);
    v.globalAlpha = 1;
    this.drawLift(v, X, Y);

    // поплавок
    if (fishing) {
      const it = fishing.it;
      const bob = fishing.bite ? 2 : Math.sin(t * 3) > 0 ? 1 : 0;
      v.fillStyle = "#d63c3c"; v.fillRect(X(it.x) - 1, Y(it.y) - 3 + bob, 3, 2);
      v.fillStyle = "#ffffff"; v.fillRect(X(it.x) - 1, Y(it.y) - 1 + bob, 3, 1);
      v.strokeStyle = "rgba(40,40,50,0.7)"; v.lineWidth = 1;
      v.beginPath(); v.moveTo(X(p.x) + 6.5, Y(p.y) - 16.5); v.lineTo(X(it.x) + 0.5, Y(it.y) - 2.5 + bob); v.stroke();
    }

    // монорельс
    if (map.track && this.sceneId === "out") this.drawTrack(v, X, Y, false);

    // снежки
    for (const s of this.snowballs) {
      const u = clamp(s.t / s.dur, 0, 1);
      const x = lerp(s.x0, s.x1, u), y = lerp(s.y0, s.y1, u);
      const h = Math.sin(u * Math.PI) * s.h;
      v.fillStyle = "rgba(40,60,110,0.25)"; v.fillRect(X(x) - 1, Y(y + 12), 3, 1);
      v.fillStyle = "#ffffff"; v.fillRect(X(x) - 1, Y(y - h) - 1, 3, 3);
      v.fillStyle = "#cfe0f2"; v.fillRect(X(x), Y(y - h) + 1, 2, 1);
    }

    // частицы
    for (const q of this.parts) {
      const a = 1 - q.t / q.life;
      if (q.type === "smoke") { v.fillStyle = `rgba(230,235,245,${a * 0.5})`; const s = Math.round(q.s); v.fillRect(X(q.x) - (s >> 1), Y(q.y) - (s >> 1), s, s); }
      else if (q.type === "ember") { v.fillStyle = `rgba(255,${150 + Math.floor(a * 100)},60,${a})`; v.fillRect(X(q.x), Y(q.y), 1, 1); }
      else if (q.type === "spark") { v.fillStyle = `rgba(190,233,255,${a})`; v.fillRect(X(q.x), Y(q.y), 2, 2); }
      else if (q.type === "fire") { v.fillStyle = a > 0.5 ? `rgba(255,250,210,${a})` : `rgba(255,${150 + Math.floor(a * 160)},60,${a})`; v.fillRect(X(q.x), Y(q.y), 1, 1); }
      else if (q.type === "note") {
        const nx = X(q.x + Math.sin(q.t * 4) * 3), ny = Y(q.y);
        v.fillStyle = `rgba(40,30,60,${a})`; v.fillRect(nx + 2, ny - 5, 1, 5); v.fillRect(nx + 2, ny - 5, 3, 1); v.fillRect(nx, ny - 1, 3, 2);
        v.fillStyle = `rgba(255,220,120,${a})`; v.fillRect(nx + 1, ny - 1, 1, 1);
      }
      else if (q.type === "fw") { v.fillStyle = `rgba(${q.c},${a})`; v.fillRect(X(q.x), Y(q.y), 2, 2); if (a > 0.6) { v.fillStyle = `rgba(255,255,255,${a * 0.6})`; v.fillRect(X(q.x), Y(q.y), 1, 1); } }
      else { v.fillStyle = `rgba(255,255,255,${a})`; v.fillRect(X(q.x), Y(q.y), 2, 2); }
    }

    this.drawGiftFx(v, X, Y);

    // снегопад
    if (!map.interior) {
      for (const f of this.flakes) {
        f.y += (12 + f.z * 22) * (1 / 60);
        const fx = (((f.x + Math.sin(t * 0.8 + f.ph) * 6 - this.camX * f.z) % vw) + vw) % vw;
        const fy = (((f.y - this.camY * f.z) % vh) + vh) % vh;
        v.fillStyle = f.z > 0.9 ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.7)";
        v.fillRect(Math.floor(fx), Math.floor(fy), f.z > 1 ? 2 : 1, f.z > 1 ? 2 : 1);
      }
    }

    // призрак мебели в режиме обустройства
    if (this.build) this.drawBuildGhost(v, X, Y);

    // освещение
    this.drawLighting(v, night, dusk, t, X, Y);
    this.drawStorm(v, X, Y, night, t);

    // стрелка к посылке
    // вывод на экран
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.view, 0, 0, vw * this.zoom, vh * this.zoom);
    this.drawVignette(ctx, night);
    if (this.flashUntil && this.time < this.flashUntil) { ctx.fillStyle = `rgba(255,255,255,${(this.flashUntil - this.time) / 0.35})`; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    this.drawOverlay(ctx, night);
    if (this.cutscene?.type === "fade") {
      const c = this.cutscene, a = Math.sin(clamp(c.t / c.dur, 0, 1) * Math.PI);
      ctx.fillStyle = `rgba(5,8,20,${a})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.text(ctx, c.text, this.canvas.width / 2, this.canvas.height / 2, Math.max(16, this.zoom * 6), `rgba(255,255,255,${a})`, "center");
    }
  }

  drawObject(v, o, X, Y, night, t) {
    const sx = X(o.sx), sy = Y(o.sy);
    if (o.type === "ctarget" && this.map.carnival) {
      const tg = this.map.carnival.targets.find((g) => Math.abs(g.x - (o.px + 8)) < 2);
      if (tg && (tg.down || 0) > this.time) {
        // збита мішень лежить, над нею зірочки
        v.fillStyle = "#5a3a24"; v.fillRect(sx + 4, sy + 24, 8, 2);
        v.fillStyle = "#1b1f2e"; v.fillRect(sx, sy + 20, 16, 5);
        v.fillStyle = "#d63c3c"; v.fillRect(sx + 1, sy + 21, 14, 3); v.fillStyle = "#f2f2f2"; v.fillRect(sx + 5, sy + 21, 6, 3);
        if (Math.floor(t * 6) % 2) { v.fillStyle = "#f0c544"; v.fillRect(sx + 3, sy + 12, 2, 2); v.fillRect(sx + 11, sy + 10, 2, 2); }
        return;
      }
    }
    if (o.type === "ferris") return this.drawFerris(v, o, sx, sy, night, t);
    if (o.type === "xtree" && o._occ) {
      // гойдання: що вище, то сильніше відхиляється (стовбур стоїть)
      const spr = o.sprite;
      for (let y = 0; y < spr.height; y += 2) v.drawImage(spr, 0, y, spr.width, 2, sx + Math.round(this.swayAt(o, y)), sy + y, spr.width, 2);
      for (const l of o.lights) {
        const on = (Math.floor(t * 2 + l.blink * 0.7) % 3) !== 0;
        v.fillStyle = on ? `rgb(${l.c})` : "rgba(60,60,60,0.6)";
        v.fillRect(X(l.x) + Math.round(this.swayAt(o, l.y - o.sy)), Y(l.y), 2, 2);
      }
      return;
    }
    v.drawImage(o.sprite, sx, sy);
    if (o.type === "carousel") this.drawCarouselRide(v, o, sx, sy, night, t);
    if (o.type === "stageback") this.drawStageScreen(v, o, sx, sy, t);
    if (o.type === "clantern" && o._lit) {
      const fl = Math.floor(t * 8) % 2;
      v.fillStyle = "#b8302f"; v.fillRect(sx + 10, sy + 8, 6, 9); v.fillStyle = fl ? "#ffb060" : "#ff9a3c"; v.fillRect(sx + 11, sy + 9, 4, 7); v.fillStyle = "#fff2a8"; v.fillRect(sx + 12, sy + 11, 2, 3);
    }
    if (o.type === "building" && night > 0.05 && o._windows) {
      v.fillStyle = `rgba(255,205,110,${Math.min(0.92, night * 1.1)})`;
      for (const [wx, wy, ww, wh] of o._windows) {
        v.fillRect(sx + wx, sy + wy, ww, wh);
        v.fillStyle = `rgba(120,70,30,${night * 0.6})`;
        v.fillRect(sx + wx + Math.floor(ww / 2), sy + wy, 1, wh); v.fillRect(sx + wx, sy + wy + Math.floor(wh / 2), ww, 1);
        v.fillStyle = `rgba(255,205,110,${Math.min(0.92, night * 1.1)})`;
      }
    }
    if (o.type === "xtree") {
      for (const l of o.lights) {
        const on = (Math.floor(t * 2 + l.blink * 0.7) % 3) !== 0;
        v.fillStyle = on ? `rgb(${l.c})` : "rgba(60,60,60,0.6)";
        v.fillRect(X(l.x), Y(l.y), 2, 2);
      }
    }
    const def = OBJ[o.type];
    if (def.fire) {
      const cx = X(o.px + o.fw * 8), cy = Y(o.py + (o.type === "campfire" ? 9 : 10));
      for (let i = 0; i < 6; i++) {
        const h = 3 + Math.floor((Math.sin(t * 12 + i * 1.7) + 1) * 2.5);
        v.fillStyle = i % 3 === 0 ? "#ffd23c" : i % 3 === 1 ? "#ff8a2a" : "#e0451f";
        v.fillRect(cx - 4 + i + (o.type === "campfire" ? 0 : 0), cy - h, 2, h);
      }
      v.fillStyle = "#fff2a8"; v.fillRect(cx - 1, cy - 3, 2, 3);
    }
    if (o.type === "f_tv") {
      // екран мерехтить там, де він є при цьому повороті (ззаду — не видно)
      const r = (o.r || 0) & 3;
      v.fillStyle = `hsl(${(t * 40) % 360},60%,60%)`;
      if (r === 0) v.fillRect(sx + 7, sy + 3, 18, 7);
      else if (r !== 2) v.fillRect(sx + (r === 1 ? 5 : 10), sy + 11, 1, 22);
    }
    if (o.type === "f_cat" && !((o.r || 0) & 3) && Math.sin(t * 0.7 + o.x) > 0.6) { v.fillStyle = "#ffffff"; v.fillRect(sx + 13, sy + 1 + Math.floor(t * 2) % 3, 2, 1); }
  }

  drawPerson(v, pl, X, Y, self) {
    const act = self ? (pl.buried ? "buried" : pl.climb ? "climb" : pl.sleep ? "sleep" : pl.lift ? "lift" : pl.ride ? pl.ride.gear : pl.mount ? "deer" : "") : pl.a;
    if (act === "deer") return this.drawRider(v, pl, X, Y, self);
    if (act === "sleep") return this.drawSleeper(v, pl, X, Y, self);
    if (act === "climb") return this.drawClimber(v, pl, X, Y, self);
    if (act === "buried") return this.drawBuried(v, pl, X, Y);
    const sit = self ? !!pl.sit : pl.a === "sit" || pl.a === "situp" || pl.a === "sled" || pl.a === "carns";
    const moving = self ? pl.moving : pl.m;
    let dir = self ? pl.dir : pl.d | 0;
    if (!moving && pl.faceUntil > this.time) dir = pl.faceDir;
    let frame = self ? pl.frame : moving ? Math.floor(pl.anim) % 4 : 0;
    const skate = tileAt(this.map, pl.x, pl.y) === T.ICE;
    if (sit) frame = 0;
    // рух тіла під час емоції
    let ox = 0, oy = 0, wave = 0;
    const es = !moving && emoteState(pl, this.time);
    if (es) {
      const t = es.t;
      if (es.e === "laugh") oy = -Math.round(Math.abs(Math.sin(t * 16)) * 1.6);
      else if (es.e === "wow" && t < 0.55) oy = -Math.round(Math.sin((t / 0.55) * Math.PI) * 7);
      else if (es.e === "cold") ox = Math.floor(t * 28) % 2 ? 1 : -1;
      else if (es.e === "dance" && !sit) { oy = -Math.round(Math.abs(Math.sin(t * 9)) * 2.5); dir = [0, 2, 0, 1][Math.floor(t * 3) % 4]; frame = Math.floor(t * 6) % 4; }
      else if (es.e === "what" && t < 2.2 && !sit) dir = [0, 1, 0, 2][Math.floor(t * 2.2) % 4];
      else if (es.e === "heart") oy = -Math.round(Math.max(0, Math.sin(t * 5)) * 1);
      else if (es.e === "wave") { if (!sit) dir = 0; wave = es.t < 2.7 ? 1 + (Math.floor(es.t * 6) % 2) : 0; }
      else if (es.e === "star" && t < 0.5) oy = -Math.round(Math.sin((t / 0.5) * Math.PI) * 5);
    }
    if (act === "ski" || act === "sled") frame = 0;
    const spr = getCharSprite(pl.look || this.profile.look, dir, frame, sit, skate && act !== "ski", wave);
    let sx = X(pl.x) - CAX + ox, sy = Y(pl.y) - CAY + oy;
    if (act === "sled") {
      // санки під вершником
      const bx = X(pl.x) - 10, by = Y(pl.y) - 5;
      v.fillStyle = "#1b1f2e"; v.fillRect(bx - 1, by - 1, 22, 8);
      v.fillStyle = "#d63c3c"; v.fillRect(bx, by, 20, 6); v.fillStyle = "#ff7a6a"; v.fillRect(bx, by, 20, 1);
      v.fillStyle = "#8a8f99"; v.fillRect(bx - 1, by + 7, 22, 1); v.fillRect(bx - 2, by + 5, 2, 2);
      sy -= 3;
    }

    const team = this.map.carnival?.rink ? pl.hk : "";
    const stick = team && !sit && !act;
    if (team) this.drawHockeyRing(v, X(pl.x), Y(pl.y), team);
    if (stick && dir === 3) this.drawStick(v, pl, X, Y, dir, team);
    v.drawImage(spr, sx, sy);
    if (stick && dir !== 3) this.drawStick(v, pl, X, Y, dir, team);
    if (act === "ski") {
      // лижі та палиці
      const fx = X(pl.x), fy = Y(pl.y);
      v.fillStyle = "#1b1f2e";
      if (dir === 1 || dir === 2) { v.fillRect(fx - 11, fy - 2, 22, 4); v.fillStyle = "#d63c3c"; v.fillRect(fx - 10, fy - 1, 20, 2); v.fillStyle = "#ffffff"; v.fillRect(dir === 1 ? fx - 10 : fx + 8, fy - 1, 2, 2); }
      else {
        v.fillRect(fx - 6, fy - 3, 4, 12); v.fillRect(fx + 2, fy - 3, 4, 12);
        v.fillStyle = "#d63c3c"; v.fillRect(fx - 5, fy - 2, 2, 10); v.fillRect(fx + 3, fy - 2, 2, 10);
        v.fillStyle = "#ffffff"; v.fillRect(fx - 5, fy + 6, 2, 2); v.fillRect(fx + 3, fy + 6, 2, 2);
      }
      v.fillStyle = "#5a5f6a"; v.fillRect(sx + 1, sy + 16, 1, 12); v.fillRect(sx + 20, sy + 16, 1, 12);
    }
    if (pl.splat && this.time < pl.splat) {
      v.fillStyle = "#ffffff"; v.fillRect(sx + 7, sy + 7, 4, 2); v.fillRect(sx + 12, sy + 9, 3, 2); v.fillRect(sx + 9, sy + 5, 2, 1);
    }
    const held = self ? pl.held : pl.h;
    if (held && !wave) {
      const hx = dir === 2 ? sx + 13 : dir === 1 ? sx + 4 : dir === 3 ? sx + 16 : sx + 2;
      const hy = sy + 18 + (sit ? 3 : 0) + Math.round(ageDrop(pl.look || this.profile.look, sit) * 0.6);
      if (dir !== 3 || held === "balloon") drawHeld(v, held, hx, hy, this.time);
    }
  }

  // на ялинці: лізе (спиною до нас) або сидить на верхівці й гойдається разом з нею
  drawClimber(v, pl, X, Y, self) {
    const tr = this.treeOf(pl, self);
    const look = pl.look || this.profile.look;
    const climbing = self ? pl.climb.phase !== "top" : tr && Math.abs(pl.y - this.treeTop(tr).y) > 4;
    const spr = climbing ? getCharSprite(look, 3, self ? pl.frame : Math.floor(this.time * 8) % 4, false, false) : getCharSprite(look, 0, 0, true, false);
    const ox = tr ? this.swayAt(tr, pl.y - tr.sy) : 0;
    const ang = tr && !climbing ? this.treeSway(tr) * 0.022 : 0;
    v.save();
    v.translate(X(pl.x) + Math.round(ox), Y(pl.y));
    if (ang) v.rotate(ang);
    v.drawImage(spr, -CAX, -CAY);
    v.restore();
  }

  // сплячий: голова на подушці, решта під ковдрою
  drawSleeper(v, pl, X, Y, self) {
    const bed = this.bedOf(pl, self);
    const head = bed ? this.bedHead(bed) : { x: pl.x, y: pl.y - 14, dir: 0 };
    const spr = getCharSprite(pl.look || this.profile.look, head.dir, 0, false, false);
    const rows = 13; // шапка й обличчя
    const dr = ageDrop(pl.look || this.profile.look);
    v.drawImage(spr, 0, dr, spr.width, rows, X(head.x) - CAX, Y(head.y) - rows + 3, spr.width, rows);
  }

  // вершник на олені (свій або чужий)
  drawRider(v, pl, X, Y, self) {
    const dir = self ? pl.dir : pl.d | 0;
    if (dir === 1) pl._left = true; else if (dir === 2) pl._left = false;
    const left = pl._left ?? false;
    const moving = self ? pl.moving : pl.m;
    const deer = animalSprite("reindeer", moving ? Math.floor((pl.anim || 0) * 0.8) % 2 : 0, left);
    v.drawImage(deer, X(pl.x) - Math.floor(deer.width / 2), Y(pl.y) - deer.height + 2);
    const es = emoteState(pl, this.time);
    const wave = es && es.e === "wave" && es.t < 2.7 ? 1 + (Math.floor(es.t * 6) % 2) : 0;
    const spr = getCharSprite(pl.look || this.profile.look, left ? 1 : 2, 0, true, false, wave);
    v.drawImage(spr, X(pl.x) - CAX + (left ? 2 : -2), Y(pl.y) - CAY - 13);
  }

  // хаскі
  drawPet(v, pet, X, Y) {
    const sitting = pet.act?.a === "sit";
    const kind = petKind(pet.kind);
    if (pet.act?.a === "pounce" && pet.act.phase === "dive") {
      // лисиця пірнула: з кучугури стирчить хвіст і махає
      const x0 = X(pet.x), y0 = Y(pet.y), w = Math.round(Math.sin(this.time * 14) * 2);
      v.fillStyle = "#7f96bb"; v.fillRect(x0 - 9, y0 - 5, 18, 6);
      v.fillStyle = "#f4f8ff"; v.fillRect(x0 - 8, y0 - 6, 16, 6); v.fillRect(x0 - 5, y0 - 8, 10, 2);
      v.fillStyle = "#1b1f2e"; v.fillRect(x0 - 1 + w, y0 - 17, 5, 11);
      v.fillStyle = "#e0793a"; v.fillRect(x0 + w, y0 - 16, 3, 9);
      v.fillStyle = "#f4f0e8"; v.fillRect(x0 + w, y0 - 16, 3, 3);
      return;
    }
    const spr = animalSprite(sitting ? kind + "sit" : kind, pet.moving ? Math.floor(pet.anim) % 2 : 0, pet.left);
    const hop = Math.round(pet.hop || 0);
    if (hop) { v.fillStyle = "rgba(40,60,110,0.25)"; v.fillRect(X(pet.x) - 7, Y(pet.y), 14, 2); }
    v.drawImage(spr, X(pet.x) - Math.floor(spr.width / 2), Y(pet.y) - spr.height + 2 - hop);
    const A = pet.act;
    const stick = (x, y) => { v.fillStyle = "#3a2416"; v.fillRect(x - 5, y - 1, 11, 3); v.fillStyle = "#8a5a3b"; v.fillRect(x - 4, y, 9, 1); };
    if (pet.carry) stick(X(pet.x) + (pet.left ? -9 : 9), Y(pet.y) - 6);
    if (A?.a === "fetch") {
      if (A.phase === "fly") {
        const u = clamp((this.time - A.t0) / A.dur, 0, 1);
        stick(X(lerp(A.x0, A.x1, u)), Y(lerp(A.y0, A.y1, u)) - Math.round(Math.sin(u * Math.PI) * 20));
      } else if (A.phase === "run") stick(X(A.x1), Y(A.y1));
    }
    if (pet.emote && this.time < pet.emote) {
      const k = 1 - (pet.emote - this.time) / 2.5;
      v.fillStyle = "#e83a5a";
      const hx = X(pet.x) - 2, hy = Y(pet.y) - spr.height - 6 - Math.floor(k * 10);
      v.fillRect(hx, hy, 2, 2); v.fillRect(hx + 3, hy, 2, 2); v.fillRect(hx, hy + 1, 5, 2); v.fillRect(hx + 1, hy + 3, 3, 1); v.fillRect(hx + 2, hy + 4, 1, 1);
    }
  }

  // крісельний підйомник: трос, крісла й пасажири (над деревами)
  drawLift(v, X, Y) {
    const L = this.map.lift;
    if (!L || this.sceneId !== "out") return;
    const H = 50;
    const xa = X(L.x - 6), xb = X(L.x + 6), ya = Y(L.y0 - H), yb = Y(L.y1 - H);
    if (Math.max(xa, xb) < -20 || Math.min(xa, xb) > this.vw + 20) return;
    v.fillStyle = "rgba(30,34,48,0.9)";
    v.fillRect(xa, ya, 1, yb - ya); v.fillRect(xb, ya, 1, yb - ya);
    const riders = [];
    if (this.player.lift) riders.push({ pl: this.player, self: true });
    for (const r of this.remotes.values()) if (r.sc === "out" && r.a === "lift") riders.push({ pl: r });
    const len = L.y1 - L.y0, speed = len / 11, gap = 58;
    const chair = liftChair(false);
    for (let k = 0; k * gap < len; k++) {
      const pos = (this.time * speed + k * gap) % len;
      for (const [cx, cy] of [[L.x - 6, L.y1 - pos], [L.x + 6, L.y0 + pos]]) {
        if (riders.some(({ pl }) => Math.abs(pl.x - cx) < 4 && Math.abs(pl.y - cy) < 34)) continue;
        v.drawImage(chair, X(cx) - 9, Y(cy - H));
      }
    }
    for (const { pl, self } of riders) {
      v.drawImage(liftChair(true), X(pl.x) - 9, Y(pl.y - H));
      const up = pl.x < L.x;
      const spr = getCharSprite(pl.look || this.profile.look, up ? 3 : 0, 0, true, false);
      v.drawImage(spr, X(pl.x) - CAX, Y(pl.y - H) + 20 - CAY);
      void self;
    }
  }

  drawNpc(v, n, X, Y) {
    if (n.hidden) return;
    if (n.kind === "person") {
      const spr = getCharSprite(n.look, n.dir || 0, 0, !!n.sit, false);
      v.drawImage(spr, X(n.x) - CAX, Y(n.y) - CAY);
      return;
    }
    const spr = animalSprite(n.kind, n.moving ? Math.floor(n.anim) % 2 : 0, n.left);
    v.drawImage(spr, X(n.x) - Math.floor(spr.width / 2), Y(n.y) - spr.height + 2);
    if (n.heart && this.time < n.heart) {
      v.fillStyle = "#e83a5a";
      const hx = X(n.x) - 2, hy = Y(n.y) - spr.height - 6 - Math.floor((this.time % 1) * 4);
      v.fillRect(hx, hy, 2, 2); v.fillRect(hx + 3, hy, 2, 2); v.fillRect(hx, hy + 1, 5, 2); v.fillRect(hx + 1, hy + 3, 3, 1); v.fillRect(hx + 2, hy + 4, 1, 1);
    }
  }

  monorailPos() {
    const tr = this.map.track;
    const cyc = 64, tt = ((Date.now() / 1000) % cyc);
    let u;
    if (tt < 8) u = 0; else if (tt < 28) u = smooth((tt - 8) / 20); else if (tt < 36) u = 1; else if (tt < 56) u = 1 - smooth((tt - 36) / 20); else u = 0;
    return lerp(tr.y0 + 10, tr.y1 - 34, u);
  }

  drawTrack(v, X, Y, shadowPass) {
    const tr = this.map.track;
    const x = X(tr.x);
    const y0 = Y(tr.y0), y1 = Y(tr.y1);
    if (x < -40 || x > this.vw + 40) return;
    const carY = Y(this.monorailPos());
    if (shadowPass) {
      v.fillStyle = "rgba(40,60,110,0.18)";
      v.fillRect(x + 8, y0 + 18, 6, y1 - y0 - 18);
      v.fillStyle = "rgba(40,60,110,0.25)";
      v.fillRect(x + 6, carY + 20, 20, 40);
      return;
    }
    // опоры
    for (let y = this.map.track.y0 + 80; y < this.map.track.y1 - 20; y += 72) {
      const py = Y(y);
      if (py < -40 || py > this.vh + 40) continue;
      v.fillStyle = "#86909e"; v.fillRect(x - 3, py, 6, 18);
      v.fillStyle = "#b8c0cc"; v.fillRect(x - 3, py, 2, 18);
      v.fillStyle = "#6b7486"; v.fillRect(x - 5, py + 16, 10, 3);
    }
    // балка
    v.fillStyle = "#c8d0dc"; v.fillRect(x - 3, y0, 6, y1 - y0);
    v.fillStyle = "#e8eef6"; v.fillRect(x - 3, y0, 2, y1 - y0);
    v.fillStyle = "#6b7486"; v.fillRect(x + 2, y0, 1, y1 - y0);
    // вагон (вид сверху)
    const cx = x - 9, cy = carY;
    v.fillStyle = "#1b1f2a"; v.fillRect(cx - 1, cy - 1, 20, 42);
    v.fillStyle = "#f2f5fa"; v.fillRect(cx, cy, 18, 40);
    v.fillStyle = "#c0282d"; v.fillRect(cx, cy + 4, 2, 32); v.fillRect(cx + 16, cy + 4, 2, 32);
    v.fillStyle = "#7fb4d8"; v.fillRect(cx + 3, cy + 3, 12, 6); v.fillRect(cx + 3, cy + 31, 12, 6);
    v.fillStyle = "#ffffff"; v.fillRect(cx + 3, cy + 11, 12, 18);
    v.fillStyle = "#dfe6ee"; v.fillRect(cx + 4, cy + 12, 10, 1);
    const n = nightness();
    if (n > 0.3) { v.fillStyle = `rgba(255,210,120,${n})`; v.fillRect(cx + 1, cy + 10, 1, 20); v.fillRect(cx + 16, cy + 10, 1, 20); }
  }

  drawBuildGhost(v, X, Y) {
    const b = this.build;
    const map = this.map;
    const [ax, ay, aw, ah] = map.floorArea;
    v.strokeStyle = "rgba(255,255,255,0.18)";
    v.lineWidth = 1;
    for (let x = ax; x <= ax + aw; x++) { v.beginPath(); v.moveTo(X(x * TILE) + 0.5, Y(ay * TILE)); v.lineTo(X(x * TILE) + 0.5, Y((ay + ah) * TILE)); v.stroke(); }
    for (let y = ay; y <= ay + ah; y++) { v.beginPath(); v.moveTo(X(ax * TILE), Y(y * TILE) + 0.5); v.lineTo(X((ax + aw) * TILE), Y(y * TILE) + 0.5); v.stroke(); }
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    // стрілка «куди дивиться» річ
    const arrow = (x, y, w, h, r) => {
      const cx = X(x * TILE + w * 8), cy = Y(y * TILE + h * 8);
      const d = [[0, 1], [-1, 0], [0, -1], [1, 0]][r & 3];
      const ex = cx + d[0] * (w * 8 + 6), ey = cy + d[1] * (h * 8 + 6);
      v.fillStyle = "#1b1f2e"; v.strokeStyle = "#1b1f2e";
      const tri = (s0, col) => {
        v.fillStyle = col;
        v.beginPath();
        v.moveTo(ex + d[0] * s0, ey + d[1] * s0);
        v.lineTo(ex - d[1] * s0 - d[0] * s0 * 0.4, ey + d[0] * s0 - d[1] * s0 * 0.4);
        v.lineTo(ex + d[1] * s0 - d[0] * s0 * 0.4, ey - d[0] * s0 - d[1] * s0 * 0.4);
        v.closePath(); v.fill();
      };
      tri(6, "#1b1f2e"); tri(4, `rgba(255,214,90,${0.7 + 0.3 * pulse})`);
    };
    // вибрана поставлена річ
    if (b.target != null && this.editLayout()[b.target]) {
      const it = this.editLayout()[b.target], [w, h] = furnDims(it.t, it.r);
      v.strokeStyle = `rgba(255,214,90,${0.6 + 0.4 * pulse})`; v.lineWidth = 2;
      v.strokeRect(X(it.x * TILE) + 1, Y(it.y * TILE) + 1, w * TILE - 2, h * TILE - 2);
      v.lineWidth = 1;
      if (!FURN[it.t].wall) arrow(it.x, it.y, w, h, it.r || 0);
    }
    const pos = b.preview || (this.mouse.active ? (({ tx, ty }) => ({ tx, ty: b.sel && FURN[b.sel].wall ? 1 : ty }))(this.buildTile()) : null);
    if (!pos) return;
    if (b.sel) {
      const f = FURN[b.sel];
      const [w, h] = furnDims(b.sel, b.r);
      const ok = this.placementOk(b.sel, pos.tx, pos.ty, b.r);
      const o = makeObject("f_" + b.sel, pos.tx, pos.ty, { v: b.v % (f.v || 1), r: f.wall ? 0 : b.r });
      v.fillStyle = ok ? "rgba(80,255,140,0.28)" : "rgba(255,60,60,0.32)";
      v.fillRect(X(pos.tx * TILE), Y(pos.ty * TILE), w * TILE, h * TILE);
      v.globalAlpha = 0.78;
      v.drawImage(o.sprite, X(o.sx), Y(o.sy));
      v.globalAlpha = 1;
      v.strokeStyle = ok ? "#5ff0a0" : "#ff6a6a";
      v.strokeRect(X(pos.tx * TILE) + 0.5, Y(pos.ty * TILE) + 0.5, w * TILE - 1, h * TILE - 1);
      if (!f.wall) arrow(pos.tx, pos.ty, w, h, b.r);
    } else if (b.target == null) {
      const idx = this.itemAt(pos.tx, pos.ty);
      v.strokeStyle = idx >= 0 ? "#f0c544" : "rgba(255,255,255,0.5)";
      if (idx >= 0) {
        const it = this.editLayout()[idx], [w, h] = furnDims(it.t, it.r);
        v.strokeRect(X(it.x * TILE) + 0.5, Y(it.y * TILE) + 0.5, w * TILE - 1, h * TILE - 1);
      } else v.strokeRect(X(pos.tx * TILE) + 0.5, Y(pos.ty * TILE) + 0.5, TILE - 1, TILE - 1);
    }
  }

  drawLighting(v, night, dusk, t, X, Y) {
    const map = this.map;
    const interior = !!map.interior;
    const amb = interior
      ? mix("#fff4e6", "#7a6a8e", night * (map.interior === "house" ? 0.75 : 0.5))
      : mix(mix("#ffffff", "#ffc4a0", dusk * 0.6), "#2c3a80", night * 0.93);
    const lights = [];
    for (const o of this.visibleObjects(90)) for (const l of o.lights || []) lights.push(l);
    // вікна й фара потяга
    if (map.rail && this.sceneId === "out" && night > 0.1) {
      const st = trainState(worldNow() / 1000, map.rail.stopX);
      if (st.x != null) {
        for (let i = 30; i < TRAIN.len; i += 46) lights.push({ x: st.x + i, y: map.rail.y + 2, r: 28, c: "255,214,140" });
        lights.push({ x: st.x - 10, y: map.rail.y + 12, r: 46, c: "255,250,225" });
      }
    }
    if (map.track && this.sceneId === "out") lights.push({ x: map.track.x, y: this.monorailPos() + 20, r: 40, c: "255,220,150", night: true });
    if (map.interior === "train") {
      if (map.train?.cab) { lights.push({ x: 2.2 * TILE, y: 4.5 * TILE, r: 40, c: "190,230,255" }); lights.push({ x: 6 * TILE, y: 4.5 * TILE, r: 60, c: "235,242,255" }); }
      else for (let x = 2 * TILE; x < map.w * TILE; x += 3 * TILE) lights.push({ x, y: 5 * TILE, r: 54, c: "235,242,255" });
    } else if (interior && map.interior !== "house" && map.interior !== "kota") {
      const cw = map.w * TILE;
      for (const fx of [0.3, 0.7]) lights.push({ x: cw * fx, y: 4.5 * TILE, r: 90, c: "255,226,170" });
    }
    const heldLight = (pl, h, dir) => {
      if (h === "flashlight") {
        const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][dir ?? 0] || [0, 1];
        lights.push({ x: pl.x + d[0] * 26, y: pl.y - 6 + d[1] * 22, r: 62, c: "255,250,225" });
        lights.push({ x: pl.x + d[0] * 8, y: pl.y - 12 + d[1] * 6, r: 22, c: "255,250,225" });
      } else if (h === "sparkler") lights.push({ x: pl.x, y: pl.y - 16, r: 40, c: "255,200,120", flicker: true });
    };
    if (!(this.cutscene && this.cutscene.type === "ride")) heldLight(this.player, this.player.held, this.player.dir);
    for (const r of this.remotes.values()) if (r.sc === this.sceneId) heldLight(r, r.h, r.d);
    const k = interior ? 0.55 + night * 0.45 : night;
    if (amb !== "#ffffff") {
      const L = this.lctx;
      L.globalCompositeOperation = "source-over";
      L.fillStyle = amb;
      L.fillRect(0, 0, this.vw, this.vh);
      if (map.backdrop && !interior) {
        // небо и горы не затемняем — у панорамы своё освещение
        const fence = map.backdrop.rows * TILE - this.camY;
        if (fence > 0) { L.fillStyle = "#ffffff"; L.fillRect(0, 0, this.vw, fence); }
      }
      L.globalCompositeOperation = "lighter";
      const p = this.player;
      const all = lights.concat([{ x: p.x, y: p.y - 10, r: interior ? 34 : 30, c: "120,140,190", self: true }]);
      for (const l of all) {
        if (l.blink !== undefined && (Math.floor(t * 2 + l.blink * 0.7) % 3) === 0) continue;
        const r = l.r * 1.25 * (l.flicker ? 1 + Math.sin(t * 13 + l.x) * 0.06 + Math.sin(t * 7.3) * 0.04 : 1);
        const x = X(l.x), y = Y(l.y);
        if (x < -r || y < -r || x > this.vw + r || y > this.vh + r) continue;
        const a = l.self ? 0.5 * k : 0.78 * k;
        const rr = Math.max(2, Math.round(r));
        L.globalAlpha = Math.min(1, a);
        L.drawImage(lightSprite(l.c, rr, 0), x - rr, y - rr);
        L.globalAlpha = 1;
      }
      v.globalCompositeOperation = "multiply";
      v.drawImage(this.light, 0, 0);
      // ореол у источников
      v.globalCompositeOperation = "lighter";
      for (const l of lights) {
        if (l.blink !== undefined && (Math.floor(t * 2 + l.blink * 0.7) % 3) === 0) continue;
        const x = X(l.x), y = Y(l.y), r = l.r * 0.45;
        if (x < -r || y < -r || x > this.vw + r || y > this.vh + r) continue;
        const rr = Math.max(2, Math.round(r));
        v.globalAlpha = Math.min(1, 0.35 * k);
        v.drawImage(lightSprite(l.c, rr, 1), x - rr, y - rr);
        v.globalAlpha = 1;
      }
    }
    // отблеск северного сияния
    if (map.aurora && !interior && night > 0.3) {
      v.globalCompositeOperation = "lighter";
      const a = (night - 0.3) / 0.7;
      for (let i = 0; i < this.vw; i += 4) {
        const h = 26 + Math.sin(i * 0.02 + t * 0.3) * 16 + Math.sin(i * 0.05 - t * 0.5) * 6;
        v.fillStyle = `rgba(60,255,160,${0.07 * a * (0.6 + 0.4 * Math.sin(i * 0.03 + t))})`;
        v.fillRect(i, 0, 4, h);
        v.fillStyle = `rgba(150,90,255,${0.05 * a})`;
        v.fillRect(i, h, 4, 12);
      }
    }
    v.globalCompositeOperation = "source-over";
  }

  // ---------- текст поверх ----------
  text(ctx, s, x, y, size, color, align = "center", outline = "rgba(15,18,35,0.9)") {
    ctx.font = `${Math.round(size)}px Arcade, monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = Math.max(2, size / 3);
    ctx.lineJoin = "round";
    ctx.strokeStyle = outline;
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  // пиксельная «пилюля» со скруглёнными ступеньками
  pill(ctx, x, y, w, h, u, fill, edge, hi) {
    ctx.fillStyle = edge;
    ctx.fillRect(x + u, y - u, w - 2 * u, h + 2 * u);
    ctx.fillRect(x, y, w, h);
    ctx.fillRect(x - u, y + u, w + 2 * u, h - 2 * u);
    ctx.fillStyle = fill;
    ctx.fillRect(x + u, y, w - 2 * u, h);
    ctx.fillRect(x, y + u, w, h - 2 * u);
    if (hi) { ctx.fillStyle = hi; ctx.fillRect(x + u, y, w - 2 * u, u); }
  }

  fontUnit() {
    return Math.max(1, Math.round(this.dpr), Math.floor(this.zoom / 1.5));
  }

  // табличка с именем; возвращает верхнюю границу (для пузырей)
  // табличка з іменем: малюємо один раз у маленьке полотно, далі лише копіюємо
  nameplate(ctx, x, yBottom, name, o = {}) {
    if ((o.role && ROLES[o.role]) || !fontsReady()) return this.nameplateRaw(ctx, x, yBottom, name, o);
    const k = this.fontUnit(), u = k;
    const key = [name, k, o.self ? 1 : 0, o.npc ? 1 : 0, o.look ? o.look.g || "m" : "-"].join("|");
    this._plates = this._plates || new Map();
    let pl = this._plates.get(key);
    if (!pl) {
      if (this._plates.size > 200) this._plates.clear();
      const pad = 4 * u, W = 400 * u, H = 40 * u;
      const [c, cx] = makeCanvas(W, H);
      const top = this.nameplateRaw(cx, W / 2, H - pad, name, { ...o, alpha: 1 });
      // обрізаємо зайве
      const img = cx.getImageData(0, 0, W, H).data;
      let minX = W, maxX = 0, minY = H;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (img[(yy * W + xx) * 4 + 3]) { if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (yy < minY) minY = yy; }
      const [c2, x2] = makeCanvas(Math.max(1, maxX - minX + 1), Math.max(1, H - minY));
      x2.drawImage(c, -minX, -minY);
      pl = { c: c2, ox: minX - W / 2, oy: minY - (H - pad), top: top - (H - pad) };
      this._plates.set(key, pl);
    }
    const a = o.alpha ?? 1;
    if (a < 1) ctx.globalAlpha = a;
    ctx.drawImage(pl.c, Math.round(x + pl.ox), Math.round(yBottom + pl.oy));
    if (a < 1) ctx.globalAlpha = 1;
    return Math.round(yBottom) + pl.top;
  }

  nameplateRaw(ctx, x, yBottom, name, o = {}) {
    const k = this.fontUnit(), fs = 8 * k, u = k;
    ctx.font = `${fs}px Arcade, monospace`;
    const tw = Math.ceil(ctx.measureText(name).width);
    const gi = o.look ? iconCanvas(o.look.g === "f" ? "female" : "male") : null;
    const iw = gi ? 6 * u : 0;
    const w = tw + 8 * u + (gi ? iw + 3 * u : 0), h = fs + 6 * u;
    const bx = Math.round(x - w / 2), by = Math.round(yBottom - h);
    const accent = o.self ? "#f0c544" : o.npc ? "#e8a24a" : "#9fd8ff";
    ctx.save();
    ctx.globalAlpha = o.alpha ?? 1;
    this.pill(ctx, bx, by, w, h, u, "rgba(10,14,34,0.86)", "rgba(4,5,14,0.9)", accent);
    // хвостик
    ctx.fillStyle = "rgba(10,14,34,0.86)";
    ctx.fillRect(Math.round(x - u), by + h, 2 * u, u);
    let tx = bx + 4 * u;
    if (gi) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(gi, tx, by + Math.round((h - iw) / 2), iw, iw);
      tx += iw + 3 * u;
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillText(name, tx + u, by + 3 * u + u);
    ctx.fillStyle = o.self ? "#ffe9a0" : o.npc ? "#ffd89a" : "#ffffff";
    ctx.fillText(name, tx, by + 3 * u);
    let top = by - u;
    // профессия
    const role = o.role && ROLES[o.role];
    if (role) {
      const txt = gw(role[0], role[1], o.look);
      const rs = 8 * Math.max(1, k - (k > 2 ? 1 : 0));
      ctx.font = `${rs}px Arcade, monospace`;
      const rw = Math.ceil(ctx.measureText(txt).width);
      const ri = iconCanvas(role[3]);
      const rih = rs + 2 * u;
      const ww = rw + 7 * u + rih, hh = rs + 5 * u;
      const rx = Math.round(x - ww / 2), ry = top - hh - 2 * u;
      this.pill(ctx, rx, ry, ww, hh, u, role[2], "rgba(4,5,14,0.9)", "rgba(255,255,255,0.35)");
      ctx.drawImage(ri, rx + 3 * u, ry + Math.round((hh - rih) / 2), rih, rih);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(txt, rx + 5 * u + rih, ry + Math.round((hh - rs) / 2) + u);
      top = ry - u;
    }
    ctx.restore();
    return top;
  }

  bubble(ctx, text, x, y, size, me) {
    ctx.font = `${Math.round(size)}px Arcade, monospace`;
    const maxW = size * 18;
    const words = text.split(/\s+/);
    const lines = [];
    let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
      else line = test;
    }
    if (line) lines.push(line);
    while (lines.length > 4) lines.shift();
    const lh = size * 1.5;
    const u = Math.max(2, Math.round(size / 8));
    const w = Math.ceil(Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width))) + size * 1.6);
    const h = Math.ceil(lines.length * lh + size * 0.9);
    const bx = Math.round(x - w / 2), by = Math.round(y - h - u * 3);
    // тень
    ctx.fillStyle = "rgba(10,14,34,0.35)";
    ctx.fillRect(bx + u, by + u * 2, w, h);
    this.pill(ctx, bx, by, w, h, u, me ? "#fff3c4" : "#ffffff", "#1b1f2e", me ? "#ffffff" : "#e8f4ff");
    ctx.fillStyle = me ? "#f2e2a8" : "#dfe8f4";
    ctx.fillRect(bx + u, by + h - u, w - 2 * u, u);
    // хвост
    const cx = Math.round(x);
    ctx.fillStyle = "#1b1f2e";
    ctx.fillRect(cx - u * 2, by + h, u * 4, u); ctx.fillRect(cx - u, by + h + u, u * 2, u * 2);
    ctx.fillStyle = me ? "#f2e2a8" : "#dfe8f4";
    ctx.fillRect(cx - u, by + h - u, u * 2, u * 2);
    ctx.fillStyle = me ? "#7a5a10" : "#1b1f2e";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    lines.forEach((l, i) => ctx.fillText(l, x, by + size * 0.55 + i * lh));
  }

  // деревянная табличка здания
  signLabel(ctx, text, x, y, a) {
    if (!fontsReady()) return this.signLabelRaw(ctx, text, x, y, a);
    const k = this.fontUnit();
    this._signs = this._signs || new Map();
    const key = text + "|" + k;
    let sg = this._signs.get(key);
    if (!sg) {
      if (this._signs.size > 120) this._signs.clear();
      const W = 500 * k, H = 30 * k;
      const [c, cx] = makeCanvas(W, H);
      this.signLabelRaw(cx, text, W / 2, H - 2 * k, 1);
      const img = cx.getImageData(0, 0, W, H).data;
      let minX = W, maxX = 0, minY = H;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (img[(yy * W + xx) * 4 + 3]) { if (xx < minX) minX = xx; if (xx > maxX) maxX = xx; if (yy < minY) minY = yy; }
      const [c2, x2] = makeCanvas(Math.max(1, maxX - minX + 1), Math.max(1, H - minY));
      x2.drawImage(c, -minX, -minY);
      sg = { c: c2, ox: minX - W / 2, oy: minY - (H - 2 * k) };
      this._signs.set(key, sg);
    }
    if (a < 1) ctx.globalAlpha = a;
    ctx.drawImage(sg.c, Math.round(x + sg.ox), Math.round(y + sg.oy));
    if (a < 1) ctx.globalAlpha = 1;
  }

  signLabelRaw(ctx, text, x, y, a) {
    const k = this.fontUnit(), fs = 8 * k, u = k;
    ctx.font = `${fs}px Arcade, monospace`;
    const tw = Math.ceil(ctx.measureText(text).width);
    const w = tw + 10 * u, h = fs + 7 * u;
    const bx = Math.round(x - w / 2), by = Math.round(y - h);
    ctx.save();
    ctx.globalAlpha = a;
    this.pill(ctx, bx, by, w, h, u, "#6a3a1c", "#24110a", "#a8673a");
    ctx.fillStyle = "#552c14"; ctx.fillRect(bx + u, by + h - 2 * u, w - 2 * u, u);
    ctx.fillStyle = "#d9b27a";
    ctx.fillRect(bx + 2 * u, by + 2 * u, u, u); ctx.fillRect(bx + w - 3 * u, by + 2 * u, u, u);
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillText(text, x + u, by + 4 * u);
    ctx.fillStyle = "#ffe6a8"; ctx.fillText(text, x, by + 3 * u);
    ctx.restore();
  }

  drawOverlay(ctx, night) {
    const z = this.zoom;
    const fs = 8 * this.fontUnit();
    const SX = (x) => (x - this.camX) * z, SY = (y) => (y - this.camY) * z;
    const p = this.player;
    const people = [];
    if (!(this.cutscene && this.cutscene.type === "ride")) people.push({ pl: p, name: this.profile.name, self: true, look: this.profile.look });
    for (const r of this.remotes.values()) if (r.sc === this.sceneId) people.push({ pl: r, name: r.name, look: r.look });

    // вывески зданий
    for (const l of this.map.labels) {
      const d = dist(l.x, l.y, p.x, p.y);
      if (d > 150) continue;
      const a = clamp((150 - d) / 60, 0, 1);
      this.signLabel(ctx, l.text, SX(l.x + 8), SY(l.y) + fs * 0.6, a);
    }
    // NPC
    for (const n of this.npcs.get(this.sceneId) || []) {
      if (!n.name) continue;
      const top = this.nameplate(ctx, SX(n.x), SY(n.y - 30), n.name, { npc: true });
      if (n.say && this.time < n.say.until) this.bubble(ctx, n.say.text, SX(n.x), top, fs, false);
    }
    // табло відправлень у залі вокзалу
    if (this.map.interior === "station" && this.outdoor.rail) {
      const rail = this.outdoor.rail, st = trainState(worldNow() / 1000, rail.stopX);
      const mmss = (n) => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(Math.max(0, Math.ceil(n % 60)) % 60).padStart(2, "0");
      const dest = rail.destName.toUpperCase();
      const stTxt = st.state === "boarding" ? `ПОСАДКА ${mmss(st.left)}` : st.state === "arriving" ? "ПРИБУВАЄ" : st.state === "departing" ? "ВІДПРАВЛЕНО" : `ЧЕРЕЗ ${mmss(st.next ?? 0)}`;
      const blink = st.state === "boarding" && Math.floor(this.time * 2) % 2 === 0;
      this.text(ctx, "ВІДПРАВЛЕННЯ", SX(6 * 16 + 50), SY(12), fs * 0.62, "#9dffc8", "center", "rgba(0,0,0,0)");
      this.text(ctx, `→ ${dest}`, SX(6 * 16 + 4), SY(22), fs * 0.62, "#ffae3c", "left", "rgba(0,0,0,0)");
      this.text(ctx, stTxt, SX(6 * 16 + 96), SY(22), fs * 0.62, blink ? "#fff2a8" : "#ffae3c", "right", "rgba(0,0,0,0)");
      this.text(ctx, "ПЕРОН 1 · БЕЗКОШТОВНО", SX(6 * 16 + 4), SY(30), fs * 0.55, "#ffae3c", "left", "rgba(0,0,0,0)");
      const av = this.avalanche;
      this.text(ctx, av ? (av.phase === "warn" ? "! ЗАГРОЗА ЛАВИНИ !" : "! БУРАН — НЕ ВИХОДЬТЕ !") : "ГАРНОЇ ДОРОГИ!", SX(6 * 16 + 50), SY(38), fs * 0.55, av ? "#ff6a6a" : "#9dffc8", "center", "rgba(0,0,0,0)");
    }
    // хокейне табло над ковзанкою й напис «ГОЛ!»
    if (this.map.carnival?.rink && this.sceneId === "out") {
      const H = this.hockey();
      const o = this.map.objects.find((x) => x.type === "hscore");
      if (o) {
        this.text(ctx, String(H.r), SX(o.sx + 15), SY(o.sy + 25), fs * 1.5, "#ff8a8a", "center", "rgba(0,0,0,0)");
        this.text(ctx, String(H.b), SX(o.sx + 49), SY(o.sy + 25), fs * 1.5, "#9ac0ff", "center", "rgba(0,0,0,0)");
      }
      if (H.fx && this.time - H.fx.t < 2.6) {
        const W = this.canvas.width, k = this.time - H.fx.t, sz = fs * (3 + Math.min(1, k * 4) * 1.5);
        const col = H.fx.team === "r" ? "#ff6a6a" : "#7aa8ff";
        this.text(ctx, "ГОЛ!", W / 2, this.canvas.height * 0.3, sz, col);
        this.text(ctx, `${H.fx.name} · ${H.fx.score.r}:${H.fx.score.b}`, W / 2, this.canvas.height * 0.3 + fs * 2.6, fs * 1.2, "#ffffff");
        if (H.fx.win) this.text(ctx, `Перемогли ${H.fx.win === "r" ? "червоні" : "сині"}!`, W / 2, this.canvas.height * 0.3 + fs * 4.4, fs * 1.3, "#ffe08a");
      }
    }
    // табло у вагоні: напрямок, швидкість, час до прибуття
    if (this.map.train && !this.map.train.cab) {
      const e = this.trainElapsed(), dest = this.map.train.from === "amela" ? "NORTHLAND" : "AMELA";
      const sp = e > 0 && e < TRAIN.ride ? Math.round((this.trainDist(e + 0.5) - this.trainDist(e)) * 1.1) : 0;
      const left = Math.max(0, Math.ceil(e < 0 ? -e : TRAIN.ride - e));
      const mm = String(Math.floor(left / 60)).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0");
      const msgs = [`→ ${dest}`, e < 0 ? `ВІДПР. ${mm}` : `${sp} КМ/ГОД`, e < 0 ? "ЛАСКАВО ПРОСИМО" : `ПРИБ. ${mm}`];
      this.text(ctx, msgs[Math.floor(this.time / 2.5) % msgs.length], SX(19 * 16 + 8), SY(10.5), fs * 0.7, "#ffae3c", "center", "rgba(0,0,0,0)");
    }
    // имена, профессии и пузыри (свою табличку рисуем последней — поверх)
    for (const { pl, name, self, look, role } of people.slice().reverse()) {
      const sit = self ? pl.sit : pl.a === "sit" || pl.a === "situp";
      const act = self ? (pl.sleep ? "sleep" : pl.lift ? "lift" : pl.mount ? "deer" : "") : pl.a;
      const drop = act === "sleep" ? 0 : ageDrop(look || this.profile.look, !!sit);
      const top = pl.y - 31 + (sit ? 3 : 0) + drop - (act === "lift" ? 30 : act === "deer" ? 13 : 0) - ((self ? pl.wheel : String(pl.a).startsWith("wheel")) ? 8 : 0);
      const near = self ? 1 : clamp(1.4 - dist(pl.x, pl.y, p.x, p.y) / 260, 0.55, 1);
      const yTop = this.nameplate(ctx, SX(pl.x), SY(top), name || "Мандрівник", { self, look, role, alpha: near });
      const es = act === "sleep" ? { e: "zzz", t: 0.4 + (this.time % 2) } : emoteState(pl, this.time);
      if (es) {
        this.drawEmoteFx(ctx, es, SX(pl.x), SY(pl.y - 22 + (sit ? 3 : 0) + drop), yTop, z, fs);
      } else if (pl.bubble) {
        const txt = pl.bubble.me ? `* ${name} ${pl.bubble.text} *` : pl.bubble.text;
        this.bubble(ctx, txt, SX(pl.x), yTop, fs, pl.bubble.me);
      }
    }
    // імена улюбленців
    const pets = [];
    if (!(this.cutscene && this.cutscene.type === "ride")) for (const [k, pet] of this.pets) pets.push([pet, this.petInfo(k)?.name]);
    for (const r of this.remotes.values()) if (r.petSts && r.sc === this.sceneId) for (const pet of r.petSts.values()) pets.push([pet, pet.name]);
    for (const pet of this.shelterPets()) pets.push([pet, pet.name]);
    for (const [pt, nm] of pets) {
      const top = nm ? this.nameplate(ctx, SX(pt.x), SY(pt.y - 16 - (pt.hop || 0)), nm, { npc: true, alpha: 0.85 }) : SY(pt.y - 18);
      if (pt.say && this.time < pt.say.until) this.bubble(ctx, pt.say.text, SX(pt.x), top, fs, false);
    }
    // «+N» над тим, хто отримав подарунок
    for (const fl of this.floats) {
      const a = fl.t > 1 ? 1 - (fl.t - 1) / 0.4 : 1;
      this.text(ctx, fl.text, SX(fl.x), SY(fl.y - fl.t * 14), fs * 1.3, fl.coin ? `rgba(255,214,90,${a})` : `rgba(159,255,200,${a})`, "center", `rgba(15,18,35,${a})`);
    }
    if (this.jobs.fishing?.bite) this.text(ctx, "!", SX(p.x), SY(p.y - 48) - Math.abs(Math.sin(this.time * 12)) * z * 3, fs * 2.4, "#ffd23c");

    // стрелка к цели доставки
    const parcel = this.jobs.parcel;
    if (parcel && this.sceneId === "out") {
      const tx = parcel.door.tx * TILE + 8, ty = parcel.door.ty * TILE;
      const sx = SX(tx), sy = SY(ty);
      const W = this.canvas.width, H = this.canvas.height;
      if (sx > 0 && sy > 0 && sx < W && sy < H) {
        this.text(ctx, "▼", sx, sy - z * 6 + Math.sin(this.time * 6) * z * 2, fs * 1.8, "#ffd23c");
      } else {
        const ang = Math.atan2(sy - H / 2, sx - W / 2);
        const ax = W / 2 + Math.cos(ang) * Math.min(W, H) * 0.38, ay = H / 2 + Math.sin(ang) * Math.min(W, H) * 0.38;
        ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
        ctx.fillStyle = "#ffd23c"; ctx.strokeStyle = "#1b1f2e"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(fs * 1.6, 0); ctx.lineTo(-fs * 0.8, -fs); ctx.lineTo(-fs * 0.8, fs); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        this.text(ctx, `№${parcel.num}`, ax, ay - fs * 1.4, fs, "#ffd23c");
      }
    }
  }

  // ---------- анімації емоцій (поверх світу, у пікселях екрана) ----------
  bitmap(ctx, bm, x, y, u, color, alpha = 1) {
    ctx.globalAlpha = alpha;
    const w = bm[0].length, h = bm.length;
    const x0 = Math.round(x - (w * u) / 2), y0 = Math.round(y - h * u);
    ctx.fillStyle = "rgba(20,14,30,0.85)";
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (bm[j][i] === "X") ctx.fillRect(x0 + i * u - u, y0 + j * u, u * 3, u), ctx.fillRect(x0 + i * u, y0 + j * u - u, u, u * 3);
    ctx.fillStyle = color;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (bm[j][i] === "X") ctx.fillRect(x0 + i * u, y0 + j * u, u, u);
    ctx.globalAlpha = 1;
  }

  drawEmoteFx(ctx, es, x, headY, yTop, z, fs) {
    const t = es.t, u = Math.max(2, Math.round(z * 0.75));
    const fade = t > 2.5 ? Math.max(0, (3 - t) / 0.5) : 1;
    const pop = Math.min(1, t / 0.18);
    ctx.save();
    switch (es.e) {
      case "heart":
        for (let i = 0; i < 5; i++) {
          const tt = t - i * 0.35;
          if (tt < 0 || tt > 1.6) continue;
          const k = tt / 1.6;
          const hx = x + Math.sin(tt * 5 + i * 2) * z * 5 + (i % 2 ? 1 : -1) * z * 3;
          const hy = yTop - k * z * 22;
          this.bitmap(ctx, BM.heart, hx, hy, Math.max(1, Math.round(u * (0.7 + (1 - Math.abs(0.5 - k)) * 0.5))), i % 2 ? "#ff5a8a" : "#e0304a", 1 - k * 0.8);
        }
        break;
      case "wave":
        // рукою махає сам персонаж — тут лише репліка
        this.bubble(ctx, "Привіт!", x, yTop, fs, false);
        break;
      case "laugh": {
        const letters = ["Х", "А", "-", "Х", "А"];
        letters.forEach((l, i) => {
          const by = yTop - fs * 0.6 - Math.abs(Math.sin(t * 10 + i * 0.9)) * z * 3;
          this.text(ctx, l, x - fs * 2.8 + i * fs * 1.4, by, fs * 1.3, i % 2 ? "#ffe07a" : "#ffffff", "center", `rgba(15,18,35,${fade})`);
        });
        break;
      }
      case "wow": {
        const s = 1 + (1 - pop) * 0.8 + Math.sin(t * 8) * 0.05;
        ctx.globalAlpha = fade;
        ctx.strokeStyle = "#ffd23c"; ctx.lineWidth = u;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + t * 1.5, r0 = fs * 1.6, r1 = r0 + fs * (0.6 + 0.4 * Math.sin(t * 10 + i));
          const cy = yTop - fs * 1.3;
          ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        this.text(ctx, "!", x, yTop - fs * 0.4, fs * 2.6 * s, "#ffd23c", "center", `rgba(15,18,35,${fade})`);
        break;
      }
      case "what": {
        ctx.translate(x, yTop - fs * 0.6);
        ctx.rotate(Math.sin(t * 4) * 0.35);
        this.text(ctx, "?", 0, Math.sin(t * 6) * z, fs * 2.4, "#9fd8ff", "center", `rgba(15,18,35,${fade})`);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        break;
      }
      case "cold": {
        for (let i = 0; i < 3; i++) {
          const a = t * 2.4 + (i * Math.PI * 2) / 3;
          this.bitmap(ctx, BM.flake, x + Math.cos(a) * z * 12, headY + Math.sin(a) * z * 4 - z * 2, Math.max(1, Math.round(u * 0.6)), "#bfe9ff", fade);
        }
        const jx = (Math.floor(t * 30) % 2 ? 1 : -1) * z * 0.6;
        this.text(ctx, "Брр!", x + jx, yTop - fs * 0.5, fs * 1.4, "#7ac8ff", "center", `rgba(15,18,35,${fade})`);
        break;
      }
      case "zzz":
        for (let i = 0; i < 3; i++) {
          const tt = (t + i * 0.6) % 1.8, k = tt / 1.8;
          this.text(ctx, "Z", x + z * 4 + k * z * 12, yTop - fs * 0.3 - k * z * 18, fs * (0.9 + k * 1.1), "#e6dcff", "center", `rgba(15,18,35,${(1 - k) * fade})`);
        }
        break;
      case "dance":
      case "music":
        for (let i = 0; i < 4; i++) {
          const tt = (t + i * 0.45) % 1.8, k = tt / 1.8;
          const side = i % 2 ? 1 : -1;
          this.text(ctx, "♪", x + side * (z * 6 + k * z * 8), yTop - fs * 0.2 - k * z * 16 + Math.sin(tt * 8) * z, fs * 1.6, ["#ffd25a", "#ff8ab8", "#9dffc8", "#9fd8ff"][i], "center", `rgba(15,18,35,${(1 - k) * fade})`);
        }
        break;
      case "star":
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + t * 2, r = z * (4 + Math.min(1, t / 0.6) * 10);
          this.bitmap(ctx, BM.star, x + Math.cos(a) * r, headY - z * 4 + Math.sin(a) * r * 0.6, Math.max(1, Math.round(u * 0.7)), i % 2 ? "#ffd25a" : "#fff2a8", fade);
        }
        break;
      default:
        this.bubble(ctx, EMOTES[es.e] || "!", x, yTop, fs * 1.2, false);
    }
    ctx.restore();
  }

  // мягкое затемнение краёв экрана
  drawVignette(ctx, night) {
    const W = this.canvas.width, H = this.canvas.height;
    if (!this.vignette || this.vignette.width !== W || this.vignette.height !== H) {
      const [c, vc] = makeCanvas(W, H);
      const gr = vc.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
      gr.addColorStop(0, "rgba(8,12,40,0)");
      gr.addColorStop(1, "rgba(8,12,40,1)");
      vc.fillStyle = gr; vc.fillRect(0, 0, W, H);
      this.vignette = c;
    }
    ctx.globalAlpha = 0.22 + night * 0.25;
    ctx.drawImage(this.vignette, 0, 0);
    ctx.globalAlpha = 1;
  }

  renderCutscene(hour) {
    const c = this.cutscene;
    const v = this.vctx, vw = this.vw, vh = this.vh;
    let lift = 1, scroll = c.scroll || 0, train = false;
    if (c.type === "ride") {
      const u = clamp(c.t / c.dur, 0, 1);
      lift = c.dir === "down" ? 1 - smooth(u) : smooth(u);
      scroll = c.t * 70 + (c.dir === "down" ? 0 : 3000);
      train = true;
    }
    v.globalCompositeOperation = "source-over";
    drawPanorama(v, 0, 0, vw, vh, { t: this.time, hour, scroll, lift, train });
    // снег
    for (const f of this.flakes) {
      const fx = (((f.x - scroll * f.z * 1.4) % vw) + vw) % vw;
      const fy = (((f.y + this.time * (14 + f.z * 20)) % vh) + vh) % vh;
      v.fillStyle = "rgba(255,255,255,0.8)";
      v.fillRect(Math.floor(fx), Math.floor(fy), f.z > 1 ? 2 : 1, f.z > 1 ? 2 : 1);
    }
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.view, 0, 0, vw * this.zoom, vh * this.zoom);
    const W = this.canvas.width, H = this.canvas.height;
    const fs = Math.max(12, Math.round(this.zoom * 3.4));
    // затемнение начала/конца
    const fadeA = c.type === "ride" ? Math.max(0, 1 - c.t / 0.8, (c.t - (c.dur - 0.8)) / 0.8) : Math.max(0, 1 - c.t / 0.6);
    if (fadeA > 0) { ctx.fillStyle = `rgba(5,8,20,${clamp(fadeA, 0, 1)})`; ctx.fillRect(0, 0, W, H); }
    // киношные полосы
    ctx.fillStyle = "#05070f";
    ctx.fillRect(0, 0, W, H * 0.08); ctx.fillRect(0, H * 0.92, W, H * 0.08);
    if (c.type === "ride") {
      this.text(ctx, "Монорейка «Aurora»", W / 2, H * 0.08 + fs * 2, fs, "#ffffff");
      this.text(ctx, c.dir === "down" ? "Наступна станція: Підніжжя" : "Наступна станція: Вершина", W / 2, H * 0.08 + fs * 3.6, fs * 0.7, "#bfe9ff");
      const n = nightness(hour);
      if (n > 0.5) this.text(ctx, "Погляньте — північне сяйво!", W / 2, H * 0.08 + fs * 5, fs * 0.7, "#7affc8");
    } else {
      const wheel = !!this.map.carnival;
      this.text(ctx, wheel ? "Вид з колеса огляду" : "Вид з вершини", W / 2, H * 0.08 + fs * 2, fs, "#ffffff");
      const n = nightness(hour);
      this.text(ctx, n > 0.5 ? (wheel ? "Північне сяйво над карнавалом" : "Північне сяйво над хребтом") : n > 0.1 ? "Захід сонця над хребтом" : wheel ? "Далекі гори за карнавалом" : "Гірський хребет Аврори", W / 2, H * 0.08 + fs * 3.6, fs * 0.7, "#bfe9ff");
    }
  }
}

export { EMOTES };
