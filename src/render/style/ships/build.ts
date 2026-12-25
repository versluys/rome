// The three warships, built in code (#316). Owned by the Art agent. Metres, bow to +z, the waterline
// at y = 0. Colors sit in the vertices with their light and shade; only the sail has a picture.
// Original designs. History gives the parts (a boarding bridge, a ram, a clinker hull), not the ships.
import { Geo, add, apply, chain, clamp, lerp3, mix, mul, norm, rotX, rotY, spline, sub, surface, translate, tube, TAU } from '../hero/geom';
import type { V3, Xf } from '../hero/geom';
import { hexc } from '../hero/textures';
import { FACTION_COLORS } from '../palettes';
import { SAIL_Z, SHIPS } from './fleet';
import type { ShipId, ShipPart } from './fleet';

type C = readonly [number, number, number];
export type Parts = Record<ShipPart, Geo>;
const hx = (h: string): C => hexc(h);
const lit = (c: C, k: number): V3 => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
const between = (a: C, b: C, t: number): C => lerp3(a as V3, b as V3, t);
const OAK = hx('#8f6a42'), PINE = hx('#b98e5c'), CEDAR = hx('#93562f'), PITCH = hx('#3a2c22'), ROPE = hx('#c9b48a'), IRON = hx('#80858e'), STEEL = hx('#ccd0d6'), BRONZE = hx('#c98f3c'), GOLD = hx('#f0b83a'), SKIN = hx('#c08a63');

/** Level of detail: how many of everything. */
interface Lod { readonly n: 0 | 1 | 2; /** Pick a number by level. */ readonly by: (near: number, mid: number, far: number) => number }
const lod = (n: 0 | 1 | 2): Lod => ({ n, by: (...k) => k[n]! });

