// Игровой движок: цикл, движение, отрисовка, свет, мультиплеер, работы
import { TILE, clamp, lerp, smooth, makeCanvas, gameHour, nightness, duskness, dist, setServerTime, mix } from "./util.js";
import { getCharSprite, CAX, CAY, drawHeld, ITEMS } from "./sprites.js";
import { T, OBJ, FURN, isSolid, tileAt, makeObject } from "./world.js";
import { buildMap, buildInterior, MAP_INFO } from "./maps.js";
import { drawPanorama, skyColors } from "./panorama.js";
import { animalSprite } from "./animals.js";
import { saveProfile, addCoins, invAdd, furnAdd } from "./profile.js";

const WALK = 56, RUN = 86;
const RIDE_TIME = 12;
const EMOTES = { heart: "♥", laugh: "XD", wave: "Привет!", star: "★", what: "?", wow: "!", zzz: "zZz", cold: "Брр!" };

export class Game {
  constructor({ canvas, ui, profile, mapId, net, outdoor }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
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
    this.minimap = this.makeMinimap(this.outdoor);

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

  // ---------- размеры ----------
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
      const t = e.target;
      return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    this._kd = (e) => {
      if (!this.running || typing(e)) return;
      const k = e.key.toLowerCase();
      if (this.ui.onGameKey(e, k)) return;
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (this.cutscene) {
        if ((k === "escape" || k === " " || k === "e" || k === "у" || k === "enter") && this.cutscene.t > 1.2 && this.cutscene.type !== "fade") this.cutscene.t = this.cutscene.dur ?? 1e9;
        return;
      }
      if (!this.keys.has(k) && (k === "e" || k === "у")) this.onInteractKey();
      if (!this.keys.has(k) && (k === "f" || k === "а")) this.throwSnowball();
      if (k === "r" || k === "к") { if (this.build) this.cycleVariant(); }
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
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    try {
      this.update(dt);
      this.render();
    } catch (err) {
      console.error(err);
    }
    this._raf = requestAnimationFrame((t) => this.tick(t));
  }

  update(dt) {
    this.time += dt;
    const p = this.player;
    if (this.cutscene) this.updateCutscene(dt);
    else this.updatePlayer(dt);
    this.updateWarmth(dt);
    this.updateJobs(dt);
    this.updateRemotes(dt);
    this.updateNpcs(dt);
    this.updateParticles(dt);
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
    if (this.held("s", "arrowdown", "ы")) y += 1;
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
    const iv = this.inputVec();
    const has = Math.abs(iv.x) + Math.abs(iv.y) > 0.05;
    if (this.jobs.fishing) {
      if (has) { this.jobs.fishing = null; this.ui.toast("Удочка смотана"); }
      else return;
    }
    if (p.sit) {
      if (has) { const b = p.sit.back; p.x = b.x; p.y = b.y; p.sit = null; }
      else return;
    }
    const onIce = tileAt(this.map, p.x, p.y) === T.ICE;
    const cold = p.warmth < 1 ? 0.65 : p.warmth < 25 ? 0.82 : 1;
    const boost = this.time < p.speedUntil ? 1.3 : 1;
    const running = this.held("shift");
    if (onIce) {
      p.vx += iv.x * 260 * dt; p.vy += iv.y * 260 * dt;
      const f = Math.pow(0.4, dt);
      p.vx *= f; p.vy *= f;
      const sp = Math.hypot(p.vx, p.vy), max = 135 * boost;
      if (sp > max) { p.vx *= max / sp; p.vy *= max / sp; }
    } else {
      const sp = (running ? RUN : WALK) * cold * boost;
      p.vx = iv.x * sp; p.vy = iv.y * sp;
    }
    const nx = p.x + p.vx * dt;
    if (!this.blocked(nx, p.y)) p.x = nx; else p.vx = onIce ? -p.vx * 0.3 : 0;
    const ny = p.y + p.vy * dt;
    if (!this.blocked(p.x, ny)) p.y = ny; else p.vy = onIce ? -p.vy * 0.3 : 0;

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
    else if (this.jobs.shovel) this.ui.setPrompt("Убираем снег...", this.jobs.shovel.t / 1.2);
    else this.ui.setPrompt(this.current ? "[E] " + this.promptFor(this.current) : "");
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
      if (!def.sit && !def.sleep) continue;
      const cx = o.px + o.fw * 8, cy = o.py + o.fh * 8;
      const d = Math.max(0, Math.abs(fx - cx) - o.fw * 8) + Math.max(0, Math.abs(fy - cy) - o.fh * 8);
      if (d < 12) consider({ kind: def.sleep ? "sleep" : "sit", o }, d + 2);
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
        if (this.jobs.parcel && this.jobs.parcel.house === it.house) return `Доставить посылку (дом №${it.num})`;
        if (!h) return this.myHouse ? `Переехать в дом №${it.num} (свободен)` : `Заселиться в дом №${it.num} (свободен)`;
        if (this.isMine(h)) return `Войти домой (№${it.num})`;
        return `В гости к ${h.name} (дом №${it.num})`;
      }
      case "door": return `Войти: ${it.name}`;
      case "exit": return "Выйти на улицу";
      case "station": return it.label;
      case "telescope": return "Смотреть на горы";
      case "shop": return it.label;
      case "barista": return "Встать за кофемашину (работа)";
      case "fish": return this.jobs.fishing ? "Подсечь!" : "Порыбачить";
      case "post": return this.jobs.parcel ? "Посылка уже у вас" : "Взять посылку для доставки";
      case "reindeer": return this.time < this.jobs.feedAt ? "Олени сыты (подождите)" : "Покормить оленей (+3)";
      case "sit": return "Сесть";
      case "sleep": return "Поспать (полностью согреться)";
      case "pile": return "Убрать снег (держать E, +3)";
    }
    return it.label || "";
  }

  isMine(h) { return h && (h.owner === this.net?.id || h.owner === "me"); }

  onInteractKey() {
    if (this.build) return;
    if (this.jobs.fishing) { this.hookFish(); return; }
    const it = this.current;
    if (!it) return;
    const p = this.player;
    switch (it.kind) {
      case "door": this.enterScene(it.to, { tx: it.tx, ty: it.ty }); break;
      case "exit": this.exitInterior(); break;
      case "house": this.houseDoor(it); break;
      case "station": this.startRide(it.dir); break;
      case "telescope": this.cutscene = { type: "view", t: 0, scroll: p.x * 2 }; break;
      case "shop": this.ui.openShop(it.shop, this.map.name); break;
      case "barista": this.ui.openBarista(); break;
      case "fish": this.startFishing(it); break;
      case "post": this.takeParcel(); break;
      case "reindeer": this.feedReindeer(); break;
      case "sit": this.sitOn(it.o); break;
      case "sleep": this.sleep(); break;
      case "pile": this.jobs.shovel = { pile: it.pile, t: 0 }; break;
    }
  }

  sitOn(o) {
    const p = this.player;
    const back = { x: p.x, y: p.y };
    let sx = o.px + o.fw * 8;
    if (o.fw > 1) sx = clamp(p.x, o.px + 8, o.px + o.fw * 16 - 8);
    p.sit = { o, back };
    p.x = sx; p.y = o.py + o.fh * 16 - 3;
    p.dir = 0; p.vx = p.vy = 0; p.moving = false;
  }

  sleep() {
    this.cutscene = {
      type: "fade", t: 0, dur: 2.4, text: "Z z z . . .",
      mid: () => { this.player.warmth = 100; this.ui.toast("Вы отлично выспались и согрелись!"); },
    };
  }

  // ---------- сцены ----------
  houseInfo(id) { return this.outdoor.houses.find((h) => h.id === id); }

  enterScene(scene, door) {
    let map = this.scenes.get(scene);
    if (!map) {
      const [kind, key] = scene.split(":");
      map = buildInterior(scene, kind === "house" ? this.houseInfo(key) : null);
      if (!map) return;
      const place = this.outdoor.places.find((pl) => pl.scene === scene);
      if (place) map.name = place.name;
      this.scenes.set(scene, map);
      this.initNpcs(scene, map);
    }
    this.returnPos = door ? { x: door.tx * TILE + 8, y: door.ty * TILE + 14 } : { x: this.player.x, y: this.player.y + 10 };
    this.sceneId = scene;
    this.map = map;
    const p = this.player;
    p.x = map.spawn.x; p.y = map.spawn.y; p.dir = 3; p.vx = p.vy = 0; p.sit = null;
    this.jobs.fishing = null;
    this.parts = []; this.snowballs = [];
    if (map.interior === "house") this.refreshFurniture();
    this.ui.onSceneChange(this);
  }

  exitInterior() {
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
    this.ui.onSceneChange(this);
  }

  async houseDoor(it) {
    const id = it.house;
    if (this.jobs.parcel && this.jobs.parcel.house === id) { this.deliverParcel(); return; }
    const h = this.houses.get(id);
    if (!h) {
      if (this.myHouse && this.myHouse !== id) {
        const ok = await this.ui.confirm(`Переехать в дом №${it.num}? Ваша обстановка переедет вместе с вами, а старый дом станет свободным.`);
        if (!ok) return;
      }
      if (!this.net?.online) {
        if (this.myHouse) this.houses.delete(this.myHouse);
        this.houses.set(id, { owner: "me", name: this.profile.name, layout: this.profile.layout });
        this.myHouse = id;
        this.ui.toast(`Теперь дом №${it.num} — ваш! Нажмите B внутри, чтобы обустроить.`);
        this.enterScene("house:" + id, { tx: it.tx, ty: it.ty });
      } else {
        this.pendingHouse = { id, it, at: this.time };
        this.net.send({ t: "claim", house: id, layout: this.profile.layout });
      }
      return;
    }
    if (this.isMine(h)) this.enterScene("house:" + id, { tx: it.tx, ty: it.ty });
    else { this.enterScene("house:" + id, { tx: it.tx, ty: it.ty }); this.ui.toast(`Вы в гостях у ${h.name}`); }
  }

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
    map.furn = layout.filter((it) => FURN[it.t]).map((it) => makeObject("f_" + it.t, it.x, it.y, { v: it.v || 0 }));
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
    return hid && this.isMine(this.houses.get(hid));
  }

  toggleBuild(on = !this.build) {
    if (on && !this.canBuild()) { this.ui.toast("Обустраивать можно только свой дом"); return; }
    this.build = on ? { sel: null, v: 0 } : null;
    this.ui.showBuild(!!this.build, this);
  }

  buildTile() {
    const wx = this.camX + this.mouse.x / this.zoom, wy = this.camY + this.mouse.y / this.zoom;
    return { tx: Math.floor(wx / TILE), ty: Math.floor(wy / TILE) };
  }

  placementOk(t, x, y) {
    const f = FURN[t];
    const map = this.map;
    const [ax, ay, aw, ah] = map.floorArea;
    if (f.wall) {
      if (y !== 1 || x < 1 || x + f.w > map.w - 1) return false;
    } else if (x < ax || y < ay || x + f.w > ax + aw || y + f.h > ay + ah) return false;
    const spawnTx = Math.floor(map.spawn.x / TILE), spawnTy = Math.floor(map.spawn.y / TILE);
    const ptx = Math.floor(this.player.x / TILE), pty = Math.floor(this.player.y / TILE);
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
      const X = x + i, Y = y + j;
      if (!f.flat && ((X === spawnTx && Y === spawnTy) || (X === ptx && Y === pty))) return false;
    }
    for (const it of this.profile.layout) {
      const g = FURN[it.t];
      if (!g || !!g.flat !== !!f.flat || !!g.wall !== !!f.wall) continue;
      if (x < it.x + g.w && x + f.w > it.x && y < it.y + g.h && y + f.h > it.y) return false;
    }
    return true;
  }

  itemAt(tx, ty) {
    const L = this.profile.layout;
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i], g = FURN[it.t];
      if (g && !g.flat && tx >= it.x && tx < it.x + g.w && ty >= it.y && ty < it.y + g.h) return i;
    }
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i], g = FURN[it.t];
      if (g && tx >= it.x && tx < it.x + g.w && ty >= it.y && ty < it.y + g.h) return i;
    }
    return -1;
  }

  buildClick(remove) {
    const b = this.build;
    const { tx, ty } = this.buildTile();
    const idx = this.itemAt(tx, ty);
    if (remove || (!b.sel && idx >= 0)) {
      if (idx < 0) return;
      const it = this.profile.layout.splice(idx, 1)[0];
      furnAdd(this.profile, it.t, 1);
      if (!remove) { b.sel = it.t; b.v = it.v || 0; }
      this.layoutChanged();
      return;
    }
    if (!b.sel) return;
    const f = FURN[b.sel];
    const x = f.wall ? tx : tx, y = f.wall ? 1 : ty;
    if ((this.profile.furn[b.sel] || 0) <= 0) { this.ui.toast("Нет в инвентаре — купите в каталоге"); return; }
    if (!this.placementOk(b.sel, x, y)) { this.ui.toast("Сюда не поставить"); return; }
    if (this.profile.layout.length >= 60) { this.ui.toast("Слишком много мебели"); return; }
    this.profile.layout.push({ t: b.sel, x, y, v: b.v % (f.v || 1) });
    furnAdd(this.profile, b.sel, -1);
    if ((this.profile.furn[b.sel] || 0) <= 0) b.sel = null;
    this.layoutChanged();
  }

  cycleVariant() {
    const b = this.build;
    const { tx, ty } = this.buildTile();
    const idx = this.itemAt(tx, ty);
    if (idx >= 0) {
      const it = this.profile.layout[idx];
      it.v = ((it.v || 0) + 1) % (FURN[it.t].v || 1);
      this.layoutChanged();
    } else if (b.sel) {
      b.v = (b.v + 1) % (FURN[b.sel].v || 1);
    }
  }

  layoutChanged() {
    saveProfile(this.profile);
    this.refreshFurniture();
    const hid = this.currentHouseId();
    const h = this.houses.get(hid);
    if (h) h.layout = this.profile.layout;
    if (this.net?.online) this.net.send({ t: "layout", layout: this.profile.layout });
    this.ui.showBuild(true, this);
  }

  // ---------- монорельс ----------
  startRide(dir) {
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
      this.ui.setPrompt("← → — осмотреться, Esc — назад");
      if (c.t >= (c.dur ?? 1e9)) this.cutscene = null;
      return;
    }
    if (c.type === "fade") {
      if (!c.midDone && c.t > c.dur / 2) { c.midDone = true; c.mid?.(); }
      if (c.t >= c.dur) this.cutscene = null;
      return;
    }
    if (c.type === "ride") {
      this.ui.setPrompt("Пробел — пропустить");
      if (c.t >= c.dur) {
        const st = this.outdoor.stations[c.dir === "down" ? "bottom" : "top"];
        this.player.x = st.x; this.player.y = st.y; this.player.dir = 0;
        this.cutscene = null;
        this.ui.toast(c.dir === "down" ? "Станция «Подножие»" : "Станция «Вершина»");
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

  updateWarmth(dt) {
    const p = this.player;
    const indoor = this.sceneId !== "out" || (this.cutscene && this.cutscene.type === "ride");
    const n = nightness();
    let d;
    if (indoor || this.nearFire()) d = 3;
    else d = -(0.09 + 0.16 * n);
    if (p.held && ITEMS[p.held]?.warmth) d += 0.6;
    p.warmth = clamp(p.warmth + d * dt, 0, 100);
    if (p.warmth < 25 && this.time > this.coldWarned) {
      this.coldWarned = this.time + 40;
      this.ui.toast("Вы замёрзли! Зайдите погреться, к костру или выпейте горячего.");
    }
  }

  useItem(id) {
    const it = ITEMS[id];
    if (!it || !it.warmth) return;
    if ((this.profile.inv[id] || 0) <= 0) return;
    invAdd(this.profile, id, -1);
    const p = this.player;
    p.warmth = clamp(p.warmth + it.warmth, 0, 100);
    p.held = id; p.heldUntil = this.time + 45;
    if (it.speed) p.speedUntil = this.time + it.speed;
    this.profile.stats.cups = (this.profile.stats.cups || 0) + 1;
    this.ui.toast(`${it.name}: +${it.warmth} тепла${it.speed ? ", бодрость!" : ""}`);
  }

  // ---------- работы ----------
  earn(n, why) {
    addCoins(this.profile, n);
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
          this.earn(3, "дорожка расчищена");
          setTimeout(() => this.spawnPile(), 8000 + Math.random() * 8000);
        }
      }
    }
    // каток
    if (m.jobs?.rink && this.sceneId === "out") {
      const cps = m.jobs.rink.cps;
      const onIce = tileAt(m, p.x, p.y) === T.ICE && p.y < 40 * TILE;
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
                this.earn(m.jobs.rink.reward, "круг по катку!");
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
      if (!f.bite && f.t > f.biteAt) { f.bite = true; f.biteT = f.t; }
      if (f.bite && f.t > f.biteT + 1.0) {
        f.bite = false; f.biteAt = f.t + 2 + Math.random() * 4;
        this.ui.toast("Клевало, но сорвалось... ждём дальше");
      }
    }
    if (this.pendingHouse && this.time - this.pendingHouse.at > 5) { this.pendingHouse = null; this.ui.toast("Сервер не ответил, попробуйте ещё раз"); }
  }

  startFishing(it) {
    const p = this.player;
    this.jobs.fishing = { it, t: 0, biteAt: 2 + Math.random() * 4, bite: false };
    p.dir = p.y < it.y ? 0 : 3;
    if (Math.abs(p.x - it.x) > Math.abs(p.y - it.y)) p.dir = p.x < it.x ? 2 : 1;
    this.ui.toast("Ждите поклёвку и жмите E, когда появится «!»");
  }

  hookFish() {
    const f = this.jobs.fishing;
    if (!f.bite) { f.biteAt = f.t + 2 + Math.random() * 4; this.ui.toast("Рано! Рыба испугалась"); return; }
    const r = Math.random();
    this.jobs.fishing = null;
    if (r < 0.1) { invAdd(this.profile, "goldfish"); this.ui.toast("Ого! Золотая рыбка! Продайте её в кафе", "coin"); }
    else if (r < 0.92) { invAdd(this.profile, "fish"); this.ui.toast("Поймана рыба! Продайте её в кафе"); }
    else { this.ui.toast("Это старый валенок... выкинули обратно"); }
    this.profile.stats.fish++;
  }

  takeParcel() {
    if (this.jobs.parcel) { this.ui.toast(`Отнесите посылку в дом №${this.jobs.parcel.num}`); return; }
    const hs = this.outdoor.houses;
    const h = hs[Math.floor(Math.random() * hs.length)];
    this.jobs.parcel = { house: h.id, num: h.num, door: h.door };
    this.player.held = "parcel"; this.player.heldUntil = 1e12;
    this.ui.toast(`Посылка для дома №${h.num}. Следуйте за стрелкой!`);
  }

  deliverParcel() {
    this.jobs.parcel = null;
    this.player.held = ""; this.player.heldUntil = 0;
    this.profile.stats.deliveries++;
    this.earn(12, "посылка доставлена");
  }

  feedReindeer() {
    if (this.time < this.jobs.feedAt) { this.ui.toast("Олени уже сыты, загляните позже"); return; }
    this.jobs.feedAt = this.time + 45;
    for (const n of this.npcs.get("out") || []) if (n.kind === "reindeer") n.heart = this.time + 3;
    this.earn(3, "олени накормлены");
  }

  baristaReward(n) { if (n > 0) this.earn(n, "смена бариста"); }

  // ---------- снежки ----------
  throwSnowball(toMouse) {
    if (this.sceneId !== "out" || this.cutscene || this.build) return;
    if (this.time < (this.snowCd || 0)) return;
    this.snowCd = this.time + 0.5;
    const p = this.player;
    let tx, ty;
    if (toMouse && this.mouse.active) { tx = this.camX + this.mouse.x / this.zoom; ty = this.camY + this.mouse.y / this.zoom; }
    else {
      const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][p.dir];
      tx = p.x + d[0] * 80; ty = p.y + d[1] * 80;
    }
    this.addSnowball(p.x, p.y - 14, tx, ty);
    this.net?.send({ t: "snow", x: p.x, y: p.y - 14, tx, ty });
  }

  addSnowball(x, y, tx, ty) {
    const d = dist(x, y, tx, ty);
    this.snowballs.push({ x0: x, y0: y, x1: tx, y1: ty, t: 0, dur: Math.max(0.25, d / 170), h: Math.min(30, d * 0.25) });
  }

  // ---------- частицы ----------
  updateParticles(dt) {
    for (const s of this.snowballs) {
      s.t += dt;
      if (s.t >= s.dur && !s.done) {
        s.done = true;
        for (let i = 0; i < 10; i++) this.parts.push({ type: "snow", x: s.x1, y: s.y1, vx: (Math.random() - 0.5) * 70, vy: -Math.random() * 60, t: 0, life: 0.5 });
        const hitR = (x, y) => dist(x, y - 10, s.x1, s.y1) < 12;
        for (const r of this.remotes.values()) if (r.sc === this.sceneId && hitR(r.x, r.y)) r.splat = this.time + 1.5;
        if (hitR(this.player.x, this.player.y)) this.player.splat = this.time + 1.5;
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
    for (const q of this.parts) {
      q.t += dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.type === "snow" || q.type === "spark") q.vy += 160 * dt;
      if (q.type === "smoke") { q.vx += Math.sin(this.time + q.y * 0.05) * 2 * dt; q.s += dt * 1.5; }
    }
    this.parts = this.parts.filter((q) => q.t < q.life);
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
    const now = this.time;
    if (this.footprints.length && now - this.footprints[0].t > 30) this.footprints = this.footprints.filter((f) => now - f.t < 30);
  }

  // ---------- NPC ----------
  initNpcs(scene, map) {
    const list = (map.npcSpawns || []).map((s, i) => ({ ...s, id: i, tx: s.x, ty: s.y, dir: 0, anim: 0, wait: Math.random() * 3, left: Math.random() < 0.5 }));
    this.npcs.set(scene, list);
  }

  updateNpcs(dt) {
    const list = this.npcs.get(this.sceneId) || [];
    const p = this.player;
    for (const n of list) {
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
  onWelcome(m) {
    setServerTime(m.now);
    for (const pl of m.players) this.addRemote(pl);
    for (const [id, h] of Object.entries(m.houses || {})) this.houses.set(id, h);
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
        this.ui.addChat({ sys: true, text: `${m.p.name} приехал(а) в ${MAP_INFO[this.mapId].name}` });
        break;
      }
      case "leave": {
        const r = this.remotes.get(m.id);
        if (r) this.ui.addChat({ sys: true, text: `${r.name} уехал(а)` });
        this.remotes.delete(m.id);
        break;
      }
      case "s": {
        let r = this.remotes.get(m.id);
        if (!r) return;
        if (r.sc !== m.sc) { r.x = m.x; r.y = m.y; }
        r.tx = m.x; r.ty = m.y; r.d = m.d; r.m = m.m; r.sc = m.sc; r.a = m.a; r.h = m.h;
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
        this.ui.addChat({ name: m.name, text: m.text, me: m.me, away: r && r.sc !== this.sceneId });
        break;
      }
      case "emote": {
        const r = this.remotes.get(m.id);
        if (r) r.emote = { e: m.e, until: this.time + 3 };
        break;
      }
      case "snow": {
        if (m.sc === this.sceneId) this.addSnowball(m.x, m.y, m.tx, m.ty);
        break;
      }
      case "house": {
        const prev = this.houses.get(m.house);
        if (m.owner == null) {
          this.houses.delete(m.house);
          if (this.myHouse === m.house) this.myHouse = null;
          if (prev && this.currentHouseId() === m.house && !this.isMine(prev)) this.ui.toast("Хозяин уехал — дом снова свободен");
        } else {
          this.houses.set(m.house, { owner: m.owner, name: m.name, layout: m.layout || [] });
          if (m.owner === this.net?.id) {
            if (this.myHouse && this.myHouse !== m.house) this.houses.delete(this.myHouse);
            this.myHouse = m.house;
            if (this.pendingHouse && this.pendingHouse.id === m.house) {
              const it = this.pendingHouse.it;
              this.pendingHouse = null;
              this.ui.toast(`Теперь дом №${it.num} — ваш! Нажмите B внутри, чтобы обустроить.`);
              this.enterScene("house:" + m.house, { tx: it.tx, ty: it.ty });
            }
          }
        }
        if (this.currentHouseId() === m.house) this.refreshFurniture();
        break;
      }
      case "err": {
        if (m.code === "taken") { this.pendingHouse = null; this.ui.toast("Этот дом только что заняли!"); }
        break;
      }
    }
  }

  sendState() {
    if (!this.net?.online) return;
    const p = this.player;
    const sc = this.cutscene?.type === "ride" ? "ride" : this.sceneId;
    const st = { x: Math.round(p.x), y: Math.round(p.y), d: p.dir, m: p.moving ? 1 : 0, sc, a: p.sit ? "sit" : this.jobs.fishing ? "fish" : "", h: p.held || "" };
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
      this.ui.addChat({ sys: true, text: "Команды: /me действие — RP-действие от лица персонажа" });
      return;
    }
    this.player.bubble = { text, me, until: this.time + 6 };
    this.ui.addChat({ name: this.profile.name, text, me, self: true });
    this.net?.send({ t: "chat", text, me });
  }

  sendEmote(e) {
    this.player.emote = { e, until: this.time + 3 };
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

  // ---------- мини-карта ----------
  makeMinimap(map) {
    const s = 2;
    const [c, ctx] = makeCanvas(map.w * s, map.h * s);
    const col = { [T.SNOW]: "#e8eef6", [T.PATH]: "#aab6c6", [T.PLAZA]: "#9aa4b4", [T.ICE]: "#8cc8ec", [T.ROCK]: "#5e6778", [T.WOOD]: "#a87446", [T.SKY]: "#1b2a50", [T.STAIRS]: "#9aa3b0" };
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      ctx.fillStyle = col[map.tiles[y * map.w + x]] || "#e8eef6";
      ctx.fillRect(x * s, y * s, s, s);
    }
    for (const o of map.objects) {
      if (o.type === "pine" || o.type === "bush") ctx.fillStyle = "#2f6a50";
      else if (o.type === "building") ctx.fillStyle = o.kind === "house" || o.kind === "cabin" ? "#b5483f" : "#f0c544";
      else if (o.type === "station") ctx.fillStyle = "#3d7fd9";
      else continue;
      ctx.fillRect(o.x * s, o.y * s, o.fw * s, o.fh * s);
    }
    if (map.track) { ctx.fillStyle = "#3d7fd9"; ctx.fillRect(map.track.x / TILE * s - 1, map.track.y0 / TILE * s, 2, (map.track.y1 - map.track.y0) / TILE * s); }
    return c;
  }

  // ======================= ОТРИСОВКА =======================
  visibleObjects(margin = 0) {
    const x0 = this.camX - margin, y0 = this.camY - margin, x1 = this.camX + this.vw + margin, y1 = this.camY + this.vh + margin;
    const out = [];
    for (const o of this.sceneObjects()) {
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

    // камера
    const mw = map.w * TILE, mh = map.h * TILE;
    let cx = p.x - vw / 2, cy = p.y - 12 - vh / 2;
    cx = mw <= vw ? (mw - vw) / 2 : clamp(cx, 0, mw - vw);
    const top = map.backdrop ? -56 : 0;
    cy = mh <= vh ? (mh - vh) / 2 : clamp(cy, top, mh - vh);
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
    if (!(this.cutscene && this.cutscene.type === "ride")) draw.push({ y: p.y + (p.sit ? 8 : 0), pl: p, self: true });
    for (const r of this.remotes.values()) if (r.sc === this.sceneId) draw.push({ y: r.y + (r.a === "sit" ? 8 : 0), pl: r });
    for (const n of this.npcs.get(this.sceneId) || []) draw.push({ y: n.y, npc: n });
    draw.sort((a, b) => a.y - b.y);

    for (const d of draw) {
      if (d.o) this.drawObject(v, d.o, X, Y, night, t);
      else if (d.pl) this.drawPerson(v, d.pl, X, Y, d.self);
      else if (d.npc) this.drawNpc(v, d.npc, X, Y);
    }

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
      else { v.fillStyle = `rgba(255,255,255,${a})`; v.fillRect(X(q.x), Y(q.y), 2, 2); }
    }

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

    // стрелка к посылке
    // вывод на экран
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.view, 0, 0, vw * this.zoom, vh * this.zoom);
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
    v.drawImage(o.sprite, sx, sy);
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
      v.fillStyle = `hsl(${(t * 40) % 360},60%,60%)`; v.fillRect(sx + 7, sy + 3, 18, 7);
    }
    if (o.type === "f_cat" && Math.sin(t * 0.7 + o.x) > 0.6) { v.fillStyle = "#ffffff"; v.fillRect(sx + 13, sy + 1 + Math.floor(t * 2) % 3, 2, 1); }
  }

  drawPerson(v, pl, X, Y, self) {
    const sit = self ? !!pl.sit : pl.a === "sit";
    const moving = self ? pl.moving : pl.m;
    const dir = self ? pl.dir : pl.d | 0;
    let frame = self ? pl.frame : moving ? Math.floor(pl.anim) % 4 : 0;
    const skate = tileAt(this.map, pl.x, pl.y) === T.ICE;
    if (sit) frame = 0;
    const spr = getCharSprite(pl.look || this.profile.look, dir, frame, sit, skate);
    let sx = X(pl.x) - CAX, sy = Y(pl.y) - CAY;
    if (self && pl.warmth < 25 && !moving && !sit) sx += Math.sin(this.time * 40) > 0 ? 1 : 0;
    v.drawImage(spr, sx, sy);
    if (pl.splat && this.time < pl.splat) {
      v.fillStyle = "#ffffff"; v.fillRect(sx + 7, sy + 7, 4, 2); v.fillRect(sx + 12, sy + 9, 3, 2); v.fillRect(sx + 9, sy + 5, 2, 1);
    }
    const held = self ? pl.held : pl.h;
    if (held) {
      const hx = dir === 2 ? sx + 13 : dir === 1 ? sx + 4 : dir === 3 ? sx + 16 : sx + 2;
      const hy = sy + 18 + (sit ? 3 : 0);
      if (dir !== 3) drawHeld(v, held, hx, hy, this.time);
    }
  }

  drawNpc(v, n, X, Y) {
    if (n.kind === "person") {
      const spr = getCharSprite(n.look, n.dir || 0, 0, false, false);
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
    const { tx, ty } = this.buildTile();
    const map = this.map;
    const [ax, ay, aw, ah] = map.floorArea;
    v.strokeStyle = "rgba(255,255,255,0.18)";
    v.lineWidth = 1;
    for (let x = ax; x <= ax + aw; x++) { v.beginPath(); v.moveTo(X(x * TILE) + 0.5, Y(ay * TILE)); v.lineTo(X(x * TILE) + 0.5, Y((ay + ah) * TILE)); v.stroke(); }
    for (let y = ay; y <= ay + ah; y++) { v.beginPath(); v.moveTo(X(ax * TILE), Y(y * TILE) + 0.5); v.lineTo(X((ax + aw) * TILE), Y(y * TILE) + 0.5); v.stroke(); }
    if (!this.mouse.active) return;
    if (b.sel) {
      const f = FURN[b.sel];
      const y = f.wall ? 1 : ty;
      const ok = this.placementOk(b.sel, tx, y);
      const o = makeObject("f_" + b.sel, tx, y, { v: b.v % (f.v || 1) });
      v.globalAlpha = 0.7;
      v.drawImage(o.sprite, X(o.sx), Y(o.sy));
      v.globalAlpha = 1;
      v.fillStyle = ok ? "rgba(80,255,140,0.25)" : "rgba(255,60,60,0.3)";
      v.fillRect(X(tx * TILE), Y(y * TILE), f.w * TILE, f.h * TILE);
    } else {
      const idx = this.itemAt(tx, ty);
      v.strokeStyle = idx >= 0 ? "#f0c544" : "rgba(255,255,255,0.5)";
      if (idx >= 0) {
        const it = this.profile.layout[idx], f = FURN[it.t];
        v.strokeRect(X(it.x * TILE) + 0.5, Y(it.y * TILE) + 0.5, f.w * TILE - 1, f.h * TILE - 1);
      } else v.strokeRect(X(tx * TILE) + 0.5, Y(ty * TILE) + 0.5, TILE - 1, TILE - 1);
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
    if (map.track && this.sceneId === "out") lights.push({ x: map.track.x, y: this.monorailPos() + 20, r: 40, c: "255,220,150", night: true });
    if (interior && map.interior !== "house" && map.interior !== "kota") {
      const cw = map.w * TILE;
      for (const fx of [0.3, 0.7]) lights.push({ x: cw * fx, y: 4.5 * TILE, r: 90, c: "255,226,170" });
    }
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
        const g = L.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${l.c},${a})`);
        g.addColorStop(0.45, `rgba(${l.c},${a * 0.55})`);
        g.addColorStop(1, `rgba(${l.c},0)`);
        L.fillStyle = g;
        L.fillRect(x - r, y - r, r * 2, r * 2);
      }
      v.globalCompositeOperation = "multiply";
      v.drawImage(this.light, 0, 0);
      // ореол у источников
      v.globalCompositeOperation = "lighter";
      for (const l of lights) {
        if (l.blink !== undefined && (Math.floor(t * 2 + l.blink * 0.7) % 3) === 0) continue;
        const x = X(l.x), y = Y(l.y), r = l.r * 0.45;
        if (x < -r || y < -r || x > this.vw + r || y > this.vh + r) continue;
        const g = v.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${l.c},${0.35 * k})`);
        g.addColorStop(1, `rgba(${l.c},0)`);
        v.fillStyle = g;
        v.fillRect(x - r, y - r, r * 2, r * 2);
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
    const w = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width))) + size * 1.4;
    const h = lines.length * lh + size * 0.9;
    const bx = Math.round(x - w / 2), by = Math.round(y - h - size);
    const z = Math.max(2, Math.round(size / 4));
    ctx.fillStyle = "#1b1f2e";
    ctx.fillRect(bx - z, by, w + z * 2, h); ctx.fillRect(bx, by - z, w, h + z * 2);
    ctx.fillStyle = me ? "#fff3c4" : "#ffffff";
    ctx.fillRect(bx, by, w, h);
    ctx.fillStyle = "#1b1f2e";
    ctx.fillRect(x - z * 2, by + h + z - z, z * 4, z);
    ctx.fillRect(x - z, by + h + z, z * 2, z);
    ctx.fillStyle = me ? "#fff3c4" : "#ffffff";
    ctx.fillRect(x - z, by + h - z, z * 2, z * 2 - 0);
    ctx.fillStyle = me ? "#7a5a10" : "#1b1f2e";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    lines.forEach((l, i) => ctx.fillText(l, x, by + size * 0.6 + i * lh));
  }

  drawOverlay(ctx, night) {
    const z = this.zoom;
    const fs = Math.max(9, Math.round(z * 2.6));
    const SX = (x) => (x - this.camX) * z, SY = (y) => (y - this.camY) * z;
    const p = this.player;
    const people = [];
    if (!(this.cutscene && this.cutscene.type === "ride")) people.push({ pl: p, name: this.profile.name, self: true });
    for (const r of this.remotes.values()) if (r.sc === this.sceneId) people.push({ pl: r, name: r.name });

    // подписи зданий
    for (const l of this.map.labels) {
      const d = dist(l.x, l.y, p.x, p.y);
      if (d > 140) continue;
      const a = clamp((140 - d) / 60, 0, 1);
      this.text(ctx, l.text, SX(l.x + 8), SY(l.y), fs, `rgba(255,236,170,${a})`, "center", `rgba(15,18,35,${0.85 * a})`);
    }
    // NPC
    for (const n of this.npcs.get(this.sceneId) || []) {
      if (n.name) this.text(ctx, n.name, SX(n.x), SY(n.y - 30), fs * 0.85, "#f0c544");
    }
    // имена и пузыри
    for (const { pl, name, self } of people) {
      const sit = self ? pl.sit : pl.a === "sit";
      const top = pl.y - 31 + (sit ? 3 : 0);
      this.text(ctx, name, SX(pl.x), SY(top), fs, self ? "#bfe9ff" : "#ffffff");
      const em = pl.emote;
      if (em && this.time < em.until) {
        const s = EMOTES[em.e] || "!";
        this.bubble(ctx, s, SX(pl.x), SY(top) - fs * 0.6, fs * 1.2, false);
      } else if (pl.bubble) {
        const txt = pl.bubble.me ? `* ${name} ${pl.bubble.text} *` : pl.bubble.text;
        this.bubble(ctx, txt, SX(pl.x), SY(top) - fs * 0.6, fs, pl.bubble.me);
      }
      if (!self && pl.a === "fish") this.text(ctx, "~ рыбачит ~", SX(pl.x), SY(pl.y + 8), fs * 0.8, "#bfe9ff");
    }
    if (this.jobs.fishing?.bite) this.text(ctx, "!", SX(p.x), SY(p.y - 40) - Math.abs(Math.sin(this.time * 12)) * z * 3, fs * 2.4, "#ffd23c");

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

    // мини-карта
    if (this.ui.showMinimap && this.sceneId === "out") {
      const mm = this.minimap;
      const s = Math.max(1, Math.round(z / 2.5));
      const mw = mm.width * s, mh = mm.height * s;
      const maxH = this.canvas.height * 0.35;
      const k = Math.min(1, maxH / mh);
      const w = mw * k, h = mh * k;
      const x0 = this.canvas.width - w - 12 * this.dpr, y0 = this.canvas.height - h - 12 * this.dpr;
      ctx.fillStyle = "rgba(15,18,35,0.8)"; ctx.fillRect(x0 - 4, y0 - 4, w + 8, h + 8);
      ctx.globalAlpha = 0.92; ctx.drawImage(mm, x0, y0, w, h); ctx.globalAlpha = 1;
      const sc = (w / (this.outdoor.w * TILE));
      for (const r of this.remotes.values()) if (r.sc === "out") { ctx.fillStyle = "#ffffff"; ctx.fillRect(x0 + r.x * sc - 3, y0 + r.y * sc - 3, 6, 6); }
      if (parcel) { ctx.fillStyle = "#ffd23c"; ctx.fillRect(x0 + (parcel.door.tx * TILE) * sc - 4, y0 + (parcel.door.ty * TILE) * sc - 4, 8, 8); }
      ctx.fillStyle = Math.sin(this.time * 8) > 0 ? "#ff3c3c" : "#ffffff";
      ctx.fillRect(x0 + p.x * sc - 4, y0 + p.y * sc - 4, 8, 8);
    }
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
      this.text(ctx, "Монорельс «Aurora»", W / 2, H * 0.08 + fs * 2, fs, "#ffffff");
      this.text(ctx, c.dir === "down" ? "Следующая станция: Подножие" : "Следующая станция: Вершина", W / 2, H * 0.08 + fs * 3.6, fs * 0.7, "#bfe9ff");
      const n = nightness(hour);
      if (n > 0.5) this.text(ctx, "Смотрите — северное сияние!", W / 2, H * 0.08 + fs * 5, fs * 0.7, "#7affc8");
    } else {
      this.text(ctx, "Вид с вершины", W / 2, H * 0.08 + fs * 2, fs, "#ffffff");
      const n = nightness(hour);
      this.text(ctx, n > 0.5 ? "Северное сияние над хребтом" : n > 0.1 ? "Закат над хребтом" : "Горный хребет Ауроры", W / 2, H * 0.08 + fs * 3.6, fs * 0.7, "#bfe9ff");
    }
  }
}

export { EMOTES };
