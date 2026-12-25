// What grows and lies on the real ground (#229): where, how big and in which color. No drawing in here.
// Same ground, same plants, every time. In the battle square they stand far apart, so that men can be seen and picked
// between them, and none stands where an army starts.
import type { FieldCover } from '../../shared/hexmap';
import { hash, noise } from '../field/ground';
import type { HeightFn } from './shape';
import { grassTone, mixC, toneOf, TONES, type C3 } from './paint';

export type Kind = 'pine' | 'oak' | 'bush' | 'rock' | 'reed' | 'tuft';
export interface Plant { readonly kind: Kind; readonly x: number; readonly z: number; /** Height in metres. */ readonly size: number; readonly turn: number; readonly color: C3 }
/** Ground kept free of anything a man would walk round: where one army starts. */
export interface Zone { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }
/** The ground each army starts on, with room round it. */
export function zonesOf(units: readonly { readonly side: number; readonly mx: number; readonly mz: number }[], room = 24): Zone[] {
  return [0, 1].flatMap(k => {
    const us = units.filter(u => u.side === k); if (!us.length) return [];
    const xs = us.map(u => u.mx), zs = us.map(u => u.mz);
    return [{ x0: Math.min(...xs) - room - 14, x1: Math.max(...xs) + room + 14, z0: Math.min(...zs) - room, z1: Math.max(...zs) + room }];
  });
}
const inZone = (zones: readonly Zone[], x: number, z: number): boolean => zones.some(o => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1);

export interface Soil {
  readonly half: number; readonly H: HeightFn;
  cover(x: number, z: number): FieldCover;
  /** How green the grass is, 0 to 1. */ green(x: number, z: number): number;
  /** Where no formation can stand. */ steep(x: number, z: number): boolean;
}
export interface PlantPlan { /** Trees and bushes round the square, at most. */ readonly around: number; /** Grass tufts in the square, at most. */ readonly tufts: number; /** How far out trees stand, metres. */ readonly far: number }
export const PLENTY: PlantPlan = { around: 5200, tufts: 14000, far: 1150 }, FEW: PlantPlan = { around: 2400, tufts: 6000, far: 900 };

const LEAF: Record<'pine' | 'oak' | 'bush', readonly [C3, C3]> = { pine: [[0.8, 0.95, 0.85], [1.12, 1.1, 0.92]], oak: [[0.85, 0.92, 0.8], [1.2, 1.12, 0.9]], bush: [[0.85, 0.9, 0.85], [1.35, 1.15, 0.95]] };
const slopeAt = (H: HeightFn, x: number, z: number): number => Math.hypot(H(x + 3, z) - H(x - 3, z), H(x, z + 3) - H(x, z - 3)) / 6;

/** The tree that stands alone in the grass: a pine where the woods round the field are pine, else an oak. */
export function loneTree({ half, cover }: Pick<Soil, 'half' | 'cover'>): 'pine' | 'oak' {
  let pines = 0, oaks = 0;
  for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const c = cover((i * half) / 5, (j * half) / 5); if (c === 'forest') pines++; else if (c === 'oak') oaks++; }
  return pines > oaks ? 'pine' : 'oak';
}

