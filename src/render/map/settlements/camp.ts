// A camp before a walled city (#373): tents behind a line of stakes, the flag of whoever lies there, and in front of them what they
// build to break in with. First its bare frame on wheels, then a roof of hides over a ram with a bronze head, or over the men who will
// dig under the wall. It lies between the army and the city, and whatever they build faces the wall.
// Original designs, map symbols far larger than life, like the rest of the kit. No Babylon here, so tests and scripts can run it.
import type { FactionCode } from '../../../shared/hexmap';
import type { CampPart } from './kit';
import { clash, floorOf, stream, VIEWS, type Item, type Layout, type Place, type Site, type View } from './layout';
import { beam } from './mines';
import { FOOT_KM, rgb, Solid, type P3, type Rgb, type Shape } from './solid';

/** What an army builds there: how long it still takes, 0 when it stands. */
export interface CampWorks { readonly builds: 'ram' | 'roof'; readonly turns: number }
/** A camp as the map is told of it. */
export interface MapCamp {
  /** The army's id. */ readonly id: number;
  readonly hex: string; readonly by: FactionCode;
  /** The city it lies before. */ readonly place: string;
  /** Missing when he cannot make out what they build. */ readonly works?: CampWorks;
}

const WOOD = rgb('#7d5630'), CUT = rgb('#d2a466'), PALE = rgb('#e6c58f'), IRON = rgb('#4b4640'), HIDE = rgb('#9a5f3a'), HIDE2 = rgb('#7f4a2c'), PATCH = rgb('#b98055'), BRONZE = rgb('#e2a63a'), GOLD = rgb('#f4cf6a'), EARTH = rgb('#8b6f49'), TRUNK = rgb('#5e3d22'), STONE = rgb('#a89d88'), ROPE = rgb('#f0e4c4');

function wheel(s: Solid, x: number, z: number, r: number): void {
  for (const k of [-0.05, 0.05]) {
    const ring = (q: number): P3[] => Array.from({ length: 10 }, (_, i): P3 => [x + k * (q === r ? 1 : 1.25), r + q * Math.sin((i * Math.PI) / 5), z + q * Math.cos((i * Math.PI) / 5)]);
    s.face(ring(r), WOOD, [x, r, z]).face(ring(r * 0.72), CUT, [x, r, z]).face(ring(r * 0.26), IRON, [x, r, z]);
  }
}
/** The carriage that both stand on. */
function carriage(s: Solid): void {
  for (const x of [-0.4, 0.4]) {
    beam(s, [x, 0.24, -0.95], [x, 0.24, 0.95], 0.06, CUT);
    for (const z of [-0.62, 0.02, 0.66]) wheel(s, x * 1.22, z, 0.24);
    for (const z of [-0.88, -0.28, 0.3, 0.88]) beam(s, [x, 0.24, z], [x, 0.8, z], 0.045, PALE);
    beam(s, [x, 0.8, -0.95], [x, 0.8, 0.95], 0.045, CUT);
  }
  for (const z of [-0.88, 0, 0.88]) beam(s, [-0.4, 0.24, z], [0.4, 0.24, z], 0.045, CUT);
  for (const z of [-0.88, -0.28, 0.3, 0.88]) for (const x of [-0.4, 0.4]) beam(s, [x, 0.8, z], [0, 1.2, z], 0.035, PALE);
  beam(s, [0, 1.2, -0.95], [0, 1.2, 0.95], 0.045, PALE);
}
/** Raw hides over the ridge, in overlapping strips, so that fire does not catch. `low`: how far down the sides they hang. */
function hides(s: Solid, low: number): void {
  const n = 5;
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) {
    const a = -1.08 + (2.16 * i) / n, b = a + 2.16 / n + 0.05, c = (i + (k > 0 ? 1 : 0)) % 2 ? HIDE : HIDE2;
    s.face([[k * 0.56, 0.72, a], [k * 0.56, 0.72, b], [0, 1.3, b], [0, 1.3, a]], c, [0, 0, 0]);
    s.face([[k * 0.56, 0.72, a], [k * 0.56, 0.72, b], [k * 0.5, low, b - 0.06], [k * 0.5, low, a + 0.06]], c, [0, 0.6, 0]);
  }
  for (const [k, z] of [[-1, -0.5], [-1, 0.42], [1, 0.1]] as const) s.face([[k * 0.44, 0.86, z], [k * 0.44, 0.86, z + 0.26], [k * 0.2, 1.11, z + 0.24], [k * 0.2, 1.11, z + 0.03]], PATCH, [0, 0, 0]);
  s.box(-0.05, 0.05, 1.27, 1.34, -1.1, 1.1, WOOD, CUT);
}

