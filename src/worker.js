// Snow Stories — сервер мультиплеера.
// Cloudflare Worker отдаёт статику из /public, а каждая карта — это отдельная
// комната (Durable Object) с WebSocket-подключениями. Максимум 10 игроков на карту.

import { DurableObject } from "cloudflare:workers";

const ROOMS = ["amela", "aurora", "winterfell", "carnival"];
const MAX_PLAYERS = 10;
const DAY_MS = 16 * 60 * 1000; // ігрова доба = 16 хвилин (як у клієнта)
const WAKE_HOUR = 7; // після пропуску ночі настає 07:00
const MAX_MSG = 16 * 1024;
const ID_RE = /^[a-z0-9_:-]{1,32}$/i;
// код облачного сохранения: 12 символов без похожих букв/цифр
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$/;
const MAX_PROFILE = 48 * 1024;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/rooms") {
      const out = {};
      await Promise.all(
        ROOMS.map(async (r) => {
          try {
            const stub = env.ROOMS.get(env.ROOMS.idFromName(r));
            const res = await stub.fetch("https://room/count");
            out[r] = (await res.json()).count;
          } catch {
            out[r] = 0;
          }
        })
      );
      return Response.json({ rooms: out, max: MAX_PLAYERS, now: Date.now() }, {
        headers: { "cache-control": "no-store" },
      });
    }

    // облачное сохранение профиля: GET/PUT /api/profile/КОД
    const pm = url.pathname.match(/^\/api\/profile\/([A-Z0-9]{12})$/);
    if (pm) {
      const code = pm[1];
      if (!CODE_RE.test(code)) return new Response("bad code", { status: 400 });
      if (request.method !== "GET" && request.method !== "PUT") return new Response("method", { status: 405 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName("profiles:" + code.slice(0, 2)));
      return stub.fetch(new Request("https://room/profile/" + code, request));
    }

    const m = url.pathname.match(/^\/ws\/([a-z]+)$/);
    if (m) {
      const room = m[1];
      if (!ROOMS.includes(room)) return new Response("unknown room", { status: 404 });
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("expected websocket", { status: 426 });
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};

// ---------- helpers ----------
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v, lo, hi, d = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return d;
  return Math.min(hi, Math.max(lo, n));
};

