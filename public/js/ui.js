// Интерфейс: редактор персонажа, HUD, чат, гаманець, рюкзак, карта, магазины, мини-игры, сенсорное управление
import { PAL, HATS, COATS, GLASSES, HAIR_STYLES, AGES, OUTFIT_KEYS, MAX_PLAYERS, TILE, escapeHtml, clockText, gameHour, nightness, randomLookKeep, makeCanvas, guessGender, g as gw, hash2 } from "./util.js";
import { getCharSprite, ITEMS, DRINKS, FOODS, GEAR, itemIcon } from "./sprites.js";
import { FURN, FURN_CATS, furnIcon, furnSwatch, WALLS, HOUSE_ROOFS, HOUSE_INNER, SOUV_SETS } from "./world.js";
import { MAP_INFO } from "./maps.js";
import { saveProfile, addCoins, invAdd, furnAdd, cloud, formatCode, parseCode, fetchCloudProfile, normalizeProfile, flushProfile, PET_KINDS, petKind } from "./profile.js";
import { ico, iconUrl, iconCanvas } from "./icons.js";
import { drawPanorama } from "./panorama.js";
import { sfx, isMuted, setMuted } from "./sfx.js";
import { bank, bankUser } from "./bank.js";
const hh = (x, y, s) => Math.floor(hash2(x, y, s) * 1e6);

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
// колесо емоцій: [ключ, іконка, назва]
const EMOTE_WHEEL = [["sit", "sitdown", "Сісти"], ["wave", "hand", "Привіт"], ["heart", "heart", "Любов"], ["laugh", "laughface", "Сміх"], ["wow", "wowface", "Ого!"], ["dance", "note", "Танець"], ["cold", "brr", "Брр!"], ["zzz", "zzz", "Сон"], ["what", "question", "Що?"]];
export const IS_TOUCH = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

// піксельний портрет улюбленця для <img>
function petPic(img, kind, scale = 4) {
  import("./animals.js").then(({ animalSprite }) => {
    const s = animalSprite(petKind(kind), 0, false);
    const [c, ctx] = makeCanvas(s.width * scale, s.height * scale);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(s, 0, 0, c.width, c.height);
    img.src = c.toDataURL();
  });
}

export function coinHtml(n, cls = "") {
  return `<span class="coin ${cls}">${ico("coin")}<b>${n}</b></span>`;
}
const iconUrlMap = new Map();
function iconImg(id) {
  if (!iconUrlMap.has(id)) iconUrlMap.set(id, itemIcon(id, 3).toDataURL());
  return `<img class="icon" src="${iconUrlMap.get(id)}" alt="">`;
}
function furnImg(id, v = 0) {
  const key = "f" + id + v;
  if (!iconUrlMap.has(key)) {
    const s = furnIcon(id, v);
    const k = Math.min(3, Math.floor(48 / Math.max(s.width, s.height)) || 1);
    const [c, ctx] = makeCanvas(s.width * k, s.height * k);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(s, 0, 0, s.width * k, s.height * k);
    iconUrlMap.set(key, c.toDataURL());
  }
  return `<img class="icon furn" src="${iconUrlMap.get(key)}" alt="">`;
}
const portraitCache = new Map();
function portraitUrl(look) {
  const k = JSON.stringify(look || {});
  if (!portraitCache.has(k)) portraitCache.set(k, portrait(look || {}, 1));
  return portraitCache.get(k);
}
function portrait(look, scale = 4) {
  const s = getCharSprite(look, 0, 0);
  const [c, ctx] = makeCanvas(22 * scale, 22 * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s, 0, 0, 22, 22, 0, 0, 22 * scale, 22 * scale);
  return c.toDataURL();
}
// цвет имени в чате — стабильный для каждого игрока
const NAME_COLORS = ["#9fd8ff", "#ffd27a", "#9dffc8", "#ffa8c8", "#c8b0ff", "#ffb88a", "#a8f0ff", "#e8ff9a"];
function nameColor(name) {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return NAME_COLORS[Math.abs(h) % NAME_COLORS.length];
}

// ======================= СЦЕНКА С ПЕРСОНАЖЕМ =======================
function drawStage(ctx, W, H, t, look, dir, walking) {
  const hour = gameHour();
  const n = nightness(hour);
  drawPanorama(ctx, 0, 0, W, H - 10, { t, hour, scroll: t * 3, lift: 0.85 });
  // снежный пригорок
  const gy = H - 14;
  for (let x = 0; x < W; x++) {
    const y = gy + Math.round(Math.sin(x * 0.07) * 1.5 + Math.sin(x * 0.19) * 0.7);
    ctx.fillStyle = n > 0.5 ? "#b9c8e6" : "#f4f8ff";
    ctx.fillRect(x, y, 1, H - y);
    ctx.fillStyle = n > 0.5 ? "#dfe8fa" : "#ffffff";
    ctx.fillRect(x, y, 1, 1);
  }
  // ёлочка
  const pine = (px, py, s) => {
    for (let i = 0; i < 6 * s; i++) {
      const w = Math.floor(i / 2) + 1;
      ctx.fillStyle = i % 4 === 0 ? "#ffffff" : n > 0.5 ? "#1d4a3a" : "#2f6a50";
      ctx.fillRect(px - w, py + i, w * 2 + 1, 1);
    }
    ctx.fillStyle = "#5a3a20"; ctx.fillRect(px, py + 6 * s, 1, 2);
  };
  pine(W - 9, gy - 15, 2);
  pine(W - 17, gy - 8, 1);
  // фонарь
  const lx = 8;
  ctx.fillStyle = "#2a2f3a"; ctx.fillRect(lx, gy - 22, 1, 22); ctx.fillRect(lx - 1, gy - 1, 3, 1);
  ctx.fillRect(lx - 1, gy - 25, 3, 3);
  ctx.fillStyle = n > 0.2 ? "#ffd86a" : "#f6e8c0"; ctx.fillRect(lx, gy - 24, 1, 1);
  if (n > 0.2) {
    const gr = ctx.createRadialGradient(lx, gy - 24, 0, lx, gy - 24, 18);
    gr.addColorStop(0, `rgba(255,210,120,${0.45 * n})`); gr.addColorStop(1, "rgba(255,210,120,0)");
    ctx.fillStyle = gr; ctx.fillRect(lx - 18, gy - 42, 36, 36);
  }
  // тень и персонаж
  ctx.fillStyle = "rgba(40,60,110,0.28)";
  ctx.fillRect(Math.floor(W / 2) - 7, gy + 1, 14, 2);
  const frame = walking ? Math.floor(t * 6) % 4 : 0;
  const s = getCharSprite(look, dir, frame);
  ctx.drawImage(s, Math.floor(W / 2) - 11, gy + 2 - 28);
  // снег
  for (let i = 0; i < 26; i++) {
    const x = (((i * 37.3 + Math.sin(t + i) * 3 - t * 3) % W) + W) % W;
    const y = (i * 23.7 + t * (6 + (i % 4) * 2)) % H;
    ctx.fillStyle = i % 5 === 0 ? "#ffffff" : "rgba(255,255,255,0.7)";
    ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
  }
}

// ======================= РЕДАКТОР ПЕРСОНАЖА =======================
function toastHere(text) { (window.__ui || null)?.toast?.(text); }

export class CharEditor {
  constructor(root, profile, onChange) {
    this.root = root;
    this.profile = profile;
    this.onChange = onChange;
    this.dir = 0;
    this.tab = "body";
    this.walk = false;
    if (!profile.look.g) profile.look.g = guessGender(profile.name);
    this.render();
    this.anim();
  }

  groups() {
    const own = (it) => !it.price || this.profile.owned.includes(it.id);
    const colors = () => PAL.cloth.map((c, i) => ({ v: i, color: c }));
    return {
      body: [
        { key: "age", label: "Вік", list: AGES.map(([v, name]) => ({ v, name })) },
        { key: "skin", label: "Шкіра", list: PAL.skin.map((c, i) => ({ v: i, color: c })) },
        { key: "hair", label: "Зачіска", list: HAIR_STYLES.map((n, i) => ({ v: i, name: n })) },
        { key: "hairColor", label: "Колір волосся", list: PAL.hair.map((c, i) => ({ v: i, color: c })) },
      ],
      clothes: [
        { key: "coat", label: "Верхній одяг", list: COATS.map((h) => ({ v: h.id, name: h.name, lock: !own(h), price: h.price })) },
        { key: "coatColor", label: "Колір", list: colors() },
        { key: "pants", label: "Штани", list: colors() },
        { key: "boots", label: "Взуття", list: colors() },
      ],
      acc: [
        { key: "hat", label: "Головний убір", list: HATS.map((h) => ({ v: h.id, name: h.name, lock: !own(h), price: h.price })) },
        { key: "hatColor", label: "Колір шапки", list: colors() },
        { key: "scarf", label: "Шарф", list: [{ v: -1, name: "Немає", color: null }, ...PAL.cloth.map((c, i) => ({ v: i, color: c }))] },
        { key: "glasses", label: "Окуляри", list: GLASSES.map((h) => ({ v: h.id, name: h.name, lock: !own(h), price: h.price })) },
      ],
    };
  }

  changed() {
    saveProfile(this.profile);
    this.updatePlate();
    this.onChange?.();
  }

  updatePlate() {
    const p = this.profile;
    if (this.plate) this.plate.innerHTML = `${ico(p.look.g === "f" ? "female" : "male")}<span>${escapeHtml(p.name || "Без імені")}</span>`;
    this.root.querySelectorAll(".seg-g button").forEach((b) => b.classList.toggle("on", b.dataset.g === p.look.g));
    const hint = this.root.querySelector(".g-hint");
    if (hint) hint.textContent = p.gManual ? "Закінчення: за вибором" : "Закінчення: авто за іменем";
  }

  render() {
    const p = this.profile;
    this.root.innerHTML = "";
    // сцена
    const stage = el("div", "stage");
    this.canvas = el("canvas", "stage-cv");
    this.canvas.width = 80; this.canvas.height = 56;
    stage.appendChild(this.canvas);
    this.plate = el("div", "plate");
    stage.appendChild(this.plate);
    const bl = el("button", "btn icon-btn rot-l", "&lt;"), br = el("button", "btn icon-btn rot-r", "&gt;");
    bl.title = "Повернути"; br.title = "Повернути";
    bl.onclick = () => (this.dir = [2, 3, 1, 0][this.dir] ?? 0);
    br.onclick = () => (this.dir = [1, 0, 3, 2][this.dir] ?? 0);
    const wk = el("button", "btn icon-btn walk", ico("run"));
    wk.title = "Пройтися";
    wk.onclick = () => { this.walk = !this.walk; wk.classList.toggle("on", this.walk); };
    const dice = el("button", "btn icon-btn dice", ico("dice"));
    dice.title = "Випадковий образ";
    dice.onclick = () => { p.look = randomLookKeep(p.look); saveProfile(p); this.render(); this.onChange?.(); };
    stage.append(bl, br, wk, dice);
    this.root.appendChild(stage);

    // имя и пол
    const nameRow = el("div", "name-row");
    const inp = el("input", "name-input");
    inp.maxLength = 16;
    inp.placeholder = "Ім'я персонажа";
    inp.value = p.name;
    inp.oninput = () => {
      p.name = inp.value.replace(/[<>]/g, "").slice(0, 16);
      if (!p.gManual) p.look.g = guessGender(p.name);
      this.changed();
    };
    const seg = el("div", "seg seg-g");
    for (const [gv, label] of [["m", "Він"], ["f", "Вона"]]) {
      const b = el("button", "btn seg-btn", `${ico(gv === "f" ? "female" : "male")}<span>${label}</span>`);
      b.dataset.g = gv;
      b.onclick = () => { p.look.g = gv; p.gManual = true; this.changed(); };
      seg.appendChild(b);
    }
    nameRow.append(inp, seg);
    this.root.appendChild(nameRow);
    const gh = el("div", "g-hint hint");
    gh.title = "Натисніть, щоб знову визначати за іменем";
    gh.onclick = () => { p.gManual = false; p.look.g = guessGender(p.name); this.changed(); };
    this.root.appendChild(gh);

    // вкладки
    const tabs = el("div", "tabs ed-tabs");
    for (const [k, n] of [["body", "Зовнішність"], ["clothes", "Одяг"], ["acc", "Аксесуари"], ["outfits", "Наряди"]]) {
      const b = el("button", "tab" + (this.tab === k ? " on" : ""), n);
      b.onclick = () => { this.tab = k; this.render(); };
      tabs.appendChild(b);
    }
    this.root.appendChild(tabs);

    const rows = el("div", "opt-rows");
    if (this.tab === "outfits") rows.appendChild(this.outfitsBox());
    else for (const o of this.groups()[this.tab]) rows.appendChild(this.optRow(o));
    this.root.appendChild(rows);

    const foot = el("div", "ed-foot");
    const rnd = el("button", "btn", `${ico("dice")}<span>Випадково</span>`);
    rnd.onclick = () => { p.look = randomLookKeep(p.look); saveProfile(p); this.render(); this.onChange?.(); };
    foot.appendChild(rnd);
    foot.appendChild(el("div", "hint", "Ковпак, ріжки, корона, куртка «Сяйво» і маска продаються в крамницях."));
    this.root.appendChild(foot);
    this.updatePlate();
  }

