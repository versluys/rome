// Timbers, planks, ropes, hides and cast metal as lists of corners (#373). Owned by the Art agent. No Babylon in here.
//
// One `Solid` becomes one mesh and one draw call. It is made of pieces: every corner carries the number of the piece it belongs to, and
// pieces.ts moves each piece by itself on the graphics chip. So the wheels turn, the trunk swings and the gate breaks without a second mesh.
// Metres. A corner also has a color, a gloss (0 dull to 1 polished) and a place on one of the materials of paint.ts.
import type { Geo } from '../hero/geom';

export type V = readonly [number, number, number];
export type Rgb = readonly [number, number, number];
/** The materials painted in paint.ts, in their order there. */
export const MAT = { wood: 0, end: 1, hide: 2, pied: 3, iron: 4, rope: 5, wicker: 6, clay: 7, cloth: 8 } as const;
export type Mat = keyof typeof MAT;
/** How many metres one tile of each material covers, along and across. */
const TILE: Readonly<Record<Mat, readonly [number, number]>> = { wood: [2.2, 0.9], end: [0.6, 0.6], hide: [1.5, 1.5], pied: [2.4, 2.4], iron: [0.8, 0.8], rope: [0.32, 0.16], wicker: [0.9, 0.9], clay: [2, 2], cloth: [0.7, 0.7] };

/** What something is made of. */
export interface Stuff { readonly mat: Mat; readonly col: Rgb; readonly gloss?: number }
export const tint = (s: Stuff, k: number): Stuff => ({ ...s, col: [s.col[0] * k, s.col[1] * k, s.col[2] * k] });
export const mixed = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Repeatable 0 to 1, so that the same thing looks the same every time. */
export const rnd = (a: number, b = 0): number => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

const OAK: Rgb = [0.52, 0.355, 0.205];
export const STUFF = {
  oak: { mat: 'wood', col: OAK }, dark: { mat: 'wood', col: [0.335, 0.225, 0.14] }, pale: { mat: 'wood', col: [0.70, 0.52, 0.32] }, red: { mat: 'wood', col: [0.56, 0.33, 0.175] }, grey: { mat: 'wood', col: [0.47, 0.40, 0.31] },
  cut: { mat: 'end', col: [0.80, 0.63, 0.40] }, fresh: { mat: 'end', col: [0.98, 0.80, 0.50] },
  hide: { mat: 'hide', col: [0.46, 0.285, 0.18], gloss: 0.1 }, pied: { mat: 'pied', col: [0.92, 0.92, 0.92], gloss: 0.08 }, iron: { mat: 'iron', col: [0.30, 0.315, 0.35], gloss: 0.42 }, bronze: { mat: 'iron', col: [0.74, 0.47, 0.19], gloss: 0.85 },
  rope: { mat: 'rope', col: [0.80, 0.68, 0.45] }, wicker: { mat: 'wicker', col: [0.70, 0.54, 0.33] }, clay: { mat: 'clay', col: [0.56, 0.49, 0.39] }, cloth: { mat: 'cloth', col: [1, 1, 1] },
} as const satisfies Record<string, Stuff>;

export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const long = (a: V): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V): V => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export interface TimberLook { /** Turned about its length, radians. */ readonly roll?: number; /** How much its edges are cut off, metres. */ readonly edge?: number; /** No ends, where nobody sees them. */ readonly open?: boolean; /** What the ends show. */ readonly cut?: Stuff; /** How much thinner it is at its far end. */ readonly taper?: number }

export class Solid {
  readonly pos: number[] = []; readonly nrm: number[] = []; /** Color and gloss. */ readonly col: number[] = [];
  /** Place on the material, which material, which piece. */ readonly at: number[] = []; readonly idx: number[] = [];
  /** The piece that what comes next belongs to. */ piece = 0;
  /** Light and shade that is always there: how bright a corner is, by its place and the way it faces. */ shade: ((p: V, n: V) => number) | null = null;
  private seed = 1;
  get tris(): number { return this.idx.length / 3; }

