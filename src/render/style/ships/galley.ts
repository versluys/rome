// The warships of the naval battle, seen close by (#379). Eric, Dec 27: "I want to see much better renderings of the ships. Even if it
// means we are redesigning the ships overall." They keep the navies' colors, sizes and marks, so the ships of the campaign map (build.ts)
// are the same ships from afar. Built from planks, wales, an oar box, a carved stern and a bronze ram, each piece of its own stuff
// (shapes.ts, skin.ts). The oars, the rowers and the rig move, so they are not in here. No Babylon, so the shapes are tested headless.
import { add, chain, clamp, lerp3, mix, mul, norm, rotX, rotY, rotZ, smooth, spline, sub, surface, translate, TAU, type V3 } from '../hero/geom';
import { FACTION_COLORS } from '../palettes';
import { bitten, hx, lit, lod, pit, wound, type C, type Lod } from './build';
import { SHIPS, type ShipId, type Wear } from './fleet';
import { BENCH, LINES, OARBOX, onHull, rise, room, share, TIERS, type Lines, type On } from './hulls';
import { burn, CHAR, lost } from './hurt';
import { bag, block, bow, mapped, pole, round, strip, type Bag } from './shapes';

type Hurt = 0 | 1 | 2;
export const OAK = hx('#a87b4c'), PINE = hx('#cfa878'), PLANKS = hx('#d3b386'), PITCH = hx('#3b3029'), ROPE = hx('#cdb88c'), IRON = hx('#767a80'), BRONZE = hx('#d99a4a'), GOLD = hx('#ffb648'), WHITE = hx('#efe8d8'), DARK = hx('#1d1713');
const BLUE = hx(FACTION_COLORS.valley.lead), RED = hx(FACTION_COLORS.valley.trim), SUN = hx('#e2a522'), FIR = hx(FACTION_COLORS.cascadia.trim), CEDAR = hx('#a4633a'), YELLOW = hx('#e6951f');
const blend = (a: C, b: C, t: number): C => lerp3(a as V3, b as V3, clamp(t));

