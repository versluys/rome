// Snow layer (Eric, Dec 22): in winter, a white cover on the hexes of the passes that close.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { SnowPass } from '../../../shared/hexmap';
import type { Rgba } from '../surveys';
import type { MapContext, MapLayer } from './layer';
import { hexFill } from './survey';

export class SnowLayer implements MapLayer {
  private readonly mat: StandardMaterial;
  private mesh: Mesh | null = null;
  private winter = false;
  private visible = true;

  constructor(private readonly ctx: MapContext, private readonly passes: readonly SnowPass[], private readonly radiusM: number) {
    const mat = this.mat = new StandardMaterial('mapSnowMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
  }

  private show(): void {
    if (this.winter && this.visible) this.mesh ??= hexFill(this.ctx, 'mapSnow', this.mat, new Map(this.passes.flatMap(p => p.hexes.map((h): [string, Rgba] => [h, [0.95, 0.97, 1, 0.8]]))), this.radiusM, 0.3);
    this.mesh?.setEnabled(this.winter && this.visible);
  }
  setWinter(on: boolean): void { this.winter = on; this.show(); }
  setVisible(on: boolean): void { this.visible = on; this.show(); }
  dispose(): void { this.mesh?.dispose(); this.mat.dispose(); }
}
