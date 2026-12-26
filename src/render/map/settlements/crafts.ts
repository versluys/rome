// What a city builds for its trades and its soldiers (#352), one shape for each building and each people: barracks round a drill
// yard, a range with its targets, stables with a paddock, a market square, a granary, a shipyard's slip, a foundry and a forge.
// Each is told by what stands in its yard, not by a sign over it, and its houses are those of its people (kit.ts). What the
// second level adds is a shape of its own on the same floor. Original designs, map symbols far larger than life.
// No Babylon here, so tests and scripts can run it.
import type { FactionCode } from '../../../shared/hexmap';
import { B, C, flatRoof, horns, hull, S, V, type CraftPart } from './kit';
import { beam } from './mines';
import { rgb, Solid, type P3, type Rgb, type Shape } from './solid';
import { CHIMNEY, CHIMNEY2, FURNACES, MOLDS, STACK, THIRD } from './hearths';

interface Look { readonly wall: Rgb; readonly stone: Rgb; readonly door: Rgb; /** Trodden or paved yard. */ readonly yard: Rgb; /** The color of its people, for shields, banners and awnings. */ readonly cloth: Rgb; readonly trim: Rgb }
const LOOK: Record<FactionCode, Look> = {
  valley: { wall: V.wall, stone: V.stone, door: rgb('#4a382a'), yard: rgb('#cdb98d'), cloth: rgb('#b8382c'), trim: V.gold },
  southland: { wall: S.white, stone: S.mud, door: S.shade, yard: rgb('#dcbf86'), cloth: S.cloth, trim: S.gold },
  cascadia: { wall: C.log, stone: C.stone, door: C.door, yard: rgb('#a08d61'), cloth: C.green, trim: C.gold },
  basin: { wall: B.wall, stone: B.rock, door: B.black, yard: rgb('#d6d0be'), cloth: B.blue, trim: B.gold },
};
const TIMBER = rgb('#8a6137'), PALE = rgb('#c79f68'), HAY = rgb('#e0b64a'), HAY_LIT = rgb('#f0cf6c'), TURF = rgb('#7f9a4a'), TURF_LIT = rgb('#93ad58'), WHITE = rgb('#fffaf0'), RED = rgb('#c23a2b'), COAL = rgb('#2c2724'), BRICK = rgb('#a8664a'), BRICK_LIT = rgb('#c08262'), BRONZE = rgb('#d08a3c'), IRON = rgb('#8d959c');