interface Band { /** Up to this share of the side. */ readonly to: number; readonly color: C; readonly rows?: number }
/** The planks of a hull in bands of color, dark and slimy where the water licks at it, with its inside, its deck and its rail. */
function shell(b: Bag, L: Lod, o: Lines, bands: readonly Band[], w: { readonly inside: C; readonly cap: C; readonly deck: C; readonly lap?: number; readonly transom?: boolean }): On {
  const at = onHull(o), nt = L.by(44, 18, 8), long = o.z[1] - o.z[0], girth = 5.2;
  // Near the ends the lines bend most, so the points lie closer there.
  const warp = (u: number): number => mix(u, 0.5 - 0.5 * Math.cos(Math.PI * u), 0.6);
  const wet = (p: V3, c: C): V3 => { const y = p[1], k = y < 0.02 ? 0.42 : mix(0.42, 1, smooth(0.02, 0.42, y)), g = smooth(0.32, 0.04, Math.abs(y - 0.06)) * 0.5; return mul(blend(c, hx('#46523a'), g) as V3, k); };
  for (const e of [1, -1]) {
    let from = 0;
    for (const band of bands) {
      const rows = band.rows ?? 1;
      for (let r = 0; r < rows; r++) {
        const v0 = mix(from, band.to, r / rows), v1 = mix(from, band.to, (r + 1) / rows), n = w.lap ? 1 : Math.max(1, Math.round((v1 - v0) * L.by(13, 7, 4))), tone = w.lap ? 0.9 + 0.16 * ((r * 7 + Math.round(from * 50)) % 5) / 4 : 1;
        surface(b.plank, nt, n, (t, v) => at(t, mix(v0, v1, v), e, w.lap ? w.lap * (1 - v) : 0), { warpU: warp, inside: [0, 1.4, 0], uvFn: (t, v) => [t * long + (e > 0 ? 0 : 0.9), mix(v0, v1, v) * girth], col: (_t, _v, p) => wet(p, lit(band.color, tone)) });
        if (w.lap && v0 > 0 && L.n < 2) surface(b.plank, nt, 1, (t, v) => at(t, v0, e, w.lap! * v), { warpU: warp, inside: [0, 9, 0], uvFn: (t, v) => [t * long, v * 0.1], col: () => lit(band.color, 0.45) });
      }
      from = band.to;
    }
    if (L.n < 2) surface(b.plank, nt, 2, (t, v) => { const k = rise(o, t, (o.floor ?? o.deck) - 0.06); return at(t, mix(k, 1, v), e, -0.09); }, { warpU: warp, inside: [e * 60, 3, 0], uvFn: (t, v) => [t * long, v * 1.2], col: (_t, v) => lit(w.inside, 0.45 + 0.5 * v) });
    const cap = (t: number): V3 => at(warp(t), 1, e, -0.15), out: V3 = [e, 0, 0];
    strip(b.timber, nt, t => add(cap(t), [0, 0.04, 0]), () => out, 0.25, 0.10, long, w.cap, L.n < 2);
  }
  // The ends are round: planks bent to the post.
  if (w.transom) for (const [t, s, deep] of [[0, -1, 0.55], [1, 1, 0.30]] as const) { let from = 0; for (const band of bands) { const v0 = from; surface(b.plank, L.by(8, 5, 2), Math.max(1, Math.round((band.to - v0) * L.by(8, 5, 3))), (u, v) => { const q = at(t, mix(v0, band.to, v), 1), k = 2 * u - 1; return [q[0] * k, q[1], q[2] + s * deep * Math.sqrt(Math.max(0, 1 - k * k))]; }, { inside: [0, 2, 0], uvFn: (u, v) => [u * 2, mix(v0, band.to, v) * girth], col: (_u, _v, p) => wet(p, lit(band.color, 0.95)) }); from = band.to; } }
  const floor = (y: number, half: (t: number, side: number) => number, c: C, a: number, z: number): void => { surface(b.deck, L.by(26, 14, 6), L.by(6, 4, 2), (t, v) => { const s = mix(a, z, t), p = at(s, rise(o, s, y), 1, -0.08); return [half(p[0], 2 * v - 1), Math.max(y, o.keel(s) + 0.05), p[2]]; }, { inside: [0, -30, 0], uvFn: (_t, _v, p) => [p[2], p[0]], col: (_t, v) => lit(c, 0.62 + 0.38 * smooth(1, 0.8, Math.abs(2 * v - 1))) }); };
  if (o.floor === undefined) floor(o.deck, (x, k) => Math.max(0.01, x) * k, w.deck, 0.004, 0.996); else floor(o.floor, (x, k) => Math.max(0.01, x) * k, lit(w.deck, 0.6), 0.03, 0.97);
  return at;
}
/** A heavy strake that runs along the side and takes the knocks. */
function wale(b: Bag, L: Lod, o: Lines, at: On, v: (t: number) => number, w: number, h: number, c: C, from = 0.01, to = 0.99): void {
  for (const e of [1, -1]) strip(b.timber, L.by(34, 14, 6), t => { const s = mix(from, to, t); return at(s, v(s), e, -0.03); }, () => [e, 0, 0], w, h, o.z[1] - o.z[0], c);
}
/** The oar box: it carries the oars out over the water, stands on brackets, and has a port with a leather sleeve for each oar. */
function oarbox(b: Bag, L: Lod, id: 'span_galley' | 'sunbeak', at: On, face: C, edge: C): void {
  const o = LINES[id], k = OARBOX[id], [y0, y1] = k.y, long = (o.z[1] - o.z[0]) * (k.t[1] - k.t[0]), n = L.by(30, 14, 6);
  const wide = (t: number): number => Math.min(1, Math.min(t, 1 - t) / 0.055), hull = (t: number, y: number): V3 => { const s = mix(k.t[0], k.t[1], t); return at(s, rise(o, s, y), 1, -0.05); };
  for (const e of [1, -1]) {
    const lie = (t: number, y: number, out: number): V3 => { const p = hull(t, y), q = Math.sqrt(clamp(wide(t))); return [e * mix(p[0], Math.max(p[0] + 0.05, k.x), out * q), y, p[2]]; };
    const part = (f: (t: number, v: number) => V3, inside: V3, c: C, h: number, dark = 1): void => { surface(b.plank, n, 1, f, { inside, uvFn: (t, v) => [t * long, v * h], col: () => lit(c, dark) }); };
    part((t, v) => lie(t, mix(y0 + 0.16, y1 - 0.10, v), 1), [0, 1.4, 0], face, y1 - y0 - 0.26); part((t, v) => lie(t, mix(y0, y0 + 0.16, v), v), [0, 9, 0], face, 0.5, 0.42); part((t, v) => lie(t, mix(y1 - 0.10, y1 + 0.12, v), 1 - v), [0, -9, 0], blend(face, WHITE, 0.25), 0.6);
    strip(b.timber, n, t => lie(t, y0 + 0.17, 1), () => [e, 0, 0], 0.07, 0.10, long, edge); strip(b.timber, n, t => lie(t, y1 - 0.10, 1), () => [e, 0, 0], 0.07, 0.10, long, edge);
    if (L.n === 2) continue;
    for (const tier of TIERS[id]) for (const z of tier.z) { const x = e * (k.x + 0.012); round(b.timber, [x, tier.y, z], [0, 0, 1], [0, 1, 0], [e, 0, 0], () => 0.21, 0.02, L.by(9, 5, 0), [0, 0.68, 0.69, 1], q => (q < 0.685 ? DARK : hx('#6b452b'))); }
    if (L.n === 0) for (let i = 0; i < 15; i++) { const t = mix(0.04, 0.96, i / 14), a = hull(t, y0 - 0.55), c = lie(t, y0 + 0.04, 0.92); pole(b.timber, [e * (a[0] + 0.02), a[1], a[2]], c, 0.07, 0.07, blend(OAK, PITCH, 0.35), 4); }
  }
}
/** An eye painted on each bow, so that the ship sees its way. */
function eyes(b: Bag, L: Lod, at: On, t: number, v: number, size: number, iris: C): void {
  if (L.n === 2) return;
  for (const e of [1, -1]) for (const [k, c, off] of [[1.28, DARK, 0.018], [1.08, WHITE, 0.026], [0.56, iris, 0.034], [0.27, DARK, 0.042]] as const) {
    const almond = k > 1, shift = almond ? 0 : 0.12; round(b.timber, [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], () => 1, 0, L.by(18, 10, 0), [0, 0.5, 1], () => c);
    // Laid on the planks: the disc's own corners say where.
    const g = b.timber, n = (L.by(18, 10, 0) + 1) * 3, first = g.verts - n; for (let i = first; i < g.verts; i++) { const x = g.pos[i * 3]!, y = g.pos[i * 3 + 1]!, slim = almond ? 0.62 * Math.pow(Math.max(0, 1 - Math.abs(x) * 0.55), 0.6) : 0.62, p = at(t + (x * k + shift) * size * 0.05, v + y * k * slim * size * 0.26, e, off); g.pos[i * 3] = p[0]; g.pos[i * 3 + 1] = p[1]; g.pos[i * 3 + 2] = p[2]; const q = at(t, v, e, 1), z = at(t, v, e), m = norm(sub(q, z)); g.nrm[i * 3] = m[0]; g.nrm[i * 3 + 1] = m[1]; g.nrm[i * 3 + 2] = m[2]; }
    if (e < 0) { const last = (L.by(18, 10, 0)) * 2 * 6, s = g.idx.length - last; for (let i = s; i < g.idx.length; i += 3) { const q = g.idx[i + 1]!; g.idx[i + 1] = g.idx[i + 2]!; g.idx[i + 2] = q; } }
  }
}
/** Shields hung along the rail. */
function shields(b: Bag, L: Lod, o: Lines, at: On, n: number, from: number, to: number, r: number, paint: (i: number) => readonly [field: C, ring: C, mark: 'star' | 'half' | 'plain'], h: Hurt, out = 0.05): void {
  if (L.n === 2) n = Math.ceil(n / 3);
  for (const e of [1, -1]) for (let i = 0; i < n; i++) {
    if (h && lost(i + (e > 0 ? 0 : 31), h === 1 ? 0.3 : 0.65, 1)) continue;
    const t = mix(from, to, (i + 0.5) / n), p = at(t, 1, e, out), big = L.n === 2 ? r * 1.6 : r, [field, rim, mark] = paint(i), y = p[1] - r * 0.55;
    round(b.timber, [p[0], y, p[2]], [0, 0, 1], [0, 1, 0], norm([e, 0.10, 0]), () => big, 0.10, L.by(20, 10, 6), L.n === 2 ? [0, 1] : [0, 0.34, 0.8, 0.86, 1], (q, a) => (q > 0.83 ? rim : mark === 'star' ? (Math.cos(a * 8) > 0 && q > 0.3 ? rim : field) : mark === 'half' ? (Math.sin(a) > 0 && q > 0.3 ? rim : field) : field));
    if (L.n < 2) round(b.metal, [p[0] + e * 0.09, y + 0.01, p[2]], [0, 0, 1], [0, 1, 0], [e, 0.10, 0], () => 0.12, 0.07, L.by(9, 6, 0), [0, 0.6, 1], () => BRONZE);
  }
}
/** The tail of the ship: planks that rise from the stern post and open like a wing. */
function tail(b: Bag, L: Lod, root: V3, n: number, high: number, sweep: number, colors: readonly C[], skin: 'timber' | 'metal'): void {
  for (let i = 0; i < n; i++) {
    const k = n > 1 ? i / (n - 1) : 0, l = high * mix(1, 0.62, k), a = mix(0.05, 1.05, k) * sweep, x = (i - (n - 1) / 2) * 0.045, path = spline([[x, root[1] - 0.9, root[2] + 0.25], [x, root[1] + l * 0.3, root[2] - 0.35 - 0.25 * k], [x, root[1] + l * 0.72, root[2] - 0.35 + l * 0.18 * a], [x * 1.4, root[1] + l * 0.98 - 0.25 * k, root[2] - 0.1 + l * 0.62 * a], [x * 1.4, root[1] + l * 0.90 - 0.4 * k, root[2] + l * 0.98 * a]]);
    bow(b[skin], path, t => mix(0.42, 0.16, t) * (1 - 0.5 * Math.pow(t, 6)), t => mix(0.12, 0.06, t), L.by(8, 6, 4), L.by(12, 7, 3), t => (t > 0.86 ? GOLD : colors[i % colors.length]!));
  }
}
/** A cover of cloth over hoops, for the captain and the steersman. */
function canopy(b: Bag, L: Lod, o: Lines, y: number, z0: number, z1: number, half: number, high: number, a: C, c: C, h: Hurt): void {
  const n = L.by(9, 5, 2), arch = (u: number, z: number, r = 0): V3 => { const w = (u - 0.5) * 2, k = Math.pow(1 - Math.pow(Math.abs(w), 2.6), 0.5), wide = Math.min(half, room(o, z, y + 0.6) - 0.08); return [w * (wide + r), y + 0.85 + (high - 0.85 + r) * k, z]; }, sag = (t: number): number => -0.09 * Math.abs(Math.sin(t * Math.PI * 3));
  for (let i = 0; i < n; i++) { if (h && lost(i, h * 0.33, 6)) continue; const t0 = i / n, t1 = (i + 1) / n; surface(b.linen, L.by(16, 10, 5), L.by(3, 2, 1), (u, v) => { const t = mix(t0, t1, v), p = arch(u, mix(z0, z1, t), 0.03); return [p[0], p[1] + sag(t), p[2]]; }, { inside: [0, y, (z0 + z1) / 2], uvFn: (u, v) => [u * half * 3, mix(t0, t1, v) * (z1 - z0)], col: () => lit(i % 2 ? a : c, 1) }); }
  if (L.n === 2) return;
  for (let i = 0; i < 4; i++) { const z = mix(z0, z1, i / 3); let p = arch(0.0, z); pole(b.timber, [p[0], y, z], p, 0.05, 0.05, OAK, 5); for (let k = 1; k <= 10; k++) { const q = arch(k / 10, z); pole(b.timber, p, q, 0.045, 0.045, OAK, 4); p = q; } pole(b.timber, p, [p[0], y, z], 0.05, 0.05, OAK, 5); }
}
/** The two great oars she is steered with, lashed to the quarter. */
function helm(b: Bag, L: Lod, x: number, y: number, z: number, long: number, c: C, h: Hurt): void {
  for (const e of [1, -1]) {
    if (h === 2 && e < 0) continue;
    const top: V3 = [e * (x - 0.35), y + 1.0, z + 0.7], low: V3 = [e * (x + 0.25), -0.9, z - long * 0.42], dir = norm(sub(low, top)), a = lerp3(top, low, 0.58); pole(b.timber, top, low, 0.085, 0.07, PINE, L.by(8, 5, 4));
    surface(b.timber, L.by(8, 6, 4), L.by(6, 3, 1), (u, t) => { const w = u * TAU, r = 0.36 * Math.pow(Math.sin(Math.PI * mix(0.12, 0.72, t)), 0.6), p = lerp3(a, low, t * 1.06); return add(p, [Math.cos(w) * 0.05, 0, 0].map((q, i) => q + (i === 1 ? -dir[2] : i === 2 ? dir[1] : 0) * Math.sin(w) * r) as V3); }, { closedU: true, uvFn: (u, t) => [t * long * 0.5, u * 0.7], col: () => lit(c, 1) });
    if (L.n < 2) { pole(b.timber, add(top, [0, -0.1, 0]), [e * 0.45, y + 1.0, z + 1.0], 0.04, 0.035, OAK, 5); for (const k of [0.27, 0.31, 0.35]) { const p = lerp3(top, low, k); round(b.timber, p, [1, 0, 0], norm([0, -dir[2], dir[1]]), dir, () => 0.13, 0.03, 8, [0, 1], () => ROPE); } }
  }
}
/** A bronze ram: three blades one over the other on a heavy core, as those that were found on the sea floor, and the sheath up the stem. */
function ram(b: Bag, L: Lod, z0: number, z1: number, y: number, w: number, h: number, stem: (t: number) => V3): void {
  const g = b.metal, len = z1 - z0, green = hx('#5f8a72'), tone = (p: V3): C => blend(BRONZE, green, 0.55 * smooth(0.35, -0.2, p[1]) + 0.12);
  surface(g, L.by(14, 8, 6), L.by(8, 5, 2), (u, t) => { const a = u * TAU, x = Math.cos(a), n = Math.sin(a), q = 1 / Math.pow(Math.pow(Math.abs(x), 4) + Math.pow(Math.abs(n), 4), 1 / 4), k = t > 0.97 ? 0 : 1; return [x * q * mix(w, 0.13, Math.pow(t, 0.7)) * k, y + n * q * mix(h, h * 0.62, t) * k, z0 + len * Math.min(1, t / 0.97)]; }, { closedU: true, uvFn: (u, t) => [t * len, u * 3], col: (_u, _t, p) => lit(tone(p), 1) });
  for (const k of L.n === 2 ? [0] : [-1, 0, 1]) for (const e of [1, -1]) { // the blades
    const yy = y + k * h * 0.52, edge = (t: number): number => mix(w * 1.25, 0.46, Math.pow(t, 0.8)) * (1 - 0.15 * Math.pow(t, 8));
    for (const s of [1, -1]) surface(g, 2, L.by(8, 4, 2), (u, t) => [e * edge(t) * u, yy + s * 0.075 * (1 - 0.72 * u), z0 + 0.15 + (len - 0.15) * t], { inside: [0, yy - s * 9, z0], uvFn: (u, t) => [t * len, u * 0.5], col: (_u, _t, p) => lit(tone(p), 1.05) });
    surface(g, 1, 1, (u, v) => [e * edge(1) * u, yy + (v - 0.5) * 0.15 * (1 - 0.72 * u), z1], { inside: [0, yy, z0], col: () => lit(BRONZE, 1.15) });
  }
  bow(g, stem, t => mix(0.52, 0.30, t), t => mix(0.46, 0.24, t), L.by(10, 6, 4), L.by(12, 7, 3), t => blend(green, BRONZE, 0.3 + t * 2)); // the sheath of the stem
  if (L.n === 0) for (const e of [1, -1]) for (let i = 0; i < 5; i++) round(g, [e * (mix(w, 0.13, Math.pow(i * 0.09, 0.7)) + 0.01), y + h * 0.26, z0 + 0.2 + i * 0.12 * len], [0, 0, 1], [0, 1, 0], [e, 0, 0], () => 0.045, 0.03, 6, [0, 1], () => GOLD);
}
/** What lies about on every deck: spare oars, jars, an anchor on each bow, cleats along the rail. */
function gear(b: Bag, L: Lod, o: Lines, at: On, jars: readonly (readonly [number, number])[], anchor: number, spare: V3): void {
  if (L.n === 2) return; const y = o.deck;
  for (const [x0, z] of jars) { const x = Math.sign(x0) * Math.min(Math.abs(x0), room(o, z, y + 0.1) - 0.22); for (let i = 0; i < 3; i++) { const cx = x + (i - 1) * 0.02, cz = z + i * 0.36; surface(b.timber, L.by(9, 6, 0), L.by(7, 4, 0), (u, v) => { const r = [0.05, 0.13, 0.17, 0.165, 0.10, 0.055, 0.06, 0.08][Math.round(v * 7)] ?? 0.1, a = u * TAU; return [cx + Math.cos(a) * r, y + 0.78 * v, cz + Math.sin(a) * r]; }, { closedU: true, uvFn: (u, v) => [u, v], col: () => lit(hx('#b9683f'), 0.9 + 0.1 * (i % 2)) }); } }
  for (const e of [1, -1]) { // anchors of wood with an iron stock
    const t = share(o, anchor), p = at(t, 0.88, e, 0.16); pole(b.timber, [p[0], p[1] + 0.35, p[2] - 0.1], [p[0], p[1] - 1.0, p[2] + 0.15], 0.07, 0.06, OAK, 5); for (const s of [1, -1]) pole(b.metal, [p[0], p[1] - 0.98, p[2] + 0.15], [p[0] + e * 0.05, p[1] - 0.55, p[2] + 0.15 + s * 0.48], 0.06, 0.02, IRON, 5); block(b.metal, 0.10, 0.12, 0.85, translate(p[0], p[1] + 0.22, p[2]), IRON); pole(b.timber, [p[0], p[1] + 0.35, p[2] - 0.1], add(at(t, 1, e, -0.1), [0, 0.1, -0.5]), 0.03, 0.03, ROPE, 4);
  }
  for (let i = 0; i < 5; i++) pole(b.timber, [spare[0] + (i % 3) * 0.13, y + 0.07 + 0.11 * Math.floor(i / 3), spare[2]], [spare[0] + (i % 3) * 0.13, y + 0.07 + 0.11 * Math.floor(i / 3), spare[2] + 4.2], 0.05, 0.05, PINE, 5);
}
/** Posts on the inside of the bulwark. */
function ribs(b: Bag, L: Lod, o: Lines, at: On, n: number, from: number, to: number, c: C): void { if (L.n < 2) for (const e of [1, -1]) for (let i = 0; i < L.by(n, Math.ceil(n / 2), 0); i++) { const t = mix(from, to, i / (L.by(n, Math.ceil(n / 2), 1) - 1)), p = at(t, 0.985, e, -0.12), z = p[2], foot = e * Math.max(0, room(o, z, o.deck) - 0.05); pole(b.timber, [foot, o.deck - 0.05, z], [Math.sign(p[0]) === e ? p[0] : 0, p[1], z], 0.075, 0.065, c, 4); } }

