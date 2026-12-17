// Описание трёх карт и интерьеров
import { TILE, rng } from "./util.js";
import { MapBuilder, T } from "./world.js";

export const MAP_INFO = {
  amela: {
    name: "Amela",
    sub: "Затишне селище",
    desc: "Площа з величезною ялинкою, ярмарок, кафе «Кориця», замерзлий ставок. Робота: бариста, прибирання снігу, ковзанка, риболовля, пошта.",
    color: "#d63c3c",
  },
  aurora: {
    name: "Aurora",
    sub: "Монорейка в гори",
    desc: "Монорейка з видом на гори та північне сяйво. Нагорі — оглядовий майданчик, ковзанка й кафе. Робота: бариста, ковзанка, прибирання снігу, риболовля, пошта. Лижі, санки й походи в гори.",
    color: "#36e0a0",
  },
  winterfell: {
    name: "Winterfell",
    sub: "",
    desc: "Зрубні хатинки, саамські коти, олені й хаскі, полярне коло та підлідна риболовля. Робота: бариста, пошта, риболовля, ковзанка на озері, прибирання снігу, олені. Походи в ліс.",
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
  const b = newBuilder("amela", 72, 56);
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
  b.add("sleigh", 20, 18); b.add("sign", 24, 23);
  b.add("boulder", 5, 30); b.add("rock", 20, 34);
  lampsAlong(b, [4, 9, 16, 23, 30, 41, 46, 52, 59, 66], 14);
  lampsAlong(b, [4, 9, 16, 23, 30, 41, 46, 52, 59, 66], 47);
  lampsAlong(b, [34, 37], 35); lampsAlong(b, [34, 37], 42);

  forestBorder(b, 3);
  b.scatter("pine", 45, 3, 15, 25, 42, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("pine", 25, 46, 34, 69, 42, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("bush", 20, 3, 14, 69, 46, (t) => t === T.SNOW);
  b.scatter("pine", 10, 3, 3, 69, 7, (t) => t === T.SNOW, (r) => ({ v: 2 }));

  return b.build({
    name: "Amela",
    spawn: { x: 35.5 * TILE, y: 32.5 * TILE },
    houses: b.houses, places: b.places,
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
  b.add("f_table", 13, 19, { v: 1 }); b.add("f_chair", 12, 19, { v: 4 }); b.add("f_chair", 15, 19, { v: 2 });
  b.add("f_table", 13, 21, { v: 0 }); b.add("f_chair", 12, 21, { v: 4 }); b.add("f_chair", 15, 21, { v: 2 });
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

// ======================= WINTERFELL =======================
function buildWinterfell() {
  const b = newBuilder("winterfell", 80, 64);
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

  b.reserve(5, 42, 19, 15); // ферма — без деревьев
  b.reserve(27, 48, 11, 8);
  forestBorder(b, 3);
  b.scatter("pine", 70, 3, 16, 77, 61, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("bush", 15, 3, 16, 77, 61, (t) => t === T.SNOW);
  b.scatter("boulder", 6, 3, 16, 77, 61, (t) => t === T.SNOW);
  b.scatter("pine", 12, 3, 3, 77, 8, (t) => t === T.SNOW, (r) => ({ v: 2 }));

  return b.build({
    shelter: { x: 31 * TILE + 8, y: 52 * TILE + 8 },
    name: "Winterfell",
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
};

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
function buildForest(key) {
  const aur = key === "aurora";
  const W = 64, H = 56;
  const b = newBuilder("forest_" + key, W, H);
  const way = [[32, 54], [32, 48], [20, 46], [12, 44], [10, 36], [9, 25], [16, 14], [28, 10], [40, 8], [52, 14], [56, 24], [53, 37], [44, 46], [36, 50], [32, 50]];
  b.path(way, 2, T.TRAIL);
  const spots = [[12, 43], [9, 24], [28, 10], [52, 14], [53, 37]];
  const names = aur
    ? ["Печера", "Замерзлий водоспад", "Хатинка рятувальників", "Вогнище під скелею", "Оглядова скеля"]
    : ["Годівниця для звірів", "Замерзлий водоспад", "Хатинка лісника", "Галявина з вогнищем", "Оглядова скеля"];
  for (const [x, y] of spots) { b.ellipse(x, y, 5, 4, T.SNOW); b.reserve(x - 5, y - 4, 11, 9); }
  // точки маршруту
  const [s1, s2, s3, s4, s5] = spots;
  if (aur) b.add("cave", s1[0] - 2, s1[1] - 3); else { b.add("feeder", s1[0] - 1, s1[1] - 2); b.add("woodpile", s1[0] + 2, s1[1] - 2); }
  b.add("waterfall", s2[0] - 2, s2[1] - 4);
  b.add("building", s3[0] - 2, s3[1] - 5, { kind: "cabin", w: 5, h: 3, style: "log", wall: "wood", roof: aur ? "#a33a2f" : "#3a5a3a", key: "forest_" + key + "_hut", seed: aur ? 7 : 3 });
  b.add("campfire", s4[0], s4[1] - 1); b.add("bench", s4[0] - 1, s4[1] + 1, { face: "up" }); b.add("woodpile", s4[0] + 3, s4[1] - 2);
  b.add("boulder", s5[0] - 3, s5[1] - 2); b.add("boulder", s5[0] + 2, s5[1] - 2); b.add("telescope", s5[0], s5[1] - 2);
  b.interact(s5[0], s5[1] - 1, "telescope", "Дивитися з оглядової скелі");
  spots.forEach(([x, y], i) => { b.label(x, y - (i === 2 ? 6.4 : 4.4), names[i]); b.add("lamp", x + 4, y + 1); });
  // вихід
  b.rect(31, 52, 3, 4, T.TRAIL);
  b.interact(32, 54, "exit", "Повернутися в селище", {}, 14);
  b.add("trailsign", 34, 51);
  b.label(32, 50.6, aur ? "Гірська стежка" : "Лісова стежка");
  // густий ліс навколо
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (b.get(x, y) !== T.SNOW || !b.isFree(x, y, 1, 1)) continue;
    const r = b.rand();
    if (r < 0.8) b.add("pine", x, y, { v: Math.floor(b.rand() * 3) });
    else if (r < 0.92) b.add("bush", x, y);
  }
  const pois = spots.map(([x, y], i) => ({ x: x * TILE + 8, y: y * TILE + 8, name: names[i] }));
  const zoo = [];
  for (const [x, y] of spots) zoo.push({ kind: "hare", x: x * TILE, y: (y + 2) * TILE, bounds: [(x - 4) * TILE, (y - 2) * TILE, (x + 4) * TILE, (y + 3) * TILE] });
  if (!aur) zoo.push({ kind: "reindeer", x: (s1[0] + 3) * TILE, y: s1[1] * TILE, bounds: [(s1[0] - 4) * TILE, (s1[1] - 1) * TILE, (s1[0] + 4) * TILE, (s1[1] + 3) * TILE] });
  return b.build({
    name: aur ? "Гірська стежка" : "Лісова стежка",
    forest: true, pois,
    spawn: { x: 32 * TILE + 8, y: 51 * TILE + 8 },
    npcSpawns: zoo,
  });
}

export function buildInterior(scene, houseInfo) {
  const [kind, key] = scene.split(":");
  if (kind === "forest") return buildForest(key);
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
  if (kind === "cafe") {
    const { b, dx, wins } = interiorShell(scene, 16, 11, { windows: [11], floor: T.WOOD });
    b.add("counter", 2, 4, { w: 8 });
    b.add("menuboard", 4, 1);
    b.add("f_fireplace", 13, 3);
    b.add("f_xtree", 1, 3);
    b.add("f_table", 3, 7, { v: 1 }); b.add("f_chair", 2, 7, { v: 4 }); b.add("f_chair", 5, 7, { v: 2 });
    b.add("f_table", 9, 7, { v: 1 }); b.add("f_chair", 8, 7, { v: 5 }); b.add("f_chair", 11, 7, { v: 3 });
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
  if (id === "aurora") return buildAurora();
  return buildWinterfell();
}
