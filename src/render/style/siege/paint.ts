// What the things of a siege are made of (#373), painted in code when a siege opens: nothing to download. Owned by the Art agent.
// Nine square pictures that repeat without a seam, in the order of MAT in solid.ts. Red, green and blue say how much brighter or darker
// than its own color a spot is (0.5 is no change), and the fourth value is its height, for the light to catch.
import { fbm, noise } from '../hero/textures';

export const SIZE = 256, LAYERS = 9;
type Dot = readonly [number, number, number, number];
const step = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const frac = (x: number): number => x - Math.floor(x);
const cache = new Map<number, Uint8Array>();

/** All nine pictures one after the other, `S` pixels a side. */
export function siegePaint(S = SIZE): Uint8Array {
  const had = cache.get(S); if (had) return had;
  const out = new Uint8Array(S * S * 4 * LAYERS), broad = fbm(S, 4, 4, 11), fine = noise(S, 64, 5), grain = noise(S, 4, 3, 1 / 24), hair = noise(S, 10, 9, 1 / 12), wave = noise(S, 3, 21, 1 / 3), blot = fbm(S, 5, 3, 31), fur = noise(S, 72, 13, 6), lump = noise(S, 14, 17);
  const layer = (n: number, f: (u: number, v: number, i: number) => Dot): void => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, c = f(x / S, y / S, i), o = (n * S * S + i) * 4; for (let k = 0; k < 3; k++) out[o + k] = Math.max(0, Math.min(255, c[k as 0]! * 127.5)); out[o + 3] = Math.max(0, Math.min(255, c[3] * 255)); } };
  const grey = (k: number, h: number, warm = 0): Dot => [k * (1 + warm), k, k * (1 - warm), h];
  // hewn wood: the grain runs along u, with a few knots and long dark cracks
  const knots = [[0.2, 0.3, 0.02], [0.63, 0.72, 0.026], [0.86, 0.12, 0.016]] as const;
  layer(0, (u, v, i) => {
    let bend = 0, knot = 0; for (const [a, b, r] of knots) { const dx = Math.abs(frac(u - a + 0.5) - 0.5) * 0.45, dy = Math.abs(frac(v - b + 0.5) - 0.5), d = Math.hypot(dx, dy); knot = Math.max(knot, 1 - step(r * 0.7, r * 1.5, d)); bend += Math.exp(-((d / r) ** 2) / 8); }
    const rings = 0.5 + 0.5 * Math.sin((v * 13 + 2.2 * wave[i]! + bend * 2) * Math.PI * 2), h = 0.42 * grain[i]! + 0.34 * hair[i]! + 0.24 * rings, crack = step(0.83, 0.9, grain[i]!) * step(0.35, 0.6, broad[i]!);
    return grey((0.80 + 0.32 * h + 0.2 * (broad[i]! - 0.5)) * (1 - 0.42 * crack) * (1 - 0.5 * knot), h * 0.75 + 0.2 - 0.6 * crack, 0.05 * (h - 0.5));
  });
  layer(1, (u, v, i) => { const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y * 1.1) + 0.02 * wave[i]!, ring = 0.5 + 0.5 * Math.sin(r * 130), split = step(0.93, 1, Math.cos(Math.atan2(y, x) * 5 + 3 * broad[i]!)) * step(0.05, 0.2, r); return grey((0.78 + 0.3 * ring) * (1 - 0.45 * split) * (0.92 + 0.16 * fine[i]!), 0.4 + 0.2 * ring - 0.4 * split); });
  // raw hide: short hair, darker along the back; and a pied one
  layer(2, (_u, _v, i) => grey(0.72 + 0.34 * fur[i]! + 0.36 * (blot[i]! - 0.3), 0.3 + 0.3 * fur[i]! + 0.35 * lump[i]!, 0.06 * (blot[i]! - 0.5)));
  layer(3, (_u, _v, i) => { const k = step(0.5, 0.535, blot[i]! + 0.03 * (fur[i]! - 0.5)), b = 0.8 + 0.3 * fur[i]!, c = [[0.90, 0.82, 0.69], [0.36, 0.195, 0.105]] as const, q = (j: 0 | 1 | 2): number => (c[0][j] + (c[1][j] - c[0][j]) * k) * b; return [q(0), q(1), q(2), 0.35 + 0.3 * fur[i]! + 0.25 * lump[i]!]; });
  // metal under the hammer
  layer(4, (_u, _v, i) => { const h = 0.6 * lump[i]! + 0.4 * broad[i]!, rust = step(0.55, 0.75, broad[i]!) * 0.35; return [(0.78 + 0.42 * h) * (1 + 0.3 * rust), 0.78 + 0.42 * h - 0.25 * rust, (0.78 + 0.42 * h) * (1 - 0.55 * rust), 0.25 + 0.5 * h]; });
  layer(5, (u, v, i) => { const s = Math.abs(Math.sin((u * 2 + v) * Math.PI)), y = 0.5 + 0.5 * Math.sin((u * 2 - v * 6) * Math.PI * 2); return grey((0.45 + 0.6 * s ** 0.6) * (0.88 + 0.16 * y) * (0.9 + 0.2 * fine[i]!), 0.15 + 0.7 * s); });
  // wicker: rods over and under the stakes
  layer(6, (u, v, i) => { const rows = 14, row = Math.floor(v * rows), y = frac(v * rows) - 0.5, over = Math.cos((u * 5 + (row % 2 ? 0.5 : 0)) * Math.PI * 2), round = Math.sqrt(Math.max(0, 1 - (y * 2.1) ** 2)), h = round * (0.62 + 0.38 * over), own = 0.82 + 0.34 * frac(Math.sin(row * 12.9) * 4375.5); return grey((0.3 + 0.85 * h) * own * (0.88 + 0.2 * hair[i]!), 0.1 + 0.8 * h, 0.03 * (own - 1)); });
  // wet clay with chopped straw in it
  layer(7, (_u, _v, i) => { const h = 0.6 * broad[i]! + 0.4 * lump[i]!, straw = step(0.8, 0.88, hair[i]!) * step(0.45, 0.6, fine[i]!); return [(0.66 + 0.6 * h) * (1 + 0.35 * straw), (0.66 + 0.6 * h) * (1 + 0.28 * straw), (0.66 + 0.6 * h) * (1 + 0.05 * straw), h]; });
  layer(8, (u, v, i) => { const w = Math.sin(u * 64 * Math.PI) * Math.sin(v * 64 * Math.PI); return grey(0.95 + 0.015 * w + 0.22 * (broad[i]! - 0.5), 0.5 + 0.04 * w + 0.5 * wave[i]!); });
  cache.set(S, out); return out;
}
