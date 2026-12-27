// The settlement kit (issue #232): four sets of low-polygon buildings, one for each faction's culture
// (ROADMAP, culture table). They are map symbols, far larger than life, like the trees. All designs are
// original. A part stands on y = 0 at its own middle and faces south.
//
//   valley (Aquilar)      Roman: red tile, pale plaster, columns, square walls
//   southland (Almadena)  Persian and Arabian: flat roofs, white and sand, gold domes, round walls
//   cascadia (Morivik)    pre-Viking timber: steep dark roofs, longhouses, log palisade
//   basin (Tallas)        Greek and Macedonian: white walls, low slate-blue roofs, colonnades
import type { FactionCode } from '../../../shared/hexmap';
import { FOOT_KM as FOOT, rgb, Solid, type P3, type Rgb, type Shape } from './solid';

export const PARTS = ['hut', 'house', 'house2', 'hall', 'market', 'landmark', 'second', 'wall', 'tower', 'gate', 'plant', 'shed', 'jetty', 'ship', 'skiff', 'beacon'] as const;
export type Part = (typeof PARTS)[number];
/** Parts of a mine, the same for every faction (mines.ts). */
export type MinePart = 'cut' | 'seam' | 'adit' | 'vein' | 'frame' | 'windlass' | 'heap' | 'sluice' | 'kiln' | 'bloom';
/** Parts of a town that is being built, the same for every faction (works.ts). */
export type WorkPart = 'plot' | 'bones' | 'shell' | 'cover' | 'tent' | 'band' | 'lumber' | 'hoist' | 'pole' | 'flag' | 'char' | 'smoke' | 'scaffold' | 'course' | 'limekiln' | 'dust';
/** What a city builds to train, feed and arm its people (crafts.ts). The ones with a 2 are what the second level adds. */
export type CraftPart = 'barracks' | 'barracks2' | 'range' | 'stables' | 'stables2' | 'stalls' | 'stalls2' | 'granary' | 'granary2' | 'slip' | 'foundry' | 'foundry2' | 'forge' | 'forge2';
/** The stone wall of a capital (stone.ts). */
export type StonePart = 'rampart' | 'bastion' | 'portal';
/** A camp before a walled city (camp.ts). */
export type CampPart = 'engine0' | 'ram' | 'roof' | 'stakes' | 'fire';
export type AnyPart = Part | MinePart | WorkPart | CampPart | CraftPart | StonePart;
/** Room each part takes on the ground, km: half its width and half its depth. */
export const ROOM: Record<AnyPart, readonly [number, number]> = {
  hut: [0.5, 0.4], house: [0.66, 0.47], house2: [0.62, 0.64], hall: [1.08, 0.68], market: [1.15, 0.95], landmark: [1.45, 1.35], second: [1.35, 1.1],
  wall: [0.5, 0.15], tower: [0.34, 0.34], gate: [0.8, 0.35], plant: [0.22, 0.22], shed: [0.62, 0.44], jetty: [0.5, 0.17], ship: [0.8, 0.3], skiff: [0.36, 0.15], beacon: [0.4, 0.4],
  cut: [1.2, 1.0], seam: [1.2, 1.0], adit: [0.8, 0.9], vein: [0.8, 0.9], frame: [0.44, 0.44], windlass: [0.46, 0.32], heap: [0.6, 0.5], sluice: [0.88, 0.2], kiln: [0.42, 0.42], bloom: [0.66, 0.44],
  plot: [0.66, 0.47], bones: [0.66, 0.47], shell: [0.66, 0.47], cover: [0.66, 0.47], tent: [0.42, 0.46], band: [0.42, 0.46], lumber: [0.56, 0.38], hoist: [0.42, 0.46], pole: [0.2, 0.2], flag: [0.2, 0.2], char: [0.66, 0.47], smoke: [0.3, 0.3],
  engine0: [0.85, 1.05], ram: [0.62, 1.2], roof: [0.95, 1.1], stakes: [0.5, 0.2], fire: [0.32, 0.32],
  rampart: [0.5, 0.24], bastion: [0.46, 0.46], portal: [1.15, 0.46],
  scaffold: [1.15, 0.9], course: [0.5, 0.2], limekiln: [0.42, 0.42], dust: [0.3, 0.3],
  barracks: [1.18, 0.92], barracks2: [1.18, 0.92], range: [1.18, 0.86], stables: [1.18, 0.92], stables2: [1.18, 0.92], stalls: [1.14, 0.88], stalls2: [1.14, 0.88], granary: [1.14, 0.8], granary2: [1.14, 0.8], slip: [1.1, 0.62], foundry: [1.12, 0.86], foundry2: [1.12, 0.86], forge: [0.92, 0.72], forge2: [0.92, 0.72],
};
type Kit = Record<Part, () => Shape>;

const DARK = rgb('#4a382a'), WOOD = rgb('#8a6641'), PALE_WOOD = rgb('#b08d5f'), HULL = rgb('#6b4527'), HOLD = rgb('#3d2a1a'), FIRE = rgb('#ffb43c');

/** A ship lying along x, bow east. `ends` lifts bow and stern. */
export function hull(s: Solid, len: number, beam: number, side: number, ends: number, c = HULL, rim = PALE_WOOD): void {
  const n = 6, at = (i: number) => { const t = (2 * i) / n - 1; return { x: t * len, w: beam * Math.sqrt(Math.max(0, 1 - t ** 4)), y: side + ends * Math.abs(t) ** 3 }; };
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1);
    for (const k of [-1, 1]) {
      s.face([[a.x * 0.9, -0.12, k * a.w * 0.6], [b.x * 0.9, -0.12, k * b.w * 0.6], [b.x, b.y, k * b.w], [a.x, a.y, k * a.w]], c, [0, 0.1, 0]);
      s.face([[a.x, a.y, k * a.w], [b.x, b.y, k * b.w], [b.x * 0.97, b.y + 0.035, k * b.w * 1.04], [a.x * 0.97, a.y + 0.035, k * a.w * 1.04]], rim, [0, 0, 0]);
    }
    s.face([[a.x, a.y - 0.05, -a.w], [b.x, b.y - 0.05, -b.w], [b.x, b.y - 0.05, b.w], [a.x, a.y - 0.05, a.w]], i === 0 || i === n - 1 ? rim : HOLD, [0, -1, 0]);
  }
}
const mast = (s: Solid, x: number, h: number) => s.drum(x, 0, 0.028, 0.02, 0.05, h, 4, WOOD, null);
/** A square sail in upright stripes, bellied forward. Set a little across the hull, so it shows from the side too. */
function squareSail(s: Solid, x: number, half: number, y0: number, y1: number, a: Rgb, b: Rgb): void {
  const ym = (y0 + y1) / 2, sk = 0.5, p = (z: number, y: number, out: number): P3 => [x + out + z * sk, y, z];
  for (let i = 0; i < 4; i++) {
    const z0 = -half + (half * i) / 2, z1 = z0 + half / 2, c = i % 2 ? a : b;
    s.face([p(z0, y1, 0), p(z1, y1, 0), p(z1, ym, 0.13), p(z0, ym, 0.13)], c, [x - 2, ym - 1, 0]);
    s.face([p(z0, ym, 0.13), p(z1, ym, 0.13), p(z1, y0, 0.05), p(z0, y0, 0.05)], c, [x - 2, ym + 0.3, 0]);
  }
}
/** One km of landing stage along x; laid end to end and stretched. */
function jetty(deck: Rgb, post: Rgb): Shape {
  const s = new Solid().box(-0.5, 0.5, 0.07, 0.13, -0.15, 0.15, post, deck);
  for (const x of [-0.36, 0, 0.36]) for (const z of [-0.16, 0.16]) s.box(x - 0.035, x + 0.035, -0.4, 0.21, z - 0.035, z + 0.035, post);
  return s.out;
}
function skiff(c = HULL): Shape { const s = new Solid(); hull(s, 0.34, 0.12, 0.09, 0.07, c); return s.out; }

