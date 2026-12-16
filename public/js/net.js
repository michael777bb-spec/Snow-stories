// WebSocket-клиент комнаты карты
export class Net {
  constructor(room, handlers) {
    this.room = room;
    this.h = handlers;
    this.ws = null;
    this.id = null;
    this.online = false;
    this.closedByUser = false;
    this.retries = 0;
  }

  static available() {
    return location.protocol === "http:" || location.protocol === "https:";
  }

  connect(hello) {
    this.hello = hello;
    return new Promise((resolve) => {
      if (!Net.available()) return resolve({ ok: false, reason: "offline" });
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      let settled = false;
      const done = (r) => { if (!settled) { settled = true; resolve(r); } };
      let ws;
      try {
        ws = new WebSocket(`${proto}//${location.host}/ws/${this.room}`);
      } catch {
        return done({ ok: false, reason: "offline" });
      }
      this.ws = ws;
      const timer = setTimeout(() => { try { ws.close(); } catch {} done({ ok: false, reason: "timeout" }); }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: "hello", ...this.hello() }));
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === "welcome") {
          clearTimeout(timer);
          this.id = m.id;
          this.online = true;
          this.retries = 0;
          done({ ok: true, welcome: m });
          this.h.welcome?.(m);
          return;
        }
        if (m.t === "full") {
          clearTimeout(timer);
          done({ ok: false, reason: "full" });
          return;
        }
        this.h.message?.(m);
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        clearTimeout(timer);
        const was = this.online;
        this.online = false;
        done({ ok: false, reason: "closed" });
        if (was && !this.closedByUser) this.h.disconnected?.();
      };
    });
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  close() {
    this.closedByUser = true;
    try { this.ws?.close(); } catch {}
  }
}

export async function fetchRooms() {
  if (!Net.available()) return null;
  try {
    const r = await fetch("/api/rooms", { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
