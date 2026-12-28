// Описание трёх карт и интерьеров
import { TILE, rng } from "./util.js";
import { MapBuilder, T } from "./world.js";

export const MAP_INFO = {
  amela: {
    name: "Amela",
    sub: "Затишне селище",
    desc: "Площа з величезною ялинкою, ярмарок, кафе «Кориця», замерзлий ставок, вокзал із потягом до Northland. Робота: бариста, прибирання снігу, ковзанка, риболовля, пошта.",
    color: "#d63c3c",
  },
  aurora: {
    name: "Aurora",
    sub: "Монорейка в гори",
    desc: "Монорейка з видом на гори та північне сяйво. Нагорі — оглядовий майданчик, ковзанка й кафе. Робота: бариста, ковзанка, прибирання снігу, риболовля, пошта. Лижі, санки й походи в гори.",
    color: "#36e0a0",
  },
  carnival: {
    name: "Карнавал",
    sub: "Зимове свято",
    desc: "Зимовий карнавал: карусель, колесо огляду, крижана гірка, тир і сцена. Щодня взимку — новий квест від ведучої: +100 сніжинок і +25 P/C у банку Planetar.",
    color: "#ff8ab8",
  },
  winterfell: {
    name: "Northland",
    sub: "",
    desc: "Зрубні хатинки, саамські коти, олені й хаскі, полярне коло та підлідна риболовля. Робота: бариста, пошта, риболовля, ковзанка на озері, прибирання снігу, олені. Походи в ліс. Вокзал — потяг до Amela.",
    color: "#5aa8e8",
  },
};

function forestBorder(b, t = 3) {
  const cond = (tile) => tile === T.SNOW;
  const pv = (r) => ({ v: r() < 0.4 ? 2 : r() < 0.6 ? 1 : 0 });
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const edge = x < t || y < t || x >= b.w - t || y >= b.h - t;
    if (edge && b.isFree(x, y, 1, 1) && cond(b.get(x, y))) b.add("pine", x, y, pv(b.rand));
  }
}

function lampsAlong(b, xs, y) {
  for (const x of xs) if (b.isFree(x, y, 1, 1)) b.add("lamp", x, y);
}

function house(b, x, y, n, style = "plank", wall) {
  const walls = ["red", "blue", "yellow", "green", "teal", "pink", "cream", "navy", "white"];
  const o = b.building(style === "log" ? "cabin" : "house", x, y, 5, {
    style, wall: wall || (style === "log" ? "wood" : walls[(n * 7 + x) % walls.length]), seed: n * 13 + x,
    roof: style === "log" ? ["#3a5a3a", "#6a3a2a", "#3a3a48"][n % 3] : undefined,
  });
  const id = "h" + n;
  o.houseId = id;
  b.interact(o.door.tx, o.door.ty, "house", "Будинок №" + n, { house: id, num: n });
  b.houses.push({ id, num: n, door: o.door, style, wall: o.wall });
  return o;
}

function shopBuilding(b, kind, x, y, name, props = {}) {
  const sign = kind === "cafe" ? "cafe" : kind === "post" ? "post" : kind === "furn" ? "furn" : "shop";
  const o = b.building(kind, x, y, props.w || 7, {
    sign, doorW: 20, awning: kind === "cafe" ? "#d63c3c" : kind === "post" ? "#3d7fd9" : kind === "furn" ? "#a8642a" : "#4caf6a",
    wall: kind === "cafe" ? "cream" : kind === "post" ? "blue" : kind === "furn" ? "teal" : "white", seed: x * 3 + y, ...props,
  });
  const scene = `${kind}:${x}_${y}`;
  b.interact(o.door.tx, o.door.ty, "door", name, { to: scene, place: kind, name });
  b.label(o.door.tx, y - 1, name);
  b.places.push({ scene, kind, name, door: o.door, souv: props.souv || null });
  return o;
}

// вокзал: будівля з годинником, перон (з жовтою смугою біля краю), колія на всю ширину карти
function station(b, o) {
  const [px0, py0, px1] = o.platform;
  b.rect(0, o.railY, b.w, 2, T.RAIL);
  b.reserve(0, o.railY + 2, b.w, 2); // без ялинок одразу за колією — не закривають потяг
  b.rect(px0, py0, px1 - px0, o.railY - py0, T.PLATFORM);
  for (const [wx, wy] of o.walk) b.rect(wx, wy, 2, py0 - wy, T.PATH);
  b.rect(o.x - 2, o.y + 3, 16, py0 - o.y - 3, T.PATH);
  const st = b.building("station", o.x, o.y, 12, {
    sign: "station", wall: o.style === "log" ? "wood" : "cream", style: o.style === "log" ? "log" : undefined, roof: "#2c4a9a", doorW: 22, awning: "#2c4a9a", seed: o.x * 5 + o.y,
  });
  const scene = `station:${b.id}`;
  b.interact(st.door.tx, st.door.ty, "door", o.name, { to: scene, place: "station", name: o.name });
  b.places.push({ scene, kind: "station", name: o.name, door: st.door });
  b.label(st.door.tx, o.y - 1, o.name);
  // лавки та ліхтарі на пероні
  for (let x = px0 + 3; x < px1 - 3; x += 9) {
    if (Math.abs(x - st.door.tx) < 4) continue;
    if (b.isFree(x, py0, 2, 1)) b.add("bench", x, py0);
    if (b.isFree(x + 4, py0, 1, 1)) b.add("lamp", x + 4, py0);
  }
  return {
    y: o.railY * TILE, stopX: o.stopTx * TILE, platformY: (o.railY - 1) * TILE + 6,
    arrive: { x: (st.door.tx) * TILE + 8, y: (py0 + 1) * TILE + 8 },
  };
}

function rinkBoards(b, x0, y0, x1, y1, gaps) {
  const gap = (x, y) => gaps.some(([gx, gy]) => gx === x && gy === y);
  for (let x = x0; x <= x1; x++) {
    if (!gap(x, y0)) b.add("board", x, y0);
    if (!gap(x, y1)) b.add("board", x, y1);
  }
  for (let y = y0 + 1; y < y1; y++) {
    if (!gap(x0, y)) b.add("boardv", x0, y);
    if (!gap(x1, y)) b.add("boardv", x1, y);
  }
}

function fenceRect(b, x0, y0, x1, y1, gaps = []) {
  const gap = (x, y) => gaps.some(([gx, gy]) => gx === x && gy === y);
  for (let x = x0; x <= x1; x++) {
    if (!gap(x, y0) && b.isFree(x, y0, 1, 1)) b.add("fence", x, y0);
    if (!gap(x, y1) && b.isFree(x, y1, 1, 1)) b.add("fence", x, y1);
  }
  for (let y = y0 + 1; y < y1; y++) {
    if (!gap(x0, y) && b.isFree(x0, y, 1, 1)) b.add("fencev", x0, y);
    if (!gap(x1, y) && b.isFree(x1, y, 1, 1)) b.add("fencev", x1, y);
  }
}

