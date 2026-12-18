// Звукові ефекти: синтезуються Web Audio прямо в браузері (без файлів)
const KEY = "snowstories.sound";
let ac = null, master = null, noiseBuf = null;
let muted = localStorage.getItem(KEY) === "off";
let VM = 1; // множник гучності поточного звуку

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === "suspended") ac.resume();
  return ac;
}
// браузеры разрешают звук только после действия пользователя
for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, () => ctx(), { passive: true });

export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m;
  localStorage.setItem(KEY, m ? "off" : "on");
  if (master) master.gain.value = m ? 0 : 0.55;
}

function tone(freq, t0, dur, { type = "square", vol = 0.15, to = null, attack = 0.005 } = {}) {
  const a = ac;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * VM), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(t0, dur, { vol = 0.2, type = "lowpass", freq = 1200, to = null, q = 0.8 } = {}) {
  const a = ac;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf;
  s.loop = true;
  f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(Math.max(0.0002, vol * VM), t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02);
}
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
function melody(notes, step, opts) {
  const t = ac.currentTime;
  notes.forEach((n, i) => { if (n != null) tone(NOTE(n), t + i * step, step * 1.6, opts); });
}

const last = {};
const SOUNDS = {
  step: () => noise(ac.currentTime, 0.07, { vol: 0.05 + Math.random() * 0.03, freq: 900 + Math.random() * 500, type: "bandpass", q: 1.2 }),
  coin: () => melody([88, 95], 0.07, { vol: 0.09 }),
  buy: () => { melody([84, 88, 91, 96], 0.05, { vol: 0.08 }); noise(ac.currentTime + 0.18, 0.12, { vol: 0.08, type: "highpass", freq: 5000 }); },
  click: () => tone(1400, ac.currentTime, 0.04, { vol: 0.05, type: "triangle" }),
  open: () => tone(600, ac.currentTime, 0.08, { vol: 0.06, type: "triangle", to: 900 }),
  close: () => tone(800, ac.currentTime, 0.07, { vol: 0.05, type: "triangle", to: 500 }),
  door: () => { const t = ac.currentTime; tone(110, t, 0.18, { type: "sine", vol: 0.25, to: 70 }); noise(t, 0.12, { vol: 0.12, freq: 400 }); tone(320, t + 0.06, 0.25, { type: "sawtooth", vol: 0.02, to: 260 }); },
  throw: () => noise(ac.currentTime, 0.22, { vol: 0.12, type: "bandpass", freq: 600, to: 2400, q: 2 }),
  hit: () => { noise(ac.currentTime, 0.14, { vol: 0.2, freq: 1800, to: 300 }); },
  chat: () => tone(1046, ac.currentTime, 0.06, { vol: 0.05, type: "sine", to: 1320 }),
  photo: () => { const t = ac.currentTime; noise(t, 0.03, { vol: 0.3, type: "highpass", freq: 3000 }); noise(t + 0.09, 0.04, { vol: 0.25, type: "highpass", freq: 2500 }); },
  bite: () => { tone(500, ac.currentTime, 0.12, { type: "sine", vol: 0.2, to: 1200 }); noise(ac.currentTime + 0.05, 0.2, { vol: 0.1, freq: 2500, to: 600 }); },
  splash: () => { noise(ac.currentTime, 0.35, { vol: 0.22, freq: 3000, to: 400 }); },
  // буран і сирена попередження про лавину
  wind: () => { const t = ac.currentTime; noise(t, 1.6, { vol: 0.07, type: "bandpass", freq: 380, to: 900, q: 1.2 }); noise(t + 0.5, 1.2, { vol: 0.05, type: "bandpass", freq: 700, to: 300, q: 1 }); },
  siren: () => { const t = ac.currentTime; for (let i = 0; i < 3; i++) { tone(660, t + i * 0.5, 0.24, { type: "square", vol: 0.05 }); tone(880, t + i * 0.5 + 0.25, 0.24, { type: "square", vol: 0.05 }); } },
  rumble: () => { const t = ac.currentTime; noise(t, 2.4, { vol: 0.22, freq: 160, to: 60 }); tone(45, t, 2.2, { type: "sawtooth", vol: 0.06, to: 30, attack: 0.3 }); },
  // гудок потяга і стукіт коліс
  horn: () => { const t = ac.currentTime; tone(NOTE(62), t, 0.7, { type: "sawtooth", vol: 0.06, attack: 0.04 }); tone(NOTE(66), t, 0.7, { type: "sawtooth", vol: 0.05, attack: 0.04 }); tone(NOTE(62), t + 0.8, 1.1, { type: "sawtooth", vol: 0.06, attack: 0.04 }); tone(NOTE(66), t + 0.8, 1.1, { type: "sawtooth", vol: 0.05, attack: 0.04 }); },
  clack: () => { const t = ac.currentTime; noise(t, 0.05, { vol: 0.09, freq: 700 }); noise(t + 0.11, 0.05, { vol: 0.07, freq: 600 }); },
  ride: () => { const t = ac.currentTime; tone(55, t, 1.2, { type: "sawtooth", vol: 0.05, to: 80, attack: 0.3 }); noise(t, 1.2, { vol: 0.05, freq: 300 }); melody([76, 79, 84], 0.12, { vol: 0.05, type: "sine" }); },
  sit: () => noise(ac.currentTime, 0.09, { vol: 0.12, freq: 350 }),
  shovel: () => noise(ac.currentTime, 0.18, { vol: 0.15, type: "bandpass", freq: 1500, to: 700, q: 1.5 }),
  house: () => melody([72, 76, 79, 84, 88], 0.09, { vol: 0.07, type: "triangle" }),
  error: () => tone(160, ac.currentTime, 0.18, { vol: 0.08, type: "square", to: 120 }),
  place: () => { noise(ac.currentTime, 0.06, { vol: 0.14, freq: 600 }); tone(220, ac.currentTime, 0.08, { type: "sine", vol: 0.12 }); },
  spark: () => noise(ac.currentTime, 0.4, { vol: 0.06, type: "highpass", freq: 6000 }),
  strum: () => { const t = ac.currentTime; [52, 57, 62, 67, 71, 76].forEach((n, i) => tone(NOTE(n), t + i * 0.025, 0.9, { type: "triangle", vol: 0.05 })); },
  yip: () => { const t = ac.currentTime; tone(900, t, 0.06, { type: "square", vol: 0.05, to: 1300 }); tone(1100, t + 0.1, 0.07, { type: "square", vol: 0.05, to: 700 }); },
  bark: () => { const t = ac.currentTime; tone(520, t, 0.07, { type: "square", vol: 0.07, to: 300 }); noise(t, 0.05, { vol: 0.05, type: "bandpass", freq: 900 }); tone(580, t + 0.13, 0.08, { type: "square", vol: 0.07, to: 320 }); },
  gift: () => { melody([79, 84, 88], 0.06, { vol: 0.06, type: "triangle" }); },
  // эмоции
  e_wave: () => melody([79, 84], 0.08, { vol: 0.06, type: "triangle" }),
  e_heart: () => melody([76, 81, 85], 0.12, { vol: 0.06, type: "sine" }),
  e_laugh: () => melody([84, 81, 84, 81, 84], 0.06, { vol: 0.05, type: "square" }),
  e_wow: () => tone(400, ac.currentTime, 0.25, { vol: 0.08, type: "triangle", to: 1400 }),
  e_what: () => { tone(500, ac.currentTime, 0.12, { vol: 0.06, type: "triangle", to: 380 }); tone(420, ac.currentTime + 0.13, 0.16, { vol: 0.06, type: "triangle", to: 720 }); },
  e_cold: () => { const t = ac.currentTime; for (let i = 0; i < 6; i++) tone(260 + (i % 2) * 30, t + i * 0.05, 0.05, { vol: 0.05, type: "square" }); },
  e_zzz: () => melody([72, 67, 64], 0.18, { vol: 0.05, type: "sine" }),
  e_dance: () => melody([72, 76, 79, 76, 81, 79, 84], 0.08, { vol: 0.05, type: "square" }),
  e_star: () => melody([84, 88, 91, 96, 100], 0.05, { vol: 0.05, type: "triangle" }),
  e_music: () => SOUNDS.strum(),
};

// vol — множитель (для чужих звуків — тихіше)
export function sfx(name, vol = 1) {
  if (muted || vol <= 0.02) return;
  const a = ctx();
  if (!a || !SOUNDS[name]) return;
  const now = performance.now();
  if (last[name] && now - last[name] < (name === "step" ? 60 : 40)) return;
  last[name] = now;
  VM = Math.min(1, vol);
  try { SOUNDS[name](); } catch { /* звук не важливий */ } finally { VM = 1; }
}
