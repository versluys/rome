// The lines of the warships in the naval battle (#379): how wide and how high each hull is along its length. The models (galley.ts), the
// hooks that bite into a rail and the oars all read them here. Metres, bow to +z, the water at y = 0.
import { clamp, mix, type V3 } from '../hero/geom';
import type { ShipId } from './fleet';

export interface Lines {
  /** Stern and bow at the keel. */ readonly z: readonly [number, number];
  /** Half the width at the rail, the height of the keel and of the rail, by the share t of the length from the stern. */ readonly beam: (t: number) => number; readonly keel: (t: number) => number; readonly rail: (t: number) => number;
  /** How far stern and bow lean out at the rail. */ readonly rake: readonly [number, number];
  /** 1 is a sharp V, smaller is fuller. */ readonly belly: number;
  /** Height of the deck the crew stands on, and of the floor under it when that is open. */ readonly deck: number; readonly floor?: number;
}
const ends = (from: number, to: number, pow: number) => (t: number): number => Math.pow(Math.max(0, Math.sin(Math.PI * mix(from, to, t))), pow), up = (x: number): number => Math.max(0, x) ** 2;
export const LINES: Readonly<Record<ShipId, Lines>> = {
  span_galley: { z: [-10.6, 10.4], beam: t => 3.05 * ends(0.035, 0.992, 0.42)(t), keel: t => -0.7 + 2.2 * up(1 - t / 0.24) + 0.3 * up((t - 0.9) / 0.1), rail: t => 3.05 + 1.7 * Math.pow(Math.max(0, 1 - t), 5) + 0.45 * Math.pow(t, 5), rake: [1.3, 0.7], belly: 0.42, deck: 2.35 },
  sunbeak: { z: [-13.2, 11.6], beam: t => 3.25 * ends(0.03, 0.992, 0.47)(t), keel: t => -0.8 + 2.9 * up(1 - t / 0.22) + 0.5 * up((t - 0.88) / 0.12), rail: t => 3.55 + 2.4 * Math.pow(Math.max(0, 1 - t), 4.5) + 0.8 * Math.pow(t, 5), rake: [1.8, 0.6], belly: 0.46, deck: 3.0 },
  fin_boat: { z: [-6.4, 6.4], beam: t => 1.62 * ends(0.02, 0.98, 0.72)(t), keel: t => -0.45 + 0.75 * Math.pow(Math.abs(2 * t - 1), 4), rail: t => 1.35 + 1.15 * Math.pow(Math.abs(2 * t - 1), 3.2), rake: [1.0, 1.0], belly: 0.62, deck: 0.78, floor: 0.22 },
};
/** A point on a hull: t along it, v from the keel (0) to the rail (1), e the side (1 right), `out` metres off the planks. */
export type On = (t: number, v: number, e: number, out?: number) => V3;
export const onHull = (o: Lines): On => (t, v, e, out = 0) => { const lean = -o.rake[0] * Math.pow(1 - t, 3) + o.rake[1] * Math.pow(t, 3); return [e * (o.beam(t) * Math.pow(Math.sin(clamp(v) * Math.PI / 2), o.belly) + out), mix(o.keel(t), o.rail(t), v), mix(o.z[0], o.z[1], t) + lean * v]; };
/** Where along the length a place `z` is, and how far up the side a height is there. */
export const share = (o: Lines, z: number): number => clamp((z - o.z[0]) / (o.z[1] - o.z[0]));
export const rise = (o: Lines, t: number, y: number): number => clamp((y - o.keel(t)) / (o.rail(t) - o.keel(t)));

/** Half the room there is inside the planks at a place `z` and a height `y`. */
export const room = (o: Lines, z: number, y: number): number => { const t = share(o, z); return Math.max(0, onHull(o)(t, rise(o, t, y), 1, -0.12)[0]); };

/** The oars of a side: rows of them, each with its height and how far out it turns, and how long it is outboard. */
export interface Tier { readonly z: readonly number[]; readonly y: number; /** Out from the middle, at each place. */ readonly x: (z: number) => number; readonly long: number }
const row = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => mix(a, b, i / (n - 1)));
/** The box on a galley's side that carries the oars out over the water: from where to where along the length, its bottom and top, and how far out. */
export const OARBOX: Readonly<Record<'span_galley' | 'sunbeak', { readonly t: readonly [number, number]; readonly y: readonly [number, number]; readonly x: number }>> = { span_galley: { t: [0.13, 0.86], y: [0.95, 2.0], x: 3.42 }, sunbeak: { t: [0.13, 0.87], y: [1.05, 2.35], x: 3.72 } };
export const TIERS: Readonly<Record<ShipId, readonly Tier[]>> = {
  span_galley: [{ z: row(14, -6.7, 5.7), y: 1.62, x: () => 3.42, long: 4.5 }, { z: row(13, -6.22, 5.22), y: 1.16, x: () => 3.36, long: 3.8 }],
  sunbeak: [{ z: row(18, -8.6, 6.9), y: 1.95, x: () => 3.72, long: 5.2 }, { z: row(17, -8.15, 6.45), y: 1.32, x: () => 3.66, long: 4.2 }],
  fin_boat: [{ z: row(8, -3.9, 3.5), y: 1.12, x: z => LINES.fin_boat.beam(share(LINES.fin_boat, z)) * 0.985, long: 3.5 }],
};
/** Where the rowers of an open boat sit: half as far out as its rail, on benches at this height. */
export const BENCH = { y: 0.62, out: 0.98 } as const;