function newBuilder(id, w, h) {
  const b = new MapBuilder(id, w, h, T.SNOW);
  b.houses = [];
  b.places = [];
  b.rand = rng(id.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  return b;
}

// ======================= AMELA =======================
function buildAmela() {
  const b = newBuilder("amela", 72, 66);
  // улицы
  b.rect(3, 12, 66, 2, T.PATH);
  b.rect(3, 48, 66, 2, T.PATH);
  b.rect(35, 12, 2, 38, T.PATH);
  b.rect(26, 16, 20, 16, T.PLAZA);
  b.path([[45, 25], [50, 25]], 2, T.PATH);
  b.ellipse(59, 26, 9.5, 6.5, T.ICE);
  b.path([[10, 14], [10, 24], [26, 24]], 2, T.PATH);
  b.path([[45, 30], [56, 34], [62, 40], [62, 48]], 2, T.PATH);

  // дома севера и юга
  const xs = [5, 12, 19, 47, 54, 61];
  let n = 1;
  for (const x of xs) {
    house(b, x, 7, n++);
    b.rect(x + 2, 10, 1, 2, T.PATH);
  }
  for (const x of xs) {
    house(b, x, 43, n++);
    b.rect(x + 2, 46, 1, 2, T.PATH);
  }
  // кафе и лавка на площади
  shopBuilding(b, "cafe", 27, 16, "Кафе «Кориця»");
  shopBuilding(b, "shop", 38, 16, "Крамниця «Сніжинка»", { souv: "amela" });
  b.add("xtree", 34, 24);
  b.add("stall", 27, 27, {});
  b.add("stall", 42, 27, {});
  b.add("bench", 29, 22); b.add("bench", 41, 22);
  b.add("bench", 30, 30); b.add("bench", 40, 30);
  for (const [x, y] of [[26, 16], [45, 16], [26, 31], [45, 31], [33, 21], [38, 21]]) if (b.isFree(x, y, 1, 1)) b.add("lamp", x, y);
  b.add("snowman", 32, 27); b.add("snowman", 39, 28);
  // пруд
  b.add("bench", 52, 19); b.add("bench", 62, 18); b.add("bench", 56, 33);
  b.add("snowman", 49, 22); b.add("lamp", 50, 21); b.add("lamp", 67, 22); b.add("lamp", 50, 31);
  b.label(59, 19, "Замерзлий ставок");
  for (const [x, y] of [[54, 23], [64, 29]]) { b.add("icehole", x, y); b.interact(x, y, "fish", "Порибалити", {}, 12); }
  b.add("mailbox", 33, 14);
  b.interact(33, 15, "post", "Поштова скринька: взяти посилку", {}, 14);
  // парк на западе
  b.add("woodpile", 6, 18); b.add("snowman", 14, 20); b.add("bench", 16, 25);
  b.label(12, 16.6, "Вівчарки шукають друга");
  b.add("sleigh", 20, 18); b.add("sign", 24, 23);
  b.add("boulder", 5, 30); b.add("rock", 20, 34);
  lampsAlong(b, [4, 9, 16, 23, 30, 41, 46, 52, 59, 66], 14);
  lampsAlong(b, [4, 9, 16, 23, 30, 41, 46, 52, 59, 66], 47);
  lampsAlong(b, [34, 37], 35); lampsAlong(b, [34, 37], 42);
  // вокзал і залізниця на півдні
  const rail = station(b, { x: 30, y: 50, platform: [3, 54, 66], railY: 58, stopTx: 16, name: "Вокзал «Amela»", walk: [[28, 49], [42, 49]] });

  forestBorder(b, 3);
  b.scatter("pine", 16, 3, 60, 69, 63, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("pine", 45, 3, 15, 25, 42, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("pine", 25, 46, 34, 69, 42, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("bush", 20, 3, 14, 69, 46, (t) => t === T.SNOW);
  b.scatter("pine", 10, 3, 3, 69, 7, (t) => t === T.SNOW, (r) => ({ v: 2 }));

  return b.build({
    name: "Amela",
    spawn: { x: 35.5 * TILE, y: 32.5 * TILE },
    houses: b.houses, places: b.places,
    // вівчарки в парку на заході — їх можна приручити
    npcSpawns: [
      { kind: "shepherd", tame: true, x: 10 * TILE, y: 21 * TILE, bounds: [4 * TILE, 17 * TILE, 23 * TILE, 33 * TILE] },
      { kind: "shepherd", tame: true, x: 17 * TILE, y: 28 * TILE, bounds: [4 * TILE, 17 * TILE, 23 * TILE, 33 * TILE] },
    ],
    rail: { ...rail, dest: "winterfell", destName: "Northland" },
    jobs: {
      shovel: true,
      rink: { cps: [[52, 26], [59, 21], [66, 26], [59, 31]].map(([x, y]) => ({ x: x * TILE + 8, y: y * TILE + 8 })), reward: 5 },
    },
  });
}

// ======================= AURORA =======================
function buildAurora() {
  const D = 14; // на стільки рядів опущено нижнє селище (місце для парку й фінішу траси)
  const b = newBuilder("aurora", 72, 100 + D);
  b.rect(0, 0, 72, 10, T.SKY);
  for (let x = 0; x < 72; x++) b.add("fence", x, 10);
  // оглядовий майданчик: лавки дивляться на гори
  b.rect(24, 11, 22, 4, T.WOOD);
  b.add("telescope", 27, 11); b.add("telescope", 35, 11); b.add("telescope", 43, 11);
  b.add("bench", 30, 11, { face: "up" }); b.add("bench", 38, 11, { face: "up" });
  b.interact(27, 12, "telescope", "Дивитися на гори"); b.interact(35, 12, "telescope", "Дивитися на гори"); b.interact(43, 12, "telescope", "Дивитися на гори");
  b.label(35, 10, "Оглядовий майданчик");
  // фотозона та іглу
  b.add("igloo", 4, 12); b.add("snowman", 9, 12); b.add("photoframe", 13, 12); b.add("bench", 17, 13, { face: "up" });
  b.label(14, 11, "Фотозона");
  // вогнище
  b.add("campfire", 51, 12); b.add("bench", 50, 13, { face: "up" }); b.add("woodpile", 54, 12); b.add("sleigh", 47, 12);
  // верхня станція монорейки
  b.add("station", 58, 11);
  b.interact(61, 14, "station", "Монорейка: вниз", { dir: "down" }, 18);
  b.label(61, 8.6, "Станція «Вершина»");
  b.rect(3, 15, 66, 2, T.PATH);
  // ряд будівель: велике кафе з терасою, будинки, крамниця
  shopBuilding(b, "cafe", 3, 18, "Кафе «Сяйво»", { w: 9 });
  b.rect(7, 21, 1, 2, T.PATH);
  b.rect(12, 18, 5, 5, T.WOOD);
  b.add("f_table", 13, 19, { v: 1 }); b.add("f_chair", 12, 19, { v: 0, r: 3 }); b.add("f_chair", 15, 19, { v: 0, r: 1 });
  b.add("f_table", 13, 21, { v: 0 }); b.add("f_chair", 12, 21, { v: 0, r: 3 }); b.add("f_chair", 15, 21, { v: 0, r: 1 });
  b.add("heater", 16, 18); b.add("heater", 16, 22);
  b.label(14, 17.4, "Тераса");
  let n = 1;
  for (const x of [18, 38]) { house(b, x, 18, n++); b.rect(x + 2, 21, 1, 2, T.PATH); }
  shopBuilding(b, "shop", 25, 18, "Крамниця «Вершина»", { souv: "aurora" });
  b.rect(28, 21, 1, 2, T.PATH);
  for (const x of [50, 56, 62]) { house(b, x, 18, n++); b.rect(x + 2, 21, 1, 2, T.PATH); }
  b.rect(3, 23, 66, 2, T.PATH);
  b.rect(24, 15, 22, 2, T.WOOD);
  b.rect(34, 17, 3, 6, T.STAIRS);
  // ковзанка
  b.rect(24, 27, 24, 11, T.ICE);
  rinkBoards(b, 23, 26, 48, 38, [[35, 26], [36, 26], [35, 38], [36, 38]]);
  b.rect(35, 25, 2, 1, T.PATH);
  for (const [x, y] of [[22, 25], [49, 25], [22, 39], [49, 39], [22, 31], [49, 31]]) b.add("lamp", x, y);
  b.label(35.5, 25.5, "Ковзанка");
  b.add("bench", 52, 28); b.add("bench", 52, 33);
  // стежка в гори
  b.rect(66, 25, 4, 3, T.PATH);
  b.add("trailsign", 66, 28);
  b.interact(69, 27, "door", "Піти в похід: Гірська стежка", { to: "forest:aurora", place: "forest", name: "Гірська стежка" });
  b.places.push({ scene: "forest:aurora", kind: "forest", name: "Гірська стежка", door: { tx: 69, ty: 27 } });
  b.reserve(66, 25, 4, 3);
  b.label(67, 29.6, "Похід у гори");
  b.add("xtree", 58, 30);
  lampsAlong(b, [3, 10, 17, 24, 47, 54, 61, 68], 25);
  lampsAlong(b, [9, 24, 47, 55, 68], 17);
  // лижна база: прокат лиж і санок, верхня станція підйомника
  b.rect(3, 26, 15, 11, T.PLAZA);
  b.add("skirack", 4, 28); b.add("sledrack", 8, 28); b.add("stall", 11, 27);
  b.interact(5, 29, "rent", "Взяти лижі й з'їхати", { gear: "ski" }, 12);
  b.interact(9, 29, "rent", "Взяти санки й з'їхати", { gear: "sled" }, 12);
  b.label(9, 26, "Лижна база");
  b.add("liftstation", 16, 33);
  b.interact(17, 35, "lift", "Підйомник: вниз", { dir: "down" }, 14);
  b.label(17.5, 31.6, "Підйомник");
  b.add("snowman", 3, 34);

  // скелі та схил
  b.rect(0, 43, 72, 6, T.ROCK);
  for (let x = 0; x < 72; x++) { const d = Math.round(Math.sin(x * 0.4) * 1.5 + Math.sin(x * 0.13) * 1.2); b.rect(x, 42 + d, 1, 2, T.ROCK); b.rect(x, 48, 1, 2 + Math.max(0, d), T.ROCK); }
  b.rect(0, 55, 72, 3, T.ROCK);
  // лижна траса через ліс
  const trail = (y) => 9 + Math.round(Math.sin(y * 0.22) * 1.6);
  for (let y = 37; y <= 62; y++) b.rect(trail(y) - 4, y, 9, 1, T.PISTE);
  for (let y = 39; y <= 60; y += 3) { b.add("pole", trail(y) - 5, y, { v: 0 }); b.add("pole", trail(y) + 5, y, { v: 1 }); }
  // опори підйомника
  for (let y = 37; y <= 59; y += 5) b.add("liftpost", 17, y);
  b.reserve(16, 36, 3, 25);
  b.scatter("pine", 260, 0, 40, 72, 59, (t, x) => t === T.SNOW && (x < 16 || x > 19), (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("boulder", 20, 19, 40, 72, 59, (t) => t === T.SNOW);
  for (let y = 40; y < 59; y++) for (let x = 0; x < 72; x++) if (b.get(x, y) === T.SNOW && b.isFree(x, y, 1, 1) && (x < 16 || x > 19)) b.add(b.rand() < 0.75 ? "pine" : "bush", x, y, { v: Math.floor(b.rand() * 3) });

  // фініш траси, нижня станція підйомника, сувенірна крамниця
  b.rect(3, 63, 14, 3, T.PLAZA);
  b.label(9, 62.6, "Фініш");
  b.add("liftstation", 16, 61);
  b.interact(17, 63, "lift", "Підйомник: нагору", { dir: "up" }, 14);
  shopBuilding(b, "shop", 3, 67, "Сувеніри «Лижна траса»", { souv: "ski", wall: "navy", awning: "#3d7fd9" });
  b.rect(6, 70, 1, 2, T.PATH);
  b.rect(3, 72, 18, 2, T.PATH);
  b.rect(19, 64, 2, 10, T.PATH);

  // парк «Зоряний»
  b.path([[20, 66], [28, 64], [37, 66], [46, 64], [55, 66]], 2, T.PATH);
  b.path([[37, 66], [37, 83]], 2, T.PATH);
  b.path([[20, 73], [30, 76], [37, 76], [46, 78], [55, 76]], 2, T.PATH);
  b.ellipse(28, 70, 4.5, 2.6, T.ICE);
  b.add("gazebo", 44, 70);
  b.add("bench", 24, 66); b.add("bench", 31, 73); b.add("bench", 41, 66); b.add("bench", 48, 75);
  b.add("snowman", 33, 70); b.add("snowman", 52, 69);
  b.add("stall", 49, 61);
  b.add("xtree", 39, 71);
  for (const [x, y] of [[22, 64], [30, 63], [36, 63], [44, 63], [53, 64], [26, 74], [35, 78], [42, 76], [52, 78], [39, 69]]) if (b.isFree(x, y, 1, 1)) b.add("lamp", x, y);
  b.label(37, 61.4, "Парк «Зоряний»");
  b.label(30, 80.6, "Тут живуть лисиці");
  b.scatter("pine", 28, 21, 60, 56, 82, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("bush", 14, 21, 60, 56, 82, (t) => t === T.SNOW);

  // нижнє селище (опущене на D рядів)
  b.add("station", 58, 66 + D);
  b.interact(61, 69 + D, "station", "Монорейка: нагору", { dir: "up" }, 18);
  b.label(61, 63.5 + D, "Станція «Підніжжя»");
  b.rect(3, 70 + D, 66, 2, T.PATH);
  shopBuilding(b, "cafe", 29, 73 + D, "Кафе «Підніжжя»");
  b.rect(32, 76 + D, 1, 2, T.PATH);
  for (const x of [5, 11, 17, 39, 45, 51]) { house(b, x, 73 + D, n++); b.rect(x + 2, 76 + D, 1, 2, T.PATH); }
  b.rect(3, 78 + D, 66, 2, T.PATH);
  b.rect(26, 80 + D, 14, 9, T.PLAZA);
  b.add("xtree", 32, 82 + D);
  b.add("bench", 27, 86 + D); b.add("bench", 37, 86 + D);
  b.add("stall", 27, 81 + D); b.add("stall", 37, 81 + D);
  b.ellipse(14, 88 + D, 9, 5.5, T.ICE);
  b.add("bench", 6, 82 + D); b.add("snowman", 20, 82 + D); b.label(14, 82 + D, "Озеро");
  for (const [x, y] of [[10, 86 + D], [15, 90 + D], [19, 87 + D]]) { b.add("icehole", x, y); b.interact(x, y, "fish", "Порибалити", {}, 12); }
  b.add("mailbox", 55, 83 + D);
  b.interact(55, 84 + D, "post", "Поштова скринька: взяти посилку", {}, 14);
  b.add("mailbox", 46, 14);
  b.interact(46, 15, "post", "Поштова скринька: взяти посилку", {}, 14);
  for (const x of [44, 50, 56]) { house(b, x, 82 + D, n++); b.rect(x + 2, 85 + D, 1, 2, T.PATH); }
  b.rect(40, 87 + D, 29, 2, T.PATH);
  b.path([[39, 84 + D], [41, 87 + D]], 2, T.PATH);
  lampsAlong(b, [3, 9, 15, 21, 27, 37, 43, 49, 55, 65], 72 + D);
  lampsAlong(b, [3, 10, 25, 41, 48, 55, 62, 68], 80 + D);
  lampsAlong(b, [26, 39], 89 + D);
  forestBorder(b, 2);
  b.scatter("pine", 25, 2, 89 + D, 70, 98 + D, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("pine", 12, 50, 26, 70, 41, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));

  const trackX = 58 * TILE + 52;
  return b.build({
    name: "Aurora",
    spawn: { x: 61 * TILE + 8, y: (71 + D) * TILE },
    houses: b.houses, places: b.places,
    // руді лисиці в парку «Зоряний» — їх можна приручити
    npcSpawns: [
      { kind: "fox", tame: true, x: 26 * TILE, y: 68 * TILE, bounds: [21 * TILE, 62 * TILE, 55 * TILE, 81 * TILE] },
      { kind: "fox", tame: true, x: 49 * TILE, y: 72 * TILE, bounds: [21 * TILE, 62 * TILE, 55 * TILE, 81 * TILE] },
    ],
    backdrop: { rows: 10 },
    track: { x: trackX, y0: 13 * TILE, y1: (68 + D) * TILE },
    stations: { top: { x: 61 * TILE + 8, y: 15 * TILE + 4 }, bottom: { x: 61 * TILE + 8, y: (70 + D) * TILE + 4 } },
    lift: { x: 17 * TILE + 8, y0: 34 * TILE + 4, y1: 62 * TILE + 4, top: { x: 17 * TILE + 8, y: 36 * TILE + 2 }, bottom: { x: 17 * TILE + 8, y: 64 * TILE + 2 } },
    ski: { start: { x: trail(38) * TILE + 8, y: 38 * TILE + 8 }, endY: 62 * TILE + 8, trail, finish: { x: 9 * TILE + 8, y: 64 * TILE + 4 } },
    jobs: {
      shovel: true,
      rink: {
        cps: [[27, 29], [44, 29], [44, 36], [27, 36]].map(([x, y]) => ({ x: x * TILE + 8, y: y * TILE + 8 })),
        reward: 6,
      },
    },
  });
}

// ======================= NORTHLAND =======================
function buildNorthland() {
  const b = newBuilder("winterfell", 80, 74);
  // дороги
  b.rect(3, 14, 74, 2, T.PATH);
  b.rect(30, 22, 21, 11, T.PLAZA);
  b.rect(39, 14, 2, 8, T.PATH);
  b.path([[40, 33], [40, 44], [38, 52], [40, 60]], 2, T.PATH);
  b.path([[30, 27], [18, 27], [12, 32]], 2, T.PATH);
  b.path([[50, 28], [58, 31], [66, 36]], 2, T.PATH);
  b.rect(48, 39, 28, 2, T.PATH);
  b.path([[40, 44], [28, 46], [26, 48]], 2, T.PATH);
  // полярный круг
  b.decals.push({ type: "arctic", x0: 3, x1: 77, y: 34 });
  b.add("sign", 36, 33); b.label(36, 32.5, "Північне полярне коло 66°33′");

  // избушки
  let n = 1;
  for (const x of [5, 12, 19, 55, 62, 69]) { house(b, x, 9, n++, "log"); b.rect(x + 2, 12, 1, 2, T.PATH); }
  for (const x of [52, 59, 66]) { house(b, x, 36, n++, "log"); }
  // почта, сувенирная лавка, кафе
  shopBuilding(b, "post", 26, 9, "Пошта «Полярна»", { style: "log", wall: "wood", roof: "#a33a2f" });
  b.rect(29, 12, 1, 2, T.PATH);
  shopBuilding(b, "shop", 44, 9, "Сувеніри «Північний олень»", { style: "log", wall: "wood", roof: "#2c4a9a", souv: "winterfell" });
  b.rect(47, 12, 1, 2, T.PATH);
  shopBuilding(b, "cafe", 31, 19, "Кафе «Оленячий ріг»", { style: "log", wall: "wood", roof: "#3a5a3a" });
  b.add("xtree", 44, 25);
  b.add("bench", 33, 26); b.add("bench", 46, 30);
  b.add("campfire", 38, 29); b.add("bench", 37, 31);
  for (const [x, y] of [[30, 22], [50, 22], [30, 32], [50, 32]]) if (b.isFree(x, y, 1, 1)) b.add("lamp", x, y);

  // коты (чумы)
  const k1 = b.add("kota", 8, 22); b.add("campfire", 13, 25);
  b.interact(9, 24, "door", "Кота (намет)", { to: "kota:main", place: "kota", name: "Кота біля вогнища" });
  b.places.push({ scene: "kota:main", kind: "kota", name: "Кота біля вогнища", door: { tx: 9, ty: 24 } });
  b.reserve(9, 24, 1, 1);
  void k1;
  b.add("kota", 16, 33); b.add("campfire", 21, 35);
  b.add("kota", 4, 28);
  b.label(9, 21, "Саамська стоянка");

  // оленья ферма
  fenceRect(b, 4, 41, 24, 57, [[24, 47], [24, 48]]);
  b.add("woodpile", 6, 42); b.add("sleigh", 18, 43);
  b.interact(25, 47, "reindeer", "Погодувати оленів");
  b.label(14, 40, "Оленяча ферма");
  // хаски
  b.add("kennel", 29, 49); b.add("kennel", 33, 49); b.add("sleigh", 30, 53);
  b.label(32, 47.5, "Розплідник і притулок хаскі");
  b.interact(31, 51, "shelter", "Притулок для хаскі", {}, 18);
  // озеро
  b.ellipse(62, 51, 14, 8.5, T.ICE);
  const holes = [[55, 48], [60, 46], [66, 48], [57, 53], [63, 54], [69, 52]];
  for (const [x, y] of holes) { b.add("icehole", x, y); b.interact(x, y, "fish", "Порибалити", {}, 12); }
  b.add("woodpile", 74, 43); b.add("bench", 50, 44);
  b.label(62, 43, "Озеро Інарі");
  // стежка в ліс
  b.add("trailsign", 41, 60);
  b.interact(40, 61, "door", "Піти в похід: Лісова стежка", { to: "forest:winterfell", place: "forest", name: "Лісова стежка" });
  b.places.push({ scene: "forest:winterfell", kind: "forest", name: "Лісова стежка", door: { tx: 40, ty: 61 } });
  b.reserve(39, 61, 2, 1);
  b.label(41, 59.2, "Похід у ліс");
  lampsAlong(b, [4, 10, 17, 24, 33, 38, 42, 51, 58, 65, 72], 16);
  lampsAlong(b, [49, 56, 63, 70], 41);
  lampsAlong(b, [42], 40); lampsAlong(b, [38], 56);

  // вокзал і залізниця на півдні
  const rail = station(b, { x: 44, y: 60, platform: [3, 64, 74], railY: 68, stopTx: 26, name: "Вокзал «Northland»", walk: [], style: "log" });
  b.rect(40, 62, 2, 2, T.PATH);

  b.reserve(5, 42, 19, 15); // ферма — без деревьев
  b.reserve(27, 48, 11, 8);
  forestBorder(b, 3);
  b.scatter("pine", 70, 3, 16, 77, 61, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("bush", 15, 3, 16, 77, 61, (t) => t === T.SNOW);
  b.scatter("boulder", 6, 3, 16, 77, 61, (t) => t === T.SNOW);
  b.scatter("pine", 12, 3, 3, 77, 8, (t) => t === T.SNOW, (r) => ({ v: 2 }));

  return b.build({
    shelter: { x: 31 * TILE + 8, y: 52 * TILE + 8 },
    name: "Northland",
    rail: { ...rail, dest: "amela", destName: "Amela" },
    spawn: { x: 40 * TILE + 8, y: 58 * TILE },
    houses: b.houses, places: b.places,
    aurora: true,
    npcSpawns: [
      ...Array.from({ length: 6 }, (_, i) => ({ kind: "reindeer", x: (7 + i * 3) * TILE, y: (45 + (i % 3) * 3) * TILE, bounds: [5 * TILE, 42 * TILE, 23 * TILE, 56 * TILE] })),
      ...Array.from({ length: 3 }, (_, i) => ({ kind: "husky", x: (30 + i * 2) * TILE, y: 51 * TILE, bounds: [27 * TILE, 50 * TILE, 37 * TILE, 56 * TILE] })),
    ],
    jobs: {
      fish: true, post: true, shovel: true,
      rink: { cps: [[51, 51], [62, 44], [73, 51], [62, 58]].map(([x, y]) => ({ x: x * TILE + 8, y: y * TILE + 8 })), reward: 6 },
    },
  });
}

// ======================= ИНТЕРЬЕРЫ =======================
const NPC_LOOKS = {
  barista: { skin: 0, hair: 2, hairColor: 3, hat: "none", hatColor: 0, coat: "sweater", coatColor: 12, scarf: 0, pants: 11, boots: 12, glasses: "none" },
  baristaB: { skin: 3, hair: 0, hairColor: 0, hat: "beanie", hatColor: 14, coat: "sweater", coatColor: 4, scarf: -1, pants: 11, boots: 12, glasses: "round" },
  seller: { skin: 2, hair: 5, hairColor: 6, hat: "none", hatColor: 0, coat: "coat", coatColor: 3, scarf: 1, pants: 6, boots: 12, glasses: "none" },
  post: { skin: 1, hair: 0, hairColor: 5, hat: "ushanka", hatColor: 6, coat: "parka", coatColor: 6, scarf: 0, pants: 11, boots: 12, glasses: "round" },
  host: { skin: 1, hair: 5, hairColor: 6, hat: "santa", hatColor: 0, coat: "coat", coatColor: 8, scarf: 2, pants: 11, boots: 0, glasses: "none", g: "f" },
  cashier: { skin: 0, hair: 5, hairColor: 2, hat: "none", hatColor: 6, coat: "coat", coatColor: 6, scarf: 2, pants: 11, boots: 11, glasses: "round", g: "f" },
  conductor: { skin: 1, hair: 2, hairColor: 1, hat: "beanie", hatColor: 6, coat: "coat", coatColor: 6, scarf: 2, pants: 11, boots: 11, glasses: "none", g: "f" },
  driver: { skin: 2, hair: 0, hairColor: 4, hat: "ushanka", hatColor: 6, coat: "parka", coatColor: 6, scarf: 2, pants: 11, boots: 11, glasses: "none", g: "m" },
};

// ======================= ЗИМОВИЙ КАРНАВАЛ =======================
function buildCarnival() {
  const b = newBuilder("carnival", 98, 54);
  // площа й дорога від воріт
  b.rect(6, 6, 51, 41, T.PLAZA);
  b.rect(28, 47, 4, 7, T.PATH);
  // ворота
  b.add("carngate", 27, 47);
  b.label(30, 43.6, "Зимовий карнавал");

  // сцена: задник-екран, подіум (передня стінка тверда, сходинки з боків), ферми з колонками й прожекторами
  const SX = 23, SY = 6, SW = 12;
  b.add("stageback", SX, SY);
  b.add("stagefloor", SX, SY + 1);
  b.mark(SX + 1, SY + 5, SW - 2, 1, 1);
  b.add("stagetruss", SX - 1, SY + 5);
  b.mark(SX - 1, SY + 5, 1, 1, 1); b.mark(SX + SW, SY + 5, 1, 1, 1);
  b.label(SX + SW / 2, SY - 6.2, "Сцена");

  // велика ялинка посередині (на неї теж можна залізти)
  b.add("xtree", 28, 23);
  // карусель
  b.add("carousel", 9, 16);
  b.interact(11, 19, "carousel", "Покататися на каруселі", {}, 16);
  b.label(11.5, 12.4, "Карусель");
  // велике колесо огляду: під ним не ходимо (щоб не зникати за ним)
  const FX = 40, FY = 17;
  b.add("ferris", FX, FY);
  b.mark(FX + 1, FY - 6, 10, 6, 1);
  b.mark(FX, FY, 3, 2, 1); b.mark(FX + 9, FY, 3, 2, 1);
  b.interact(FX + 6, FY + 2, "ferris", "Сісти в кабінку колеса огляду", {}, 18);
  b.label(FX + 6, FY - 11.6, "Колесо огляду");
  // крижана гірка: вежа зліва, жолоб праворуч і льодяна доріжка на землі
  const GX = 7, GY = 31;
  b.add("iceslide", GX, GY);
  b.mark(GX, GY, 2, 2, 1); b.mark(GX + 2, GY, 5, 1, 1);
  b.rect(GX + 8, GY + 1, 7, 1, T.ICE);
  b.interact(GX + 1, GY + 2, "slide", "Піднятися й скотитися з гірки", {}, 14);
  b.reserve(GX + 7, GY + 1, 8, 1);
  b.label(GX + 4, GY - 4.6, "Крижана гірка");

  // тир: прилавок, огорожа й мішені
  b.add("tir", 38, 37);
  const targets = [];
  for (let i = 0; i < 6; i++) { b.add("ctarget", 39 + i, 32); targets.push({ x: (39 + i) * TILE + 8, y: 32 * TILE + 12 }); }
  for (let y = 32; y <= 36; y++) { b.add("railv", 38, y); b.add("railv", 45, y); }
  for (let x = 39; x <= 44; x++) b.add("railh", x, 31);
  b.label(41.5, 36.6, "Тир: влучте сніжкою (F)");
  // квести: дошка й ведуча
  b.add("questboard", 22, 40);
  b.label(23, 38.4, "Квести карнавалу");
  // сувенірна крамниця
  shopBuilding(b, "shop", 47, 39, "Сувеніри «Карнавал»", { souv: "carnival", wall: "pink", awning: "#ff5a8a" });
  // кіоски
  b.add("stall", 33, 41); b.interact(34, 43, "shop", "Какао й пряники", { shop: "cafe" }, 16);
  b.add("stall", 16, 38); b.add("stall", 50, 27);

  // ковзанка з хокейною розміткою, воротами й табло
  b.rect(59, 24, 15, 11, T.ICE);
  b.add("rinkmarks", 59, 24);
  rinkBoards(b, 58, 23, 74, 35, [[66, 35], [67, 35]]);
  b.add("hgoal", 59, 28, { v: 0 }); b.add("hgoal", 73, 28, { v: 1 });
  b.add("hscore", 64, 22);
  for (const [x, y] of [[57, 22], [75, 22], [57, 36], [75, 36], [75, 29], [57, 29]]) b.add("lamp", x, y);
  b.label(66, 18.6, "Ковзанка · хокей");
  b.add("bench", 60, 37); b.add("bench", 70, 37);
  b.add("stickrack", 63, 37);
  b.interact(64, 38, "hockey", "Хокей: взяти ключку", {}, 16);
  b.rect(66, 36, 2, 9, T.PATH);

  // гірка для лиж і санок з підйомником (схід)
  const trail = (y) => 84 + Math.round(Math.sin(y * 0.24) * 1.8);
  b.rect(77, 3, 18, 6, T.PLAZA);
  b.rect(76, 10, 21, 3, T.ROCK);
  for (let x = 76; x < 97; x++) { const d = Math.round(Math.sin(x * 0.5) * 1.2); b.rect(x, 9 + d, 1, 2, T.ROCK); }
  for (let y = 9; y <= 42; y++) b.rect(trail(y) - 4, y, 9, 1, T.PISTE);
  for (let y = 13; y <= 40; y += 3) { b.add("pole", trail(y) - 5, y, { v: 0 }); b.add("pole", trail(y) + 5, y, { v: 1 }); }
  b.add("skirack", 78, 4); b.add("sledrack", 82, 4);
  b.interact(79, 5, "rent", "Взяти лижі й з'їхати", { gear: "ski" }, 12);
  b.interact(83, 5, "rent", "Взяти санки й з'їхати", { gear: "sled" }, 12);
  b.label(83, 2.6, "Старт траси");
  b.add("liftstation", 90, 4);
  b.interact(91, 6, "lift", "Підйомник: вниз", { dir: "down" }, 14);
  for (let y = 9; y <= 39; y += 5) b.add("liftpost", 91, y);
  b.reserve(90, 7, 3, 35);
  b.rect(77, 43, 19, 4, T.PLAZA);
  b.add("liftstation", 90, 42);
  b.interact(91, 44, "lift", "Підйомник: нагору", { dir: "up" }, 14);
  b.label(91.5, 40.6, "Підйомник");
  b.label(84, 42.6, "Фініш");
  b.rect(56, 44, 21, 2, T.PATH);
  b.add("lanternpost", 79, 46); b.add("lanternpost", 88, 46); b.add("lanternpost", 79, 7); b.add("lanternpost", 88, 7);
  b.scatter("pine", 180, 76, 11, 97, 42, (t, x) => t === T.SNOW && (x < 90 || x > 92), (r) => ({ v: Math.floor(r() * 3) }));

  // паперові ліхтарики довкола площі (квест «Запали ліхтарики»)
  const lanterns = [[15, 11], [37, 12], [53, 22], [54, 34], [19, 45], [6, 25]];
  for (const [x, y] of lanterns) b.add("clantern", x, y);
  for (const [x, y] of [[21, 14], [37, 14], [21, 33], [36, 33], [31, 45], [9, 42], [55, 12]]) if (b.isFree(x, y, 1, 1)) b.add("lanternpost", x, y);
  for (const [x, y] of [[23, 27], [33, 27], [23, 20], [33, 20]]) b.add("bench", x, y);
  b.add("snowman", 19, 18); b.add("snowman", 36, 29); b.add("snowman", 16, 35);
  forestBorder(b, 3);
  b.scatter("pine", 30, 3, 3, 76, 51, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("bush", 14, 3, 3, 76, 51, (t) => t === T.SNOW);
  const P = (x, y) => ({ x: x * TILE + 8, y: y * TILE + 8 });
  return b.build({
    name: "Карнавал",
    spawn: { x: 30 * TILE, y: 51 * TILE },
    houses: b.houses, places: b.places,
    fireworks: true,
    lift: { x: 91 * TILE + 8, y0: 5 * TILE + 4, y1: 43 * TILE + 4, top: { x: 91 * TILE + 8, y: 7 * TILE + 8 }, bottom: { x: 91 * TILE + 8, y: 45 * TILE + 8 } },
    ski: { start: { x: trail(10) * TILE + 8, y: 10 * TILE + 8 }, endY: 42 * TILE + 8, trail, finish: { x: 84 * TILE + 8, y: 44 * TILE + 8 } },
    carnival: {
      stage: [SX * TILE, (SY + 1) * TILE, (SX + SW) * TILE, (SY + 5) * TILE],
      slide: { x: GX * TILE, y: GY * TILE },
      targets,
      lanterns: lanterns.map(([x, y]) => ({ tx: x, ty: y, ...P(x, y) })),
      area: [7, 7, 56, 45],
      // хокей: межі льоду для шайби (пікселі), ворота посередині лівого й правого борту
      rink: { x0: 59 * TILE + 2, y0: 24 * TILE + 3, x1: 74 * TILE - 2, y1: 35 * TILE - 3, cx: 66.5 * TILE, cy: 29 * TILE, goal: 15, depth: 13, area: [57 * TILE, 22 * TILE, 76 * TILE, 39 * TILE] },
    },
    // гірлянди між ліхтариками (над площею)
    garlands: lanterns.map(([x, y], i) => { const [x2, y2] = lanterns[(i + 1) % lanterns.length]; return [x * TILE + 12, y * TILE - 18, x2 * TILE + 12, y2 * TILE - 18]; }),
    npcSpawns: [
      { kind: "person", x: 25 * TILE + 8, y: 41 * TILE + 10, look: NPC_LOOKS.host, name: "Ведуча Соломія", static: true, talk: "host" },
    ],
  });
}

// ======================= ВАГОН ПОТЯГА =======================
// scene "train:<звідки>:<номер рейсу>" — однаковий для всіх пасажирів одного рейсу.
// Справжній вагон: кабіна машиніста | салон з рядами крісел і проходом | тамбур з титаном і туалетом
function buildTrainCar(scene) {
  const [, from, idx] = scene.split(":");
  const W = 24, H = 9;
  const b = newBuilder("train_" + from, W, H);
  b.rect(0, 0, W, H, T.TFLOOR);
  b.rect(0, 0, W, 3, T.WALL);
  b.rect(1, 5, W - 2, 1, T.TCARPET);
  b.rect(0, 0, 1, H, T.BORDER); b.rect(W - 1, 0, 1, H, T.BORDER); b.rect(0, H - 1, W, 1, T.BORDER);
  // передній тамбур: двері в локомотив (кабіна машиніста — окрема частина потяга)
  b.interact(2, 3, "cabdoor", "Зайти в кабіну машиніста", { to: `traincab:${from}:${idx}` }, 16);
  for (const px of [3, 19]) {
    for (const y of [3, 4, 6, 7]) b.add("tpanel", px, y, { v: 0 });
    b.add("tdoor", px, 5);
  }
  // салон: у кожному ряду «крісло — столик — крісло» навпроти одне одного
  const groups = [];
  for (let g = 0; g < 5; g++) {
    const x = 4 + g * 3;
    groups.push(x);
    for (const y of [3, 6]) {
      b.add("tseat", x, y, { face: "right" }); b.add("tseat", x, y + 1, { face: "right" });
      b.add("ttable", x + 1, y);
      b.add("tseat", x + 2, y, { face: "left" }); b.add("tseat", x + 2, y + 1, { face: "left" });
    }
  }
  // задній тамбур: титан, провідниця, вихід на перон
  b.add("ttitan", 20, 3);
  const dx = 21;
  b.set(dx, H - 1, T.DOOR); b.reserve(dx, H - 2, 1, 1);
  b.interact(dx, H - 1, "exit", "Вийти на перон", {}, 12);
  return b.build({
    name: "Потяг до " + (from === "amela" ? "Northland" : "Amela"),
    interior: "train", train: { from, groups },
    wallColor: "#e3e7ee",
    spawn: { x: dx * TILE + 8, y: (H - 2) * TILE + 8 },
    npcSpawns: [
      { kind: "person", x: 21 * TILE + 8, y: 4 * TILE + 10, look: NPC_LOOKS.conductor, name: "Провідниця Галина", static: true, talk: "conductor" },
    ],
  });
}

// кабіна машиніста — окрема частина потяга (локомотив) із заокругленим носом
function buildTrainCab(scene) {
  const [, from, idx] = scene.split(":");
  const W = 10, H = 8;
  const b = newBuilder("traincab_" + from, W, H);
  b.rect(0, 0, W, H, T.TCAB);
  b.rect(0, 0, W, 3, T.WALL);
  b.rect(0, 0, 1, H, T.BORDER); b.rect(W - 1, 0, 1, H, T.BORDER); b.rect(0, H - 1, W, 1, T.BORDER);
  b.rect(1, 3, 1, 4, T.BORDER);                  // пульт уздовж носа
  b.set(2, 3, T.BORDER); b.set(2, 6, T.BORDER);   // заокруглення
  b.add("tseat", 3, 4, { face: "left", v: 1 });  // крісло машиніста
  b.add("tseat", 3, 5, { face: "left", v: 1 });  // крісло помічника — можна сісти
  b.interact(8, 3, "cabback", "Повернутися у вагон", { to: `train:${from}:${idx}` }, 16);
  return b.build({
    name: "Кабіна машиніста",
    interior: "train", train: { from, cab: true },
    wallColor: "#d8dde6",
    spawn: { x: 8 * TILE + 8, y: 4 * TILE + 8 },
    npcSpawns: [
      { kind: "person", x: 3 * TILE + 8, y: 4 * TILE + 12, look: NPC_LOOKS.driver, name: "Машиніст Тарас", static: true, talk: "driver", sit: true, dir: 1 },
    ],
  });
}

function interiorShell(id, W, H, opts) {
  const b = newBuilder(id, W, H);
  b.rect(0, 0, W, H, opts.floor || T.WOOD);
  b.rect(0, 0, W, 3, T.WALL);
  b.rect(0, 0, 1, H, T.BORDER);
  b.rect(W - 1, 0, 1, H, T.BORDER);
  b.rect(0, H - 1, W, 1, T.BORDER);
  const dx = Math.floor(W / 2);
  b.set(dx, H - 1, T.DOOR);
  b.reserve(dx, H - 2, 1, 1);
  b.interact(dx, H - 1, "exit", "Вийти надвір", {}, 12);
  const wins = [];
  for (const wx of opts.windows || []) wins.push({ x: wx * TILE + 2, y: 1 * TILE - 6, w: 28, h: 18 });
  return { b, dx, wins };
}

// ======================= ПОХІД У ЛІС =======================
// детермінований шум (однаковий у всіх гравців)
function hn(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, sc, s) {
  const fx = x / sc, fy = y / sc, x0 = Math.floor(fx), y0 = Math.floor(fy);
  const sm = (t) => t * t * (3 - 2 * t);
  const u = sm(fx - x0), v = sm(fy - y0);
  const a = hn(x0, y0, s), b = hn(x0 + 1, y0, s), c = hn(x0, y0 + 1, s), d = hn(x0 + 1, y0 + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// плавна крива через опорні точки (Катмулл—Ром)
function curve(pts, step = 0.25) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let t = 0; t < 1; t += step) {
      const t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function stroke(b, pts, w, tile, onTile) {
  const r = (w - 1) / 2;
  for (const [x, y] of pts) for (let j = Math.floor(y - r); j <= Math.ceil(y + r); j++) for (let i = Math.floor(x - r); i <= Math.ceil(x + r); i++) {
    if ((i - x) ** 2 + (j - y) ** 2 > (r + 0.35) ** 2) continue;
    if (onTile) onTile(i, j); else b.set(i, j, tile);
  }
}

function buildForest(key) {
  const aur = key === "aurora";
  const SEED = aur ? 71 : 37;
  const W = 84, H = 72;
  const b = newBuilder("forest_" + key, W, H);
  // ---- небо, гора й обрив ----
  b.rect(0, 0, W, 5, T.SKY);
  const cliff = [];
  for (let x = 0; x < W; x++) {
    let cy = 10 + Math.round(2.5 * Math.sin(x * 0.11) + 1.5 * Math.sin(x * 0.29 + 1));
    if (x >= 16 && x <= 27) cy = 12;           // рівна стіна під водоспадом
    if (x >= 61 && x <= 75) cy = 13;           // глибока скеля під оглядовим уступом
    if (x >= 38 && x <= 50) cy = aur ? 12 : 11; // хатинка / печера біля підніжжя
    cliff[x] = cy;
  }
  // плавний обрис скелі без різких провалів
  for (let x = 1; x < W; x++) cliff[x] = Math.max(cliff[x], cliff[x - 1] - 1);
  for (let x = W - 2; x >= 0; x--) cliff[x] = Math.max(cliff[x], cliff[x + 1] - 1);
  for (let x = 0; x < W; x++) {
    const cy = cliff[x];
    b.rect(x, 5, 1, cy - 5, T.ROCK);
    // кам'яні виступи біля підніжжя
    if (hn(x, cy, SEED + 4) < 0.18 && !(x >= 14 && x <= 29) && !(x >= 38 && x <= 50) && !(x >= 60 && x <= 76)) b.add("rock", x, cy);
  }
  // ---- водоспад, чаша й річка ----
  const WF = 20, wcy = cliff[WF];
  b.add("frozenfall", WF, wcy - 1, { hgt: wcy - 5 });
  b.ellipse(21.5, wcy + 1.6, 4.2, 2.4, T.ICE);
  const river = curve([[21.5, wcy + 2], [23.5, 18], [20, 24], [22.5, 30], [29, 36], [38, 40], [47, 44], [54, 50], [60, 56], [68, 59], [76, 62], [86, 64]], 0.12);
  river.forEach(([x, y], i) => stroke(b, [[x, y]], i % 40 < 20 ? 3 : 4, T.ICE));
  const isRiver = (x, y) => b.get(x, y) === T.ICE;

  // ---- кільцева стежка з мостами ----
  const route = [[42, 71], [42, 66], [36, 62], [28, 60], [18, 55], [12, 48], [12, 42], [14, 34], [15, 26], [16, 20], [22, 20], [29, 20], [36, 17], [44, 16.5], [53, 18], [61, 17], [68, 15], [71, 20], [69, 27], [65, 34], [60, 41], [55, 47], [51, 53], [47, 60], [44, 65], [42, 66]];
  const trail = curve(route, 0.1);
  stroke(b, trail, 2, null, (i, j) => {
    const t = b.get(i, j);
    if (t === T.ICE) b.set(i, j, T.WOOD);            // місток через річку
    else if (t === T.SNOW) b.set(i, j, T.TRAIL);
  });
  // перила мостів
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (b.get(x, y) !== T.WOOD) continue;
    if (isRiver(x, y - 1) && b.isFree(x, y - 1, 1, 1)) b.add("railh", x, y - 1);
    if (isRiver(x, y + 1) && b.isFree(x, y + 1, 1, 1)) b.add("railh", x, y + 1);
    if (isRiver(x - 1, y) && b.isFree(x - 1, y, 1, 1)) b.add("railv", x - 1, y);
    if (isRiver(x + 1, y) && b.isFree(x + 1, y, 1, 1)) b.add("railv", x + 1, y);
  }
  // сходи на оглядовий уступ
  b.rect(65, 7, 9, 3, T.WOOD);
  b.rect(68, 10, 2, 4, T.STAIRS);
  b.reserve(67, 13, 4, 3);
  const ledgeY = 8;

  // ---- точки маршруту ----
  const pois = aur
    ? [["Гірська галявина", 25, 58], ["Вогнище під ялинами", 9, 39], ["Замерзлий водоспад", 16, 18], ["Печера в скелі", 44, 14], ["Оглядова скеля", 69, ledgeY]]
    : [["Годівниця на галявині", 25, 58], ["Вогнище під ялинами", 9, 39], ["Замерзлий водоспад", 16, 18], ["Хатинка лісника", 44, 16], ["Оглядова скеля", 69, ledgeY]];
  // галявини неправильної форми
  const clearing = (cx, cy, r) => {
    for (let y = cy - r - 2; y <= cy + r + 2; y++) for (let x = cx - r - 2; x <= cx + r + 2; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.2);
      if (d < r * (0.7 + 0.6 * vnoise(x, y, 3, SEED + 9)) && b.get(x, y) === T.SNOW) b.reserve(x, y, 1, 1);
    }
  };
  clearing(25, 58, 8); clearing(9, 39, 4); clearing(15, 18, 3); clearing(44, 16, 5);
  // галявина з годівницею
  b.add("feeder", 24, 56); b.add("stump", 29, 55); b.add("stump", 20, 60); b.add("bush", 31, 61);
  // вогнище з колодами довкола
  b.add("campfire", 9, 39);
  b.add("logseat", 8, 41, { face: "up" }); b.add("logseat", 8, 37, { face: "down" }); b.add("logseat", 5, 39, { face: "right" });
  b.add("woodpile", 5, 36);
  // лавка-колода з видом на водоспад
  b.add("logseat", 13, 18, { face: "right" });
  if (aur) {
    b.add("cave", 43, cliff[44] - 2);
    b.add("lanternpost", 41, 15); b.add("sledrack", 47, 15);
  } else {
    b.add("building", 42, 12, { kind: "cabin", w: 5, h: 3, style: "log", wall: "wood", roof: "#3a5a3a", key: "forest_hut_" + key, seed: 3 });
    b.add("woodpile", 48, 14); b.add("sleigh", 38, 14); b.add("lanternpost", 47, 16);
  }
  // уступ
  b.add("telescope", 71, 7); b.add("logseat", 66, 7, { face: "up" });
  b.interact(71, 8, "telescope", "Дивитися з оглядової скелі");
  pois.forEach(([nm, x, y], i) => b.label(x, y - (i === 4 ? 2.6 : i === 3 ? (aur ? 3.4 : 5.2) : i === 2 ? 4.6 : 3.6), nm));

  // ліхтарики вздовж стежки
  for (let i = 30; i < trail.length; i += 70) {
    const [x, y] = trail[i];
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const tx = Math.round(x + dx), ty = Math.round(y + dy);
      if (b.get(tx, ty) === T.SNOW && b.isFree(tx, ty, 1, 1)) { b.add("lanternpost", tx, ty); break; }
    }
  }

  // ---- вихід ----
  b.rect(41, 66, 3, 6, T.TRAIL);
  b.interact(42, 70, "exit", "Повернутися в селище", {}, 14);
  b.add("trailsign", 44, 68);
  b.label(42, 67.4, aur ? "Гірська стежка" : "Лісова стежка");
  b.reserve(40, 67, 5, 5);

  // ---- ліс: густий ельник, березові гаї, кам'яні брили ----
  for (let y = 5; y < H; y++) for (let x = 0; x < W; x++) {
    if (b.get(x, y) !== T.SNOW || !b.isFree(x, y, 1, 1)) continue;
    let nearRiver = false;
    for (let dy = -2; dy <= 2 && !nearRiver; dy++) for (let dx = -2; dx <= 2; dx++) if (isRiver(x + dx, y + dy)) { nearRiver = true; break; }
    if (nearRiver) { const rr = hn(x, y, SEED); if (rr < 0.08) b.add("bush", x, y); else if (rr < 0.1) b.add("rock", x, y); continue; }
    const edge = x < 2 || x > W - 3 || y > H - 3;
    const dens = vnoise(x, y, 9, SEED);
    const birchZone = vnoise(x, y, 13, SEED + 7) > 0.6;
    const r = hn(x, y, SEED + 1);
    // купки валунів замість кам'яних «стін»
    if (!edge && vnoise(x, y, 5, SEED + 3) > 0.8 && y > cliff[x] + 4) {
      if (r < 0.35 && b.isFree(x, y, 2, 1) && b.get(x + 1, y) === T.SNOW) b.add("boulder", x, y);
      else if (r < 0.6) b.add("rock", x, y);
      continue;
    }
    if (edge || dens > 0.45) { if (r < 0.88) b.add(birchZone && r < 0.3 ? "birch" : "pine", x, y, { v: Math.floor(hn(x, y, 5) * 3) }); }
    else if (dens > 0.28) {
      if (r < 0.42) b.add(birchZone ? "birch" : "pine", x, y, { v: Math.floor(hn(x, y, 5) * 3) });
      else if (r < 0.47) b.add("bush", x, y);
    } else {
      if (r < 0.05) b.add("bush", x, y);
      else if (r < 0.07) b.add("stump", x, y);
      else if (r < 0.085) b.add("rock", x, y);
    }
    if (r > 0.995 && b.isFree(x, y, 2, 1) && b.get(x + 1, y) === T.SNOW) b.add("logseat", x, y, { face: "down" });
  }

  const zoo = [
    { kind: "reindeer", x: 26 * TILE, y: 59 * TILE, bounds: [19 * TILE, 54 * TILE, 31 * TILE, 63 * TILE] },
    { kind: "reindeer", x: 22 * TILE, y: 61 * TILE, bounds: [19 * TILE, 54 * TILE, 31 * TILE, 63 * TILE] },
    { kind: "hare", x: 28 * TILE, y: 57 * TILE, bounds: [20 * TILE, 53 * TILE, 31 * TILE, 63 * TILE] },
    { kind: "hare", x: 7 * TILE, y: 42 * TILE, bounds: [4 * TILE, 41 * TILE, 11 * TILE, 44 * TILE] },
    { kind: "hare", x: 46 * TILE, y: 18 * TILE, bounds: [40 * TILE, 15 * TILE, 50 * TILE, 21 * TILE] },
    { kind: "fox", x: 33 * TILE, y: 41 * TILE, bounds: [28 * TILE, 37 * TILE, 40 * TILE, 44 * TILE] },
  ];
  if (aur) zoo.splice(0, 2);
  return b.build({
    name: aur ? "Гірська стежка" : "Лісова стежка",
    forest: true,
    backdrop: { rows: 5 },
    pois: pois.map(([name, x, y]) => ({ x: x * TILE + 8, y: y * TILE + 8, name })),
    spawn: { x: 42 * TILE + 8, y: 68 * TILE + 8 },
    npcSpawns: zoo,
  });
}

export function buildInterior(scene, houseInfo) {
  const [kind, key] = scene.split(":");
  if (kind === "forest") return buildForest(key);
  if (kind === "train") return buildTrainCar(scene);
  if (kind === "traincab") return buildTrainCab(scene);
  const wallColors = ["#d8c49a", "#b9cfe0", "#e0b8b8", "#c6dcc0", "#e6d6f0", "#f0e0b0"];
  if (kind === "house") {
    const num = houseInfo ? houseInfo.num : 1;
    const { b, dx, wins } = interiorShell(scene, 12, 10, { windows: [2, 8] });
    return b.build({
      name: "Будинок №" + num, interior: "house", house: key,
      wallColor: wallColors[num % wallColors.length], wallWindows: wins,
      spawn: { x: dx * TILE + 8, y: 8 * TILE + 8 },
      floorArea: [1, 3, 10, 6],
    });
  }
  if (kind === "station") {
    // зал очікування: каса, табло відправлень, карта залізниці, лавки
    const { b, dx, wins } = interiorShell(scene, 18, 11, { windows: [12, 15], floor: T.CHECKER });
    b.add("counter", 1, 4, { w: 5 });
    b.interact(3, 5, "cashier", "Каса", {}, 16);
    b.interact(9, 3, "timetable", "Табло відправлень", {}, 22);
    b.interact(14, 3, "routemap", "Карта залізниці", {}, 20);
    for (const [x, y] of [[7, 6], [11, 6], [7, 8], [11, 8]]) b.add("bench", x, y, {});
    b.add("f_plant", 1, 8, { v: 1 }); b.add("f_plant", 16, 8, { v: 1 }); b.add("f_xtree", 16, 3);
    b.add("f_counter", 15, 6, { v: 2 }); // автомат із кавою
    b.add("f_rug", 8, 4, { v: 1 });
    return b.build({
      name: "Вокзал", interior: "station", wallColor: "#e6dcc6", wallWindows: wins,
      stationOf: key,
      spawn: { x: dx * TILE + 8, y: 9 * TILE + 8 },
      npcSpawns: [{ kind: "person", x: 3 * TILE + 8, y: 3 * TILE + 12, look: NPC_LOOKS.cashier, name: "Касирка Оля", static: true, talk: "cashier" }],
    });
  }
  if (kind === "cafe") {
    const { b, dx, wins } = interiorShell(scene, 16, 11, { windows: [11], floor: T.WOOD });
    b.add("counter", 2, 4, { w: 8 });
    b.add("menuboard", 4, 1);
    b.add("f_fireplace", 13, 3);
    b.add("f_xtree", 1, 3);
    b.add("f_table", 3, 7, { v: 1 }); b.add("f_chair", 2, 7, { v: 0, r: 3 }); b.add("f_chair", 5, 7, { v: 0, r: 1 });
    b.add("f_table", 9, 7, { v: 1 }); b.add("f_chair", 8, 7, { v: 1, r: 3 }); b.add("f_chair", 11, 7, { v: 1, r: 1 });
    b.add("f_sofa", 12, 5, { v: 0 }); b.add("f_rug", 12, 6, { v: 3 });
    b.add("f_plant", 14, 8); b.add("f_plant", 1, 9 - 1);
    b.interact(5, 5, "shop", "Меню кафе", { shop: "cafe" });
    b.interact(8, 3, "barista", "Робота: бариста");
    b.label(8, 1.4, "Робота: бариста");
    return b.build({
      name: "Кафе", interior: "cafe", wallColor: "#e9d3b0", wallWindows: wins, wallPattern: 1,
      spawn: { x: dx * TILE + 8, y: 9 * TILE + 8 },
      npcSpawns: [{ kind: "person", x: 4 * TILE + 8, y: 3 * TILE + 12, look: NPC_LOOKS.barista, name: "Бариста Мія", static: true }],
    });
  }
  if (kind === "shop") {
    const { b, dx, wins } = interiorShell(scene, 12, 9, { windows: [] });
    b.add("counter", 4, 4, { w: 4, v: 2 });
    b.add("shelfI", 1, 3); b.add("shelfI", 9, 3);
    b.add("f_gifts", 1, 6, { v: 1 }); b.add("f_bear", 10, 6); b.add("f_globe", 10, 5);
    b.add("f_rug", 5, 6, { v: 1 }); b.add("f_plant", 1, 7);
    b.interact(5, 5, "shop", "Купити одяг і меблі", { shop: "goods" });
    void wins;
    return b.build({
      name: "Крамниця", interior: "shop", wallColor: "#c6dcc0",
      spawn: { x: dx * TILE + 8, y: 7 * TILE + 8 },
      npcSpawns: [{ kind: "person", x: 5 * TILE + 8, y: 3 * TILE + 12, look: NPC_LOOKS.seller, name: "Продавчиня Айно", static: true }],
    });
  }
  if (kind === "post") {
    const { b, dx } = interiorShell(scene, 12, 9, { windows: [] });
    b.add("counter", 3, 4, { w: 5, v: 2 });
    b.add("shelfI", 1, 3, { v: "post" }); b.add("shelfI", 9, 3, { v: "post" });
    b.add("f_gifts", 10, 6, { v: 2 }); b.add("f_gifts", 1, 6, { v: 0 }); b.add("f_plant", 10, 7);
    b.interact(5, 5, "post", "Пошта: доставка посилок");
    return b.build({
      name: "Пошта", interior: "post", wallColor: "#b9cfe0",
      spawn: { x: dx * TILE + 8, y: 7 * TILE + 8 },
      npcSpawns: [{ kind: "person", x: 5 * TILE + 8, y: 3 * TILE + 12, look: NPC_LOOKS.post, name: "Листоноша Ойва", static: true }],
    });
  }
  if (kind === "kota") {
    const { b, dx } = interiorShell(scene, 11, 9, { windows: [], floor: T.HIDE });
    b.add("campfire", 5, 4);
    b.add("bench", 2, 3); b.add("bench", 7, 3); b.add("bench", 2, 6); b.add("bench", 7, 6);
    b.add("woodpile", 8, 7 - 0);
    return b.build({
      name: "Кота", interior: "kota", wallColor: "#8a7a64",
      spawn: { x: dx * TILE + 8, y: 7 * TILE + 8 },
    });
  }
  return null;
}

export function buildMap(id) {
  if (id === "amela") return buildAmela();
  if (id === "carnival") return buildCarnival();
  if (id === "aurora") return buildAurora();
  return buildNorthland();
}