// ---- valley: Roman ----
export const V = { wall: rgb('#ebdfc4'), warm: rgb('#e0c49a'), roof: rgb('#a8472f'), roof2: rgb('#bd6242'), col: rgb('#fbf4e2'), stone: rgb('#c9bfa6'), pave: rgb('#d8cdb2'), gold: rgb('#e0b03e'), green: rgb('#39502f') };
const valley: Kit = {
  hut: () => new Solid().footing(-0.42, 0.42, -0.3, 0.3, V.stone, 0).box(-0.42, 0.42, 0, 0.3, -0.3, 0.3, V.warm).gable(-0.42, 0.42, -0.3, 0.3, 0.3, 0.55, 'x', V.roof2, V.warm).door(0, -0.3, 0.16, 0, 0.22, DARK).out,
  house: () => new Solid().footing(-0.6, 0.6, -0.42, 0.42, V.stone).box(-0.58, 0.58, 0, 0.42, -0.4, 0.4, V.wall).gable(-0.58, 0.58, -0.4, 0.4, 0.42, 0.72, 'x', V.roof, V.wall, 0.07)
    .door(-0.05, -0.4, 0.17, 0.05, 0.28, DARK).door(-0.36, -0.4, 0.11, 0.2, 0.12, DARK).door(0.3, -0.4, 0.11, 0.2, 0.12, DARK).out,
  // A town house round a yard: a flat paved top stands for the open court, with its pool.
  house2: () => new Solid().footing(-0.57, 0.57, -0.57, 0.57, V.stone).box(-0.55, 0.55, 0, 0.45, -0.55, 0.55, V.wall).hip(-0.62, 0.62, -0.62, 0.62, 0.43, 0.68, 0.34, V.roof2, V.pave)
    .face([[-0.17, 0.69, -0.17], [0.17, 0.69, -0.17], [0.17, 0.69, 0.17], [-0.17, 0.69, 0.17]], rgb('#4d7f93'), [0, 0, 0]).door(0, -0.55, 0.2, 0.05, 0.3, DARK).out,
  // A basilica: a high middle, low aisles and a porch of columns along the front.
  hall: () => new Solid().footing(-1.0, 1.0, -0.64, 0.6, V.pave, 0.08).box(-0.95, 0.95, 0.08, 0.42, -0.3, 0.55, V.wall).box(-0.85, 0.85, 0.42, 0.78, -0.08, 0.35, V.wall)
    .gable(-0.85, 0.85, -0.08, 0.35, 0.78, 1.04, 'x', V.roof, V.wall, 0.07).face([[-1, 0.4, -0.66], [1, 0.4, -0.66], [0.9, 0.6, -0.08], [-0.9, 0.6, -0.08]], V.roof2, [0, 0, 0]).face([[-1, 0.4, 0.62], [1, 0.4, 0.62], [0.9, 0.6, 0.35], [-0.9, 0.6, 0.35]], V.roof2, [0, 0, 0])
    .columns(-0.92, -0.57, 0.92, -0.57, 7, 0.05, 0.08, 0.42, V.col).door(0, -0.3, 0.26, 0.08, 0.3, DARK).out,
  // A forum: a paved square, porches on three sides, a column with a gilded figure in the middle.
  market: () => {
    const s = new Solid().footing(-1.1, 1.1, -0.9, 0.9, V.pave, 0.06);
    s.gable(-1.05, 1.05, 0.56, 0.88, 0.38, 0.54, 'x', V.roof, V.wall, 0.04).gable(-1.08, -0.78, -0.8, 0.5, 0.38, 0.54, 'z', V.roof, V.wall, 0.04).gable(0.78, 1.08, -0.8, 0.5, 0.38, 0.54, 'z', V.roof, V.wall, 0.04);
    s.box(-1.05, 1.05, 0.06, 0.38, 0.76, 0.88, V.wall).columns(-0.7, 0.58, 0.7, 0.58, 6, 0.045, 0.06, 0.4, V.col).columns(-0.8, -0.78, -0.8, 0.4, 5, 0.045, 0.06, 0.4, V.col).columns(0.8, -0.78, 0.8, 0.4, 5, 0.045, 0.06, 0.4, V.col);
    return s.box(-0.14, 0.14, 0.06, 0.18, -0.14, 0.14, V.col).drum(0, 0, 0.065, 0.055, 0.18, 0.86, 6, V.col).dome(0, 0, 0.09, 0.86, 0.2, V.gold, 5, 0.3).out;
  },
  // A temple on a tall base, steps in front, six columns under the gable.
  landmark: () => {
    const s = new Solid().footing(-1.1, 1.1, -1.25, 1.3, V.stone, 0.1).box(-0.95, 0.95, 0.1, 0.62, -0.72, 1.2, V.pave);
    for (let i = 0; i < 4; i++) s.box(-0.62, 0.62, 0.1, 0.5 - i * 0.12, -0.81 - i * 0.09, -0.72 - i * 0.09, V.pave, V.col);
    s.box(-0.58, 0.58, 0.62, 1.5, -0.1, 1.05, V.wall).columns(-0.74, -0.6, 0.74, -0.6, 6, 0.075, 0.62, 1.5, V.col).columns(-0.74, -0.25, -0.74, 1.08, 5, 0.07, 0.62, 1.5, V.col).columns(0.74, -0.25, 0.74, 1.08, 5, 0.07, 0.62, 1.5, V.col);
    s.box(-0.86, 0.86, 1.5, 1.62, -0.7, 1.16, V.col).gable(-0.86, 0.86, -0.7, 1.16, 1.62, 2.12, 'z', V.roof, V.wall, 0.06).door(0, -0.1, 0.3, 0.62, 0.62, DARK);
    return s.face([[-0.18, 1.7, -0.73], [0.18, 1.7, -0.73], [0, 1.92, -0.73]], V.gold, [0, 1.7, 1]).drum(0, -0.72, 0.06, 0, 2.12, 2.42, 4, V.gold, null).out;
  },
  // An arena: a ring of arches round banked seats.
  second: () => {
    const s = new Solid(), n = 16, rx = 1.25, rz = 1.0, at = (i: number, k: number, y: number): P3 => { const a = (2 * Math.PI * i) / n; return [rx * k * Math.cos(a), y, rz * k * Math.sin(a)]; };
    for (let i = 0; i < n; i++) {
      s.face([at(i, 1, -FOOT), at(i + 1, 1, -FOOT), at(i + 1, 1, 0.92), at(i, 1, 0.92)], V.wall, [0, 0.3, 0]).face([at(i, 0.9, 0.92), at(i + 1, 0.9, 0.92), at(i + 1, 1, 0.92), at(i, 1, 0.92)], V.col, [0, 0, 0]);
      s.face([at(i, 0.9, 0.92), at(i + 1, 0.9, 0.92), at(i + 1, 0.5, 0.2), at(i, 0.5, 0.2)], i % 2 ? V.pave : V.stone, [0, -3, 0]);
      for (const [y, h] of [[0.08, 0.36], [0.52, 0.27]] as const) s.face([at(i + 0.25, 1.012, y), at(i + 0.75, 1.012, y), at(i + 0.75, 1.012, y + h * 0.7), at(i + 0.5, 1.012, y + h), at(i + 0.25, 1.012, y + h * 0.7)], DARK, [0, 0.3, 0]);
    }
    return s.face(Array.from({ length: n }, (_, i) => at(i, 0.5, 0.2)), rgb('#d9bd84'), [0, -3, 0]).out;
  },
  wall: () => { const s = new Solid().box(-0.5, 0.5, -FOOT, 0.62, -0.1, 0.1, V.wall, V.pave).box(-0.5, 0.5, 0.4, 0.46, -0.115, 0.115, V.roof); for (const x of [-0.38, -0.13, 0.12, 0.37]) s.box(x - 0.065, x + 0.065, 0.62, 0.74, -0.1, -0.02, V.wall); return s.out; },
  tower: () => new Solid().box(-0.28, 0.28, -FOOT, 1.0, -0.28, 0.28, V.wall).box(-0.32, 0.32, 1.0, 1.08, -0.32, 0.32, V.col).hip(-0.34, 0.34, -0.34, 0.34, 1.08, 1.4, 0.34, V.roof).door(0, -0.28, 0.12, 0.62, 0.22, DARK, true).out,
  gate: () => new Solid().box(-0.34, 0.34, -FOOT, 0.92, -0.2, 0.2, V.wall).gable(-0.34, 0.34, -0.2, 0.2, 0.92, 1.12, 'x', V.roof, V.wall).door(-0.15, -0.2, 0.22, 0, 0.55, DARK, true).door(0.15, -0.2, 0.22, 0, 0.55, DARK, true)
    .box(-0.72, -0.34, -FOOT, 1.15, -0.27, 0.27, V.wall).box(0.34, 0.72, -FOOT, 1.15, -0.27, 0.27, V.wall).hip(-0.77, -0.29, -0.32, 0.32, 1.15, 1.42, 0.24, V.roof).hip(0.29, 0.77, -0.32, 0.32, 1.15, 1.42, 0.24, V.roof).out,
  plant: () => new Solid().drum(0, 0, 0.11, 0.17, 0, 0.32, 5, V.green, null).drum(0, 0, 0.17, 0, 0.32, 1.05, 5, rgb('#46603a'), null).out, // cypress
  shed: () => new Solid().footing(-0.57, 0.57, -0.38, 0.38, V.stone).box(-0.55, 0.55, 0, 0.36, -0.36, 0.36, V.wall).gable(-0.55, 0.55, -0.36, 0.36, 0.36, 0.6, 'x', V.roof2, V.wall).door(-0.27, -0.36, 0.3, 0.05, 0.27, DARK, true).door(0.27, -0.36, 0.3, 0.05, 0.27, DARK, true).out,
  jetty: () => jetty(V.pave, V.stone),
  ship: () => { const s = new Solid(); hull(s, 0.72, 0.22, 0.17, 0.14); mast(s, 0.02, 1.15); squareSail(s, 0.05, 0.42, 0.42, 1.08, rgb('#b8382c'), rgb('#f3e8cf')); return s.box(-0.62, -0.34, 0.15, 0.36, -0.12, 0.12, V.roof).out; },
  skiff: () => skiff(),
  beacon: () => new Solid().footing(-0.38, 0.38, -0.38, 0.38, V.stone, 0.12).box(-0.27, 0.27, 0.1, 0.85, -0.27, 0.27, V.wall).box(-0.31, 0.31, 0.85, 0.92, -0.31, 0.31, V.col).drum(0, 0, 0.2, 0.17, 0.92, 1.5, 8, V.wall).columns(-0.11, -0.11, 0.11, -0.11, 2, 0.03, 1.5, 1.72, V.col).drum(0, 0, 0.1, 0.02, 1.5, 1.76, 5, FIRE).drum(0, 0, 0.24, 0, 1.74, 1.96, 8, V.roof).door(0, -0.27, 0.15, 0.12, 0.3, DARK, true).out,
};

