// What is under a screen point: a unit (by its banner or its nearest soldier) and the ground point.
import type { Scene } from '@babylonjs/core/scene';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Culling/ray';
import type { BannerMetadata } from '../soldiers/banners';
import type { BattleStateView, UnitView } from '../sim-view';

export interface PickResult { readonly unit?: UnitView | null; readonly point?: Vector3 }

function bannerUnit(md: unknown): UnitView | null {
  return md && typeof md === 'object' && 'unit' in md ? (md as BannerMetadata).unit : null;
}

/** Pick at scene pixel (px, py). A soldier counts if within 2.4 m of the ground point or of its line of sight at head height. */
export function pickAt(scene: Scene, cam: Camera, S: BattleStateView, px: number, py: number): PickResult {
  const pick = scene.pick(px, py, m => m.isPickable && m.isEnabled());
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
