// Grappling hooks (#379): thrown over from the rail, and then hauled in until the ships lie tight. Numbers only, so it is tested headless.
import { CRAFT, flank, type Navy } from '../../naval';
import { LINES, share } from '../style/ships/hulls';
import { MODEL } from './models';
import { berth, type Spot } from './places';

/** The rail of a ship at `z` along her: half her width there, and its height. She narrows toward her ends. */
export function railAt(navy: Navy, z: number): readonly [half: number, y: number] { const h = LINES[MODEL[navy]], t = Math.max(0.02, Math.min(0.98, share(h, z))); return [h.beam(t), h.rail(t)]; }
/** Seconds between two throws, seconds a hook flies, and seconds until its rope is tight. */
export const HOOKS = { each: 0.16, flies: 0.75, hauls: 1.6 } as const;
type Lies = { readonly x: number; readonly z: number; readonly heading: number; readonly navy: Navy };
/** Where a ship's point lies as seen from another: across and along. */
const seen = (o: Lies, p: readonly [number, number]): [number, number] => { const c = Math.cos(o.heading), n = Math.sin(o.heading), x = p[0] - o.x, z = p[1] - o.z; return [x * c - z * n, x * n + z * c]; };
const place = (o: Lies, x: number, z: number): [number, number] => { const c = Math.cos(o.heading), n = Math.sin(o.heading); return [o.x + x * c + z * n, o.z - x * n + z * c]; };

export interface Hook { /** On the ship that throws, and on the one it holds. */ readonly from: Spot; readonly to: Spot; /** From 0, still in the hand, to 1, in the other's rail. */ readonly out: number; /** How far the rope hangs through, in metres. */ readonly sag: number }
/** The ropes between two ships, so many seconds after the first throw. A ship with a bridge lies bow on, and throws from both sides of it. Any other throws from the side on which she will lie, near its bow as long as it comes bow on. */
export function hooks(a: Lies, x: Lies, hooked: number): Hook[] {
  const bridge = a.navy === 'span', side = berth(a, x), ends = LINES[MODEL[x.navy]].z, own = CRAFT[a.navy].length * 0.28, fore = Math.abs(Math.sin(a.heading - x.heading)) * CRAFT[a.navy].length * 0.17, out: Hook[] = [];
  const from: Spot[] = bridge ? [9.2, -9.2, 6.6, -6.6].map(z => { const [half, y] = railAt('span', Math.abs(z)); return [Math.sign(z) * half, y, Math.abs(z)]; }) : [0.85, -0.85, 0.3, -0.35, 0.6, -0.62].map(k => { const z = k * own * (1 - fore / own * 0.5) + fore, [half, y] = railAt(a.navy, z); return [side * half, y, z]; });
  const face = bridge ? (seen(x, place(a, 0, CRAFT.span.length / 2))[0] > 0 ? 1 : -1) : flank(x, a);
  from.forEach((p, i) => {
    const t = hooked - i * HOOKS.each; if (t <= 0) return;
    const there = seen(x, place(a, p[0], p[2]))[1], spread = bridge ? (i < 2 ? 1.5 : 3.5) * (there >= seen(x, place(a, 0, p[2]))[1] ? 1 : -1) : i % 2 ? 0.8 : -0.8, k = Math.min(1, t / HOOKS.flies), at = Math.max(ends[0] + 1.2 + i * 0.5, Math.min(ends[1] - 1.2 - i * 0.5, there + spread)), [wide, high] = railAt(x.navy, at), tight = Math.max(0, Math.min(1, (t - HOOKS.flies) / HOOKS.hauls));
    out.push({ from: p, to: [face * wide, high, at], out: k, sag: k < 1 ? 0.3 * k : 0.9 * (1 - tight) + 0.05 });
  });
  return out;
}