/** Burnt wood, holes in the sides and in the deck. */
function hurts(b: Bag, L: Lod, h: Hurt, at: On, wood: C, marks: Parameters<typeof burn>[1], holes: readonly (readonly [e: 1 | -1, t: number, v: number, rt: number, rv: number])[], pits: readonly (readonly [x: number, y: number, z: number, rx: number, rz: number])[]): void {
  if (!h) return; for (const g of Object.values(b)) burn(g, marks);
  const from = b.timber.verts; holes.forEach(([e, t, v, rt, rv], i) => wound(b.timber, L, at, e, t, v, rt, rv, wood, 3 + i * 3)); pits.forEach(([x, y, z, rx, rz], i) => pit(b.timber, L, x, y, z, rx, rz, wood, 2 + i * 4)); mapped(b.timber, from);
}
const worn = (id: ShipId, h: Hurt): Lines => { const o = LINES[id]; return h ? { ...o, rail: bitten(o.rail, h === 1 ? [[0.5, 0.07, 0.5]] : [[0.5, 0.09, 0.62], [0.33, 0.06, 0.45], [0.8, 0.05, 0.55]]) } : o; };

// ---------- Aquilar: the Span Galley ----------
function span(L: Lod, h: Hurt): Ship {
  const b = bag(), o = worn('span_galley', h), at = shell(b, L, o, [{ to: 0.24, color: PITCH }, { to: 0.60, color: OAK }, { to: 0.86, color: BLUE }, { to: 1, color: WHITE }], { inside: hx('#b3573c'), cap: RED, deck: PLANKS, transom: true }), y = o.deck;
  wale(b, L, o, at, () => 0.245, 0.12, 0.16, blend(OAK, PITCH, 0.4)); wale(b, L, o, at, () => 0.61, 0.11, 0.14, WHITE); wale(b, L, o, at, () => 0.86, 0.10, 0.12, RED);
  oarbox(b, L, 'span_galley', at, blend(OAK, PINE, 0.2), RED); eyes(b, L, at, 0.925, 0.60, 1, hx('#3f78c4')); ribs(b, L, o, at, 15, 0.08, 0.93, OAK);
  shields(b, L, o, at, 13, 0.24, 0.74, 0.43, i => (i % 2 ? [WHITE, BLUE, 'half'] : [BLUE, WHITE, 'star']), h);
  hurts(b, L, h, at, OAK, h === 1 ? [[1.2, y, -5.4, 3.0, 0.8], [3.2, 1.8, 0.6, 2.6, 0.75], [-3.0, 2.0, 4, 1.9, 0.6]] : [[0.6, y, -5.6, 4.0, 0.92], [0, y, 2.2, 4.4, 0.86], [3.2, 1.8, 1, 4.2, 0.85], [-3.2, 1.8, -2, 3.6, 0.85]],
    h === 1 ? [[1, 0.52, 0.80, 0.06, 0.16], [-1, 0.46, 0.34, 0.04, 0.12]] : [[1, 0.52, 0.80, 0.09, 0.18], [-1, 0.47, 0.80, 0.08, 0.16], [1, 0.82, 0.5, 0.05, 0.2], [-1, 0.30, 0.34, 0.05, 0.14]], h === 1 ? [[-0.9, y, -5.6, 1.15, 1.0]] : [[0.4, y, 1.9, 1.7, 1.5], [-0.7, y, -5.5, 1.4, 1.2]]);
  const stem = spline([[0, 0.15, 10.55], [0, 1.4, 10.95], [0, 2.7, 11.35], [0, 3.5, 11.45]]); ram(b, L, 10.2, 12.4, 0.12, 0.42, 0.52, stem);
  bow(b.timber, spline([[0, 0.9, -10.6], [0, 2.4, -11.25], [0, 4.2, -12.1], [0, 5.6, -12.2]]), () => 0.42, () => 0.30, L.by(8, 6, 4), L.by(8, 5, 3), () => OAK); tail(b, L, [0, 4.6, -11.95], L.by(5, 4, 2), 3.1, 1, [RED, WHITE, BLUE], 'timber');
  canopy(b, L, o, y, -10.4, -7.5, 1.75, 2.45, RED, WHITE, h); helm(b, L, 2.55, 2.5, -8.8, 5.6, BLUE, h); gear(b, L, o, at, [[1.55, -6.6]], 9.0, [-2.25, y, -1.6]);
  // The post at the bow that the bridge hangs from, and the step it turns on.
  const [hy, hz] = SHIPS.span_galley.hinge!, post = hz - 0.55; pole(b.timber, [0, y, post], [0, 9.2, post], 0.25, 0.19, OAK, L.by(12, 7, 5)); if (L.n < 2) for (const q of [0.12, 0.35, 0.62, 0.88]) pole(b.metal, [0, mix(y, 9.2, q), post], [0, mix(y, 9.2, q) + 0.12, post], 0.27 - 0.06 * q, 0.27 - 0.06 * q, IRON, 10);
  block(b.timber, 0.55, 0.5, 0.55, translate(0, 9.25, post), RED); round(b.metal, [0, 9.5, post], [1, 0, 0], [0, 0, 1], [0, 1, 0], () => 0.22, 0.34, L.by(10, 6, 4), [0, 0.4, 0.8, 1], () => GOLD);
  for (const e of [1, -1]) { block(b.timber, 0.16, hy - y, 1.5, translate(e * 1.12, (hy + y) / 2, hz + 0.45), OAK); if (L.n < 2) { pole(b.timber, [e * 0.9, y, post - 1.3], [e * 0.14, y + 2.6, post], 0.08, 0.07, OAK, 6); pole(b.timber, [e * 1.0, y, hz + 1.1], [e * 1.0, hy, hz - 0.2], 0.07, 0.07, OAK, 5); } }
  block(b.timber, 2.4, 0.16, 1.5, translate(0, hy - 0.16, hz + 0.45), PINE); if (L.n < 2) { pole(b.timber, [0.33, 9.1, post], [0.42, 3.4, hz - 0.62], 0.035, 0.035, ROPE, 5); pole(b.timber, [-0.5, y + 0.75, post - 0.55], [0.5, y + 0.75, post - 0.55], 0.14, 0.14, PINE, 8); }
  return { hull: b, bridge: corvus(L, hy, hz, h) };
}
/** The boarding bridge, lying level from its hinge: planks on two beams, a parapet, and the iron beak that bites the other deck. */
function corvus(L: Lod, y: number, z: number, h: Hurt): Bag {
  const b = bag(), LEN = 7.4, W = 1.75, n = L.by(22, 9, 1);
  for (let i = 0; i < n; i++) if (h < 2 || L.n === 2 || i % 7 !== 4) block(b.deck, W, 0.09, LEN / n - (L.n ? 0 : 0.035), translate(0, y + 0.02, z + LEN * (i + 0.5) / n), lit(PLANKS, 0.88 + 0.12 * ((i * 5) % 4) / 3));
  for (const e of [1, -1]) {
    block(b.timber, 0.16, 0.16, LEN, translate(e * 0.6, y - 0.10, z + LEN / 2), OAK); const long = h === 2 && e > 0 ? LEN * 0.45 : LEN;
    block(b.plank, 0.07, 0.62, long, translate(e * W / 2, y + 0.34, z + long / 2), BLUE); block(b.timber, 0.15, 0.10, long + 0.05, translate(e * W / 2, y + 0.68, z + long / 2), RED); if (L.n < 2) for (let i = 0; i < 6; i++) if (LEN * i / 5.2 < long) block(b.timber, 0.12, 0.66, 0.10, translate(e * (W / 2 + 0.05), y + 0.33, z + 0.15 + LEN * i / 5.2), WHITE);
  }
  block(b.metal, W + 0.2, 0.2, 0.28, translate(0, y, z + LEN), IRON); pole(b.metal, [0, y - 0.02, z + LEN - 0.35], [0, y - 1.75, z + LEN - 0.12], 0.23, 0.015, IRON, L.by(8, 6, 4)); if (L.n < 2) { round(b.metal, [0, y + 0.07, z + LEN - 0.35], [1, 0, 0], [0, 0, 1], [0, 1, 0], () => 0.30, 0.10, 10, [0, 0.6, 1], () => IRON); round(b.metal, [0, y + 0.78, z + LEN - 0.35], [0, 0, 1], [0, 1, 0], [1, 0, 0], () => 0.14, 0.05, 8, [0, 1], () => IRON); pole(b.metal, [0, y + 0.07, z + LEN - 0.35], [0, y + 0.75, z + LEN - 0.35], 0.05, 0.05, IRON, 5); }
  return b;
}

