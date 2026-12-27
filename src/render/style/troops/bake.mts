// Offline baker for the troop figures (North Star troops, #201). Owned by the Art agent.
//   npx tsx src/render/style/troops/bake.mts [figure ...]
// Builds every figure, bakes color, gloss and ambient shading into its vertices, makes three levels
// of detail with meshoptimizer (a mesh simplifier), and writes assets/troops/troop-<figure>.bin (see format.ts).
// With figures named it bakes only those, into /tmp. With --tail before the names it leaves the baked figure as it is
// and only hangs a new tail on its horse: for the Legate, whose file does not come out of today's sources unchanged.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { decode, encode, FOOT_TRIS, RIDER_TRIS } from './format';
import type { LodMesh } from './format';
import { painter } from './paint';
import { buildFigure, buildTail, FIGURES, troop } from './roster';
import type { FigureId } from './roster';
import { B, rigOf, weigh } from './rig';
import type { Weights } from './rig';
import type { Fig, Part } from './fig';

/** Almadena's white cloth and shields. Shaded like the other colors they turn grey far off, so they keep more of their light there. */
const WHITE = new Set(['tunic', 'skirt', 'linen', 'cloak', 'cloth', 'trim', 'shieldBack', 'shieldSun', 'shieldPalm', 'shieldBuckler', 'shieldRound', 'bard']);
await MeshoptSimplifier.ready;
const tailOnly = process.argv[2] === '--tail', only = process.argv.slice(tailOnly ? 3 : 2), dir = only.length ? '/tmp' : 'assets/troops', all = {} as Record<string, LodMesh[]>;
const CELL = 0.022;

/** Ambient shading: how open to the sky each vertex is, by marching rays through a voxel copy of the figure. */
function occlusion(pos: Float32Array, nrm: Float32Array, idx: Uint32Array): Float32Array {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k]!, pos[i]!); hi[k] = Math.max(hi[k]!, pos[i]!); }
  const n = [0, 1, 2].map(k => Math.ceil((hi[k]! - lo[k]!) / CELL) + 3), g = new Uint8Array(n[0]! * n[1]! * n[2]!);
  const cell = (x: number, y: number, z: number): number => { const i = Math.floor((x - lo[0]!) / CELL) + 1, j = Math.floor((y - lo[1]!) / CELL) + 1, k = Math.floor((z - lo[2]!) / CELL) + 1; return i < 0 || j < 0 || k < 0 || i >= n[0]! || j >= n[1]! || k >= n[2]! ? -1 : (k * n[1]! + j) * n[0]! + i; };
  for (let t = 0; t < idx.length; t += 3) { // sample every triangle densely enough to fill its cells
    const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3, L = Math.max(Math.hypot(pos[b]! - pos[a]!, pos[b + 1]! - pos[a + 1]!, pos[b + 2]! - pos[a + 2]!), Math.hypot(pos[c]! - pos[a]!, pos[c + 1]! - pos[a + 1]!, pos[c + 2]! - pos[a + 2]!)), m = Math.max(1, Math.ceil(L / CELL * 1.5));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m, w = 1 - u - v, q = cell(pos[a]! * w + pos[b]! * u + pos[c]! * v, pos[a + 1]! * w + pos[b + 1]! * u + pos[c + 1]! * v, pos[a + 2]! * w + pos[b + 2]! * u + pos[c + 2]! * v); if (q >= 0) g[q] = 1; }
  }
  const dirs: number[][] = []; for (let i = 0; i < 40; i++) { const y = 1 - (2 * i + 1) / 40, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const out = new Float32Array(pos.length / 3);
  for (let v = 0; v < out.length; v++) {
    const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!, nx = nrm[v * 3]!, ny = nrm[v * 3 + 1]!, nz = nrm[v * 3 + 2]!;
    let open = 0, tot = 0;
    for (const d of dirs) {
      const c = d[0]! * nx + d[1]! * ny + d[2]! * nz; if (c < 0.12) continue;
      const w = c * (0.55 + 0.45 * Math.max(0, d[1]!)); tot += w; let hit = 0;
      for (let s = 2.2; s < 17; s += 1) { const px = x + nx * CELL * 0.8 + d[0]! * s * CELL, py = y + ny * CELL * 0.8 + d[1]! * s * CELL; if (py < 0) { hit = 0.7; break; } const q = cell(px, py, z + nz * CELL * 0.8 + d[2]! * s * CELL); if (q >= 0 && g[q]) { hit = 1 - s / 22; break; } }
      open += w * (1 - hit);
    }
    out[v] = tot ? open / tot : 1;
  }
  return out;
}

