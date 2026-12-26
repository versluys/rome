// Rough siege machines from beams, wheels and hides, for the pictures of siege-options.md.
export type V = readonly [number, number, number]; export type C = readonly [number, number, number];
export const WOOD: C = [0.50, 0.35, 0.20], DARK: C = [0.30, 0.20, 0.12], PALE: C = [0.66, 0.50, 0.31], IRON: C = [0.26, 0.27, 0.30], HIDE: C = [0.42, 0.28, 0.19], ROPE: C = [0.72, 0.62, 0.42], STONE: C = [0.62, 0.56, 0.46];
let seed = 7; export const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; export const reseed = (n: number): void => { seed = n; };
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mul = (c: C, k: number): C => [c[0] * k, c[1] * k, c[2] * k];
export type Xf = (p: V) => V;
export const at = (x: number, y: number, z: number, yaw = 0, pitch = 0, k = 1): Xf => { const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch); return ([a, b, d]) => { const y1 = b * cp - d * sp, z1 = b * sp + d * cp; return [x + k * (a * c + z1 * s), y + k * y1, z + k * (-a * s + z1 * c)]; }; };
export class Geo {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; idx: number[] = []; xf: Xf = p => p;
  with(f: Xf, g: () => void): this { const o = this.xf; this.xf = p => o(f(p)); g(); this.xf = o; return this; }
  /** A face, its corners in turn, both sides drawn. */
  quad(a: V, b: V, c: V, d: V, col: C): void { const P = [a, b, c, d].map(this.xf) as V[], n = norm(cross(sub(P[2]!, P[0]!), sub(P[3]!, P[1]!))); for (const s of [1, -1]) { const o = this.pos.length / 3; for (const p of P) { this.pos.push(...p); this.nrm.push(n[0] * s, n[1] * s, n[2] * s); this.col.push(...col, 1); } this.idx.push(...(s > 0 ? [o, o + 2, o + 1, o, o + 3, o + 2] : [o, o + 1, o + 2, o, o + 2, o + 3])); } }
  /** One-sided face, seen from the side away from `mid`. */
  out(a: V, b: V, c: V, d: V, col: C, mid: V): void { const P = [a, b, c, d].map(this.xf) as V[], M = this.xf(mid); let n = norm(cross(sub(P[2]!, P[0]!), sub(P[3]!, P[1]!))); const o = this.pos.length / 3, f = n[0] * (P[0]![0] - M[0]) + n[1] * (P[0]![1] - M[1]) + n[2] * (P[0]![2] - M[2]) > 0; if (!f) n = [-n[0], -n[1], -n[2]]; for (const p of P) { this.pos.push(...p); this.nrm.push(...n); this.col.push(...col, 1); } this.idx.push(...(f ? [o, o + 2, o + 1, o, o + 3, o + 2] : [o, o + 1, o + 2, o, o + 2, o + 3])); }
  hex(p: readonly V[], col: C): void { const m: V = [0, 1, 2].map(i => p.reduce((s, q) => s + q[i]!, 0) / 8) as unknown as V, f = (a: number, b: number, c: number, d: number, k: number) => this.out(p[a]!, p[b]!, p[c]!, p[d]!, mul(col, k), m); f(0, 1, 2, 3, 0.95); f(4, 5, 6, 7, 1.04); f(0, 1, 5, 4, 1); f(1, 2, 6, 5, 0.93); f(2, 3, 7, 6, 1); f(3, 0, 4, 7, 0.93); }
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: C): void { const a = w / 2, b = h / 2, c = d / 2; this.hex([[x - a, y - b, z - c], [x + a, y - b, z - c], [x + a, y - b, z + c], [x - a, y - b, z + c], [x - a, y + b, z - c], [x + a, y + b, z - c], [x + a, y + b, z + c], [x - a, y + b, z + c]], col); }
  /** A squared timber from a to b. */
  beam(a: V, b: V, w: number, col: C, h = w): void { const k = 0.9 + 0.2 * rnd(), d = norm(sub(b, a)), up: V = Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], s = norm(cross(up, d)), t = cross(d, s), c = (p: V, i: number, j: number): V => [p[0] + s[0] * i * w / 2 + t[0] * j * h / 2, p[1] + s[1] * i * w / 2 + t[1] * j * h / 2, p[2] + s[2] * i * w / 2 + t[2] * j * h / 2]; this.hex([c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1), c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)], mul(col, k)); }
  /** A round one. */
  rod(a: V, b: V, r: number, col: C, r2 = r, n = 12): void { const d = norm(sub(b, a)), up: V = Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], s = norm(cross(up, d)), t = cross(d, s), P = (p: V, i: number, q: number): V => { const g = i / n * Math.PI * 2, c = Math.cos(g) * q, e = Math.sin(g) * q; return [p[0] + s[0] * c + t[0] * e, p[1] + s[1] * c + t[1] * e, p[2] + s[2] * c + t[2] * e]; }, m: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    for (let i = 0; i < n; i++) { this.out(P(a, i, r), P(a, i + 1, r), P(b, i + 1, r2), P(b, i, r2), mul(col, 0.94 + 0.12 * ((i * 7) % 5) / 5), m); this.out(a, a, P(a, i, r), P(a, i + 1, r), mul(col, 1.1), m); this.out(b, b, P(b, i, r2), P(b, i + 1, r2), mul(col, 1.1), m); } }
  rope(a: V, b: V, sag = 0, r = 0.03): void { const n = sag ? 8 : 1, p = (i: number): V => { const t = i / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }; for (let i = 0; i < n; i++) this.rod(p(i), p(i + 1), r, ROPE, r, 5); }
  /** A cart wheel standing in the z direction, its axle along x. */
  wheel(x: number, z: number, r: number, solid = true, y = r): void { const w = 0.17, n = 20; if (solid) { this.rod([x - w / 2, y, z], [x + w / 2, y, z], r, WOOD, r, n); for (const q of [-0.45, 0, 0.45]) this.box(x, y + q * r, z, w + 0.03, 0.05, 1.7 * r * Math.sqrt(1 - q * q), DARK); }
    else { for (let i = 0; i < n; i++) { const g = (k: number, q: number): V => [x, y + Math.sin(k / n * 6.2832) * q, z + Math.cos(k / n * 6.2832) * q]; this.beam(g(i, r - 0.06), g(i + 1, r - 0.06), w, WOOD, 0.14); if (i % 2 === 0) this.beam([x, y, z], g(i, r - 0.1), 0.08, PALE); } }
    this.rod([x - 0.16, y, z], [x + 0.16, y, z], r * 0.2, IRON, r * 0.2, 10); }
  /** Hides or planks laid over a sloping face a b (low) to d c (high), in strips. */
  cover(a: V, b: V, c: V, d: V, n: number, col: C, rough = 0.04, m = 1): void { const L = (p: V, q: V, t: number): V => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], e = norm(cross(sub(b, a), sub(d, a))); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const o = (rnd() - 0.5) * rough * 2, P = (s: number, t: number): V => { const q = L(L(a, b, s), L(d, c, s), t); return [q[0] + e[0] * o, q[1] + e[1] * o, q[2] + e[2] * o]; }, k = 0.8 + 0.4 * rnd(), g = 0.012, h = m > 1 ? (rnd() - 0.5) * 0.06 : 0; this.quad(P(i / n + g / n, Math.max(0, j / m - 0.04 + h)), P((i + 1) / n - g / n, Math.max(0, j / m - 0.04 + h)), P((i + 1) / n - g / n, Math.min(1, (j + 1) / m + h * 0.5)), P(i / n + g / n, Math.min(1, (j + 1) / m + h * 0.5)), mul(col, k)); } }
  stone(x: number, y: number, z: number, r: number, col: C = STONE): void { const j = (): number => 1 + (rnd() - 0.5) * 0.5, p: V[] = []; for (const h of [-1, 1]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) p.push([a * r * j() * 0.8, h * r * j() * 0.65, b * r * j() * 0.8]); this.with(at(x, y, z, rnd() * 6, rnd() * 1.2 - 0.6), () => this.hex(p, mul(col, 0.8 + 0.35 * rnd()))); }
}
/** Faction cloth: field, trim. */
export const CLOTH: Record<string, readonly [C, C, C]> = { valley: [[0.10, 0.22, 0.52], [0.70, 0.14, 0.12], HIDE], cascadia: [[0.80, 0.58, 0.14], [0.10, 0.28, 0.18], [0.38, 0.30, 0.22]], basin: [[0.09, 0.09, 0.11], [0.10, 0.62, 0.62], [0.24, 0.17, 0.13]], southland: [[0.90, 0.87, 0.78], [0.93, 0.68, 0.12], [0.56, 0.42, 0.29]] };