  corner(p: V, n: V, u: number, v: number, s: Stuff): number {
    const o = this.pos.length / 3, k = this.shade ? this.shade(p, n) : 1, t = TILE[s.mat];
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.col.push(s.col[0] * k, s.col[1] * k, s.col[2] * k, s.gloss ?? 0); this.at.push(u / t[0], v / t[1], MAT[s.mat], this.piece); return o;
  }
  /** Three corners, seen from the side that n points to. */
  tri(a: number, b: number, c: number, n: V): void {
    const P = (i: number): V => [this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!], f = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    if (dot(f, n) > 0) this.idx.push(a, c, b); else this.idx.push(a, b, c); // Babylon's front is clockwise
  }
  /** A flat face with its corners in turn, seen from the side n points to. `uv` in metres. */
  face(p: readonly V[], n: V, s: Stuff, uv: (p: V, i: number) => readonly [number, number]): this {
    const o = p.map((q, i) => { const [u, v] = uv(q, i); return this.corner(q, n, u, v, s); });
    for (let i = 2; i < o.length; i++) this.tri(o[0]!, o[i - 1]!, o[i]!, n);
    return this;
  }

  /** A squared timber from a to b, `w` wide and `h` high, with cut edges and the grain along it. */
  timber(a: V, b: V, w: number, h: number, s: Stuff, o: TimberLook = {}): this {
    const d = unit(sub(b, a)), l = long(sub(b, a)), e = Math.min(o.edge ?? 0.12 * Math.min(w, h), 0.05), g = this.seed++, u0 = rnd(g) * 2, v0 = rnd(g, 2), k = 0.92 + 0.16 * rnd(g, 3), st = tint(s, k);
    let x = unit(cross(Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], d)), y = cross(d, x);
    if (o.roll) { const c = Math.cos(o.roll), i = Math.sin(o.roll), q: V = [x[0] * c + y[0] * i, x[1] * c + y[1] * i, x[2] * c + y[2] * i]; y = [y[0] * c - x[0] * i, y[1] * c - x[1] * i, y[2] * c - x[2] * i]; x = q; }
    const W = w / 2, H = h / 2, ring: readonly (readonly [number, number])[] = [[-W + e, -H], [W - e, -H], [W, -H + e], [W, H - e], [W - e, H], [-W + e, H], [-W, H - e], [-W, -H + e]], thin = 1 - (o.taper ?? 0);
    const at = (p: V, i: number, m: number): V => { const [q, r] = ring[i % 8]!; return [p[0] + (x[0] * q + y[0] * r) * m, p[1] + (x[1] * q + y[1] * r) * m, p[2] + (x[2] * q + y[2] * r) * m]; };
    let v = v0;
    for (let i = 0; i < 8; i++) {
      const [q0, r0] = ring[i]!, [q1, r1] = ring[(i + 1) % 8]!, lx = r1 - r0, ly = -(q1 - q0), m = Math.hypot(lx, ly) || 1, n: V = [(x[0] * lx + y[0] * ly) / m, (x[1] * lx + y[1] * ly) / m, (x[2] * lx + y[2] * ly) / m], v1 = v + m;
      this.face([at(a, i, 1), at(a, i + 1, 1), at(b, i + 1, thin), at(b, i, thin)], n, i % 2 ? tint(st, 1.13) : st, (_, j) => [u0 + (j > 1 ? l : 0), j === 1 || j === 2 ? v1 : v]); v = v1;
    }
    if (!o.open) for (const [p, m, z] of [[a, 1, -1], [b, thin, 1]] as const) this.face(ring.map((_, i) => at(p, i, m)), [d[0] * z, d[1] * z, d[2] * z], o.cut ?? STUFF.cut, (_, i) => [0.3 + ring[i]![0] * 0.8, 0.3 + ring[i]![1] * 0.8]);
    return this;
  }

  /** Something turned about the line from a to b: [metres along it, radius] in turn. Two equal places along it make a sharp edge. */
  turned(a: V, b: V, shape: readonly (readonly [number, number])[], s: Stuff, n = 12, smooth = true, paint?: (i: number) => Stuff): this {
    const d = unit(sub(b, a)), x = unit(cross(Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], d)), y = cross(d, x), g = this.seed++, u0 = rnd(g) * 2, turn = rnd(g, 1);
    for (let i = 0; i + 1 < shape.length; i++) {
      const [t0, r0] = shape[i]!, [t1, r1] = shape[i + 1]!, dt = t1 - t0, dr = r1 - r0, m = Math.hypot(dt, dr); if (m < 1e-6) continue;
      const st = paint ? paint(i) : s, flat = Math.abs(dt) < 1e-6, P = (t: number, r: number, c: number, e: number): V => [a[0] + d[0] * t + (x[0] * c + y[0] * e) * r, a[1] + d[1] * t + (x[1] * c + y[1] * e) * r, a[2] + d[2] * t + (x[2] * c + y[2] * e) * r], N = (c: number, e: number): V => [(x[0] * c + y[0] * e) * dt / m - d[0] * dr / m, (x[1] * c + y[1] * e) * dt / m - d[1] * dr / m, (x[2] * c + y[2] * e) * dt / m - d[2] * dr / m];
      for (let j = 0; j < n; j++) {
        const g0 = (j / n) * Math.PI * 2, g1 = ((j + 1) / n) * Math.PI * 2, gm = (g0 + g1) / 2, R = Math.max(r0, r1), c0 = Math.cos(g0), e0 = Math.sin(g0), c1 = Math.cos(g1), e1 = Math.sin(g1), nm = N(Math.cos(gm), Math.sin(gm)), n0 = smooth ? N(c0, e0) : nm, n1 = smooth ? N(c1, e1) : nm;
        const uv = (t: number, r: number, c: number, e: number, q: number): readonly [number, number] => (flat ? [0.3 + c * r * 0.8, 0.3 + e * r * 0.8] : [u0 + t, turn + q * R]);
        const o = [this.corner(P(t0, r0, c0, e0), n0, ...uv(t0, r0, c0, e0, g0), st), this.corner(P(t0, r0, c1, e1), n1, ...uv(t0, r0, c1, e1, g1), st), this.corner(P(t1, r1, c1, e1), n1, ...uv(t1, r1, c1, e1, g1), st), this.corner(P(t1, r1, c0, e0), n0, ...uv(t1, r1, c0, e0, g0), st)] as const;
        if (r0 > 1e-6) this.tri(o[0], o[1], o[2], nm); if (r1 > 1e-6) this.tri(o[0], o[2], o[3], nm);
      }
    }
    return this;
  }
  /** A round pole, with ends. */
  pole(a: V, b: V, r0: number, r1: number, s: Stuff, n = 9, ends: Stuff | null = STUFF.cut): this { const l = long(sub(b, a)); this.turned(a, b, [[0, r0], [l, r1]], s, n); return ends ? this.turned(a, b, [[0, 0], [0, r0]], ends, n).turned(a, b, [[l, r1], [l, 0]], ends, n) : this; }
  /** A rope from a to b, that hangs through by `sag`. */
  rope(a: V, b: V, r: number, s: Stuff = STUFF.rope, sag = 0, n = 6): this {
    const k = sag ? 6 : 1; let p = a; for (let i = 1; i <= k; i++) { const t = i / k, q0 = lerp(a, b, t), q: V = [q0[0], q0[1] - sag * 4 * t * (1 - t), q0[2]]; this.turned(p, q, [[0, r], [long(sub(q, p)), r]], s, n); p = q; }
    return this;
  }
  /** Turns of rope or an iron ring around something round. */
  coil(a: V, b: V, r: number, turns: number, s: Stuff = STUFF.rope, n = 12): this {
    const l = long(sub(b, a)), h = l / turns, out: [number, number][] = []; for (let i = 0; i < turns; i++) out.push([i * h, r], [(i + 0.5) * h, r + h * 0.45], [(i + 1) * h, r]);
    return this.turned(a, b, out, s, n);
  }
  /** The head of a nail or bolt on a face that looks along n. */
  stud(p: V, n: V, r: number, s: Stuff = STUFF.iron, sides = 6): this { return this.turned(p, plus(p, n), [[0, r], [r * 0.45, r * 0.72], [r * 0.7, 0]], s, sides); }

  /** A sheet with thickness for nothing: (i, j) runs from 0 to 1 both ways, seen from both sides. `back` is what its other side shows. */
  sheet(nu: number, nv: number, f: (u: number, v: number) => V, s: Stuff | ((u: number, v: number) => Stuff), up: V, back: Stuff | null = null, size: readonly [number, number] | ((p: V) => readonly [number, number]) = [1, 1]): this {
    const at = (i: number, j: number): V => f(i / nu, j / nv), rows: number[] = [], under: number[] = [], g = this.seed++, ou = rnd(g) * 3, ov = rnd(g, 1) * 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const du = sub(at(Math.min(nu, i + 1), j), at(Math.max(0, i - 1), j)), dv = sub(at(i, Math.min(nv, j + 1)), at(i, Math.max(0, j - 1))); let n = unit(cross(du, dv)); if (long(n) < 0.5) n = unit(up); if (dot(n, up) < 0) n = [-n[0], -n[1], -n[2]];
      const p = at(i, j), st = typeof s === 'function' ? s(i / nu, j / nv) : s, [mu, mv] = typeof size === 'function' ? size(p) : [(i / nu) * size[0], (j / nv) * size[1]]; rows.push(this.corner(p, n, ou + mu, ov + mv, st));
      if (back) under.push(this.corner(plus(p, n, -0.02), [-n[0], -n[1], -n[2]], mu, mv, back));
    }
    for (const r of [rows, under]) if (r.length) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const o = j * (nu + 1) + i, a = r[o]!, b = r[o + 1]!, c = r[o + nu + 2]!, d = r[o + nu + 1]!, n: V = [this.nrm[a * 3]! + this.nrm[c * 3]!, this.nrm[a * 3 + 1]! + this.nrm[c * 3 + 1]!, this.nrm[a * 3 + 2]! + this.nrm[c * 3 + 2]!];
      this.tri(a, b, c, n); this.tri(a, c, d, n);
    }
    return this;
  }

  /**
   * A thick plank standing upright: x across, y along it, z through it, its middle at `o`. `low` and `high` say how far its ends reach
   * at each of `cols` + 1 places across it, so that it can end in splinters. The grain and a dark groove run up both its edges.
   */
  plank(o: V, w: number, h: number, d: number, s: Stuff, low: ((k: number) => number) | null = null, high: ((k: number) => number) | null = null, cols = low || high ? 5 : 1): this {
    const g = this.seed++, u0 = rnd(g) * 2, v0 = rnd(g, 1), st = tint(s, 0.9 + 0.2 * rnd(g, 2)), D = d / 2, W = w / 2, e = Math.min(0.025, w * 0.08), xs = [-W, -W + e], fresh = STUFF.fresh;
    for (let i = 1; i < cols; i++) xs.push(-W + e + ((w - 2 * e) * i) / cols); xs.push(W - e, W);
    const y0 = xs.map(x => -h / 2 + (low ? low(x / w + 0.5) : 0)), y1 = xs.map(x => h / 2 + (high ? high(x / w + 0.5) : 0)), n = xs.length, Z = (i: number): number => (i === 0 || i === n - 1 ? D - e : D), P = (x: number, y: number, z: number): V => [o[0] + x, o[1] + y, o[2] + z];
    for (const z of [-1, 1]) for (let i = 0; i + 1 < n; i++) {
      const rim = i === 0 ? -1 : i === n - 2 ? 1 : 0, nn: V = unit([rim, 0, z]), ss = rim ? tint(st, 0.62) : st;
      this.face([P(xs[i]!, y0[i]!, z * Z(i)), P(xs[i + 1]!, y0[i + 1]!, z * Z(i + 1)), P(xs[i + 1]!, y1[i + 1]!, z * Z(i + 1)), P(xs[i]!, y1[i]!, z * Z(i))], nn, ss, p => [u0 + p[1] - o[1], v0 + p[0] - o[0] + z]);
    }
    for (const i of [0, n - 1]) { const x = xs[i]!, k = i ? 1 : -1; this.face([P(x, y0[i]!, -Z(i)), P(x, y0[i]!, Z(i)), P(x, y1[i]!, Z(i)), P(x, y1[i]!, -Z(i))], [k, 0, 0], tint(st, 0.7), p => [u0 + p[1] - o[1], v0 + p[2] - o[2]]); }
    for (const [ys, k, broken] of [[y0, -1, low], [y1, 1, high]] as const) for (let i = 0; i + 1 < n; i++) { const a = P(xs[i]!, ys[i]!, 0), b = P(xs[i + 1]!, ys[i + 1]!, 0), z = Math.max(Z(i), Z(i + 1)), dx = xs[i + 1]! - xs[i]!, dy = ys[i + 1]! - ys[i]!; this.face([plus(a, [0, 0, -z]), plus(b, [0, 0, -z]), plus(b, [0, 0, z]), plus(a, [0, 0, z])], unit([-dy * k, dx * k, 0]), broken ? fresh : tint(STUFF.cut, 0.85), p => [p[0] - o[0], p[2] - o[2]]); }
    return this;
  }

  /** Shapes from the hero kit (hero/geom.ts), in one stuff. */
  geo(g: Geo, s: Stuff): this {
    const o = this.pos.length / 3;
    for (let i = 0; i < g.pos.length; i += 3) { const p: V = [g.pos[i]!, g.pos[i + 1]!, g.pos[i + 2]!], n: V = [g.nrm[i]!, g.nrm[i + 1]!, g.nrm[i + 2]!]; this.corner(p, n, p[2], p[1] + p[0], s); const q = (o + i / 3) * 4; for (let k = 0; k < 3; k++) this.col[q + k] = this.col[q + k]! * (g.col[i + k] ?? 1); }
    for (const k of g.idx) this.idx.push(o + k);
    return this;
  }
}