export const CAMP_KIT: Record<CampPart, () => Shape> = {
  // A frame on wheels, with the trunk and the wheels that are still to go on beside it.
  engine0: () => { const s = new Solid(); carriage(s); beam(s, [0.95, 0.12, -0.8], [0.95, 0.12, 0.7], 0.1, TRUNK); beam(s, [-0.98, 0.07, -0.5], [-0.86, 0.07, 0.6], 0.06, PALE); return s.out; },
  // The ram under its roof, its bronze head out in front.
  ram: () => {
    const s = new Solid(); carriage(s); hides(s, 0.46);
    beam(s, [0, 0.54, -1.42], [0, 0.54, 0.86], 0.125, TRUNK);
    for (const z of [-1.2, -0.7, 0.1, 0.6]) beam(s, [0, 0.54, z - 0.03], [0, 0.54, z + 0.03], 0.14, IRON);
    // The head of a ram, its horns curled back.
    beam(s, [0, 0.54, -1.76], [0, 0.56, -1.36], 0.19, BRONZE); beam(s, [0, 0.47, -1.92], [0, 0.5, -1.72], 0.12, GOLD);
    for (const k of [-1, 1]) { const c: P3[] = [[k * 0.17, 0.74, -1.5], [k * 0.33, 0.78, -1.38], [k * 0.38, 0.6, -1.3], [k * 0.36, 0.44, -1.42], [k * 0.32, 0.46, -1.58]]; for (let i = 0; i < 4; i++) beam(s, c[i]!, c[i + 1]!, 0.055, GOLD); }
    for (const z of [-0.6, 0.5]) for (const x of [-0.012, 0.012]) s.box(x - 0.012, x + 0.012, 0.66, 1.18, z - 0.012, z + 0.012, ROPE);
    return s.out;
  },
  // The same roof without the trunk: under it men dig, and what they dig lies behind.
  roof: () => {
    const s = new Solid(); carriage(s); hides(s, 0.14);
    s.face([[-0.5, 0.16, -1.02], [0.5, 0.16, -1.02], [0.56, 0.72, -1.08], [0, 1.3, -1.1], [-0.56, 0.72, -1.08]], HIDE, [0, 0.6, 0]).face([[-0.22, 0.16, -1.09], [0.22, 0.16, -1.09], [0.22, 0.66, -1.1], [-0.22, 0.66, -1.1]], rgb('#2a2018'), [0, 0.4, 0]);
    for (const x of [-0.17, 0, 0.17]) beam(s, [x + 0.8, 0.02, 0.5], [x + 0.6, 0.86, 0.5], 0.025, PALE);
    for (const x of [0.63, 0.8, 0.97]) s.box(x - 0.07, x + 0.07, 0, 0.16, 0.47, 0.53, IRON);
    return s.drum(-0.92, 0.55, 0.38, 0.08, -FOOT_KM * 0.3, 0.42, 7, EARTH).out;
  },
  // One km of sharpened stakes, leaning toward the enemy, on a bank of earth.
  stakes: () => {
    const s = new Solid();
    s.face([[-0.5, -0.3, -0.2], [0.5, -0.3, -0.2], [0.5, 0.16, 0], [-0.5, 0.16, 0]], EARTH, [0, -1, 0.2]).face([[-0.5, -0.3, 0.2], [0.5, -0.3, 0.2], [0.5, 0.16, 0], [-0.5, 0.16, 0]], EARTH, [0, -1, -0.2]);
    for (let i = 0; i < 6; i++) { const x = -0.42 + i * 0.168; beam(s, [x, 0, 0.1], [x + (i % 2 ? 0.05 : -0.04), 0.52, -0.2], 0.035, i % 2 ? CUT : WOOD); }
    return s.out;
  },
  // A fire with a pot over it.
  fire: () => {
    const s = new Solid();
    for (let i = 0; i < 7; i++) { const a = (i * 2 * Math.PI) / 7; s.box(0.24 * Math.cos(a) - 0.06, 0.24 * Math.cos(a) + 0.06, -0.1, 0.1, 0.24 * Math.sin(a) - 0.06, 0.24 * Math.sin(a) + 0.06, STONE); }
    s.drum(0, 0, 0.17, 0, 0.02, 0.44, 5, rgb('#ff8a2e'), null).drum(0.03, -0.03, 0.09, 0, 0.02, 0.32, 5, rgb('#ffd257'), null);
    for (const [x, z] of [[-0.3, 0.16], [0.3, 0.16], [0, -0.32]] as const) beam(s, [x, 0, z], [0, 0.72, 0], 0.022, WOOD);
    return s.out;
  },
};

/** Larger than a village, so that it can be told beside the man who stands for the army. */
const SIZE = 1.5;

