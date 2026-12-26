// Setting up the army before a battle (#124): where the units go when the player drags them, as plain functions so that
// they can be tested without a browser. The sim has the last word on every place (SimApi.placeAt); what is worked out here
// is how a group keeps its shape at the edge of the zone, and which part of a drawn line lies inside it.
// placer.ts turns drags into these calls, actions.ts turns the answers into orders.
import type { DeployZone, Wall } from '../../shared/battle';
import { formSpacing, type Placement } from './formation-drag';
import type { UnitView } from '../sim-view';

/** A unit on the field: the middle of its ranks and files. */
export interface Spot { readonly id: number; readonly x: number; readonly z: number }
/** The sim's answer for a unit: where it would really stand, or null when there is no such place. */
export type PlaceAt = (id: number, x: number, z: number, face?: number) => { readonly x: number; readonly z: number } | null;

export const spotOf = (u: Pick<UnitView, 'id' | 'cx' | 'cz'>): Spot => ({ id: u.id, x: u.cx, z: u.cz });

/** The corners of the ground where a side may set up, in order round it. It has no dents. */
export type Outline = readonly (readonly [number, number])[];
/**
 * The zone as it is shown. It is a rectangle, but a city's wall may cut its corners off (#301): the ground beyond each wall
 * that crosses it, seen from `home` where the army stands, is not his. The sim keeps units off that ground by itself.
 */
export function outlineOf(o: DeployZone, walls: readonly Wall[], home: { readonly x: number; readonly z: number }): Outline {
  let out: Outline = [[o.x1, o.z1], [o.x2, o.z1], [o.x2, o.z2], [o.x1, o.z2]];
  for (const w of walls) {
    if (!crosses(w, o)) continue;
    const side = (x: number, z: number): number => (w.x2 - w.x1) * (z - w.z1) - (w.z2 - w.z1) * (x - w.x1), mine = Math.sign(side(home.x, home.z)), next: [number, number][] = [];
    out.forEach(([x, z], i) => {
      const [px, pz] = out[(i + out.length - 1) % out.length]!, a = side(px, pz) * mine, b = side(x, z) * mine;
      if (a * b < 0) { const t = a / (a - b); next.push([px + (x - px) * t, pz + (z - pz) * t]); }
      if (b >= 0) next.push([x, z]);
    });
    out = next;
  }
  return out;
}
export const within = (o: Outline, x: number, z: number): boolean => {
  let sign = 0;
  return o.every(([x1, z1], i) => { const [x2, z2] = o[(i + 1) % o.length]!, s = (x2 - x1) * (z - z1) - (z2 - z1) * (x - x1); if (Math.abs(s) < 1e-6) return true; if (!sign) sign = Math.sign(s); return Math.sign(s) === sign; });
};
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** The part of a wanted move that keeps every one of these units in the zone, so that a group stops at the edge as one. */
export function shiftInside(us: readonly Spot[], dx: number, dz: number, o: DeployZone): [number, number] {
  const along = (d: number, lo: number, hi: number, at: readonly number[]): number => {
    const a = lo - Math.min(...at), b = hi - Math.max(...at);
    return a > b ? clamp(d, Math.min(0, a), Math.max(0, b)) : clamp(d, a, b);
  };
  return us.length ? [along(dx, o.x1, o.x2, us.map(u => u.x)), along(dz, o.z1, o.z2, us.map(u => u.z))] : [0, 0];
}

/** How near the edge of the zone a correction by the sim counts as the edge holding a unit back, metres. */
const EDGE = 40;
/**
 * Move units together by (dx, dz). At the edge of the zone the whole group stops, so its shape holds. Ground that no unit can
 * enter is different: only the units it stops step aside. A unit with no place to go stays where it is.
 */