// ---------- plain shapes ----------
/** A flat-sided box, shaded by side: light on top, dark below. */
function box(g: Geo, w: number, h: number, d: number, m: Xf, c: C, taper = 1): void {
  const p = (x: number, y: number, z: number): V3 => apply(m, [x * w / 2 * (y > 0 ? taper : 1), y * h / 2, z * d / 2]), o = apply(m, [0, 0, 0]);
  for (const [a, b, n] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]]] as [V3, V3, V3][]) {
    const at = (u: number, v: number): V3 => { const q = add(n, add(mul(a, 2 * u - 1), mul(b, 2 * v - 1))); return p(...q); }, face = at(0.5, 0.5), ny = norm(sub(face, o))[1];
    surface(g, 1, 1, at, { inside: o, col: () => lit(c, 0.86 + 0.20 * ny) });
  }
}
/** A round or square spar from a to b. */
const spar = (g: Geo, a: V3, b: V3, r0: number, r1: number, c: C, sides: number): void => { const ref: V3 = Math.abs(norm(sub(b, a))[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0]; tube(g, t => lerp3(a, b, t), t => mix(r0, r1, t), sides, 1, ref, { col: (u) => lit(c, 0.86 + 0.18 * Math.sin(u * TAU)) }); };
/** A cone or a spike. */
const spike = (g: Geo, a: V3, b: V3, r: number, c: C, sides: number): void => spar(g, a, b, r, 0.004, c, sides);
/** A flat disc or a rayed sun facing along `n`, with a raised middle. */
function disc(g: Geo, o: V3, x: V3, y: V3, n: V3, r: (a: number) => number, dome: number, c: C, rim: C | null, nu: number): void {
  const f = (u: number, v: number): V3 => { const a = u * TAU, q = r(a) * v; return add(add(o, mul(n, dome * (1 - v * v))), add(mul(x, Math.cos(a) * q), mul(y, Math.sin(a) * q))); };
  surface(g, nu, rim ? 3 : 2, f, { closedU: true, inside: sub(o, mul(n, 0.5)), warpV: rim ? v => (v < 0.1 ? 0 : v < 0.4 ? 0.68 : v < 0.7 ? 0.73 : 1) : undefined, col: (_u, v) => (rim && v > 0.7 ? lit(rim, 1) : lit(c, 1.06 - 0.12 * v)) });
}

// ---------- hulls ----------
interface HullOpts {
  /** Stern and bow, and half the beam, along the length (0 stern, 1 bow). */ z: readonly [number, number]; beam: (t: number) => number;
  /** Bottom and rail heights along the length. */ keel: (t: number) => number; rail: (t: number) => number;
  /** How far the ends lean out at the rail. */ rake: readonly [number, number];
  /** 1 is a sharp V, smaller is fuller. */ belly: number;
  /** Color of a strake, by its height in the hull (0 keel, 1 rail) and its number. */ paint: (v: number, i: number, of: number) => C;
  /** How far each plank stands over the one below it. */ lap: number; deck: number | null; deckColor: C; inside: C; cap: C;
}
/** A point on the hull: t along it, v up the side, e the side. */
const hullAt = (o: HullOpts) => (t: number, v: number, e: number, out = 0): V3 => {
  const rake = -o.rake[0] * Math.pow(1 - t, 3) + o.rake[1] * Math.pow(t, 3);
  return [e * (o.beam(t) * Math.pow(Math.sin(clamp(v, 0, 1) * Math.PI / 2), o.belly) + out), mix(o.keel(t), o.rail(t), v), mix(o.z[0], o.z[1], t) + rake * v];
};
function hull(g: Geo, L: Lod, o: HullOpts): ReturnType<typeof hullAt> {
  const at = hullAt(o), planks = L.by(9, 5, 3), nt = L.by(30, 13, 6), low = L.n === 2 ? 0.85 : 0.30;
  for (const e of [1, -1]) {
    for (let i = 0; i < planks; i++) { // a plank at a time, so each keeps its own color and edge
      const v0 = i / planks, v1 = (i + 1) / planks, c = o.paint((v0 + v1) / 2, i, planks);
      surface(g, nt, 1, (t, v) => at(t, mix(v0, v1, v), e, o.lap * (1 - v)), { inside: [0, 1.2, 0], col: (t, v, p) => lit(c, (0.80 + 0.22 * v) * (0.94 + 0.08 * Math.sin(t * 40 + i * 2.7)) * (p[1] < 0.12 ? 0.62 : 1)) });
      if (o.lap && L.n === 0 && i) surface(g, nt, 1, (t, v) => at(t, v0, e, o.lap * v), { inside: [0, 9, 0], col: () => lit(c, 0.5) });
    }
    // the inside of the bulwark, and the rail on top of it
    if (L.n < 2) surface(g, nt, 1, (t, v) => { const k = o.keel(t), v0 = clamp((Math.max(o.deck ?? low, k + 0.06) - 0.05 - k) / (o.rail(t) - k)); return at(t, mix(v0, 1, v), e, -0.05); }, { inside: [e * 60, 3, 0], col: (_t, v) => lit(o.inside, 0.55 + 0.4 * v) });
    surface(g, nt, 1, (t, v) => { const p = at(t, 1, e, mix(-0.13, 0.07, v)); return [p[0], p[1] + 0.05, p[2]]; }, { inside: [0, -30, 0], col: () => lit(o.cap, 1.05) });
    if (L.n < 2) surface(g, nt, 1, (t, v) => { const p = at(t, 1, e, 0.07); return [p[0], p[1] + 0.05 - 0.16 * v, p[2]]; }, { inside: [0, 1, 0], col: () => lit(o.cap, 0.85) });
  }
  const dy = o.deck ?? low, n = L.by(8, 4, 1);
  for (let i = 0; i < n; i++) surface(g, L.by(20, 10, 5), 1, (t, v) => { const s = mix(0.004, 0.996, t), k = o.keel(s), y = Math.max(dy, k + 0.06), r = at(s, clamp((y - k) / (o.rail(s) - k)), 1, -0.05), half = Math.max(0.01, r[0]); return [half * (2 * (i + v) / n - 1), y, r[2]]; }, { inside: [0, -30, 0], col: t => lit(o.deckColor, (i % 2 ? 0.92 : 1.0) * (0.96 + 0.05 * Math.sin(t * 60 + i * 5))) });
  return at;
}
/** A bank of oars on one side. Each leaves its port, goes out and down, and ends in a blade. */
function oars(g: Geo, L: Lod, e: 1 | -1, port: readonly [number, number], zs: readonly number[], len: number, tip: number, blade: C, up = 0, half?: (z: number) => number): void {
  const step = L.n === 2 ? 2 : 1;
  zs.forEach((z, i) => {
    if (i % step) return;
    const x = (half ? half(z) : port[0]) - 0.35, a: V3 = [e * x, port[1] + up, z], b: V3 = [e * (port[0] + len), tip, z - 0.5], c = lerp3(a, b, 0.76), dir = norm(sub(b, a));
    const wide = L.by(0.17, 0.19, 0.34), flat = (v: number, u: number): V3 => add(lerp3(c, b, v), [0, (u - 0.5) * 0.06, (u - 0.5) * 2 * wide * (0.55 + 0.45 * Math.min(1, v * 2.5))]);
    if (L.n === 2) for (const q of [1, -1]) surface(g, 1, 1, (u, v) => add(lerp3(a, b, v), [0, 0, (u - 0.5) * mix(0.16, 0.44, v)]), { inside: [0, -q * 40, 0], col: (_u, v) => lit(v > 0.5 ? blade : PINE, 1) });
    else { spar(g, a, add(c, mul(dir, 0.1)), 0.06, 0.05, PINE, L.by(5, 3, 3)); for (const q of [1, -1]) surface(g, 1, L.by(3, 1, 1), (u, v) => flat(v, u), { inside: [0, -q * 40, 0], col: () => lit(blade, q > 0 ? 1.05 : 0.8) }); }
  });
}

// ---------- people ----------
interface Man { tunic: C; trim: C; hat: C; shield: 'round' | 'tall' | null; face: C; boss: C; spear: boolean }
/** A man of the crew: a tunic, a head, a helmet and a shield. He is 1.8 m tall. */
function man(g: Geo, L: Lod, at: V3, yaw: number, o: Man, seated = false): void {
  const m = chain(rotY(yaw), translate(at[0], at[1] - (seated ? 0.55 : 0), at[2])), P = (x: number, y: number, z: number): V3 => apply(m, [x, y, z]);
  const prof = (v: number): [number, number, number] => { const k = [[0.25, 0.62, 0.20], [0.20, 0.98, 0.14], [0.27, 1.38, 0.16], [0.09, 1.52, 0.09]] as const, i = Math.min(2, Math.floor(v * 3)), f = v * 3 - i; return [mix(k[i]![0], k[i + 1]![0], f), mix(k[i]![1], k[i + 1]![1], f), mix(k[i]![2], k[i + 1]![2], f)]; };
  surface(g, L.by(8, 4, 4), 3, (u, v) => { const [rx, y, rz] = prof(v), a = u * TAU; return P(Math.cos(a) * rx, y, Math.sin(a) * rz); }, { closedU: true, col: (_u, v) => lit(v < 0.05 ? o.trim : o.tunic, 0.82 + 0.25 * v) });
  if (L.n === 0 && !seated) for (const e of [1, -1]) spar(g, P(e * 0.11, 0, 0.02), P(e * 0.10, 0.66, 0), 0.055, 0.085, SKIN, 4);
  surface(g, L.by(7, 5, 4), L.by(5, 3, 2), (u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI; return P(Math.cos(b) * Math.cos(a) * 0.125, 1.63 + Math.sin(b) * 0.155, Math.cos(b) * Math.sin(a) * 0.14); }, { closedU: true, col: (_u, v) => (v > 0.52 ? lit(o.hat, 0.9 + 0.2 * v) : lit(SKIN, 0.95)) });
  if (L.n === 2) return;
  if (L.n === 0) for (const e of [1, -1]) spar(g, P(e * 0.27, 1.36, 0), P(e * 0.30, 0.98, 0.18), 0.07, 0.05, SKIN, 4);
  if (o.shield) {
    const c = P(-0.26, 1.08, 0.30), X = sub(P(1, 0, 0), P(0, 0, 0)), N = sub(P(0, 0, 1), P(0, 0, 0)), tall = o.shield === 'tall';
    disc(g, c, X, [0, 1, 0], N, a => (tall ? 0.62 / Math.pow(Math.pow(Math.abs(Math.cos(a)) / 0.55, 3.4) + Math.pow(Math.abs(Math.sin(a)), 3.4), 1 / 3.4) : 0.40), 0.10, o.face, o.boss, L.by(14, 8, 6));
    if (L.n === 0) surface(g, 8, 1, (u, v) => { const a = u * TAU, r = 0.36 * v; return add(add(c, mul(N, -0.02)), add(mul(X, Math.cos(a) * r), [0, Math.sin(a) * r, 0])); }, { closedU: true, inside: add(c, N), col: () => lit(OAK, 0.8) });
  }
  if (o.spear) { spar(g, P(0.30, 0.1, 0.2), P(0.32, 2.35, 0.16), 0.022, 0.018, PINE, 3); if (L.n === 0) spike(g, P(0.32, 2.33, 0.16), P(0.325, 2.65, 0.155), 0.045, IRON, 4); }
}

// ---------- sails ----------
/** Where on the sail's picture the plain border color lies (sailPicture in sail.ts). */
export const HEM_U = 0.97;
/** Cloth from a surface f, with the picture mapped by `uv`, and a hem along its edges. */
function cloth(g: Geo, L: Lod, f: (u: number, v: number) => V3, uv: (p: V3) => [number, number], nu: number, nv: number, hem: number, seams: number): void {
  surface(g, nu, nv, f, { uvFn: (_u, _v, p) => { const [x, y] = uv(p); return [clamp(x, 0.01, 0.92), clamp(y, 0.01, 0.99)]; }, inside: false, col: (u, v) => { const k = 0.90 + 0.10 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) - (seams && Math.abs(Math.sin(u * Math.PI * seams)) < 0.12 ? 0.08 : 0); return [k, k, k]; } });
  const edge: ((t: number) => V3)[] = [t => f(t, 0), t => f(1, t), t => f(1 - t, 1), t => f(0, 1 - t)];
  for (const [i, e] of edge.entries()) { const a = e(0), b = e(1); if (Math.hypot(...sub(a, b)) < 0.4) continue; tube(g, e, () => hem, L.by(5, 4, 3), i % 2 ? nv : nu, [0.3, 0.2, 1], { uvFn: () => [HEM_U, 0.5], col: () => [1, 1, 1] }); }
}
const flagTo = (g: Geo, L: Lod, top: V3, len: number, h: number, c: C, c2: C): void => { // a streamer at the masthead, blown forward
  const f = (u: number, v: number): V3 => [top[0] + 0.25 * Math.sin(u * 5.5) * u, top[1] - h * (v * (1 - 0.75 * u)) - 0.25 * u, top[2] + len * u];
  for (const q of [1, -1]) surface(g, L.by(8, 4, 2), 2, f, { inside: [q * 50, top[1], top[2]], col: (_u, v) => lit(v > 0.6 ? c2 : c, 1) });
};
const newParts = (): Parts => ({ hull: new Geo(), oarsR: new Geo(), oarsL: new Geo(), sail: new Geo(), bridge: new Geo() });
const row = (n: number, z0: number, z1: number): number[] => Array.from({ length: n }, (_x, i) => mix(z0, z1, i / (n - 1)));