/** A house of its people from one corner to the other, `h` high to the eaves. `along`: the way its ridge runs. */
function lodge(s: Solid, f: FactionCode, x0: number, x1: number, z0: number, z1: number, h: number, along: 'x' | 'z' = 'x'): void {
  const half = (along === 'x' ? z1 - z0 : x1 - x0) / 2, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, L = LOOK[f];
  s.footing(x0 - 0.03, x1 + 0.03, z0 - 0.03, z1 + 0.03, L.stone, 0.06);
  if (f === 'valley') s.box(x0, x1, 0, h, z0, z1, V.wall).gable(x0, x1, z0, z1, h, h + half * 0.8, along, V.roof, V.wall, 0.06);
  else if (f === 'basin') s.box(x0, x1, 0, h, z0, z1, B.wall).box(x0 - 0.02, x1 + 0.02, h - 0.07, h, z0 - 0.02, z1 + 0.02, B.blue).gable(x0, x1, z0, z1, h, h + half * 0.5, along, B.roof, B.wall, 0.05);
  else if (f === 'southland') { flatRoof(s, x0, x1, 0, h, z0, z1, S.white); const n = Math.max(1, Math.round((along === 'x' ? x1 - x0 : z1 - z0) / 0.62)), r = Math.min(0.2, half * 0.72); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; s.dome(along === 'x' ? x0 + (x1 - x0) * t : xm, along === 'x' ? zm : z0 + (z1 - z0) * t, r, h, r, S.sand, 7); } }
  else {
    const low = h * 0.62, y = low + half * 1.75;
    s.box(x0, x1, 0, low, z0, z1, C.log).gable(x0, x1, z0, z1, low, y, along, C.roof, C.plank, 0.08);
    if (along === 'x') { horns(s, x0 - 0.1, zm, y, 0.13, 'x', C.gold); horns(s, x1 + 0.1, zm, y, 0.13, 'x', C.gold); } else horns(s, xm, z0 - 0.1, y, 0.13, 'z', C.gold);
  }
}
/** Dark openings along a front that faces south. */
const doors = (s: Solid, f: FactionCode, xs: readonly number[], z: number, w: number, h: number): void => { for (const x of xs) s.door(x, z, w, 0.06, f === 'cascadia' ? h * 0.72 : h, LOOK[f].door, f !== 'cascadia'); };
/** A round plate that faces south: a shield or a target, in rings from the rim in. */
function disc(s: Solid, x: number, y: number, z: number, r: number, rings: readonly Rgb[], n = 10): void {
  rings.forEach((c, k) => { const q = r * (1 - k / rings.length); s.face(Array.from({ length: n }, (_, i): P3 => [x + q * Math.cos((2 * Math.PI * i) / n), y + q * Math.sin((2 * Math.PI * i) / n), z - 0.012 * k]), c, [x, y, z + 5]); });
}
/** A pole with a hanging banner in the color of its people. */
function standard(s: Solid, f: FactionCode, x: number, z: number, h: number): void {
  const { cloth, trim } = LOOK[f];
  s.drum(x, z, 0.035, 0.025, 0, h, 5, TIMBER).dome(x, z, 0.06, h, 0.1, trim, 5, 0.2).box(x - 0.2, x + 0.2, h - 0.12, h - 0.08, z - 0.05, z - 0.02, trim);
  s.face([[x - 0.17, h - 0.12, z - 0.05], [x + 0.17, h - 0.12, z - 0.05], [x + 0.17, h - 0.62, z - 0.05], [x, h - 0.74, z - 0.05], [x - 0.17, h - 0.62, z - 0.05]], cloth, [x, h, z + 5]).face([[x - 0.17, h - 0.3, z - 0.06], [x + 0.17, h - 0.3, z - 0.06], [x + 0.17, h - 0.4, z - 0.06], [x - 0.17, h - 0.4, z - 0.06]], trim, [x, h, z + 5]);
}
/** Posts and two rails from point to point. */
function fence(s: Solid, pts: readonly (readonly [number, number])[], c = PALE, h = 0.24): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.36));
    for (let k = i > 1 ? 1 : 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; s.box(x - 0.026, x + 0.026, 0, h, z - 0.026, z + 0.026, TIMBER, c); }
    for (const y of [h * 0.42, h * 0.82]) beam(s, [ax, y, az], [bx, y, bz], 0.017, c);
  }
}
/** A horse, seen from the side. `d`: 1 looks east, -1 west. */
function horse(s: Solid, x: number, z: number, d: 1 | -1, c: Rgb, mane: Rgb, grazes = false): void {
  const at = (u: number, y: number, v: number): P3 => [x + d * u, y, z + v], b = (u0: number, u1: number, y0: number, y1: number, w: number, k: Rgb): void => { s.box(Math.min(x + d * u0, x + d * u1), Math.max(x + d * u0, x + d * u1), y0, y1, z - w, z + w, k); };
  b(-0.17, 0.17, 0.17, 0.33, 0.055, c);
  for (const u of [-0.14, 0.13]) for (const v of [-0.035, 0.035]) s.box(x + d * u - 0.018, x + d * u + 0.018, 0.02, 0.18, z + v - 0.016, z + v + 0.016, c);
  const head: readonly [number, number] = grazes ? [0.31, 0.12] : [0.29, 0.47];
  beam(s, at(0.14, 0.28, 0), at(head[0] - 0.05, head[1], 0), 0.045, c); beam(s, at(head[0] - 0.05, head[1], 0), at(head[0] + 0.07, head[1] - 0.06, 0), 0.032, c);
  beam(s, at(0.1, 0.35, 0), at(head[0] - 0.09, head[1] + 0.05, 0), 0.02, mane); beam(s, at(-0.17, 0.31, 0), at(-0.23, 0.12, 0), 0.02, mane);
}
/** A heap: hay, grain, charcoal or ore. */
const heap = (s: Solid, x: number, z: number, r: number, h: number, c: Rgb, top: Rgb): Solid => s.drum(x, z, r, r * 0.55, 0.02, h * 0.68, 8, c, null).drum(x, z, r * 0.55, 0, h * 0.68, h, 8, top, null);
/** A stall: four poles, goods on a table, and a striped awning that slopes to the south. */
function stall(s: Solid, x: number, z: number, a: Rgb, goods: Rgb, w = 0.27): void {
  for (const i of [-1, 1]) for (const [k, h] of [[-0.18, 0.32], [0.18, 0.5]] as const) s.box(x + i * (w - 0.03) - 0.016, x + i * (w - 0.03) + 0.016, 0.04, h, z + k - 0.016, z + k + 0.016, TIMBER);
  const n = 5; for (let i = 0; i < n; i++) { const l = x - w + (2 * w * i) / n, r = l + (2 * w) / n; s.face([[l, 0.31, z - 0.23], [r, 0.31, z - 0.23], [r, 0.52, z + 0.21], [l, 0.52, z + 0.21]], i % 2 ? WHITE : a, [x, -1, z]); }
  s.box(x - w * 0.72, x + w * 0.72, 0.04, 0.17, z - 0.2, z + 0.02, TIMBER, goods);
}
function cart(s: Solid, x: number, z: number, load: Rgb): void {
  s.box(x - 0.2, x + 0.2, 0.13, 0.23, z - 0.1, z + 0.1, PALE, TIMBER).box(x - 0.16, x + 0.16, 0.23, 0.33, z - 0.07, z + 0.07, load);
  for (const v of [-0.115, 0.115]) disc(s, x, 0.12, z + v, 0.12, [TIMBER, PALE], 8);
  beam(s, [x + 0.2, 0.16, z], [x + 0.44, 0.06, z], 0.016, TIMBER);
}
const jar = (s: Solid, x: number, z: number, c: Rgb): Solid => s.drum(x, z, 0.03, 0.075, 0.03, 0.14, 6, c, null).drum(x, z, 0.075, 0.03, 0.14, 0.27, 6, c);
const yard = (c: Rgb, x: number, z: number): Solid => new Solid().footing(-x, x, -z, z, c, 0.035);

