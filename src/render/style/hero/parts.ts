// Parts shared by the Southland and Basin soldiers. Owned by the Art agent.
// Greaves, beards, helmet cheek guards, a hanging cloak, hem bands and a scabbard, as functions of the
// body and pose, so a new faction soldier is mostly a list of kit.
import { Body, knots } from './body';
import { add, apply, basis, bump, capped, clamp, cross, dot, len, lerp3, mix, mul, norm, rng, smooth, sub, surface, TAU } from './geom';
import type { Geo, V3 } from './geom';
import { foldField, pipe, rimOf, skirtFn, stud } from './kit';
import type { Bowl, SkirtOpts } from './kit';
import type { Bone, MatKey, Model } from './model';

export interface GreaveOpts { mat: MatKey; rim: MatKey; strap: MatKey; top?: number; off?: number; ridge?: number; hoops?: number }
/** One shin guard, open at the calf and strapped behind. `hoops` makes it of overlapping bands, like the arm guards. */
export function greave(m: Model, b: Body, side: 1 | -1, o: GreaveOpts): void {
  const P = b.pose, n = (k: number, min = 3) => m.n(k, min), kn = side > 0 ? P.kneeR : P.kneeL, an = side > 0 ? P.ankleR : P.ankleL, inner: V3 = [-side, 0, 0];
  const T = norm(sub(an, kn)), N = norm(sub([0, 0, 1], mul(T, T[2]))), B = cross(T, N), off = o.off ?? 0.009, rg = o.ridge ?? 0, hp = o.hoops ?? 0;
  const saw = (t: number) => { if (!hp || t < 0.06) return 0; const x = (t - 0.06) / 0.84 * hp, f = x - Math.floor(x); return 0.0075 * (0.25 + 0.75 * f) * (1 - smooth(0.88, 1, f)); };
  const g = (u: number, t: number): V3 => {
    const a = mix(Math.PI / 2 - 1.95, Math.PI / 2 + 1.95, u), d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a)));
    const back = Math.max(0, -d[2]), i = Math.max(0, dot(d, inner)), front = Math.max(0, d[2]);
    const r = (t < 0 ? 0.056 : mix(0.05, 0.03, smooth(0.1, 1, t)) + 0.019 * bump(t - 0.27, 0.17) * back * (0.7 + 0.3 * i)) + 0.014 * bump(t + 0.01, 0.07) * front * front + off + rg * bump(a - Math.PI / 2, 0.16) + saw(t);
    return add(lerp3(kn, an, t), mul(d, r));
  };
  const G = (u: number, v: number) => g(u, mix(o.top ?? -0.09, 0.9, v));
  surface(m.g('root', o.mat), n(48, 8), n(hp ? 100 : 48, 6), G, { size: [0.25, 0.42], inside: lerp3(kn, an, 0.4) });
  rimOf(m.g('root', o.rim), G, 0.0036, n(8, 4), n(40, 6), ['s0', 's1', 't0', 't1']);
  for (const t of [0.22, 0.72]) {
    const c = lerp3(kn, an, t);
    pipe(m.g('root', o.strap), k => { const a = mix(Math.PI / 2 + 1.9, Math.PI / 2 + TAU - 1.9, k), d = add(mul(B, Math.cos(a)), mul(N, Math.sin(a))); return add(c, mul(d, len(sub(g(0, t), c)) - 0.002)); }, () => 0.006, n(6, 3), n(20, 4), T);
  }
}

