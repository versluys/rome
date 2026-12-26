// Where a harbor's jetty, sheds and boats stand (issue #232). A harbor's own point can lie a few km
// inland or out at sea, so the real water's edge is looked for on the map's own land and water, and the
// jetty is pointed at open water there. No Babylon here, so tests and scripts can run it.
import type { FactionCode, Harbor } from '../../../shared/hexmap';
import { ROOM, type Part } from './kit';
import { clash, floorOf, stream, VIEWS, type Item, type Site, type View } from './layout';
import { FOOT_KM } from './solid';

export interface HarborSite extends Site { /** Water a boat can lie on: sea, lake, or a river inside its drawn banks. */ wet: (x: number, z: number) => boolean }
export interface HarborPlace { id: string; x: number; z: number; quality: Harbor['quality']; style: FactionCode; /** Its hex in the harbor list, which its landing may lie a few km outside of. */ hex?: string; /** The town that holds it, or the capital beside it, km. */ home?: readonly [number, number] }
/** The landing: a dry point on the edge, the way out (a unit vector), and km of open water that way. */
export interface Landing { x: number; z: number; dx: number; dz: number; run: number }
export interface HarborLayout { items: Item[]; /** Ground it takes up on land: x, z, radius. */ takes: [number, number, number][] }

/** How far from its point a harbor may be moved to reach the water, km. */
const SEEK_KM = 10, CELL = 0.5;
/** Boats and sheds first look for room this far from the shore's line (km) at full size, then settle for less. */
const TRIES = [[1, 0.45], [1, 0.25], [0.72, 0.25], [0.5, 0.15]] as const;
/** By quality: length of the jetty (km), jetties, sheds, ships moored, ships under sail, small boats. */
const SIZE: Record<Harbor['quality'], { long: number; jetties: number; sheds: number; moored: number; sailing: number; skiffs: number }> = {
  great: { long: 2.9, jetties: 2, sheds: 5, moored: 3, sailing: 2, skiffs: 3 },
  good: { long: 2.2, jetties: 1, sheds: 3, moored: 1, sailing: 1, skiffs: 2 },
  poor: { long: 1.4, jetties: 1, sheds: 1, moored: 0, sailing: 1, skiffs: 1 },
};

/** Km of water in a straight line from a point, up to `max`. */
function reach(wet: HarborSite['wet'], x: number, z: number, dx: number, dz: number, max: number): number {
  let r = 0;
  while (r < max && wet(x + dx * (r + 0.2), z + dz * (r + 0.2))) r += 0.2;
  return r;
}

/**
 * The best landing near a harbor's point, or null when no shore lies within reach. Near counts most,
 * then open water ahead and firm level ground behind. `towns` (x, z, radius) are places it should not cut into.
 */
