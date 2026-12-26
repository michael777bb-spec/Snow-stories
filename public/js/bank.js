// Банк Planetar: P/C — валюта між іграми (скрипт planetar-bank.js підключено в index.html)
// Тут — безпечні обгортки: гра працює й тоді, коли банк недоступний (немає мережі, заблоковано)

export function bank() { return typeof window !== "undefined" ? window.PlanetarBank || null : null; }

// нарахувати P/C; якщо гравець не ввійшов — банк сам покаже вікно входу
export async function bankEarn(amount, reason) {
  const B = bank();
  if (!B) return { ok: false, error: "Банк Planetar зараз недоступний" };
  try {
    const r = await B.earn(amount, reason);
    return r && typeof r === "object" ? r : { ok: false, error: "Банк не відповів" };
  } catch {
    return { ok: false, error: "Банк Planetar зараз недоступний" };
  }
}

export function bankUser() { try { return bank()?.getUser?.() || null; } catch { return null; } }

// гаманець банку в куті екрана: у грі — під нашою панеллю кнопок, щоб не перекривати її
let styled = false;
export function placeBankWidget() {
  const host = document.querySelector("[data-planetar-bank]");
  if (!host || !host.shadowRoot) return;
  if (!styled) {
    const st = document.createElement("style");
    st.textContent = ":host(.ss-game) .pill.tr{top:var(--ss-bank-top,96px)!important;right:12px!important}"
      + "@media (max-height:520px){:host(.ss-game) .pill{transform:scale(.85);transform-origin:100% 0}}";
    host.shadowRoot.appendChild(st);
    styled = true;
  }
  const inGame = document.body.classList.contains("in-game");
  host.classList.toggle("ss-game", inGame);
  if (inGame) {
    const tb = document.querySelector("#hud .toolbar");
    const r = tb && tb.getBoundingClientRect();
    if (r && r.height) host.style.setProperty("--ss-bank-top", Math.round(r.bottom + 8) + "px");
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("resize", () => placeBankWidget());
  setInterval(placeBankWidget, 1500);
}