// ---------- Almadena: the Sunbeak ----------
function sunbeak(L: Lod, h: Hurt): Ship {
  const b = bag(), o = worn('sunbeak', h), at = shell(b, L, o, [{ to: 0.22, color: PITCH }, { to: 0.54, color: blend(OAK, WHITE, 0.25) }, { to: 0.87, color: WHITE }, { to: 1, color: YELLOW }], { inside: hx('#b98d55'), cap: hx('#8a5a2c'), deck: hx('#dcc295'), transom: true }), y = o.deck;
  wale(b, L, o, at, () => 0.225, 0.13, 0.18, blend(OAK, PITCH, 0.4)); wale(b, L, o, at, () => 0.545, 0.12, 0.15, YELLOW); wale(b, L, o, at, () => 0.87, 0.11, 0.13, hx('#8a5a2c'));
  oarbox(b, L, 'sunbeak', at, WHITE, YELLOW); eyes(b, L, at, 0.93, 0.62, 1.15, hx('#c9871a')); ribs(b, L, o, at, 18, 0.07, 0.94, OAK);
  shields(b, L, o, at, 16, 0.22, 0.80, 0.46, i => (i % 2 ? [WHITE, YELLOW, 'star'] : [YELLOW, WHITE, 'plain']), h);
  // Plates of bronze over the bow, where she strikes.
  if (L.n < 2) for (const e of [1, -1]) for (const [r, v0, v1] of [[0, 0.24, 0.40], [1, 0.38, 0.54]] as const) for (let i = 0; i < L.by(7, 4, 0); i++) { const n = L.by(7, 4, 1), a = 0.80 + 0.185 * (i + r * 0.4) / (n + 0.4), z = a + 0.185 / (n + 0.4) * 1.04; surface(b.metal, 2, 2, (u, v) => at(mix(a, z, u), mix(v0, v1, v), e, 0.03 + 0.04 * (1 - v) + 0.02 * u), { inside: [0, 1.4, 0], uvFn: (u, v) => [u + i * 0.37, v * 0.8 + r * 0.3], col: (_u, v) => lit(BRONZE, 0.80 + 0.2 * v) }); }
  hurts(b, L, h, at, OAK, h === 1 ? [[1.4, y, 3.6, 3.2, 0.8], [3.5, 2.2, 0, 2.8, 0.7], [-3.5, 2.4, -5, 2.4, 0.6]] : [[0.4, y, 3.4, 4.8, 0.92], [0, y, -4.4, 4.2, 0.88], [3.5, 2, 0.5, 4.8, 0.85], [-3.5, 2, -4, 4.4, 0.85]],
    h === 1 ? [[1, 0.50, 0.80, 0.055, 0.15], [-1, 0.44, 0.34, 0.035, 0.12]] : [[1, 0.50, 0.80, 0.08, 0.18], [-1, 0.46, 0.80, 0.07, 0.16], [1, 0.27, 0.34, 0.045, 0.14], [-1, 0.70, 0.36, 0.045, 0.14]], h === 1 ? [[0.9, y, 4.4, 1.3, 1.2]] : [[0.3, y, 5.0, 1.7, 1.8], [-0.4, y, -3.6, 1.8, 1.6]]);
  beak(b, L); bow(b.timber, spline([[0, 1.0, -13.2], [0, 2.9, -14.0], [0, 4.9, -14.9], [0, 6.4, -15.0]]), () => 0.46, () => 0.34, L.by(8, 6, 4), L.by(8, 5, 3), () => WHITE); tail(b, L, [0, 5.4, -14.8], L.by(7, 5, 3), 3.7, 1, [GOLD, YELLOW], 'metal');
  for (const e of [1, -1]) sun(b, L, [e * 0.36, 5.2, -14.7], [e, 0, 0], 0.62);
  canopy(b, L, o, y, -12.6, -8.6, 1.95, 2.55, YELLOW, WHITE, h); helm(b, L, 2.7, 3.2, -10.9, 6.6, YELLOW, h); gear(b, L, o, at, [[1.7, -7.9], [-2.0, -8.0]], 9.8, [-2.35, y, -1.2]);
  return { hull: b, bridge: bag() };
}
/** The sun of Almadena in gilded bronze. */
function sun(b: Bag, L: Lod, c: V3, n: V3, r: number): void {
  const x: V3 = [0, 0, 1], y: V3 = [0, 1, 0]; round(b.metal, c, x, y, n, a => r * (L.n === 2 ? 0.9 : 0.62 + 0.38 * Math.pow(Math.abs(Math.cos(a * 6)), 1.6)), 0.10, L.by(72, 24, 8), [0, 0.5, 1], () => GOLD); if (L.n < 2) round(b.metal, add(c, mul(n, 0.08)), x, y, n, () => r * 0.46, 0.13, L.by(16, 10, 0), [0, 0.35, 0.7, 0.9, 1], q => (q > 0.85 ? BRONZE : GOLD));
}
/** The beak: a long blade of bronze at the waterline, ridged above, with a wing on each side; over it the stem with the sun. */
function beak(b: Bag, L: Lod): void {
  const g = b.metal, line = spline([[0, 0.45, 10.0], [0, 0.62, 12.4], [0, 0.62, 14.7], [0, 0.42, 16.3], [0, 0.05, 17.4]]), wide = (t: number): number => 1.0 * Math.pow(1 - t, 0.9) + 0.006, tall = (t: number): number => 0.95 * Math.pow(1 - t, 0.75) + 0.006, green = hx('#5f8a72'), tone = (p: V3): C => blend(BRONZE, green, 0.55 * smooth(0.3, -0.25, p[1]) + 0.08);
  surface(g, L.by(20, 12, 6), L.by(18, 9, 3), (u, t) => { const a = u * TAU, c = Math.cos(a), n = Math.sin(a), k = 1 / Math.pow(Math.pow(Math.abs(c), 1.3) + Math.pow(Math.abs(n), 1.3), 1 / 1.3), q = line(t); return [c * k * wide(t), q[1] + n * k * tall(t) * (n > 0 ? 1 : 0.8), q[2]]; }, { closedU: true, uvFn: (u, t) => [t * 7.4, u * 4], col: (_u, _t, p) => lit(tone(p), 1) });
  for (const e of [1, -1]) for (const y0 of L.n === 2 ? [0.55] : [0.25, 0.85]) for (const s of [1, -1]) surface(g, 2, L.by(9, 5, 2), (u, t) => { const z = mix(10.6, 15.6, t), q = clamp((z - 10) / 7.4), w = wide(q) * 0.72 + 0.62 * Math.pow(Math.sin(Math.PI * Math.pow(t, 1.5)), 0.8) * u; return [e * w, y0 + s * 0.07 * (1 - u), z + 0.7 * u]; }, { inside: [0, y0 - s * 9, 13], uvFn: (u, t) => [t * 5, u], col: (_u, _t, p) => lit(tone(p), 1.08) });
  if (L.n < 2) for (const z of [10.5, 11.3, 12.1]) { const t = (z - 10) / 7.4; surface(g, L.by(20, 12, 6), 1, (u, v) => { const a = u * TAU, c = Math.cos(a), n = Math.sin(a), k = 1.08 / Math.pow(Math.pow(Math.abs(c), 1.3) + Math.pow(Math.abs(n), 1.3), 1 / 1.3); return [c * k * wide(t), line(t)[1] + n * k * tall(t) * (n > 0 ? 1 : 0.8), z + 0.16 * v]; }, { closedU: true, uvFn: (u, v) => [u * 4, v * 0.2], col: () => lit(GOLD, 1) }); }
  bow(g, spline([[0, 0.4, 11.3], [0, 2.3, 11.9], [0, 4.3, 12.45], [0, 6.0, 12.25], [0, 6.9, 11.35], [0, 6.75, 10.7]]), t => mix(0.62, 0.20, t), t => mix(0.52, 0.16, t), L.by(10, 6, 4), L.by(16, 9, 4), t => blend(BRONZE, GOLD, t)); for (const e of [1, -1]) sun(b, L, [e * 0.22, 4.7, 12.4], [e, 0, 0], 0.95);
}

