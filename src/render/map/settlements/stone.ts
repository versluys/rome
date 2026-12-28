// The stone wall of a capital (#202, #397): half as high again as the wall that any large city has, of pale dressed stone, with
// round bastions under the banners of whoever holds it, and a gate between two of them that is shut. It takes the line of the wall
// that stood there. A smaller capital has no wall to replace, so it gets a ring of its own round all that stands in it.
// No Babylon here, so tests and scripts can run it. Original designs, map symbols far larger than life, like the rest of the kit.
import type { FactionCode } from '../../../shared/hexmap';
import type { AnyPart, StonePart } from './kit';
import { box, clash, corners, floorOf, raiseWall, stream, type Item, type Layout, type Place, type Site, type View } from './layout';
import { FOOT_KM, rgb, Solid, type P3, type Rgb, type Shape } from './solid';

interface Look { readonly stone: Rgb; readonly lit: Rgb; readonly foot: Rgb; readonly cloth: Rgb; readonly dark: Rgb; readonly trim: Rgb }
const LOOK: Readonly<Record<FactionCode, Look>> = {
  valley: { stone: rgb('#e4dac3'), lit: rgb('#fbf4e2'), foot: rgb('#a3967d'), cloth: rgb('#c4372b'), dark: rgb('#4a382a'), trim: rgb('#e0b03e') },
  southland: { stone: rgb('#ecd6a2'), lit: rgb('#fdf1d2'), foot: rgb('#b08a54'), cloth: rgb('#f3bd2e'), dark: rgb('#5d3b1d'), trim: rgb('#eab02f') },
  cascadia: { stone: rgb('#c2c0b6'), lit: rgb('#e3e1d6'), foot: rgb('#7f7d73'), cloth: rgb('#3e8a4f'), dark: rgb('#2c2118'), trim: rgb('#f0b92f') },
  basin: { stone: rgb('#e6e4da'), lit: rgb('#fdfcf6'), foot: rgb('#94907f'), cloth: rgb('#22a3a1'), dark: rgb('#2a2f36'), trim: rgb('#d9b04a') },
};

/** A tower that widens under its battlement, and a ring of merlons on top. */
function drum(s: Solid, x: number, r: number, h: number, L: Look): void {
  s.drum(x, 0, r * 1.22, r * 1.04, -FOOT_KM, 0.3, 10, L.foot).drum(x, 0, r * 1.02, r * 0.92, 0.3, h - 0.16, 10, L.stone, null).drum(x, 0, r * 0.92, r * 1.14, h - 0.16, h, 10, L.foot, null).drum(x, 0, r * 1.14, r * 1.14, h, h + 0.12, 10, L.lit, L.stone);
  for (let i = 0; i < 7; i++) { const a = (2 * Math.PI * (i + 0.5)) / 7, u = x + r * Math.cos(a), v = r * Math.sin(a), w = r * 0.2; s.box(u - w, u + w, h + 0.1, h + 0.34, v - w, v + w, L.lit); }
}
/** A pole with a pennon in the color of its people. */
function banner(s: Solid, x: number, y: number, L: Look, k = 1): void {
  s.box(x - 0.025, x + 0.025, y, y + 0.95 * k, -0.025, 0.025, L.dark).dome(x, 0, 0.055, y + 0.94 * k, 0.09, L.trim, 5);
  const at = (u: number, v: number): P3 => [x + 0.02 + u * k, y + v * k, -0.05 * Math.sin(u * 7)];
  s.face([at(0, 0.42), at(0.3, 0.46), at(0.3, 0.84), at(0, 0.9)], L.cloth, [x, y, 9]).face([at(0.3, 0.46), at(0.62, 0.62), at(0.3, 0.84)], L.cloth, [x, y, 9]);
}