/** The ram: a roof on wheels with a trunk hung under it, its head to +z. swing: how far forward the trunk is, metres. */
export function ram(g: Geo, f = 'valley', swing = 0, burn = 0, trunk = true): void {
  const [field, trim, hide] = CLOTH[f]!, L = 3.6, W = 1.55, E = 1.75, R = 3.5;
  for (const s of [-1, 1]) { g.beam([s * W, 0.75, -L], [s * W, 0.75, L], 0.28, WOOD); g.beam([s * W, E, -L], [s * W, E, L], 0.2, WOOD); for (const z of [-L + 0.15, -1.2, 1.2, L - 0.15]) { g.beam([s * W, 0.75, z], [s * W, E, z], 0.2, WOOD); g.beam([s * (W + 0.25), E - 0.1, z], [0, R, z], 0.17, WOOD); } for (const z of [-2.5, 0, 2.5]) g.wheel(s * (W + 0.28), z, 0.62); }
  for (const z of [-2.5, 0, 2.5]) g.rod([-W - 0.4, 0.62, z], [W + 0.4, 0.62, z], 0.09, DARK); for (const z of [-L, 0, L]) g.beam([-W, 0.75, z], [W, 0.75, z], 0.2, WOOD); g.beam([0, R, -L - 0.2], [0, R, L + 0.2], 0.22, DARK);
  const e = 0.42; for (const s of [-1, 1]) { g.cover([s * (W + e), E - 0.32, -L - 0.3], [s * (W + e), E - 0.32, L + 0.35], [0, R + 0.14, L + 0.35], [0, R + 0.14, -L - 0.3], 9, burn ? mul(hide, 0.6) : hide, 0.05, 3); }
  // his own cloth over the ridge
  for (const s of [-1, 1]) { g.cover([s * 0.62, R - 0.42, -L - 0.33], [s * 0.62, R - 0.42, -L + 1.25], [0, R + 0.2, -L + 1.25], [0, R + 0.2, -L - 0.33], 1, field, 0); g.cover([s * 0.72, R - 0.53, -L - 0.34], [s * 0.72, R - 0.53, -L + 1.27], [s * 0.6, R - 0.40, -L + 1.27], [s * 0.6, R - 0.40, -L - 0.34], 1, trim, 0); }
  if (!trunk) return;
  const y = 1.32, z0 = -3.4 + swing, z1 = 4.4 + swing; g.rod([0, y, z0], [0, y, z1], 0.27, PALE, 0.23); for (const z of [-2.2, -0.2, 2.4]) g.rod([0, y, z + swing], [0, y, z + 0.14 + swing], 0.3, IRON);
  g.rod([0, y, z1 - 0.1], [0, y, z1 + 0.42], 0.33, IRON, 0.36, 8); g.rod([0, y, z1 + 0.42], [0, y, z1 + 0.8], 0.36, IRON, 0.12, 8);
  for (const z of [-2.2, 0.1, 2.4]) for (const s of [-1, 1]) g.rope([0, R - 0.1, z], [s * 0.25, y, z + swing], 0, 0.035);
}