// ---------- Morivik: the Fin Boat ----------
function fin(L: Lod, h: Hurt): Ship {
  const b = bag(), o = worn('fin_boat', h), at = shell(b, L, o, [{ to: 0.62, color: CEDAR, rows: L.by(6, 4, 2) }, { to: 0.87, color: FIR, rows: L.by(2, 1, 1) }, { to: 1, color: hx('#d9a02c') }], { inside: CEDAR, cap: CEDAR, deck: hx('#b98752'), lap: L.n === 2 ? 0 : 0.06 });
  // Frames across her, the benches, and a gangway down the middle that the marines stand on.
  if (L.n < 2) for (let i = 0; i < L.by(11, 6, 0); i++) { const t = mix(0.10, 0.90, i / (L.by(11, 6, 2) - 1)); for (const e of [1, -1]) { let p = at(t, 0.05, e, -0.10); for (const v of [0.3, 0.6, 0.97]) { const q = at(t, v, e, -0.10); pole(b.timber, p, q, 0.05, 0.05, blend(CEDAR, OAK, 0.6), 4); p = q; } } }
  for (const z of L.n === 2 ? [] : TIERS.fin_boat[0]!.z) { const x = o.beam(share(o, z)) * 0.93; if (h && lost(Math.round(z * 3), h * 0.22, 3)) continue; block(b.deck, 2 * x, 0.07, 0.30, translate(0, BENCH.y - 0.04, z + 0.6), PINE); }
  for (const x of L.n === 2 ? [0] : [-0.375, -0.125, 0.125, 0.375]) block(b.deck, L.n === 2 ? 1 : 0.235, 0.05, 9.6, translate(x, o.deck - 0.025, 0.1), lit(PLANKS, x > 0 ? 0.95 : 0.85));
  hurts(b, L, h, at, CEDAR, h === 1 ? [[0.9, 0.5, -1.6, 2.2, 0.75], [1.6, 1.0, 1.2, 1.7, 0.7]] : [[1.6, 0.9, 0.6, 2.8, 0.85], [-1.6, 0.9, -1.6, 2.4, 0.85], [0, 1.4, -5.8, 1.9, 0.85]], h === 1 ? [[1, 0.56, 0.62, 0.065, 0.24], [-1, 0.54, 0.62, 0.05, 0.2]] : [[1, 0.56, 0.62, 0.10, 0.34], [-1, 0.50, 0.62, 0.085, 0.3]], []);
  // Both ends rise and curl: a fish's head before, its tail behind.
  const curl = (s: 1 | -1, top: number): ((t: number) => V3) => spline([[0, -0.2, s * 6.0], [0, 1.1, s * 6.8], [0, 2.5, s * 7.45], [0, top * 0.80, s * 7.9], [0, top * 0.98, s * 7.7], [0, top + 0.12, s * 7.05], [0, top - 0.22, s * 6.6], [0, top - 0.5, s * 6.9], [0, top - 0.38, s * 7.2]]);
  for (const [s, top] of [[1, 5.1], [-1, 4.3]] as const) { const f = curl(s, top), end = h === 2 && s < 0 ? 0.40 : 1; bow(b.timber, t => f(t * end), t => mix(0.44, 0.13, t), t => mix(0.24, 0.10, t), L.by(8, 6, 4), L.by(26, 13, 5), t => (t > 0.72 ? GOLD : Math.floor(t * 26) % 4 === 0 && t > 0.3 ? hx('#d9a02c') : t > 0.45 ? FIR : CEDAR)); }
  // The fin on the bow, and one astern.
  for (const e of [1, -1]) surface(b.timber, L.by(10, 6, 3), L.by(3, 2, 1), (u, v) => { const q = curl(1, 5.1)(mix(0.24, 0.56, u)); return add(q, [e * 0.05 * (1 - v), -0.3 * v, -0.15 - v * 1.35 * Math.sin(Math.PI * Math.min(1, u * 0.78 + 0.06))]); }, { inside: [-e * 20, 4, 6], uvFn: (u, v) => [u * 2, v], col: (u, v) => lit(v > 0.72 ? GOLD : Math.sin(u * 22) > 0.55 ? hx('#d9a02c') : FIR, 1) });
  eyes(b, L, at, 0.915, 0.70, 0.55, GOLD);
  shields(b, L, o, at, 9, 0.17, 0.83, 0.42, i => (i % 2 ? [hx('#d9a02c'), FIR, 'half'] : [FIR, hx('#e9d9a8'), 'star']), h, 0.09);
  // The steering oar on the right quarter, and what they have with them.
  const top: V3 = [1.05, 2.2, -5.3], low: V3 = [1.75, -0.8, -6.6]; pole(b.timber, top, low, 0.06, 0.05, PINE, L.by(7, 5, 4)); block(b.timber, 0.07, 1.35, 0.46, chain(rotX(0.40), rotZ(0.20), translate(1.62, -0.2, -6.35)), FIR); if (L.n < 2) { pole(b.timber, top, [0.35, 2.05, -5.0], 0.035, 0.03, OAK, 5); block(b.timber, 0.62, 0.40, 0.42, chain(rotY(0.2), translate(-0.05, 0.98, 4.6)), CEDAR); block(b.metal, 0.66, 0.05, 0.46, chain(rotY(0.2), translate(-0.05, 1.19, 4.6)), IRON); }
  return { hull: b, bridge: bag() };
}