// ---- southland: Persian and Arabian ----
export const S = { sand: rgb('#dcb878'), white: rgb('#fbf3df'), top: rgb('#efdcae'), dome: rgb('#fffaf0'), gold: rgb('#eab02f'), shade: rgb('#7a4f28'), mud: rgb('#cfa566'), cloth: rgb('#f3bd2e'), palm: rgb('#5d7a34'), trunk: rgb('#8a6a42') };
/** A flat roof with a low rim round it. */
export const flatRoof = (s: Solid, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: Rgb) => {
  const t = 0.05, h = 0.07;
  return s.box(x0, x1, y0, y1, z0, z1, c, S.top).box(x0, x1, y1, y1 + h, z0, z0 + t, c).box(x0, x1, y1, y1 + h, z1 - t, z1, c).box(x0, x0 + t, y1, y1 + h, z0 + t, z1 - t, c).box(x1 - t, x1, y1, y1 + h, z0 + t, z1 - t, c);
};
const southland: Kit = {
  hut: () => new Solid().footing(-0.4, 0.4, -0.32, 0.32, S.mud, 0).box(-0.4, 0.4, 0, 0.36, -0.32, 0.32, S.sand, S.top).box(-0.4, 0.4, 0.36, 0.41, -0.32, -0.27, S.sand).door(0.08, -0.32, 0.16, 0, 0.24, S.shade, true).out,
  house: () => { const s = new Solid().footing(-0.57, 0.57, -0.44, 0.44, S.mud); flatRoof(s, -0.55, 0.55, 0, 0.44, -0.42, 0.42, S.white); flatRoof(s, -0.5, -0.02, 0.44, 0.82, -0.05, 0.38, S.sand); return s.door(0.12, -0.42, 0.18, 0.05, 0.3, S.shade, true).door(-0.25, -0.42, 0.1, 0.18, 0.14, S.shade, true).door(-0.26, -0.05, 0.12, 0.56, 0.16, S.shade, true).out; },
  // A house with a tall wind catcher that brings cool air down.
  house2: () => {
    const s = new Solid().footing(-0.54, 0.54, -0.52, 0.52, S.mud); flatRoof(s, -0.52, 0.52, 0, 0.4, -0.5, 0.5, S.sand);
    s.box(0.12, 0.42, 0.4, 1.0, 0.1, 0.4, S.white).box(0.08, 0.46, 1.0, 1.08, 0.06, 0.44, S.white, S.top);
    for (const x of [0.2, 0.34]) s.door(x, 0.1, 0.07, 0.62, 0.32, S.shade);
    return s.dome(-0.2, 0.05, 0.24, 0.4, 0.24, S.white, 8).door(-0.12, -0.5, 0.2, 0.05, 0.28, S.shade, true).out;
  },
  // A caravan house: a walled yard, arches in front, a white dome over the hall.
  hall: () => {
    const s = new Solid().footing(-1.02, 1.02, -0.64, 0.62, S.mud); flatRoof(s, -1.0, 1.0, 0, 0.46, -0.6, 0.6, S.sand);
    s.box(-0.3, 0.3, 0, 0.72, -0.66, -0.5, S.white).door(0, -0.66, 0.36, 0, 0.56, S.shade, true);
    for (const x of [-0.82, -0.52, 0.52, 0.82]) s.door(x, -0.6, 0.2, 0.06, 0.32, S.shade, true);
    return s.drum(0, 0.12, 0.44, 0.44, 0.46, 0.66, 10, S.white).dome(0, 0.12, 0.44, 0.66, 0.46, S.dome, 10, 0.12).drum(0, 0.12, 0.03, 0, 1.14, 1.32, 4, S.gold, null).out;
  },
  // A bazaar: rows of small domes over the shops, striped awnings in front.
  market: () => {
    const s = new Solid().footing(-1.1, 1.1, -0.9, 0.9, S.mud, 0.05).box(-1.05, 1.05, 0.05, 0.42, 0.02, 0.85, S.sand, S.top);
    for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) s.dome(x, 0.44, 0.19, 0.42, 0.2, S.white, 6).door(x, 0.02, 0.2, 0.05, 0.28, S.shade, true);
    ([[-0.8, -0.3], [-0.28, -0.58], [0.26, -0.3], [0.8, -0.6]] as const).forEach(([x, z], k) => {
      for (const i of [-1, 0, 1]) { const m = x + i * 0.15; s.face([[m - 0.075, 0.26, z - 0.19], [m + 0.075, 0.26, z - 0.19], [m + 0.075, 0.42, z + 0.19], [m - 0.075, 0.42, z + 0.19]], (i + k) % 2 ? S.white : S.cloth, [x, -1, z]); }
      s.box(x - 0.18, x + 0.18, 0.05, 0.15, z - 0.04, z + 0.14, S.trunk);
    });
    return s.out;
  },
  // A palace on two broad steps, a deep arched porch and a great gold dome.
  landmark: () => {
    const s = new Solid().footing(-1.35, 1.35, -1.25, 1.25, S.mud, 0.12).box(-1.25, 1.25, 0.12, 0.42, -1.0, 1.15, S.sand, S.top).box(-1.02, 1.02, 0.42, 0.72, -0.72, 1.02, S.sand, S.top);
    for (let i = 0; i < 5; i++) s.box(-0.24, 0.24, 0.12, 0.66 - i * 0.11, -0.81 - i * 0.085, -0.72 - i * 0.085, S.top);
    flatRoof(s, -0.84, 0.84, 0.72, 1.32, -0.3, 0.9, S.white);
    s.box(-0.42, 0.42, 0.72, 1.72, -0.46, -0.26, S.white, S.top).door(0, -0.46, 0.58, 0.72, 0.84, S.shade, true).box(-0.42, 0.42, 1.72, 1.78, -0.47, -0.25, S.gold);
    for (const x of [-0.62, 0.62]) s.door(x, -0.3, 0.2, 0.76, 0.38, S.shade, true);
    s.drum(0, 0.34, 0.54, 0.54, 1.32, 1.6, 12, S.white).dome(0, 0.34, 0.6, 1.6, 0.72, S.gold, 12, 0.14).drum(0, 0.34, 0.035, 0, 2.38, 2.66, 4, S.white, null);
    for (const x of [-0.92, 0.92]) for (const z of [-0.6, 0.92]) s.drum(x, z, 0.13, 0.1, 0.72, 1.62, 6, S.white).dome(x, z, 0.14, 1.62, 0.2, S.gold, 6, 0.2);
    return s.out;
  },
  // A stepped tower of mud brick with planted ledges.
  second: () => {
    const s = new Solid().footing(-1.05, 1.05, -1.0, 1.0, S.mud, 0.06);
    ([[1.0, 0.95], [0.76, 0.72], [0.52, 0.49], [0.28, 0.26]] as const).forEach(([x, z], i) => s.box(-x, x, 0.06 + i * 0.36, 0.42 + i * 0.36, -z, z, i % 2 ? S.white : S.sand, i % 2 ? S.top : S.palm));
    s.face([[-0.14, 0.06, -1.3], [0.14, 0.06, -1.3], [0.14, 1.14, -0.48], [-0.14, 1.14, -0.48]], S.top, [0, -2, 0]);
    for (const x of [-0.14, 0.14]) s.face([[x, 0.06, -1.3], [x, 1.14, -0.48], [x, 0.06, -0.48]], S.sand, [0, 0.3, -0.6]);
    return s.door(0, -0.26, 0.2, 1.14, 0.28, S.shade, true).out;
  },
  wall: () => { const s = new Solid(); for (const k of [-1, 1]) s.face([[-0.5, -FOOT, k * 0.2], [0.5, -FOOT, k * 0.2], [0.5, 0.66, k * 0.09], [-0.5, 0.66, k * 0.09]], S.sand, [0, 0, 0]); s.face([[-0.5, 0.66, -0.09], [0.5, 0.66, -0.09], [0.5, 0.66, 0.09], [-0.5, 0.66, 0.09]], S.top, [0, 0, 0]); for (const x of [-0.33, 0, 0.33]) s.face([[x - 0.12, 0.66, -0.09], [x + 0.12, 0.66, -0.09], [x, 0.84, -0.09]], S.white, [x, 0.7, 1]); return s.out; },
  tower: () => new Solid().drum(0, 0, 0.36, 0.25, -FOOT, 1.05, 8, S.sand, S.top).drum(0, 0, 0.29, 0.29, 0.95, 1.12, 8, S.white, S.top).dome(0, 0, 0.2, 1.12, 0.2, S.white, 8).out,
  gate: () => { const s = new Solid().box(-0.42, 0.42, -FOOT, 1.1, -0.24, 0.24, S.white, S.top).door(0, -0.24, 0.46, 0, 0.8, S.shade, true).box(-0.42, 0.42, 1.0, 1.06, -0.25, 0.25, S.gold); for (const x of [-0.56, 0.56]) s.drum(x, 0, 0.3, 0.2, -FOOT, 1.2, 8, S.sand, S.top).dome(x, 0, 0.21, 1.2, 0.2, S.gold, 8); return s.out; },
  // A date palm.
  plant: () => {
    const s = new Solid().drum(0, 0, 0.045, 0.03, 0, 0.78, 4, S.trunk, null);
    for (let i = 0; i < 7; i++) { const a = (2 * Math.PI * i) / 7, c = Math.cos(a), d = Math.sin(a); s.face([[0, 0.8, 0], [c * 0.2 - d * 0.07, 0.86, d * 0.2 + c * 0.07], [c * 0.4, 0.64, d * 0.4], [c * 0.2 + d * 0.07, 0.86, d * 0.2 - c * 0.07]], S.palm, [0, 0, 0]); }
    return s.out;
  },
  shed: () => { const s = new Solid().footing(-0.57, 0.57, -0.4, 0.4, S.mud).box(-0.55, 0.55, 0, 0.38, -0.38, 0.38, S.sand, S.top); for (const x of [-0.36, 0, 0.36]) s.dome(x, 0.05, 0.17, 0.38, 0.16, S.white, 6).door(x, -0.38, 0.22, 0.05, 0.27, S.shade, true); return s.out; },
  jetty: () => jetty(S.top, S.mud),
  // One tall slanting sail.
  ship: () => { const s = new Solid(); hull(s, 0.72, 0.2, 0.15, 0.2); mast(s, 0.1, 0.95); s.face([[0.64, 0.3, 0.02], [0.02, 0.9, 0.05], [-0.48, 1.34, 0]], S.gold, [0, 0.6, 2]); return s.face([[0.6, 0.3, 0], [-0.46, 1.3, -0.02], [-0.44, 0.28, -0.1]], S.dome, [0, 0.6, 2]).out; },
  skiff: () => skiff(rgb('#7d5531')),
  beacon: () => new Solid().footing(-0.38, 0.38, -0.38, 0.38, S.mud, 0.12).drum(0, 0, 0.32, 0.2, 0.1, 1.35, 8, S.white, S.top).drum(0, 0, 0.325, 0.27, 0.35, 0.55, 8, S.cloth, null).drum(0, 0, 0.27, 0.27, 1.32, 1.42, 8, S.sand, S.top).drum(0, 0, 0.11, 0.05, 1.42, 1.66, 6, FIRE).dome(0, 0, 0.2, 1.66, 0.24, S.gold, 8, 0.2).out,
};