export function findLanding(h: Pick<HarborPlace, 'x' | 'z' | 'home'>, site: HarborSite, towns: readonly (readonly [number, number, number])[] = []): Landing | null {
  // A small chart of the shore first: asking the land again and again is slow.
  const n = Math.round((SEEK_KM + 6) / CELL), w = 2 * n + 1, chart = new Uint8Array(w * w); // 1 dry, 2 wet, 0 a bank
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = h.x + (i - n) * CELL, z = h.z + (j - n) * CELL; chart[j * w + i] = site.wet(x, z) ? 2 : site.dry(x, z) ? 1 : 0; }
  const look = (x: number, z: number) => { const i = Math.round((x - h.x) / CELL) + n, j = Math.round((z - h.z) / CELL) + n; return i < 0 || j < 0 || i >= w || j >= w ? 0 : chart[j * w + i]!; };
  const sea = (x: number, z: number) => look(x, z) === 2, all: { score: number; l: Landing }[] = [], m = Math.round(SEEK_KM / CELL);
  for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
    const x = h.x + i * CELL, z = h.z + j * CELL, off = Math.hypot(i, j) * CELL;
    if (off > SEEK_KM || look(x, z) !== 1) continue;
    for (let a = 0; a < 24; a++) {
      const t = (Math.PI * a) / 12, dx = Math.cos(t), dz = Math.sin(t);
      // The water begins within a km ahead (a river's bank lies between).
      const start = [0.5, 0.75, 1].find(s => sea(x + dx * s, z + dz * s));
      if (!start) continue;
      const run = (b: number, max: number) => { const c = Math.cos(t + b), s = Math.sin(t + b); let r = 0; while (r < max && sea(x + dx * start + c * r, z + dz * start + s * r)) r += CELL; return r; };
      const ahead = run(0, 6);
      if (ahead < 1.5) continue;
      const wide = (run(-0.45, 5) + run(0.45, 5) + run(-0.9, 3) + run(0.9, 3)) / 16;
      let land = 0, lo = Infinity, hi = -Infinity;
      for (const back of [0, 0.8, 1.6, 2.4]) for (const side of [-1.2, -0.4, 0.4, 1.2]) { const px = x - dx * back - dz * side, pz = z - dz * back + dx * side; if (look(px, pz) === 1) { land++; const y = site.groundY(px, pz); lo = Math.min(lo, y); hi = Math.max(hi, y); } }
      if (land < 8) continue;
      const crowd = towns.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r * 0.8) ? 1.6 : 0;
      // On the same shore as the town that holds it, and clear of a road's own ferry.
      const home = h.home, d = home ? Math.hypot(home[0] - x, home[1] - z) : 0;
      let over = 0;
      if (home) for (let q = 0.1; q < 1; q += 0.1) if (sea(x + (home[0] - x) * q, z + (home[1] - z) * q)) over++;
      const apart = (over > 1 ? 3.5 : 0) + 0.08 * Math.min(d, 20) + (site.road(x, z) < 1.4 ? 0.6 : 0);
      all.push({ score: -apart + ahead / 3 + 1.6 * wide + land / 5 - 0.55 * off - 0.7 * Math.min(3, hi - lo) - crowd, l: { x, z, dx, dz, run: ahead } });
    }
  }
  all.sort((a, b) => b.score - a.score);
  // Then the exact edge, on the fine land.
  for (const { l } of all.slice(0, 60)) { const e = edge(l.x, l.z, l.dx, l.dz, site, 1.6); if (e && e.run >= 1) return e; }
  return null;
}

/** The last dry point before open water along a line, looking `span` km either way, with a bank of at most 0.5 km between. */
function edge(x: number, z: number, dx: number, dz: number, site: HarborSite, span: number): Landing | null {
  let best: Landing | null = null, near = Infinity;
  for (let s = -span; s <= span; s += 0.1) {
    const px = x + dx * s, pz = z + dz * s;
    if (!site.dry(px, pz) || site.dry(px + dx * 0.1, pz + dz * 0.1)) continue;
    const gap = [0.1, 0.2, 0.3, 0.4, 0.5].find(g => site.wet(px + dx * g, pz + dz * g));
    if (!gap) continue;
    const run = reach(site.wet, px + dx * gap, pz + dz * gap, dx, dz, 6);
    if (run >= 0.8 && Math.abs(s) < near) { near = Math.abs(s); best = { x: px, z: pz, dx, dz, run: run + gap }; }
  }
  return best;
}