/** The trebuchet with a weight. `t`: 0 wound down and loaded, 1 the stone has gone. It throws to +z. */
export function trebuchet(g: Geo, f = 'valley', t = 0): V {
  const [field, trim] = CLOTH[f]!, H = 6.6, W = 1.25, up = 9.2, low = 2.3;
  for (const s of [-1, 1]) { g.beam([s * W, 0.25, -5.6], [s * W, 0.25, 3.6], 0.42, WOOD); g.beam([s * W, 0.3, 3.1], [s * W, H, 0], 0.34, WOOD); g.beam([s * W, 0.3, -3.1], [s * W, H, 0], 0.34, WOOD); g.beam([s * W, 0.3, 0], [s * W, H + 0.35, 0], 0.36, WOOD); g.beam([s * W, 2.3, 2.1], [s * W, 2.3, -2.1], 0.22, PALE); g.beam([s * W, 4.2, 1.2], [s * W, 4.2, -1.2], 0.2, PALE);
    g.beam([s * 3.1, 0.25, 0], [s * W, H * 0.66, 0], 0.26, WOOD); g.box(s * W, H, 0, 0.55, 0.6, 0.7, IRON); for (const y of [1.5, 3.2]) g.box(s * W, y, 0, 0.42, 0.12, 0.42, IRON); }
  for (const z of [-5.4, -3.1, 0, 3.1]) g.beam([z === 0 ? -3.3 : -W - 0.3, 0.25, z], [z === 0 ? 3.3 : W + 0.3, 0.25, z], 0.34, WOOD);
  g.rod([-W - 0.45, H, 0], [W + 0.45, H, 0], 0.2, IRON);
  // the trough the stone slides in
  g.box(0, 0.42, -2.2, 0.85, 0.1, 6, PALE); for (const s of [-1, 1]) g.box(s * 0.42, 0.55, -2.2, 0.08, 0.28, 6, WOOD);
  // two great treadles of the windlass at the back
  for (const s of [-1, 1]) { g.wheel(s * (W + 0.55), -4.7, 1.25, false, 1.6); } g.rod([-W - 0.7, 1.6, -4.7], [W + 0.7, 1.6, -4.7], 0.16, DARK); for (const s of [-1, 1]) g.beam([s * W, 0.25, -4.7], [s * W, 1.75, -4.7], 0.28, WOOD);
  // the arm: long end back and down when wound, forward and up when it has thrown
  const a0 = Math.asin((0.95 - H) / up), a1 = Math.PI * 0.60, a = a0 + (a1 - a0) * t, dir: V = [0, Math.sin(a), -Math.cos(a)], P = (d: number): V => [0, H + dir[1] * d, dir[2] * d], tip = P(up);
  g.beam(P(-low), P(up * 0.45), 0.5, PALE, 0.55); g.beam(P(up * 0.4), tip, 0.32, PALE, 0.36); for (const d of [-1.4, 1.2, 2.6, 4.1, 5.6]) { const p = P(d), q = P(d + 0.2); g.beam(p, q, d > 4 ? 0.4 : 0.58, ROPE, d > 4 ? 0.44 : 0.62); }
  // the box of stones hangs from the short end
  const b = P(-low), top = b[1] - 0.75, bw = 1.75; for (const s of [-1, 1]) { g.beam([s * 0.45, b[1], b[2]], [s * 0.7, top, b[2]], 0.18, IRON); } g.rod([-0.6, b[1], b[2]], [0.6, b[1], b[2]], 0.13, IRON);
  g.box(0, top - 0.85, b[2], bw, 1.7, 1.9, WOOD); for (const y of [0.15, 0.85, 1.55]) g.box(0, top - y, b[2], bw + 0.06, 0.13, 1.96, IRON); for (let i = 0; i < 16; i++) g.stone((rnd() - 0.5) * 1.4, top + 0.05, b[2] + (rnd() - 0.5) * 1.6, 0.26);
  for (const s of [-1, 1]) { g.box(s * (bw / 2 + 0.05), top - 0.85, b[2], 0.03, 1.55, 1.75, field); for (const h of [-0.62, 0.62]) g.box(s * (bw / 2 + 0.07), top - 0.85 + h, b[2], 0.03, 0.2, 1.75, trim); } for (const s of [-1, 1]) { g.box(0, top - 0.85, b[2] + s * 1.0, 1.6, 1.55, 0.03, field); for (const h of [-0.62, 0.62]) g.box(0, top - 0.85 + h, b[2] + s * 1.02, 1.6, 0.2, 0.03, trim); }
  let stone: V; if (t < 0.1) { stone = [0, 0.8, -1.4]; g.rope(tip, [0.12, 0.7, -1.3], 0, 0.04); g.rope(tip, [-0.12, 0.7, -1.5], 0, 0.04); g.stone(...stone, 0.42); g.rope(tip, [0, 1.6, -4.7], 0, 0.05); }
  else { stone = [0, tip[1] + 2.6, tip[2] + 3.4]; g.rope(tip, [0.1, tip[1] + 1.3, tip[2] + 3.6], -0.4, 0.04); g.rope(tip, [-0.1, tip[1] - 0.6, tip[2] + 3.2], 0.3, 0.04); }
  return stone;
}

