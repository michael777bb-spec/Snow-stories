// Интерфейс: меню, редактор персонажа, HUD, чат, магазины, инвентарь, мини-игры
import { PAL, HATS, COATS, GLASSES, HAIR_STYLES, MAX_PLAYERS, escapeHtml, clockText, gameHour, nightness, randomLook, makeCanvas } from "./util.js";
import { getCharSprite, ITEMS, DRINKS, itemIcon, flakeIcon } from "./sprites.js";
import { FURN, furnIcon } from "./world.js";
import { MAP_INFO } from "./maps.js";
import { saveProfile, addCoins, invAdd, furnAdd } from "./profile.js";

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

let FLAKE_URL = null;
export function coinHtml(n) {
  if (!FLAKE_URL) FLAKE_URL = flakeIcon(2).toDataURL();
  return `<span class="coin"><img src="${FLAKE_URL}" alt="">${n}</span>`;
}
const iconUrl = new Map();
function iconImg(id) {
  if (!iconUrl.has(id)) iconUrl.set(id, itemIcon(id, 3).toDataURL());
  return `<img class="icon" src="${iconUrl.get(id)}" alt="">`;
}
function furnImg(id, v = 0) {
  const key = "f" + id + v;
  if (!iconUrl.has(key)) {
    const s = furnIcon(id, v);
    const k = Math.min(3, Math.floor(48 / Math.max(s.width, s.height)) || 1);
    const [c, ctx] = makeCanvas(s.width * k, s.height * k);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(s, 0, 0, s.width * k, s.height * k);
    iconUrl.set(key, c.toDataURL());
  }
  return `<img class="icon furn" src="${iconUrl.get(key)}" alt="">`;
}

// ======================= РЕДАКТОР ПЕРСОНАЖА =======================
export class CharEditor {
  constructor(root, profile, onChange) {
    this.root = root;
    this.profile = profile;
    this.onChange = onChange;
    this.dir = 0;
    this.render();
    this.anim();
  }

  options() {
    const own = (it) => !it.price || this.profile.owned.includes(it.id);
    const colors = (n) => PAL.cloth.map((c, i) => ({ v: i, color: c }));
    return [
      { key: "skin", label: "Кожа", list: PAL.skin.map((c, i) => ({ v: i, color: c })) },
      { key: "hair", label: "Причёска", list: HAIR_STYLES.map((n, i) => ({ v: i, name: n })) },
      { key: "hairColor", label: "Цвет волос", list: PAL.hair.map((c, i) => ({ v: i, color: c })) },
      { key: "hat", label: "Шапка", list: HATS.map((h) => ({ v: h.id, name: h.name, lock: !own(h), price: h.price })) },
      { key: "hatColor", label: "Цвет шапки", list: colors() },
      { key: "coat", label: "Одежда", list: COATS.map((h) => ({ v: h.id, name: h.name, lock: !own(h), price: h.price })) },
      { key: "coatColor", label: "Цвет одежды", list: colors() },
      { key: "scarf", label: "Шарф", list: [{ v: -1, name: "Нет" }, ...PAL.cloth.map((c, i) => ({ v: i, color: c }))] },
      { key: "pants", label: "Брюки", list: colors() },
      { key: "boots", label: "Обувь", list: colors() },
      { key: "glasses", label: "Очки", list: GLASSES.map((h) => ({ v: h.id, name: h.name, lock: !own(h), price: h.price })) },
    ];
  }

