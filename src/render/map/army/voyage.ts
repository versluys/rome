// The line a fleet sails (#316), as route.ts is the line an army walks: along the river's own track where boats go up
// one, and over open water with the corners rounded off, round the land that lies between two hexes. Where a fleet can
// go and what it costs is the engine's business: this only draws the hexes it is given. No Babylon, so it is tested.
import type { BoatRoute } from '../../../shared/hexmap';
import { pointAt, round, type Pt, type Route } from './route';

/** What the map knows of its water. */
export interface WaterInput {
  /** Middle of a hex, km. */
  centre: (hex: string) => Pt;
  /** Water a ship can be drawn on, at world km. */
  wet: (x: number, z: number) => boolean;
  /** Where ships lie off the jetty of the harbor in a hex. */
  quay: (hex: string) => Pt | undefined;
  /** The hex a point lies in. */
  hexOf: (x: number, z: number) => string;
  rivers: readonly Pick<BoatRoute, 'hexes' | 'points'>[];
}

const PIECE_KM = 1;
/** How far from the middle of its hex a fleet may be drawn, and how far a line may bend round a cape, km. */
const SEEK_KM = 9, BEND_KM = 12;
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class WaterNet {
  private readonly spots = new Map<string, Pt>();
  /** Each river's track, km, and for each of its hexes the number of the point where a boat in it is drawn. */
  private readonly tracks: { pts: Pt[]; at: Map<string, number> }[];

  constructor(private readonly i: WaterInput) {
    this.tracks = i.rivers.map(({ hexes, points }) => {
      const pts = points.map(([x, y]): Pt => [x / 1000, y / 1000]), on = new Set(hexes), at = new Map<string, number>(), near = new Map<string, number>();
      pts.forEach((p, k) => {
        const hex = i.hexOf(...p), d = dist(p, i.centre(hex));
        if (on.has(hex) && d < (near.get(hex) ?? Infinity)) { near.set(hex, d); at.set(hex, k); }
      });
      return { pts, at };
    });
  }

  /** Where a fleet lies in a hex: off the jetty of its harbor, on the river, or on the open water nearest the middle. */
  stand(hex: string): Pt { return this.i.quay(hex) ?? this.spot(hex); }

  private spot(hex: string): Pt {
    let p = this.spots.get(hex);
    if (p) return p;
    const t = this.tracks.find(x => x.at.has(hex)), c = this.i.centre(hex);
    p = t ? t.pts[t.at.get(hex)!]! : this.open(c);
    this.spots.set(hex, p);
    return p;
  }
  /** Water with water round it, near a point. The point itself when there is none. */
  private open([x, z]: Pt): Pt {
    let best: Pt = [x, z], most = -Infinity;
    for (let r = 0; r <= SEEK_KM; r += 1.5) for (let k = 0; k < (r ? 12 : 1); k++) {
      const p: Pt = [x + r * Math.cos((k * Math.PI) / 6), z + r * Math.sin((k * Math.PI) / 6)];
      if (!this.i.wet(...p)) continue;
      let room = 0;
      for (const d of [1.5, 3]) for (let a = 0; a < 8; a++) if (this.i.wet(p[0] + d * Math.cos((a * Math.PI) / 4), p[1] + d * Math.sin((a * Math.PI) / 4))) room++;
      const score = room - r * 0.8;
      if (score > most) { most = score; best = p; }
      if (!r && room === 16) return p;
    }
    return best;
  }

  /** Km of land on the straight line between two points. */
  private dry(a: Pt, b: Pt): number {
    const n = Math.max(1, Math.ceil(dist(a, b) / PIECE_KM));
    let k = 0;
    for (let s = 1; s < n; s++) if (!this.i.wet(a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n)) k++;
    return k;
  }
  /** A point to sail round between two others when land lies on the straight line, or none. */
  private bend(a: Pt, b: Pt): Pt[] {
    let least = this.dry(a, b), best: Pt[] = [];
    if (!least) return best;
    const d = dist(a, b) || 1, nx = -(b[1] - a[1]) / d, nz = (b[0] - a[0]) / d;
    for (let r = 2; r <= BEND_KM; r += 2) for (const s of [r, -r]) {
      const m: Pt = [(a[0] + b[0]) / 2 + nx * s, (a[1] + b[1]) / 2 + nz * s];
      if (!this.i.wet(...m)) continue;
      const land = this.dry(a, m) + this.dry(m, b);
      if (land < least) { least = land; best = [m]; }
    }
    return best;
  }

  /** The way over these hexes, from where the fleet is drawn now. */
  route(hexes: readonly string[], start: Pt = this.stand(hexes[0]!)): Route {
    const line: Pt[] = [start], wish: Pt[] = [start], push = (p: Pt): void => { if (dist(line[line.length - 1]!, p) > 1e-3) line.push(p); };
    let open: Pt[] = [start];
    /** The open water so far, rounded off. */
    const lay = (): void => { for (const p of round(open)) push(p); open = []; };
    for (let k = 1; k < hexes.length; k++) {
      const a = hexes[k - 1]!, b = hexes[k]!, last = k === hexes.length - 1, end = last ? this.stand(b) : this.spot(b);
      const t = this.tracks.find(x => x.at.has(a) && x.at.has(b));
      if (t) {
        lay();
        const from = t.at.get(a)!, to = t.at.get(b)!, step = to > from ? 1 : -1;
        for (let i = from; i !== to + step; i += step) push(t.pts[i]!);
        push(end);
        open = [end];
      } else {
        const from = open[open.length - 1]!;
        open.push(...this.bend(from, end), end);
      }
      wish.push(end);
    }
    lay();

    const pts: Pt[] = [line[0]!], cum = [0];
    for (let j = 1; j < line.length; j++) {
      const a = line[j - 1]!, b = line[j]!, d = dist(a, b), n = Math.max(1, Math.ceil(d / PIECE_KM)), from = cum[cum.length - 1]!;
      for (let s = 1; s <= n; s++) { pts.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n]); cum.push(from + (d * s) / n); }
    }
    const marks = [0];
    for (let k = 1, at = 0; k < hexes.length; k++) {
      if (k === hexes.length - 1) { marks.push(cum[cum.length - 1]!); break; }
      let best = at, d = Infinity;
      for (let j = at; j < pts.length && cum[j]! < cum[at]! + 60; j++) { const e = dist(pts[j]!, wish[k]!); if (e < d - 1e-9) { d = e; best = j; } }
      at = best;
      marks.push(cum[at]!);
    }
    return { pts, cum, marks, wet: [] };
  }
}

/** Where the fleet lies at the end of a turn, on its line. */
export const stopAt = (r: Route, k: number): Pt => pointAt(r, r.marks[k]!);