// ---- cascadia: pre-Viking timber ----
export const C = { log: rgb('#865f3a'), plank: rgb('#a87c45'), roof: rgb('#8d8069'), moss: rgb('#788a4f'), pale: rgb('#c8a673'), gold: rgb('#f0b92f'), stone: rgb('#8f8d82'), bank: rgb('#74744a'), door: rgb('#241a12'), green: rgb('#3e7a4b') };
/** The two roof boards that cross above a gable end. `along`: the way the ridge runs. */
export function horns(s: Solid, x: number, z: number, y: number, r: number, along: 'x' | 'z', c = C.pale): void {
  for (const k of [-1, 1]) {
    const at = (w: number, h: number): P3 => (along === 'x' ? [x, y + h, z + k * w] : [x + k * w, y + h, z]);
    s.face([at(-r * 0.6, -r), at(-r * 0.6 - 0.06, -r + 0.06), at(r * 0.55, r + 0.03), at(r * 0.55 + 0.06, r - 0.03)], c, along === 'x' ? [0, y, z] : [x, y, 5]);
  }
}
const cascadia: Kit = {
  hut: () => new Solid().footing(-0.4, 0.4, -0.3, 0.3, C.stone, 0).box(-0.38, 0.38, 0, 0.16, -0.28, 0.28, C.log).gable(-0.38, 0.38, -0.28, 0.28, 0.16, 0.68, 'x', C.moss, C.plank, 0.09).door(0, -0.3, 0.14, 0, 0.12, C.door).out,
  house: () => { const s = new Solid().footing(-0.56, 0.56, -0.4, 0.4, C.stone).box(-0.52, 0.52, 0, 0.3, -0.36, 0.36, C.log).gable(-0.52, 0.52, -0.36, 0.36, 0.3, 0.98, 'x', C.roof, C.plank, 0.08); s.box(-0.6, 0.6, 0.95, 1.01, -0.035, 0.035, C.gold); horns(s, -0.61, 0, 0.98, 0.14, 'x'); horns(s, 0.61, 0, 0.98, 0.14, 'x'); return s.door(0.1, -0.37, 0.18, 0.05, 0.16, C.door).out; },
  // Gable end to the front, with a carved door.
  house2: () => { const s = new Solid().footing(-0.42, 0.42, -0.58, 0.58, C.stone).box(-0.38, 0.38, 0, 0.26, -0.54, 0.54, C.log).gable(-0.38, 0.38, -0.54, 0.54, 0.26, 1.02, 'z', C.moss, C.plank, 0.09); horns(s, 0, -0.64, 1.02, 0.15, 'z', C.gold); return s.door(0, -0.54, 0.18, 0.05, 0.36, C.door).out; },
  // A longhouse: walls bowed like a ship, one long roof that dips in the middle, a porch on the side.
  hall: () => {
    const s = new Solid().footing(-1.02, 1.02, -0.46, 0.46, C.stone), n = 6, at = (i: number) => { const t = (2 * i) / n - 1; return { x: t, w: 0.42 - 0.13 * t * t, y: 1.02 + 0.2 * t * t }; };
    for (let i = 0; i < n; i++) {
      const a = at(i), b = at(i + 1);
      for (const k of [-1, 1]) s.face([[a.x, 0, k * a.w], [b.x, 0, k * b.w], [b.x, 0.28, k * b.w], [a.x, 0.28, k * a.w]], C.log, [0, 0, 0]).face([[a.x * 1.06, 0.18, k * (a.w + 0.08)], [b.x * 1.06, 0.18, k * (b.w + 0.08)], [b.x * 1.06, b.y, 0], [a.x * 1.06, a.y, 0]], i % 2 ? C.roof : rgb('#7d725c'), [0, -0.5, 0]);
    }
    for (const k of [-1, 1]) { const e = at(k < 0 ? 0 : n); s.face([[e.x, 0, -e.w], [e.x, 0, e.w], [e.x, 0.26, e.w], [e.x, e.y - 0.05, 0], [e.x, 0.26, -e.w]], C.plank, [0, 0.3, 0]); horns(s, e.x * 1.07, 0, e.y + 0.04, 0.2, 'x', C.gold); }
    return s.box(-0.17, 0.17, 0, 0.32, -0.62, -0.3, C.log).gable(-0.2, 0.2, -0.64, -0.2, 0.32, 0.72, 'z', C.moss, C.plank, 0.06).door(0, -0.64, 0.2, 0, 0.34, C.door).out;
  },
  // A trading green: open sheds round a tall carved post with painted bands.
  market: () => {
    const s = new Solid().footing(-1.1, 1.1, -0.88, 0.88, C.bank, 0.04);
    for (const [x, z] of [[-0.68, 0.45], [0.6, 0.5], [-0.72, -0.4], [0.72, -0.42]] as const) {
      for (const dx of [-0.28, 0.28]) for (const dz of [-0.18, 0.18]) s.box(x + dx - 0.03, x + dx + 0.03, 0, 0.32, z + dz - 0.03, z + dz + 0.03, C.log);
      s.gable(x - 0.32, x + 0.32, z - 0.22, z + 0.22, 0.3, 0.66, 'x', z > 0 ? C.roof : C.moss, C.plank, 0.07).box(x - 0.2, x + 0.2, 0.04, 0.17, z - 0.1, z + 0.1, C.pale);
    }
    s.drum(0, 0, 0.3, 0.26, 0.04, 0.14, 8, C.stone).drum(0, 0, 0.075, 0.06, 0.14, 1.3, 6, C.plank).drum(0, 0, 0.13, 0.13, 0.52, 0.62, 6, C.gold).drum(0, 0, 0.13, 0.13, 0.86, 0.96, 6, C.green);
    return s.drum(0, 0, 0.05, 0.16, 1.28, 1.42, 6, C.gold).drum(0, 0, 0.16, 0, 1.42, 1.66, 6, C.gold).out;
  },
  // The great hall: three roofs, one over another, with crossed gilded horns.
  landmark: () => {
    const s = new Solid().footing(-1.3, 1.3, -1.05, 1.05, C.stone, 0.16).box(-1.12, 1.12, 0.16, 0.5, -0.85, 0.85, C.log);
    s.hip(-1.32, 1.32, -1.05, 1.05, 0.44, 0.98, 0.5, C.roof).box(-0.8, 0.8, 0.9, 1.2, -0.53, 0.53, C.plank).gable(-0.8, 0.8, -0.53, 0.53, 1.2, 2.05, 'x', C.moss, C.plank, 0.14);
    s.box(-0.3, 0.3, 1.6, 2.1, -0.3, 0.3, C.plank).hip(-0.4, 0.4, -0.4, 0.4, 2.06, 2.95, 0.4, C.roof).drum(0, 0, 0.045, 0, 2.86, 3.3, 4, C.gold, null);
    s.box(-0.94, 0.94, 2.0, 2.08, -0.05, 0.05, C.gold).box(-1.14, 1.14, 0.44, 0.51, -0.87, 0.87, C.gold); horns(s, -0.96, 0, 2.1, 0.26, 'x', C.gold); horns(s, 0.96, 0, 2.1, 0.26, 'x', C.gold);
    s.box(-0.3, 0.3, 0.16, 0.62, -1.18, -0.84, C.log).gable(-0.32, 0.32, -1.18, -0.6, 0.62, 1.24, 'z', C.roof, C.plank, 0.09).door(0, -1.18, 0.28, 0.16, 0.5, C.door); horns(s, 0, -1.29, 1.24, 0.2, 'z', C.gold);
    return s.out;
  },
  // A shipwright's yard: a half-built ship on trestles in front of a long open roof.
  second: () => {
    const s = new Solid().footing(-1.3, 1.3, -0.72, 0.72, C.stone, 0.05), h = new Solid(); hull(h, 1.15, 0.3, 0.26, 0.42, C.plank, C.gold);
    s.add(h.out, 0, 0.3, -0.36);
    for (const x of [-0.6, 0, 0.6]) s.box(x - 0.05, x + 0.05, 0.05, 0.3, -0.66, -0.06, C.log);
    for (const x of [-1.0, -0.33, 0.33, 1.0]) s.box(x - 0.045, x + 0.045, 0, 0.82, 0.12, 0.21, C.log).box(x - 0.045, x + 0.045, 0, 0.82, 0.55, 0.62, C.log);
    s.gable(-1.1, 1.1, 0.1, 0.64, 0.8, 1.35, 'x', C.roof, C.plank, 0.12); horns(s, -1.24, 0.37, 1.36, 0.17, 'x', C.gold); horns(s, 1.24, 0.37, 1.36, 0.17, 'x', C.gold);
    return s.out;
  },
  // Pointed logs on an earth bank.
  wall: () => {
    const s = new Solid();
    for (const k of [-1, 1]) {
      s.face([[-0.5, -FOOT, k * 0.4], [0.5, -FOOT, k * 0.4], [0.5, 0.2, k * 0.1], [-0.5, 0.2, k * 0.1]], C.bank, [0, 0, 0]);
      for (let i = 0; i < 7; i++) { const x = -0.5 + (i + 0.5) / 7, w = 0.069, h = 0.72 + (i % 2) * 0.06; s.face([[x - w, 0.1, k * 0.05], [x + w, 0.1, k * 0.05], [x + w, h - 0.12, k * 0.05], [x, h, 0], [x - w, h - 0.12, k * 0.05]], i % 2 ? C.log : C.plank, [x, 0.3, -k]); }
    }
    return s.out;
  },
  tower: () => new Solid().box(-0.26, 0.26, -FOOT, 0.86, -0.26, 0.26, C.log).box(-0.32, 0.32, 0.86, 1.02, -0.32, 0.32, C.plank).hip(-0.38, 0.38, -0.38, 0.38, 1.1, 1.68, 0.38, C.roof).drum(0, 0, 0.05, 0, 1.6, 1.92, 4, C.gold, null).columns(-0.27, -0.27, 0.27, -0.27, 2, 0.03, 1, 1.14, C.log).door(0, -0.26, 0.12, 0.5, 0.2, C.door).out,
  gate: () => { const s = new Solid().box(-0.8, 0.8, 1.52, 1.59, -0.04, 0.04, C.gold).box(-0.68, -0.32, -FOOT, 0.95, -0.24, 0.24, C.log).box(0.32, 0.68, -FOOT, 0.95, -0.24, 0.24, C.log).box(-0.32, 0.32, 0.7, 0.98, -0.2, 0.2, C.plank).door(0, -0.1, 0.64, 0, 0.72, C.door).gable(-0.7, 0.7, -0.26, 0.26, 0.98, 1.55, 'x', C.roof, C.plank, 0.1); horns(s, -0.81, 0, 1.56, 0.17, 'x', C.gold); horns(s, 0.81, 0, 1.56, 0.17, 'x', C.gold); return s.out; },
  // Stacked timber.
  plant: () => new Solid().box(-0.2, 0.2, 0, 0.12, -0.13, 0.13, C.log, C.pale).box(-0.13, 0.13, 0.12, 0.23, -0.12, 0.12, C.log, C.pale).out,
  shed: () => { const s = new Solid().footing(-0.55, 0.55, -0.38, 0.38, C.stone).box(-0.52, 0.52, 0, 0.26, -0.34, 0.34, C.log).gable(-0.52, 0.52, -0.34, 0.34, 0.26, 0.82, 'x', C.roof, C.plank, 0.07); horns(s, -0.6, 0, 0.82, 0.12, 'x'); horns(s, 0.6, 0, 0.82, 0.12, 'x'); return s.door(0, -0.35, 0.34, 0.05, 0.14, C.door).out; },
  jetty: () => jetty(C.plank, C.log),
  // A long ship with high ends and a broad striped sail.
  ship: () => { const s = new Solid(); hull(s, 0.8, 0.17, 0.12, 0.36, rgb('#5a3d25'), C.gold); mast(s, 0, 1.0); squareSail(s, 0.03, 0.4, 0.4, 0.95, C.green, rgb('#efe0ae')); return s.out; },
  skiff: () => skiff(rgb('#5a3d25')),
  beacon: () => { const s = new Solid().footing(-0.4, 0.4, -0.4, 0.4, C.stone, 0.18); for (const x of [-1, 1]) for (const z of [-1, 1]) s.face([[x * 0.32 - 0.045, 0.1, z * 0.32], [x * 0.32 + 0.045, 0.1, z * 0.32], [x * 0.15 + 0.04, 1.1, z * 0.15], [x * 0.15 - 0.04, 1.1, z * 0.15]], C.log, [0, 0.5, 0]); return s.box(-0.26, 0.26, 0.54, 0.6, -0.26, 0.26, C.plank).box(-0.26, 0.26, 1.08, 1.22, -0.26, 0.26, C.plank).drum(0, 0, 0.13, 0.03, 1.22, 1.52, 6, FIRE).hip(-0.3, 0.3, -0.3, 0.3, 1.55, 1.95, 0.3, C.roof).out; },
};