/** The other trebuchet: men on ropes. */
export function ropeTrebuchet(g: Geo, f = 'valley', t = 0): V[] {
  const [field] = CLOTH[f]!, H = 4.6, W = 0.95, up = 6.4, low = 1.7; for (const s of [-1, 1]) { g.beam([s * W, 0.2, -2.3], [s * W, 0.2, 2.3], 0.3, WOOD); g.beam([s * W, 0.2, -1.9], [s * W, H, 0], 0.24, WOOD); g.beam([s * W, 0.2, 1.9], [s * W, H, 0], 0.24, WOOD); g.beam([s * W, 1.9, -1.2], [s * W, 1.9, 1.2], 0.18, PALE); } for (const z of [-2.1, 2.1]) g.beam([-1.4, 0.2, z], [1.4, 0.2, z], 0.26, WOOD); g.rod([-1.25, H, 0], [1.25, H, 0], 0.14, IRON);
  const a0 = Math.asin((1.5 - H) / up), a = a0 + (1.7 - a0) * t, P = (d: number): V => [0, H + Math.sin(a) * d, -Math.cos(a) * d], tip = P(up), b = P(-low); g.beam(P(-low), tip, 0.26, PALE, 0.3); g.beam([-0.9, b[1], b[2]], [0.9, b[1], b[2]], 0.18, DARK); g.rod([W, H, 0], [W, H + 1.9, 0], 0.05, WOOD, 0.04, 6); g.quad([W, H + 0.9, -0.05], [W, H + 0.9, -1.2], [W, H + 1.8, -1.2], [W, H + 1.8, -0.05], field);
  const hold: V[] = []; for (let i = 0; i < 6; i++) { const x = -1.9 + i * 0.76, h: V = [x * 1.25, 1.35, b[2] + 1.6 + (i % 2) * 0.5]; g.rope([-0.85 + i * 0.34, b[1], b[2]], h, 0, 0.03); g.rope(h, [x * 1.35, 1.2, h[2] + 1.35], 0.06, 0.03); hold.push(h); } if (t < 0.1) { g.rope(tip, [0, 0.9, -3.6], 0, 0.03); g.stone(0, 0.85, -3.5, 0.24); } return hold;
}