/** A full beard: a mass over the jaw hanging `drop` below the chin, with strands on top. `curl` adds dressed rows of curls. */
export function beard(m: Model, b: Body, o: { drop: number; curl?: number; strands: number; seed: number }): void {
  const H = b.headXf, g = m.g('head', 'hair'), curl = o.curl ?? 0, W = 1.42, n = (k: number, min = 3) => m.n(k, min);
  const top = (a: number) => { const x = Math.abs(a - Math.PI / 2); return x < 0.34 ? -0.083 : mix(-0.083, -0.03, smooth(0.34, 1.2, x)); };
  const f = (u: number, v: number, off = 0): V3 => {
    const a = mix(Math.PI / 2 - W, Math.PI / 2 + W, u), mid = Math.pow(Math.max(0, Math.cos((a - Math.PI / 2) * 0.95)), 0.8);
    const y = mix(top(a), -0.108 - o.drop * mid, v), p = Body.headRaw(a, Math.max(y, -0.1)), out = norm([p[0], 0, p[2]]), hang = Math.max(0, -0.1 - y);
    const edge = Math.min(1, Math.min(v, 1) * 7) * smooth(0, 0.06, Math.min(u, 1 - u));
    const wave = curl * Math.sin(y * 620) * Math.sin(u * 62 + Math.floor(y * 100) * 1.7) + 0.0009 * Math.sin(u * 150 + y * 90);
    const taper = 1 - 0.5 * smooth(0, o.drop + 0.01, hang) * Math.abs(Math.cos(a));
    return [p[0] * taper + out[0] * (0.0085 * edge + wave * edge + off), y, p[2] + out[2] * (0.0085 * edge + wave * edge + off) + hang * 0.12 - 0.02 * smooth(0.9, 1, v)];
  };
  surface(g, n(130, 14), n(44, 6), (u, v) => apply(H, f(u, v)), { size: [0.2, 0.12], inside: apply(H, [0, -0.06, 0]), col: (u, v) => 0.82 + 0.22 * Math.sin(u * 62 + v * 9) * Math.sin(v * 40) });
  const r = rng(o.seed), cnt = m.detail >= 0.25 ? Math.round(o.strands * Math.min(1, m.detail) ** 2) : 0;
  const V = (d: V3): V3 => sub(apply(H, d), apply(H, [0, 0, 0]));
  for (let i = 0; i < cnt; i++) {
    const u = 0.03 + 0.94 * r(), v0 = r() * 0.9, L = 0.014 + 0.012 * r(), sh = 0.7 + 0.55 * r(), sw = (r() - 0.5) * 0.006;
    const p0 = f(u, v0, 0.0004), p1 = f(u, Math.min(1, v0 + 0.25), 0.003);
    pipe(g, k => { const q = lerp3(p0, p1, k); return apply(H, [q[0] + sw * k, q[1] - L * k * k * 0.5, q[2] + 0.002 * Math.sin(Math.PI * k)]); }, k => 0.0013 * (1 - 0.75 * k), n(4, 3), n(4, 2), V([0, 0, 1]), { col: () => sh });
  }
  // moustache
  for (const sx of [1, -1]) for (let i = 0; i < (cnt ? (m.detail < 0.5 ? 10 : 30) : 0); i++) {
    const x0 = sx * (0.002 + 0.016 * r()), y0 = -0.0495 - 0.005 * r(), x1 = sx * (0.024 + 0.01 * r()), y1 = -0.07 - 0.014 * r();
    pipe(g, t => { const x = mix(x0, x1, smooth(0, 0.8, t)), y = mix(y0, y1, t * t); return apply(H, [x, y, Body.frontZ(x, y) + 0.003 + 0.002 * Math.sin(Math.PI * t)]); }, t => 0.0017 * (1 - 0.6 * t), n(5, 3), n(8, 3), V([0, 0, 1]));
  }
}