export function seatShift(us: readonly Spot[], dx: number, dz: number, o: DeployZone, at: PlaceAt): Spot[] {
  let [mx, mz] = shiftInside(us, dx, dz, o);
  const seat = (): Spot[] => us.map(u => { const p = at(u.id, u.x + mx, u.z + mz); return p ? { id: u.id, x: p.x, z: p.z } : u; });
  let out = seat();
  for (let go = 0; go < 3 && us.length > 1; go++) {
    // The sim holds a wide block farther from the edge than a narrow one: whoever is held back most holds back all.
    let px = 0, pz = 0;
    out.forEach((p, i) => {
      const x = us[i]!.x + mx, z = us[i]!.z + mz, cx = p.x - x, cz = p.z - z;
      if ((cx > 0 && x - o.x1 < EDGE) || (cx < 0 && o.x2 - x < EDGE)) { if (Math.abs(cx) > Math.abs(px)) px = cx; }
      if ((cz > 0 && z - o.z1 < EDGE) || (cz < 0 && o.z2 - z < EDGE)) { if (Math.abs(cz) > Math.abs(pz)) pz = cz; }
    });
    if (Math.hypot(px, pz) < 0.05) break;
    mx += px; mz += pz; out = seat();
  }
  return out;
}

/** The share of the line from a to b that lies in the zone, from and to, or null when none does. */
function shareInside(ax: number, az: number, bx: number, bz: number, o: DeployZone): [number, number] | null {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - o.x1], [dx, o.x2 - ax], [-dz, az - o.z1], [dz, o.z2 - az]] as const) {
    if (p === 0) { if (q < 0) return null; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t0 > t1 ? null : [t0, t1];
}
const crosses = (w: Wall, o: DeployZone): boolean => !!shareInside(w.x1, w.z1, w.x2, w.z2, o);

/** The part of a drawn line inside the zone. A line that never enters it lies along the nearest edge. */
export function lineInside(ax: number, az: number, bx: number, bz: number, o: DeployZone): [number, number, number, number] {
  const t = shareInside(ax, az, bx, bz, o), dx = bx - ax, dz = bz - az;
  if (!t) return [clamp(ax, o.x1, o.x2), clamp(az, o.z1, o.z2), clamp(bx, o.x1, o.x2), clamp(bz, o.z1, o.z2)];
  return [ax + dx * t[0], az + dz * t[0], ax + dx * t[1], az + dz * t[1]];
}

/** The placements of a drawn line where the sim would really put them. */
export function seatLine(ps: readonly Placement[], at: PlaceAt): Placement[] {
  return ps.flatMap(p => { const s = at(p.id, p.x, p.z, p.face); return s ? [{ ...p, x: s.x, z: s.z }] : []; });
}

/** The ground a unit covers where it is put, for the drag preview: as it stands now, facing the way it faces. */
export function blockAt(u: UnitView, x: number, z: number): Placement {
  const f = formSpacing(u.form, u.loose), n = Math.max(1, u.n), files = Math.min(n, u.curFiles || u.files), sp = u.T.sp * f.sp, rk = u.T.rk * f.rk;
  return { id: u.id, x, z, face: u.a, files, width: files * sp, depth: Math.ceil(n / files) * rk };
}

/** How far from the spot he points at a unit may land before a line shows the way to it, metres. */
const FAR = 8;
/** The units that will land well away from where he drags them, as on steep ground (#124): from the spot he asks for to the spot they get. */
export function strays(us: readonly Spot[], got: readonly Spot[], dx: number, dz: number, may: Outline): [from: Spot, to: Spot][] {
  return us.map((u, i): [Spot, Spot] => [{ id: u.id, x: u.x + dx, z: u.z + dz }, got[i]!]).filter(([a, b]) => within(may, a.x, a.z) && Math.hypot(a.x - b.x, a.z - b.z) > FAR);
}

/** Whether a finger at (x, y) is on one of these screen points, give or take `reach` pixels. */
export function touches(pts: Iterable<readonly [number, number] | null>, x: number, y: number, reach: number): boolean {
  for (const p of pts) if (p && Math.hypot(p[0] - x, p[1] - y) <= reach) return true;
  return false;
}
