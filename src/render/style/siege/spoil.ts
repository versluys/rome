// The heap of earth out of the sappers' tunnel (#373), modelled in code. Owned by the Art agent. It is the one thing the garrison can see
// of the digging, so it must read from the wall: a steep pale-footed cone that is dark and wet on top, where the last baskets went.
import { basket } from './roof';
import { mixed, rnd, Solid, STUFF, tint, type V } from './solid';

export const SPOIL = { mound: 0, shovel: 1, baskets: 2, count: 3 } as const;
/** How wide the mound is each way from its middle when it is one metre high. */
export const SPREAD = 1.75;

export function spoilSolid(): Solid {
  const g = new Solid(), nu = 36, nv = 11, wet = [0.36, 0.26, 0.175] as const, dry = [0.52, 0.41, 0.28] as const, edge = [0.40, 0.36, 0.20] as const;
  const at = (u: number, k: number): V => { const a = u * Math.PI * 2, lobe = 1 + 0.13 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7), run = 0.05 * Math.sin(a * 11) * k * (1 - k) * 4, r = SPREAD * k * lobe * (1 + 0.16 * k ** 4 * (rnd(Math.round(u * nu) % nu, 77) - 0.4)), lump = k > 0.97 ? 0 : 0.085 * (rnd(Math.round(u * nu) % nu, Math.round(k * nv) + 40) - 0.5) * (1 - k * 0.5); return [Math.cos(a) * r, k > 0.99 ? -0.12 : (1 - k) ** 1.12 * (1 - 0.18 * Math.exp(-((k / 0.16) ** 2))) + run + lump, Math.sin(a) * r]; };
  g.piece = SPOIL.mound; g.shade = (p, n) => 0.86 + 0.14 * n[1] - (p[1] < 0.03 ? 0.15 : 0);
  g.sheet(nu, nv, (u, v) => at(u, v), (u, v) => ({ mat: 'clay', col: v > 0.9 ? edge : mixed(wet, dry, Math.max(0, Math.min(1, v * 1.35 - 0.3 + 0.35 * (rnd(Math.round(u * nu) % nu, Math.round(v * nv)) - 0.5)))), gloss: 0 }), [0, 1, 0], null, p => [p[0] * 1.6, p[2] * 1.6 + p[1]]);
  // clods and stones that rolled down it
  for (let i = 0; i < 44; i++) { const k = 0.25 + 0.95 * rnd(i, 2), p = at(rnd(i, 1), Math.min(0.97, k)), out = Math.max(1, k), r = 0.025 + 0.05 * rnd(i, 3), stone = rnd(i, 4) < 0.3, c: V = [p[0] * out, Math.max(0.01, p[1]) + r * 0.4, p[2] * out]; g.turned([c[0] - r, c[1], c[2]], [c[0] + r * rnd(i, 5), c[1] + r, c[2] + r * 0.6], [[0, r * 0.4], [r * 0.6, r], [r * 1.5, r * 0.5], [r * 1.8, 0]], { mat: 'clay', col: stone ? [0.66, 0.61, 0.52] : mixed(wet, dry, rnd(i, 6)) }, 5, false); }
  // the shovel in its side, and baskets that wait, at their own size however large the heap is
  g.shade = null; g.piece = SPOIL.shovel; g.pole([0, 0.1, 0], [0.22, 1.35, 0.1], 0.03, 0.026, STUFF.pale, 6).timber([0.2, 1.36, 0.02], [0.24, 1.36, 0.2], 0.04, 0.04, STUFF.pale).timber([-0.05, -0.2, -0.02], [0.02, 0.16, 0.01], 0.24, 0.035, STUFF.iron, { edge: 0.012 });
  g.piece = SPOIL.baskets; for (const [x, z, full] of [[0, 0, true], [0.62, 0.16, true], [0.25, 0.6, false]] as const) basket(g, [x, 0, z], full); g.pole([-0.5, 0.05, 0.75], [1.0, 0.05, 1.0], 0.05, 0.045, tint(STUFF.pale, 0.9), 6);
  return g;
}