/** Hinged cheek guards under a helmet bowl. aF and aB give the front and back edges by angle, top to bottom. */
export function cheekGuards(m: Model, b: Body, helm: Bowl, mat: MatKey, rim: MatKey, aF: (t: number) => number, aB: (t: number) => number, yLow: number): void {
  const H = b.headXf, n = (k: number, min = 3) => m.n(k, min), g = m.g('head', mat);
  for (const sx of [1, -1]) {
    const cg = (s: number, t: number, off: number): V3 => {
      const a = mix(aB(t), aF(t), s), y = mix(helm.rimY(a) - 0.002, yLow, t), p = Body.headRaw(a, Math.max(y, -0.105)), out = norm([p[0], 0, p[2]]);
      const q = add(p, mul(out, 0.0105 + off + 0.005 * Math.sin(Math.PI * s) * Math.sin(Math.PI * t) + 0.004 * (1 - t)));
      q[1] = y; if (sx < 0) q[0] = -q[0];
      return q;
    };
    const F = (s: number, t: number) => apply(H, cg(s, t, 0));
    surface(g, n(24, 6), n(30, 6), F, { size: [0.06, 0.12], inside: apply(H, [0, -0.02, 0]) });
    surface(g, n(10, 4), n(12, 4), (s, t) => apply(H, cg(s, t, -0.002)), { size: [0.06, 0.12], inside: apply(H, [sx * 0.3, -0.02, 0.2]) });
    rimOf(m.g('head', rim), F, 0.0027, n(6, 3), n(30, 6), ['s0', 's1', 't1']);
    pipe(g, t => apply(H, cg(t, 0, 0.002)), () => 0.004, n(8, 4), n(12, 3));
    const c = F(0.45, 0.42); stud(m.g('head', rim), c, norm(sub(c, apply(H, [0, -0.02, 0]))), 0.009, 0.006, n(14, 6), n(5, 2));
  }
}

/** A colored band along the hem of a skirt, lying just over it. `w` is its share of the skirt's height. */
export function hemBand(g: Geo, b: Body, o: SkirtOpts, w: number, lift = 0.002, v0 = 0): void {
  const f = skirtFn(b, o);
  surface(g, o.nu, 4, (u, v) => { const p = f(u * TAU, mix(v0, v0 + w, v))[0]; return add(p, mul(norm([p[0], 0, p[2]]), lift)); }, { closedU: true, size: [1.2, 0.05], col: u => 0.8 + 0.2 * smooth(-0.9, 0.6, f(u * TAU, 0)[1]) });
}

