// Описание трёх карт и интерьеров
import { TILE, rng } from "./util.js";
import { MapBuilder, T } from "./world.js";

export const MAP_INFO = {
  amela: {
    name: "Amela",
    sub: "Затишне селище",
    desc: "Площа з величезною ялинкою, ярмарок, кафе «Кориця», замерзлий ставок. Робота: прибирання снігу.",
    color: "#d63c3c",
  },
  aurora: {
    name: "Aurora",
    sub: "Монорейка в гори",
    desc: "Монорейка з видом на гори та північне сяйво. Нагорі — оглядовий майданчик, ковзанка й кафе. Робота: катання на ковзанці, бариста.",
    color: "#36e0a0",
  },
  winterfell: {
    name: "Winterfell",
    sub: "",
    desc: "Зрубні хатинки, саамські коти, олені й хаскі, полярне коло та підлідна риболовля. Робота: пошта, риболовля, олені.",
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
  const o = b.building(kind, x, y, 7, {
    sign, doorW: 20, awning: kind === "cafe" ? "#d63c3c" : kind === "post" ? "#3d7fd9" : kind === "furn" ? "#a8642a" : "#4caf6a",
    wall: kind === "cafe" ? "cream" : kind === "post" ? "blue" : kind === "furn" ? "teal" : "white", seed: x * 3 + y, ...props,
  });
  const scene = `${kind}:${x}_${y}`;
  b.interact(o.door.tx, o.door.ty, "door", name, { to: scene, place: kind, name });
  b.label(o.door.tx, y - 1, name);
  b.places.push({ scene, kind, name, door: o.door });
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
  shopBuilding(b, "shop", 38, 16, "Крамниця «Сніжинка»");
  shopBuilding(b, "furn", 27, 7, "Меблі «Затишок»");
  b.rect(30, 10, 1, 2, T.PATH);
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
    jobs: { shovel: true },
  });
}

