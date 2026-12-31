// Towns founded in a campaign (#316): where one is drawn, and what is to be seen while it is being built. It grows on the very
// spots where its first houses will stand: staked plots, then timber frames, then walls with half a roof, then the house of its
// people. Round them stand the settlers' tents, their timber, a hoist and the founder's flag. What enemies burn down smokes
// until the player gives another order. Original designs, map symbols far larger than life, like the rest of the kit.
// No Babylon here, so tests and scripts can run it.
import type { SideId } from '../../../shared/campaign';
import type { FactionCode, SettlementSize } from '../../../shared/hexmap';
import type { WorkPart } from './kit';
import { clash, floorOf, hidden, layout, RADIUS, stream, VIEWS, type Item, type Layout, type Place, type Site, type View } from './layout';
import { beam } from './mines';
import { FOOT_KM, rgb, Solid, type P3, type Rgb, type Shape } from './solid';

/** A town of this campaign as the map is told of it. */
export interface NewTown {
  /** The harbor's id, which is the town's too. */ readonly id: string;
  readonly name: string; readonly hex: string; readonly region: string;
  /** Who builds or holds it. */ readonly by: SideId;
  readonly size: SettlementSize;
  /** The turns until it stands. Missing for one that does. */ readonly turns?: number;
  /** Enemies have just burnt it down. */ readonly burnt?: true;
}

const EARTH = rgb('#8b6f49'), POST = rgb('#7d5630'), CUT = rgb('#d2a466'), PALE = rgb('#e6c58f'), ROPE = rgb('#f0e4c4'), STONE = rgb('#b3a994'), CANVAS = rgb('#f1e6cb'), SHADE = rgb('#d9c9a4'), DARK = rgb('#2a2018');
/** Parts painted white here and dyed when they are placed. */
const DYED = rgb('#ffffff'), DYED_DARK = rgb('#c4c4c4');
/** The roofs each people lays (kit.ts). */
const ROOF: Readonly<Record<FactionCode, Rgb>> = { valley: rgb('#b04c32'), southland: rgb('#e3c078'), cascadia: rgb('#6b5236'), basin: rgb('#5b7f95') };