  // три збережені наряди: зберегти поточний одяг у слот або вдягти збережений
  outfitsBox() {
    const p = this.profile;
    const box = el("div", "outfits");
    const owned = (key, v) => {
      const list = key === "hat" ? HATS : key === "coat" ? COATS : key === "glasses" ? GLASSES : null;
      const it = list && list.find((x) => x.id === v);
      return !it || !it.price || p.owned.includes(v);
    };
    p.outfits = p.outfits || [null, null, null];
    for (let i = 0; i < 3; i++) {
      const o = p.outfits[i];
      const card = el("div", "outfit-slot" + (o ? "" : " empty"));
      const look = o ? { ...p.look, ...o.look } : null;
      card.appendChild(el("div", "of-pic", look ? `<img src="${portrait(look, 2)}" alt="">` : `<span>${i + 1}</span>`));
      const info = el("div", "of-info");
      const nm = el("input", "of-name");
      nm.maxLength = 14; nm.placeholder = `Наряд ${i + 1}`; nm.value = o?.name || "";
      nm.disabled = !o;
      nm.onchange = () => { if (p.outfits[i]) { p.outfits[i].name = nm.value.replace(/[<>]/g, "").slice(0, 14); saveProfile(p); } };
      info.appendChild(nm);
      const btns = el("div", "of-btns");
      const wear = el("button", "btn small green", "Вдягти");
      wear.disabled = !o;
      wear.onclick = () => {
        let skipped = 0;
        for (const k of OUTFIT_KEYS) if (k in o.look) { if (owned(k, o.look[k])) p.look[k] = o.look[k]; else skipped++; }
        this.changed(); this.render();
        toastHere(skipped ? "Наряд вдягнено (деяких речей уже немає)" : `«${o.name || "Наряд " + (i + 1)}» вдягнено`);
      };
      const save = el("button", "btn small", o ? "Оновити" : "Зберегти");
      save.onclick = () => {
        const lk = {};
        for (const k of OUTFIT_KEYS) lk[k] = p.look[k];
        p.outfits[i] = { name: o?.name || "", look: lk, at: Date.now() };
        saveProfile(p); this.render();
        toastHere(`Поточний одяг збережено в слот ${i + 1}`);
      };
      btns.append(wear, save);
      if (o) {
        const del = el("button", "btn small red", "✕");
        del.title = "Очистити слот";
        del.onclick = () => { p.outfits[i] = null; saveProfile(p); this.render(); };
        btns.appendChild(del);
      }
      info.appendChild(btns);
      card.appendChild(info);
      box.appendChild(card);
    }
    box.appendChild(el("div", "hint", "«Зберегти» — запам'ятати поточний одяг. Зачіска, шкіра й вік не змінюються."));
    return box;
  }

  optRow(o) {
    const p = this.profile;
    const row = el("div", "opt-row");
    row.appendChild(el("span", "opt-label", o.label));
    const isColor = o.list.some((x) => x.color);
    if (isColor) {
      const sw = el("div", "swatches");
      for (const it of o.list) {
        const b = el("button", "sw" + (p.look[o.key] === it.v ? " on" : "") + (it.color ? "" : " none"));
        if (it.color) b.style.setProperty("--c", it.color);
        b.title = it.name || "";
        b.onclick = () => { p.look[o.key] = it.v; sw.querySelectorAll(".sw").forEach((x) => x.classList.remove("on")); b.classList.add("on"); this.changed(); };
        sw.appendChild(b);
      }
      row.appendChild(sw);
      return row;
    }
    const pick = el("div", "picker");
    const l = el("button", "btn arrow", "&lt;"), r = el("button", "btn arrow", "&gt;");
    const val = el("span", "opt-val");
    const idx = () => Math.max(0, o.list.findIndex((x) => x.v === p.look[o.key]));
    const show = () => { val.textContent = o.list[idx()].name; };
    const step = (d) => {
      let i = idx();
      for (let k = 0; k < o.list.length; k++) {
        i = (i + d + o.list.length) % o.list.length;
        if (!o.list[i].lock) break;
      }
      p.look[o.key] = o.list[i].v;
      show();
      this.changed();
    };
    l.onclick = () => step(-1);
    r.onclick = () => step(1);
    show();
    pick.append(l, val, r);
    row.appendChild(pick);
    const locked = o.list.filter((x) => x.lock);
    if (locked.length) row.title = "Ще: " + locked.map((x) => `${x.name} (${x.price} сніжинок у крамниці)`).join(", ");
    return row;
  }

  // сцена подстраивает пропорции под окошко, чтобы персонаж всегда был виден целиком
  fitStage() {
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (!cw || !ch) return;
    const key = cw + "x" + ch;
    if (this._fit === key) return;
    this._fit = key;
    const a = cw / ch;
    let W = 80, H = Math.round(80 / a);
    if (H < 46) { H = 46; W = Math.round(46 * a); }
    if (H > 140) { H = 140; W = Math.max(40, Math.round(140 * a)); }
    this.canvas.width = W; this.canvas.height = H;
    this.canvas.parentElement.classList.toggle("short", ch < 150);
    const k = ch / H;
    const head = (H - 14 + 2 - 28) * k;
    this.plate.style.top = Math.max(4, Math.round(head - this.plate.offsetHeight - 6)) + "px";
  }

  anim() {
    if (!this.canvas.isConnected && this._started) return;
    this._started = true;
    // меню сховане (йде гра) — не малюємо, лише зрідка перевіряємо, чи воно повернулося
    if (!this.canvas.offsetParent) { setTimeout(() => this.anim(), 400); return; }
    // на телефонах вистачає 30 кадрів/с
    const now = performance.now();
    if (COARSE && now - (this._last || 0) < 30) { requestAnimationFrame(() => this.anim()); return; }
    this._last = now;
    this.fitStage();
    const ctx = this.canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    drawStage(ctx, this.canvas.width, this.canvas.height, performance.now() / 1000, this.profile.look, this.dir, this.walk);
    requestAnimationFrame(() => this.anim());
  }
}

// ======================= ГЛАВНЫЙ UI =======================
export class UI {
  constructor(profile) {
    this.profile = profile;
    window.__ui = this;
    this.game = null;
    this.modal = null;
    this.hudCache = {};
    this.baristaOn = false;
    this.root = $("#hud");
    this.toastBox = $("#toasts");
    this.promptEl = $("#prompt");
    this.buildHud();
  }