// ======================= AURORA =======================
function buildAurora() {
  const b = newBuilder("aurora", 72, 100);
  b.rect(0, 0, 72, 10, T.SKY);
  // ограждение смотровой
  for (let x = 0; x < 72; x++) b.add("fence", x, 10);
  // смотровая площадка
  b.rect(24, 11, 22, 4, T.WOOD);
  b.add("telescope", 27, 11); b.add("telescope", 35, 11); b.add("telescope", 43, 11);
  b.add("bench", 30, 11); b.add("bench", 38, 11);
  b.interact(27, 12, "telescope", "Дивитися на гори"); b.interact(35, 12, "telescope", "Дивитися на гори"); b.interact(43, 12, "telescope", "Дивитися на гори");
  b.label(35, 10, "Оглядовий майданчик");
  // верхняя станция монорельса
  b.add("station", 58, 11);
  b.interact(61, 14, "station", "Монорейка: вниз", { dir: "down" }, 18);
  b.label(61, 8.6, "Станція «Вершина»");
  // променад
  b.rect(3, 15, 66, 2, T.PATH);
  // ряд зданий (тот же уровень, что и каток)
  shopBuilding(b, "cafe", 4, 18, "Кафе «Сяйво»");
  shopBuilding(b, "furn", 25, 18, "Меблі «Вершина»");
  b.rect(28, 21, 1, 2, T.PATH);
  b.rect(7, 21, 1, 2, T.PATH);
  let n = 1;
  for (const x of [12, 18]) { house(b, x, 18, n++); b.rect(x + 2, 21, 1, 2, T.PATH); }
  for (const x of [50, 56, 62]) { house(b, x, 18, n++); b.rect(x + 2, 21, 1, 2, T.PATH); }
  b.rect(3, 23, 66, 2, T.PATH);
  b.rect(24, 15, 22, 2, T.WOOD);
  b.rect(34, 17, 3, 6, T.STAIRS);
  // каток (чуть ниже)
  b.rect(24, 27, 24, 11, T.ICE);
  rinkBoards(b, 23, 26, 48, 38, [[35, 26], [36, 26], [35, 38], [36, 38]]);
  b.rect(35, 25, 2, 1, T.PATH);
  for (const [x, y] of [[22, 25], [49, 25], [22, 39], [49, 39], [22, 31], [49, 31]]) b.add("lamp", x, y);
  b.label(35.5, 25.5, "Ковзанка");
  b.add("bench", 18, 28); b.add("bench", 18, 33); b.add("bench", 52, 28); b.add("bench", 52, 33);
  b.add("snowman", 14, 30); b.add("xtree", 58, 30);
  lampsAlong(b, [3, 10, 17, 24, 47, 54, 61, 68], 25);
  lampsAlong(b, [9, 16, 24, 47, 55, 68], 17);
  // скалы и склон
  b.rect(0, 43, 72, 6, T.ROCK);
  for (let x = 0; x < 72; x++) { const d = Math.round(Math.sin(x * 0.4) * 1.5 + Math.sin(x * 0.13) * 1.2); b.rect(x, 42 + d, 1, 2, T.ROCK); b.rect(x, 48, 1, 2 + Math.max(0, d), T.ROCK); }
  b.rect(0, 55, 72, 3, T.ROCK);
  b.scatter("pine", 260, 0, 40, 72, 63, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("boulder", 20, 0, 40, 72, 63, (t) => t === T.SNOW);
  // заполнить пустоты склона, чтобы туда не пройти
  for (let y = 40; y < 63; y++) for (let x = 0; x < 72; x++) if (b.get(x, y) === T.SNOW && b.isFree(x, y, 1, 1)) b.add(b.rand() < 0.75 ? "pine" : "bush", x, y, { v: Math.floor(b.rand() * 3) });

  // нижняя станция
  b.add("station", 58, 66);
  b.interact(61, 69, "station", "Монорейка: нагору", { dir: "up" }, 18);
  b.label(61, 63.5, "Станція «Підніжжя»");
  b.rect(3, 70, 66, 2, T.PATH);
  shopBuilding(b, "cafe", 29, 73, "Кафе «Підніжжя»");
  shopBuilding(b, "furn", 58, 73, "Меблі «Затишок»");
  b.rect(61, 76, 1, 2, T.PATH);
  b.rect(32, 76, 1, 2, T.PATH);
  for (const x of [5, 11, 17, 39, 45, 51]) { house(b, x, 73, n++); b.rect(x + 2, 76, 1, 2, T.PATH); }
  b.rect(3, 78, 66, 2, T.PATH);
  b.rect(26, 80, 14, 9, T.PLAZA);
  b.add("xtree", 32, 82);
  b.add("bench", 27, 86); b.add("bench", 37, 86);
  b.add("stall", 27, 81); b.add("stall", 37, 81);
  b.ellipse(14, 88, 9, 5.5, T.ICE);
  b.add("bench", 6, 82); b.add("snowman", 20, 82); b.label(14, 82, "Озеро");
  for (const x of [44, 50, 56]) { house(b, x, 82, n++); b.rect(x + 2, 85, 1, 2, T.PATH); }
  b.rect(40, 87, 29, 2, T.PATH);
  b.path([[39, 84], [41, 87]], 2, T.PATH);
  lampsAlong(b, [3, 9, 15, 21, 27, 37, 43, 49, 55, 65], 72);
  lampsAlong(b, [3, 10, 25, 41, 48, 55, 62, 68], 80);
  lampsAlong(b, [26, 39], 89);
  forestBorder(b, 2);
  b.scatter("pine", 25, 2, 89, 70, 98, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("pine", 18, 2, 26, 21, 41, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));
  b.scatter("pine", 12, 50, 26, 70, 41, (t) => t === T.SNOW, (r) => ({ v: Math.floor(r() * 3) }));

  const trackX = 58 * TILE + 52;
  return b.build({
    name: "Aurora",
    spawn: { x: 61 * TILE + 8, y: 71 * TILE },
    houses: b.houses, places: b.places,
    backdrop: { rows: 10 },
    track: { x: trackX, y0: 13 * TILE, y1: 68 * TILE },
    stations: { top: { x: 61 * TILE + 8, y: 15 * TILE + 4 }, bottom: { x: 61 * TILE + 8, y: 70 * TILE + 4 } },
    jobs: {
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
  shopBuilding(b, "shop", 44, 9, "Сувеніри «Північний олень»", { style: "log", wall: "wood", roof: "#2c4a9a" });
  b.rect(47, 12, 1, 2, T.PATH);
  shopBuilding(b, "cafe", 31, 19, "Кафе «Оленячий ріг»", { style: "log", wall: "wood", roof: "#3a5a3a" });
  shopBuilding(b, "furn", 34, 9, "Меблі «Лісова хата»", { style: "log", wall: "wood", roof: "#6a3a2a" });
  b.rect(37, 12, 1, 2, T.PATH);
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
  b.label(32, 47.5, "Розплідник хаскі");
  // озеро
  b.ellipse(62, 51, 14, 8.5, T.ICE);
  const holes = [[55, 48], [60, 46], [66, 48], [57, 53], [63, 54], [69, 52]];
  for (const [x, y] of holes) { b.add("icehole", x, y); b.interact(x, y, "fish", "Порибалити", {}, 12); }
  b.add("woodpile", 74, 43); b.add("bench", 50, 44);
  b.label(62, 43, "Озеро Інарі");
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
    name: "Winterfell",
    spawn: { x: 40 * TILE + 8, y: 58 * TILE },
    houses: b.houses, places: b.places,
    aurora: true,
    npcSpawns: [
      ...Array.from({ length: 6 }, (_, i) => ({ kind: "reindeer", x: (7 + i * 3) * TILE, y: (45 + (i % 3) * 3) * TILE, bounds: [5 * TILE, 42 * TILE, 23 * TILE, 56 * TILE] })),
      ...Array.from({ length: 3 }, (_, i) => ({ kind: "husky", x: (30 + i * 2) * TILE, y: 51 * TILE, bounds: [27 * TILE, 50 * TILE, 37 * TILE, 56 * TILE] })),
    ],
    jobs: { fish: true, post: true },
  });
}

// ======================= ИНТЕРЬЕРЫ =======================
const NPC_LOOKS = {
  barista: { skin: 0, hair: 2, hairColor: 3, hat: "none", hatColor: 0, coat: "sweater", coatColor: 12, scarf: 0, pants: 11, boots: 12, glasses: "none" },
  baristaB: { skin: 3, hair: 0, hairColor: 0, hat: "beanie", hatColor: 14, coat: "sweater", coatColor: 4, scarf: -1, pants: 11, boots: 12, glasses: "round" },
  seller: { skin: 2, hair: 5, hairColor: 6, hat: "none", hatColor: 0, coat: "coat", coatColor: 3, scarf: 1, pants: 6, boots: 12, glasses: "none" },
  post: { skin: 1, hair: 0, hairColor: 5, hat: "ushanka", hatColor: 6, coat: "parka", coatColor: 6, scarf: 0, pants: 11, boots: 12, glasses: "round" },
  carpenter: { skin: 2, hair: 3, hairColor: 1, hat: "beanie", hatColor: 12, coat: "sweater", coatColor: 13, scarf: -1, pants: 6, boots: 12, glasses: "none", g: "m" },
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

export function buildInterior(scene, houseInfo) {
  const [kind, key] = scene.split(":");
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
    b.add("f_table", 3, 7, { v: 1 }); b.add("f_chair", 2, 7); b.add("f_chair", 5, 7);
    b.add("f_table", 9, 7, { v: 1 }); b.add("f_chair", 8, 7); b.add("f_chair", 11, 7);
    b.add("f_sofa", 12, 5, { v: 0 }); b.add("f_rug", 12, 6, { v: 3 });
    b.add("f_plant", 14, 8); b.add("f_plant", 1, 9 - 1);
    b.interact(5, 5, "shop", "Меню кафе", { shop: "cafe" });
    b.interact(8, 3, "barista", "Робота: бариста");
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
  if (kind === "furn") {
    const { b, dx, wins } = interiorShell(scene, 14, 10, { windows: [3, 10], floor: T.WOOD });
    b.add("counter", 5, 4, { w: 4, v: 2 });
    b.add("f_sofa", 1, 3, { v: 2 }); b.add("f_armchair", 11, 3, { v: 1 }); b.add("f_lamp", 12, 3, { v: 1 });
    b.add("f_bed", 1, 6, { v: 3 }); b.add("f_table", 10, 6, { v: 1 }); b.add("f_chair", 12, 6, { v: 1 });
    b.add("f_rug", 5, 6, { v: 2 }); b.add("f_shelf", 10, 8 - 0, { v: 0 }); b.add("f_plant", 3, 8);
    b.interact(6, 5, "shop", "Купити меблі", { shop: "furniture" });
    return b.build({
      name: "Меблі", interior: "shop", wallColor: "#e8d2b0", wallWindows: wins, wallPattern: 1,
      spawn: { x: dx * TILE + 8, y: 8 * TILE + 8 },
      npcSpawns: [{ kind: "person", x: 6 * TILE + 8, y: 3 * TILE + 12, look: NPC_LOOKS.carpenter, name: "Столяр Матті", static: true }],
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
