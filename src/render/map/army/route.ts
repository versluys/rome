// The line an army walks (#219): from a list of hexes to a drawn line on the ground. Where the hexes
// follow a road it runs along the road's own track, elsewhere it goes from hex to hex with the corners
// rounded off. No drawing here, so it is unit tested. World units: km, x east and z north.
import { hexAt, hexCenter } from '../hexmath';
import type { RoadsFile } from '../../../shared/hexmap';

export type Pt = [number, number];

export interface Route {
  pts: Pt[];
  /** Distance walked up to each point, km. */
  cum: number[];
  /** Distance at which the army stands in each hex of the path, in order; the first is 0. */
  marks: number[];
  /** Stretches on a ferry, from and to, km. */
  wet: [number, number][];
}

export interface RouteInput {
  hexes: readonly string[];
  start: Pt;
  /** Where an army stands in a hex with no road: dry ground near its middle. */
  spot: (hex: string) => Pt;
  onRoad: (a: string, b: string) => boolean;
  /** A ford or ferry on the step between two hexes. */
  crossing: (a: string, b: string) => { at: Pt; ferry: boolean } | undefined;
}

/** A river ferry is drawn this long, km from its middle to each landing. A map symbol, like the army. */
const FERRY_HALF_KM = 3;
const PIECE_KM = 1;
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The road tracks as a graph: a point for every bend, joined to the next. Tracks meet at their ends. */
export class RoadNet {
  readonly pts: Pt[] = [];
  private readonly hexOf: string[] = [];
  private readonly next: { to: number; km: number; ferry: boolean }[][] = [];
  private readonly inHex = new Map<string, number[]>();

  constructor(tracks: RoadsFile['tracks'], private readonly radiusM: number) {
    const ids = new Map<string, number>();
    const node = (x: number, y: number): number => {
      const k = `${x},${y}`;
      let i = ids.get(k);
      if (i === undefined) {
        ids.set(k, i = this.pts.length);
        const h = hexAt(x, y, radiusM).join(',');
        this.pts.push([x / 1000, y / 1000]); this.hexOf.push(h); this.next.push([]);
        const list = this.inHex.get(h);
        if (list) list.push(i); else this.inHex.set(h, [i]);
      }
      return i;
    };
    for (const t of tracks) for (let k = 1; k < t.points.length; k++) {
      const a = node(...t.points[k - 1]!), b = node(...t.points[k]!), km = dist(this.pts[a]!, this.pts[b]!), ferry = !!t.ferry;
      this.next[a]!.push({ to: b, km, ferry }); this.next[b]!.push({ to: a, km, ferry });
    }
  }

  /** The road point in a hex nearest to a place, or -1 when no road crosses the hex. */
  nearest(hex: string, [x, z]: Pt): number {
    let best = -1, d = Infinity;
    for (const i of this.inHex.get(hex) ?? []) { const e = dist(this.pts[i]!, [x, z]); if (e < d) { d = e; best = i; } }
    return best;
  }

  /** The way along the tracks between two road points, keeping to the given hexes wherever the road does. */
  along(from: number, to: number, hexes: ReadonlySet<string>): { nodes: number[]; ferry: boolean[] } | null {
    const cost = new Map([[from, 0]]), back = new Map<number, { i: number; ferry: boolean }>();
    const open: [number, number][] = [[0, from]]; // sorted, dearest first; it stays short because tracks seldom branch
    while (open.length) {
      const [d, i] = open.pop()!;
      if (i === to) break;
      if (d > cost.get(i)!) continue;
      for (const e of this.next[i]!) {
        const c = d + e.km * (hexes.has(this.hexOf[e.to]!) ? 1 : 8);
        if (c >= (cost.get(e.to) ?? Infinity)) continue;
        cost.set(e.to, c); back.set(e.to, { i, ferry: e.ferry });
        let at = open.length;
        while (at && open[at - 1]![0] < c) at--;
        open.splice(at, 0, [c, e.to]);
      }
    }
    if (!cost.has(to)) return null;
    const nodes = [to], ferry: boolean[] = [];
    while (nodes[0] !== from) { const b = back.get(nodes[0]!)!; nodes.unshift(b.i); ferry.unshift(b.ferry); }
    return { nodes, ferry };
  }

  /** Middle of a hex, km. */
  centre(hex: string): Pt { const [q, r] = hex.split(',').map(Number) as [number, number], [x, y] = hexCenter(q, r, this.radiusM); return [x / 1000, y / 1000]; }
}

/** Cut corners twice (Chaikin), leaving both ends where they are. */
export function round(line: Pt[]): Pt[] {
  let p = line;
  for (let k = 0; k < 3 && p.length > 2; k++) {
    const out: Pt[] = [p[0]!];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i]!, b = p[i + 1]!, mix = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (i) out.push(mix(0.25));
      if (i < p.length - 2) out.push(mix(0.75));
    }
    out.push(p[p.length - 1]!);
    p = out;
  }
  return p;
}