// ---------- Aquilar: the Span Galley ----------
/** Broad, plain and square-ended, with a bridge standing at the bow and River Marines waiting behind it. */
function spanGalley(L: Lod): Parts {
  const p = newParts(), g = p.hull, blue = hx(FACTION_COLORS.valley.lead), red = hx(FACTION_COLORS.valley.trim), white = hx('#f1ebdc'), DECK = 2.35;
  const beam = (t: number): number => 3.05 * Math.pow(Math.sin(Math.PI * mix(0.115, 0.90, t)), 0.42);
  const at = hull(g, L, { z: [-10.6, 10.4], beam, keel: t => -0.7 + 0.5 * Math.pow(Math.abs(2 * t - 1), 5), rail: t => 3.05 + 1.05 * Math.pow(1 - t, 5) + 0.35 * Math.pow(t, 4), rake: [1.0, 0.9], belly: 0.42, lap: 0,
    paint: (v, i) => (v > 0.88 ? red : v > 0.62 ? blue : v < 0.2 ? PITCH : i % 2 ? OAK : between(OAK, PINE, 0.35)), deck: DECK, deckColor: hx('#c19a68'), inside: OAK, cap: white });
  // flat ends: a transom at the stern and a blunt stem
  for (const [t, s] of [[0, -1], [1, 1]] as const) surface(g, 2, L.by(6, 4, 3), (u, v) => { const q = at(t, v, 1); return [q[0] * (2 * u - 1), q[1], q[2] + s * 0.02]; }, { inside: [0, 1, 0], col: (_u, v) => lit(v > 0.85 ? red : v > 0.6 ? blue : v < 0.25 ? PITCH : OAK, 0.85) });
  for (const [t, s] of [[0, -1], [1, 1]] as const) { const q = at(t, 1, 1); box(g, 2 * q[0] + 0.14, 0.12, 0.24, translate(0, q[1] + 0.03, q[2] + s * 0.02), white); if (L.n < 2) box(g, 2 * q[0] - 0.45, q[1] - DECK, 0.10, translate(0, (q[1] + DECK) / 2, q[2] - s * 0.40), OAK); }
  spar(g, [0, -0.6, 10.3], [0, 3.35, 11.25], 0.24, 0.20, OAK, L.by(6, 4, 3)); // stem post
  if (L.n < 2) for (const e of [1, -1]) for (const z of L.n ? [-7, 0, 6] : [-8, -5.5, -3, -0.5, 2, 4.5, 7]) { const t = (z + 10.6) / 21; box(g, 0.16, 1.5, 0.22, translate(e * (beam(t) + 0.06), 2.2, z), between(OAK, PITCH, 0.35)); } // ribs down the side
  const zs = row(9, -7.2, 5.2); for (const [k, e] of [['oarsR', 1], ['oarsL', -1]] as const) oars(p[k], L, e, SHIPS.span_galley.port, zs, 3.7, -0.35, red);
  // the post the bridge turns on, with its rope
  const [hy, hz] = SHIPS.span_galley.hinge!;
  spar(g, [0, DECK, hz - 0.55], [0, 9.2, hz - 0.55], 0.24, 0.19, OAK, L.by(8, 5, 4)); box(g, 0.62, 0.42, 0.62, translate(0, 9.2, hz - 0.55), red);
  if (L.n < 2) { box(g, 2.4, hy - DECK - 0.1, 1.5, translate(0, (hy + DECK - 0.1) / 2, hz + 0.45), OAK); box(g, 2.1, 0.55, 0.7, translate(0, DECK + 0.27, hz - 0.95), OAK); spar(g, [0.33, 9.1, hz - 0.55], [0.42, 3.4, hz - 0.62], 0.04, 0.04, ROPE, 3); // its step, and the hoisting rope down the post
  }
  bridge(p.bridge, L, hy, hz, blue, red);
  // mast, yard, sail, castle for the steersman
  const mz = SAIL_Z; spar(g, [0, DECK, mz - 0.25], [0, 11.3, mz - 0.25], 0.23, 0.13, PINE, L.by(8, 5, 4)); spar(g, [-4.0, 10.35, mz], [4.0, 10.35, mz], 0.12, 0.12, PINE, L.by(6, 4, 3));
  flagTo(g, L, [0, 12.1, mz - 0.25], 2.6, 0.7, red, white); spar(g, [0, 11.2, mz - 0.25], [0, 12.2, mz - 0.25], 0.05, 0.05, PINE, 3);
  if (L.n < 2) for (const e of [1, -1]) { spar(g, [e * 2.8, 3.1, mz - 1.8], [0, 10.6, mz - 0.25], 0.03, 0.03, ROPE, 3); spar(g, [e * 2.8, 3.1, mz + 0.6], [0, 10.6, mz - 0.25], 0.03, 0.03, ROPE, 3); spar(g, [e * 3.7, 5.0, mz + 0.4], [e * 2.7, 3.1, mz - 3.2], 0.025, 0.025, ROPE, 3); }
  cloth(p.sail, L, (u, v) => { const x = (2 * u - 1) * mix(3.75, 3.55, v), b = Math.sin(Math.PI * clamp(v * 0.92 + 0.04)) * (1 - 0.55 * Math.pow(2 * u - 1, 2)); return [x, mix(4.9, 10.2, v), mz + 0.12 + 1.35 * b]; }, q => [(0.5 - q[0] / 6.4) * 0.94, (q[1] - 4.45) / 6.2], L.by(14, 8, 4), L.by(12, 6, 3), 0.10, L.n ? 0 : 6);
  box(g, 4.2, 0.9, 2.6, translate(0, DECK + 0.45, -8.9), OAK); box(g, 4.4, 0.14, 2.8, translate(0, DECK + 0.95, -8.9), red);
  for (const e of [1, -1]) if (L.n < 2) { spar(g, [e * 2.5, 3.9, -9.4], [e * 3.1, -0.7, -11.2], 0.09, 0.07, PINE, 4); box(g, 0.10, 1.5, 0.75, chain(rotX(0.32), translate(e * 3.05, -0.25, -11.1)), OAK); }
  // River Marines, two by two behind the bridge
  const marine: Man = { tunic: blue, trim: red, hat: BRONZE, shield: 'round', face: blue, boss: white, spear: false };
  const files = L.n === 2 ? [-1.1, 1.1] : [-1.55, -0.5, 0.55, 1.6], ranks = L.by(4, 3, 2);
  for (let r = 0; r < ranks; r++) for (const [i, x] of files.entries()) man(g, L, [x + 0.06 * ((r * 7 + i * 3) % 3 - 1), DECK, 5.2 - r * (L.n === 2 ? 2.4 : 1.25)], 0.08 * ((r + i) % 3 - 1), marine);
  man(g, L, [0, DECK + 1.0, -8.8], 0, { ...marine, shield: null, tunic: red, trim: white });
  return p;
}
/** The boarding bridge, built lying level from its hinge toward the bow: planks, side rails, and the iron spike under its end. */
function bridge(g: Geo, L: Lod, y: number, z: number, blue: C, red: C): void {
  const LEN = 7.4, W = 1.75, n = L.by(12, 5, 1);
  for (let i = 0; i < n; i++) box(g, W, 0.13, LEN / n - (L.n ? 0 : 0.05), translate(0, y, z + LEN * (i + 0.5) / n), i % 2 ? PINE : between(PINE, OAK, 0.45));
  for (const e of [1, -1]) {
    box(g, 0.13, 0.62, LEN, translate(e * W / 2, y + 0.28, z + LEN / 2), blue); if (L.n < 2) box(g, 0.19, 0.12, LEN + 0.1, translate(e * W / 2, y + 0.62, z + LEN / 2), red);
  }
  box(g, W + 0.16, 0.24, 0.3, translate(0, y, z + LEN), IRON);
  spike(g, [0, y - 0.05, z + LEN - 0.35], [0, y - 1.75, z + LEN - 0.20], 0.24, IRON, L.by(8, 6, 4)); // the spike bites the other deck
  if (L.n < 2) box(g, 0.7, 0.12, 0.7, translate(0, y - 0.10, z + LEN - 0.35), IRON);
}

