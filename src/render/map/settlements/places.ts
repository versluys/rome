// What the settlement layer draws, from the data files, and what it needs to know about the land there.
import { peopleOf } from '../../../shared/campaign';
import type { FactionCode, Harbor, RegionsFile, RiversFile, RoadsFile, SettlementsFile } from '../../../shared/hexmap';
import type { Place, Site } from './layout';
import type { HarborPlace, HarborSite } from './harbor';
import { hexAt } from '../hexmath';
import { halfKm } from '../rivers';
import type { NewTown } from './works';

/** Capitals, towns and villages in the style of the faction that holds their region. `radiusM`: of a hex, because the file has none for a village. */
export function placesOf(f: SettlementsFile, regions: RegionsFile, radiusM: number): Place[] {
  const by = new Map(regions.regions.map(r => [r.id, r])), style = (id: string): FactionCode => by.get(id)?.faction ?? 'valley';
  return [
    ...regions.regions.map((r): Place => ({ id: `capital:${r.id}`, x: r.xy[0] / 1000, z: r.xy[1] / 1000, size: f.capitals[r.id] ?? 3, style: r.faction, hex: r.hex })),
    ...f.towns.map((t): Place => ({ id: `town:${t.id}`, x: t.xy[0] / 1000, z: t.xy[1] / 1000, size: t.size, style: style(t.region), hex: t.hex })),
    ...f.villages.map((v): Place => ({ id: `village:${v.xy.join()}`, x: v.xy[0] / 1000, z: v.xy[1] / 1000, size: v.size, style: style(v.region), village: true, hex: hexAt(v.xy[0], v.xy[1], radiusM).join() })),
  ];
}

/** Harbors in the style of the faction that holds their hex, or the nearest capital's. A town founded there (#316) gives its harbor its own look. The landing stays where it is, also in a campaign that is loaded. */
export function harborsOf(list: readonly Harbor[], regions: RegionsFile, towns: SettlementsFile['towns'], founded: readonly NewTown[] = []): HarborPlace[] {
  const by = new Map(regions.regions.flatMap(r => r.hexes.map(h => [h, r] as const)));
  return list.map(h => {
    const near = () => regions.regions.reduce((a, b) => (Math.hypot(a.xy[0] - h.xy[0], a.xy[1] - h.xy[1]) <= Math.hypot(b.xy[0] - h.xy[0], b.xy[1] - h.xy[1]) ? a : b));
    const town = towns.find(t => t.holds.some(o => o.kind === 'harbor' && o.id === h.id)), cap = near(), beside = Math.hypot(cap.xy[0] - h.xy[0], cap.xy[1] - h.xy[1]) < 17000, home = town ?? (beside ? cap : undefined);
    return { ...(home && { home: [home.xy[0] / 1000, home.xy[1] / 1000] as const }), id: h.id, hex: h.hex, x: h.xy[0] / 1000, z: h.xy[1] / 1000, quality: h.quality, style: ((f): FactionCode => (f ? peopleOf(f.by) : (by.get(h.hex) ?? near()).faction))(founded.find(t => t.id === h.id && t.turns === undefined)) };
  });
}

/** Lines cut into short pieces and filed by square, for asking how far the nearest one is. */
export class LineIndex {
  private readonly cells = new Map<number, number[]>(); // ax, az, bx, bz, half width, ...
  private readonly rounds = new Map<number, Float64Array>();
  private readonly key = (c: number, r: number) => (c + 5000) * 10000 + r + 5000;
  constructor(private readonly km: number) {}
  add(ax: number, az: number, bx: number, bz: number, half = 0): void {
    this.rounds.clear();
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / this.km));
    for (let i = 0; i < n; i++) {
      const x0 = ax + ((bx - ax) * i) / n, z0 = az + ((bz - az) * i) / n, x1 = ax + ((bx - ax) * (i + 1)) / n, z1 = az + ((bz - az) * (i + 1)) / n, k = this.key(Math.floor((x0 + x1) / 2 / this.km), Math.floor((z0 + z1) / 2 / this.km));
      let a = this.cells.get(k); if (!a) this.cells.set(k, a = []);
      a.push(x0, z0, x1, z1, half);
    }
  }
  /** All the pieces in a square and the two rows of squares around it. Neighbors ask again and again, so it is gathered once. */
  private round(c: number, r: number): Float64Array {
    const key = this.key(c, r);
    let a = this.rounds.get(key);
    if (!a) { const all: number[] = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const v of this.cells.get(this.key(c + i, r + j)) ?? []) all.push(v); this.rounds.set(key, a = Float64Array.from(all)); }
    return a;
  }
  /** Km from a point to the edge of the nearest line, or Infinity past about one square away. */
  edge(x: number, z: number): number {
    const a = this.round(Math.floor(x / this.km), Math.floor(z / this.km));
    let best = Infinity;
    for (let k = 0; k < a.length; k += 5) {
      const ax = a[k]!, az = a[k + 1]!, ux = a[k + 2]! - ax, uz = a[k + 3]! - az, t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
      // Asked a great many times while the map opens, and most pieces are farther off than one before: only those that may be nearer are measured.
      const px = x - ax - t * ux, pz = z - az - t * uz, far = best + a[k + 4]!;
      if (far > 0 && px * px + pz * pz < far * far * (1 + 1e-9)) best = Math.min(best, Math.hypot(px, pz) - a[k + 4]!);
    }
    return best;
  }
}

/** Rivers under this flow (cubic feet a second) are thin lines a town may straddle. */
const SHOWS_CFS = 400;
export function landSite(groundY: Site['groundY'], water: (x: number, z: number) => boolean, roads: RoadsFile, rivers: RiversFile): HarborSite & { /** Km to the nearest river bank as drawn, less than 0 inside. */ river: (x: number, z: number) => number } {
  const road = new LineIndex(1.5), river = new LineIndex(2.5);
  for (const t of roads.tracks) if (!t.ferry) t.points.forEach(([x, y], i) => { const p = t.points[i - 1]; if (p) road.add(p[0] / 1000, p[1] / 1000, x / 1000, y / 1000); });
  for (const r of rivers.rivers) {
    let f = 0;
    r.points.forEach(([x, y], i) => {
      while (f + 1 < r.flow.length && r.flow[f + 1]![0] <= i) f++;
      const cfs = r.flow[f]![1], p = r.points[i - 1];
      if (p && cfs >= SHOWS_CFS) river.add(p[0] / 1000, p[1] / 1000, x / 1000, y / 1000, halfKm(cfs) * 1.15);
    });
  }
  const riv = (x: number, z: number) => river.edge(x, z);
  return { groundY, river: riv, wet: (x, z) => water(x, z) || riv(x, z) < -0.12, road: (x, z) => road.edge(x, z), dry: (x, z) => !water(x, z) && riv(x, z) > 0.05 };
}