  attach(game) {
    this.game = game;
    $("#chat-log").innerHTML = "";
    this.hudCache = {};
    this.root.classList.remove("hidden");
    this.addChat({ sys: true, text: `Ласкаво просимо до ${MAP_INFO[game.mapId].name}! ${IS_TOUCH ? "Кнопка чату — написати" : "Enter — чат"}, /me — дія.` });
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
    const tb = (act, icon, label, key, extra = "") => `<button class="tool ${extra}" data-act="${act}" title="${label}${key ? " (" + key + ")" : ""}">${ico(icon)}<span>${label}</span>${key && !IS_TOUCH ? `<kbd>${key}</kbd>` : ""}</button>`;
    this.root.innerHTML = `
      <div class="hud-tl panel snowcap">
        <div class="loc"><b id="hud-map"></b><span id="hud-scene"></span></div>
        <div class="hud-row"><img class="pi" id="hud-sky" alt=""><span id="hud-clock"></span><i class="dot-sep"></i>${ico("people")}<span id="hud-online"></span></div>
        <div id="hud-status" class="chips"></div>
      </div>
      <div class="hud-tr">
        <button class="wallet-chip" data-act="wallet" title="Гаманець">${ico("wallet")}<span id="hud-coins"></span></button>
        <div class="toolbar panel">
          ${tb("inv", "bag", "Рюкзак", "I")}
          ${tb("map", "map", "Карта", "M")}
          ${tb("emote", "smile", "Емоції", "Q")}
          ${tb("sound", isMuted() ? "mute" : "sound", "Звук", "")}
          ${tb("build", "house", "Облаштувати", "B", "hidden")}
          ${tb("help", "help", "Допомога", "H")}
          ${tb("exit", "exit", "Вихід", "", "danger")}
        </div>
      </div>
      <div id="emote-wheel" class="ewheel hidden"><div class="ew-ring"><div class="ew-center"><b id="ew-name">Емоції</b><small>${IS_TOUCH ? "оберіть" : "1–8 або клік"}</small></div></div></div>
      <div class="minimap" id="minimap" title="Відкрити карту (M)">
        <canvas id="mm-cv" width="132" height="132"></canvas>
        <div class="mm-n">N</div>
        <div class="mm-name" id="mm-name"></div>
      </div>
      <div class="chat" id="chat">
        <div id="chat-log" class="chat-log"></div>
        <div class="chat-row">
          <input id="chat-input" maxlength="140" placeholder="${IS_TOUCH ? "Повідомлення..." : "Enter — написати в чат..."}" autocomplete="off" enterkeyhint="send">
          <button class="btn small send" id="chat-send">${ico("chat")}</button>
        </div>
      </div>
      <div id="build-bar" class="panel build-bar hidden"></div>
      <div class="touch hidden" id="touch">
        <div class="joy-zone" id="joy-zone"></div>
        <div class="joy" id="joy"><i></i><b>БІГ</b></div>
        <div class="tpad">
          <button class="tbtn main" id="t-e">${ico("hand")}<span id="t-e-label">Дія</span></button>
          <button class="tbtn" id="t-f">${ico("snowball")}</button>
          <button class="tbtn" id="t-chat">${ico("chat")}</button>
          <button class="tbtn" id="t-emote">${ico("smile")}</button>
        </div>
      </div>`;
    this.root.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => this.action(b.dataset.act)));
    $("#minimap").onclick = () => this.openMap();
    const inp = $("#chat-input");
    const send = () => { if (inp.value.trim()) this.game?.sendChat(inp.value); inp.value = ""; inp.blur(); };
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") send();
      else if (e.key === "Escape") inp.blur();
    });
    // отправка по касанию/нажатию без «проваливания» клика на кнопки под строкой чата
    $("#chat-send").addEventListener("touchstart", (e) => { e.preventDefault(); send(); }, { passive: false });
    $("#chat-send").addEventListener("mousedown", (e) => { e.preventDefault(); send(); });
    inp.addEventListener("focus", () => { this.root.classList.add("chatting"); this.game?.keys.clear(); });
    inp.addEventListener("blur", () => this.root.classList.remove("chatting"));
    // колесо емоцій
    const wheel = $("#emote-wheel"), ring = wheel.querySelector(".ew-ring");
    EMOTE_WHEEL.forEach(([k, icon, name], i) => {
      const a = (i / EMOTE_WHEEL.length) * Math.PI * 2 - Math.PI / 2;
      const b = el("button", "ew-btn", `${ico(icon)}<span>${name}</span><kbd>${i + 1}</kbd>`);
      b.style.setProperty("--x", Math.cos(a).toFixed(3));
      b.style.setProperty("--y", Math.sin(a).toFixed(3));
      b.style.setProperty("--d", i * 25 + "ms");
      b.onmouseenter = () => ($("#ew-name").textContent = name);
      b.onclick = () => this.pickEmote(k);
      ring.appendChild(b);
    });
    wheel.addEventListener("click", (e) => { if (e.target === wheel || e.target.closest(".ew-center")) this.toggleWheel(false); });
    this.setupTouch();
  }

  // ---------- сенсорное управление ----------
  setupTouch() {
    if (!IS_TOUCH) return;
    document.body.classList.add("touch-ui");
    $("#touch").classList.remove("hidden");
    const zone = $("#joy-zone"), joy = $("#joy"), knob = joy.querySelector("i");
    let id = null, cx = 0, cy = 0;
    const R = () => joy.offsetWidth / 2 - 8;
    const set = (x, y) => {
      const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy), m = R();
      const k = l > m ? m / l : 1;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      const run = l > m * 1.15;
      joy.classList.toggle("run", run);
      if (this.game) {
        this.game.touchVec = { x: l > 6 ? (dx * k) / m : 0, y: l > 6 ? (dy * k) / m : 0 };
        this.game.touchRun = run;
      }
    };
    const start = (e) => {
      if (id !== null || document.body.classList.contains("building")) return;
      const t = e.changedTouches[0];
      id = t.identifier;
      cx = t.clientX; cy = t.clientY;
      joy.style.left = cx + "px"; joy.style.top = cy + "px";
      joy.classList.add("active");
      set(cx, cy);
      e.preventDefault();
    };
    const move = (e) => { for (const t of e.changedTouches) if (t.identifier === id) set(t.clientX, t.clientY); e.preventDefault(); };
    const end = (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) {
        id = null;
        knob.style.transform = "";
        joy.classList.remove("active", "run");
        if (this.game) { this.game.touchVec = { x: 0, y: 0 }; this.game.touchRun = false; }
      }
    };
    this.joyReset = () => { id = null; knob.style.transform = ""; joy.classList.remove("active", "run"); };
    zone.addEventListener("touchstart", start, { passive: false });
    zone.addEventListener("touchmove", move, { passive: false });
    zone.addEventListener("touchend", end); zone.addEventListener("touchcancel", end);
    const tap = (elm, down, up) => {
      elm.addEventListener("touchstart", (e) => { e.preventDefault(); elm.classList.add("press"); down(); }, { passive: false });
      elm.addEventListener("touchend", (e) => { e.preventDefault(); elm.classList.remove("press"); up?.(); }, { passive: false });
      elm.addEventListener("touchcancel", () => { elm.classList.remove("press"); up?.(); });
    };
    tap($("#t-e"), () => {
      const g = this.game;
      if (!g) return;
      if (g.cutscene) { if (g.cutscene.type !== "fade") g.cutscene.t = g.cutscene.dur ?? 1e9; return; }
      g.keys.add("e"); g.onInteractKey();
    }, () => this.game?.keys.delete("e"));
    tap($("#t-f"), () => this.game?.throwSnowball());
    // фокус ввода должен происходить прямо в обработчике нажатия, иначе iOS не покажет клавиатуру
    $("#t-chat").addEventListener("click", () => { this.root.classList.add("chatting"); $("#chat-input").focus(); });
    $("#t-emote").addEventListener("click", () => this.toggleWheel());
    // не даём странице масштабироваться жестами
    document.addEventListener("gesturestart", (e) => e.preventDefault());
    document.addEventListener("dblclick", (e) => e.preventDefault());
  }

  action(a) {
    const g = this.game;
    if (!g) return;
    if (a === "inv") this.openBag();
    if (a === "wallet") this.openWallet();
    if (a === "emote") this.toggleWheel();
    if (a === "sound") {
      setMuted(!isMuted());
      const img = this.root.querySelector("[data-act=sound] img");
      if (img) img.src = iconUrl(isMuted() ? "mute" : "sound");
      this.toast(isMuted() ? "Звук вимкнено" : "Звук увімкнено");
    }
    if (a === "map") this.openMap();
    if (a === "build") g.toggleBuild();
    if (a === "help") this.openHelp();
    if (a === "exit") this.confirm("Вийти в меню? Ваш будинок стане вільним, але обстановка збережеться й переїде в наступний будинок.").then((ok) => ok && this.onExit?.());
  }

  onGameKey(e, k) {
    if (this.modal) {
      if (k === "escape") { this.closeModal(); return true; }
      if (this.modal.onKey && this.modal.onKey(k)) return true;
      return true;
    }
    if (this.wheelOpen()) {
      const i = "123456789".indexOf(k);
      if (i >= 0) { this.pickEmote(EMOTE_WHEEL[i][0]); return true; }
      if (k === "escape" || k === "q" || k === "й") { this.toggleWheel(false); return true; }
    }
    if (k === "q" || k === "й") { this.toggleWheel(); return true; }
    if (k === "enter" || k === "t" || k === "е") { e.preventDefault(); $("#chat-input").focus(); return true; }
    if (k === "escape") {
      if (this.game.build) { this.game.toggleBuild(false); return true; }
      if (this.game.cutscene) return false;
      this.action("exit");
      return true;
    }
    if (k === "i" || k === "ш") { this.openBag(); return true; }
    if (k === "m" || k === "ь") { this.openMap(); return true; }
    if (k === "b" || k === "и") { this.game.toggleBuild(); return true; }
    if (k === "h" || k === "р") { this.openHelp(); return true; }
    if (k === "k" || k === "л") { this.openWallet(); return true; }
    return false;
  }

  blocksMovement() { return !!this.modal; }

  wheelOpen() { return !$("#emote-wheel").classList.contains("hidden"); }
  toggleWheel(on = !this.wheelOpen()) {
    const w = $("#emote-wheel");
    if (on === this.wheelOpen()) return;
    w.classList.toggle("hidden", !on);
    if (on) { $("#ew-name").textContent = "Емоції"; sfx("open"); w.classList.remove("show"); void w.offsetWidth; w.classList.add("show"); }
  }
  pickEmote(k) {
    this.toggleWheel(false);
    this.game?.sendEmote(k);
  }

  onSceneChange(g) {
    $("[data-act=build]").classList.toggle("hidden", !g.canBuild());
    $("#minimap").classList.toggle("indoor", g.sceneId !== "out");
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
    set("hud-scene", g.sceneId === "out" ? "" : g.map.name || "");
    const h = gameHour();
    const night = nightness(h) > 0.5;
    if (c.sky !== night) { c.sky = night; $("#hud-sky").src = iconUrl(night ? "moon" : "sun"); }
    set("hud-clock", clockText(h));
    set("hud-online", g.net?.online ? `${g.remotes.size + 1}/${MAX_PLAYERS}` : "офлайн");
    set("hud-coins", String(this.profile.coins));
    const st = [];
    if (g.time < g.player.speedUntil) st.push(["run", "Бадьорість " + Math.ceil(g.player.speedUntil - g.time) + "с"]);
    if (g.jobs.parcel) st.push(["map", "Посилка → №" + g.jobs.parcel.num]);
    if (g.jobs.rinkNext >= 0) st.push(["star", "Ковзанка " + Math.min(4, g.jobs.rinkCount) + "/4"]);
    if (g.jobs.fishing) st.push(["snowball", "Риболовля..."]);
    if (g.map.forest && g.hike) st.push(["map", `Похід: ${g.hike.seen.size}/${g.map.pois.length}`]);
    if (g.map.carnival && g.sceneId === "out") {
      const c = g.carnivalState();
      if (c.winter) st.push(["star", c.prog < c.n ? `Квест: ${c.def.title} ${Math.floor(c.prog)}/${c.n}` : c.coins && c.bank ? "Квест дня виконано!" : "Квест виконано — нагорода в ведучої"]);
    }
    if (g.player.hk && g.hk) st.push(["star", `Хокей (${g.player.hk === "r" ? "червоні" : "сині"}): ${g.hk.r} : ${g.hk.b}`]);
    if (g.myHouse) st.push(["house", "Ваш будинок №" + g.myHouse.slice(1)]);
    const mh = g.mateHouse();
    if (mh && mh !== g.myHouse) st.push(["house", "Ваш дім №" + mh.slice(1) + " (сусід)"]);
    for (const pt of g.profile.pets || []) st.push(["paw", pt.at === "me" ? PET_KINDS[petKind(pt.kind)].name + " " + pt.name : pt.name + " у притулку"]);
    set("hud-status", st.map(([i, t]) => `<span class="chip">${ico(i)}${escapeHtml(t)}</span>`).join(""), true);
    // подпись основной сенсорной кнопки
    if (IS_TOUCH) {
      const lbl = g.cutscene ? "Далі" : g.player.wheel ? "Вигляд" : g.player.hk && g.puckMine() ? "Удар" : g.player.carnRide ? "Ух!" : g.player.climb ? "Злізти" : g.player.sleep ? "Встати" : g.player.sit ? "Встати" : g.player.mount ? (g.rideThrough(g.current) ? shortPrompt(g.promptFor(g.current)) : "Злізти") : g.current ? shortPrompt(g.promptFor(g.current)) : g.jobs.fishing ? "Підсікти" : "Дія";
      set("t-e-label", lbl);
      const has = !!(g.current || g.cutscene || g.jobs.fishing || g.player.sit || g.player.mount || g.player.climb || g.player.sleep);
      if (c.tHas !== has) { c.tHas = has; $("#t-e").classList.toggle("ready", has); }
    }
    // мини-карта (≈12 раз в секунду)
    if (g.time - (c.mmT || 0) > 0.08) { c.mmT = g.time; this.drawMinimap(g); }
    if (this.modal?.live) this.modal.live();
  }

  drawMinimap(g) {
    const cv = $("#mm-cv");
    if (!cv || g.sceneId !== "out") {
      const n = g.sceneId === "out" ? "" : (g.map.name || "Приміщення");
      if (this.hudCache.mmName !== n) { this.hudCache.mmName = n; $("#mm-name").textContent = n; }
      return;
    }
    if (this.hudCache.mmName !== "") { this.hudCache.mmName = ""; $("#mm-name").textContent = ""; }
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const pm = g.paperMap, s = pm.width / g.outdoor.w;
    const W = cv.width, H = cv.height;
    const px = (g.player.x / TILE) * s, py = (g.player.y / TILE) * s;
    const ox = Math.round(px - W / 2), oy = Math.round(py - H / 2);
    ctx.fillStyle = "#e6d2a2"; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(pm, -ox, -oy);
    const dot = (x, y, col, r = 3) => { ctx.fillStyle = "#2a1608"; ctx.fillRect(x - r - 1, y - r, r * 2 + 2, r * 2); ctx.fillRect(x - r, y - r - 1, r * 2, r * 2 + 2); ctx.fillStyle = col; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    for (const r of g.remotes.values()) if (r.sc === "out") dot(Math.round((r.x / TILE) * s - ox), Math.round((r.y / TILE) * s - oy), "#5aa8e8", 2);
    const parcel = g.jobs.parcel;
    if (parcel) {
      let x = (parcel.door.tx + 0.5) * s - ox, y = (parcel.door.ty + 0.5) * s - oy;
      const a = Math.atan2(y - H / 2, x - W / 2), dd = Math.hypot(x - W / 2, y - H / 2);
      if (dd > W / 2 - 10) { x = W / 2 + Math.cos(a) * (W / 2 - 10); y = H / 2 + Math.sin(a) * (H / 2 - 10); }
      dot(Math.round(x), Math.round(y), Math.sin(g.time * 8) > 0 ? "#ffd23c" : "#ff8a3c", 3);
    }
    // стрелка-игрок по направлению
    const d = g.player.dir, cx = W / 2, cy = H / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate([Math.PI, Math.PI / 2, -Math.PI / 2, 0][d] || 0);
    ctx.fillStyle = "#2a1608"; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e0453a"; ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  setPrompt(text, progress) {
    const key = text + "|" + (progress != null ? Math.round(progress * 20) : "");
    if (this._prompt === key) return;
    this._prompt = key;
    const e = this.promptEl;
    if (!text) { e.classList.add("hidden"); return; }
    e.classList.remove("hidden");
    let html = escapeHtml(text);
    if (html.startsWith("[E] ")) html = (IS_TOUCH ? ico("hand") : "<kbd>E</kbd>") + "<span>" + html.slice(4) + "</span>";
    else html = "<span>" + html + "</span>";
    e.innerHTML = html + (progress != null ? `<div class="pbar"><i style="width:${Math.round(progress * 100)}%"></i></div>` : "");
  }

  toast(text, kind) {
    const isCoin = kind === "coin" || text.includes("❄");
    const body = escapeHtml(text).replace(/\s*❄\s*/g, " ");
    const t = el("div", "toast " + (kind || "") + (isCoin ? " coin" : ""), (isCoin ? ico("coin") : ico("star", "tiny")) + `<span>${body}</span>`);
    this.toastBox.appendChild(t);
    while (this.toastBox.children.length > 4) this.toastBox.firstChild.remove();
    setTimeout(() => t.classList.add("out"), 3200);
    setTimeout(() => t.remove(), 3800);
  }

  // тривога (лавина/буран) — помітний банер угорі екрана
  setAlert(text, kind = "warn") {
    let a = document.getElementById("alert");
    if (!a) { a = el("div", "alert hidden"); a.id = "alert"; this.root.appendChild(a); }
    if (!text) { if (!a.classList.contains("hidden")) a.classList.add("hidden"); this._alert = ""; return; }
    if (this._alert === text + kind) return;
    this._alert = text + kind;
    a.className = "alert " + kind;
    a.innerHTML = `${ico("snowball")}<span>${escapeHtml(text)}</span>`;
  }

  addChat(m) {
    const log = $("#chat-log");
    const line = el("div", "line" + (m.sys ? " sys" : "") + (m.me ? " me" : "") + (m.self ? " self" : ""));
    if (m.sys) line.textContent = m.text;
    else if (m.me) line.textContent = `* ${m.name} ${m.text} *`;
    else {
      const b = el("b", "", escapeHtml(m.name) + ":");
      b.style.color = m.self ? "#ffd25a" : nameColor(m.name);
      line.append(b, document.createTextNode(" " + m.text));
      if (m.away) line.classList.add("away");
    }
    log.appendChild(line);
    while (log.children.length > 80) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    setTimeout(() => line.classList.add("old"), 20000);
  }

  // ---------- модальные окна ----------
  openModal(title, bodyFn, opts = {}) {
    this.closeModal();
    const wrap = el("div", "modal-wrap");
    const box = el("div", (opts.bare ? "modal bare " : "panel snowcap modal ") + (opts.cls || ""));
    const head = el("div", "modal-head", `${opts.icon ? ico(opts.icon) : ""}<b>${escapeHtml(title)}</b>`);
    const x = el("button", "btn small red close", "X");
    x.title = "Закрити (Esc)";
    x.onclick = () => this.closeModal();
    head.appendChild(x);
    const body = el("div", "modal-body");
    box.append(head, body);
    wrap.appendChild(box);
    wrap.addEventListener("mousedown", (e) => { if (e.target === wrap && !opts.sticky) this.closeModal(); });
    document.body.appendChild(wrap);
    sfx("open");
    this.modal = { wrap, box, body, onKey: opts.onKey, onClose: opts.onClose, refresh: () => bodyFn(body) };
    bodyFn(body);
    return this.modal;
  }

  closeModal() {
    if (!this.modal) return;
    const m = this.modal;
    this.modal = null;
    m.wrap.remove();
    sfx("close");
    m.onClose?.();
  }

  confirm(text) {
    return new Promise((resolve) => {
      let answered = false;
      this.openModal("Підтвердження", (b) => {
        b.innerHTML = `<p>${escapeHtml(text)}</p>`;
        const row = el("div", "row-btns");
        const yes = el("button", "btn green", "Так"), no = el("button", "btn", "Ні");
        yes.onclick = () => { answered = true; this.closeModal(); resolve(true); };
        no.onclick = () => { answered = true; this.closeModal(); resolve(false); };
        row.append(yes, no);
        b.appendChild(row);
      }, { cls: "small-modal", onClose: () => { if (!answered) resolve(false); }, onKey: (k) => { if (k === "enter") { answered = true; this.closeModal(); resolve(true); return true; } return false; } });
    });
  }

  openHelp() {
    const k = (s) => `<kbd>${s}</kbd>`;
    this.openModal("Як грати", (b) => {
      b.innerHTML = `
        <div class="help">
          <div class="help-grid">
            <div class="help-card"><h4>${ico("run")} Рух</h4>
              <p>${k("W")}${k("A")}${k("S")}${k("D")} або стрілки — ходити</p><p>${k("Shift")} — бігти</p>
              <p class="touch-only">Телефон: ведіть пальцем у лівій частині екрана, далі від центру — біг</p></div>
            <div class="help-card"><h4>${ico("hand")} Дії</h4>
              <p>${k("E")} — двері, крамниці, робота, сісти</p><p>${k("F")} або ${k("Shift")}+клік — сніжка</p>
              <p class="touch-only">Телефон: велика кнопка праворуч (долоня)</p></div>
            <div class="help-card"><h4>${ico("chat")} Спілкування</h4>
              <p>${k("Enter")} — чат</p><p><b>/me текст</b> — RP-дія</p></div>
            <div class="help-card"><h4>${ico("bag")} Вікна</h4>
              <p>${k("I")} рюкзак · ${k("K")} гаманець · ${k("Q")} емоції</p><p>${k("M")} карта · ${k("B")} облаштувати будинок</p><p>${k("Esc")} — закрити</p></div>
          </div>
          <hr>
          <p>${ico("coin")} <b>Заробіток на кожній карті:</b> зміна бариста в будь-якому кафе, прибирання снігу (тримати E біля замету), кола на ковзанці чи замерзлому озері, риболовля в лунках, доставка посилок (поштова скринька чи пошта), походи в ліс і гори (Northland, Aurora), спуски на лижах (Aurora), годування оленів (Northland).</p>
          <p>${ico("hand")} <b>Подарунки:</b> у рюкзаку виберіть предмет → «Подарувати», у гаманці — «Передати сніжинки». Гравець має стояти поруч.</p>
          <p>${ico("house")} <b>Будинки:</b> підійдіть до вільного будинку й натисніть E. Усередині — «Облаштувати». Коли ви виходите з гри, будинок звільняється, а ваша обстановка переїде в наступний.</p>
          <p>${ico("moon")} <b>Сон:</b> увечері, із заходом сонця (з 16:30), або вночі ляжте в ліжко (своє чи в гостях, E). Якщо спить більшість гравців карти, ніч минає і для всіх настає ранок 07:00.</p>
          <p>${ico("map")} <b>Потяг:</b> на вокзалі Amela й Northland потяг приходить кожні 2 хвилини й стоїть хвилину. Зайдіть у вагон (E біля дверей), сядьте в крісло, попросіть чаю в провідниці — за ~2,5 хв ви на іншій карті. Розклад — біля дверей вокзалу.</p>
          <p>${ico("star")} <b>Зимовий карнавал:</b> окрема карта: карусель, велике колесо огляду (сідайте в кабінку — вигляд через плече на карнавал і гори, E перемикає вигляд), крижана гірка зі сходами й льодяною доріжкою, концертна сцена з LED-екраном і прожекторами, тир, ковзанка, траса для лиж і санок з підйомником, сувенірна крамниця «Карнавал», феєрверки ввечері. Щодня взимку (1 грудня — кінець лютого, новий день — опівночі за Києвом) ведуча Соломія біля воріт дає квест дня: зібрати льодяники, запалити ліхтарики, скотитися з гірки, влучити в мішені, покататися на каруселі, станцювати на сцені чи знайти подарунки ельфів. Нагорода — +100 ❄ і +25 P/C у банку Planetar (вхід — кнопка «Увійти в банк Planetar» праворуч угорі).</p>
          <p>${ico("star")} <b>Хокей:</b> на ковзанці карнавалу — ворота, табло й стійка з ключками біля входу на лід. Візьміть ключку й оберіть команду (червоні чи сині), підведіть лезо до шайби — вона «прилипне»; F / E (на телефоні — «Удар») — кидок, Shift+клік — кидок мишкою. Відбирайте шайбу в суперників. Матч до 5 голів, рахунок спільний для всіх на карті. За гол +5 ❄, за перемогу команди +10 ❄.</p>
          <p>${ico("snowball")} <b>Лавина:</b> іноді лунає сирена й штормове попередження — за 45 с починається сильний буран, а посеред нього з гір сходить лавина. Сховайтеся в будь-якому приміщенні (кафе, крамниця, вокзал, будинок, вагон). Кого лавина застане надворі — засипле снігом, рятувальники відкопають і відведуть в укриття (−10 ❄).</p>
          <p>${ico("paw")} <b>Улюбленці:</b> хаскі — у розпліднику Northland, лисиця — у парку «Зоряний» в Aurora (уміє «мишкувати»: пірнає носом у сніг), вівчарка — у парку на заході Amela (уміє «охороняти»: оббігає вас колом). Можна мати до трьох улюбленців — по одному кожного виду (двох однакових не можна). У притулку Northland оберіть, хто чекає там, а хто йде з вами. У меню гри улюбленця можна відпустити на волю.</p>
          <p>${ico("sitdown")} <b>Сісти:</b> емоція «Сісти» в колесі (Q) — персонаж сідає просто на землю обличчям туди, куди дивиться. Встати — E або рух.</p>
          <p>${ico("house")} <b>Сусіди:</b> сусід теж може облаштовувати спільний будинок (B): ставити свої меблі й переставляти будь-які. Прибрати чи продати меблі може лише господар.</p>
          <p>${ico("smile")} <b>Гардероб:</b> вік персонажа (дитина, підліток, дорослий) — у «Зовнішності», а у вкладці «Наряди» можна зберегти до трьох образів і перевдягатися одним натиском.</p>
          <div class="perf-row"><b>${ico("star")} Графіка:</b> <span class="perf-btns"></span></div>
        </div>`;
      // економний режим: 30 кадрів/с і менша роздільність — телефон менше гріється й довше тримає заряд
      const g = this.game, box = b.querySelector(".perf-btns");
      if (g && box) {
        const draw = () => {
          box.innerHTML = "";
          for (const [m, t, hint] of [["eco", "Економна", "30 кадрів/с — менше навантаження й заряду"], ["smooth", "Плавна", "60 кадрів/с — плавніше, але гріє телефон"]]) {
            const bt = el("button", "btn small" + ((g.eco ? "eco" : "smooth") === m ? " green" : ""), t);
            bt.title = hint;
            bt.onclick = () => { g.setPerf(m); draw(); this.toast(m === "eco" ? "Економна графіка: 30 кадрів/с" : "Плавна графіка: 60 кадрів/с"); };
            box.appendChild(bt);
          }
          box.appendChild(el("span", "hint", g.eco ? "менше навантаження на телефон" : "плавніше, але більше навантаження"));
        };
        draw();
      }
    }, { icon: "help", cls: "help-modal" });
  }

  // ---------- гаманець ----------
  openWallet() {
    const p = this.profile, g = this.game;
    this.openModal("Гаманець", (b) => {
      const pile = Math.min(28, Math.max(1, Math.ceil(Math.sqrt(p.coins) * 1.6)));
      const coins = [];
      for (let i = 0; i < pile; i++) {
        const x = 6 + (hh(i, 3) % 80), y = 18 + Math.floor(i / 6) * 7 + (hh(i, 9) % 5);
        coins.push(`<img class="pc" src="${iconUrl("coin")}" style="left:${x}%;bottom:${y}px;transform:rotate(${(hh(i, 5) % 30) - 15}deg)" alt="">`);
      }
      const hist = (p.history || []).slice(-9).reverse();
      const since = p.since ? new Date(p.since).toLocaleDateString("uk-UA") : "—";
      b.innerHTML = `
        <div class="wallet-open">
          <div class="w-half w-left">
            <div class="slot-row"><span class="slot-tab"></span><span class="slot-tab"></span></div>
            <div class="id-card">
              <div class="id-head">КАРТКА МЕШКАНЦЯ</div>
              <div class="id-body">
                <img class="id-photo" src="${portrait(p.look)}" alt="">
                <div class="id-info">
                  <b>${escapeHtml(p.name || "Мандрівник")}</b>
                  <span>${gw("Мешканець", "Мешканка", p.look)} ${g ? escapeHtml(MAP_INFO[g.mapId].name) : ""}</span>
                  <span>Будинок: ${g?.myHouse ? "№" + g.myHouse.slice(1) : "поки немає"}</span>
                  <span>З нами з ${since}</span>
                </div>
              </div>
              <div class="id-code"><span>Код гравця</span><b>${formatCode(p.code)}</b><button class="btn tiny" id="copy-code">Скопіювати</button></div>
            </div>
            <div class="club-card"><span>${ico("star")} Клубна картка «Сніжинка»</span><small>Кіл на ковзанці: ${p.stats.laps} · Горнят: ${p.stats.cups}</small></div>
          </div>
          <div class="w-fold"></div>
          <div class="w-half w-right">
            <div class="coin-pocket">
              <div class="pile">${coins.join("")}</div>
              <div class="sum">${coinHtml(p.coins, "big")}<small>сніжинок</small></div>
            </div>
            <div class="receipt">
              <div class="r-head">ЧЕК · ОСТАННІ ОПЕРАЦІЇ</div>
              ${hist.length ? hist.map((h) => `<div class="r-line ${h.n > 0 ? "plus" : "minus"}"><span>${escapeHtml(h.note)}</span><b>${h.n > 0 ? "+" : ""}${h.n}</b></div>`).join("") : `<div class="r-line"><span>Поки порожньо — попрацюйте!</span></div>`}
              <div class="r-total"><span>Зароблено</span><b>+${p.earned || 0}</b></div>
              <div class="r-total"><span>Витрачено</span><b>-${p.spent || 0}</b></div>
            </div>
          </div>
        </div>
        ${g ? `<div class="row-btns give-row"><button class="btn green" id="give-coins">${ico("hand")}<span>Передати сніжинки гравцю</span></button></div>` : ""}
        <div class="cloud-line"><span class="cloud-st"></span><span>Прогрес зберігається на цьому пристрої та в хмарі. На іншому пристрої відкрийте меню → «Відновити за кодом».</span></div>`;
      const st = b.querySelector(".cloud-st");
      const upd = () => { st.className = "cloud-st " + cloud.status; st.textContent = { saved: "Збережено в хмарі", saving: "Зберігаємо...", offline: "Хмара недоступна — збережено на пристрої", idle: "Збережено на пристрої" }[cloud.status] || ""; };
      upd();
      cloud.listeners.add(upd);
      const gc = b.querySelector("#give-coins");
      if (gc) gc.onclick = () => this.openGive({ k: "coin", name: "сніжинки", max: p.coins });
      b.querySelector("#copy-code").onclick = () => {
        const txt = formatCode(p.code);
        (navigator.clipboard?.writeText(txt) || Promise.reject()).then(() => this.toast("Код скопійовано: " + txt), () => this.toast("Ваш код: " + txt));
      };
      flushProfile(p);
    }, { icon: "wallet", cls: "wallet-modal", onClose: () => cloud.listeners.clear(), bare: true, onKey: (k) => { if (k === "k" || k === "л") { this.closeModal(); return true; } return false; } });
  }

  // ---------- рюкзак ----------
  openBag() {
    const g = this.game, p = this.profile;
    let pocket = this._pocket || "food", sel = null;
    this.openModal("Рюкзак", (b) => {
      b.innerHTML = "";
      const bag = el("div", "bag");
      bag.innerHTML = `<div class="bag-flap"><div class="strap l"></div><div class="strap r"></div><div class="buckle"></div></div>`;
      const body = el("div", "bag-body");
      const tabs = el("div", "pocket-tabs");
      const pockets = [["food", "Їжа й напої"], ["gear", "Речі"], ["catch", "Улов"], ["furn", "Меблі"], ["clothes", "Гардероб"]];
      for (const [k, n] of pockets) {
        const t = el("button", "ptab" + (pocket === k ? " on" : ""), n);
        t.onclick = () => { pocket = this._pocket = k; sel = null; this.modal.refresh(); };
        tabs.appendChild(t);
      }
      body.appendChild(tabs);
      let entries = [];
      if (pocket === "food") entries = Object.entries(p.inv).filter(([id, n]) => n > 0 && ITEMS[id]?.food).map(([id, n]) => ({ id, n, img: iconImg(id), name: ITEMS[id].name, desc: ITEMS[id].desc, use: true }));
      if (pocket === "catch") entries = Object.entries(p.inv).filter(([id, n]) => n > 0 && ITEMS[id] && !ITEMS[id].food && !ITEMS[id].gear).map(([id, n]) => ({ id, n, img: iconImg(id), name: ITEMS[id].name, desc: `${ITEMS[id].desc}. Ціна: ${ITEMS[id].sell} за штуку` }));
      if (pocket === "gear") entries = GEAR.filter((id) => p.inv[id] > 0).map((id) => ({ id, n: p.inv[id], img: iconImg(id), name: ITEMS[id].name, desc: ITEMS[id].desc, gear: ITEMS[id].gear }));
      if (pocket === "furn") entries = Object.entries(p.furn).filter(([id, n]) => n > 0 && FURN[id]).map(([id, n]) => ({ id, n, img: furnImg(id), name: FURN[id].name, desc: "Ставиться у своєму будинку: «Облаштувати» (B)" }));
      if (pocket === "clothes") {
        body.appendChild(el("div", "hint", "Змініть образ — зміни одразу побачать усі гравці."));
        const box = el("div", "editor in-bag");
        body.appendChild(box);
        new CharEditor(box, p, () => this.lookChanged());
        bag.appendChild(body);
        b.appendChild(bag);
        return;
      }
      const slots = el("div", "slots");
      const N = Math.max(12, Math.ceil(entries.length / 6) * 6);
      for (let i = 0; i < N; i++) {
        const it = entries[i];
        const s = el("button", "slot" + (it ? "" : " empty") + (it && sel === it.id ? " sel" : ""), it ? `${it.img}<i>${it.n}</i>` : "");
        if (it) s.onclick = () => { sel = sel === it.id ? null : it.id; this.modal.refresh(); };
        slots.appendChild(s);
      }
      body.appendChild(slots);
      const it = entries.find((e) => e.id === sel);
      const det = el("div", "bag-detail");
      if (it) {
        det.innerHTML = `<div class="big">${it.img}</div><div class="txt"><b>${escapeHtml(it.name)} ×${it.n}</b><span>${escapeHtml(it.desc)}</span></div>`;
        if (it.use) {
          const use = el("button", "btn green", "Випити / з'їсти");
          use.onclick = () => { g.useItem(it.id); if (!(p.inv[it.id] > 0)) sel = null; this.modal.refresh(); };
          det.appendChild(use);
        }
        if (it.gear && it.gear !== "passive" && g) {
          const lbl = it.gear === "hold" ? (g.player.held === it.id ? "Сховати" : "Взяти в руки") : it.gear === "spark" ? "Запалити" : "Зробити фото";
          const use = el("button", "btn green", lbl);
          use.onclick = () => { if (it.gear === "photo") this.closeModal(); g.useGear(it.id); if (this.modal) { if (!(p.inv[it.id] > 0)) sel = null; this.modal.refresh(); } };
          det.appendChild(use);
        }
        if (pocket === "furn" && g) {
          const sell = el("button", "btn red", `Продати ${coinHtml(g.sellPrice(it.id))}`);
          sell.onclick = () => { g.sellFromBag(it.id); if (!(p.furn[it.id] > 0)) sel = null; this.modal.refresh(); };
          det.appendChild(sell);
        }
        if (g) {
          const give = el("button", "btn", `${ico("hand")}<span>Подарувати</span>`);
          give.onclick = () => this.openGive({ k: pocket === "furn" ? "furn" : "inv", id: it.id, name: it.name, max: it.n, img: it.img });
          det.appendChild(give);
        }
      } else det.innerHTML = `<div class="txt"><span>${entries.length ? "Оберіть предмет у кишеньці." : pocket === "food" ? "Порожньо. Зазирніть у кафе!" : pocket === "gear" ? "Речей поки немає — купіть у крамниці (ліхтарик, гітара, кулька...)" : pocket === "catch" ? "Улову немає — порибальте у Northland." : "Усі меблі розставлено або їх немає. Купіть у крамниці."}</span></div>`;
      body.appendChild(det);
      bag.appendChild(body);
      const s = p.stats;
      bag.appendChild(el("div", "bag-pocket", `<span>${ico("star")} Кіл: ${s.laps}</span><span>Риби: ${s.fish}</span><span>Посилок: ${s.deliveries}</span><span>Горнят: ${s.cups}</span><span>Заметів: ${s.shoveled}</span>`));
      b.appendChild(bag);
    }, { icon: "bag", cls: "bag-modal", bare: true, onKey: (k) => { if (k === "i" || k === "ш") { this.closeModal(); return true; } return false; } });
  }

  openInventory() { this.openBag(); }

  // подарувати предмет або сніжинки гравцю поруч
  openGive(gift) {
    const g = this.game;
    if (!g) return;
    let to = null, n = gift.k === "coin" ? Math.min(10, gift.max) : 1;
    this.openModal(gift.k === "coin" ? "Передати сніжинки" : "Подарувати", (b) => {
      const near = g.nearbyPlayers();
      b.innerHTML = "";
      if (!g.net?.online || !near.length) {
        b.appendChild(el("p", "", g.net?.online ? "Поруч нікого немає. Підійдіть до гравця, якому хочете щось передати, і спробуйте знову." : "Дарувати можна тільки в мережевій грі."));
        return;
      }
      if (!to || !near.some((r) => r.id === to)) to = near[0].id;
      b.appendChild(el("div", "give-what", `${gift.k === "coin" ? ico("coin") : gift.img || ""}<b>${escapeHtml(gift.name)}</b><span class="hint">у вас: ${gift.max}</span>`));
      b.appendChild(el("h4", "", "Кому"));
      const list = el("div", "give-list");
      for (const r of near) {
        const btn = el("button", "btn" + (r.id === to ? " on" : ""), `<img class="pi" src="${portraitUrl(r.look)}" alt=""><span>${escapeHtml(r.name)}</span>`);
        btn.onclick = () => { to = r.id; this.modal.refresh(); };
        list.appendChild(btn);
      }
      b.appendChild(list);
      if (gift.max > 1) {
        b.appendChild(el("h4", "", gift.k === "coin" ? "Скільки сніжинок" : "Скільки"));
        const row = el("div", "row-btns");
        const opts = gift.k === "coin" ? [1, 5, 10, 25, 50, 100] : [1, 2, 5, 10];
        for (const v of opts.filter((v) => v <= gift.max)) {
          const bt = el("button", "btn small" + (n === v ? " on" : ""), String(v));
          bt.onclick = () => { n = v; this.modal.refresh(); };
          row.appendChild(bt);
        }
        const inp = el("input");
        inp.type = "number"; inp.min = 1; inp.max = gift.max; inp.value = n; inp.style.maxWidth = "90px";
        inp.addEventListener("keydown", (e) => e.stopPropagation());
        inp.oninput = () => { n = Math.max(1, Math.min(gift.max, Math.floor(+inp.value || 1))); };
        row.appendChild(inp);
        b.appendChild(row);
      }
      const go = el("button", "btn green wide", `${ico("hand")}<span>Передати з рук у руки</span>`);
      go.onclick = () => {
        const name = g.remotes.get(to)?.name || "";
        if (g.giveTo(to, { k: gift.k, id: gift.id, n })) { this.closeModal(); this.toast(`Ви передали ${gift.k === "coin" ? n + " сніжинок" : gift.name + (n > 1 ? " ×" + n : "")} — ${name}`); }
      };
      b.appendChild(go);
    }, { icon: "hand", cls: "small-modal" });
  }

  // ігри з улюбленцем
  openPetMenu(pt, onPick, sitting = false) {
    if (!pt) return;
    const kind = petKind(pt.kind);
    // «Сидіти!» ↔ «Встати!»: поки улюбленець сидить, активні ігри недоступні
    const acts = [["pet", "heart", "Погладити"], ["fetch", "snowball", "Кинути паличку"], sitting ? ["stand", "run", "Встати!"] : ["sit", "star", "Сидіти!"], ["spin", "smile", "Покрутитися"], ["jump", "run", "Стрибнути"], ["treat", "coin", "Ласощі"]];
    // унікальна дія кожного улюбленця
    if (kind === "fox") acts.push(["pounce", "paw", "Мишкувати"]);
    if (kind === "shepherd") acts.push(["guard", "shield", "Охороняти"]);
    const busy = ["fetch", "spin", "jump", "pounce", "guard"];
    this.openModal(`Грати з ${pt.name}`, (b) => {
      b.innerHTML = "";
      const grid = el("div", "pet-grid");
      for (const [a, icon, label] of acts) {
        const bt = el("button", "btn pet-btn" + (a === "stand" ? " green" : ""), `${ico(icon)}<span>${label}</span>`);
        if (sitting && busy.includes(a)) bt.disabled = true;
        bt.onclick = () => { this.closeModal(); onPick(a); };
        grid.appendChild(bt);
      }
      if (kind !== "husky") { const u = grid.lastChild; u.classList.add("pet-unique"); }
      b.appendChild(grid);
      const uniq = kind === "fox" ? "«Мишкувати» — лисиця підстрибує й пірнає носом у сніг, як на полюванні. " : kind === "shepherd" ? "«Охороняти» — вівчарка оббігає вас колом і гавкає на всіх чужих. " : "";
      b.appendChild(el("div", "hint", sitting ? `${escapeHtml(pt.name)} сидить і чекає. Скажіть «Встати!», щоб знову гратися й гуляти разом.` : uniq + "«Сидіти!» — сидітиме на місці, доки ви не скажете «Встати!». Ласощі — пряник, булочка, круасан чи пончик з кафе."));
      const rel = el("button", "btn small red pet-release", "Відпустити на волю");
      rel.onclick = () => this.confirm(`Відпустити ${pt.name} на волю? Потім ${PET_KINDS[kind].acc} можна буде приручити знову.`).then((ok) => { if (ok) { this.closeModal(); onPick("release"); } });
      b.appendChild(rel);
    }, { icon: "paw", cls: "small-modal" });
  }

  // притулок Northland: обрати, хто чекає тут, а хто йде з вами
  openShelter(getList, onToggle) {
    const render = (b) => {
      b.innerHTML = "<p>Улюбленці в притулку чекатимуть вас тут. Заберіть будь-кого будь-коли.</p>";
      const list = el("div", "shelter-list");
      for (const pt of getList()) {
        const here = pt.at === "shelter";
        const row = el("div", "shelter-row");
        const pic = el("img", "shelter-pic");
        pic.alt = "";
        petPic(pic, pt.kind, 3);
        const txt = el("div", "shelter-txt", `<b>${escapeHtml(pt.name)}</b><span>${PET_KINDS[petKind(pt.kind)].name} · ${here ? "у притулку" : "з вами"}</span>`);
        const bt = el("button", "btn small" + (here ? " green" : ""), here ? "Забрати" : "Залишити");
        bt.onclick = () => { onToggle(pt.kind); render(b); };
        row.append(pic, txt, bt);
        list.appendChild(row);
      }
      b.appendChild(list);
    };
    this.openModal("Притулок для улюбленців", render, { icon: "paw", cls: "small-modal" });
  }

  // хокей: вибір команди
  openHockey(g) {
    this.openModal("Хокей на ковзанці", (b) => {
      const H = g.hockey();
      const n = { r: 0, b: 0 };
      for (const r of g.remotes.values()) if (r.hk === "r" || r.hk === "b") n[r.hk]++;
      b.innerHTML = "";
      b.appendChild(el("div", "hk-score", `<span class="r">Червоні <b>${H.r}</b></span><i>:</i><span class="b"><b>${H.b}</b> Сині</span>`));
      b.appendChild(el("div", "hint", "Підведіть лезо ключки до шайби — вона «прилипне». F або E (на телефоні — кнопка «Удар») — кидок у бік, куди дивитеся чи рухаєтеся; мишкою — Shift+клік. Відбирайте шайбу в суперників, підїхавши ключкою. Червоні захищають ліві ворота й атакують праві. Матч — до 5 голів. За гол +5 ❄, за перемогу команди +10 ❄."));
      const row = el("div", "row-btns hk-teams");
      for (const [t, name] of [["r", "Грати за червоних"], ["b", "Грати за синіх"]]) {
        const btn = el("button", `btn hk-${t}`, `${name} <small>(${n[t]} грає)</small>`);
        btn.onclick = () => { this.closeModal(); g.joinHockey(t); };
        row.appendChild(btn);
      }
      b.appendChild(row);
    }, { icon: "star", cls: "small-modal" });
  }

  // квест дня на зимовому карнавалі: опис, прогрес, нагорода (+сніжинки, +P/C у банку Planetar)
  openCarnival(g) {
    const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
    this.openModal("Квест дня", (b) => {
      const c = g.carnivalState();
      b.innerHTML = "";
      if (!c.winter) {
        b.appendChild(el("div", "carn-card", `<p><b>Карнавал відпочиває до зими.</b></p><p>Щоденні квести — з 1 грудня до кінця лютого: щодня новий, за кожен +100 сніжинок і +25 P/C у банку Planetar.</p>`));
        return;
      }
      const done = c.prog >= c.n, pct = Math.round((Math.min(c.prog, c.n) / c.n) * 100);
      b.appendChild(el("div", "carn-date", `${c.today.day} ${MONTHS[c.today.month - 1]} · зимовий карнавал`));
      const card = el("div", "carn-card");
      card.innerHTML = `<div class="carn-title">${ico("star")}<b>${escapeHtml(c.def.title)}</b></div>
        <p>${escapeHtml(c.def.text(c.n))}</p>
        <div class="carn-bar"><i style="width:${pct}%"></i><span>${Math.floor(c.prog)} / ${c.n} ${escapeHtml(c.def.unit)}</span></div>
        <div class="carn-reward"><div class="rw">${ico("coin")}<b>+100 сніжинок</b></div><div class="rw rpc"><i class="pcoin">P</i><b>+25 P/C</b><em>банк Planetar</em></div></div>`;
      b.appendChild(card);
      const row = el("div", "row-btns carn-btns");
      const user = bankUser();
      if (done && (!c.coins || !c.bank)) {
        const claim = el("button", "btn green", !c.coins ? "Отримати нагороду" : "Отримати 25 P/C");
        claim.onclick = async () => { claim.disabled = true; await g.claimCarnival(); if (this.modal) this.modal.refresh(); };
        row.appendChild(claim);
      } else if (done) {
        row.appendChild(el("div", "hint", "Нагороду отримано! Новий квест — завтра, щойно настане північ за Києвом."));
      } else {
        const ok = el("button", "btn", "Уже виконую!");
        ok.onclick = () => this.closeModal();
        row.appendChild(ok);
      }
      if (bank() && !user) {
        const lg = el("button", "btn small", "Увійти в банк Planetar");
        lg.onclick = () => { this.closeModal(); bank().requireLogin().then(() => this.openCarnival(g)); };
        row.appendChild(lg);
      }
      b.appendChild(row);
      b.appendChild(el("div", "hint", user ? `Банк Planetar: ${escapeHtml(user.username)} · ${user.balance} P/C` : bank() ? "P/C нараховуються на ваш акаунт Planetar — увійдіть, щоб отримати їх (сніжинки дістанутся й без входу)." : "Банк Planetar зараз недоступний — сніжинки отримаєте, а P/C можна буде забрати пізніше."));
    }, { icon: "star", cls: "small-modal" });
  }

  // хтось стукає у ваш будинок
  showKnock(m, answer) {
    let box = $("#requests");
    if (!box) { box = el("div", "requests"); box.id = "requests"; document.body.appendChild(box); }
    const card = el("div", "req panel", `${ico("house")}<div class="req-txt"><b>${escapeHtml(m.name)}</b> стукає у ваш будинок №${escapeHtml(m.house.slice(1))}</div>`);
    const row = el("div", "req-btns");
    const done = (role) => { clearTimeout(timer); card.remove(); answer(role); };
    const a = el("button", "btn small green", "Впустити в гості"); a.onclick = () => done("guest");
    const mte = el("button", "btn small", "Зробити сусідом"); mte.onclick = () => done("mate");
    const no = el("button", "btn small red", "Ні"); no.onclick = () => done("deny");
    row.append(a, mte, no);
    card.appendChild(row);
    box.appendChild(card);
    const timer = setTimeout(() => done("deny"), 30000);
  }

  openTame(onName, kind = "husky") {
    const names = kind === "fox" ? ["Руда", "Лиска", "Іскра", "Мандаринка", "Хитрунка", "Вогник", "Лисичка", "Рижик"]
      : kind === "shepherd" ? ["Рекс", "Джек", "Альма", "Барон", "Грета", "Лорд", "Дружок", "Найда"]
      : ["Сніжок", "Бублик", "Аляска", "Буран", "Хмаринка", "Північ", "Ласка", "Вовчик"];
    const title = kind === "fox" ? "Приручити лисицю" : kind === "shepherd" ? "Приручити вівчарку" : "Приручити хаскі";
    const text = kind === "fox" ? "Руда лисиця з цікавістю нюхає вашу руку. Дайте їй ім'я — і вона ходитиме за вами на всіх картах. Уміє «мишкувати»: стрибає й пірнає в сніг."
      : kind === "shepherd" ? "Вівчарка сідає поруч і дивиться відданими очима. Дайте їй ім'я — і вона ходитиме за вами на всіх картах. Уміє «охороняти»: оббігає вас колом."
      : "Хаскі довірливо дивиться на вас. Дайте йому ім'я — і він ходитиме за вами на всіх картах.";
    this.openModal(title, (b) => {
      b.innerHTML = `<div class="tame"><img class="tame-pic" src="${iconUrl(kind === "husky" ? "smile" : "paw")}" alt=""><p>${text} Залишити улюбленця можна в притулку Northland і забрати будь-коли. Можна мати до трьох улюбленців — по одному кожного виду.</p></div>`;
      const row = el("div", "name-row");
      const inp = el("input");
      inp.maxLength = 14;
      inp.value = names[Math.floor(Math.random() * names.length)];
      const ok = el("button", "btn green", "Приручити");
      row.append(inp, ok);
      b.appendChild(row);
      const sug = el("div", "row-btns");
      for (const n of names) { const t = el("button", "btn small", n); t.onclick = () => (inp.value = n); sug.appendChild(t); }
      b.appendChild(sug);
      inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") ok.click(); });
      ok.onclick = () => { const v = inp.value.replace(/[<>]/g, "").trim() || "Сніжок"; this.closeModal(); onName(v); };
      petPic(b.querySelector(".tame-pic"), kind, 4);
    }, { icon: "smile", cls: "small-modal" });
  }

  // відновлення прогресу за кодом (з іншого пристрою чи браузера)
  openRestore(onDone) {
    const p = this.profile;
    this.openModal("Відновити прогрес", (b) => {
      b.innerHTML = `<p>Введіть код гравця з кошелька на іншому пристрої. Поточний прогрес на цьому пристрої буде замінено.</p>
        <p class="hint">Ваш поточний код: <b>${formatCode(p.code)}</b></p>`;
      const row = el("div", "name-row");
      const inp = el("input");
      inp.placeholder = "XXXX-XXXX-XXXX";
      inp.maxLength = 16;
      inp.autocapitalize = "characters";
      const go = el("button", "btn green", "Відновити");
      row.append(inp, go);
      b.appendChild(row);
      const msg = el("p", "hint");
      b.appendChild(msg);
      inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") go.click(); });
      go.onclick = async () => {
        const code = parseCode(inp.value);
        if (!code) { msg.textContent = "Код має складатися з 12 літер і цифр."; return; }
        go.disabled = true; msg.textContent = "Шукаємо...";
        try {
          const data = await fetchCloudProfile(code);
          if (!data) { msg.textContent = "Такого коду не знайдено."; go.disabled = false; return; }
          const np = normalizeProfile({ ...data, code });
          for (const k of Object.keys(p)) delete p[k];
          Object.assign(p, np);
          saveProfile(p);
          this.closeModal();
          this.toast(`Прогрес відновлено: ${p.name || "Мандрівник"}, ${p.coins} сніжинок`);
          onDone?.();
        } catch {
          msg.textContent = "Сервер недоступний, спробуйте пізніше."; go.disabled = false;
        }
      };
      setTimeout(() => inp.focus(), 50);
    }, { icon: "wallet", cls: "small-modal" });
  }
  openWardrobe() { this._pocket = "clothes"; this.openBag(); }

  lookChanged() {
    const g = this.game;
    if (g?.net?.online) {
      clearTimeout(this._lookT);
      this._lookT = setTimeout(() => g.net.send({ t: "look", look: this.profile.look, name: this.profile.name || "Мандрівник" }), 300);
    }
  }

  // ---------- карта ----------
  // карта залізниці на вокзалі: селища, колія потяга, монорейка Aurora, «ви тут»
  openRouteMap() {
    const g = this.game;
    if (!g) return;
    const W = 320, H = 190;
    const [c, x] = makeCanvas(W, H);
    const p = (X, Y, w, h, col) => { x.fillStyle = col; x.fillRect(Math.round(X), Math.round(Y), w, h); };
    // папір
    p(0, 0, W, H, "#e9d9b0"); p(0, 0, W, 2, "#c9b27e"); p(0, H - 2, W, 2, "#c9b27e");
    for (let i = 0; i < 140; i++) p(hash2(i, 1, 3) * W, hash2(i, 2, 3) * H, 1, 1, "#d6c290");
    // гори на сході й ліси
    for (let i = 0; i < 9; i++) { const mx = 205 + i * 12, my = 120 - (i % 3) * 8; for (let k = 0; k < 10; k++) p(mx - k, my + k, k * 2 + 1, 1, k < 3 ? "#ffffff" : "#9a8a70"); }
    for (let i = 0; i < 70; i++) { const tx = hash2(i, 5, 9) * W, ty = hash2(i, 6, 9) * H; if (Math.abs(ty - (130 - tx * 0.35)) < 14) continue; p(tx, ty, 1, 3, "#5a7a50"); p(tx - 1, ty + 1, 3, 1, "#6a8a5a"); }
    // озеро біля Northland
    for (let k = 0; k < 8; k++) p(250 - k * 2, 40 + k, 20 + k * 3, 1, "#9ec4d6");
    // колія Amela — Northland (шпали)
    const A = { x: 52, y: 138 }, N = { x: 250, y: 58 };
    x.strokeStyle = "#3a2a1a"; x.lineWidth = 3; x.beginPath(); x.moveTo(A.x, A.y); x.bezierCurveTo(120, 140, 170, 70, N.x, N.y); x.stroke();
    x.strokeStyle = "#f2ead8"; x.lineWidth = 1; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(A.x, A.y); x.bezierCurveTo(120, 140, 170, 70, N.x, N.y); x.stroke(); x.setLineDash([]);
    // монорейка Aurora
    const AU = { x: 232, y: 128 };
    x.strokeStyle = "#3d7fd9"; x.lineWidth = 2; x.beginPath(); x.moveTo(AU.x, AU.y); x.lineTo(AU.x + 40, AU.y - 30); x.stroke();
    // потяг на карті (рухається за розкладом)
    const st = g.railNow ? g.railNow() : null;
    // станції
    const town = (pt, name, here) => {
      p(pt.x - 5, pt.y - 5, 10, 10, "#3a2a1a"); p(pt.x - 4, pt.y - 4, 8, 8, here ? "#d63c3c" : "#f0c544");
      x.font = "8px Arcade, monospace"; x.fillStyle = "#3a2a1a"; x.textAlign = "center"; x.fillText(name, pt.x, pt.y + 16);
      if (here) { x.fillStyle = "#d63c3c"; x.fillText("ВИ ТУТ", pt.x, pt.y - 9); }
    };
    town(A, "Amela", g.mapId === "amela"); town(N, "Northland", g.mapId === "winterfell"); town(AU, "Aurora", g.mapId === "aurora");
    x.font = "8px Arcade, monospace"; x.fillStyle = "#5a4630"; x.textAlign = "left";
    x.fillText("ЗАЛІЗНИЦЯ «СНІЖНИЙ ЕКСПРЕС»", 8, 14);
    x.fillStyle = "#3a2a1a"; x.fillText("— потяг Amela – Northland, ~2,5 хв", 8, H - 22);
    x.fillStyle = "#3d7fd9"; x.fillText("— монорейка в горах Aurora", 8, H - 10);
    if (st) { const u = st.u; const bx = (1 - u) ** 3 * A.x + 3 * (1 - u) ** 2 * u * 120 + 3 * (1 - u) * u * u * 170 + u ** 3 * N.x, by = (1 - u) ** 3 * A.y + 3 * (1 - u) ** 2 * u * 140 + 3 * (1 - u) * u * u * 70 + u ** 3 * N.y; p(bx - 3, by - 2, 7, 5, "#1f3a7a"); p(bx - 3, by, 7, 1, "#f0c544"); }
    const url = c.toDataURL();
    this.openModal("Карта залізниці", (b) => {
      b.innerHTML = `<div class="route-map"><img src="${url}" alt="Карта залізниці"></div><div class="hint">Потяг ходить кожні 2 хвилини з перону біля вокзалу. Квиток безкоштовний — просто заходьте у вагон.</div>`;
    }, { icon: "map", cls: "map-modal" });
  }

  openMap() {
    const g = this.game;
    if (!g) return;
    const map = g.outdoor, pm = g.paperMap, s = pm.width / map.w;
    const vw = Math.min(innerWidth * 0.92, 1100) - 40, vh = innerHeight * 0.78 - 110;
    const k = Math.max(2, Math.min(4, Math.floor(Math.min(vw / pm.width, vh / pm.height) * 2) / 2));
    const W = pm.width * k, H = pm.height * k;
    const T2 = (x) => (x / TILE) * s * k;
    let markers = null;
    this.openModal("Карта", (b) => {
      // рваные края
      const pts = [];
      const jag = (i, n) => 1.2 + (hh(i, n) % 10) / 10;
      for (let i = 0; i <= 20; i++) pts.push(`${i * 5}% ${jag(i, 1)}%`);
      for (let i = 0; i <= 20; i++) pts.push(`${100 - jag(i, 2)}% ${i * 5}%`);
      for (let i = 20; i >= 0; i--) pts.push(`${i * 5}% ${100 - jag(i, 3)}%`);
      for (let i = 20; i >= 0; i--) pts.push(`${jag(i, 4)}% ${i * 5}%`);
      const labels = map.labels.map((l) => `<div class="pm-label" style="left:${T2(l.x + 8)}px;top:${T2(l.y) - 4}px">${escapeHtml(l.text)}</div>`).join("");
      const houses = map.houses.map((h) => {
        const own = g.houses.get(h.id);
        const mine = h.id === g.myHouse;
        const cls = mine ? "mine" : own ? "busy" : "free";
        const tip = mine ? "Ваш будинок" : own ? `Зайнятий: ${own.name}` : "Вільний";
        return `<div class="pm-house ${cls}" title="Будинок №${h.num} — ${escapeHtml(tip)}" style="left:${T2(h.door.tx * TILE + 8)}px;top:${T2(h.door.ty * TILE)}px">${mine ? ico("star") : h.num}</div>`;
      }).join("");
      b.innerHTML = `
        <div class="paper-map">
          <div class="pm-ribbon"><span>${escapeHtml(MAP_INFO[g.mapId].name)}</span>${MAP_INFO[g.mapId].sub ? `<small>${escapeHtml(MAP_INFO[g.mapId].sub)}</small>` : ""}</div>
          <div class="pm-sheet" style="clip-path:polygon(${pts.join(",")})">
            <div class="pm-scroll">
              <div class="pm-inner" style="width:${W}px;height:${H}px">
                <img class="pm-img" src="${pm.toDataURL()}" style="width:${W}px;height:${H}px" alt="">
                ${labels}${houses}
                <div class="pm-marks"></div>
              </div>
            </div>
            <div class="pm-folds"></div>
            <div class="pm-compass"><b>N</b><i></i></div>
          </div>
          <div class="pm-legend">
            <span><i class="lg house"></i>Будинок</span><span><i class="lg free"></i>Вільний</span><span><i class="lg cafe"></i>Кафе</span>
            <span><i class="lg shop"></i>Крамниця</span><span><i class="lg post"></i>Пошта</span><span><i class="lg furn"></i>Меблі</span><span><i class="lg ice"></i>Лід, вода</span>
            <span><i class="lg me"></i>Ви</span><span><i class="lg other"></i>Гравці</span>
          </div>
        </div>`;
      markers = b.querySelector(".pm-marks");
      const scroller = b.querySelector(".pm-scroll");
      requestAnimationFrame(() => {
        scroller.scrollLeft = T2(g.sceneId === "out" ? g.player.x : map.spawn.x) - scroller.clientWidth / 2;
        scroller.scrollTop = T2(g.sceneId === "out" ? g.player.y : map.spawn.y) - scroller.clientHeight / 2;
      });
    }, { icon: "map", cls: "map-modal", bare: true, onKey: (kk) => { if (kk === "m" || kk === "ь") { this.closeModal(); return true; } return false; } });
    const live = () => {
      if (!markers) return;
      let html = "";
      for (const r of g.remotes.values()) if (r.sc === "out") html += `<div class="pm-other" style="left:${T2(r.x)}px;top:${T2(r.y)}px"><span>${escapeHtml(r.name)}</span></div>`;
      if (g.jobs.parcel) html += `<div class="pm-goal" style="left:${T2(g.jobs.parcel.door.tx * TILE + 8)}px;top:${T2(g.jobs.parcel.door.ty * TILE)}px"></div>`;
      const meX = g.sceneId === "out" ? g.player.x : null;
      if (meX != null) html += `<div class="pm-me" style="left:${T2(g.player.x)}px;top:${T2(g.player.y)}px"><img src="${iconUrl("pin")}" alt=""><span>Ви тут</span></div>`;
      if (markers._h !== html) { markers._h = html; markers.innerHTML = html; }
    };
    this.modal.live = () => { if ((this._liveT = (this._liveT || 0) + 1) % 6 === 0) live(); };
    live();
  }

  // ---------- магазины ----------
  openShop(kind, placeName) {
    const g = this.game, p = this.profile;
    const buy = (price, note, fn) => {
      if (p.coins < price) { this.toast("Бракує сніжинок. Попрацюйте!"); sfx("error"); return; }
      addCoins(p, -price, note);
      sfx("buy");
      fn();
      this.modal?.refresh();
    };
    const head = () => el("div", "shop-head", `<span>Ваш гаманець:</span>${coinHtml(p.coins, "big")}`);
    if (kind === "cafe") {
      this.openModal(placeName || "Кафе", (b) => {
        b.innerHTML = "";
        b.appendChild(head());
        b.appendChild(el("div", "menu-title", "— МЕНЮ —"));
        b.appendChild(el("h4", "", "Напої"));
        const list = (ids) => {
        const grid = el("div", "grid shop-grid");
        for (const id of ids) {
          const it = ITEMS[id];
          const card = el("div", "card", `${iconImg(id)}<div><b>${escapeHtml(it.name)}</b><div class="hint">${escapeHtml(it.desc)}</div></div>`);
          const btns = el("div", "card-btns");
          const bb = el("button", "btn small green", coinHtml(it.price));
          bb.title = "Купити в рюкзак";
          bb.onclick = () => buy(it.price, it.name, () => { invAdd(p, id, 1); this.toast(`Куплено: ${it.name}. Лежить у рюкзаку`); });
          const now = el("button", "btn small", "Одразу");
          now.title = "Купити й одразу випити/з'їсти";
          now.onclick = () => buy(it.price, it.name, () => { invAdd(p, id, 1); g.useItem(id); });
          btns.append(bb, now);
          card.appendChild(btns);
          grid.appendChild(card);
        }
        b.appendChild(grid);
        };
        list(DRINKS);
        b.appendChild(el("h4", "", "Їжа та випічка"));
        list(FOODS);
        const fish = (p.inv.fish || 0), gold = (p.inv.goldfish || 0);
        if (fish || gold) {
          b.appendChild(el("h4", "", "Продати улов"));
          const row = el("div", "row-btns");
          if (fish) { const s = el("button", "btn", `Риба ×${fish} → ${coinHtml(fish * ITEMS.fish.sell)}`); s.onclick = () => { invAdd(p, "fish", -fish); g.earn(fish * ITEMS.fish.sell, "улов продано"); this.modal.refresh(); }; row.appendChild(s); }
          if (gold) { const s = el("button", "btn", `Золота ×${gold} → ${coinHtml(gold * ITEMS.goldfish.sell)}`); s.onclick = () => { invAdd(p, "goldfish", -gold); g.earn(gold * ITEMS.goldfish.sell, "золоту рибку продано"); this.modal.refresh(); }; row.appendChild(s); }
          b.appendChild(row);
        }
        b.appendChild(el("div", "hint", "Хочете підзаробити? Станьте до кавомашини за стійкою."));
      }, { icon: "coin", cls: "shop-modal" });
      return;
    }
    let tab = kind === "furniture" ? "furn" : (this._shopTab || "clothes");
    this.openModal(placeName || "Крамниця", (b) => {
      b.innerHTML = "";
      b.appendChild(head());
      const tabs = el("div", "tabs");
      const souv = g?.map?.souv;
      const tabsList = [["clothes", "Одяг"], ["gear", "Речі"], ["furn", "Меблі"]];
      if (souv) tabsList.push(["souv", "Сувеніри"]);
      if (tab === "souv" && !souv) tab = "clothes";
      for (const [k, n] of tabsList) {
        const t = el("button", "tab" + (tab === k ? " on" : ""), n);
        t.onclick = () => { tab = this._shopTab = k; this.modal.refresh(); };
        tabs.appendChild(t);
      }
      b.appendChild(tabs);
      const grid = el("div", "grid shop-grid");
      if (tab === "clothes") {
        const prem = [...HATS.filter((h) => h.price).map((h) => ({ ...h, key: "hat" })), ...COATS.filter((h) => h.price).map((h) => ({ ...h, key: "coat" })), ...GLASSES.filter((h) => h.price).map((h) => ({ ...h, key: "glasses" }))];
        for (const it of prem) {
          const owned = p.owned.includes(it.id);
          const look = { ...p.look, [it.key]: it.id };
          const card = el("div", "card", `<img class="icon" src="${portrait(look, 2)}"><div><b>${escapeHtml(it.name)}</b></div>`);
          if (!owned) {
            const bb = el("button", "btn small green", coinHtml(it.price));
            bb.onclick = () => buy(it.price, it.name, () => { p.owned.push(it.id); p.look[it.key] = it.id; saveProfile(p); this.lookChanged(); this.toast(`${it.name} — тепер ваше й уже вдягнене!`); });
            card.appendChild(bb);
          } else {
            const wear = el("button", "btn small", p.look[it.key] === it.id ? "Вдягнено" : "Вдягти");
            wear.onclick = () => { p.look[it.key] = it.id; saveProfile(p); this.lookChanged(); this.modal.refresh(); };
            card.appendChild(wear);
          }
          grid.appendChild(card);
        }
      } else if (tab === "gear") {
        for (const id of GEAR) {
          const it = ITEMS[id], n = p.inv[id] || 0, once = it.gear !== "spark";
          const card = el("div", "card", `${iconImg(id)}<div><b>${escapeHtml(it.name)}</b><div class="hint">${escapeHtml(it.desc)}</div></div>`);
          if (once && n > 0) card.appendChild(el("span", "owned-tag", "Є у вас"));
          else {
            const bb = el("button", "btn small green", coinHtml(it.price));
            bb.onclick = () => buy(it.price, it.name, () => { invAdd(p, id, 1); this.toast(`${it.name} — у рюкзаку (кишеня «Речі»)`); });
            card.appendChild(bb);
          }
          grid.appendChild(card);
        }
      } else if (tab === "souv") {
        b.appendChild(el("div", "hint souv-hint", `${SOUV_SETS[souv] || "Сувеніри"} — є лише в цій крамниці. Ставляться у вашому будинку (B).`));
        for (const [id, f] of Object.entries(FURN)) {
          if (f.souv !== souv) continue;
          const n = p.furn[id] || 0;
          const card = el("div", "card", `${furnImg(id)}<div><b>${escapeHtml(f.name)}</b><div class="hint">у рюкзаку: ${n}</div></div>`);
          const btns = el("div", "card-btns");
          const bb = el("button", "btn small green", coinHtml(f.price));
          bb.title = "Купити";
          bb.onclick = () => buy(f.price, f.name, () => { furnAdd(p, id, 1); this.toast(`${f.name} — у рюкзаку. Поставте у себе вдома (B)`); });
          btns.appendChild(bb);
          if (n > 0 && g) {
            const sl = el("button", "btn small red", `Продати ${coinHtml(g.sellPrice(id))}`);
            sl.onclick = () => { g.sellFromBag(id); this.modal.refresh(); };
            btns.appendChild(sl);
          }
          card.appendChild(btns);
          grid.appendChild(card);
        }
      } else {
        // категорії: Усе / Вітальня / Спальня / Кухня / Ванна / Декор
        const cat = this._furnCat || "all";
        const cats = el("div", "furn-cats");
        for (const [k, n] of [["all", "Усе"], ...FURN_CATS]) {
          const c = el("button", "btn small" + (cat === k ? " on" : ""), n);
          c.onclick = () => { this._furnCat = k; this.modal.refresh(); };
          cats.appendChild(c);
        }
        b.appendChild(cats);
        for (const [id, f] of Object.entries(FURN)) {
          if (f.souv || (cat !== "all" && f.cat !== cat)) continue;
          const n = p.furn[id] || 0;
          const card = el("div", "card", `${furnImg(id)}<div><b>${escapeHtml(f.name)}</b><div class="hint">у рюкзаку: ${n}</div></div>`);
          const btns = el("div", "card-btns");
          const bb = el("button", "btn small green", coinHtml(f.price));
          bb.title = "Купити";
          bb.onclick = () => buy(f.price, f.name, () => { furnAdd(p, id, 1); this.toast(`${f.name} — у рюкзаку. Поставте у себе вдома (B)`); });
          btns.appendChild(bb);
          if (n > 0 && g) {
            const sl = el("button", "btn small red", `Продати ${coinHtml(g.sellPrice(id))}`);
            sl.onclick = () => { g.sellFromBag(id); this.modal.refresh(); };
            btns.appendChild(sl);
          }
          card.appendChild(btns);
          grid.appendChild(card);
        }
      }
      b.appendChild(grid);
    }, { icon: "coin", cls: "shop-modal" });
  }

  // ---------- мини-игра бариста ----------
  openBarista() {
    const g = this.game;
    const names = ["Ліза", "Олаф", "Айна", "Тімо", "Сану", "Нікі", "Ельза", "Пекка", "Ганна", "Вілле"];
    const st = { i: 0, total: 8, ok: 0, earned: 0, order: null, t: 0, limit: 4, done: false };
    let raf = 0;
    this.baristaOn = true;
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
      if (id === st.order.want) { st.ok++; st.earned += 4; this.flash = "ok"; sfx("coin"); }
      else { this.flash = "bad"; sfx("error"); }
      st.order = null;
      this.modal?.refresh();
      setTimeout(next, 350);
    };
    const finish = () => {
      st.done = true;
      this.baristaOn = false;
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
    this.openModal("Зміна бариста", (b) => {
      b.innerHTML = "";
      if (st.done) {
        b.innerHTML = `<p>Зміну завершено! Правильних замовлень: <b>${st.ok}/${st.total}</b>${st.ok === st.total ? " — ідеально, бонус +6!" : ""}</p><p>Зароблено: ${coinHtml(st.earned, "big")}</p>`;
        const again = el("button", "btn green", "Ще зміну");
        again.onclick = () => { this.closeModal(); this.openBarista(); };
        b.appendChild(again);
        return;
      }
      b.appendChild(el("div", "hint", `Замовлення ${st.i}/${st.total} · Правильно: ${st.ok} · ${IS_TOUCH ? "Натискайте кнопки" : "Натискайте 1–4 або кнопки"}`));
      const card = el("div", "order " + (this.flash || ""));
      this.flash = "";
      if (st.order) card.innerHTML = `<div>${escapeHtml(st.order.who)} просить:</div><div class="want">${iconImg(st.order.want)} <b>${escapeHtml(ITEMS[st.order.want].name)}</b></div><div class="timer"><i></i></div>`;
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
      icon: "coin",
      cls: "barista",
      onKey: (k) => { const i = "1234".indexOf(k); if (i >= 0) { answer(DRINKS[i]); return true; } return false; },
      onClose: () => { this.baristaOn = false; cancelAnimationFrame(raf); if (!st.done && st.earned) { st.done = true; g.baristaReward(st.earned); } },
    });
    setTimeout(next, 400);
    raf = requestAnimationFrame(loop);
  }

  // ---------- обустройство ----------
  showBuild(on, g) {
    const bar = $("#build-bar");
    bar.classList.toggle("hidden", !on);
    document.body.classList.toggle("building", !!on);
    // джойстик ховається: зупиняємо персонажа й відпускаємо ручку
    if (g) { g.touchVec = { x: 0, y: 0 }; g.touchRun = false; }
    this.joyReset?.();
    if (!on) { document.body.style.removeProperty("--bb-h"); return; }
    const p = this.profile;
    bar.innerHTML = "";
    const mate = g.buildingAsMate();
    const tab = mate ? "furn" : this.buildTab || "furn";
    const head = el("div", "build-head", `${ico("house")}`);
    const tabs = el("div", "build-tabs");
    for (const [k, n] of mate ? [["furn", "Меблі (ви сусід)"]] : [["furn", "Меблі"], ["color", "Колір будинку"], ["people", "Мешканці"]]) {
      const t = el("button", "tab" + (tab === k ? " on" : ""), n);
      t.onclick = () => { this.buildTab = k; this.showBuild(true, g); };
      tabs.appendChild(t);
    }
    head.appendChild(tabs);
    head.appendChild(el("span", "hint", mate ? "Ставте свої меблі й переставляйте будь-які. Прибрати чи продати може лише господар" : tab === "color" ? "Колір бачать усі гравці й він переїде з вами в наступний будинок" : tab === "people" ? "" : IS_TOUCH ? "Виберіть річ знизу або торкніться поставленої" : "Клік — поставити / вибрати · ПКМ — у рюкзак · R — повернути · C — колір"));
    const done = el("button", "btn small green", "Готово");
    done.onclick = () => g.toggleBuild(false);
    head.appendChild(done);
    bar.appendChild(head);
    const fitJoy = () => requestAnimationFrame(() => { document.body.style.setProperty("--bb-h", bar.offsetHeight + "px"); g.viewInsetBottom = bar.offsetHeight + 12; });
    if (tab === "people") {
      const h = g.houses.get(g.myHouse);
      const box = el("div", "house-people");
      const row = (id, role) => {
        const nm = g.remotes.get(id)?.name || "Гравець";
        const r = el("div", "hp-row", `<b>${escapeHtml(nm)}</b><span class="hint">${role === "mate" ? "сусід — живе з вами" : "гість — може заходити"}</span>`);
        const sw = el("button", "btn small", role === "mate" ? "Зробити гостем" : "Зробити сусідом");
        sw.onclick = () => { g.answerKnock(g.myHouse, id, role === "mate" ? "guest" : "mate"); setTimeout(() => this.showBuild(true, g), 300); };
        const rm = el("button", "btn small red", "Прибрати");
        rm.onclick = () => { g.answerKnock(g.myHouse, id, "revoke"); setTimeout(() => this.showBuild(true, g), 300); };
        r.append(sw, rm);
        box.appendChild(r);
      };
      for (const id of h?.mates || []) row(id, "mate");
      for (const id of h?.guests || []) row(id, "guest");
      if (!box.children.length) box.appendChild(el("div", "hint", g.net?.online ? "Поки нікого. Коли хтось постукає у ваші двері, ви зможете впустити його в гості або зробити сусідом." : "У одиночному режимі гостей немає."));
      bar.appendChild(box);
      fitJoy();
      return;
    }
    if (tab === "color") {
      const cur = p.houseColor || {};
      const rows = [
        ["wall", "Стіни ззовні", Object.entries(WALLS).map(([k, v]) => [k, v[0]])],
        ["roof", "Дах", HOUSE_ROOFS.map((c) => [c, c])],
        ["inner", "Стіни всередині", HOUSE_INNER.map((c) => [c, c])],
      ];
      const box = el("div", "house-colors");
      for (const [key, label, list] of rows) {
        const row = el("div", "hc-row");
        row.appendChild(el("span", "opt-label", label));
        const sw = el("div", "hc-swatches");
        const def = el("button", "sw none" + (!cur[key] ? " on" : ""));
        def.title = "Як було";
        def.onclick = () => { g.setHouseColor({ ...p.houseColor, [key]: null }); this.showBuild(true, g); };
        sw.appendChild(def);
        for (const [v, c] of list) {
          const b = el("button", "sw" + (cur[key] === v ? " on" : ""));
          b.style.setProperty("--c", c);
          b.onclick = () => { g.setHouseColor({ ...p.houseColor, [key]: v }); this.showBuild(true, g); };
          sw.appendChild(b);
        }
        row.appendChild(sw);
        box.appendChild(row);
      }
      bar.appendChild(box);
      fitJoy();
      return;
    }
    const b = g.build || {};
    const act = el("div", "build-act");
    const btn = (label, cls, fn, title) => { const x = el("button", "btn small " + cls, label); if (title) x.title = title; x.onclick = fn; act.appendChild(x); return x; };
    const swatches = (id, cur) => {
      const n = FURN[id].v || 1;
      if (n < 2) return;
      const box = el("div", "fswatches");
      for (let i = 0; i < n; i++) {
        const sw = el("button", "sw" + (i === cur ? " on" : ""));
        sw.style.setProperty("--c", furnSwatch(id, i));
        sw.title = "Колір " + (i + 1);
        sw.onclick = () => g.setVariant(i);
        box.appendChild(sw);
      }
      act.appendChild(box);
    };
    const target = b.target != null ? g.editLayout()[b.target] : null;
    if (target) {
      const f = FURN[target.t];
      act.appendChild(el("b", "act-name", escapeHtml(f.name)));
      if (!f.wall) btn(`${ico("run")}<span>Повернути</span>`, "", () => g.rotateBuild(), "Повернути (R)");
      swatches(target.t, (target.v || 0) % (f.v || 1));
      btn("Перемістити", "", () => g.moveTarget());
      if (!mate) {
        btn("У рюкзак", "", () => g.returnTarget(), "Прибрати в рюкзак (Delete)");
        btn(`Продати ${coinHtml(g.sellPrice(target.t))}`, "red", () => g.sellTarget());
      }
      btn("X", "", () => g.cancelBuildSel(), "Зняти вибір");
    } else if (b.sel) {
      const f = FURN[b.sel];
      act.appendChild(el("b", "act-name", escapeHtml(f.name) + " у руках"));
      if (!f.wall) btn(`${ico("run")}<span>Повернути</span>`, "", () => g.rotateBuild(), "Повернути (R)");
      swatches(b.sel, b.v % (f.v || 1));
      if (IS_TOUCH) {
        if (b.preview) btn("Поставити", "green", () => g.confirmPreview());
        else act.appendChild(el("span", "hint", "Торкніться підлоги, щоб приміряти"));
      } else act.appendChild(el("span", "hint", "Клацніть на підлозі, щоб поставити"));
      if (!b.carry) btn(`Продати ${coinHtml(g.sellPrice(b.sel))}`, "red", () => { g.sellFromBag(b.sel); this.showBuild(true, g); });
      btn(b.carry ? "Повернути на місце" : "Сховати", "", () => g.cancelBuildSel());
    }
    if (act.children.length) bar.appendChild(act);
    const list = el("div", "build-list");
    for (const [id, f] of Object.entries(FURN)) {
      const n = p.furn[id] || 0;
      if (!n && g.build?.sel !== id) continue;
      const it = el("div", "build-item" + (g.build?.sel === id ? " sel" : "") + (n ? "" : " empty"), `${furnImg(id, g.build?.sel === id ? g.build.v % (f.v || 1) : 0)}<span>${escapeHtml(f.name)}</span><small>${n ? "×" + n : "немає"}</small>`);
      it.onclick = () => {
        if (!n) return;
        g.build.sel = g.build.sel === id ? null : id;
        g.build.v = 0; g.build.r = 0; g.build.preview = null; g.build.target = null;
        this.showBuild(true, g);
      };

      list.appendChild(it);
    }
    if (!list.children.length) list.appendChild(el("div", "hint", "У рюкзаку немає меблів. Купіть їх у крамниці (вкладки «Меблі» та «Сувеніри»)."));
    bar.appendChild(list);
    fitJoy();
  }
}