  render() {
    const p = this.profile;
    this.root.innerHTML = "";
    const prev = el("div", "char-preview");
    this.canvas = el("canvas");
    this.canvas.width = 22 * 6; this.canvas.height = 30 * 6;
    prev.appendChild(this.canvas);
    const rot = el("div", "rot");
    const bl = el("button", "btn small", "◄"), br = el("button", "btn small", "►");
    bl.onclick = () => (this.dir = [2, 3, 1, 0][this.dir] ?? 0);
    br.onclick = () => (this.dir = [1, 0, 3, 2][this.dir] ?? 0);
    rot.append(bl, br);
    prev.appendChild(rot);
    this.root.appendChild(prev);

    const nameRow = el("label", "name-row", "<span>Имя</span>");
    const inp = el("input");
    inp.maxLength = 16;
    inp.placeholder = "Имя персонажа";
    inp.value = p.name;
    inp.oninput = () => { p.name = inp.value.replace(/[<>]/g, "").slice(0, 16); saveProfile(p); this.onChange?.(); };
    nameRow.appendChild(inp);
    this.root.appendChild(nameRow);

    const rows = el("div", "opt-rows");
    for (const o of this.options()) {
      const row = el("div", "opt-row");
      row.appendChild(el("span", "opt-label", o.label));
      const l = el("button", "btn arrow", "◄"), r = el("button", "btn arrow", "►");
      const val = el("span", "opt-val");
      const idx = () => Math.max(0, o.list.findIndex((x) => x.v === p.look[o.key]));
      const show = () => {
        const it = o.list[idx()];
        val.innerHTML = it.color ? `<i class="sw" style="background:${it.color}"></i>` : escapeHtml(it.name);
      };
      const step = (d) => {
        let i = idx();
        for (let k = 0; k < o.list.length; k++) {
          i = (i + d + o.list.length) % o.list.length;
          if (!o.list[i].lock) break;
        }
        p.look[o.key] = o.list[i].v;
        saveProfile(p);
        show();
        this.onChange?.();
      };
      l.onclick = () => step(-1);
      r.onclick = () => step(1);
      show();
      row.append(l, val, r);
      const locked = o.list.filter((x) => x.lock);
      if (locked.length) row.title = "Ещё: " + locked.map((x) => `${x.name} (${x.price}❄ в лавке)`).join(", ");
      rows.appendChild(row);
    }
    this.root.appendChild(rows);
    const rnd = el("button", "btn wide", "Случайный образ");
    rnd.onclick = () => {
      const keepPremium = p.look;
      p.look = { ...randomLook(), boots: keepPremium.boots };
      saveProfile(p);
      this.render();
      this.onChange?.();
    };
    this.root.appendChild(rnd);
    const hint = el("div", "hint", "Особые вещи (колпак, рожки, корона, куртка «Сияние», лыжная маска) продаются в лавках.");
    this.root.appendChild(hint);
  }

  anim() {
    if (!this.canvas.isConnected && this._started) return;
    this._started = true;
    const ctx = this.canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const t = performance.now() / 1000;
    const frame = Math.floor(t * 6) % 4;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = "rgba(40,60,110,0.25)";
    ctx.fillRect(30, 162, 72, 8);
    const s = getCharSprite(this.profile.look, this.dir, frame);
    ctx.drawImage(s, 0, 0, s.width * 6, s.height * 6);
    requestAnimationFrame(() => this.anim());
  }
}

// ======================= ГЛАВНЫЙ UI =======================
export class UI {
  constructor(profile) {
    this.profile = profile;
    this.game = null;
    this.chat = [];
    this.showMinimap = true;
    this.modal = null;
    this.hudCache = {};
    this.root = $("#hud");
    this.toastBox = $("#toasts");
    this.promptEl = $("#prompt");
    this.buildHud();
  }

  attach(game) {
    this.game = game;
    this.chat = [];
    $("#chat-log").innerHTML = "";
    this.root.classList.remove("hidden");
    this.addChat({ sys: true, text: `Добро пожаловать в ${MAP_INFO[game.mapId].name}! Enter — чат, /me — действие.` });
    this.onSceneChange(game);
  }

  detach() {
    this.closeModal();
    this.showBuild(false);
    this.game = null;
    this.root.classList.add("hidden");
    this.setPrompt("");
  }