const MAKE: Readonly<Record<StonePart, (f: FactionCode) => Shape>> = {
  // One km of it, laid end to end: a sloping foot, dressed courses, a walk and its battlement on both sides.
  rampart: f => {
    const s = new Solid(), L = LOOK[f];
    for (const k of [-1, 1]) s.face([[-0.5, -FOOT_KM, k * 0.3], [0.5, -FOOT_KM, k * 0.3], [0.5, 0.3, k * 0.2], [-0.5, 0.3, k * 0.2]], L.foot, [0, 0, 0]);
    s.box(-0.5, 0.5, 0.28, 0.96, -0.18, 0.18, L.stone, L.foot).box(-0.5, 0.5, 0.88, 0.96, -0.22, 0.22, L.lit, L.foot);
    for (const z of [-0.2, 0.2]) for (const x of [-0.375, -0.125, 0.125, 0.375]) s.box(x - 0.075, x + 0.075, 0.96, 1.14, z - 0.035, z + 0.035, L.lit);
    // The joints of its great blocks, on the side that faces out.
    for (const k of [-1, 1]) for (const [x, y] of [[-0.3, 0.44], [0.08, 0.44], [-0.1, 0.62], [0.3, 0.62], [-0.32, 0.78], [0.12, 0.78]] as const) s.face([[x - 0.1, y, k * 0.184], [x + 0.1, y, k * 0.184], [x + 0.1, y + 0.025, k * 0.184], [x - 0.1, y + 0.025, k * 0.184]], L.foot, [0, y, 0]);
    return s.out;
  },
  bastion: f => { const s = new Solid(), L = LOOK[f]; drum(s, 0, 0.4, 1.42, L); s.door(0, -0.41, 0.1, 0.74, 0.26, L.dark, true); banner(s, 0, 1.5, L, 0.85); return s.out; },
  // Two great drums, and between them the gate: shut, barred, and under a gilded shield.
  portal: f => {
    const s = new Solid(), L = LOOK[f];
    s.box(-0.42, 0.42, -FOOT_KM, 1.3, -0.26, 0.26, L.stone, L.foot).box(-0.42, 0.42, 1.2, 1.3, -0.3, 0.3, L.lit, L.foot);
    for (const x of [-0.3, 0, 0.3]) for (const z of [-0.27, 0.27]) s.box(x - 0.08, x + 0.08, 1.3, 1.48, z - 0.035, z + 0.035, L.lit);
    s.door(0, -0.262, 0.62, 0, 0.92, L.foot, true).door(0, -0.28, 0.5, 0, 0.82, L.dark, true);
    for (const y of [0.2, 0.48]) s.face([[-0.24, y, -0.302], [0.24, y, -0.302], [0.24, y + 0.06, -0.302], [-0.24, y + 0.06, -0.302]], L.trim, [0, y, 9]);
    s.face([[-0.012, 0, -0.3], [0.012, 0, -0.3], [0.012, 0.8, -0.3], [-0.012, 0.8, -0.3]], L.stone, [0, 0.4, 9]);
    s.face(Array.from({ length: 8 }, (_, i): P3 => [0.13 * Math.cos(i * 0.785), 1.07 + 0.13 * Math.sin(i * 0.785), -0.31]), L.trim, [0, 1, 9]).face(Array.from({ length: 8 }, (_, i): P3 => [0.085 * Math.cos(i * 0.785), 1.07 + 0.085 * Math.sin(i * 0.785), -0.325]), L.cloth, [0, 1, 9]);
    for (const x of [-0.72, 0.72]) { drum(s, x, 0.4, 1.72, L); s.door(x, -0.42, 0.1, 0.96, 0.28, L.dark, true); banner(s, x, 1.8, L); }
    return s.out;
  },
};
export const isStone = (part: string): part is StonePart => part in MAKE;
export const stoneShape = (f: FactionCode, part: StonePart): Shape => MAKE[part](f);
/** The color a course of it has while it goes up. */
export const stoneOf = (f: FactionCode): Rgb => LOOK[f].stone;

const AS: Readonly<Partial<Record<AnyPart, StonePart>>> = { wall: 'rampart', tower: 'bastion', gate: 'portal' };
/** Steps round the ring, as in layout.ts. */
const STEPS = 72;