/**
 * The horse's tail (#359). A figure is simplified with a stand-in for it, always the same one, and then the stand-in goes out and the
 * real tail comes in, built for this level and simplified no more. So a change of the tail leaves every other point of horse and man where it was.
 */
function hang(id: FigureId, lod: number, paint: ReturnType<typeof painter>, m: LodMesh, old: readonly boolean[]): LodMesh {
  const map = new Int32Array(old.length).fill(-1); let n = 0; old.forEach((x, i) => { if (!x) map[i] = n++; });
  const idx: number[] = []; for (let t = 0; t < m.idx.length; t += 3) { const [a, b, c] = [m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!]; if (old[a] !== old[b] || old[a] !== old[c]) throw new Error(`${id}: the tail has grown onto the horse`); if (!old[a]) idx.push(map[a]!, map[b]!, map[c]!); }
  const all = measure(id, [buildFigure(id, 0.62, lod), buildTail(id, lod)], 'hTail'), from = all.part.indexOf('hHair'), col = tint(id, lod, paint, all.src, all.pos, all.ao);
  for (const i of all.idx) if (i >= from) idx.push(i - from + n);
  const keep = (x: Float32Array | Uint8Array, k: number): number[] => old.flatMap((o, i) => (o ? [] : [...x.subarray(i * k, i * k + k)])), w = all.W.slice(from).map(packed);
  return { pos: Float32Array.from([...keep(m.pos, 3), ...all.pos.subarray(from * 3)]), nrm: Float32Array.from([...keep(m.nrm, 3), ...all.nrm.subarray(from * 3)]), col: Float32Array.from([...keep(m.col, 4), ...col.subarray(from * 4)]),
    bone: Uint8Array.from([...keep(m.bone, 4), ...w.flatMap(x => x.bone)]), wgt: Uint8Array.from([...keep(m.wgt, 4), ...w.flatMap(x => x.wgt)]), idx: Uint16Array.from(idx) };
}
/** Which points of a baked rider are his horse's tail: the pieces with a point that a tail bone moves. */
function tailOf(m: LodMesh): boolean[] {
  const n = m.pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), top = (x: number): number => { while (up[x] !== x) x = up[x] = up[up[x]!]!; return x; }, at = new Map<string, number>(), tails = new Set<number>();
  for (let i = 0; i < n; i++) { const k = m.pos.subarray(i * 3, i * 3 + 3).join(), j = at.get(k); if (j === undefined) at.set(k, i); else up[top(i)] = top(j); }
  for (let t = 0; t < m.idx.length; t += 3) for (const j of [1, 2]) up[top(m.idx[t]!)] = top(m.idx[t + j]!);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) if (m.wgt[i * 4 + j] && (m.bone[i * 4 + j] === B.tail1 || m.bone[i * 4 + j] === B.tail2)) tails.add(top(i));
  return Array.from({ length: n }, (_, i) => tails.has(top(i)));
}
/** The figure as it is in assets/, with a new tail. */
function retail(id: FigureId): LodMesh[] {
  const f = readFileSync(`assets/troops/troop-${id}.bin`), paint = painter(id); return decode(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer)[id]!.map((m, lod) => hang(id, lod, paint, m, tailOf(m)));
}
/** Bones and weights of a point as bytes that sum to 255. */
function packed(W: Weights): { bone: number[]; wgt: number[] } {
  const w = [...W].sort((a, b) => b[1] - a[1]), bone = [0, 0, 0, 0], wgt = [0, 0, 0, 0]; let left = 255;
  w.forEach(([b, x], j) => { const q = j === w.length - 1 ? left : Math.round(x * 255); left -= q; bone[j] = b; wgt[j] = q; }); return { bone, wgt };
}
/** Color, light and gloss of every point. */
function tint(id: FigureId, lod: number, paint: ReturnType<typeof painter>, src: ReturnType<typeof model>['src'], pos: Float32Array, ao: Float32Array): Float32Array {
  const white = troop(id).faction === 'southland';
  const col = new Float32Array(src.length * 4), blur = [0.012, 0.045, 0.13][lod]!;
  src.forEach((s, i) => { const c = paint.color(s.slot, s.u, s.v, blur), k = [0.32, 0.46, 0.66][lod]! + [0.78, 0.68, 0.56][lod]! * Math.pow(ao[i]!, 0.9), // softer and lighter far off, where shading only muddies the faction color
      mud = pos[i * 3 + 1]! < 0.22 ? 0.75 + 0.25 * (pos[i * 3 + 1]! / 0.22) : 1; for (let j = 0; j < 3; j++) { const m = s.c[j]! * k * mud, up = white && WHITE.has(s.slot) ? [0.15, 0.45, 0.72][lod]! : 0; col[i * 4 + j] = Math.min(1, c[j]! * (m + Math.max(0, 1 - m) * up)); } col[i * 4 + 3] = paint.gloss(s.slot) * (0.35 + 0.65 * ao[i]!); });
  return col;
}
/** What a recolored figure needs from the one it copies: the points each level kept. */
const kept = new Map<FigureId, number[][]>();
function bake(id: FigureId): LodMesh[] {
  const like = troop(id).like as FigureId | undefined, same = like ? kept.get(like) : undefined;
  if (like && !same) throw new Error(`${id}: ${like} must be baked first`);
  const levels = !!troop(id).levels, built = [0, 1, 2].map(lod => (lod && !levels ? null : model(id, lod))), out: LodMesh[] = [], want = (troop(id).horse ? RIDER_TRIS : FOOT_TRIS).map(n => Math.round(n * (troop(id).rich ?? 1))), paint = painter(id);
  want.forEach((target, lod) => {
    const { pos, nrm, idx, src, W, string, ao, part } = built[lod] ?? built[0]!;
    // a bow string merged with its neighbors tears open when it is drawn, so its points stay (the first two armies' archers keep their old bake)
    // and the breathing holes of a sealed helm are nothing without their round edge
    const lock = lod < 2 && src.some(s => s.slot === 'hole') ? Uint8Array.from(src, s => (s.slot === 'hole' ? 1 : 0)) : string.includes(1) && (troop(id).faction === 'basin' || troop(id).faction === 'southland') ? Uint8Array.from(string) : null;
    const col = tint(id, lod, paint, src, pos, ao);
    if (same) { const keep = same[lod]!, m = all[like!]![lod]!; out.push({ ...m, col: Float32Array.from(keep.flatMap(v => [...col.subarray(v * 4, v * 4 + 4)])) }); return; }
    // simplify on position, color and normal together, so painted edges and folds keep their shape,
    // and on which bones move it, so there are enough rings of points where a limb bends
    const at = new Float32Array(src.length * 8);
    for (let i = 0; i < src.length; i++) { at.set([col[i * 4]!, col[i * 4 + 1]!, col[i * 4 + 2]!, col[i * 4 + 3]!, nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!, W[i]!.reduce((a, [b, w]) => a + w * ((b * 0.618) % 1), 0)], i * 8); }
    const cw = [0.55, 0.45, 0.30][lod]! * (id === 'hc_mourned' ? 1.8 : 1), // his paint is all he wears
       nw = [0.25, 0.18, 0.10][lod]!;
    let [li, err] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, at, 8, [cw, cw, cw, cw * 0.3, nw, nw, nw, [0.35, 0.3, 0.2][lod]!], lock, target * 3, 1, lod ? ['Prune'] : []);
    if (li.length > target * 3 * 1.25) { const s = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target * 3, 1); if (s[0].length) { console.log(`  ${id} lod ${lod}: stopped at ${li.length / 3}, using the sloppy pass`); [li, err] = s; } }
    const map = new Int32Array(src.length).fill(-1), keep: number[] = [], ii = new Uint16Array(li.length);
    li.forEach((v, k) => { if (map[v]! < 0) { map[v] = keep.length; keep.push(v); } ii[k] = map[v]!; });
    const bone = new Uint8Array(keep.length * 4), wgt = new Uint8Array(keep.length * 4);
    keep.forEach((v, k) => { const w = packed(W[v]!); bone.set(w.bone, k * 4); wgt.set(w.wgt, k * 4); });
    kept.set(id, [...(kept.get(id) ?? []), keep]);
    if (keep.length > 65535) throw new Error(`${id}: too many vertices`);
    out.push({ pos: Float32Array.from(keep.flatMap(v => [pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!])), nrm: Float32Array.from(keep.flatMap(v => [nrm[v * 3]!, nrm[v * 3 + 1]!, nrm[v * 3 + 2]!])), col: Float32Array.from(keep.flatMap(v => [col[v * 4]!, col[v * 4 + 1]!, col[v * 4 + 2]!, col[v * 4 + 3]!])), bone, wgt, idx: ii });
    // simplifying can shave a hoof or a sole off the far level: let the feet down to the ground again
    const P3 = out[out.length - 1]!.pos; let low = 9; for (let i = 1; i < P3.length; i += 3) low = Math.min(low, P3[i]!);
    if (low > 0.01) for (let i = 1; i < P3.length; i += 3) P3[i]! -= low * Math.max(0, 1 - (P3[i]! - low) / 0.25);
    void err;
    if (troop(id).horse) out[out.length - 1] = hang(id, lod, paint, out[out.length - 1]!, keep.map(v => part[v] === 'hTail'));
  });
  console.log(`${id}: model ${built[0]!.idx.length / 3} triangles, levels ${out.map(o => o.idx.length / 3).join(' / ')}, vertices ${out.map(o => o.pos.length / 3).join(' / ')}`);
  return out;
}

