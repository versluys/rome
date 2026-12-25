// Base layer: the ground plane with the five states, the neighbouring states and Canada and Mexico
// painted into one texture (sea, then neighbours, then the five states). No state lines or state
// names (Eric, Dec 21).
// Since spiral 1 the relief layer covers the heightmap's extent; this plane sits under it and only
// shows in the margin beyond the heightmap, where the mist closes over it (mist.ts).
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Boundaries } from '../data';
import { decodeTopo, type Ring } from '../topo';
import type { Mist } from '../mist';
import { COLORS, FIVE_FIPS, GROUP, type MapContext, type MapLayer } from './layer';

export class BaseLayer implements MapLayer {
  private readonly ground: Mesh;
  private readonly tex: DynamicTexture;

  constructor(ctx: MapContext, bounds: Boundaries, mist: Mist, y = 0) {
    const { rect, scene } = ctx;
    const W = rect.maxX - rect.minX, H = rect.maxZ - rect.minZ;
    const maxTex = Math.min(scene.getEngine().getCaps().maxTextureSize, ctx.small ? 2048 : 4096);
    const th = maxTex, tw = Math.round((maxTex * W) / H);
    this.tex = new DynamicTexture('mapBase', { width: tw, height: th }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    this.tex.anisotropicFilteringLevel = 8;
    const g = this.tex.getContext() as CanvasRenderingContext2D;
    const toPx = (lon: number, lat: number): [number, number] => {
      const [x, z] = ctx.toWorld(lon, lat);
      return [((x - rect.minX) / W) * tw, ((rect.maxZ - z) / H) * th];
    };
    const path = (rings: Ring[]) => {
      for (const ring of rings) {
        ring.forEach(([lon, lat], i) => { const [x, y] = toPx(lon, lat); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.closePath();
      }
    };

    g.fillStyle = COLORS.sea;
    g.fillRect(0, 0, tw, th);

    // Neighbours first, as muted context.
    g.fillStyle = COLORS.otherLand;
    g.beginPath();
    for (const c of decodeTopo(bounds.northAmerica, 'countries')) if (c.id === 'CAN' || c.id === 'MEX') for (const p of c.polygons) path(p);
    const states = decodeTopo(bounds.states, 'states');
    for (const s of states) if (!FIVE_FIPS[s.id]) for (const p of s.polygons) path(p);
    g.fill('evenodd');

    g.fillStyle = COLORS.land;
    g.beginPath();
    for (const s of states) if (FIVE_FIPS[s.id]) for (const p of s.polygons) path(p);
    g.fill('evenodd');
    // The mist covers the same ground as this picture, in far fewer points, so it is drawn over it enlarged.
    const veil = mist.picture();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(veil, 0, 0, tw, th);
    veil.width = veil.height = 0;
    this.tex.update(true);

    this.ground = CreateGround('mapGround', { width: W, height: H }, scene);
    this.ground.position.set((rect.minX + rect.maxX) / 2, y, (rect.minZ + rect.maxZ) / 2);
    const mat = new StandardMaterial('mapGroundMat', scene);
    mat.disableLighting = true;
    mat.emissiveTexture = this.tex;
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    this.ground.material = mat;
    this.ground.isPickable = false;
    this.ground.renderingGroupId = GROUP.ground;
  }

  setVisible(on: boolean): void { this.ground.setEnabled(on); }
  dispose(): void { this.ground.material?.dispose(); this.tex.dispose(); this.ground.dispose(); }
}
