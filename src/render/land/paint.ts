// What the ground's shader reads (#229): the field's cover, slope and hollows as small pictures, worked out once when a
// battle opens, and the colors, shared with the grass tufts and the minimap. No drawing in here.
import type { FieldCover } from '../../shared/hexmap';
import { hash, type FieldGround } from '../field/ground';

export type C3 = readonly [number, number, number];
/** Colors as they look on level ground in the sun, 0 to 1. Each cover drifts between two. */
export const TONES = {
  dry: [0.665, 0.575, 0.345], green: [0.465, 0.475, 0.245], lush: [0.325, 0.405, 0.19],
  scrubA: [0.6, 0.505, 0.35], scrubB: [0.47, 0.43, 0.285],
  woodA: [0.36, 0.325, 0.2], woodB: [0.25, 0.285, 0.15],
  marshA: [0.43, 0.46, 0.235], marshB: [0.27, 0.335, 0.19],
  gravelA: [0.68, 0.61, 0.5], gravelB: [0.52, 0.455, 0.375],
  rockA: [0.6, 0.53, 0.44], rockB: [0.345, 0.3, 0.265], rockC: [0.53, 0.4, 0.3],
  bed: [0.36, 0.33, 0.25],
} as const satisfies Record<string, C3>;
export const mixC = (a: C3, b: C3, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The middle color of a cover, for the minimap and for what grows. `t`: 0 dry to 1 green. */
export function toneOf(cover: FieldCover, t: number): [number, number, number] {
  const T = TONES;
  switch (cover) {
    case 'scrub': return mixC(T.scrubA, T.scrubB, t);
    case 'forest': return mixC(T.woodA, T.woodB, t);
    case 'marsh': return mixC(T.marshA, T.marshB, t);
    case 'bare': return mixC(T.gravelA, T.gravelB, t);
    case 'water': return [0.17, 0.32, 0.37];
    default: return mixC(T.dry, T.green, t);
  }
}

/** Slopes above this are drawn as rock: 20 degrees, as in the sim. */
export const STEEP = 0.364;
/** Slope 1.6 is the most the picture holds. */
export const SLOPE_MAX = 1.6;

/** A ford on the field, metres east and north of its middle. */
export interface Ford { readonly x: number; readonly y: number; readonly r: number }
export interface FieldPictures {
  readonly n: number;
  /** Shares of scrub, pine forest, oak and marsh. */ readonly growth: Uint8Array;
  /** Shares of water and bare ground, how much of the water is a ford, and how damp the ground is. */ readonly wet: Uint8Array;
  /** Slope to the east and to the north, 0.5 is level, and how deep the spot lies in a hollow (above 0.5) or stands on a ridge. */ readonly slope: Uint8Array;
}
/** Box blur of one number per cell, `r` cells each way, twice for a round edge. */
function blur(a: Float32Array, n: number, r: number): Float32Array {
  let from = a;
  for (let pass = 0; pass < 2; pass++) for (const step of [1, n]) {
    const to = new Float32Array(n * n), across = step === 1 ? n : 1;
    for (let line = 0; line < n; line++) {
      const o = line * across, get = (k: number): number => from[o + Math.min(n - 1, Math.max(0, k)) * step]!;
      let sum = 0; for (let k = -r; k <= r; k++) sum += get(k);
      for (let k = 0; k < n; k++) { to[o + k * step] = sum / (2 * r + 1); sum += get(k + r + 1) - get(k - r); }
    }
    from = to;
  }
  return from;
}
const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/** How much of a spot is `code`, 0 to 1, over three cells both ways (1 2 1): soft edges. `gain` keeps a stream one cell wide whole, also where it runs corner to corner. */
export function shareOf(cover: Uint8Array, n: number, code: number, gain = 1): Float32Array {
  const out = new Float32Array(n * n), at = (i: number, j: number): number => (cover[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] === code ? 1 : 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = Math.min(1, (gain * (at(i - 1, j - 1) + at(i + 1, j - 1) + at(i - 1, j + 1) + at(i + 1, j + 1) + 2 * (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) + 4 * at(i, j))) / 16);
  return out;
}
/** The gain for water. */
export const STREAM = 1.55;

export function fieldPictures(g: FieldGround, covers: readonly FieldCover[], fords: readonly Ford[] = []): FieldPictures {
  const { n, cell, half, h, cover } = g, N = n * n, growth = new Uint8Array(N * 4), wet = new Uint8Array(N * 4), slope = new Uint8Array(N * 4);
  const share = (kind: FieldCover, gain = 1): Uint8Array | null => { const code = covers.indexOf(kind); return code < 0 || !cover.includes(code) ? null : Uint8Array.from(shareOf(cover, n, code, gain), byte); };
  const put = (to: Uint8Array, ch: number, from: Uint8Array | null): void => { if (from) for (let k = 0; k < N; k++) to[k * 4 + ch] = from[k]!; };
  put(growth, 0, share('scrub')); put(growth, 1, share('forest')); put(growth, 2, share('oak')); put(growth, 3, share('marsh'));
  const water = share('water', STREAM); put(wet, 0, water); put(wet, 1, share('bare'));
  for (const f of fords) {
    const c = (f.x + half) / cell - 0.5, r = (half - f.y) / cell - 0.5, R = f.r / cell;
    for (let j = Math.max(0, Math.floor(r - R - 2)); j <= Math.min(n - 1, r + R + 2); j++) for (let i = Math.max(0, Math.floor(c - R - 2)); i <= Math.min(n - 1, c + R + 2); i++) {
      const v = byte(Math.max(0, Math.min(1, R - Math.hypot(i - c, j - r) + 0.5))), k = (j * n + i) * 4 + 2; if (v > wet[k]!) wet[k] = v;
    }
  }
  const damp = water && blur(Float32Array.from(water, v => v / 255), n, 5), mean = blur(h, n, 6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, e = h[j * n + Math.min(n - 1, i + 1)]! - h[j * n + Math.max(0, i - 1)]!, o = h[Math.max(0, j - 1) * n + i]! - h[Math.min(n - 1, j + 1) * n + i]!;
    slope[k * 4] = byte(e / (2 * cell) / SLOPE_MAX / 2 + 0.5); slope[k * 4 + 1] = byte(o / (2 * cell) / SLOPE_MAX / 2 + 0.5); slope[k * 4 + 2] = byte(0.5 + (mean[k]! - h[k]!) / 24); slope[k * 4 + 3] = 255;
    if (damp) wet[k * 4 + 3] = byte(damp[k]! * 2.2);
  }
  return { n, growth, wet, slope };
}

/** Side of the noise picture. It repeats, so it covers any amount of ground. */
export const GRAIN = 256;
let grain: Uint8Array | null = null;
/** Noise at four sizes that joins up with itself: broad, fine, cracks, and specks. Made once and kept. */
export function grainPicture(): Uint8Array {
  if (grain) return grain;
  const n = GRAIN, out = new Uint8Array(n * n * 4), sum = [0, 1, 2].map(() => new Float32Array(n * n));
  const octave = (to: Float32Array, freq: number, amp: number, seed: number, ridge: boolean): void => {
    const cell = n / freq, val = Float32Array.from({ length: freq * freq }, (_, k) => hash(k % freq, Math.floor(k / freq), seed)), ease = Float32Array.from({ length: cell }, (_, q) => { const t = q / cell; return t * t * (3 - 2 * t); });
    for (let y = 0; y < n; y++) {
      const j = Math.floor(y / cell), v = ease[y - j * cell]!, a = j * freq, b = ((j + 1) % freq) * freq;
      for (let x = 0; x < n; x++) {
        const i = Math.floor(x / cell), u = ease[x - i * cell]!, k = (i + 1) % freq, p = val[a + i]!, q = val[b + i]!, s = p + (val[a + k]! - p) * u, r = s + (q + (val[b + k]! - q) * u - s) * v;
        to[y * n + x]! += amp * (ridge ? 1 - Math.abs(2 * r - 1) : r);
      }
    }
  };
  [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]].forEach(([f, a], i) => octave(sum[0]!, f!, a!, 31 + i, false));
  [[16, 0.42], [32, 0.3], [64, 0.18], [128, 0.1]].forEach(([f, a], i) => octave(sum[1]!, f!, a!, 41 + i, false));
  [[8, 0.5], [16, 0.3], [32, 0.2]].forEach(([f, a], i) => octave(sum[2]!, f!, a!, 51 + i, true));
  for (let k = 0; k < n * n; k++) { out[k * 4] = byte((sum[0]![k]! - 0.5) * 1.7 + 0.5); out[k * 4 + 1] = byte((sum[1]![k]! - 0.5) * 1.6 + 0.5); out[k * 4 + 2] = byte(sum[2]![k]!); out[k * 4 + 3] = byte(hash(k % n, Math.floor(k / n), 71)); }
  return grain = out;
}

/** How green the grass is at a spot, as the shader has it: for the tufts that stand in it. `hollow` and `damp` from `fieldPictures`. */
export function greenAt(x: number, z: number, slope: number, hollow: number, damp: number): number {
  const g = grainPicture(), n = GRAIN, at = (u: number, v: number): number => { const i = ((Math.floor(u * n) % n) + n) % n, j = ((Math.floor(v * n) % n) + n) % n; return g[(j * n + i) * 4]! / 255 - 0.5; };
  return Math.max(0, Math.min(1, 0.3 + at(x / 211, z / 211) * 1.25 + at(z / 47 + 0.31, x / 47 + 0.31) * 0.55 + hollow * 1.1 + damp * 0.95 - slope * 0.5));
}
const ease = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const grassTone = (green: number): [number, number, number] => mixC(mixC(TONES.dry, TONES.green, ease(0.12, 0.78, green)), TONES.lush, ease(0.72, 1, green) * 0.8);