/** The tower: hides in front, ladders behind, a bridge at the height of the wall. drop: 0 bridge up, 1 down. Front to +z. */
export const DECK = 5.35;
export function tower(g: Geo, f = 'valley', drop = 0): void {
  const [field, trim, hide] = CLOTH[f]!, B = 2.7, T = 2.05, H = 9.0, TOP = 8.0, w = (y: number): number => B + (T - B) * y / H;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.beam([sx * B, 0.7, sz * B], [sx * T, H + 0.9, sz * T], 0.34, WOOD);
  for (const y of [0.95, 3.2, DECK, TOP]) { const q = w(y); for (const s of [-1, 1]) { g.beam([s * q, y, -q], [s * q, y, q], 0.28, WOOD); g.beam([-q, y, s * q], [q, y, s * q], 0.28, WOOD); } if (y > 1) g.cover([-q, y + 0.12, -q], [q, y + 0.12, -q], [q, y + 0.12, q], [-q, y + 0.12, q], 9, PALE, 0.01); }
  for (const s of [-1, 1]) for (const z of [-1.7, 1.7]) g.wheel(s * (B + 0.32), z, 0.95); for (const z of [-1.7, 1.7]) g.rod([-B - 0.5, 0.95, z], [B + 0.5, 0.95, z], 0.13, DARK);
  // hides: both sides whole, the front below and above the door
  const side = (y0: number, y1: number, cx: number): void => { const a = w(y0) + 0.2, b = w(y1) + 0.2; g.cover([cx * a, y0, -a], [cx * a, y0, a], [cx * b, y1, b], [cx * b, y1, -b], 6, hide, 0.04, Math.max(1, Math.round((y1 - y0) / 1.5))); };
  for (const s of [-1, 1]) side(1.5, 9.1, s);
  const fr = (y0: number, y1: number): void => { const a = w(y0) + 0.22, b = w(y1) + 0.22; g.cover([-a, y0, a], [a, y0, a], [b, y1, b], [-b, y1, b], 6, hide, 0.04, Math.max(1, Math.round((y1 - y0) / 1.5))); }; fr(0.75, DECK); fr(7.5, 9.1);
  { const a = w(7.7) + 0.3, b = w(9.0) + 0.3; g.quad([-a, 7.6, a], [a, 7.6, a], [b, 8.95, b], [-b, 8.95, b], field); g.quad([-a, 7.5, a + 0.02], [a, 7.5, a + 0.02], [a, 7.75, a + 0.01], [-a, 7.75, a + 0.01], trim); for (const s of [-1, 1]) { g.quad([s * a, 7.6, -a], [s * a, 7.6, a], [s * b, 8.95, b], [s * b, 8.95, -b], field); g.quad([s * (a + 0.02), 7.5, -a], [s * (a + 0.02), 7.5, a], [s * (a + 0.01), 7.75, a], [s * (a + 0.01), 7.75, -a], trim); } }
  // the back: open, with ladders and braces
  const q = B; for (const [y0, y1, x] of [[0.9, 3.3, -0.9], [3.3, DECK, 0.9], [DECK, TOP, -0.9]] as const) { for (const s of [-0.3, 0.3]) g.beam([x + s, y0, -w(y0) - 0.35], [x + s, y1 + 0.5, -w(y1) - 0.05], 0.1, PALE); for (let y = y0 + 0.3; y < y1; y += 0.36) g.beam([x - 0.3, y, -w(y0) - 0.3 + 0.2 * (y - y0) / (y1 - y0)], [x + 0.3, y, -w(y0) - 0.3 + 0.2 * (y - y0) / (y1 - y0)], 0.07, PALE); }
  g.beam([-q, 1, -q], [q * 0.82, 5.3, -w(5.3)], 0.18, WOOD); g.beam([q, 1, -q], [-q * 0.82, 5.3, -w(5.3)], 0.18, WOOD);
  // the bridge
  const h = w(DECK) + 0.25, l = 2.5, an = (1 - drop) * Math.PI / 2, e: V = [0, DECK + 0.12 + Math.sin(an) * l, h + Math.cos(an) * l], bw = 1.5; g.cover([-bw, DECK + 0.12, h], [bw, DECK + 0.12, h], [bw, e[1], e[2]], [-bw, e[1], e[2]], 7, PALE, 0.02); for (const s of [-1, 1]) { g.beam([s * bw, DECK + 0.12, h], [s * bw, e[1], e[2]], 0.16, DARK); g.rope([s * bw, 7.6, h - 0.1], [s * bw, e[1], e[2]], drop * 0.12); }
}
export function ladder(g: Geo, a: V, b: V): void { const d = 0.28; for (const s of [-d, d]) g.rod([a[0] + s, a[1], a[2]], [b[0] + s, b[1], b[2]], 0.06, PALE, 0.05, 6); const n = 15; for (let i = 1; i < n; i++) { const t = i / n, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t, x = a[0] + (b[0] - a[0]) * t; g.rod([x - d, y, z], [x + d, y, z], 0.035, WOOD, 0.035, 5); } }
/** A wicker shield on wheels, for shooters. */
export function mantlet(g: Geo, f = 'valley'): void { const [field, trim] = CLOTH[f]!; g.cover([-1.3, 0.25, 0.35], [1.3, 0.25, 0.35], [1.3, 2.0, -0.1], [-1.3, 2.0, -0.1], 13, ROPE, 0.03, 5); for (const s of [-1, 1]) { g.beam([s * 1.25, 0.2, 0.32], [s * 1.25, 2.1, -0.16], 0.12, WOOD); g.beam([s * 1.1, 0.35, 0.2], [s * 1.1, 0.35, -1.4], 0.12, WOOD); g.beam([s * 1.1, 1.5, 0], [s * 1.1, 0.35, -1.3], 0.1, WOOD); g.wheel(s * 1.3, 0, 0.42); } g.quad([-0.7, 1.0, 0.24], [0.7, 1.0, 0.24], [0.7, 1.65, 0.08], [-0.7, 1.65, 0.08], field); g.quad([-0.7, 0.92, 0.25], [0.7, 0.92, 0.25], [0.7, 1.02, 0.24], [-0.7, 1.02, 0.24], trim); }
/** The timber front that shuts a gate of 30 m between its towers. z = 0 is the line of the wall. broken: 0 whole, 1 the middle is down. */
export function gate(g: Geo, x0: number, x1: number, broken = 0): void {
  const n = Math.round((x1 - x0) / 0.5), H = 4.7; for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * (x1 - x0) / n, door = Math.abs(x) < 4.6, gone = broken && Math.abs(x + 0.4) < 1.6 + rnd() * 1.1; const h = gone ? 0.4 + rnd() * 1.2 : H + (door ? -0.35 : 0) + rnd() * 0.12; g.beam([x + (gone ? (rnd() - 0.5) * 0.3 : 0), -0.2, 0], [x + (gone ? (rnd() - 0.5) * 0.5 : 0), h, gone ? 0.3 : 0], 0.46, door ? PALE : WOOD, 0.24); }
  for (const y of [0.7, 2.3, 3.8]) for (const [a, b] of (broken ? [[x0, -2.8], [2.2, x1]] : [[x0, x1]]) as [number, number][]) g.box((a + b) / 2, y, -0.16, b - a, 0.2, 0.1, IRON);
  for (const x of [-4.7, 0, 4.7]) if (x || !broken) g.box(x, 2.35, -0.14, x ? 0.6 : 0.12, 4.9, 0.2, DARK); g.box(0, H - 0.1, 0, 10.2, 0.45, 0.5, DARK);
  // the walk over it that joins the two towers
  for (let x = x0 + 1; x < x1; x += 4) g.beam([x, 0, 1.6], [x, 4.7, 1.6], 0.3, WOOD); g.cover([x0, 4.75, 0.1], [x1, 4.75, 0.1], [x1, 4.75, 2], [x0, 4.75, 2], 40, PALE, 0.01); for (let x = x0; x < x1; x += 1.5) g.box(x + 0.75, 5.4, -0.02, 0.95, 1.4, 0.16, WOOD);
}