export function harborLayout(h: HarborPlace, l: Landing, site: HarborSite, view: View = VIEWS[0]!): HarborLayout {
  // Larger at middle and far zoom, like the towns, but never longer than the water allows.
  const g = view.grow, k = SIZE[h.quality], rnd = stream(h.id), items: Item[] = [], tx = -l.dz, tz = l.dx, out = Math.atan2(l.dz, l.dx), takes: HarborLayout['takes'] = [];
  const at = (along: number, side: number): [number, number] => [l.x + l.dx * along + tx * side, l.z + l.dz * along + tz * side];
  const add = (part: Part, x: number, z: number, turn: number, scale: number): Item => ({ part, x, z, turn, scale, tone: rnd() });
  /** An item's floor with a margin, because the shore on the screen is finer than the one asked here. */
  const wide = (i: Item, m: number): [number, number][] => floorOf(i).map(([x, z]) => { const dx = x - i.x, dz = z - i.z, d = Math.hypot(dx, dz) || 1; return [x + (dx / d) * m, z + (dz / d) * m]; });
  /** All of a hull on the water, clear of everything there. */
  const afloat = (i: Item, m: number): boolean => [...wide(i, m), ...floorOf(i), [i.x, i.z] as [number, number]].every(([x, z]) => site.wet(x, z)) && !items.some(o => clash(i, o));
  const plank = (a: readonly [number, number], b: readonly [number, number]) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / (0.9 * g))); for (let q = 0; q < n; q++) { const p = (f: number): [number, number] => [a[0] + ((b[0] - a[0]) * f) / n, a[1] + ((b[1] - a[1]) * f) / n], [x0, z0] = p(q), [x1, z1] = p(q + 1); items.push({ part: 'jetty', x: x0, z: z0, to: [x1, z1], turn: Math.atan2(z1 - z0, x1 - x0), scale: g, tone: 0.5 }); } };

  const long = (run: number) => Math.max(0.9, Math.min(k.long * g, run * 0.55)), berths: [number, number, number][] = [], roots: Landing[] = [l];
  if (k.jetties > 1) for (const s of [2.1, -2.1, 2.7, -2.7, 1.7, -1.7]) { const [x, z] = at(0, s * g), e = edge(x, z, l.dx, l.dz, site, 1.4 * g); if (e && e.run > 1.6) { roots.push(e); break; } }
  roots.forEach((r, n) => {
    const L = long(r.run) * (n ? 0.75 : 1), end: [number, number] = [r.x + r.dx * L, r.z + r.dz * L];
    plank([r.x - r.dx * 0.3 * g, r.z - r.dz * 0.3 * g], end);
    if (h.quality !== 'poor' && !n) { const c = 0.62 * g, a: [number, number] = [end[0] + tx * c, end[1] + tz * c], b: [number, number] = [end[0] - tx * c, end[1] - tz * c]; if (site.wet(...a) && site.wet(...b)) plank(a, b); }
    for (const f of [0.68, 0.34]) for (const s of [1, -1]) berths.push([r.x + r.dx * L * f + tx * s * 0.52 * g, r.z + r.dz * L * f + tz * s * 0.52 * g, out + (s > 0 ? 0 : Math.PI)]);
    takes.push([r.x - r.dx * 0.6 * g, r.z - r.dz * 0.6 * g, 0.9 * g]);
  });
  const fleet = (part: Part, n: number, spots: () => Iterable<readonly [number, number, number]>, scale: number) => { let c = 0; for (const [f, m] of TRIES) for (const [x, z, t] of spots()) { if (c >= n) return; const i = add(part, x, z, t, scale * f); if (afloat(i, m)) { items.push(i); c++; } } };
  fleet('ship', k.moored, () => berths, 0.85 * g);
  // Under sail: farther out, heading in or out, spread to both sides. The bow never points straight at the camera, so the sail shows.
  function* roads(from: number, to: number): Generator<readonly [number, number, number]> { for (let i = 0; i < 70; i++) { const a = from + (to - from) * (i / 70) + rnd() * 0.4, s = (rnd() - 0.5) * (2.2 + i * 0.07), [x, z] = at(a * g, s * g); yield [x, z, (rnd() < 0.5 ? 0.25 : Math.PI - 0.25) + (rnd() - 0.5) * 0.5]; } }
  fleet('ship', k.sailing, () => roads(Math.min(k.long + 0.9, l.run * 0.7 / g), 1), (h.quality === 'poor' ? 0.85 : 1) * g);
  fleet('skiff', k.skiffs, () => roads(0.7, k.long + 1), g);

  // Sheds along the shore behind the jetty, long sides to the water, and a beacon at a great harbor.
  let turn = Math.atan2(tz, tx); while (turn > Math.PI / 2) turn -= Math.PI; while (turn <= -Math.PI / 2) turn += Math.PI;
  const firm = (i: Item, m: number): boolean => {
    const f = floorOf(i), y = f.map(([x, z]) => site.groundY(x, z));
    return [...f, ...wide(i, m), ...wide(i, -m)].every(([x, z]) => site.dry(x, z)) && Math.max(...y) - Math.min(...y) < FOOT_KM * i.scale * 0.85 && site.road(i.x, i.z) > 0.55 + ROOM[i.part][1] * i.scale && !items.some(o => clash(i, o));
  };
  const build = (part: Part, n: number, backs: readonly number[], scale: number) => { let c = 0; for (const [q, m] of TRIES) for (const back of backs) for (const s of [0.95, -0.95, 2.25, -2.25, 0, 3.4, -3.4]) { if (c >= n) return; const [x, z] = at(-back * g, s * g), i = add(part, x, z, turn, scale * g * q); if (firm(i, m)) { items.push(i); takes.push([x, z, 0.75 * g]); c++; } } };
  if (h.quality === 'great') build('beacon', 1, [0.5, 0.8, 1.2, 1.7, 2.3], 1);
  build('shed', k.sheds, [0.55, 0.8, 1.1, 1.5, 1.9, 2.4, 3, 3.6], h.quality === 'poor' ? 0.85 : 0.95);
  return { items, takes };
}

