// Relief layer (issue #162): one ground mesh displaced by the pipeline's 16-bit heightmap, colored
// by each hex's terrain class shares, with snow on the high ground and soft hillshading lit from
// the north-west baked into its texture. The texture also carries the state borders and names, so
// they lie on the hills instead of floating over them.
//
// Shading is baked rather than lit in a shader: the page draws only when the camera moves, and a
// baked texture costs the phone nothing per frame beyond sampling one texture.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { HexGridFile, HexTerrain, HexTerrainFile, TerrainClass } from '../../../shared/hexmap';
import type { Boundaries } from '../data';
import type { Heightfield } from '../heightfield';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { decodeTopo, type Ring } from '../topo';
import { STATE_LABELS } from './base';
import { ALKALINE_COLOR, LAKE_COLOR, SHORE_COLOR, type LakeShape } from './lakes';
import { COLORS, FIVE_FIPS, GROUP, type MapContext, type MapLayer } from './layer';

/** Muted terrain palette (draft; Art may restyle). */
export const TERRAIN_COLORS: Record<TerrainClass, string> = {
  plains: '#b4a86a',
  hills: '#8e8a56',
  mountains: '#857767',
  forest: '#41593a',
  scrub: '#c7b38a',
  marsh: '#6e7346',
  lake: '#5f88a3',
};
export const TERRAIN_LABELS: Record<TerrainClass, string> = {
  plains: 'Plains', hills: 'Hills', mountains: 'Mountains', forest: 'Forest', scrub: 'Scrub', marsh: 'Marsh', lake: 'Lake',
};
const SNOW = '#eeede6';
/** Snow fades in between these heights (metres, 2 km cell means, so peaks run higher than shown). */
const SNOW_FROM = 2500, SNOW_FULL = 3000;
/** Land outside the five states: one neutral color, shaded but untinted, so the play area stands out. */
const OTHER_LAND = '#8f8a7b';
/** Light from the north-west, 40 degrees above the horizon. */
const LIGHT_AZIMUTH_DEG = 315, LIGHT_ALTITUDE_DEG = 40;
/** How far shading may darken (0 = flat) or brighten slopes; soft so colors still read on a phone. */
const SHADE_MIN = 0.5, SHADE_MAX = 1.2;
/** Blur radius (pixels of the 2 km heightmap) that softens the edges between hex colors. */
const TINT_BLUR_PX = 4;

/** Axial q, r from a hex id "q,r". */
const qr = (t: { id: string }): [number, number] => { const [q, r] = t.id.split(',').map(Number); return [q!, r!]; };

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * One color for a hex: its class shares blended in proportion. The lake share is left out by
 * default because the lake layer draws the real shorelines; a hex that is all lake keeps it.
 */
export function blendTerrain(t: HexTerrain, skipLake = true): [number, number, number] | null {
  let r = 0, g = 0, b = 0, sum = 0;
  for (const [cls, share] of Object.entries(t.terrain) as [TerrainClass, number][]) {
    if (skipLake && cls === 'lake') continue;
    const c = rgb(TERRAIN_COLORS[cls] ?? '#888888');
    r += c[0] * share; g += c[1] * share; b += c[2] * share; sum += share;
  }
  if (sum <= 0 && skipLake && t.terrain.lake) return blendTerrain(t, false);
  return sum > 0 ? [r / sum, g / sum, b / sum] : null;
}