function cleanLook(look) {
  const out = {};
  if (!look || typeof look !== "object") return out;
  for (const [k, v] of Object.entries(look)) {
    if (Object.keys(out).length >= 20) break;
    if (!/^[a-zA-Z]{1,16}$/.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.round(v);
    else if (typeof v === "string") out[k] = v.slice(0, 24);
  }
  return out;
}

function cleanLayout(layout) {
  if (!Array.isArray(layout)) return [];
  return layout.slice(0, 60).flatMap((it) => {
    if (!it || typeof it !== "object") return [];
    const t = str(it.t, 24);
    if (!/^[a-z0-9_]+$/.test(t)) return [];
    return [{ t, x: num(it.x, 0, 40) | 0, y: num(it.y, 0, 40) | 0, v: num(it.v, 0, 15) | 0, r: num(it.r, 0, 3) | 0 }];
  });
}

// ---------- комната ----------
function cleanColor(c) {
  if (!c || typeof c !== "object") return null;
  const hex = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const out = { wall: typeof c.wall === "string" && /^[a-z]{2,8}$/.test(c.wall) ? c.wall : null, roof: hex(c.roof), inner: hex(c.inner) };
  return out.wall || out.roof || out.inner ? out : null;
}

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sessions = new Map(); // ws -> session
    this.houses = new Map(); // houseId -> { owner, name, layout }
    this.nextId = 1;
    // хокей на ковзанці: рахунок і стан шайби (позицію рахують клієнти; сервер — суддя: нумерує удари й зараховує голи)
    this.hockey = { r: 0, b: 0, seq: 0, puck: null };
    this.shift = 0; // зсув часу кімнати (пропущені ночі), мс
    ctx.blockConcurrencyWhile(async () => { this.shift = (await ctx.storage.get("shift")) || 0; });
  }

  // ---------- час кімнати і пропуск ночі ----------
  roomNow() { return Date.now() + this.shift; }
  roomHour() { return (((this.roomNow() % DAY_MS) / DAY_MS) * 24 + 9) % 24; }
  isNight() { const h = this.roomHour(); return h >= 16.5 || h < 5.5; } // від заходу сонця

  // якщо спить більшість гравців кімнати — ніч минає
  checkSleep() {
    const all = [...this.sessions.values()].filter((o) => o.id);
    const asleep = all.filter((o) => o.a === "sleep").length;
    const need = Math.floor(all.length / 2) + 1;
    const ok = all.length > 0 && asleep >= need && this.isNight();
    if (!ok) { clearTimeout(this.skipTimer); this.skipTimer = null; return; }
    if (this.skipTimer) return;
    // кілька секунд, щоб усі встигли «заснути» на екрані
    this.skipTimer = setTimeout(() => {
      this.skipTimer = null;
      const players = [...this.sessions.values()].filter((o) => o.id);
      const sleepers = players.filter((o) => o.a === "sleep").length;
      if (!players.length || sleepers < Math.floor(players.length / 2) + 1 || !this.isNight()) return;
      const dh = (WAKE_HOUR - this.roomHour() + 24) % 24;
      this.shift += Math.round((dh / 24) * DAY_MS);
      this.ctx.storage.put("shift", this.shift);
      this.broadcast({ t: "time", now: this.roomNow(), skip: true, sleepers, total: players.length });
    }, 3500);
  }

  // хранилище профилей (экземпляры "profiles:XX" не используются как комнаты)
  async profileRequest(request, code) {
    if (!CODE_RE.test(code)) return new Response("bad code", { status: 400 });
    const headers = { "cache-control": "no-store" };
    if (request.method === "GET") {
      const v = await this.ctx.storage.get("p:" + code);
      if (!v) return Response.json({ error: "not_found" }, { status: 404, headers });
      return new Response(v, { headers: { ...headers, "content-type": "application/json" } });
    }
    const body = await request.text();
    if (body.length > MAX_PROFILE) return Response.json({ error: "too_big" }, { status: 413, headers });
    let p;
    try { p = JSON.parse(body); } catch { return Response.json({ error: "bad_json" }, { status: 400, headers }); }
    if (!p || typeof p !== "object" || Array.isArray(p)) return Response.json({ error: "bad_json" }, { status: 400, headers });
    p.savedAt = Date.now();
    await this.ctx.storage.put("p:" + code, JSON.stringify(p));
    return Response.json({ ok: true, savedAt: p.savedAt }, { headers });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/count") {
      return Response.json({ count: this.sessions.size });
    }
    if (url.pathname.startsWith("/profile/")) return this.profileRequest(request, url.pathname.slice(9));

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    if (this.sessions.size >= MAX_PLAYERS) {
      server.send(JSON.stringify({ t: "full", max: MAX_PLAYERS }));
      server.close(4001, "room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    const s = {
      ws: server,
      id: null,
      name: "",
      look: {},
      x: 0, y: 0, d: 0, m: 0, sc: "out", a: "", h: "",
      house: null,
      lastChat: 0,
      joinedAt: Date.now(),
    };
    this.sessions.set(server, s);

    const helloTimer = setTimeout(() => {
      if (!s.id) try { server.close(4002, "no hello"); } catch {}
    }, 15000);

    server.addEventListener("message", (ev) => {
      try {
        if (typeof ev.data !== "string" || ev.data.length > MAX_MSG) return;
        const msg = JSON.parse(ev.data);
        this.onMessage(s, msg);
      } catch {
        /* битое сообщение — игнорируем */
      }
    });
    const bye = () => {
      clearTimeout(helloTimer);
      this.onClose(s);
    };
    server.addEventListener("close", bye);
    server.addEventListener("error", bye);

    return new Response(null, { status: 101, webSocket: client });
  }

  publicPlayer(s) {
    return { id: s.id, name: s.name, look: s.look, x: s.x, y: s.y, d: s.d, m: s.m, sc: s.sc, a: s.a, h: s.h, r: s.r, hk: s.hk || "" };
  }

  // гравець пішов чи віддав ключку з шайбою — шайба лишається лежати
  dropPuck(s) {
    const H = this.hockey;
    if (!H.puck || H.puck.c !== s.id) return;
    H.seq++;
    H.puck = { ...H.puck, vx: 0, vy: 0, c: 0 };
    this.broadcast({ t: "puck", ...H.puck, seq: H.seq, by: 0 });
  }

  send(s, obj) {
    try { s.ws.send(JSON.stringify(obj)); } catch {}
  }

  broadcast(obj, except) {
    const data = JSON.stringify(obj);
    for (const s of this.sessions.values()) {
      if (!s.id || s === except) continue;
      try { s.ws.send(data); } catch {}
    }
  }

  housesSnapshot() {
    const out = {};
    for (const [id, h] of this.houses) out[id] = h;
    return out;
  }

  byId(id) {
    for (const o of this.sessions.values()) if (o.id === id) return o;
    return null;
  }

  releaseHouse(s) {
    if (!s.house) return;
    const id = s.house;
    s.house = null;
    const h = this.houses.get(id);
    if (h && h.owner === s.id) {
      // якщо в будинку живе сусід без свого дому — він стає господарем
      const heir = (h.mates || []).map((m) => this.byId(m)).find((o) => o && !o.house);
      if (heir) {
        heir.house = id;
        const nh = { owner: heir.id, name: heir.name, layout: [], color: null, guests: [], mates: (h.mates || []).filter((m) => m !== heir.id) };
        this.houses.set(id, nh);
        this.broadcast({ t: "house", house: id, ...nh, heir: true });
        return;
      }
      this.houses.delete(id);
      this.broadcast({ t: "house", house: id, owner: null });
    }
  }

  // гравець пішов — прибираємо його з гостей і сусідів
  forgetVisitor(s) {
    for (const [id, h] of this.houses) {
      const g = (h.guests || []).filter((x) => x !== s.id), m = (h.mates || []).filter((x) => x !== s.id);
      if (g.length !== (h.guests || []).length || m.length !== (h.mates || []).length) {
        h.guests = g; h.mates = m;
        this.broadcast({ t: "house", house: id, ...h });
      }
    }
  }

  onMessage(s, msg) {
    if (!msg || typeof msg.t !== "string") return;

    if (msg.t === "hello") {
      if (s.id) return;
      s.id = this.nextId++;
      s.name = str(msg.name, 16).trim() || "Мандрівник";
      s.look = cleanLook(msg.look);
      s.x = num(msg.x, 0, 5000);
      s.y = num(msg.y, 0, 5000);
      s.sc = str(msg.sc, 32) || "out";
      const players = [];
      for (const o of this.sessions.values()) if (o.id && o !== s) players.push(this.publicPlayer(o));
      this.send(s, { t: "welcome", id: s.id, now: this.roomNow(), players, houses: this.housesSnapshot(), max: MAX_PLAYERS, hockey: this.hockey });
      this.broadcast({ t: "join", p: this.publicPlayer(s) }, s);
      return;
    }
    if (!s.id) return;

    switch (msg.t) {
      case "s": {
        s.x = num(msg.x, 0, 5000);
        s.y = num(msg.y, 0, 5000);
        s.d = num(msg.d, 0, 3) | 0;
        s.m = msg.m ? 1 : 0;
        s.sc = str(msg.sc, 32) || "out";
        const wasSleep = s.a === "sleep";
        s.a = str(msg.a, 12);
        s.h = str(msg.h, 16);
        s.r = str(msg.r, 12);
        const hk = msg.hk === "r" || msg.hk === "b" ? msg.hk : "";
        if (!hk && s.hk) this.dropPuck(s);
        s.hk = hk;
        s.ps = Array.isArray(msg.ps) ? [num(msg.ps[0], 0, 5000), num(msg.ps[1], 0, 5000)] : 0;
        // де сидять улюбленці: [хаскі, лисиця, вівчарка], кожен — [x, y] або 0
        s.pk = Array.isArray(msg.pk) ? [0, 1, 2].map((i) => (Array.isArray(msg.pk[i]) ? [num(msg.pk[i][0], 0, 5000), num(msg.pk[i][1], 0, 5000)] : 0)) : 0;
        this.broadcast({ t: "s", id: s.id, x: s.x, y: s.y, d: s.d, m: s.m, sc: s.sc, a: s.a, h: s.h, r: s.r, ps: s.ps, pk: s.pk, hk: s.hk }, s);
        if (wasSleep !== (s.a === "sleep")) this.checkSleep();
        break;
      }
      case "chat": {
        const now = Date.now();
        if (now - s.lastChat < 600) return;
        s.lastChat = now;
        const text = str(msg.text, 140).replace(/[\u0000-\u001f]/g, "").trim();
        if (!text) return;
        this.broadcast({ t: "chat", id: s.id, name: s.name, text, me: !!msg.me, sc: s.sc, ts: now }, s);
        break;
      }
      case "look": {
        s.look = cleanLook(msg.look);
        s.name = str(msg.name, 16).trim() || s.name;
        this.broadcast({ t: "look", id: s.id, look: s.look, name: s.name }, s);
        break;
      }
      case "claim": {
        const house = str(msg.house, 32);
        if (!ID_RE.test(house)) return;
        const cur = this.houses.get(house);
        if (cur && cur.owner !== s.id) {
          this.send(s, { t: "err", code: "taken", house });
          return;
        }
        if (s.house && s.house !== house) this.releaseHouse(s);
        const h = { owner: s.id, name: s.name, layout: cleanLayout(msg.layout), color: cleanColor(msg.color), guests: [], mates: [] };
        this.houses.set(house, h);
        s.house = house;
        this.broadcast({ t: "house", house, ...h });
        break;
      }
      // подарунок іншому гравцю: сніжинки, предмет або меблі
      case "gift": {
        const to = this.byId(Number(msg.to) | 0);
        if (!to || to === s) return;
        const g = msg.g || {};
        const k = str(g.k, 8), id = str(g.id, 24), n = Math.floor(num(g.n, 0, 100000, 0));
        if (!["coin", "inv", "furn"].includes(k) || n < 1) return;
        if (k !== "coin" && !/^[a-z0-9_]{1,24}$/.test(id)) return;
        if (s.lastGift && Date.now() - s.lastGift < 600) return;
        s.lastGift = Date.now();
        const gg = { k, id: k === "coin" ? "" : id, n };
        this.send(to, { t: "gift", from: s.id, name: s.name, look: s.look, g: gg });
        this.broadcast({ t: "giftfx", from: s.id, to: to.id, g: gg }, s);
        break;
      }
      // стук у двері чужого будинку
      case "knock": {
        const house = str(msg.house, 32);
        const h = this.houses.get(house);
        if (!h) return;
        if (h.owner === s.id || (h.guests || []).includes(s.id) || (h.mates || []).includes(s.id)) { this.send(s, { t: "enter", house }); return; }
        const owner = this.byId(h.owner);
        if (!owner) return;
        if (s.lastKnock && Date.now() - s.lastKnock < 4000) return;
        s.lastKnock = Date.now();
        this.send(owner, { t: "knock", house, from: s.id, name: s.name });
        this.send(s, { t: "knocked", house });
        break;
      }
      // господар відповідає: guest — гість, mate — сусід, deny — відмова, revoke — забрати дозвіл
      case "admit": {
        const house = str(msg.house, 32);
        const h = this.houses.get(house);
        if (!h || h.owner !== s.id) return;
        const id = Number(msg.id) | 0, role = str(msg.role, 8);
        const who = this.byId(id);
        h.guests = (h.guests || []).filter((x) => x !== id);
        h.mates = (h.mates || []).filter((x) => x !== id);
        if (role === "guest") h.guests.push(id);
        else if (role === "mate") h.mates.push(id);
        if (who) this.send(who, { t: role === "guest" || role === "mate" ? "admitted" : role === "revoke" ? "revoked" : "denied", house, role, owner: s.name });
        this.broadcast({ t: "house", house, ...h });
        break;
      }
      case "hcolor": {
        if (!s.house) return;
        const h = this.houses.get(s.house);
        if (!h || h.owner !== s.id) return;
        h.color = cleanColor(msg.color);
        this.broadcast({ t: "house", house: s.house, ...h }, s);
        break;
      }
      case "layout": {
        // сусід облаштовує будинок, де він живе
        if (typeof msg.house === "string" && msg.house !== s.house) {
          const hm = this.houses.get(str(msg.house, 8));
          if (!hm || !(hm.mates || []).includes(s.id)) return;
          hm.layout = cleanLayout(msg.layout);
          this.broadcast({ t: "house", house: str(msg.house, 8), ...hm, layoutBy: s.id }, s);
          break;
        }
        if (!s.house) return;
        const h = this.houses.get(s.house);
        if (!h || h.owner !== s.id) return;
        h.layout = cleanLayout(msg.layout);
        this.broadcast({ t: "house", house: s.house, ...h }, s);
        break;
      }
      // шайба: удар, підбір чи ведення (c — шайба в мене на ключці)
      case "puck": {
        if (!s.hk) return;
        const H = this.hockey;
        if (H.puck && H.puck.c && H.puck.c !== s.id && msg.steal !== 1) return;
        H.seq++;
        H.puck = { x: num(msg.x, 0, 5000), y: num(msg.y, 0, 5000), vx: num(msg.vx, -700, 700), vy: num(msg.vy, -700, 700), c: msg.c ? s.id : 0 };
        H.last = { id: s.id, name: s.name, hk: s.hk }; // хто останнім торкався шайби — автор гола
        this.broadcast({ t: "puck", ...H.puck, seq: H.seq, by: s.id });
        break;
      }
      // гол: зараховує той, чий удар ще актуальний (seq), — подвійних голів не буває
      case "goal": {
        const H = this.hockey, team = msg.team === "r" || msg.team === "b" ? msg.team : null;
        if (!team || num(msg.seq, 0, 1e12) !== H.seq) return;
        H[team]++;
        H.seq++;
        H.puck = null;
        const win = H[team] >= 5 ? team : null;
        const L = H.last || { id: 0, name: "", hk: "" };
        this.broadcast({ t: "goal", team, by: L.id, name: L.name, own: !!L.hk && L.hk !== team, score: { r: H.r, b: H.b }, seq: H.seq, win });
        H.last = null;
        if (win) { H.r = 0; H.b = 0; }
        break;
      }
      case "release": {
        this.releaseHouse(s);
        break;
      }
      case "snow": {
        this.broadcast({
          t: "snow", id: s.id, sc: s.sc,
          x: num(msg.x, 0, 5000), y: num(msg.y, 0, 5000),
          tx: num(msg.tx, 0, 5000), ty: num(msg.ty, 0, 5000),
        }, s);
        break;
      }
      case "emote": {
        const e = str(msg.e, 12);
        if (!/^[a-z]+(\.[0-2])?$/.test(e)) return; // «pfetch.1» — дія улюбленця й номер його виду
        this.broadcast({ t: "emote", id: s.id, e }, s);
        break;
      }
      case "debugtime": {
        // лише для локальної перевірки (wrangler dev --var DEBUG:1)
        if (this.env?.DEBUG !== "1") return;
        const dh = (num(msg.h, 0, 24) - this.roomHour() + 24) % 24;
        this.shift += Math.round((dh / 24) * DAY_MS);
        this.broadcast({ t: "time", now: this.roomNow() });
        break;
      }
      case "ping": {
        this.send(s, { t: "pong", now: this.roomNow(), c: num(msg.c, 0, 1e15) });
        break;
      }
    }
  }

  onClose(s) {
    if (!this.sessions.has(s.ws)) return;
    this.sessions.delete(s.ws);
    // Игрок вышел — его дом снова свободен. Обстановка хранится у игрока
    // и вернётся, когда он заселится в любой другой дом.
    this.releaseHouse(s);
    this.forgetVisitor(s);
    this.dropPuck(s);
    if (s.id) this.broadcast({ t: "leave", id: s.id });
    this.checkSleep();
  }
}