/** The color of ripe grain, for all of a granary's roofs: no house on the map has it, and none is round and pointed. */
const STRAW = rgb('#e8b23c'), STRAW_LIT = rgb('#f7d06a'), STRAW_DARK = rgb('#b98526');
/** A round store for grain on a stone foot that keeps it dry, under a high cap of straw, with a ladder to its hatch. `x`: its middle. */
function store(s: Solid, f: FactionCode, x: number): void {
  const z = 0.3, r = 0.38, { wall, stone, door, cloth, trim } = LOOK[f];
  s.drum(x, z, r * 1.12, r * 1.06, -0.5, 0.12, 12, stone);
  s.drum(x, z, r, r * 0.97, 0.12, 0.74, 12, wall, null).drum(x, z, r * 1.03, r * 1.03, 0.52, 0.62, 12, f === 'valley' ? stone : cloth, null);
  // The cap in two steps, wide at the eaves, so that it reads from above as well as from the side.
  s.drum(x, z, r * 1.34, r * 0.86, 0.68, 0.98, 12, STRAW, null).drum(x, z, r * 0.92, r * 0.1, 0.96, 1.36, 12, STRAW_LIT, null).drum(x, z, r * 1.36, r * 1.34, 0.64, 0.68, 12, STRAW_DARK, null).dome(x, z, 0.07, 1.33, 0.12, trim, 6, 0.2);
  s.door(x, z - r - 0.005, 0.2, 0.05, 0.24, door, true);
  for (const k of [-0.07, 0.07]) beam(s, [x + k, 0.02, z - r - 0.3], [x + k, 0.34, z - r - 0.02], 0.016, PALE);
}
/** The dark mouth of a hearth, in a frame. What burns in it is the map's to light (hearths.ts). */
const mouth = (s: Solid, x: number, z: number, w: number, y: number, h: number, frame: Rgb): Solid => s.door(x, z, w * 1.5, y, h * 1.28, frame, true).door(x, z - 0.012, w, y, h, COAL, true);
/** A smelting furnace, as each people builds it: brick with iron hoops, a clay beehive, field stone in a crib of logs, or white stone with a blue band. */
function furnace(s: Solid, f: FactionCode, [x, z, r, h]: readonly [number, number, number, number]): void {
  const { stone, wall, trim } = LOOK[f], foot = f === 'cascadia' ? C.stone : stone;
  if (f === 'valley') {
    s.box(x - r * 1.12, x + r * 1.12, -0.5, 0.13, z - r * 1.08, z + r * 1.08, foot).drum(x, z, r, r * 0.55, 0.13, h, 10, BRICK, COAL).drum(x, z, r * 0.72, r * 0.72, h - 0.07, h + 0.02, 10, BRICK_LIT, COAL);
    for (const [y, q] of [[0.36, 0.9], [0.66, 0.74]] as const) s.drum(x, z, r * q, r * q, h * y, h * y + 0.05, 10, IRON, null);
  } else if (f === 'southland') {
    s.drum(x, z, r * 1.2, r * 1.14, -0.5, 0.1, 12, S.sand).drum(x, z, r * 1.08, r * 1.02, 0.1, h * 0.36, 12, S.mud, null).dome(x, z, r * 1.02, h * 0.36, h * 0.44, S.white, 12).drum(x, z, r * 0.5, r * 0.4, h * 0.66, h, 10, S.mud, COAL).drum(x, z, r * 0.52, r * 0.5, h - 0.06, h + 0.02, 10, trim, COAL);
    s.drum(x, z, r * 1.1, r * 1.09, h * 0.3, h * 0.37, 12, S.cloth, null);
  } else if (f === 'cascadia') {
    s.drum(x, z, r * 1.24, r * 1.16, -0.5, 0.14, 7, foot).drum(x, z, r * 1.08, r * 0.64, 0.14, h * 0.94, 7, C.stone, COAL).drum(x, z, r * 0.8, r * 0.74, h * 0.9, h + 0.02, 7, rgb('#6f6a5f'), COAL);
    for (const a of [0, 1]) { const y = 0.2 + a * h * 0.34, q = r * (1.12 - a * 0.22); for (const k of [-1, 1]) { beam(s, [x - q * 1.25, y, z + k * q], [x + q * 1.25, y, z + k * q], 0.036, C.log); beam(s, [x + k * q, y + 0.07, z - q * 1.25], [x + k * q, y + 0.07, z + q * 1.25], 0.036, C.plank); } }
  } else {
    s.drum(x, z, r * 1.22, r * 1.22, -0.5, 0.07, 12, B.rock).drum(x, z, r * 1.1, r * 1.1, 0.07, 0.14, 12, B.stone).drum(x, z, r, r * 0.7, 0.14, h * 0.9, 12, wall, null).drum(x, z, r * 0.89, r * 0.86, h * 0.44, h * 0.54, 12, B.blue, null).drum(x, z, r * 0.86, r * 0.86, h * 0.88, h * 0.94, 12, B.stone, null).drum(x, z, r * 0.74, r * 0.74, h * 0.94, h + 0.02, 12, B.black, COAL);
  }
  mouth(s, x, z - r * 1.07, r * 0.72, 0.02, h * 0.32, f === 'valley' ? V.stone : f === 'southland' ? S.white : f === 'cascadia' ? C.log : B.blue);
}
/** A chimney as each people builds it. `y1`: its top. */
function chimney(s: Solid, f: FactionCode, x: number, z: number, w: number, y1: number, y0 = 0): void {
  if (f === 'valley') s.box(x - w, x + w, y0, y1, z - w, z + w, BRICK, COAL).box(x - w * 1.28, x + w * 1.28, y1 - 0.13, y1 - 0.04, z - w * 1.28, z + w * 1.28, V.stone).box(x - w * 1.12, x + w * 1.12, y1 - 0.04, y1, z - w * 1.12, z + w * 1.12, BRICK_LIT, COAL);
  else if (f === 'southland') { s.box(x - w, x + w, y0, y1 - 0.2, z - w, z + w, S.white).box(x - w * 1.2, x + w * 1.2, y1 - 0.24, y1 - 0.17, z - w * 1.2, z + w * 1.2, S.cloth); for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(x + a * w * 0.72 - 0.03, x + a * w * 0.72 + 0.03, y1 - 0.17, y1 - 0.03, z + b * w * 0.72 - 0.03, z + b * w * 0.72 + 0.03, S.sand); s.box(x - w * 1.1, x + w * 1.1, y1 - 0.04, y1, z - w * 1.1, z + w * 1.1, S.gold, COAL); }
  else if (f === 'cascadia') s.drum(x, z, w * 1.6, w * 1.05, y0 - 0.02, y1 - 0.06, 6, C.stone, COAL).drum(x, z, w * 1.32, w * 1.24, y1 - 0.12, y1, 6, rgb('#6f6a5f'), COAL);
  else s.drum(x, z, w * 1.15, w * 0.95, y0, y1 - 0.1, 10, B.wall, null).drum(x, z, w * 1.12, w * 1.1, y1 - 0.3, y1 - 0.2, 10, B.blue, null).drum(x, z, w * 1.3, w * 1.3, y1 - 0.1, y1, 10, B.stone, COAL);
}
/** Bars in a stack, `n` in its lowest row. */
function bars(s: Solid, x: number, z: number, n: number, a: Rgb, b: Rgb): void { for (let y = 0; y < n; y++) for (let k = 0; k < n - y; k++) s.box(x + k * 0.15 + y * 0.075, x + 0.115 + k * 0.15 + y * 0.075, 0.03 + y * 0.075, 0.095 + y * 0.075, z - 0.12, z + 0.12, (k + y) % 2 ? a : b); }
/** A breastplate on a post, as it is hung up to be fitted. */
function cuirass(s: Solid, x: number, z: number, metal: Rgb, trim: Rgb): void {
  s.box(x - 0.018, x + 0.018, 0, 0.52, z - 0.018, z + 0.018, TIMBER).box(x - 0.13, x + 0.13, 0.415, 0.445, z - 0.016, z + 0.016, TIMBER);
  s.drum(x, z, 0.075, 0.105, 0.17, 0.34, 8, metal, null).drum(x, z, 0.105, 0.05, 0.34, 0.44, 8, metal).drum(x, z, 0.09, 0.115, 0.11, 0.17, 8, trim, null).dome(x, z, 0.055, 0.49, 0.1, metal, 7, 0.3);
}
const MAKE: Record<CraftPart, (f: FactionCode) => Shape> = {
  // Quarters along the back, shields on their front, posts to strike at, and the standard in the middle of the yard.
  barracks: f => {
    const s = yard(LOOK[f].yard, 1.14, 0.88), { cloth, trim } = LOOK[f], sh = f === 'cascadia' ? 0.2 : 0.28;
    lodge(s, f, -1.08, 1.08, 0.4, 0.84, 0.46); doors(s, f, [-0.78, 0, 0.78], 0.4, 0.2, 0.32);
    for (const x of [-0.52, -0.26, 0.26, 0.52]) disc(s, x, sh, 0.37, 0.115, [trim, cloth, cloth, trim], 8);
    for (const x of [-0.62, -0.3, 0.3, 0.62]) { s.box(x - 0.035, x + 0.035, 0, 0.36, -0.12, -0.05, TIMBER, PALE); s.box(x - 0.13, x + 0.13, 0.24, 0.285, -0.105, -0.065, PALE); }
    standard(s, f, 0, -0.35, 1.5);
    return s.out;
  },
  // Two more wings close the yard, with a gate between them.
  barracks2: f => {
    const s = new Solid(), { cloth, trim, wall } = LOOK[f], sh = f === 'cascadia' ? 0.17 : 0.26;
    for (const k of [-1, 1]) { lodge(s, f, Math.min(k * 0.74, k * 1.1), Math.max(k * 0.74, k * 1.1), -0.84, 0.3, 0.42, 'z'); disc(s, k * 0.92, sh, -0.87, 0.13, [trim, cloth, cloth, trim], 8); }
    for (const k of [-1, 1]) s.box(k * 0.3 - 0.06, k * 0.3 + 0.06, 0, 0.62, -0.84, -0.72, wall).box(Math.min(k * 0.36, k * 0.74), Math.max(k * 0.36, k * 0.74), 0, 0.26, -0.82, -0.74, wall);
    return s.box(-0.4, 0.4, 0.62, 0.72, -0.85, -0.71, trim).out;
  },
  // A strip of turf, and great straw targets at its far end that face whoever looks.
  range: f => {
    const s = yard(LOOK[f].yard, 1.14, 0.82).face([[-1.12, 0.04, -0.8], [1.12, 0.04, -0.8], [1.12, 0.04, 0.8], [-1.12, 0.04, 0.8]], TURF, [0, -9, 0]);
    for (const x of [-0.98, -0.34, 0.3]) s.face([[x - 0.02, 0.045, -0.6], [x + 0.36, 0.045, -0.6], [x + 0.36, 0.045, 0.5], [x - 0.02, 0.045, 0.5]], TURF_LIT, [x, -9, 0]);
    for (const x of [-0.8, -0.16, 0.48]) {
      beam(s, [x - 0.2, 0, 0.74], [x - 0.06, 0.72, 0.58], 0.026, TIMBER); beam(s, [x + 0.2, 0, 0.74], [x + 0.06, 0.72, 0.58], 0.026, TIMBER);
      s.drum(x, 0.62, 0.02, 0.02, 0, 0.1, 4, TIMBER); disc(s, x, 0.42, 0.53, 0.3, [HAY, WHITE, RED, WHITE, RED], 12);
    }
    lodge(s, f, 0.8, 1.12, -0.5, 0.7, 0.32, 'z');
    fence(s, [[-1.1, -0.7], [0.66, -0.7]], WHITE, 0.2);
    for (const x of [-0.6, 0.05]) { s.drum(x, -0.52, 0.055, 0.07, 0.03, 0.17, 6, TIMBER); for (const k of [-0.03, 0.025]) beam(s, [x + k, 0.15, -0.52], [x + k * 2, 0.31, -0.5], 0.01, WHITE); }
    return s.out;
  },
  // Stalls along the back, and horses in a paddock before them.
  stables: f => {
    const s = yard(LOOK[f].yard, 1.14, 0.88);
    lodge(s, f, -1.08, 1.08, 0.44, 0.86, 0.44); doors(s, f, [-0.82, -0.41, 0, 0.41, 0.82], 0.44, 0.27, 0.36);
    s.face([[-0.98, 0.045, -0.78], [0.98, 0.045, -0.78], [0.98, 0.045, 0.24], [-0.98, 0.045, 0.24]], TURF, [0, -9, 0]);
    fence(s, [[-1.04, 0.3], [-1.04, -0.82], [1.04, -0.82], [1.04, 0.3]], WHITE);
    horse(s, -0.55, -0.12, 1, rgb('#6b4024'), COAL); horse(s, 0.42, -0.42, -1, rgb('#efe8da'), rgb('#c9bda6'), true); horse(s, -0.32, -0.56, -1, rgb('#94603a'), rgb('#3c2415'), true);
    return heap(s, 0.78, 0.1, 0.17, 0.3, HAY, HAY_LIT).out;
  },
  // A wing on either side, and more horses.
  stables2: f => {
    const s = new Solid();
    for (const k of [-1, 1]) lodge(s, f, Math.min(k * 0.8, k * 1.12), Math.max(k * 0.8, k * 1.12), -0.66, 0.34, 0.4, 'z');
    horse(s, 0.32, 0.06, 1, rgb('#3a2a20'), COAL); horse(s, 0.02, -0.3, 1, rgb('#a8703f'), rgb('#4a2c18')); horse(s, 0.46, -0.66, 1, rgb('#d9cbb2'), WHITE);
    return s.box(-0.2, 0.16, 0.03, 0.13, 0.16, 0.25, TIMBER, rgb('#5f9db8')).out;
  },
  // Awnings round a well, carts, jars and heaps of fruit.
  stalls: f => {
    const s = yard(f === 'cascadia' ? LOOK[f].yard : LOOK[f].stone, 1.1, 0.84), { cloth } = LOOK[f], blue = rgb('#3f6f9c');
    stall(s, -0.78, 0.2, cloth, rgb('#c9542e')); stall(s, -0.76, -0.45, blue, rgb('#8fae46')); stall(s, 0.76, 0.22, rgb('#d98a2b'), rgb('#7a3b52')); stall(s, 0.78, -0.42, cloth, HAY); stall(s, -0.04, -0.62, rgb('#d98a2b'), rgb('#d7c08a'));
    s.drum(0, 0.06, 0.2, 0.2, 0.03, 0.17, 9, LOOK[f].wall, rgb('#5f9db8')); for (const k of [-1, 1]) s.box(k * 0.17 - 0.02, k * 0.17 + 0.02, 0.1, 0.5, 0.04, 0.08, TIMBER); s.box(-0.22, 0.22, 0.5, 0.55, 0.02, 0.1, PALE);
    for (const [x, z] of [[-0.3, 0.42], [-0.18, 0.5], [0.32, 0.46], [0.44, -0.12], [-0.4, -0.16]] as const) jar(s, x, z, BRICK_LIT);
    return s.out;
  },
  // A long hall of merchants behind it, and more to sell in front.
  stalls2: f => {
    const s = new Solid(), blue = rgb('#3f6f9c');
    lodge(s, f, -1.06, 1.06, 0.56, 0.84, 0.5); doors(s, f, [-0.86, -0.52, -0.17, 0.17, 0.52, 0.86], 0.56, 0.2, 0.38);
    stall(s, -0.4, 0.26, HAY, rgb('#8fae46'), 0.2); stall(s, 0.38, 0.28, blue, rgb('#c9542e'), 0.2); cart(s, 0.34, -0.32, HAY);
    return s.out;
  },
  // Threshed grain in golden heaps on a round floor, sheaves beside it, and a tall dry store.
  granary: f => {
    const s = yard(LOOK[f].yard, 1.1, 0.78); store(s, f, -0.55);
    s.drum(0.36, -0.3, 0.52, 0.5, 0.02, 0.06, 14, STRAW_DARK, STRAW_LIT); heap(s, 0.24, -0.26, 0.3, 0.42, STRAW, STRAW_LIT); heap(s, 0.64, -0.4, 0.2, 0.27, STRAW, STRAW_LIT);
    cart(s, -0.62, -0.58, STRAW);
    for (const [x, z] of [[-0.18, -0.6], [-0.1, -0.44], [0.9, -0.06]] as const) s.drum(x, z, 0.085, 0.045, 0.03, 0.17, 6, STRAW, null).drum(x, z, 0.045, 0.1, 0.17, 0.3, 6, STRAW_LIT, STRAW);
    return s.out;
  },
  granary2: f => { const s = new Solid(); store(s, f, 0.56); return s.out; },
  // A hull in frame on its trestles beside the water, a crane over it, and a shed for the timber.
  slip: f => {
    const s = yard(LOOK[f].yard, 1.06, 0.58), h = new Solid(); hull(h, 0.72, 0.2, 0.16, 0.24, rgb('#c08a4e'), LOOK[f].trim);
    lodge(s, f, -1.02, 0.3, 0.26, 0.54, 0.36); doors(s, f, [-0.8, -0.36, 0.08], 0.26, 0.28, 0.28);
    s.add(h.out, -0.1, 0.27, -0.22);
    for (const x of [-0.5, -0.1, 0.3]) { s.box(x - 0.04, x + 0.04, 0.02, 0.18, -0.46, 0.02, TIMBER); for (const k of [-1, 1]) beam(s, [x, 0.36, -0.22 + k * 0.17], [x, 0.66, -0.22 + k * 0.23], 0.022, PALE); }
    beam(s, [0.62, 0, 0.34], [0.78, 1.15, 0.05], 0.035, TIMBER); beam(s, [0.96, 0, 0.34], [0.78, 1.15, 0.05], 0.035, TIMBER); beam(s, [0.86, 1.12, 0.1], [0.34, 1.02, -0.2], 0.03, PALE); s.box(0.335, 0.355, 0.62, 1.02, -0.21, -0.19, WHITE);
    for (let k = 0; k < 4; k++) s.box(0.56, 1.02, 0.03 + (k > 2 ? 0.09 : 0), 0.11 + (k > 2 ? 0.09 : 0), -0.52 + (k % 3) * 0.12, -0.42 + (k % 3) * 0.12, k % 2 ? PALE : TIMBER);
    return s.out;
  },
  // Two furnaces before the hall of the founders, charcoal and ore beside them, and bars of bronze.
  foundry: f => {
    const s = yard(rgb('#7d6b58'), 1.08, 0.82);
    lodge(s, f, -1.02, 0.04, 0.44, 0.78, 0.42); doors(s, f, [-0.8, -0.44], 0.44, 0.2, 0.3); for (const q of FURNACES) furnace(s, f, q);
    heap(s, -0.84, -0.26, 0.23, 0.32, COAL, rgb('#45403b')); heap(s, -0.7, -0.62, 0.15, 0.19, rgb('#4d9a7c'), rgb('#6fb893')); heap(s, -0.95, -0.64, 0.11, 0.14, rgb('#a8a3a8'), rgb('#cdc9ce'));
    bars(s, 0.44, -0.62, 3, BRONZE, rgb('#e3a654'));
    return s.out;
  },
  // A third furnace, a great stack behind them all, and a casting floor with its crane.
  foundry2: f => {
    const s = new Solid(); furnace(s, f, THIRD); chimney(s, f, STACK[0], STACK[1], STACK[2], STACK[3], -0.4); s.box(0.62, 0.98, 0.2, 0.3, 0.58, 0.7, LOOK[f].stone);
    s.box(-0.28, 0.32, 0.03, 0.05, -0.77, -0.37, rgb('#5b4b3e')); for (const [x, z] of MOLDS) s.box(x - 0.078, x + 0.078, 0.05, 0.078, z - 0.07, z + 0.07, rgb('#b79c7c'), COAL);
    beam(s, [-0.4, 0, -0.5], [-0.4, 0.78, -0.5], 0.034, TIMBER); beam(s, [-0.44, 0.76, -0.5], [0.14, 0.86, -0.55], 0.028, PALE); beam(s, [-0.4, 0.42, -0.5], [-0.12, 0.8, -0.52], 0.02, TIMBER);
    s.box(0.094, 0.106, 0.42, 0.85, -0.556, -0.544, WHITE).drum(0.1, -0.55, 0.05, 0.085, 0.28, 0.42, 8, IRON, COAL);
    return s.out;
  },
  // An open smithy: a hearth under its roof, an anvil before it, and what was made there on a rack.
  forge: f => {
    const s = yard(rgb('#8a7862'), 0.88, 0.68), { cloth, trim } = LOOK[f], low = f === 'cascadia';
    lodge(s, f, -0.8, 0.8, 0.1, 0.62, 0.52); s.door(-0.22, 0.1, 0.8, 0.03, low ? 0.29 : 0.42, COAL).door(0.5, 0.1, 0.2, 0.03, low ? 0.26 : 0.34, LOOK[f].door); s.box(-0.44, 0, 0.02, 0.07, 0.05, 0.1, LOOK[f].stone);
    chimney(s, f, CHIMNEY[0], CHIMNEY[1], 0.12, CHIMNEY[2]);
    // The anvil on its block, a hammer on it, and the trough to quench in.
    s.drum(-0.2, -0.24, 0.085, 0.08, 0.03, 0.12, 7, TIMBER).box(-0.25, -0.15, 0.12, 0.15, -0.275, -0.205, IRON).box(-0.33, -0.1, 0.15, 0.2, -0.29, -0.19, rgb('#aab2ba')).box(-0.4, -0.33, 0.165, 0.19, -0.265, -0.215, rgb('#aab2ba')); beam(s, [-0.2, 0.22, -0.26], [-0.02, 0.24, -0.2], 0.013, TIMBER); s.box(-0.24, -0.17, 0.2, 0.25, -0.29, -0.23, IRON);
    s.box(0.04, 0.26, 0.03, 0.14, -0.3, -0.18, TIMBER, rgb('#5f9db8'));
    // The rack: two shields and spears between them.
    beam(s, [0.36, 0.4, -0.42], [0.82, 0.4, -0.42], 0.02, PALE); for (const x of [0.36, 0.82]) s.box(x - 0.022, x + 0.022, 0, 0.42, -0.44, -0.4, TIMBER);
    for (const x of [0.46, 0.72]) disc(s, x, 0.23, -0.46, 0.11, [trim, cloth, trim], 8);
    for (const x of [0.56, 0.59, 0.62]) { beam(s, [x, 0.04, -0.48], [x, 0.6, -0.41], 0.01, PALE); beam(s, [x, 0.6, -0.41], [x, 0.7, -0.4], 0.018, rgb('#c9d1d8')); }
    heap(s, -0.7, -0.5, 0.13, 0.17, COAL, rgb('#45403b')); bars(s, -0.5, -0.52, 2, IRON, rgb('#6f7881'));
    return s.out;
  },
  // A second hearth in a wing of its own under a taller chimney, and the armorer's posts with what he has made.
  forge2: f => {
    const s = new Solid(), { trim, stone } = LOOK[f], metal = f === 'basin' ? BRONZE : f === 'cascadia' ? rgb('#7f8791') : rgb('#b9c1c9');
    lodge(s, f, -0.84, -0.42, -0.2, 0.2, 0.44, 'z'); mouth(s, -0.63, -0.2, 0.24, 0.05, 0.24, stone); chimney(s, f, CHIMNEY2[0], CHIMNEY2[1], 0.13, CHIMNEY2[2]);
    for (const [x, z] of [[-0.12, -0.54], [0.1, -0.58], [0.3, -0.56]] as const) cuirass(s, x, z, metal, trim);
    return s.out;
  },
};
export const CRAFTS = Object.keys(MAKE) as CraftPart[];
export const isCraft = (part: string): part is CraftPart => part in MAKE;
export const craftShape = (f: FactionCode, part: CraftPart): Shape => MAKE[part](f);