  buildHud() {
    this.root.innerHTML = `
      <div class="hud-top-left panel">
        <div class="row"><b id="hud-map"></b><span id="hud-scene"></span></div>
        <div class="row"><span id="hud-clock"></span><span id="hud-online"></span></div>
        <div class="row"><span id="hud-coins"></span></div>
        <div class="warm"><span>Тепло</span><div class="bar"><i id="hud-warm"></i></div></div>
        <div id="hud-status" class="status"></div>
      </div>
      <div class="hud-top-right">
        <button class="btn" data-act="inv" title="Инвентарь (I)">Сумка</button>
        <button class="btn" data-act="emote" title="Эмоции">Эмоции</button>
        <button class="btn" data-act="map" title="Мини-карта (M)">Карта</button>
        <button class="btn hidden" data-act="build" id="btn-build" title="Обустроить дом (B)">Обустроить</button>
        <button class="btn" data-act="help" title="Управление">?</button>
        <button class="btn red" data-act="exit" title="В меню">Выход</button>
      </div>
      <div id="emote-bar" class="panel emote-bar hidden"></div>
      <div class="chat">
        <div id="chat-log" class="chat-log"></div>
        <input id="chat-input" maxlength="140" placeholder="Enter — написать в чат..." autocomplete="off">
      </div>
      <div id="build-bar" class="panel build-bar hidden"></div>
      <div class="touch hidden" id="touch">
        <div class="joy" id="joy"><i></i></div>
        <div class="tbtns">
          <button class="btn" id="t-e">E</button>
          <button class="btn" id="t-f">❄</button>
          <button class="btn" id="t-chat">Чат</button>
        </div>
      </div>`;
    this.root.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => this.action(b.dataset.act)));
    const inp = $("#chat-input");
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        if (inp.value.trim()) this.game?.sendChat(inp.value);
        inp.value = "";
        inp.blur();
      } else if (e.key === "Escape") inp.blur();
    });
    inp.addEventListener("focus", () => { this.root.classList.add("chatting"); this.game?.keys.clear(); });
    inp.addEventListener("blur", () => this.root.classList.remove("chatting"));
    const eb = $("#emote-bar");
    const em = { heart: "♥", laugh: "XD", wave: "Привет!", star: "★", what: "?", wow: "!", zzz: "zZz", cold: "Брр!" };
    for (const [k, v] of Object.entries(em)) {
      const b = el("button", "btn small", escapeHtml(v));
      b.onclick = () => { this.game?.sendEmote(k); eb.classList.add("hidden"); };
      eb.appendChild(b);
    }
    this.setupTouch();
  }

  setupTouch() {
    const touch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
    if (!touch) return;
    $("#touch").classList.remove("hidden");
    const joy = $("#joy"), knob = joy.querySelector("i");
    let id = null, cx = 0, cy = 0;
    const set = (x, y) => {
      const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy), m = 40;
      const k = l > m ? m / l : 1;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      if (this.game) this.game.touchVec = { x: l > 8 ? (dx * k) / m : 0, y: l > 8 ? (dy * k) / m : 0 };
    };
    joy.addEventListener("touchstart", (e) => { const t = e.changedTouches[0]; id = t.identifier; const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; set(t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
    joy.addEventListener("touchmove", (e) => { for (const t of e.changedTouches) if (t.identifier === id) set(t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
    const end = () => { id = null; knob.style.transform = ""; if (this.game) this.game.touchVec = { x: 0, y: 0 }; };
    joy.addEventListener("touchend", end); joy.addEventListener("touchcancel", end);
    $("#t-e").addEventListener("touchstart", (e) => { e.preventDefault(); if (!this.game) return; if (this.game.cutscene) { this.game.cutscene.t = this.game.cutscene.dur ?? 1e9; return; } this.game.keys.add("e"); this.game.onInteractKey(); }, { passive: false });
    $("#t-e").addEventListener("touchend", () => this.game?.keys.delete("e"));
    $("#t-f").addEventListener("touchstart", (e) => { e.preventDefault(); this.game?.throwSnowball(); }, { passive: false });
    $("#t-chat").onclick = () => $("#chat-input").focus();
  }

  action(a) {
    const g = this.game;
    if (!g) return;
    if (a === "inv") this.openInventory();
    if (a === "emote") $("#emote-bar").classList.toggle("hidden");
    if (a === "map") this.showMinimap = !this.showMinimap;
    if (a === "build") g.toggleBuild();
    if (a === "help") this.openHelp();
    if (a === "exit") this.confirm("Выйти в меню? Ваш дом станет свободным, но обстановка сохранится и переедет в следующий дом.").then((ok) => ok && this.onExit?.());
  }

  onGameKey(e, k) {
    if (this.modal) {
      if (k === "escape") { this.closeModal(); return true; }
      if (this.modal.onKey && this.modal.onKey(k)) return true;
      return true;
    }
    if (k === "enter" || k === "t" || k === "е") { e.preventDefault(); $("#chat-input").focus(); return true; }
    if (k === "escape") {
      if (this.game.build) { this.game.toggleBuild(false); return true; }
      if (this.game.cutscene) return false;
      if (!$("#emote-bar").classList.contains("hidden")) { $("#emote-bar").classList.add("hidden"); return true; }
      this.action("exit");
      return true;
    }
    if (k === "i" || k === "ш") { this.openInventory(); return true; }
    if (k === "m" || k === "ь") { this.showMinimap = !this.showMinimap; return true; }
    if (k === "b" || k === "и") { this.game.toggleBuild(); return true; }
    if (k === "h" || k === "р") { this.openHelp(); return true; }
    return false;
  }

  blocksMovement() { return !!this.modal; }

  onSceneChange(g) {
    const btn = $("#btn-build");
    btn.classList.toggle("hidden", !g.canBuild());
  }

  // ---------- HUD ----------
  updateHud(g) {
    const c = this.hudCache;
    const set = (id, v, html) => {
      if (c[id] === v) return;
      c[id] = v;
      const e = document.getElementById(id);
      if (e) { if (html) e.innerHTML = v; else e.textContent = v; }
    };
    set("hud-map", MAP_INFO[g.mapId].name);
    set("hud-scene", g.sceneId === "out" ? "" : " · " + (g.map.name || ""));
    const h = gameHour();
    set("hud-clock", (nightness(h) > 0.5 ? "☾ " : "☀ ") + clockText(h));
    set("hud-online", g.net?.online ? ` · Онлайн: ${g.remotes.size + 1}/${MAX_PLAYERS}` : " · Одиночный режим");
    set("hud-coins", coinHtml(this.profile.coins), true);
    const w = Math.round(g.player.warmth);
    if (c.warm !== w) {
      c.warm = w;
      const bar = $("#hud-warm");
      bar.style.width = w + "%";
      bar.style.background = w < 25 ? "#5aa8e8" : w < 60 ? "#f0c544" : "#ff8a3c";
    }
    const st = [];
    if (g.time < g.player.speedUntil) st.push("Бодрость " + Math.ceil(g.player.speedUntil - g.time) + "с");
    if (g.jobs.parcel) st.push("Посылка → дом №" + g.jobs.parcel.num);
    if (g.jobs.rinkNext >= 0) st.push("Каток: круг " + Math.min(4, g.jobs.rinkCount) + "/4");
    if (g.jobs.fishing) st.push("Рыбалка...");
    if (g.myHouse) st.push("Ваш дом: №" + g.myHouse.slice(1));
    set("hud-status", st.join(" · "));
  }

  setPrompt(text, progress) {
    const key = text + "|" + (progress != null ? Math.round(progress * 20) : "");
    if (this._prompt === key) return;
    this._prompt = key;
    const e = this.promptEl;
    if (!text) { e.classList.add("hidden"); return; }
    e.classList.remove("hidden");
    e.innerHTML = escapeHtml(text) + (progress != null ? `<div class="pbar"><i style="width:${Math.round(progress * 100)}%"></i></div>` : "");
  }

  toast(text, kind) {
    if (!FLAKE_URL) FLAKE_URL = flakeIcon(2).toDataURL();
    const t = el("div", "toast " + (kind || ""), escapeHtml(text).replace("❄", `<img class="flake" src="${FLAKE_URL}" alt="">`));
    this.toastBox.appendChild(t);
    while (this.toastBox.children.length > 4) this.toastBox.firstChild.remove();
    setTimeout(() => t.classList.add("out"), 3200);
    setTimeout(() => t.remove(), 3800);
  }

  addChat(m) {
    const log = $("#chat-log");
    const line = el("div", "line" + (m.sys ? " sys" : "") + (m.me ? " me" : "") + (m.self ? " self" : ""));
    if (m.sys) line.textContent = m.text;
    else if (m.me) line.textContent = `* ${m.name} ${m.text} *`;
    else {
      line.innerHTML = `<b>${escapeHtml(m.name)}:</b> `;
      line.appendChild(document.createTextNode(m.text));
      if (m.away) line.classList.add("away");
    }
    line.dataset.t = Date.now();
    log.appendChild(line);
    while (log.children.length > 80) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    setTimeout(() => line.classList.add("old"), 20000);
  }

  // ---------- модальные окна ----------
  openModal(title, bodyFn, opts = {}) {
    this.closeModal();
    const wrap = el("div", "modal-wrap");
    const box = el("div", "panel modal " + (opts.cls || ""));
    const head = el("div", "modal-head", `<b>${escapeHtml(title)}</b>`);
    const x = el("button", "btn small red", "✕");
    x.onclick = () => this.closeModal();
    head.appendChild(x);
    const body = el("div", "modal-body");
    box.append(head, body);
    wrap.appendChild(box);
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap && !opts.sticky) this.closeModal(); });
    document.body.appendChild(wrap);
    this.modal = { wrap, body, onKey: opts.onKey, onClose: opts.onClose, refresh: () => bodyFn(body) };
    bodyFn(body);
    return this.modal;
  }

  closeModal() {
    if (!this.modal) return;
    const m = this.modal;
    this.modal = null;
    m.wrap.remove();
    m.onClose?.();
  }

  confirm(text) {
    return new Promise((resolve) => {
      let answered = false;
      this.openModal("Подтверждение", (b) => {
        b.innerHTML = `<p>${escapeHtml(text)}</p>`;
        const row = el("div", "row-btns");
        const yes = el("button", "btn green", "Да"), no = el("button", "btn", "Нет");
        yes.onclick = () => { answered = true; this.closeModal(); resolve(true); };
        no.onclick = () => { answered = true; this.closeModal(); resolve(false); };
        row.append(yes, no);
        b.appendChild(row);
      }, { onClose: () => { if (!answered) resolve(false); }, onKey: (k) => { if (k === "enter") { answered = true; this.closeModal(); resolve(true); return true; } return false; } });
    });
  }

  openHelp() {
    this.openModal("Управление", (b) => {
      b.innerHTML = `
        <div class="help">
          <p><b>WASD / стрелки</b> — ходить, <b>Shift</b> — бежать</p>
          <p><b>E</b> — взаимодействие (двери, лавки, работа, сесть)</p>
          <p><b>F</b> или <b>Shift+клик</b> — бросить снежок</p>
          <p><b>Enter</b> — чат, <b>/me текст</b> — RP-действие</p>
          <p><b>I</b> — сумка, <b>M</b> — карта, <b>B</b> — обустроить свой дом</p>
          <p><b>Esc</b> — закрыть окно / выйти</p>
          <hr>
          <p><b>Заработок ❄:</b> круги на катке (Aurora), смена бариста в любом кафе, уборка снега (Amela), доставка посылок, рыбалка и кормление оленей (Winterfell).</p>
          <p><b>Тепло:</b> на улице вы мёрзнете (ночью быстрее). Грейтесь в домах, у костров и каминов, пейте горячее.</p>
          <p><b>Дома:</b> подойдите к свободному дому и нажмите E, чтобы заселиться. Внутри нажмите B. Когда вы уходите из игры, дом освобождается, а ваша обстановка переедет в следующий дом.</p>
        </div>`;
    });
  }

  // ---------- инвентарь ----------
  openInventory() {
    const g = this.game, p = this.profile;
    this.openModal("Сумка", (b) => {
      b.innerHTML = "";
      b.appendChild(el("div", "coins-line", "Монеты: " + coinHtml(p.coins)));
      const items = Object.entries(p.inv).filter(([id, n]) => n > 0 && ITEMS[id]);
      const sec = el("div", "grid");
      if (!items.length) sec.appendChild(el("div", "hint", "Пусто. Загляните в кафе!"));
      for (const [id, n] of items) {
        const it = ITEMS[id];
        const card = el("div", "card", `${iconImg(id)}<div><b>${escapeHtml(it.name)}</b> ×${n}<div class="hint">${escapeHtml(it.desc)}</div></div>`);
        if (it.warmth) {
          const use = el("button", "btn small green", "Выпить/съесть");
          use.onclick = () => { g.useItem(id); this.modal.refresh(); };
          card.appendChild(use);
        }
        sec.appendChild(card);
      }
      b.appendChild(el("h4", "", "Еда и вещи"));
      b.appendChild(sec);
      b.appendChild(el("h4", "", "Мебель (ставится в своём доме, клавиша B)"));
      const fg = el("div", "grid furn-grid");
      const fs = Object.entries(p.furn).filter(([id, n]) => n > 0 && FURN[id]);
      if (!fs.length) fg.appendChild(el("div", "hint", "Вся мебель расставлена или её нет."));
      for (const [id, n] of fs) fg.appendChild(el("div", "card small", `${furnImg(id)}<div>${escapeHtml(FURN[id].name)} ×${n}</div>`));
      b.appendChild(fg);
      const s = p.stats;
      b.appendChild(el("div", "hint stats", `Кругов на катке: ${s.laps} · Рыбы: ${s.fish} · Посылок: ${s.deliveries} · Кружек: ${s.cups} · Сугробов: ${s.shoveled}`));
      const wardrobe = el("button", "btn wide", "Гардероб — сменить образ");
      wardrobe.onclick = () => this.openWardrobe();
      b.appendChild(wardrobe);
    }, { onKey: (k) => { if (k === "i" || k === "ш") { this.closeModal(); return true; } return false; } });
  }

  openWardrobe() {
    this.openModal("Гардероб", (b) => {
      b.innerHTML = "";
      const box = el("div", "editor");
      b.appendChild(box);
      new CharEditor(box, this.profile, () => this.lookChanged());
    }, { cls: "wardrobe" });
  }

  lookChanged() {
    const g = this.game;
    if (g?.net?.online) {
      clearTimeout(this._lookT);
      this._lookT = setTimeout(() => g.net.send({ t: "look", look: this.profile.look, name: this.profile.name || "Путник" }), 300);
    }
  }

  // ---------- магазины ----------
  openShop(kind, placeName) {
    const g = this.game, p = this.profile;
    const buy = (price, fn) => {
      if (p.coins < price) { this.toast("Не хватает монет ❄. Поработайте!"); return; }
      addCoins(p, -price);
      fn();
      this.modal?.refresh();
    };
    if (kind === "cafe") {
      this.openModal(placeName || "Кафе", (b) => {
        b.innerHTML = "";
        b.appendChild(el("div", "coins-line", "Ваши монеты: " + coinHtml(p.coins)));
        const grid = el("div", "grid");
        for (const id of [...DRINKS, "cookie", "bun"]) {
          const it = ITEMS[id];
          const card = el("div", "card", `${iconImg(id)}<div><b>${escapeHtml(it.name)}</b><div class="hint">${escapeHtml(it.desc)}</div></div>`);
          const bb = el("button", "btn small green", coinHtml(it.price));
          bb.onclick = () => buy(it.price, () => { invAdd(p, id, 1); this.toast(`Куплено: ${it.name}. Используйте из сумки (I)`); });
          const now = el("button", "btn small", "Сразу");
          now.title = "Купить и сразу выпить/съесть";
          now.onclick = () => buy(it.price, () => { invAdd(p, id, 1); g.useItem(id); });
          card.append(bb, now);
          grid.appendChild(card);
        }
        b.appendChild(grid);
        const fish = (p.inv.fish || 0), gold = (p.inv.goldfish || 0);
        if (fish || gold) {
          b.appendChild(el("h4", "", "Продать улов"));
          const row = el("div", "row-btns");
          if (fish) { const s = el("button", "btn", `Рыба ×${fish} → ${coinHtml(fish * ITEMS.fish.sell)}`); s.onclick = () => { invAdd(p, "fish", -fish); g.earn(fish * ITEMS.fish.sell, "улов продан"); this.modal.refresh(); }; row.appendChild(s); }
          if (gold) { const s = el("button", "btn", `Золотая ×${gold} → ${coinHtml(gold * ITEMS.goldfish.sell)}`); s.onclick = () => { invAdd(p, "goldfish", -gold); g.earn(gold * ITEMS.goldfish.sell, "золотая рыбка продана"); this.modal.refresh(); }; row.appendChild(s); }
          b.appendChild(row);
        }
        b.appendChild(el("div", "hint", "Хотите подзаработать? Встаньте за кофемашину за стойкой."));
      });
      return;
    }
    // лавка: одежда и мебель
    let tab = this._shopTab || "clothes";
    this.openModal(placeName || "Лавка", (b) => {
      b.innerHTML = "";
      b.appendChild(el("div", "coins-line", "Ваши монеты: " + coinHtml(p.coins)));
      const tabs = el("div", "tabs");
      for (const [k, n] of [["clothes", "Одежда"], ["furn", "Мебель"]]) {
        const t = el("button", "btn small" + (tab === k ? " active" : ""), n);
        t.onclick = () => { tab = this._shopTab = k; this.modal.refresh(); };
        tabs.appendChild(t);
      }
      b.appendChild(tabs);
      const grid = el("div", "grid");
      if (tab === "clothes") {
        const prem = [...HATS.filter((h) => h.price).map((h) => ({ ...h, key: "hat" })), ...COATS.filter((h) => h.price).map((h) => ({ ...h, key: "coat" })), ...GLASSES.filter((h) => h.price).map((h) => ({ ...h, key: "glasses" }))];
        for (const it of prem) {
          const owned = p.owned.includes(it.id);
          const look = { ...p.look, [it.key]: it.id };
          const spr = getCharSprite(look, 0, 0);
          const [c, ctx] = makeCanvas(spr.width * 2, spr.height * 2);
          ctx.drawImage(spr, 0, 0, spr.width * 2, spr.height * 2);
          const card = el("div", "card", `<img class="icon" src="${c.toDataURL()}"><div><b>${escapeHtml(it.name)}</b></div>`);
          if (!owned) {
            const bb = el("button", "btn small green", coinHtml(it.price));
            bb.onclick = () => buy(it.price, () => { p.owned.push(it.id); p.look[it.key] = it.id; saveProfile(p); this.lookChanged(); this.toast(`${it.name} — теперь ваше и уже надето!`); });
            card.appendChild(bb);
          } else {
            const wear = el("button", "btn small", p.look[it.key] === it.id ? "Надето" : "Надеть");
            wear.onclick = () => { p.look[it.key] = it.id; saveProfile(p); this.lookChanged(); this.modal.refresh(); };
            card.appendChild(wear);
          }
          grid.appendChild(card);
        }
      } else {
        for (const [id, f] of Object.entries(FURN)) {
          const n = p.furn[id] || 0;
          const card = el("div", "card", `${furnImg(id)}<div><b>${escapeHtml(f.name)}</b><div class="hint">в сумке: ${n}</div></div>`);
          const bb = el("button", "btn small green", coinHtml(f.price));
          bb.onclick = () => buy(f.price, () => { furnAdd(p, id, 1); this.toast(`${f.name} — в сумке. Поставьте у себя дома (B)`); });
          card.appendChild(bb);
          grid.appendChild(card);
        }
      }
      b.appendChild(grid);
    });
  }

  // ---------- мини-игра бариста ----------
  openBarista() {
    const g = this.game;
    const names = ["Лиза", "Олаф", "Айна", "Тимо", "Сану", "Ники", "Эльза", "Пекка", "Ханна", "Вилле"];
    const st = { i: 0, total: 8, ok: 0, earned: 0, order: null, t: 0, limit: 4, done: false };
    let raf = 0;
    const next = () => {
      if (st.i >= st.total) { finish(); return; }
      st.order = { who: names[Math.floor(Math.random() * names.length)], want: DRINKS[Math.floor(Math.random() * DRINKS.length)] };
      st.t = performance.now();
      st.limit = Math.max(2.2, 4 - st.i * 0.2);
      st.i++;
      this.modal?.refresh();
    };
    const answer = (id) => {
      if (st.done || !st.order) return;
      if (id === st.order.want) { st.ok++; st.earned += 4; this.flash = "ok"; }
      else this.flash = "bad";
      st.order = null;
      this.modal?.refresh();
      setTimeout(next, 350);
    };
    const finish = () => {
      st.done = true;
      if (st.ok === st.total) st.earned += 6;
      cancelAnimationFrame(raf);
      this.modal?.refresh();
      g.profile.stats.cups += st.ok;
      g.baristaReward(st.earned);
    };
    const loop = () => {
      if (!this.modal || st.done) return;
      if (st.order) {
        const el2 = this.modal.body.querySelector(".timer i");
        const u = 1 - (performance.now() - st.t) / 1000 / st.limit;
        if (el2) el2.style.width = Math.max(0, u * 100) + "%";
        if (u <= 0) { this.flash = "bad"; st.order = null; this.modal.refresh(); setTimeout(next, 350); }
      }
      raf = requestAnimationFrame(loop);
    };
    this.openModal("Смена бариста", (b) => {
      b.innerHTML = "";
      if (st.done) {
        b.innerHTML = `<p>Смена окончена! Верных заказов: <b>${st.ok}/${st.total}</b>${st.ok === st.total ? " — идеально, бонус +6!" : ""}</p><p>Заработано: ${coinHtml(st.earned)}</p>`;
        const again = el("button", "btn green", "Ещё смену");
        again.onclick = () => { this.closeModal(); this.openBarista(); };
        b.appendChild(again);
        return;
      }
      b.appendChild(el("div", "hint", `Заказ ${st.i}/${st.total} · Верно: ${st.ok} · Нажимайте 1–4 или кнопки`));
      const card = el("div", "order " + (this.flash || ""));
      this.flash = "";
      if (st.order) card.innerHTML = `<div>${escapeHtml(st.order.who)} просит:</div><div class="want">${iconImg(st.order.want)} <b>${escapeHtml(ITEMS[st.order.want].name)}</b></div><div class="timer"><i></i></div>`;
      else card.innerHTML = "<div>...</div>";
      b.appendChild(card);
      const row = el("div", "row-btns drinks");
      DRINKS.forEach((id, i) => {
        const bt = el("button", "btn", `${iconImg(id)}<span>${i + 1}. ${escapeHtml(ITEMS[id].name)}</span>`);
        bt.onclick = () => answer(id);
        row.appendChild(bt);
      });
      b.appendChild(row);
    }, {
      sticky: true,
      cls: "barista",
      onKey: (k) => { const i = "1234".indexOf(k); if (i >= 0) { answer(DRINKS[i]); return true; } return false; },
      onClose: () => { cancelAnimationFrame(raf); if (!st.done && st.earned) { st.done = true; g.baristaReward(st.earned); } },
    });
    setTimeout(next, 400);
    raf = requestAnimationFrame(loop);
  }

  // ---------- обустройство ----------
  showBuild(on, g) {
    const bar = $("#build-bar");
    bar.classList.toggle("hidden", !on);
    if (!on) return;
    const p = this.profile;
    bar.innerHTML = "";
    const head = el("div", "build-head", `<b>Обустройство дома</b><span class="hint">ЛКМ — поставить/взять · ПКМ — убрать в сумку · R — цвет</span>`);
    const done = el("button", "btn small green", "Готово");
    done.onclick = () => g.toggleBuild(false);
    head.appendChild(done);
    bar.appendChild(head);
    const list = el("div", "build-list");
    for (const [id, f] of Object.entries(FURN)) {
      const n = p.furn[id] || 0;
      const it = el("div", "build-item" + (g.build?.sel === id ? " sel" : "") + (n ? "" : " empty"), `${furnImg(id, g.build?.sel === id ? g.build.v % (f.v || 1) : 0)}<span>${escapeHtml(f.name)}</span><small>${n ? "×" + n : "нет"}</small>`);
      it.onclick = () => {
        if (!n) return;
        g.build.sel = g.build.sel === id ? null : id;
        g.build.v = 0;
        this.showBuild(true, g);
      };
      const plus = el("button", "btn tiny green", "+" + f.price);
      plus.title = "Купить ещё";
      plus.onclick = (e) => {
        e.stopPropagation();
        if (p.coins < f.price) { this.toast("Не хватает монет"); return; }
        addCoins(p, -f.price);
        furnAdd(p, id, 1);
        g.build.sel = id;
        this.showBuild(true, g);
      };
      it.appendChild(plus);
      list.appendChild(it);
    }
    bar.appendChild(list);
  }
}