export const EARTH: C = [0.47, 0.34, 0.22];
/** Earth out of a tunnel: a heap with lumps on it. */
export function earth(g: Geo, x: number, z: number, r: number, h: number): void { const n = 22, m = 6, p = (i: number, j: number): V => { const a = i / n * 6.2832, k = j / m, w = r * k * (1 + 0.13 * Math.sin(a * 3 + x) + 0.08 * Math.sin(a * 7)); return [x + Math.cos(a) * w, h * (1 - k) * (1 - k * 0.12) + 0.02, z + Math.sin(a) * w * 0.85]; }; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) g.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), mul(EARTH, 0.88 + 0.22 * rnd())); for (let i = 0; i < r * 60; i++) { const a = rnd() * 6.28, k = Math.sqrt(rnd()) * 1.12; g.stone(x + Math.cos(a) * r * k, Math.max(0, h * (1 - k)) + 0.04, z + Math.sin(a) * r * k * 0.85, 0.07 + 0.17 * rnd(), mul(EARTH, 0.9 + 0.4 * rnd())); } }
export function basket(g: Geo, x: number, y: number, z: number): void { g.rod([x, y, z], [x, y + 0.42, z], 0.17, ROPE, 0.25, 10); g.rod([x, y + 0.4, z], [x, y + 0.5, z], 0.23, EARTH, 0.08, 10); }
