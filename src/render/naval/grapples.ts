// Grappling hooks (#379): thrown over from the rail, and then hauled in until the ships lie tight. Numbers only, so it is tested headless.
import { CRAFT, type Navy } from '../../naval';
import type { Spot } from './places';

/** The hulls of style/ships/build.ts: stern, bow, half the beam and its two shape numbers, and the height of the rail amidships and how it rises to the ends. */
const HULL: Readonly<Record<Navy, { readonly z: readonly [number, number]; readonly beam: (t: number) => number; readonly rail: (t: number) => number }>> = {
  span: { z: [-10.6, 10.4], beam: t => 3.05 * Math.pow(Math.sin(Math.PI * (0.115 + 0.785 * t)), 0.42), rail: t => 3.05 + 1.05 * Math.pow(1 - t, 5) + 0.35 * Math.pow(t, 4) },
  sunbeak: { z: [-13.2, 11.6], beam: t => 3.25 * Math.pow(Math.sin(Math.PI * (0.10 + 0.895 * t)), 0.52), rail: t => 3.55 + 2 * Math.pow(1 - t, 4) + 0.7 * Math.pow(t, 5) },
  fin: { z: [-6.4, 6.4], beam: t => 1.62 * Math.pow(Math.sin(Math.PI * (0.02 + 0.96 * t)), 0.72), rail: t => 1.35 + 1.15 * Math.pow(Math.abs(2 * t - 1), 3.2) },
};
/** The rail of a ship at `z` along her: half her width there, and its height. She narrows toward her ends. */
export function railAt(navy: Navy, z: number): readonly [half: number, y: number] { const h = HULL[navy], t = Math.max(0.02, Math.min(0.98, (z - h.z[0]) / (h.z[1] - h.z[0]))); return [h.beam(t), h.rail(t)]; }
/** Seconds between two throws, seconds a hook flies, and seconds until its rope is tight. */
export const HOOKS = { each: 0.16, flies: 0.75, hauls: 1.6 } as const;
type Lies = { readonly x: number; readonly z: number; readonly heading: number; readonly navy: Navy };
/** Where a ship's point lies as seen from another: across and along. */
const seen = (o: Lies, p: readonly [number, number]): [number, number] => { const c = Math.cos(o.heading), n = Math.sin(o.heading), x = p[0] - o.x, z = p[1] - o.z; return [x * c - z * n, x * n + z * c]; };
const place = (o: Lies, x: number, z: number): [number, number] => { const c = Math.cos(o.heading), n = Math.sin(o.heading); return [o.x + x * c + z * n, o.z - x * n + z * c]; };

export interface Hook { /** On the ship that throws, and on the one it holds. */ readonly from: Spot; readonly to: Spot; /** From 0, still in the hand, to 1, in the other's rail. */ readonly out: number; /** How far the rope hangs through, in metres. */ readonly sag: number }
/** The ropes between two ships that have held each other for so many seconds. A ship with a bridge lies bow on, and throws from both sides of it. */
export function hooks(a: Lies, x: Lies, held: number): Hook[] {
  const bridge = a.navy === 'span', side = seen(a, [x.x, x.z])[0] > 0 ? 1 : -1, ends = HULL[x.navy].z, own = CRAFT[a.navy].length * 0.28, out: Hook[] = [];
  const from: Spot[] = bridge ? [9.2, -9.2, 6.6, -6.6].map(z => { const [half, y] = railAt('span', Math.abs(z)); return [Math.sign(z) * half, y, Math.abs(z)]; }) : [0.85, -0.85, 0.3, -0.35, 0.6, -0.62].map(k => { const [half, y] = railAt(a.navy, k * own); return [side * half, y, k * own]; });
  const face = seen(x, place(a, 0, bridge ? CRAFT.span.length / 2 : 0))[0] > 0 ? 1 : -1;
  from.forEach((p, i) => {
    const t = held - i * HOOKS.each; if (t <= 0) return;
    const there = seen(x, place(a, p[0], p[2]))[1], spread = bridge ? (i < 2 ? 1.5 : 3.5) * (there >= seen(x, place(a, 0, p[2]))[1] ? 1 : -1) : i % 2 ? 0.8 : -0.8, k = Math.min(1, t / HOOKS.flies), at = Math.max(ends[0] + 1.2 + i * 0.5, Math.min(ends[1] - 1.2 - i * 0.5, there + spread)), [wide, high] = railAt(x.navy, at), tight = Math.max(0, Math.min(1, (t - HOOKS.flies) / HOOKS.hauls));
    out.push({ from: p, to: [face * wide, high, at], out: k, sag: k < 1 ? 0.3 * k : 0.9 * (1 - tight) + 0.05 });
  });
  return out;
}
