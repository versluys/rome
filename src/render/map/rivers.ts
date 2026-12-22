// River geometry for the map (issue #204), with no drawing in it, so tests can run it.
import type { RiverRecord } from '../../shared/hexmap';

/** Half width of a river on the map, km: a symbol that grows with flow, far wider than the water. */
export const halfKm = (cfs: number): number => Math.max(0.2, 0.42 * (Math.max(cfs, 1) / 1000) ** 0.33);

export interface RiverRun { line: [number, number][]; cfs: number[]; big: boolean }
/** Dry stretches shorter than this between two waters are left out: there the river is a bay or a strait. */
const SCRAP_KM = 9;
export interface CutOptions { min: number; big: number; step: number; piece: number; wet: (x: number, z: number) => boolean }

/**
 * A river as drawable runs, world km: points about `step` apart, from where the flow reaches `min`,
 * split where it becomes a big river, where it runs through sea or a lake, and every `piece` km.
 * Neighbouring runs share their end point, so no gap shows.
 */
export function cutRiver(r: RiverRecord, o: CutOptions): RiverRun[] {
  const pts: { x: number; z: number; cfs: number }[] = [];
  let f = 0, acc = 0;
  r.points.forEach(([px, py], i) => {
    while (f + 1 < r.flow.length && r.flow[f + 1]![0] <= i) f++;
    const cfs = r.flow[f]![1], x = px / 1000, z = py / 1000;
    if (cfs < o.min) return;
    const last = pts[pts.length - 1];
    if (last) {
      const d = Math.hypot(x - last.x, z - last.z);
      acc += d;
      if (acc < o.step && i < r.points.length - 1 && (cfs >= o.big) === (last.cfs >= o.big)) { acc = d; return; }
      acc = 0;
      const n = Math.ceil(d / (o.step * 1.5));
      for (let k = 1; k < n; k++) pts.push({ x: last.x + ((x - last.x) * k) / n, z: last.z + ((z - last.z) * k) / n, cfs: last.cfs });
    }
    pts.push({ x, z, cfs });
  });
  // Ease each jump in width over a few points, so a river swells below a mouth instead of stepping.
  const w = pts.map(p => p.cfs);
  for (let i = 1; i < w.length; i++) w[i] = Math.min(w[i]!, w[i - 1]! * 1.12 + 5);
  const wet = pts.map(p => o.wet(p.x, p.z));
  for (let i = 0, from = -1, len = 0; i < pts.length; i++) {
    if (i) len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
    if (!wet[i]) continue;
    if (from >= 0 && len < SCRAP_KM) wet.fill(true, from, i);
    from = i; len = 0;
  }
  const out: RiverRun[] = [];
  let run: RiverRun | null = null, len = 0;
  pts.forEach((p, i) => {
    if (wet[i]) { if (run) { run.line.push([p.x, p.z]); run.cfs.push(w[i]!); } run = null; return; }
    const big = p.cfs >= o.big, last = run?.line[run.line.length - 1];
    if (last) len += Math.hypot(p.x - last[0], p.z - last[1]);
    if (!run || run.big !== big || len > o.piece) {
      const next: RiverRun = { line: [], cfs: [], big };
      if (run) { run.line.push([p.x, p.z]); run.cfs.push(w[i]!); }
      run = next; len = 0; out.push(run);
    }
    run.line.push([p.x, p.z]); run.cfs.push(w[i]!);
  });
  return out.filter(x => x.line.length > 1);
}

export interface RiverName { name: string; cfs: number; /** World km: the label's middle, and a point down the river that gives its slant. */ at: [number, number]; to: [number, number] }

/** Where to write river names: the middle of each named stretch, and again along the longest ones. */
export function riverNames(rivers: readonly RiverRecord[], every: number): RiverName[] {
  const out: RiverName[] = [];
  for (const r of rivers) {
    const marks: readonly [number, string][] = r.names ?? (r.name ? [[0, r.name]] : []);
    marks.forEach(([a, name], m) => {
      const b = m + 1 < marks.length ? marks[m + 1]![0] : r.points.length - 1, at: number[] = [0];
      for (let i = a + 1; i <= b; i++) at.push(at[at.length - 1]! + Math.hypot(r.points[i]![0] - r.points[i - 1]![0], r.points[i]![1] - r.points[i - 1]![1]) / 1000);
      const len = at[at.length - 1]!;
      if (len < 25 || / (Slough|Lake)$|^Lake /.test(name)) return;
      const n = Math.max(1, Math.round(len / every)), spot = (d: number): number => { const k = at.findIndex(v => v >= d); return a + (k < 0 ? at.length - 1 : k); };
      for (let k = 0; k < n; k++) {
        const d = (len * (k + 0.5)) / n, i = spot(Math.max(0, d - 8)), mid = spot(d), j = spot(Math.min(len, d + 8)), km = (q: number): [number, number] => [r.points[q]![0] / 1000, r.points[q]![1] / 1000];
        const p = km(i), q = km(j), c = km(mid), cfs = r.flow.filter(([x]) => x <= mid).pop()![1];
        out.push({ name: name.replace(/ River$/, ''), cfs, at: c, to: [c[0] + q[0] - p[0], c[1] + q[1] - p[1]] });
      }
    });
  }
  return out.sort((a, b) => b.cfs - a.cfs);
}

/** The edge two neighbouring flat-top hexes share, world km (north up). `radius` is centre to corner. */
export function sharedEdge(a: string, b: string, radius: number): [[number, number], [number, number]] {
  const at = (id: string): [number, number] => { const [q, r] = id.split(',').map(Number) as [number, number]; return [radius * 1.5 * q, -radius * Math.sqrt(3) * (r + q / 2)]; };
  const [ax, az] = at(a), [bx, bz] = at(b), mx = (ax + bx) / 2, mz = (az + bz) / 2, d = Math.hypot(bx - ax, bz - az);
  const ux = ((-(bz - az)) / d) * (radius / 2), uz = ((bx - ax) / d) * (radius / 2);
  return [[mx - ux, mz - uz], [mx + ux, mz + uz]];
}