/** Separable box blur of an RGB float image, weighted so pixels with no color do not pull others. */
function blurWeighted(rgbF: Float32Array, wgt: Float32Array, W: number, H: number, r: number): void {
  const tmp = new Float32Array(rgbF.length), tw = new Float32Array(wgt.length);
  const pass = (src: Float32Array, sw: Float32Array, dst: Float32Array, dw: Float32Array, horizontal: boolean) => {
    const n = horizontal ? W : H, lines = horizontal ? H : W;
    for (let l = 0; l < lines; l++) {
      const idx = (k: number) => (horizontal ? l * W + k : k * W + l);
      let sr = 0, sg = 0, sb = 0, sww = 0;
      for (let k = -r; k <= r; k++) {
        if (k < 0 || k >= n) continue;
        const i = idx(k), w = sw[i]!;
        sr += src[3 * i]! * w; sg += src[3 * i + 1]! * w; sb += src[3 * i + 2]! * w; sww += w;
      }
      for (let k = 0; k < n; k++) {
        const o = idx(k);
        dw[o] = sww;
        if (sww > 0) { dst[3 * o] = sr / sww; dst[3 * o + 1] = sg / sww; dst[3 * o + 2] = sb / sww; }
        const add = k + r + 1, sub = k - r;
        if (add < n) { const i = idx(add), w = sw[i]!; sr += src[3 * i]! * w; sg += src[3 * i + 1]! * w; sb += src[3 * i + 2]! * w; sww += w; }
        if (sub >= 0) { const i = idx(sub), w = sw[i]!; sr -= src[3 * i]! * w; sg -= src[3 * i + 1]! * w; sb -= src[3 * i + 2]! * w; sww -= w; }
      }
    }
  };
  pass(rgbF, wgt, tmp, tw, true);
  // Second pass weights by presence only, so the result is a plain average of colored neighbours.
  for (let i = 0; i < tw.length; i++) tw[i] = tw[i]! > 1e-6 ? 1 : 0;
  pass(tmp, tw, rgbF, wgt, false);
}

export class ReliefLayer implements MapLayer {
  private mesh: Mesh | null = null;
  private tex: DynamicTexture | null = null;
  private readonly mat: StandardMaterial;
  /** The shaded, tinted ground at heightmap resolution, kept so overlays can be repainted cheaply. */
  private base: HTMLCanvasElement | null = null;
  private grid: HexGridFile | null = null;
  private terrain: HexTerrainFile | null = null;
  private walls = true;
  private states: ReturnType<typeof decodeTopo> | null = null;

  constructor(private readonly ctx: MapContext, private readonly hf: Heightfield, private readonly bounds: Boundaries, private readonly lakes: LakeShape[] = []) {
    this.mat = new StandardMaterial('mapReliefMat', ctx.scene);
    this.mat.disableLighting = true;
    this.mat.diffuseColor = Color3.Black();
    this.mat.specularColor = Color3.Black();
    this.mat.backFaceCulling = false;
    this.buildMesh();
  }

