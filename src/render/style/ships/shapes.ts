// Shapes for the warships of the naval battle (#379), sorted by what they are made of. Every shape carries its place on the picture of
// its stuff in metres, with the grain along the piece, so planks look like planks (skin.ts). No Babylon here.
import { add, apply, clamp, frameAt, Geo, lerp3, mix, mul, norm, sub, surface, TAU, type V3, type Xf } from '../hero/geom';
import { lit, type C } from './build';

/** The stuff a piece is made of. Every ship has one mesh for each. */
export const SKINS = ['plank', 'deck', 'timber', 'metal', 'linen'] as const;
export type Skin = (typeof SKINS)[number];
export type Bag = Record<Skin, Geo>;
export const bag = (): Bag => ({ plank: new Geo(), deck: new Geo(), timber: new Geo(), metal: new Geo(), linen: new Geo() });
/** All of it in one, for a ship far off. */
export function pack(b: Bag): Geo { const g = new Geo(); for (const k of SKINS) g.append(b[k]); return g; }

/** Pieces do not all show the same spot of the picture. */
const shift = (p: V3): number => { const x = Math.abs(p[0] * 3.7 + p[1] * 5.3 + p[2] * 2.9); return x - Math.floor(x); };
/** A round spar, or a rope, from a to b. */
export function pole(g: Geo, a: V3, b: V3, r0: number, r1: number, c: C, sides: number): void {
  const d = sub(b, a), l = Math.hypot(...d), ref: V3 = Math.abs(d[1]) > 0.8 * l ? [0, 0, 1] : [0, 1, 0], o = shift(a);
  surface(g, sides, 1, (u, t) => { const f = frameAt(k => lerp3(a, b, k), t, ref), w = u * TAU, r = mix(r0, r1, t); return add(f.p, add(mul(f.B, Math.cos(w) * r), mul(f.N, Math.sin(w) * r))); }, { closedU: true, uvFn: (u, t) => [o + t * l, o + u * TAU * Math.max(r0, r1)], col: () => lit(c, 1) });
}
/** A bent spar or a carved plank along a path: `wide` in the plane it bends in and `thick` across it. */
export function bow(g: Geo, path: (t: number) => V3, wide: (t: number) => number, thick: (t: number) => number, sides: number, n: number, c: (t: number, u: number) => C): void {
  const ends = path(0), l = Math.hypot(...sub(path(0.5), ends)) + Math.hypot(...sub(path(1), path(0.5))), o = shift(ends);
  surface(g, sides, n, (u, t) => { const f = frameAt(path, t, [1, 0, 0]), a = u * TAU, x = Math.cos(a), y = Math.sin(a), q = 1 / Math.pow(Math.pow(Math.abs(x), 3) + Math.pow(Math.abs(y), 3), 1 / 3); return add(f.p, add(mul(f.B, x * q * wide(t) / 2), mul(f.N, y * q * thick(t) / 2))); }, { closedU: true, uvFn: (u, t) => [o + t * l, o + u * wide(0) * 2], col: (u, t) => lit(c(t, u), 1) });
}
/** A block of wood or metal, with the grain along its longest side. */
export function block(g: Geo, w: number, h: number, d: number, m: Xf, c: C, taper = 1): void {
  const size = [w, h, d], o = apply(m, [0, 0, 0]), off = shift(o), at = (q: V3): V3 => apply(m, [q[0] * w / 2 * (q[1] > 0 ? taper : 1), q[1] * h / 2, q[2] * d / 2]);
  for (const n of [0, 1, 2]) for (const s of [1, -1]) {
    let [a, b] = [0, 1, 2].filter(k => k !== n) as [number, number]; if (size[b]! > size[a]!) [a, b] = [b, a];
    const f = (u: number, v: number): V3 => { const q: V3 = [0, 0, 0]; q[n] = s; q[a] = 2 * u - 1; q[b] = 2 * v - 1; return at(q); };
    surface(g, 1, 1, f, { inside: o, uvFn: (u, v) => [off + u * size[a]!, off + v * size[b]!], col: () => lit(c, n === 1 && s < 0 ? 0.7 : 1) });
  }
}
/** A strip of wood that runs along a line on the ship: it stands `w` out from it and is `h` high. */
export function strip(g: Geo, n: number, line: (t: number) => V3, out: (t: number) => V3, w: number, h: number, long: number, c: C, inner = false): void {
  const p = (t: number, a: number, b: number): V3 => add(line(t), add(mul(out(t), w * a), [0, h * (b - 0.5), 0])), o = shift(line(0.5)), mid = line(0.5), away: V3 = out(0.5);
  const face = (f: (t: number, v: number) => V3, from: V3, k: number, deep: number): void => { surface(g, n, 1, f, { inside: from, uvFn: (u, v) => [o + u * long, o + v * deep], col: () => lit(c, k) }); };
  face((t, v) => p(t, 1, v), sub(mid, mul(away, 40)), 1, h); face((t, v) => p(t, v, 1), [mid[0], -60, mid[2]], 1.03, w); face((t, v) => p(t, v, 0), [mid[0], 60, mid[2]], 0.6, w);
  if (inner) face((t, v) => p(t, 0, v), add(mid, mul(away, 40)), 0.8, h);
}
/** A round thing that faces along `n`: a shield, a rosette, the end of a cask. `ring`: the color at a share of the radius and an angle. */
export function round(g: Geo, o: V3, x: V3, y: V3, n: V3, r: (a: number) => number, dome: number, sides: number, rings: readonly number[], ring: (q: number, a: number) => C): void {
  surface(g, sides, rings.length - 1, (u, v) => { const a = u * TAU, q = clamp(v), k = r(a) * q; return add(add(o, mul(n, dome * (1 - q * q))), add(mul(x, Math.cos(a) * k), mul(y, Math.sin(a) * k))); }, { closedU: true, inside: sub(o, n), warpV: v => rings[Math.round(v * (rings.length - 1))]!, uvFn: (u, v) => [Math.cos(u * TAU) * v * r(0), Math.sin(u * TAU) * v * r(0)], col: (u, v) => lit(ring(v, u * TAU), 1) });
}
/** Gives a shape that has none its place on the picture: seen along whichever axis it faces most. */
export function mapped(g: Geo, from = 0): void { for (let i = from; i < g.verts; i++) { const p = g.pos.slice(i * 3, i * 3 + 3), n = g.nrm.slice(i * 3, i * 3 + 3).map(Math.abs), k = n.indexOf(Math.max(...n)); g.uv[i * 2] = k === 2 ? p[1]! : p[2]!; g.uv[i * 2 + 1] = k === 0 ? p[1]! : p[0]!; } }
export const side = (a: V3, b: V3): V3 => norm(sub(b, a));