/** The line of a ring that takes in everything there, and stays on dry ground that nobody else has. */
function roundAll(p: Place, items: readonly Item[], site: Site, g: number): [number, number][] {
  const far = Array.from({ length: STEPS }, () => 0), all: number[] = [];
  for (const i of items) for (const [x, z] of floorOf(i)) {
    const d = Math.hypot(x - p.x, z - p.z), a = Math.atan2(z - p.z, x - p.x), at = Math.round((a / (2 * Math.PI)) * STEPS);
    all.push(d);
    for (let k = -3; k <= 3; k++) { const n = (at + k + 2 * STEPS) % STEPS; far[n] = Math.max(far[n]!, d); }
  }
  const least = 0.72 * Math.max(...all, 1), full = far.map(d => Math.max(least, d));
  return full.map((_, n) => {
    // The average of its neighbors, so that the line runs smoothly, and never through what lies there.
    let r = 0; for (let k = -4; k <= 4; k++) r += full[(n + k + STEPS) % STEPS]! / 9;
    r = Math.max(r, full[n]!) + 0.62 * g;
    const a = (2 * Math.PI * n) / STEPS, free = (q: number): boolean => { const x = p.x + q * Math.cos(a), z = p.z + q * Math.sin(a); return site.dry(x, z) && !site.taken?.(x, z) && !site.outside?.(x, z); };
    while (r > least * 0.5 && !(free(r) && free(r + 0.3 * g) && free(r - 0.3 * g))) r -= 0.2;
    return [p.x + r * Math.cos(a), p.z + r * Math.sin(a)];
  });
}

/** The pieces of a stone wall round a place. `there`: everything it has to take in when the place has no wall yet. */
export function stoneRing(p: Place, l: Layout, there: readonly Item[], site: Site, view: View): { readonly items: Item[]; readonly line: [number, number][] } {
  const g = view.grow, stone = (i: Item): Item => ({ ...i, part: AS[i.part] ?? i.part });
  if (l.wall.length) return { items: l.items.filter(i => AS[i.part]).map(stone), line: l.wall };
  const line = roundAll(p, there, site, g), items: Item[] = [], X = (x: number): number => p.x + x * g, Z = (z: number): number => p.z + z * g;
  // In the shrunken measure of layout.ts, so that towers and gates keep their distance at every zoom.
  raiseWall({ ...p, x: 0, z: 0 }, p.style, { groundY: (x, z) => site.groundY(X(x), Z(z)) / g, dry: (x, z) => site.dry(X(x), Z(z)), road: (x, z) => site.road(X(x), Z(z)) / g }, line.map(([x, z]) => [(x - p.x) / g, (z - p.z) / g]), items, stream(`${p.id}:stone`));
  return { items: items.map(i => stone({ ...i, x: X(i.x), z: Z(i.z), scale: i.scale * g, ...(i.to && { to: [X(i.to[0]), Z(i.to[1])] as [number, number] }) })), line };
}

const STAYS: ReadonlySet<AnyPart> = new Set(['landmark', 'second', 'hall', 'market']);
/** What stands there once the wall does: its towers are broader than those before, so a house or a tree under one is gone. */
export function within(items: readonly Item[], ring: readonly Item[]): Item[] {
  const solid = ring.filter(i => !i.to);
  return items.filter(i => !AS[i.part] && (i.to || STAYS.has(i.part) || !solid.some(o => clash(i, o))));
}

/** The same wall while it goes up: from the gate in front round to the back. `old`: the wall it replaces, which stands until its turn comes. */
export function ringRising(p: Place, ring: readonly Item[], old: readonly Item[], turns: number): Item[] {
  const share = Math.min(0.86, Math.max(0.12, (4.5 - turns) / 4.5)), order = (i: Item): number => { const x = i.to ? (i.x + i.to[0]) / 2 : i.x, z = i.to ? (i.z + i.to[1]) / 2 : i.z; return Math.abs(Math.atan2(x - p.x, p.z - z)) / Math.PI; };
  const up = ring.filter(i => order(i) < share), tint = stoneOf(p.style);
  return [...old.filter(i => order(i) >= share), ...up.map((i): Item => (i.to ? { ...i, part: 'course', scale: i.scale * (1.15 + 0.75 * Math.max(0, share - order(i))), tint } : order(i) < share - 0.3 ? i : { ...i, part: 'scaffold', turn: 0, scale: i.scale * (i.part === 'portal' ? 0.8 : 0.46) }))];
}
/** Whether a field lies on the line of a wall. */
export const onLine = (line: readonly (readonly [number, number])[], x: number, z: number, r: number): boolean => line.some(([a, b]) => Math.hypot(a - x, b - z) < r);
/** The corners of a piece, for tests. */
export const feet = (i: Item): [number, number][] => corners(box(i.part, i.x, i.z, i.turn, i.scale));