/** `zones`: where the armies start. */
export function plantsOf(soil: Soil, zones: readonly Zone[], plan: PlantPlan = PLENTY): Plant[] {
  const { half, H } = soil, out: Plant[] = [];
  const add = (kind: Kind, x: number, z: number, size: number, i: number, j: number): void => {
    const t = hash(i, j, 86), color = kind === 'pine' || kind === 'oak' || kind === 'bush' ? mixC(...LEAF[kind], t) : kind === 'rock' ? mixC(TONES.rockA, TONES.rockC, t * 0.7) : [1, 1, 1] as const;
    out.push({ kind, x, z, size, turn: hash(i, j, 87) * 6.28, color });
  };
  const lone = loneTree(soil);
  /** One spot of a loose grid: what stands there, if anything. */
  const spot = (i: number, j: number, step: number, dense: number, inside: boolean): void => {
    const x = (i + hash(i, j, 81)) * step, z = (j + hash(i, j, 82)) * step;
    if ((Math.max(Math.abs(x), Math.abs(z)) < half) !== inside) return;
    const c = soil.cover(x, z), r = hash(i, j, 83), s = hash(i, j, 84), grove = noise(x, z, 46, 85), lot = step * step * dense;
    if (c === 'water') return;
    const steep = soil.steep(x, z), taken = inZone(zones, x, z);
    // chances for a square of `step`, from trees to the hectare
    const p = (perHa: number): number => perHa * lot / 1e4;
    if (steep) {
      const a = p(inside ? 34 : 9), b = a + p(16 * grove), d = b + (c === 'forest' ? p(80) : c === 'oak' ? p(7) : 0);
      if (r < a) add('rock', x, z, 0.7 + 1.9 * s * s, i, j); else if (r < b) add('bush', x, z, 0.8 + 0.8 * s, i, j); else if (r < d) add(c === 'oak' ? 'oak' : 'pine', x, z, 6 + 4 * s, i, j);
      return;
    }
    if (taken && c !== 'marsh') return;
    if (c === 'forest') { const a = p(18 + 62 * grove); if (r < a) add('pine', x, z, 7.5 + 5 * s, i, j); else if (r < a + p(16)) add('bush', x, z, 0.7 + 0.7 * s, i, j); }
    else if (c === 'oak') { const a = p(5 + 17 * grove); if (r < a) add('oak', x, z, 5 + 2.8 * s, i, j); else if (r < a + p(6)) add('bush', x, z, 0.6 + 0.6 * s, i, j); }
    else if (c === 'scrub') { const a = p(24 + 95 * grove); if (r < a) add('bush', x, z, 0.5 + 0.9 * s, i, j); else if (r < a + p(8)) add('rock', x, z, 0.35 + 0.7 * s, i, j); }
    else if (c === 'marsh') { const a = p(60 + 240 * grove); if (r < a) add('reed', x, z, 1.1 + 0.7 * s, i, j); }
    else if (c === 'bare') { if (r < p(26)) add('rock', x, z, 0.25 + 0.7 * s * s, i, j); }
    else if (r < p(1.3 * grove)) lone === 'pine' ? add('pine', x, z, 7 + 4 * s, i, j) : add('oak', x, z, 5 + 2.5 * s, i, j); else if (r < p(6)) add(s < 0.5 ? 'rock' : 'bush', x, z, 0.35 + 0.5 * s, i, j);
  };
  const near = 7, k = Math.ceil(half / near);
  for (let j = -k; j < k; j++) for (let i = -k; i < k; i++) spot(i, j, near, 1, true);
  // Round it the same, a little closer together and thinner with distance.
  const step = 15, m = Math.ceil(plan.far / step), from = out.length;
  for (let j = -m; j < m; j++) for (let i = -m; i < m; i++) {
    const d = Math.hypot(i, j) * step;
    if (d < plan.far && hash(i, j, 88) < 1.25 - d / plan.far) spot(i, j, step, 1.35, false);
  }
  const extra = out.length - from - plan.around;
  if (extra > 0) { const all = out.splice(from).map(o => [hash(Math.round(o.x * 9), Math.round(o.z * 9), 89) / o.size, o] as const).sort((a, b) => a[0] - b[0]); for (let q = 0; q < plan.around; q++) out.push(all[q]![1]); }
  // Tufts of grass in the square, for a sense of size close up.
  const g = Math.sqrt((4 * half * half) / plan.tufts), w = Math.ceil(half / g);
  for (let j = -w; j < w; j++) for (let i = -w; i < w; i++) {
    const x = (i + hash(i, j, 91)) * g, z = (j + hash(i, j, 92)) * g;
    if (Math.max(Math.abs(x), Math.abs(z)) > half) continue;
    const c = soil.cover(x, z);
    if (c === 'water' || (c === 'bare' && hash(i, j, 93) > 0.12) || soil.steep(x, z) || hash(i, j, 94) > 0.4 + noise(x, z, 30, 95)) continue;
    const lift = 0.98 + 0.2 * hash(i, j, 97), base = c === 'scrub' || c === 'marsh' ? toneOf(c, 0.4) : grassTone(soil.green(x, z)), poor = slopeAt(H, x, z) > 0.25 ? 0.7 : 1;
    out.push({ kind: 'tuft', x, z, size: (0.26 + 0.34 * hash(i, j, 98)) * poor, turn: hash(i, j, 99) * 6.28, color: [base[0] * lift, base[1] * lift, base[2] * lift] });
  }
  return out;
}

/** The side of the picture of the shade under trees, in pixels, and of the ground it covers, metres. */
export const SHADE_PX = 1024, SHADE_M = 768;
/** The way shadows fall (scene/scene.ts), and how far for each metre of height. */
const FALL = [-0.6, 0.48] as const;
/** Shade on the ground: 255 in the sun, less under a tree, a bush or a boulder. */
export function shadePicture(plants: readonly Plant[]): Uint8Array {
  const px = SHADE_PX, a = new Uint8Array(px * px).fill(255), per = px / SHADE_M;
  for (const o of plants) {
    if (o.kind === 'tuft' || o.kind === 'reed') continue;
    const wide = o.kind === 'pine' ? 0.2 : o.kind === 'oak' ? 0.46 : 0.62, r = o.size * wide * per, len = o.size * (o.kind === 'pine' ? 0.62 : o.kind === 'oak' ? 0.5 : 0.3) * per, dark = o.kind === 'rock' || o.kind === 'bush' ? 0.42 : 0.56;
    const cx = (o.x + SHADE_M / 2) * per, cz = (o.z + SHADE_M / 2) * per, L = Math.hypot(FALL[0], FALL[1]), ux = FALL[0] / L, uz = FALL[1] / L;
    const mx = cx + ux * len * 0.55, mz = cz + uz * len * 0.55, long = r + len * 0.62, R = Math.ceil(long * 1.3) + 1;
    if (mx < -R || mz < -R || mx > px + R || mz > px + R) continue;
    for (let j = Math.max(0, Math.floor(mz - R)); j <= Math.min(px - 1, mz + R); j++) for (let i = Math.max(0, Math.floor(mx - R)); i <= Math.min(px - 1, mx + R); i++) {
      const dx = i + 0.5 - mx, dz = j + 0.5 - mz, p = (dx * ux + dz * uz) / long, q = (dx * uz - dz * ux) / (r * (o.kind === 'pine' ? 1.15 - 0.55 * p : 1)), d = Math.sqrt(p * p + q * q);
      if (d >= 1.3) continue;
      const v = 255 * (1 - dark * Math.min(1, (1.3 - d) / 0.65)), k = j * px + i;
      if (v < a[k]!) a[k] = v;
    }
  }
  return a;
}