/** The timber frame of a house: posts, beams, a ridge and its rafters. `from`: rafters only east of this. */
function frame(s: Solid, from: number): void {
  for (const x of [-0.54, 0, 0.54]) for (const z of [-0.36, 0.36]) s.box(x - 0.045, x + 0.045, 0.05, 0.46, z - 0.045, z + 0.045, CUT, PALE);
  for (const z of [-0.36, 0.36]) beam(s, [-0.62, 0.46, z], [0.62, 0.46, z], 0.045, PALE);
  for (const x of [-0.54, 0.54]) { beam(s, [x, 0.46, 0], [x, 0.84, 0], 0.035, CUT); beam(s, [x, 0.44, -0.36], [x, 0.44, 0.36], 0.035, CUT); }
  beam(s, [Math.max(-0.64, from), 0.84, 0], [0.64, 0.84, 0], 0.04, PALE);
  for (let x = -0.54; x <= 0.55; x += 0.27) if (x >= from) for (const z of [-0.44, 0.44]) beam(s, [x, 0.42, z], [x, 0.84, 0], 0.032, CUT);
}
/** A lump of low-polygon smoke. */
export function puff(s: Solid, x: number, y: number, z: number, r: number, c: Rgb): void { s.dome(x, z, r, y, r * 0.85, c, 7).drum(x, z, r * 0.5, r, y - r * 0.55, y, 7, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], null); }
/** Smoke from a chimney's top, one billow into the next, wider and paler as the west wind takes it. `k`: its size. */
export function plume(s: Solid, x: number, y: number, z: number, k: number, from: string, to: string): void {
  const a = rgb(from), b = rgb(to), n = k < 1 ? 5 : 6;
  for (let i = 0; i < n; i++) { const t = i / (n - 1), q = t * t; puff(s, x + k * (0.02 + 0.2 * t + 0.4 * q), y + k * (0.08 + 0.225 * i), z + k * 0.07 * Math.sin(i * 2.3), k * (0.13 + 0.25 * t - 0.12 * Math.max(0, t - 0.75) * 4 * t) * (i % 2 ? 0.94 : 1.06), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
}

export const WORK_KIT: Record<WorkPart, () => Shape> = {
  // A plot marked out with stakes and cord, its corner stones laid.
  plot: () => {
    const s = new Solid().face([[-0.6, 0.03, -0.42], [0.6, 0.03, -0.42], [0.6, 0.03, 0.42], [-0.6, 0.03, 0.42]], EARTH, [0, -9, 0]).footing(-0.6, 0.6, -0.42, 0.42, EARTH, 0.02);
    for (const x of [-0.6, 0, 0.6]) for (const z of [-0.42, 0.42]) s.box(x - 0.035, x + 0.035, 0, 0.34, z - 0.035, z + 0.035, CUT, PALE);
    for (const z of [-0.42, 0.42]) s.box(-0.6, 0.6, 0.22, 0.255, z - 0.012, z + 0.012, ROPE);
    for (const x of [-0.6, 0.6]) s.box(x - 0.012, x + 0.012, 0.22, 0.255, -0.42, 0.42, ROPE);
    for (const [x, z] of [[-0.42, -0.24], [-0.2, -0.27], [-0.44, 0.02], [0.4, 0.24], [0.14, 0.27]] as const) s.box(x - 0.1, x + 0.1, 0.02, 0.13, z - 0.07, z + 0.07, STONE);
    return s.out;
  },
  // The frame of a house on its stone footing, open to the sky.
  bones: () => { const s = new Solid().footing(-0.6, 0.6, -0.42, 0.42, STONE, 0.05); frame(s, -1); return s.out; },
  // Walls going up, and rafters over the half that has no roof yet.
  shell: () => {
    const s = new Solid().footing(-0.6, 0.6, -0.42, 0.42, STONE, 0.05).box(-0.56, 0.02, 0.05, 0.44, -0.38, 0.38, PALE, CUT).box(0.02, 0.56, 0.05, 0.24, -0.38, 0.38, CUT, PALE);
    s.door(-0.27, -0.38, 0.17, 0.05, 0.29, DARK).face([[-0.56, 0.44, -0.38], [-0.56, 0.44, 0.38], [-0.56, 0.83, 0]], PALE, [0, 0.4, 0]).face([[0.02, 0.44, -0.38], [0.02, 0.44, 0.38], [0.02, 0.83, 0]], CUT, [-1, 0.4, 0]);
    frame(s, 0.05);
    // A ladder against the eaves.
    for (const x of [0.2, 0.36]) beam(s, [x, 0.02, -0.72], [x, 0.56, -0.42], 0.022, POST);
    for (let k = 1; k < 5; k++) s.box(0.2, 0.36, 0.11 * k, 0.11 * k + 0.03, -0.72 + 0.061 * k - 0.015, -0.72 + 0.061 * k + 0.015, POST);
    return s.out;
  },
  // The half of its roof that lies already, in the color of its people's roofs.
  cover: () => { const s = new Solid(); for (const z of [-1, 1]) s.face([[-0.64, 0.4, z * 0.46], [0.02, 0.4, z * 0.46], [0.02, 0.87, 0], [-0.64, 0.87, 0]], z < 0 ? DYED : DYED_DARK, [-0.3, -0.5, 0]); return s.out; },
  // A settler's tent, its flaps open, and a band in the founder's color.
  tent: () => {
    const s = new Solid().footing(-0.36, 0.36, -0.4, 0.4, EARTH, 0), at = (x: number, y: number, z: number): P3 => [x, y, z];
    for (const k of [-1, 1]) s.face([at(k * 0.4, 0, -0.42), at(k * 0.4, 0, 0.42), at(0, 0.62, 0.42), at(0, 0.62, -0.42)], k < 0 ? CANVAS : SHADE, [0, 0, 0]);
    s.face([at(-0.4, 0, 0.42), at(0.4, 0, 0.42), at(0, 0.62, 0.42)], SHADE, [0, 0.2, 0]).face([at(-0.4, 0, -0.42), at(-0.13, 0, -0.42), at(0, 0.62, -0.42)], CANVAS, [0, 0.2, 0]).face([at(0.4, 0, -0.42), at(0.13, 0, -0.42), at(0, 0.62, -0.42)], CANVAS, [0, 0.2, 0]);
    return s.door(0, -0.38, 0.26, 0, 0.42, DARK).box(-0.02, 0.02, 0.55, 0.76, -0.44, -0.4, POST).out;
  },
  band: () => { const s = new Solid(), p = (k: number, f: number, z: number): P3 => [k * 0.4 * (1 - f) * 1.03, 0.62 * f + 0.012, z]; for (const k of [-1, 1]) for (const [a, b] of [[0.16, 0.36], [0.82, 1]] as const) s.face([p(k, a, -0.425), p(k, a, 0.425), p(k, b, 0.425), p(k, b, -0.425)], k < 0 ? DYED : DYED_DARK, [0, 0, 0]); return s.out; },
  // Squared timber in a stack, crossed at the top, and two baulks not stacked yet.
  lumber: () => {
    const s = new Solid().footing(-0.54, 0.54, -0.34, 0.34, EARTH, 0);
    for (let y = 0; y < 3; y++) for (let k = 0; k < 4 - y; k++) { const z = -0.24 + 0.075 * y + k * 0.155; s.box(-0.5 + 0.03 * ((k + y) % 2), 0.48 + 0.03 * ((k + y) % 2), 0.13 * y, 0.13 * y + 0.115, z - 0.064, z + 0.064, k % 2 ? CUT : POST, k % 2 ? PALE : CUT); }
    beam(s, [-0.2, 0.44, -0.24], [0.26, 0.44, 0.24], 0.04, PALE);
    return s.box(-0.46, 0.3, 0, 0.09, -0.34, -0.27, PALE).out;
  },
  // A hoist: two long legs, a stay, and a beam hanging from the rope.
  hoist: () => {
    const s = new Solid().footing(-0.4, 0.4, -0.34, 0.4, EARTH, 0);
    for (const x of [-0.34, 0.34]) beam(s, [x, 0, -0.16], [0, 1.42, 0.12], 0.045, CUT);
    beam(s, [0, 0.02, 0.62], [0, 1.4, 0.12], 0.035, POST); beam(s, [-0.2, 0.6, -0.04], [0.2, 0.62, -0.04], 0.03, POST);
    beam(s, [0, 1.36, 0.14], [0, 1.24, -0.42], 0.045, PALE);
    return s.box(-0.014, 0.014, 0.62, 1.24, -0.42, -0.392, ROPE).box(-0.36, 0.36, 0.52, 0.63, -0.46, -0.35, PALE).out;
  },
  // A tall pole for the founder's flag, which is a part of its own to be dyed.
  pole: () => { const s = new Solid().footing(-0.16, 0.16, -0.16, 0.16, STONE, 0.1); return s.drum(0, 0, 0.045, 0.03, 0.1, 2.1, 5, PALE).dome(0, 0, 0.07, 2.08, 0.12, rgb('#e0b03e'), 5).out; },
  flag: () => { const s = new Solid(), n = 4, p = (k: number, y: number): P3 => [0.04 + k * 0.26, y - 0.02 * k * k * 0.4, -0.09 * Math.sin(k * 1.7)]; for (let k = 0; k < n; k++) { const t = (q: number) => 0.31 * (1 - (q / n) * 0.35); s.face([p(k, 1.72 - t(k)), p(k + 1, 1.72 - t(k + 1)), p(k + 1, 1.72 + t(k + 1)), p(k, 1.72 + t(k))], k % 2 ? DYED_DARK : DYED, [k * 0.26, 1.7, 9]); } return s.out; },
  // What is left after a fire: blackened posts, one of them fallen, embers between them.
  char: () => {
    const s = new Solid().footing(-0.6, 0.6, -0.42, 0.42, rgb('#4a4038'), 0.04), black = rgb('#2b2420'), ash = rgb('#6a5e54');
    for (const [x, z, h] of [[-0.54, -0.36, 0.5], [0, -0.36, 0.22], [0.54, -0.36, 0.38], [-0.54, 0.36, 0.3], [0.1, 0.36, 0.56], [0.54, 0.36, 0.18]] as const) s.box(x - 0.05, x + 0.05, 0.04, h, z - 0.05, z + 0.05, black);
    beam(s, [-0.5, 0.42, -0.34], [0.32, 0.08, 0.2], 0.05, black); beam(s, [0.1, 0.5, 0.34], [0.5, 0.06, -0.26], 0.04, black);
    for (const [x, z, r] of [[-0.24, 0.02, 0.24], [0.28, -0.08, 0.2]] as const) s.drum(x, z, r, r * 0.3, 0.04, 0.2, 6, ash, rgb('#ff8a2e'));
    return s.out;
  },
  // Fire at the foot, and smoke that leans with the west wind.
  smoke: () => {
    const s = new Solid();
    for (const [x, z, r, h] of [[-0.12, 0, 0.17, 0.62], [0.14, 0.05, 0.13, 0.46], [0.02, -0.12, 0.11, 0.38]] as const) s.drum(x, z, r, 0, 0.02, h, 5, rgb(h > 0.5 ? '#ff8a2e' : '#ffc34d'), null);
    ([[0.05, 0.75, 0.2, '#3a322d'], [0.16, 1.1, 0.27, '#4a413b'], [0.36, 1.5, 0.35, '#5c534c'], [0.66, 1.92, 0.42, '#6f665f'], [1.04, 2.3, 0.46, '#857c74']] as const).forEach(([x, y, r, c]) => puff(s, x, y, 0.03 * r, r, rgb(c)));
    return s.out;
  },
  // A great building begun: its floor laid, walls of hewn stone waist high, and a scaffold of poles and planks round them.
  scaffold: () => {
    const s = new Solid().footing(-1.05, 1.05, -0.8, 0.8, STONE, 0.12), wall = rgb('#d8cfba'), top = rgb('#eee6d2');
    s.box(-0.82, 0.82, 0.12, 0.74, 0.42, 0.6, wall, top).box(-0.82, -0.64, 0.12, 0.6, -0.5, 0.42, wall, top).box(0.64, 0.82, 0.12, 0.44, -0.5, 0.42, wall, top).box(-0.82, -0.22, 0.12, 0.38, -0.5, -0.36, wall, top).box(0.26, 0.82, 0.12, 0.3, -0.5, -0.36, wall, top);
    for (const x of [-0.98, -0.33, 0.33, 0.98]) for (const z of [-0.68, 0.74]) s.box(x - 0.035, x + 0.035, 0.1, z < 0 ? 1.12 : 1.5, z - 0.035, z + 0.035, CUT, PALE);
    for (const [z, y] of [[-0.66, 0.56], [0.72, 0.62], [0.72, 1.12]] as const) s.box(-1.06, 1.06, y, y + 0.05, z - 0.1, z + 0.1, PALE);
    beam(s, [-0.98, 0.14, -0.72], [-0.33, 0.58, -0.72], 0.028, POST); beam(s, [0.98, 0.14, -0.72], [0.33, 0.58, -0.72], 0.028, POST); beam(s, [-0.98, 0.66, 0.68], [-0.33, 1.14, 0.68], 0.028, POST); beam(s, [0.98, 0.66, 0.68], [0.33, 1.14, 0.68], 0.028, POST);
    // The crane, with a block on its rope.
    beam(s, [0.1, 0.12, 0.1], [0.1, 1.55, 0.1], 0.05, CUT); beam(s, [0.42, 1.3, 0.1], [-0.62, 1.82, -0.1], 0.045, PALE);
    return s.box(-0.63, -0.6, 1.1, 1.8, -0.115, -0.085, ROPE).box(-0.78, -0.45, 0.9, 1.1, -0.2, 0, top).out;
  },
  // One km of wall going up: some courses laid, unevenly, and poles with a plank along it. Dyed in the stone or wood of its people.
  course: () => {
    const s = new Solid();
    ([[-0.5, -0.26, 0.4], [-0.26, 0.02, 0.28], [0.02, 0.28, 0.36], [0.28, 0.5, 0.22]] as const).forEach(([a, b, h], i) => s.box(a, b, -FOOT_KM, h, -0.11, 0.11, i % 2 ? DYED_DARK : DYED, DYED));
    for (const x of [-0.42, 0.1]) s.box(x - 0.025, x + 0.025, -0.3, 0.72, -0.23, -0.18, rgb('#d9ab6d'));
    return s.box(-0.5, 0.3, 0.46, 0.5, -0.26, -0.12, rgb('#efd6a8')).out;
  },
  // Burning lime for the mortar: a squat kiln alight, and pale smoke that leans with the west wind.
  limekiln: () => {
    const s = new Solid().footing(-0.38, 0.38, -0.38, 0.38, STONE, 0.05).drum(0, 0, 0.36, 0.25, 0.05, 0.62, 8, STONE, DARK).door(0, -0.345, 0.24, 0.06, 0.28, DARK, true).door(0, -0.36, 0.15, 0.06, 0.18, rgb('#ff9a33'), true);
    plume(s, 0.02, 0.62, 0, 0.95, '#c4bdb1', '#f3f0ea');
    return s.out;
  },
  // Dust that a falling wall or a roof on its way up leaves in the air for a moment.
  dust: () => { const s = new Solid(); ([[-0.34, 0.1, 0.24], [0.32, 0.12, 0.27], [0, 0.18, 0.3], [-0.1, 0.1, -0.24]] as const).forEach(([x, y, r], i) => puff(s, x, y, i < 3 ? 0.1 * i : 0.2, Math.abs(r), rgb(i % 2 ? '#dccfb4' : '#e8ddc6'))); return s.out; },
};

/** What stands on each plot, from the middle of the town out, by the turns that are left. */
const GROWS: readonly (readonly (WorkPart | 'home')[])[] = [
  ['home', 'shell', 'home', 'shell', 'home'], ['home', 'shell', 'shell', 'bones', 'bones'], ['shell', 'shell', 'bones', 'plot', 'plot'], ['shell', 'bones', 'plot', 'plot', 'plot'],
];

/** The building site in one view, on the spots of the town that is to stand there. `p.color`: the founder's. */
export function worksLayout(p: Place, site: Site, view: View = VIEWS[0]!): Layout {
  const w = p.works!, town = layout(p, site, view), g = view.grow, rnd = stream(`${p.id}:works`), plan = GROWS[Math.max(1, Math.min(4, w.turns)) - 1]!, items: Item[] = [], dye = rgb(p.color ?? '#ffffff');
  const both = (i: Item, over: WorkPart, tint: Rgb): void => { items.push(i, { ...i, part: over, tint }); };
  town.items.filter(i => i.part === 'house' || i.part === 'hut' || i.part === 'house2').forEach((home, k) => {
    const part = w.burnt ? 'char' : plan[k] ?? 'plot', i: Item = { ...home, part: part === 'home' ? home.part : part };
    if (part === 'shell') both(i, 'cover', ROOF[p.style]); else items.push(i);
    if (w.burnt && k < 3) items.push({ ...i, part: 'smoke', turn: 0, scale: i.scale * (1.15 - 0.2 * k) });
  });
  if (w.burnt) return { ...town, items, fields: [] };
  const firm = (i: Item): boolean => {
    const f = floorOf(i), y = f.map(([x, z]) => site.groundY(x, z));
    return [...f, [i.x, i.z] as [number, number]].every(([x, z]) => site.dry(x, z) && !site.taken?.(x, z)) && Math.max(...y) - Math.min(...y) < FOOT_KM * i.scale * 0.9 && site.road(i.x, i.z) > 0.3 && !items.some(o => clash(i, o));
  };
  /** In the free spot nearest to the middle, or to the edge of the houses. */
  const put = (part: WorkPart, near: number, scale: number, over?: WorkPart): void => {
    const lean = (rnd() - 0.5) * 0.5, from = rnd() * 6.28, tone = rnd();
    for (let r = near * RADIUS[1]; r < RADIUS[1] * 2; r += 0.22) for (let q = 0, n = Math.max(1, Math.ceil(r * 9)); q < n; q++) {
      const a = from + (2 * Math.PI * q) / n, i: Item = { part, x: p.x + r * view.room * Math.cos(a), z: p.z + r * view.room * Math.sin(a), turn: lean, scale: scale * g, tone };
      if (firm(i)) { if (over) both(i, over, dye); else items.push(i); return; }
    }
  };
  put('pole', 0, 1.15, 'flag'); put('hoist', 0.3, 1.1); put('tent', 0.7, 1.05, 'band'); put('lumber', 0.5, 1); put('tent', 0.9, 0.95, 'band');
  if (g < 2) { put('lumber', 0.8, 0.85); put('tent', 1, 0.9, 'band'); }
  return { ...town, items, fields: w.turns <= 2 ? town.fields : [], radius: Math.max(town.radius, ...items.map(i => Math.hypot(i.x - p.x, i.z - p.z) + 0.4)) };
}

/**
 * Where a founded town is drawn: on dry level ground of its own hex, beside the quay, in sight of the camera, and on no
 * village or mine. `quay`: where its harbor's jetty meets the land. `full`: ground that others stand on, x, z, radius, km.
 */
export function townSpot(quay: readonly [number, number], site: Site, inHex: (x: number, z: number) => boolean, full: readonly (readonly [number, number, number])[] = []): [number, number] {
  const R = RADIUS[1], all: { x: number; z: number; score: number }[] = [], far = 13, near = full.filter(f => Math.hypot(f[0] - quay[0], f[1] - quay[1]) < far * 1.5 + f[2] + R);
  const spots: [number, number][] = [[0, 0], ...[0.5, 1].flatMap(q => Array.from({ length: 8 }, (_, i): [number, number] => [q * R * Math.cos((i * Math.PI) / 4), q * R * Math.sin((i * Math.PI) / 4)]))];
  for (let z = quay[1] - far; z <= quay[1] + far; z += 0.65) for (let x = quay[0] - far; x <= quay[0] + far; x += 0.65) {
    const off = Math.hypot(x - quay[0], z - quay[1]);
    if (off > far || !inHex(x, z) || !site.dry(x, z)) continue;
    let good = 0, lo = Infinity, hi = -Infinity;
    for (const [u, v] of spots) { if (site.dry(x + u, z + v)) good++; const y = site.groundY(x + u, z + v); lo = Math.min(lo, y); hi = Math.max(hi, y); if (!inHex(x + u, z + v)) good -= 0.3; }
    const crowd = near.reduce((n, [a, b, r]) => n + Math.max(0, r + R - Math.hypot(a - x, b - z)), 0);
    all.push({ x, z, score: good / spots.length - 0.055 * Math.abs(off - R - 0.9) - 0.5 * Math.max(0, hi - lo - 0.5) - 0.35 * crowd });
  }
  all.sort((a, b) => b.score - a.score);
  let best: (typeof all)[number] | undefined;
  for (const c of all.slice(0, 40)) { const score = c.score - 0.5 * Math.min(2, hidden(site, c.x, c.z) + hidden(site, c.x, c.z - R)); if (!best || score > best.score) best = { ...c, score }; }
  return best ? [best.x, best.z] : [quay[0], quay[1]];
}