// ---------- Almadena: the Sunbeak ----------
/** Long and heavy, its sides under plates, two banks of oars, and everything behind a great beak. */
function sunbeak(L: Lod): Parts {
  const p = newParts(), g = p.hull, white = hx('#f3ecd9'), sun = hx(FACTION_COLORS.southland.trim), deep = hx('#b57d10'), DECK = 3.0;
  const beam = (t: number): number => 3.25 * Math.pow(Math.sin(Math.PI * mix(0.10, 0.995, t)), 0.52), rail = (t: number): number => 3.55 + 2.0 * Math.pow(1 - t, 4) + 0.7 * Math.pow(t, 5);
  const at = hull(g, L, { z: [-13.2, 11.6], beam, keel: t => -0.8 + 0.6 * Math.pow(Math.abs(2 * t - 1), 6), rail, rake: [1.6, 0.5], belly: 0.46, lap: 0,
    paint: (v, i) => (v > 0.89 ? sun : v > 0.55 ? (i % 2 ? STEEL : lit(STEEL, 0.90)) : v > 0.42 ? white : v < 0.2 ? PITCH : hx('#a88a62')), deck: DECK, deckColor: hx('#d8c39a'), inside: hx('#a88a62'), cap: sun });
  // two rows of steel plates over the upper side, each lapping the next, the upper row edged in yellow
  if (L.n < 2) for (const e of [1, -1]) for (const [r, v0, v1] of [[0, 0.52, 0.71], [1, 0.70, 0.88]] as const) { const n = L.by(17, 7, 0); for (let i = 0; i < n; i++) {
    const t0 = mix(0.04, 0.965, (i + (r ? 0.5 : 0)) / (n + 0.5)), t1 = mix(0.04, 0.965, (i + (r ? 1.5 : 1) - 0.06) / (n + 0.5)), k = (i + r) % 2 ? 1.04 : 0.92;
    surface(g, 1, 1, (u, v) => at(mix(t0, t1, u), mix(v0, v1, v), e, 0.05 + 0.09 * (1 - v)), { inside: [0, 1.2, 0], col: (_u, v) => lit(STEEL, k * (0.86 + 0.16 * v)) });
    surface(g, 1, 1, (u, v) => at(mix(t0, t1, u), v0 + 0.028 * v, e, 0.16), { inside: [0, 1.2, 0], col: () => lit(sun, 1) });
  } }
  surface(g, 2, L.by(5, 3, 2), (u, v) => { const t = 0.004, q: V3 = [beam(t) * Math.pow(Math.sin(v * Math.PI / 2), 0.46), mix(-0.2, rail(t), v), -13.2 - 1.6 * v - 0.02]; return [q[0] * (2 * u - 1), q[1], q[2]]; }, { inside: [0, 1, 0], col: (_u, v) => lit(v > 0.5 ? white : PITCH, 0.85) });
  beak(g, L);
  // two banks of oars, the upper one longer
  const port = SHIPS.sunbeak.port, low = row(11, -8.8, 6.2), high = low.map(z => z + 0.72).slice(0, 10);
  for (const [k, e] of [['oarsR', 1], ['oarsL', -1]] as const) { oars(p[k], L, e, port, low, 3.5, -0.35, sun); if (L.n < 2) oars(p[k], L, e, port, high, 4.5, -0.32, white, 0.62); }
  // stern: five gold rays fanned over the steersman's house
  spar(g, [0, 2.6, -13.9], [0, 5.4, -14.35], 0.26, 0.22, hx('#a88a62'), L.by(6, 4, 3)); const rays = L.by(7, 5, 3); for (let i = 0; i < rays; i++) { const a = mix(-0.2, 1.35, i / (rays - 1)), o: V3 = [0, 5.2, -14.2]; spike(g, o, add(o, [0, 3.5 * Math.cos(a), -2.9 * Math.sin(a) + 0.5]), L.by(0.30, 0.32, 0.40), i % 2 ? sun : GOLD, L.by(5, 4, 3)); }
  disc(g, [0, 5.2, -14.45], [1, 0, 0], [0, 1, 0], [0, 0, -1], () => 0.75, 0.25, GOLD, deep, L.by(14, 8, 5));
  box(g, 3.9, 1.7, 3.6, translate(0, DECK + 0.85, -9.9), white); for (let i = 0; i < L.by(6, 3, 1); i++) { const n = L.by(6, 3, 1); box(g, 4.3 / n, 0.16, 4.1, translate(-2.15 + 4.3 * (i + 0.5) / n, DECK + 1.82, -9.9), i % 2 ? white : sun); } // striped awning
  // two leaning masts with three-cornered sails
  const lateen = (z: number, h: number, w: number, tilt: number): void => {
    const foot: V3 = [0, DECK, z], head: V3 = [0, h * 0.80, z + 0.7], lo: V3 = [0.25, h * 0.30, z + w * 0.62], hi: V3 = [-0.1, h, z - w * 0.50], clew: V3 = [1.25, h * 0.33, z - w * 0.62];
    spar(g, foot, head, 0.24, 0.14, PINE, L.by(8, 5, 4)); spar(g, lo, hi, 0.10, 0.07, PINE, L.by(5, 4, 3));
    const f = (u: number, v: number): V3 => { const a = lerp3(lo, hi, v), b = lerp3(clew, hi, v), q = lerp3(a, b, u); return add(q, [tilt * 1.25 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12)), 0.35 * Math.sin(Math.PI * u) * (1 - v) * -1, 0]); };
    const mid = z - w * 0.24, my = h * 0.525, s = w * 0.60; cloth(p.sail, L, f, q => [clamp(0.5 + (q[2] - mid) / s) * 0.94, clamp(0.5 + (q[1] - my) / s, 0.01, 0.99)], L.by(12, 6, 4), L.by(12, 6, 4), 0.10, L.n ? 0 : 7);
    if (L.n < 2) for (const e of [1, -1]) spar(g, [e * 2.7, 3.6, z - 0.9], head, 0.03, 0.03, ROPE, 3);
  };
  lateen(2.2, 13, 11, 1); lateen(-6.6, 9.6, 6.2, 1);
  const guard: Man = { tunic: white, trim: sun, hat: STEEL, shield: 'tall', face: white, boss: sun, spear: true };
  for (const [x, z] of L.n === 2 ? [[0, 8.2]] as const : [[-1.2, 8.6], [1.2, 8.6], [0, 9.6], [-2.0, -3.4], [2.0, -3.4], [-2.0, -1.6], [2.0, -1.6]] as const) man(g, L, [x, DECK, z], 0, guard);
  return p;
}
/** The beak: heavy metal at the waterline, ridged on top and hooked at the point, with a blade on each side. Over it the sun on the stem. */
function beak(g: Geo, L: Lod): void {
  const shine = (n: number): V3 => lerp3(lit(hx('#6e4214'), 1), lit(hx('#f7c258'), 1), clamp(0.5 + 0.5 * n)), line = spline([[0, 0.55, 10.2], [0, 0.72, 12.6], [0, 0.70, 14.9], [0, 0.45, 16.4], [0, 0.02, 17.4]]);
  const wide = (t: number): number => 1.05 * Math.pow(1 - t, 0.95) + 0.004, tall = (t: number): number => 1.0 * Math.pow(1 - t, 0.80) + 0.004;
  surface(g, L.by(16, 10, 6), L.by(12, 7, 3), (u, t) => { // a kite in section: a ridge above, a flat keel, and a sharp line down each side
    const a = u * TAU, c = Math.cos(a), n = Math.sin(a), k = 1 / Math.pow(Math.pow(Math.abs(c), 1.35) + Math.pow(Math.abs(n), 1.35), 1 / 1.35), q = line(t); return [c * k * wide(t), q[1] + n * k * tall(t) * (n > 0 ? 1 : 0.8), q[2]];
  }, { closedU: true, col: (u, t) => { const n = Math.sin(u * TAU); return shine(Math.abs(n) < 0.08 ? -1 : n * 0.75 + 0.15 + 0.12 * Math.sin(t * 24)); } });
  for (const e of [1, -1]) for (const q of [1, -1]) { // the side blades, swept forward to a point
    if (L.n === 2 && q < 0) continue;
    surface(g, 1, L.by(6, 3, 2), (u, t) => { const z = mix(11.2, 15.0, t), o = 0.95 * Math.sin(Math.PI * Math.pow(t, 1.6)) * u; return [e * (0.78 * (1 - 0.45 * t) + o), 0.62 + q * 0.09 * (1 - u), z + 0.8 * u]; }, { inside: [0, 0.62 - q * 9, 13], col: u => shine(q * 0.45 + 0.6 * u) });
  }
  if (L.n < 2) for (const z of [10.55, 11.35]) surface(g, L.by(16, 10, 6), 1, (u, v) => { const a = u * TAU, c = Math.cos(a), n = Math.sin(a), k = 1.10 / Math.pow(Math.pow(Math.abs(c), 1.35) + Math.pow(Math.abs(n), 1.35), 1 / 1.35), t = (z - 10.2) / 6.5; return [c * k * wide(t), line(t)[1] + n * k * tall(t) * (n > 0 ? 1 : 0.8), z + 0.22 * v]; }, { closedU: true, col: (u) => lit(GOLD, 0.95 + 0.2 * Math.sin(u * TAU)) }); // collars
  // stem, curling back over the bow, with the sun on both sides
  const stem = spline([[0, 0.5, 11.5], [0, 2.4, 11.95], [0, 4.4, 12.4], [0, 6.2, 12.0], [0, 6.9, 10.9]]);
  tube(g, stem, t => mix(0.42, 0.14, t), L.by(8, 5, 4), L.by(12, 7, 4), [1, 0, 0], { col: (u) => shine(0.25 + 0.5 * Math.sin(u * TAU)) });
  for (const e of [1, -1]) disc(g, [e * 0.30, 4.35, 12.35], [0, 0, 1], [0, 1, 0], [e, 0, 0], a => (L.n === 2 ? 1.25 : 0.82 + 0.62 * Math.pow(Math.abs(Math.cos(a * 6)), 2.4)), 0.32, GOLD, null, L.by(72, 24, 7));
}