export interface CloakOpts { mat: MatKey; /** none leaves a torn, unbound edge */ border?: MatKey; a0: number; a1: number; yTop: number; hem: number; off: number; seed: number; neck: [number, number, number]; /** least distance from the axis at angle a and height y, to clear a skirt worn under it */ clear?: (a: number, y: number) => number; /** hang behind the arms, not over them */ behind?: boolean }
/** A cloak hung from both shoulders, closed over them up to the neck, with a border along its edges. */
export function hangingCloak(m: Model, b: Body, o: CloakOpts): void {
  const n = (k: number, min = 3) => m.n(k, min), fold = foldField({ n: 9, amp: 1, seed: o.seed, sharp: 0.7 }), skipNeck = (i: number) => i === 10 || (!!o.behind && i >= 6);
  const NA = 96, NY = 72, yLow = o.hem - 0.06, tab = new Float32Array((NA + 1) * (NY + 1));
  for (let i = 0; i <= NA; i++) {
    const a = mix(o.a0, o.a1, i / NA), d: V3 = [Math.cos(a), 0, Math.sin(a)];
    let prev = 0;
    for (let j = 0; j <= NY; j++) {
      const y = mix(o.yTop, yLow, j / NY), r = b.hit([0, Math.min(y, 1.44), 0], d, o.off + 0.012 * (j / NY), 0.7, p => b.sdf(p, skipNeck)), low = o.clear ? o.clear(a, y) : 0;
      prev = j === 0 ? r : Math.max(r, low, prev - (o.yTop - yLow) / NY * 0.12);
      tab[i * (NY + 1) + j] = prev;
    }
  }
  // smooth the table around the body, so the cloth bridges the gap between arm and back
  for (let pass = 0; pass < 6; pass++) for (let j = 0; j <= NY; j++) for (let i = 1; i < NA; i++) {
    const k = i * (NY + 1) + j, s = (tab[k - NY - 1]! + tab[k + NY + 1]!) / 2; if (s > tab[k]!) tab[k] = s;
  }
  const R = (u: number, v: number) => {
    const x = clamp(u) * NA, y = clamp(v) * NY, i = Math.min(NA - 1, Math.floor(x)), j = Math.min(NY - 1, Math.floor(y)), fx = x - i, fy = y - j, t = (p: number, q: number) => tab[p * (NY + 1) + q]!;
    return mix(mix(t(i, j), t(i + 1, j), fx), mix(t(i, j + 1), t(i + 1, j + 1), fx), fy);
  };
  const cl = (u: number, v: number, lift = 0): [V3, number] => {
    const a = mix(o.a0, o.a1, u), hy = o.hem + 0.05 * (1 - Math.pow(Math.sin(Math.PI * u), 0.6)) + 0.012 * Math.sin(u * 23) + (o.border ? 0 : 0.02 * Math.sin(u * 47 + 1) + 0.017 * Math.sin(u * 109) + 0.013 * Math.sin(u * 223 + 2)), y = mix(o.yTop, hy, v), edge = Math.min(u, 1 - u), f = fold(a * 1.6, v);
    const r = R(u, (o.yTop - y) / (o.yTop - yLow)) + 0.06 * v * v + (0.034 * Math.pow(v, 1.1) + 0.003) * f * smooth(0, 0.08, edge) + lift;
    return [[Math.cos(a) * r, y, Math.sin(a) * r], f];
  };
  const shade = (u: number, v: number) => (0.7 + 0.3 * smooth(-0.8, 0.7, cl(u, v)[1]));
  surface(m.g('cloak', o.mat), n(o.border || m.detail < 1 ? 160 : 300, 20), n(60, 8), (u, v) => cl(u, v)[0], { size: [1.6, 1.1], inside: [0, 1, 0.05], col: shade });
  // over the shoulders: from the top edge of the curtain up to the neck
  const yoke = (u: number, v: number, lift = 0): V3 => {
    const e = cl(u, 0)[0], a = mix(o.a0, o.a1, u), c: V3 = [Math.cos(a) * o.neck[0], o.neck[1], Math.sin(a) * o.neck[0] + o.neck[2]], p = lerp3(e, c, v), top = 1.25 + b.hit([p[0], 1.25, clamp(p[2], -0.09, 0.09)], [0, 1, 0], o.off - 0.006, 0.4, q => b.sdf(q, i => i < 6 || i === 10));
    return [p[0] * (1 + lift), Math.max(p[1] + 0.022 * Math.sin(Math.PI * Math.pow(v, 0.75)), mix(p[1], Math.min(top, 1.56), smooth(0, 0.3, v))) + lift, p[2] * (1 + lift)];
  };
  if (!o.behind) surface(m.g('cloak', o.mat), n(160, 20), n(16, 4), yoke, { size: [1.6, 0.16], inside: [0, 1.2, 0] });
  // borders: along the hem and up both front edges
  if (!o.border) return;
  const bg = m.g('cloak', o.border);
  surface(bg, n(160, 20), 4, (u, v) => cl(u, mix(0.945, 1.001, v), 0.003)[0], { size: [1.6, 0.05], inside: [0, 0.6, 0.05], col: u => shade(u, 1) });
  for (const e of [0, 1]) {
    surface(bg, 4, n(60, 8), (u, v) => cl(e ? 1 - 0.028 * u : 0.028 * u, v, 0.003)[0], { size: [0.05, 1], inside: [0, 1, 0.05] });
    surface(bg, 4, n(16, 4), (u, v) => yoke(e ? 1 - 0.028 * u : 0.028 * u, v, 0.003), { size: [0.05, 0.16], inside: [0, 1.2, 0] });
  }
}