// ---- basin: Greek and Macedonian ----
export const B = { wall: rgb('#fbfaf4'), stone: rgb('#d9d8cf'), rock: rgb('#a39f92'), roof: rgb('#54747f'), roof2: rgb('#668a92'), blue: rgb('#22a3a1'), black: rgb('#2a2f36'), pave: rgb('#e6e3d8'), gold: rgb('#d9b04a'), olive: rgb('#7f8c62') };
const basin: Kit = {
  hut: () => new Solid().footing(-0.4, 0.4, -0.3, 0.3, B.rock, 0).box(-0.4, 0.4, 0, 0.32, -0.3, 0.3, B.wall).gable(-0.4, 0.4, -0.3, 0.3, 0.32, 0.45, 'x', B.roof2, B.wall).door(0.05, -0.3, 0.16, 0, 0.23, B.blue).out,
  // A two-floor wing beside a low one, with a walled yard in front.
  house: () => new Solid().footing(-0.6, 0.6, -0.44, 0.44, B.rock).box(-0.58, 0.02, 0, 0.56, -0.42, 0.42, B.wall).gable(-0.58, 0.02, -0.42, 0.42, 0.56, 0.72, 'z', B.roof, B.wall).box(0.02, 0.58, 0, 0.36, -0.05, 0.42, B.wall).gable(0.02, 0.58, -0.05, 0.42, 0.36, 0.48, 'x', B.roof2, B.wall)
    .box(0.02, 0.58, 0, 0.17, -0.42, -0.37, B.wall).box(0.53, 0.58, 0, 0.17, -0.42, -0.05, B.wall).door(-0.28, -0.42, 0.17, 0.05, 0.27, B.blue).door(-0.42, -0.42, 0.08, 0.38, 0.1, B.black).door(-0.14, -0.42, 0.08, 0.38, 0.1, B.black).out,
  // A pillared porch under one low gable.
  house2: () => new Solid().footing(-0.58, 0.58, -0.57, 0.57, B.rock).box(-0.56, 0.56, 0, 0.44, -0.2, 0.55, B.wall).gable(-0.56, 0.56, -0.5, 0.55, 0.44, 0.64, 'z', B.roof, B.wall).columns(-0.48, -0.46, 0.48, -0.46, 4, 0.045, 0.04, 0.46, B.wall).door(0, -0.2, 0.2, 0.05, 0.3, B.blue).out,
  // A stoa: one long open colonnade.
  hall: () => new Solid().footing(-1.05, 1.05, -0.5, 0.5, B.stone, 0.08).box(-1.0, 1.0, 0.08, 0.6, 0.18, 0.44, B.wall).door(0, 0.18, 1.98, 0.08, 0.52, B.blue).columns(-0.98, -0.4, 0.98, -0.4, 10, 0.045, 0.08, 0.6, B.wall).box(-1.02, 1.02, 0.6, 0.7, -0.46, 0.46, B.wall).gable(-1.02, 1.02, -0.46, 0.46, 0.7, 0.92, 'x', B.roof, B.wall, 0.04).out,
  // An agora: colonnades on two sides, a small round shrine on the open square.
  market: () => {
    const s = new Solid().footing(-1.1, 1.1, -0.9, 0.9, B.pave, 0.06).box(-1.05, 1.05, 0.06, 0.42, 0.72, 0.86, B.wall).box(-1.06, -0.93, 0.06, 0.42, -0.75, 0.7, B.wall);
    s.columns(-0.6, 0.5, 1.0, 0.5, 8, 0.042, 0.06, 0.42, B.wall).columns(-0.68, -0.72, -0.68, 0.35, 6, 0.042, 0.06, 0.42, B.wall).gable(-1.06, 1.06, 0.46, 0.88, 0.42, 0.56, 'x', B.roof, B.wall, 0.03).gable(-1.08, -0.64, -0.78, 0.5, 0.42, 0.56, 'z', B.roof2, B.wall, 0.03);
    s.drum(0.3, -0.2, 0.42, 0.42, 0.06, 0.13, 10, B.stone);
    for (let i = 0; i < 6; i++) { const a = (Math.PI * (i + 0.5)) / 3; s.drum(0.3 + 0.29 * Math.cos(a), -0.2 + 0.29 * Math.sin(a), 0.04, 0.035, 0.13, 0.62, 4, B.wall, null); }
    return s.drum(0.3, -0.2, 0.36, 0.36, 0.62, 0.7, 10, B.wall).drum(0.3, -0.2, 0.38, 0, 0.7, 0.98, 10, B.blue).out;
  },
  // A temple with columns on every side, raised on a rock terrace above the roofs.
  landmark: () => {
    const s = new Solid().drum(0, 0, 1.42, 1.15, -FOOT, 0.85, 9, B.rock, B.stone);
    for (let i = 0; i < 6; i++) s.box(-0.26, 0.26, 0, 0.82 - i * 0.14, -1.16 - i * 0.07, -1.0 - i * 0.07, B.pave);
    s.box(-0.88, 0.88, 0.85, 0.93, -0.7, 0.82, B.pave).box(-0.8, 0.8, 0.93, 1.01, -0.63, 0.75, B.wall).box(-0.48, 0.48, 1.01, 1.68, -0.32, 0.45, B.wall);
    for (const z of [-0.56, 0.68]) s.columns(-0.72, z, 0.72, z, 7, 0.06, 1.01, 1.68, B.wall);
    for (const x of [-0.72, 0.72]) s.columns(x, -0.3, x, 0.42, 3, 0.06, 1.01, 1.68, B.wall);
    s.box(-0.8, 0.8, 1.68, 1.75, -0.64, 0.76, B.blue).box(-0.8, 0.8, 1.75, 1.82, -0.64, 0.76, B.wall).gable(-0.8, 0.8, -0.64, 0.76, 1.82, 2.14, 'z', B.roof, B.wall, 0.04);
    return s.door(0, -0.32, 0.24, 1.01, 0.5, B.black).drum(0, -0.62, 0.05, 0, 2.1, 2.36, 4, B.gold, null).out;
  },
  // A theater: half rings of seats that open to the south, round a flat stage floor.
  second: () => {
    const s = new Solid(), n = 10, at = (i: number, r: number, y: number): P3 => { const a = -0.12 + ((Math.PI + 0.24) * i) / n; return [r * Math.cos(a), y, r * Math.sin(a) - 0.3]; };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) { const r = 0.45 + k * 0.2, y = 0.2 + k * 0.19; s.face([at(i, r, y), at(i + 1, r, y), at(i + 1, r + 0.2, y), at(i, r + 0.2, y)], k % 2 ? B.stone : B.wall, [0, -9, 0]).face([at(i, r, y - 0.19), at(i + 1, r, y - 0.19), at(i + 1, r, y), at(i, r, y)], B.rock, at(i + 0.5, 9, y)); }
      s.face([at(i, 1.25, -FOOT), at(i + 1, 1.25, -FOOT), at(i + 1, 1.25, 0.86), at(i, 1.25, 0.86)], B.wall, [0, 0.2, -0.3]).face([at(i, 1.26, 0.87), at(i + 1, 1.26, 0.87), at(i + 1, 1.15, 0.87), at(i, 1.15, 0.87)], B.blue, [0, -9, 0]);
    }
    for (const i of [0, n]) s.face([at(i, 0.45, -FOOT), at(i, 1.25, -FOOT), at(i, 1.25, 0.86), at(i, 0.45, 0.16)], B.stone, [0, 0, 2]);
    s.footing(-0.85, 0.85, -0.95, -0.3, B.pave, 0.05).box(-0.62, 0.62, 0.05, 0.34, -0.92, -0.72, B.wall).columns(-0.55, -0.97, 0.55, -0.97, 5, 0.04, 0.05, 0.34, B.wall);
    return s.face(Array.from({ length: n + 1 }, (_, i) => at(i, 0.45, 0.04)), B.pave, [0, -9, 0]).out;
  },
  wall: () => { const s = new Solid().box(-0.5, 0.5, -FOOT, 0.6, -0.12, 0.12, B.stone, B.pave).box(-0.5, 0.5, 0.0, 0.16, -0.15, 0.15, B.rock); for (const x of [-0.33, 0, 0.33]) s.box(x - 0.1, x + 0.1, 0.6, 0.72, -0.12, -0.04, B.wall); return s.out; },
  tower: () => { const s = new Solid().box(-0.31, 0.31, -FOOT, 1.12, -0.31, 0.31, B.stone, B.pave).box(-0.34, 0.34, 0.86, 0.95, -0.34, 0.34, B.blue); for (const x of [-0.23, 0.23]) for (const z of [-0.23, 0.23]) s.box(x - 0.09, x + 0.09, 1.12, 1.27, z - 0.09, z + 0.09, B.wall); return s.door(0, -0.31, 0.11, 0.5, 0.2, B.black).out; },
  gate: () => { const s = new Solid().box(-0.36, 0.36, -FOOT, 0.8, -0.2, 0.2, B.wall).door(0, -0.2, 0.36, 0, 0.55, B.black).gable(-0.36, 0.36, -0.26, 0.26, 0.8, 1.0, 'z', B.roof, B.wall, 0.05); for (const x of [-0.56, 0.56]) { s.box(x - 0.22, x + 0.22, -FOOT, 1.2, -0.28, 0.28, B.stone, B.pave).box(x - 0.24, x + 0.24, 0.95, 1.03, -0.3, 0.3, B.blue); for (const k of [-0.15, 0.15]) s.box(x + k - 0.07, x + k + 0.07, 1.2, 1.34, -0.28, 0.28, B.wall); } return s.out; },
  // An olive tree.
  plant: () => new Solid().drum(0, 0, 0.04, 0.035, 0, 0.26, 4, rgb('#6e5b45'), null).drum(0, 0, 0.13, 0.22, 0.2, 0.36, 6, B.olive, null).drum(0, 0, 0.22, 0.08, 0.36, 0.56, 6, rgb('#94a176')).out,
  shed: () => new Solid().footing(-0.57, 0.57, -0.38, 0.38, B.rock).box(-0.55, 0.55, 0, 0.36, -0.36, 0.36, B.wall).gable(-0.55, 0.55, -0.36, 0.36, 0.36, 0.5, 'x', B.roof, B.wall).door(-0.27, -0.36, 0.3, 0.05, 0.25, B.black).door(0.27, -0.36, 0.3, 0.05, 0.25, B.black).out,
  jetty: () => jetty(B.pave, B.rock),
  ship: () => { const s = new Solid(); hull(s, 0.76, 0.18, 0.15, 0.24, B.black, B.blue); mast(s, 0.05, 1.05); squareSail(s, 0.08, 0.38, 0.42, 1.0, B.blue, B.wall); return s.out; },
  skiff: () => skiff(rgb('#5d5346')),
  beacon: () => new Solid().footing(-0.38, 0.38, -0.38, 0.38, B.rock, 0.14).drum(0, 0, 0.32, 0.27, 0.1, 0.5, 8, B.stone).drum(0, 0, 0.23, 0.18, 0.5, 1.4, 8, B.wall).drum(0, 0, 0.25, 0.25, 1.36, 1.46, 8, B.blue).drum(0, 0, 0.1, 0.02, 1.46, 1.74, 6, FIRE).columns(-0.13, -0.12, 0.13, -0.12, 2, 0.03, 1.46, 1.72, B.wall).drum(0, 0, 0.23, 0, 1.72, 1.9, 8, B.roof).out,
};

export const KIT: Record<FactionCode, Kit> = { valley, southland, cascadia, basin };
