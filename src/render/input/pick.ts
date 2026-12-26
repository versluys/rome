// What is under a screen point: a unit (by its banner or its nearest soldier) and the ground point.
import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, type Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Culling/ray';
import type { BannerMetadata } from '../soldiers/banners';
import type { BattleStateView, UnitView } from '../sim-view';

export interface PickResult { readonly unit?: UnitView | null; readonly point?: Vector3 }

function bannerUnit(md: unknown): UnitView | null {
  return md && typeof md === 'object' && 'unit' in md ? (md as BannerMetadata).unit : null;
}

/** The ground at scene pixel (px, py), whatever banners hang in front of it, or null for the sky. */
export function groundUnder(scene: Scene, px: number, py: number): { x: number; z: number } | null {
  const p = scene.pick(px, py, m => m.isPickable && m.isEnabled() && !bannerUnit(m.metadata))?.pickedPoint;
  return p ? { x: p.x, z: p.z } : null;
}

/** How far off a man a look may pass and still pick him: metres, plus this much per metre of distance (a fingertip far off). */
const BODY = 0.5, SPREAD_X = 0.014, SPREAD_Y = 0.006;

/**
 * The unit a look from eye level lands on (#227). From a drone the ground point under the cursor is
 * beside the man; from the ground it can be 100 m behind him. So this follows the ray over the field
 * and takes the first man it passes through, up to `reach` metres. Men of `skip` do not count: the
 * player looks out through his own unit.
 */
export function pickEyeLevel(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number, S: Pick<BattleStateView, 'soldiers'>, H: (x: number, z: number) => number, skip: UnitView | null): UnitView | null {
  const flat = Math.hypot(dx, dz); if (flat < 1e-6) return null;
  const ux = dx / flat, uz = dz / flat, slope = dy / flat;
  let best: UnitView | null = null, bt = reach + 1;
  for (const s of S.soldiers) {
    if (!s.alive || s.u === skip) continue;
    const rx = s.x - ox, rz = s.z - oz, t = rx * ux + rz * uz;
    if (t < 0.3 || t >= bt) continue;
    const mt = !!s.u.T.mounted, off = Math.abs(rx * uz - rz * ux);
    if (off > BODY * (mt ? 2 : 1) + t * SPREAD_X) continue;
    const y = oy + slope * t - H(s.x, s.z), m = t * SPREAD_Y;
    if (y < -m || y > (mt ? 2.7 : 2) + m) continue;
    bt = t; best = s.u;
  }
  return best;
}

/** First person: who the player stands in, and the height of the ground. */
export interface EyeLevel { readonly unit: UnitView; readonly H: (x: number, z: number) => number }

/** Pick at scene pixel (px, py). A soldier counts if within 2.4 m of the ground point or of its line of sight at head height. */
export function pickAt(scene: Scene, cam: Camera, S: BattleStateView, px: number, py: number, eye?: EyeLevel | null): PickResult {
  const pick = scene.pick(px, py, m => m.isPickable && m.isEnabled());
  if (eye) {
    const bu = bannerUnit(pick?.pickedMesh?.metadata), pt = pick?.hit && !bu ? pick.pickedPoint : null, r = scene.createPickingRay(px, py, Matrix.Identity(), cam);
    if (bu && bu !== eye.unit && (bu.state === 'ready' || bu.state === 'routing')) return { unit: bu };
    const o = r.origin, d = r.direction, reach = pt ? Math.hypot(pt.x - o.x, pt.z - o.z) : 400;
    const unit = pickEyeLevel(o.x, o.y, o.z, d.x, d.y, d.z, reach, S, eye.H, eye.unit);
    return pt ? { unit, point: pt } : { unit };
  }
  if (!pick || !pick.hit || !pick.pickedMesh || !pick.pickedPoint) return {};
  const bu = bannerUnit(pick.pickedMesh.metadata);
  if (bu) return { unit: bu.state === 'ready' || bu.state === 'routing' ? bu : null };
  const p = pick.pickedPoint, v = cam.position.subtract(p);
  const q = v.y > 0.01 ? p.add(v.scale(1.0 / v.y)) : p;
  let best = null as UnitView | null, bd = 2.4 * 2.4;
  for (const s of S.soldiers) {
    if (!s.alive) continue;
    const d = Math.min((s.x - p.x) ** 2 + (s.z - p.z) ** 2, (s.x - q.x) ** 2 + (s.z - q.z) ** 2);
    if (d < bd) { bd = d; best = s.u; }
  }
  return { unit: best, point: p };
}
