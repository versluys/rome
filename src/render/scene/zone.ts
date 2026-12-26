// The part of the field where the player may set up his army (#124): a thin wash of gold on the ground with a brighter
// band along its edge. It follows the ground as it is drawn. The band turns to ember while he drags a unit out of it.
import type { Scene } from '@babylonjs/core/scene';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { DeployZone } from '../../shared/battle';
import { within, type Outline } from '../input/placing';

type HeightFn = (x: number, z: number) => number;
/** Metres: between the points of the sheet, width of the band, height over the ground. */
const STEP = 3, BAND = 1.6, LIFT = 0.22;
export const ZONE_GOLD = new Color3(1, 0.83, 0.45), ZONE_EMBER = new Color3(0.93, 0.42, 0.17);

/** Lines across a side of the zone: its edge, the inner edge of the band, and steps between. */
export function cuts(a: number, b: number): number[] {
  const lo = a + BAND, hi = b - BAND, n = Math.max(1, Math.ceil((hi - lo) / STEP));
  return [a, ...Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n), b];
}

/** The sheet over the zone, lying on H: the wash or the band. `may`: the part of it that is his; where a wall ends it, the wall is the edge. */
export function zoneSheet(o: DeployZone, may: Outline, H: HeightFn, band: boolean): VertexData {
  const xs = cuts(o.x1, o.x2), zs = cuts(o.z1, o.z2), positions: number[] = [], indices: number[] = [], w = xs.length;
  for (const z of zs) for (const x of xs) positions.push(x, H(x, z) + LIFT, z);
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) {
    if (band !== (i === 0 || j === 0 || i === w - 2 || j === zs.length - 2) || !within(may, (xs[i]! + xs[i + 1]!) / 2, (zs[j]! + zs[j + 1]!) / 2)) continue;
    const k = j * w + i; indices.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
  }
  const d = new VertexData(); d.positions = positions; d.indices = indices; return d;
}

export class ZoneMark {
  private readonly mats: readonly [StandardMaterial, StandardMaterial];
  private meshes: Mesh[] = [];

  constructor(private readonly scene: Scene) {
    const mat = (name: string, alpha: number): StandardMaterial => {
      const m = new StandardMaterial(name, scene);
      m.emissiveColor = ZONE_GOLD; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      m.disableLighting = true; m.alpha = alpha; m.backFaceCulling = false; m.zOffset = -2; m.disableDepthWrite = true;
      return m;
    };
    this.mats = [mat('zoneWash', 0.2), mat('zoneBand', 0.8)];
  }

  show(o: DeployZone, may: Outline, H: HeightFn): void {
    this.hide();
    this.meshes = this.mats.map((m, i) => {
      const mesh = new Mesh('zone' + i, this.scene);
      zoneSheet(o, may, H, i === 1).applyToMesh(mesh);
      mesh.material = m; mesh.isPickable = false; return mesh;
    });
  }
  /** He is dragging a unit out of it. */
  warn(on: boolean): void { this.mats[1].emissiveColor = on ? ZONE_EMBER : ZONE_GOLD; }
  hide(): void { for (const m of this.meshes) m.dispose(); this.meshes = []; this.warn(false); }
}