export function buildRoute(net: RoadNet, i: RouteInput): Route {
  const H = i.hexes, pts: Pt[] = [i.start], over: boolean[] = [false], wish: Pt[] = [i.start];
  /** Add a point; `ferry` says how the army comes to it. */
  const push = (p: Pt, ferry = false) => { if (dist(pts[pts.length - 1]!, p) > 1e-3) { pts.push(p); over.push(ferry); } };
  const onNet = (h: string): Pt | undefined => { const n = net.nearest(h, i.spot(h)); return n < 0 ? undefined : net.pts[n]; };
  const road = (k: number) => k + 1 < H.length && i.onRoad(H[k]!, H[k + 1]!);
  for (let k = 0; k < H.length - 1;) {
    const here = pts[pts.length - 1]!;
    if (road(k)) {
      let e = k + 1;
      while (road(e)) e++;
      const a = net.nearest(H[k]!, here), b = net.nearest(H[e]!, i.spot(H[e]!)), way = a < 0 || b < 0 ? null : net.along(a, b, new Set(H.slice(k, e + 1)));
      if (way) way.nodes.forEach((n, j) => push(net.pts[n]!, j > 0 && way.ferry[j - 1]!));
      else for (let j = k + 1; j <= e; j++) push(i.spot(H[j]!));
      for (let j = k + 1; j <= e; j++) wish.push(j === e ? pts[pts.length - 1]! : net.centre(H[j]!));
      k = e;
      continue;
    }
    // Open country, as far as the next road.
    const line: Pt[] = [here];
    let e = k;
    while (e < H.length - 1 && !road(e)) {
      const c = i.crossing(H[e]!, H[e + 1]!);
      if (c) line.push(c.at);
      e++;
      const p = (road(e) ? onNet(H[e]!) : undefined) ?? i.spot(H[e]!);
      line.push(p); wish.push(p);
    }
    for (const p of round(line).slice(1)) push(p);
    k = e;
  }

  const out: Pt[] = [pts[0]!], cum = [0], wet: [number, number][] = [];
  for (let j = 1; j < pts.length; j++) {
    const a = pts[j - 1]!, b = pts[j]!, d = dist(a, b), n = Math.max(1, Math.ceil(d / PIECE_KM)), from = cum[cum.length - 1]!;
    for (let s = 1; s <= n; s++) { out.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]); cum.push(from + (d * s) / n); }
    if (over[j]) wet.push([from, from + d]);
  }
  const end = cum[cum.length - 1]!;
  // Where he stands in each hex: the place on the line nearest to the one wished for, never going back.
  const marks = [0];
  for (let k = 1, at = 0; k < H.length; k++) {
    if (k === H.length - 1) { marks.push(end); break; }
    let best = at, d = Infinity;
    for (let j = at; j < out.length && cum[j]! < cum[at]! + 60; j++) { const e = dist(out[j]!, wish[k]!); if (e < d - 1e-9) { d = e; best = j; } }
    at = best;
    marks.push(cum[at]!);
  }
  // River ferries: the road only bends down to the water, so the crossing itself is marked here.
  for (let k = 0; k < H.length - 1; k++) {
    const c = i.crossing(H[k]!, H[k + 1]!);
    if (!c?.ferry) continue;
    let best = 0, d = Infinity;
    out.forEach((p, j) => { const e = dist(p, c.at); if (e < d) { d = e; best = j; } });
    if (d < 6) wet.push([cum[best]! - FERRY_HALF_KM, cum[best]! + FERRY_HALF_KM]);
  }
  // Short ones are drawn longer, and ones that touch are one crossing.
  const long = wet.map(([a, b]): [number, number] => { const m = (a + b) / 2, h = Math.max(FERRY_HALF_KM, (b - a) / 2); return [Math.max(0, m - h), Math.min(end, m + h)]; }).sort((p, q) => p[0] - q[0]);
  const joined: [number, number][] = [];
  for (const w of long) { const last = joined[joined.length - 1]; if (last && w[0] <= last[1]) last[1] = Math.max(last[1], w[1]); else joined.push(w); }
  return { pts: out, cum, marks, wet: joined };
}

/** The place `s` km along a route. */
export function pointAt(r: Route, s: number): Pt {
  const c = r.cum;
  if (s <= 0 || c.length < 2) return r.pts[0]!;
  if (s >= c[c.length - 1]!) return r.pts[c.length - 1]!;
  let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m]! <= s) lo = m; else hi = m; }
  const t = (s - c[lo]!) / (c[hi]! - c[lo]! || 1), a = r.pts[lo]!, b = r.pts[hi]!;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Which way he faces at `s`, radians from north toward east, looking `reach` km either side so small bends do not twist him. */
export function facingAt(r: Route, s: number, reach: number): number {
  const a = pointAt(r, s - reach * 0.3), b = pointAt(r, s + reach);
  if (dist(a, b) < 1e-3) return 0;
  return Math.atan2(b[0] - a[0], b[1] - a[1]);
}

export const onFerry = (r: Route, s: number): boolean => r.wet.some(([a, b]) => s > a && s < b);

/** The part of a route between two distances, for drawing. */
export function slice(r: Route, from: number, to: number): Pt[] {
  const out: Pt[] = [pointAt(r, from)];
  r.cum.forEach((c, i) => { if (c > from + 1e-3 && c < to - 1e-3) out.push(r.pts[i]!); });
  out.push(pointAt(r, to));
  return out;
}