/**
 * The slip of a shipyard (#352): on the shore beside the quay, on none of `there`, which is what stands at the harbor and in its
 * town. `turns`: until it stands. Null when the shore has no room for it.
 */
export function slipLayout(l: Landing, site: HarborSite, view: View, there: readonly Item[], life: { readonly turns?: number; readonly burnt?: boolean } = {}): Item[] | null {
  const g = view.grow, tx = -l.dz, tz = l.dx;
  /** Broadside to the water that lies that way, but never edge on to the camera. */
  const facing = (dx: number, dz: number): number => { let t = Math.atan2(dx, -dz); while (t > Math.PI / 2) t -= Math.PI; while (t <= -Math.PI / 2) t += Math.PI; return t * 0.6; };
  const at = (x: number, z: number, dx: number, dz: number, k: number): Item | null => {
    const i: Item = { part: 'slip', x, z, turn: facing(dx, dz), scale: 0.95 * g * k, tone: 0.5 }, f = floorOf(i), y = f.map(([a, b]) => site.groundY(a, b));
    if (![...f, [x, z] as [number, number]].every(([a, b]) => site.dry(a, b)) || Math.max(...y) - Math.min(...y) > FOOT_KM * i.scale * 0.9 || site.road(x, z) < 0.5 + ROOM.slip[1] * i.scale || there.some(o => !o.to && clash(i, o))) return null;
    return [0.7, 1.1, 1.6, 2.2].some(d => site.wet(x + dx * d * g, z + dz * d * g)) ? i : null; // a ship built there has to reach the water
  };
  const spot = (): Item | null => {
    for (const k of [1, 0.8, 0.62]) for (const back of [0.6, 0.85, 1.15, 1.5, 2, 2.6]) for (const along of [1.5, -1.5, 2.1, -2.1, 2.8, -2.8, 3.5, -3.5, 4.3, -4.3, 5.2, -5.2, 6.1, -6.1]) { const i = at(l.x - l.dx * back * g + tx * along * g, l.z - l.dz * back * g + tz * along * g, l.dx, l.dz, k); if (i) return i; }
    // A narrow shore, or one with a town on it: the nearest bank round about that has room, whichever way its water lies.
    for (const k of [0.8, 0.6]) for (let r = 1.2; r <= 9; r += 0.4) for (let n = 0; n < 32; n++) { const a = (Math.PI * n) / 16, x = l.x + r * Math.cos(a), z = l.z + r * Math.sin(a); if (site.dry(x, z)) for (let m = 0; m < 8; m++) { const i = at(x, z, Math.cos((Math.PI * m) / 4), Math.sin((Math.PI * m) / 4), k); if (i) return i; } }
    return null;
  };
  const i = spot();
  if (!i) return null;
  if (life.burnt) return [-1, 1].map((d): Item => ({ ...i, part: 'char', x: i.x + d * 0.5 * i.scale })).concat({ ...i, part: 'smoke', turn: 0, scale: i.scale * 1.1 });
  if (life.turns === undefined) return [i];
  return life.turns > 2 ? [{ ...i, part: 'plot', scale: i.scale * 1.5 }] : [{ ...i, part: 'scaffold', scale: i.scale * 0.85 }];
}