  /** Vertex grid: every heightmap pixel on desktop, every second one on a phone (328 x 511). */
  private buildMesh(): void {
    const hf = this.hf, step = this.ctx.small ? 2 : 1;
    const nx = Math.ceil(hf.width / step), nz = Math.ceil(hf.height / step);
    const positions = new Float32Array(nx * nz * 3), uvs = new Float32Array(nx * nz * 2);
    let p = 0, t = 0;
    for (let jj = 0; jj < nz; jj++) {
      const j = Math.min(hf.height - 1, jj * step);
      for (let ii = 0; ii < nx; ii++) {
        const i = Math.min(hf.width - 1, ii * step);
        positions[p++] = hf.west + (i + 0.5) * hf.cellKm;
        positions[p++] = (hf.at(i, j) / 1000) * hf.exaggeration;
        positions[p++] = hf.north - (j + 0.5) * hf.cellKm;
        uvs[t++] = (i + 0.5) / hf.width;
        uvs[t++] = 1 - (j + 0.5) / hf.height;
      }
    }
    const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      indices[k++] = a; indices[k++] = b; indices[k++] = c;
      indices[k++] = b; indices[k++] = d; indices[k++] = c;
    }
    const mesh = new Mesh('mapRelief', this.ctx.scene);
    const vd = new VertexData();
    vd.positions = positions; vd.uvs = uvs; vd.indices = indices;
    vd.applyToMesh(mesh);
    mesh.material = this.mat;
    mesh.isPickable = false;
    mesh.renderingGroupId = GROUP.ground;
    mesh.freezeWorldMatrix();
    this.mesh = mesh;
  }

  /** Paint the texture for one hex size's terrain (the tint follows the hexes, so it changes with the size). */
  setTerrain(grid: HexGridFile, terrain: HexTerrainFile): void {
    const hf = this.hf, W = hf.width, H = hf.height, N = W * H;
    const scene = this.ctx.scene;

    // Five-state mask, drawn at heightmap resolution. Reading a drawn mask back is fine; only the
    // heights must never go through a canvas.
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = W; maskCanvas.height = H;
    const mg = maskCanvas.getContext('2d', { willReadFrequently: true })!;
    const toPxAt = (scale: number) => (lon: number, lat: number): [number, number] => {
      const [x, z] = this.ctx.toWorld(lon, lat);
      return [((x - hf.west) / hf.cellKm) * scale, ((hf.north - z) / hf.cellKm) * scale];
    };
    const states = decodeTopo(this.bounds.states, 'states');
    const pathRings = (g: CanvasRenderingContext2D, rings: Ring[], toPx: (lon: number, lat: number) => [number, number]) => {
      for (const ring of rings) {
        ring.forEach(([lon, lat], i) => { const [x, y] = toPx(lon, lat); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.closePath();
      }
    };
    mg.fillStyle = '#000'; mg.fillRect(0, 0, W, H);
    mg.fillStyle = '#fff';
    mg.beginPath();
    for (const s of states) if (FIVE_FIPS[s.id]) for (const poly of s.polygons) pathRings(mg, poly, toPxAt(1));
    mg.fill('evenodd');
    const mask = mg.getImageData(0, 0, W, H).data;

    // Hex tint per pixel, then blurred so hex edges do not show as color steps.
    const byId = new Map<string, HexTerrain>();
    for (const h of terrain.hexes) byId.set(h.id, h);
    const hexColor = new Map<string, [number, number, number] | null>();
    const R = grid.meta.radiusM;
    const tint = new Float32Array(N * 3), wgt = new Float32Array(N);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i;
      if (hf.sea[o]) continue;
      const [q, r] = hexAt((hf.west + (i + 0.5) * hf.cellKm) * 1000, (hf.north - (j + 0.5) * hf.cellKm) * 1000, R);
      const id = `${q},${r}`;
      let c = hexColor.get(id);
      if (c === undefined) { const rec = byId.get(id); c = rec ? blendTerrain(rec) : null; hexColor.set(id, c); }
      if (!c) continue;
      tint[3 * o] = c[0]; tint[3 * o + 1] = c[1]; tint[3 * o + 2] = c[2]; wgt[o] = 1;
    }
    blurWeighted(tint, wgt, W, H, TINT_BLUR_PX);

    // Hillshade from the exaggerated surface.
    const az = (LIGHT_AZIMUTH_DEG * Math.PI) / 180, alt = (LIGHT_ALTITUDE_DEG * Math.PI) / 180;
    const lx = Math.sin(az) * Math.cos(alt), ly = Math.cos(az) * Math.cos(alt), lz = Math.sin(alt);
    const zf = hf.exaggeration / (2 * hf.meta.cellM);
    const sea = rgb(COLORS.sea), other = rgb(OTHER_LAND), snow = rgb(SNOW);
    const img = new ImageData(W, H);
    const px = img.data;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i;
      let r: number, g: number, b: number;
      if (hf.sea[o]) { [r, g, b] = sea; }
      else {
        const m = hf.metres[o]!;
        if (mask[4 * o]! > 127 && wgt[o]! > 0) { r = tint[3 * o]!; g = tint[3 * o + 1]!; b = tint[3 * o + 2]!; }
        else [r, g, b] = other;
        if (m > SNOW_FROM) {
          const f = Math.min(1, (m - SNOW_FROM) / (SNOW_FULL - SNOW_FROM)) * 0.85;
          r += (snow[0] - r) * f; g += (snow[1] - g) * f; b += (snow[2] - b) * f;
        }
        // Slope: east and north gradients of the drawn surface; the normal is (-dx, -dy, 1).
        const dx = (hf.at(i + 1, j) - hf.at(i - 1, j)) * zf, dy = (hf.at(i, j - 1) - hf.at(i, j + 1)) * zf;
        const lambert = (-dx * lx - dy * ly + lz) / Math.sqrt(dx * dx + dy * dy + 1);
        const shade = Math.min(SHADE_MAX, Math.max(SHADE_MIN, 0.45 + 0.55 * (lambert / lz)));
        r *= shade; g *= shade; b *= shade;
      }
      px[4 * o] = r; px[4 * o + 1] = g; px[4 * o + 2] = b; px[4 * o + 3] = 255;
    }

    const src = document.createElement('canvas');
    src.width = W; src.height = H;
    src.getContext('2d')!.putImageData(img, 0, 0);
    this.base = src; this.grid = grid; this.terrain = terrain;
    this.paint();
  }

  /** Show or hide the impassable shading and pass outlines (repaints the texture). */
  setWalls(on: boolean): void {
    if (on === this.walls) return;
    this.walls = on;
    this.paint();
  }

  /** Upscale the base onto the texture, then draw lakes, walls, borders and names over it, sharp. */
  private paint(): void {
    const src = this.base, grid = this.grid, terrain = this.terrain;
    if (!src || !grid || !terrain) return;
    const hf = this.hf, H = hf.height, W = hf.width, scene = this.ctx.scene;
    const maxTex = Math.min(scene.getEngine().getCaps().maxTextureSize, this.ctx.small ? 2048 : 4096);
    const S = Math.max(1, Math.min(4, Math.floor(maxTex / H)));
    const tw = W * S, th = H * S;
    let tex = this.tex;
    if (!tex || tex.getSize().width !== tw || tex.getSize().height !== th) {
      tex?.dispose();
      tex = new DynamicTexture('mapRelief', { width: tw, height: th }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
      tex.anisotropicFilteringLevel = 8;
      tex.wrapU = Texture.CLAMP_ADDRESSMODE; tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    }
    const g = tex.getContext() as CanvasRenderingContext2D;
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, tw, th);

    const toPxAt = (scale: number) => (lon: number, lat: number): [number, number] => {
      const [x, z] = this.ctx.toWorld(lon, lat);
      return [((x - hf.west) / hf.cellKm) * scale, ((hf.north - z) / hf.cellKm) * scale];
    };
    const states = (this.states ??= decodeTopo(this.bounds.states, 'states'));
    const pathRings = (rings: Ring[], toPx: (lon: number, lat: number) => [number, number]) => {
      for (const ring of rings) {
        ring.forEach(([lon, lat], i) => { const [x, y] = toPx(lon, lat); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.closePath();
      }
    };
    const toPx = toPxAt(S), pxPerKm = S / hf.cellKm;
    // Projected metres (lakes, hexes) to texture pixels.
    const mx = (x: number) => ((x / 1000 - hf.west) / hf.cellKm) * S, my = (y: number) => ((hf.north - y / 1000) / hf.cellKm) * S;

    if (this.walls) this.paintWalls(g, grid, terrain, mx, my, pxPerKm);
    // Lakes (over the walls, so water inside a wall reads as water): under the lake mesh, with a dark shore rim that shows just outside it.
    g.lineJoin = 'round';
    for (const lake of this.lakes) {
      g.beginPath();
      for (const poly of lake.rec.polygons) for (const ring of poly) {
        ring.forEach(([x, y], i) => { if (i) g.lineTo(mx(x), my(y)); else g.moveTo(mx(x), my(y)); });
        g.closePath();
      }
      g.fillStyle = lake.rec.class === 'alkaline' ? ALKALINE_COLOR : LAKE_COLOR;
      g.strokeStyle = SHORE_COLOR;
      g.globalAlpha = 0.85;
      g.lineWidth = Math.max(1.5, pxPerKm * 0.9);
      g.stroke();
      g.globalAlpha = 1;
      g.fill('evenodd');
    }


    g.lineJoin = 'round';
    g.strokeStyle = COLORS.stateLine;
    g.globalAlpha = 0.8;
    g.lineWidth = Math.max(1.5, pxPerKm * 1.2);
    for (const s of states) if (FIVE_FIPS[s.id]) { g.beginPath(); for (const poly of s.polygons) pathRings(poly, toPx); g.stroke(); }
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(40,30,18,0.55)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fontPx = Math.round(pxPerKm * 34);
    g.font = `700 ${fontPx}px Cinzel, Georgia, serif`;
    (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${Math.round(fontPx * 0.25)}px`;
    for (const [name, lon, lat] of STATE_LABELS) { const [x, y] = toPx(lon, lat); g.fillText(name, x, y); }
    g.restore();
    tex.update(true);
    this.tex = tex;
    this.mat.emissiveTexture = tex;
  }

  /**
   * Impassable hexes: darkened, hatched on the diagonal, and walled with a dark line wherever they
   * meet passable ground. Pass hexes (on a named pass route) get a gold inset outline and a light
   * wash, so the openings in a wall stand out.
   */
  private paintWalls(g: CanvasRenderingContext2D, grid: HexGridFile, terrain: HexTerrainFile, mx: (x: number) => number, my: (y: number) => number, pxPerKm: number): void {
    const R = grid.meta.radiusM;
    const byId = new Map(terrain.hexes.map(t => [t.id, t]));
    const blocked = (q: number, r: number) => byId.get(`${q},${r}`)?.impassable === true;
    const walls = terrain.hexes.filter(t => t.impassable), passes = terrain.hexes.filter(t => t.passes?.length);
    const hexPath = (q: number, r: number, scale: number) => {
      const [cx, cy] = hexCenter(q, r, R);
      hexCorners(cx, cy, R * scale).forEach(([x, y], i) => { if (i) g.lineTo(mx(x), my(y)); else g.moveTo(mx(x), my(y)); });
      g.closePath();
    };
    if (walls.length) {
      g.beginPath();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of walls) {
        const [q, r] = qr(t);
        hexPath(q, r, 1.001);
        const [cx, cy] = hexCenter(q, r, R);
        x0 = Math.min(x0, mx(cx - R)); x1 = Math.max(x1, mx(cx + R)); y0 = Math.min(y0, my(cy + R)); y1 = Math.max(y1, my(cy - R));
      }
      g.fillStyle = 'rgba(28,18,10,0.34)';
      g.fill();
      g.save();
      g.clip();
      const step = pxPerKm * 7;
      g.strokeStyle = 'rgba(20,12,6,0.38)';
      g.lineWidth = Math.max(1, pxPerKm * 1.6);
      g.beginPath();
      for (let k = x0 - (y1 - y0); k < x1; k += step) { g.moveTo(k, y1); g.lineTo(k + (y1 - y0), y0); }
      g.stroke();
      g.restore();
      // The wall line: hex edges between an impassable hex and any passable one.
      g.beginPath();
      for (const t of walls) {
        const [cx, cy] = hexCenter(...qr(t), R);
        const cs = hexCorners(cx, cy, R);
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i + Math.PI / 6, d = R * Math.sqrt(3);
          const [nq, nr] = hexAt(cx + d * Math.cos(a), cy + d * Math.sin(a), R);
          if (blocked(nq, nr)) continue;
          const p = cs[i]!, q = cs[(i + 1) % 6]!;
          g.moveTo(mx(p[0]), my(p[1])); g.lineTo(mx(q[0]), my(q[1]));
        }
      }
      g.strokeStyle = 'rgba(24,14,6,0.9)';
      g.lineWidth = Math.max(2, pxPerKm * 2.2);
      g.lineCap = 'round';
      g.stroke();
    }
    if (passes.length) {
      g.beginPath();
      for (const t of passes) hexPath(...qr(t), 0.86);
      g.fillStyle = 'rgba(255,214,110,0.16)';
      g.fill();
      g.strokeStyle = 'rgba(255,207,90,0.95)';
      g.lineWidth = Math.max(1.5, pxPerKm * 1.6);
      g.setLineDash([pxPerKm * 5, pxPerKm * 3]);
      g.stroke();
      g.setLineDash([]);
    }
  }

  setVisible(on: boolean): void { this.mesh?.setEnabled(on); }
  dispose(): void { this.mesh?.dispose(); this.tex?.dispose(); this.mat.dispose(); }
}