// ---------- Morivik: the Fin Boat ----------
/** Narrow, light and pointed at both ends, lapped cedar planks, and a sail cut like the fin on its shields. */
function finBoat(L: Lod): Parts {
  const p = newParts(), g = p.hull, gold = hx(FACTION_COLORS.cascadia.lead), fir = hx(FACTION_COLORS.cascadia.trim), pale = hx('#f1e8cf');
  const beam = (t: number): number => 1.62 * Math.pow(Math.sin(Math.PI * mix(0.02, 0.98, t)), 0.72), rail = (t: number): number => 1.35 + 1.15 * Math.pow(Math.abs(2 * t - 1), 3.2);
  hull(g, L, { z: [-6.4, 6.4], beam, keel: t => -0.45 + 0.75 * Math.pow(Math.abs(2 * t - 1), 4), rail, rake: [1.0, 1.0], belly: 0.62, lap: L.n === 2 ? 0 : 0.055,
    paint: (v, i) => (v > 0.87 ? gold : v > 0.62 ? fir : i % 2 ? CEDAR : lit(CEDAR, 0.86)), deck: null, deckColor: hx('#b07a48'), inside: CEDAR, cap: gold });
  // the two high ends: the bow curls forward into a fin, the stern is plain
  const post = (s: 1 | -1, top: number): ((t: number) => V3) => spline([[0, -0.1, s * 6.2], [0, 1.25, s * 6.83], [0, 2.55, s * 7.45], [0, top * 0.82, s * 7.85], [0, top, s * 7.4], [0, top + 0.15, s * 6.6]]);
  for (const [s, top] of [[1, 5.0], [-1, 4.1]] as const) tube(g, post(s, top), t => mix(0.21, 0.085, t), L.by(7, 5, 3), L.by(12, 7, 4), [1, 0, 0], { col: (u, t) => lit(t > 0.80 ? gold : t > 0.62 ? fir : CEDAR, 0.9 + 0.15 * Math.sin(u * TAU)) });
  for (const e of [1, -1]) surface(g, L.by(8, 5, 3), 1, (u, v) => { const q = post(1, 5.0)(mix(0.44, 0.93, u)); return add(q, [e * 0.07 * (1 - v), -0.25 * v, -v * 1.15 * Math.sin(Math.PI * Math.min(1, u * 0.75 + 0.05))]); }, { inside: [-e * 20, 4, 6], col: (_u, v) => lit(v > 0.5 ? gold : fir, 1) });
  for (const [k, e] of [['oarsR', 1], ['oarsL', -1]] as const) oars(p[k], L, e, SHIPS.fin_boat.port, row(7, -3.9, 3.3), 3.0, -0.28, gold, 0, z => beam((z + 6.4) / 12.8));
  if (L.n < 2) for (const z of row(L.by(7, 4, 0), -4.2, 3.6)) box(g, beam((z + 6.4) / 12.8) * 1.62, 0.10, 0.34, translate(0, 0.72, z), PINE); // benches
  // shields along the rail
  for (const e of [1, -1]) for (const [i, z] of row(L.by(8, 6, 3), -4.3, 4.3).entries()) { const t = (z + 6.4) / 12.8; disc(g, [e * (beam(t) + 0.12), rail(t) - 0.12, z], [0, 0, 1], [0, 1, 0], [e, 0, 0], () => L.by(0.46, 0.48, 0.62), 0.16, i % 2 ? gold : fir, i % 2 ? fir : gold, L.by(14, 8, 5)); }
  // the mast leans back, and the sail rises from the bow and sweeps aft to a point
  const foot: V3 = [0, 0.1, 0.9], head: V3 = [0, 8.2, -1.7]; spar(g, foot, head, 0.13, 0.07, PINE, L.by(7, 5, 3)); flagTo(g, L, [0, 9.75, -3.9], 1.9, 0.45, fir, gold);
  const front = spline([[0.0, 1.95, 3.9], [0.0, 4.6, 2.75], [0, 7.0, 0.65], [0, 8.7, -1.7], [0, 9.55, -3.9]]), back = spline([[0.95, 2.05, -3.3], [0.75, 3.9, -2.35], [0.45, 5.9, -2.15], [0.15, 7.9, -2.75], [0, 9.55, -3.9]]);
  spar(g, [0, 1.95, 3.95], [0.95, 2.02, -3.4], 0.075, 0.06, PINE, L.by(5, 4, 3));
  cloth(p.sail, L, (u, v) => add(lerp3(front(v), back(v), u), [0.95 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, 0.18 + 0.82 * v)), 0, 0]), q => [clamp(0.5 - (q[2] - 0.05) / 5.3) * 0.94, clamp((q[1] - 1.75) / 5.5, 0.01, 0.99)], L.by(12, 7, 4), L.by(14, 8, 5), 0.09, L.n ? 0 : 5);
  if (L.n < 2) for (const e of [1, -1]) spar(g, [e * 1.5, 1.4, -0.6], [0, 7.3, -1.4], 0.024, 0.024, ROPE, 3);
  spar(g, [1.0, 2.6, -6.2], [1.6, -0.6, -6.9], 0.07, 0.06, PINE, 4); if (L.n < 2) box(g, 0.08, 1.3, 0.55, chain(rotX(0.15), translate(1.55, -0.2, -6.85)), CEDAR);
  // rowers on the benches, one man at the steering oar, one on watch
  const crew: Man = { tunic: gold, trim: fir, hat: hx('#6a4326'), shield: null, face: fir, boss: gold, spear: false };
  if (L.n < 2) for (const [i, z] of row(L.by(6, 4, 0), -3.6, 3.0).entries()) for (const e of L.n ? [i % 2 ? 1 : -1] : [1, -1]) man(g, lod(L.n ? 2 : 1), [e * 0.62, 0.75, z], Math.PI, { ...crew, tunic: (i + (e > 0 ? 1 : 0)) % 2 ? fir : gold }, true);
  man(g, L, [0.35, 0.75, -5.2], 0, { ...crew, tunic: fir, trim: gold }); if (L.n < 2) man(g, L, [0, 0.95, 5.0], 0, { ...crew, shield: 'round', spear: true, trim: pale });
  return p;
}

/** Build one ship at a level of detail: 0 near, 1 middle, 2 far (the campaign map). A piece the ship does not have comes back empty. */
export function buildShip(id: ShipId, level: 0 | 1 | 2): Parts { const L = lod(level); return id === 'span_galley' ? spanGalley(L) : id === 'sunbeak' ? sunbeak(L) : finBoat(L); }