/** A sheathed blade: `top` is the mouth, `dir` points to the tip. Returns the frame, for the hilt. */
export function scabbard(m: Model, top: V3, dir: V3, L: number, w: number, body: MatKey, fit: MatKey, bands: number[]): { up: V3; wA: V3; wB: V3 } {
  const n = (k: number, min = 3) => m.n(k, min), s = norm(dir), wA = norm(cross(s, [1, 0, 0])), wB = norm(cross(wA, s)), W = knots([0, 0.8, 1], [w, w * 0.85, w * 0.45]);
  const sec = (mat: MatKey, t0: number, t1: number, grow: number) => surface(m.g('torso', mat), n(20, 6), n(t1 - t0 > 0.3 ? 24 : 3, 2), (u, v) => {
    const t = mix(t0, t1, v), a = u * TAU, x = W(t) * capped(1 - t, 0.06, 0) + grow, th = 0.011 * capped(1 - t, 0.05, 0) + grow;
    return add(add(top, mul(s, L * t)), add(mul(wA, Math.cos(a) * x), mul(wB, Math.sin(a) * th)));
  }, { closedU: true, size: [0.15, L] });
  sec(body, 0, 1, 0); sec(fit, 0, 0.05, 0.0024); sec(fit, 0.87, 1, 0.0026);
  for (const t of bands) sec(fit, t, t + 0.03, 0.0024);
  return { up: mul(s, -1), wA, wB };
}

/** Frame with z facing `out` and y up, at p. */
export function facing(out: V3, p: V3) { const o = norm(out), x = norm(cross([0, 1, 0], o)); return basis(x, cross(o, x), o, p); }

/**
 * A pelt: hide following f(u, v), and tufts of hair lying down it (toward v = 1) and lifting off. Hairs come
 * in clumps whose tips draw together, which is what makes it read as fur and not bristle.
 */
export function pelt(m: Model, bone: Bone, f: (u: number, v: number) => V3, inside: V3, o: { clumps: number; per: number; len: number; lift: number; seed: number; nu: number; nv: number; thick?: number }): void {
  const g = m.g(bone, 'fur'), r = rng(o.seed), n = (k: number, min = 3) => m.n(k, min), d = Math.min(1, m.detail), k0 = d >= 0.25 ? d ** 2.5 : 0, per = d < 0.6 ? 2 : o.per, fat = d < 0.6 ? 2.4 : 1; // far off, fewer and thicker hairs
  surface(g, n(o.nu, 8), n(o.nv, 4), f, { size: [1, 0.3], inside, col: () => 0.42 });
  for (let i = 0; i < Math.round(o.clumps * k0); i++) {
    const u = r(), v = Math.pow(r(), 0.85), p = f(u, v), dn = norm(sub(f(u, Math.min(1, v + 0.03)), f(u, Math.max(0, v - 0.03)))), sd = norm(sub(f(Math.min(1, u + 0.01), v), f(Math.max(0, u - 0.01), v)));
    let out = norm(cross(sd, dn)); if (dot(out, sub(p, inside)) < 0) out = mul(out, -1);
    const L = o.len * (0.7 + 0.6 * r()), tip = add(add(p, mul(dn, L)), add(mul(out, o.lift * (0.5 + r())), mul(sd, (r() - 0.5) * L * 0.7))), tone = 0.55 + 0.6 * r() + (r() > 0.85 ? 0.35 : 0);
    for (let h = 0; h < per; h++) {
      const a = add(p, add(mul(sd, (r() - 0.5) * 0.018), mul(dn, (r() - 0.5) * 0.014))), e = add(tip, [(r() - 0.5) * 0.008, (r() - 0.5) * 0.01, (r() - 0.5) * 0.008]), c = add(lerp3(a, e, 0.45), mul(out, o.lift * 0.75));
      pipe(g, t => lerp3(lerp3(a, c, t), lerp3(c, e, t), t), t => (o.thick ?? 0.0021) * fat * (1 - 0.85 * t), 3, n(4, 2), out, { col: (_q, t) => tone * mix(0.5, 1.15, t) });
    }
  }
}
