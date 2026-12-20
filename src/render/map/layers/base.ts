// Base layer: the ground plane with the five states, the neighbouring states and Canada and Mexico
// painted into one texture (sea, then neighbours, then the five states, then their borders).
// Since spiral 1 the relief layer covers the heightmap's extent; this plane sits under it and only
// shows in the margin beyond the heightmap.
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Boundaries } from '../data';
import { decodeTopo, type Ring } from '../topo';
import { COLORS, FIVE_FIPS, GROUP, type MapContext, type MapLayer } from './layer';

/** State labels, placed by hand near each state's middle. */
export const STATE_LABELS: [string, number, number][] = [
  ['WASHINGTON', -120.4, 47.3], ['OREGON', -120.6, 43.8], ['CALIFORNIA', -119.9, 37.2],
  ['NEVADA', -116.8, 39.0], ['IDAHO', -114.9, 43.4],
];

export class BaseLayer implements MapLayer {
  private readonly ground: Mesh;
  private readonly tex: DynamicTexture;

  constructor(ctx: MapContext, bounds: Boundaries, y = 0) {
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
    const pxPerKm = th / H;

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

    // Borders, thick enough to read when zoomed out; the border layer adds crisp lines on top.
    g.lineJoin = 'round';
    g.strokeStyle = COLORS.stateLine;
    g.lineWidth = Math.max(1.5, pxPerKm * 1.6);
    for (const s of states) if (FIVE_FIPS[s.id]) { g.beginPath(); for (const p of s.polygons) path(p); g.stroke(); }

    g.fillStyle = COLORS.label;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fontPx = Math.round(pxPerKm * 40);
    g.font = `700 ${fontPx}px Cinzel, Georgia, serif`;
    // Wide letter spacing, where the browser's canvas supports it (Chrome, Safari 17+).
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.round(fontPx * 0.25)}px`;
    for (const [name, lon, lat] of STATE_LABELS) {
      const [x, y] = toPx(lon, lat);
      g.fillText(name, x, y);
    }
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
