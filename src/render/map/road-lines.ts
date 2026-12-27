// Which of the drawn tracks make up each road (#306). The road file lists the roads by their hexes, and the lines to draw apart
// from them, with a stretch that several roads share listed once. The lines meet at their ends, and every capital lies on such
// an end, so a road is the shortest way along them that keeps to its own hexes. No drawing here, so it is tested.
import type { CapitalRecord, RoadsFile } from '../../shared/hexmap';
import { hexAt } from './hexmath';

type Xz = readonly [number, number];
export interface RoadLine {
  /** Its tracks in order, from `from` to `to`, by their place in the file. */
  readonly tracks: readonly number[];
  /** The whole of it, km. */
  readonly line: readonly Xz[];
}

/** How much dearer a track is that leaves the hexes of the road. */
const ASTRAY = 7;

export function roadLines(file: RoadsFile, regions: readonly Pick<CapitalRecord, 'id' | 'xy'>[], radiusM: number): Map<string, RoadLine> {
  const { tracks } = file, at = new Map<string, number[]>(), ends = tracks.map(t => [t.points[0]!.join(), t.points[t.points.length - 1]!.join()] as const);
  ends.forEach((two, i) => { for (const k of two) at.set(k, [...(at.get(k) ?? []), i]); });
  const xy = new Map(regions.map(r => [r.id, r.xy.join()])), out = new Map<string, RoadLine>();
  const length = tracks.map(({ points: p }) => p.reduce((n, [x, y], i) => (i ? n + Math.hypot(x - p[i - 1]![0], y - p[i - 1]![1]) : 0), 0) / 1000);
  const homes = tracks.map(t => t.points.map(([x, y]) => hexAt(x, y, radiusM).join()));
  for (const r of file.roads) {
    const from = xy.get(r.from), to = xy.get(r.to), own = new Set(r.hexes);
    if (!from || !to || !at.has(from) || !at.has(to)) continue;
    const far = new Map([[from, 0]]), back = new Map<string, readonly [string, number]>(), done = new Set<string>();
    for (;;) {
      let here: string | undefined;
      for (const [k, d] of far) if (!done.has(k) && (here === undefined || d < far.get(here)!)) here = k;
      if (here === undefined || here === to) break;
      done.add(here);
      for (const i of at.get(here)!) {
        const next = ends[i]![0] === here ? ends[i]![1] : ends[i]![0], d = far.get(here)! + length[i]! * (1 + (ASTRAY * homes[i]!.filter(h => !own.has(h)).length) / homes[i]!.length);
        if (d < (far.get(next) ?? Infinity)) { far.set(next, d); back.set(next, [here, i]); }
      }
    }
    if (!back.has(to)) continue;
    const list: number[] = [], line: Xz[] = [];
    for (let k = to; k !== from;) { const [was, i] = back.get(k)!; list.unshift(i); k = was; }
    let k = from;
    for (const i of list) {
      const [a, b] = ends[i]!, pts = tracks[i]!.points.map(([x, y]) => [x / 1000, y / 1000] as const), way = a === k ? pts : pts.reverse();
      line.push(...(line.length ? way.slice(1) : way));
      k = a === k ? b : a;
    }
    out.set(r.id, { tracks: list, line });
  }
  return out;
}

/** Km walked up to each point of a line. */
export function walked(line: readonly Xz[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  return out;
}
/** The piece of a line between two distances along it, km. */
export function pieceOf(line: readonly Xz[], a: number, b: number, km = walked(line)): Xz[] {
  const at = (s: number): Xz => { let i = 1; while (i < line.length - 1 && km[i]! < s) i++; const [p, q] = [line[i - 1]!, line[i]!], t = Math.min(1, Math.max(0, (s - km[i - 1]!) / (km[i]! - km[i - 1]! || 1))); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
  return b - a < 1e-3 ? [] : [at(a), ...line.filter((_, i) => km[i]! > a + 1e-3 && km[i]! < b - 1e-3), at(b)];
}