const COARSE = matchMedia("(pointer: coarse)").matches;

function shortPrompt(s) {
  s = String(s || "");
  const map = [[/^Залізти на ялинку/, "Залізти"], [/кабінку колеса/, "Колесо"], [/^Хокей: взяти/, "Ключка"], [/^Хокей: повернути/, "Віддати"], [/^Піднятися й скотитися/, "Гірка"], [/^Покататися на каруселі/, "Карусель"], [/^Запалити ліхтарик/, "Запалити"], [/^Квест дня/, "Квест"], [/^Сісти в потяг/, "Потяг"], [/^Розклад/, "Розклад"], [/^Попросити чаю/, "Чай"], [/^Поговорити/, "Говорити"], [/^Зайти в кабіну/, "Кабіна"], [/^Піти в похід/, "Похід"], [/^Повернутися/, "Назад"], [/^Увійти додому/, "Додому"], [/^Увійти/, "Увійти"], [/^Вийти/, "Вийти"], [/^Заселитися/, "Заселитися"], [/^Переїхати/, "Переїхати"], [/^Зайти в гості/, "В гості"], [/^Доставити/, "Віддати"], [/^Сісти/, "Сісти"], [/^Поспати/, "Поспати"], [/^Прибрати сніг/, "Тримати"], [/^Порибалити/, "Рибалити"], [/^Підсікти/, "Підсікти"], [/^Погодувати/, "Годувати"], [/^Олені ситі/, "Ситі"], [/^Взяти посилку/, "Посилка"], [/^Посилка вже/, "Посилка"], [/^Дивитися/, "Дивитися"], [/^Стати до/, "Працювати"], [/вниз/, "Вниз"], [/нагору/, "Нагору"], [/^Постукати/, "Стукати"], [/^Грати з/, "Грати"], [/^Покататися/, "Верхи"], [/^Приручити/, "Приручити"], [/^Взяти лижі/, "Лижі"], [/^Взяти санки/, "Санки"], [/^Залишити/, "Залишити"], [/^Забрати/, "Забрати"], [/^Притулок/, "Притулок"], [/кафе|меню|крамниц|Купити/i, "Купити"]];
  for (const [re, t] of map) if (re.test(s)) return t;
  return s.length > 10 ? s.slice(0, 9) + "…" : s;
}