/** The camp in one view. `p.camp.face`: toward the city. */
export function campLayout(p: Place, site: Site, view: View = VIEWS[0]!): Layout {
  const { face, works } = p.camp!, g = view.grow * SIZE, len = Math.hypot(...face) || 1, [fx, fz] = [face[0] / len, face[1] / len], turn = Math.atan2(fx, -fz), rnd = stream(p.id), dye = rgb(p.color ?? '#ffffff'), items: Item[] = [];
  /** `side`: to the right as they look at the city. `on`: toward it. */
  const at = (side: number, on: number): [number, number] => [p.x + (on * fx + side * fz) * g, p.z + (on * fz - side * fx) * g];
  const firm = (i: Item): boolean => { const f = floorOf(i), y = f.map(([x, z]) => site.groundY(x, z)); return [...f, [i.x, i.z] as const].every(([x, z]) => site.dry(x, z) && !site.taken?.(x, z)) && Math.max(...y) - Math.min(...y) < FOOT_KM * i.scale && !items.some(o => clash(i, o)); };
  const put = (part: Item['part'], side: number, on: number, scale: number, lean: number, over?: Item['part'], must = false): void => {
    // Where the ground does not allow it, a little farther back.
    for (const back of [0, 0.5, 1, 1.5]) {
      const [x, z] = at(side, on - back), i: Item = { part, x, z, turn: lean, scale: scale * g, tone: rnd() };
      if (firm(i) || (must && back === 1.5)) { items.push(i, ...(over ? [{ ...i, part: over, tint: dye as Rgb }] : [])); return; }
    }
  };
  if (works) put(works.turns ? 'engine0' : works.builds, 0, 1.35, 1.15, turn, undefined, true);
  if (works?.turns) { put('lumber', 1.65, 1.1, 0.8, turn + 1.3); put('hoist', -1.5, 1.3, 0.95, turn); }
  for (const s of [-1.95, 1.95]) put('stakes', s, 2.5, 1.05, turn - s * 0.12);
  if (view.grow < 2) for (const s of [-3, 3]) put('stakes', s, 2, 1.05, turn - s * 0.2);
  // The general's own tent, under the flag, and the others in a half ring behind the fire.
  put('tent', 0, -1.5, 1.45, 0, 'band', true); put('pole', 0.95, -1.45, 1.25, 0, 'flag', true); put('fire', 0, -0.35, 1, 0);
  for (const [s, o] of view.grow < 2 ? [[-1.35, -0.7], [1.5, -0.55], [-2.35, 0.1], [2.5, 0.2], [-1.4, -1.9], [2.05, -1.7], [-2.5, -1.1], [3, -0.8]] as const : [[-1.5, -0.7], [1.6, -0.5]] as const) put('tent', s, o, 0.98, (rnd() - 0.5) * 0.7, rnd() < 0.6 ? 'band' : undefined);
  const radius = Math.max(1.5, ...items.map(i => Math.hypot(i.x - p.x, i.z - p.z) + 0.4));
  return { items, fields: [], wall: [], radius, yards: [[p.x, p.z, radius * 0.85]] };
}

/**
 * Where it lies: on dry level ground in the army's hex or just over its edge, near the city but not behind it, where a great wall would
 * hide it from the south. The man who stands for the army then stands beside his camp, on the side away from the city (settlements.ts). `half`: from the middle of the city to its edge as drawn, km.
 */
export function campSpot(post: readonly [number, number], city: readonly [number, number], half: number, site: Site, inHex: (x: number, z: number) => boolean): [number, number] {
  const REACH = 4, near = half + REACH + 0.6;
  let best: [number, number] = [post[0], post[1]], top = -Infinity;
  for (let r = 0; r <= 12; r += 0.8) for (let q = 0, n = Math.max(1, Math.ceil(r * 4)); q < n; q++) {
    const a = (2 * Math.PI * q) / n, x = post[0] + r * Math.cos(a), z = post[1] + r * Math.sin(a), off = Math.hypot(x - city[0], z - city[1]), far = near + (z < city[1] - half * 0.5 ? 3 : 0); // under the city stands its name
    if (off < far) continue;
    let good = 0, lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 13; k++) { const w = !k ? 0 : k < 7 ? 1.7 : 3.1, u = x + w * Math.cos(k * 1.047), v = z + w * Math.sin(k * 1.047), y = site.groundY(u, v); if (site.dry(u, v) && !site.taken?.(u, v)) good++; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const behind = (cx: number, cz: number, wide: number, deep: number): number => (z > cz && z - cz < deep ? Math.max(0, 1 - Math.max(0, Math.abs(x - cx) - wide) / REACH) : 0);
    const score = 1.6 * (good / 13) - 0.3 * Math.max(0, hi - lo - 0.6) - 0.07 * (off - far) - 0.05 * r - 0.9 * behind(city[0], city[1], half, half * 2.6) - (site.road(x, z) < 1.6 ? 0.2 : 0) - (inHex(x, z) ? 0 : 0.25);
    if (score > top) { top = score; best = [x, z]; }
  }
  return best;
}