/** A figure in full detail: its points, what they are made of, how open to the sky they are and which bones move them. */
function model(id: FigureId, lod: number): { pos: Float32Array; nrm: Float32Array; idx: Uint32Array; src: { slot: string; u: number; v: number; c: number[] }[]; W: Weights[]; string: number[]; ao: Float32Array; part: Part[] } {
  return measure(id, [buildFigure(id, 0.62, lod)]);
}
function measure(id: FigureId, figs: readonly Fig[], skip?: Part): ReturnType<typeof model> & { part: Part[] } {
  const part: Part[] = [], P: number[] = [], N: number[] = [], I: number[] = [], src: { slot: string; u: number; v: number; c: number[] }[] = [], rig = rigOf(id), W: Weights[] = [], string: number[] = [];
  for (const fig of figs) for (const piece of fig.parts.values()) {
    const bone = piece.bone as unknown as Part; if (bone === skip) continue;
    const g = piece.geo, base = P.length / 3;
    for (let i = 0; i < g.verts; i++) { part.push(bone); string.push(rig.weapon === 'bow' && bone === 'prop1' ? 1 : 0); W.push(weigh(rig, bone, [g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!])); P.push(g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!); N.push(g.nrm[i * 3]!, g.nrm[i * 3 + 1]!, g.nrm[i * 3 + 2]!); src.push({ slot: piece.mat, u: g.uv[i * 2]!, v: g.uv[i * 2 + 1]!, c: [g.col[i * 3]!, g.col[i * 3 + 1]!, g.col[i * 3 + 2]!] }); }
    for (const k of g.idx) I.push(k + base);
  }
  const pos = new Float32Array(P), nrm = new Float32Array(N), idx = new Uint32Array(I), ao = occlusion(pos, nrm, idx);
  if (pos.some(x => !Number.isFinite(x)) || nrm.some(x => !Number.isFinite(x))) throw new Error(`${id}: bad geometry`);
  return { pos, nrm, idx, src, W, string, ao, part };
}

for (const id of FIGURES) if (!only.length || only.includes(id)) all[id] = tailOnly ? retail(id) : bake(id);
mkdirSync(dir, { recursive: true });
let sum = 0;
for (const id of Object.keys(all) as FigureId[]) { const like = troop(id).like, buf = encode({ [id]: all[id]! }, like ? { [id]: like } : {}); writeFileSync(`${dir}/troop-${id}.bin`, buf); sum += buf.length; }
console.log(`${dir}: ${Object.keys(all).length} files, ${(sum / 1e6).toFixed(2)} MB`);