export interface Ship { readonly hull: Bag; /** The boarding bridge, which moves; empty on ships without one. */ readonly bridge: Bag }
/** A warship at a level of detail, 0 close by to 2 far off, and as hurt as she is. */
export function buildGalley(id: ShipId, level: 0 | 1 | 2, wear: Wear = 'whole'): Ship { const L = lod(level), h: Hurt = wear === 'wrecked' ? 2 : wear === 'damaged' ? 1 : 0; return id === 'span_galley' ? span(L, h) : id === 'sunbeak' ? sunbeak(L, h) : fin(L, h); }
/** One oar lying along +x: it turns about the origin, its handle inboard, its blade out at `long` metres. `far`: a flat one. */
export function buildOar(long: number, blade: C, far: boolean): Bag {
  const b = bag(), g = b.timber, wide = 0.13;
  if (far) { for (const s of [1, -1]) surface(g, 1, 2, (u, t) => [mix(0, long, t), 0, (u - 0.5) * (t > 0.7 ? 0.42 : 0.13)], { inside: [long / 2, -s * 9, 0], uvFn: (u, t) => [t * long, u * 0.2], col: (_u, t) => lit(t > 0.6 ? blade : PINE, 1) }); return b; }
  pole(g, [-1.1, 0.0, 0], [long * 0.72, 0, 0], 0.05, 0.042, PINE, 6);
  surface(g, 8, 6, (u, t) => { const a = u * TAU, s = smooth(0, 0.4, t), end = t > 0.99 ? 0.6 : 1; return [mix(long * 0.70, long, t), Math.sin(a) * mix(0.045, 0.018, s), Math.cos(a) * mix(0.045, wide, s) * end]; }, { closedU: true, uvFn: (u, t) => [t * 1.4, u * 0.4], col: (_u, t) => lit(t > 0.3 && t < 0.36 ? WHITE : t > 0.3 ? blade : PINE, 1) });
  return b;
}
/** What is left of one that broke. */
export function buildStub(long: number): Bag { const b = bag(); pole(b.timber, [-1.1, 0, 0], [long * 0.42, 0, 0], 0.05, 0.045, PINE, 6); for (let i = 0; i < 3; i++) pole(b.timber, [long * 0.41, 0, 0], [long * 0.41 + 0.25 + 0.1 * i, 0.03 * (i - 1), 0.04 * (i - 1)], 0.03, 0.004, lit(PINE, 1.1), 3); return b; }
/** The color of a navy's oar blades. */
export const BLADES: Readonly<Record<ShipId, C>> = { span_galley: RED, sunbeak: SUN, fin_boat: hx('#d9a02c') };
export { CHAR };
