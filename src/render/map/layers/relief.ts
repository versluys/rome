// Relief layer (issues #162, #189): the ground. The heightmap (500 m) shapes it, in square tiles that
// are full detail near the camera and thinned toward the horizon. Its picture comes from the
// pipeline's shading and ground cover: one overview texture for the whole map, and close in, a texture
// per tile at 125 m a pixel with finer grain worked in, fetched and painted as the camera arrives.
// Walls and passes are painted into both, so they lie on the hills instead of floating over them.
//
// Shading is baked rather than lit in a shader: the page draws only when the camera moves, and a
// baked texture costs the phone nothing per frame beyond sampling it.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { HexGridFile, HexTerrainFile, TerrainClass } from '../../../shared/hexmap';
import type { Heightfield } from '../heightfield';
import { addGrain, mix, prepareGrain, type GroundPixels, type GroundSource } from '../ground';
import type { Mist } from '../mist';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { GROUP, type MapContext, type MapLayer } from './layer';

/** Colors for the terrain classes on the hex card. */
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
/** Far tiles keep one vertex in this many heightmap pixels. */
const FAR_STEP = 4;
/** Rows of a tile's picture mixed in one step. */
const ROWS = 48;
/** A tile's shape is drawn in full once one heightmap pixel covers about this many screen pixels at its distance. */
const FULL_AT_PX = 1.2;
/** Tiles hang a skirt this deep (km) below their edges, so no gap shows where a full tile meets a thinned one. */
const SKIRT_KM = 2.5;
/** A tile gets its own 125 m picture once one overview pixel covers this many device pixels, and grain at twice the size once one 125 m pixel does. */
const PICTURE_AT_PX = 0.55, GRAIN_AT_PX = 0.7;
/** Most tiles holding each kind of picture at once (graphics memory: about 1.4 MB and 5.6 MB each). */
const MAX_PLAIN = 110, MAX_PLAIN_SMALL = 44, MAX_GRAIN = 32, MAX_GRAIN_SMALL = 12;

/** Axial q, r from a hex id "q,r". */
const qr = (t: { id: string }): [number, number] => { const [q, r] = t.id.split(',').map(Number); return [q!, r!]; };

type Detail = 0 | 1 | 2; // overview, 125 m, 125 m with grain
interface Tile {
  col: number; row: number; i0: number; j0: number; i1: number; j1: number;
  /** Centre, km. */
  x: number; z: number;
  far: Mesh; full: Mesh | null; near: boolean;
  /** Distance from the camera to the tile's near edge at the last move, km. */
  dist: number;
  want: Detail; has: Detail; busy: boolean;
  mat: StandardMaterial | null;
}
/** Where a picture lies, for painting on it: world km to pixels. */
interface Frame { mx: (xM: number) => number; my: (yM: number) => number; pxPerKm: number; x0: number; x1: number; z0: number; z1: number }

export class ReliefLayer implements MapLayer {
  private readonly tiles: Tile[] = [];
  /** The whole map as one thinned mesh, drawn alone when no tile needs detail (one draw call). */
  private readonly whole: Mesh;
  private readonly mat: StandardMaterial;
  private readonly tileKm: number;
  /** Heightmap pixels along one side of a tile. */
  private readonly span: number;
  private grid: HexGridFile | null = null;
  private terrain: HexTerrainFile | null = null;
  private walls = true;
  private visible = true;
  private loading = 0;
  private readonly ready: { tile: Tile; px: GroundPixels; detail: Detail; stamp: number }[] = [];
  private stamp = 0;
  private painted = 0;
  /** The picture being painted now, in steps, and the tiles whose full shape is still to be made. */
  private painting: Generator<void, boolean> | null = null; private shapes: Tile[] = [];

  constructor(private readonly ctx: MapContext, private readonly hf: Heightfield, private readonly source: GroundSource, private readonly mist: Mist) {
    this.mat = this.unlit('mapReliefMat');
    this.tileKm = (source.index.cellM * source.index.tilePx) / 1000;
    this.span = Math.round(this.tileKm / hf.cellKm);
    this.whole = this.patch('mapWhole', 0, 0, hf.width - 1, hf.height - 1, ctx.small ? FAR_STEP * 2 : FAR_STEP);
    for (let j0 = 0, row = 0; j0 < hf.height - 1; j0 += this.span, row++) for (let i0 = 0, col = 0; i0 < hf.width - 1; i0 += this.span, col++) {
      const i1 = Math.min(hf.width - 1, i0 + this.span), j1 = Math.min(hf.height - 1, j0 + this.span);
      this.tiles.push({
        col, row, i0, j0, i1, j1, x: hf.west + ((i0 + i1) / 2) * hf.cellKm, z: hf.north - ((j0 + j1) / 2) * hf.cellKm,
        far: this.patch(`mapFar${col},${row}`, i0, j0, i1, j1, FAR_STEP), full: null, near: false, dist: Infinity, want: 0, has: 0, busy: false, mat: null,
      });
    }
    this.show();
  }

  private unlit(name: string): StandardMaterial {
    const m = new StandardMaterial(name, this.ctx.scene);
    m.disableLighting = true;
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.backFaceCulling = false;
    return m;
  }

  /** A ground mesh over heightmap pixels i0..i1, j0..j1 (inclusive), one vertex every `step` pixels and always one on the last, with a skirt around it. */
  private patch(name: string, i0: number, j0: number, i1: number, j1: number, step: number): Mesh {
    const hf = this.hf;
    // One extra vertex all round: the edge again, lowered, which makes the skirt.
    const nx = Math.ceil((i1 - i0) / step) + 3, nz = Math.ceil((j1 - j0) / step) + 3;
    const positions = new Float32Array(nx * nz * 3), uvs = new Float32Array(nx * nz * 2), uvs2 = new Float32Array(nx * nz * 2);
    let p = 0, t = 0;
    for (let jj = 0; jj < nz; jj++) {
      const j = Math.min(j1, j0 + Math.max(0, jj - 1) * step), rim = jj === 0 || jj === nz - 1;
      for (let ii = 0; ii < nx; ii++) {
        const i = Math.min(i1, i0 + Math.max(0, ii - 1) * step);
        positions[p++] = hf.west + (i + 0.5) * hf.cellKm;
        positions[p++] = (hf.at(i, j) / 1000) * hf.exaggeration - (rim || ii === 0 || ii === nx - 1 ? SKIRT_KM : 0);
        positions[p++] = hf.north - (j + 0.5) * hf.cellKm;
        // Pictures run north to south, so v grows southward. The second set spans the tile's own picture.
        uvs[t] = (i + 0.5) / hf.width; uvs2[t] = (i + 0.5 - i0) / this.span; t++;
        uvs[t] = (j + 0.5) / hf.height; uvs2[t] = (j + 0.5 - j0) / this.span; t++;
      }
    }
    const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      indices[k++] = a; indices[k++] = b; indices[k++] = c;
      indices[k++] = b; indices[k++] = d; indices[k++] = c;
    }
    const mesh = new Mesh(name, this.ctx.scene);
    const vd = new VertexData();
    vd.positions = positions; vd.uvs = uvs; vd.uvs2 = uvs2; vd.indices = indices;
    vd.applyToMesh(mesh);
    mesh.material = this.mat;
    mesh.isPickable = false;
    mesh.renderingGroupId = GROUP.ground;
    mesh.freezeWorldMatrix();
    return mesh;
  }

  /**
   * Choose each tile's shape and picture from its distance to the camera (world km). `focalPx` is the
   * window's height in CSS pixels over the view angle; `ratio` is device pixels per CSS pixel.
   */
  setView(eye: { x: number; y: number; z: number }, focalPx: number, ratio: number, seen: (x: number, z: number, r: number) => boolean): void {
    const shapeReach = (this.hf.cellKm * focalPx) / FULL_AT_PX, r = this.tileKm / Math.SQRT2;
    const pictureReach = (this.hf.cellKm * focalPx * ratio) / PICTURE_AT_PX, grainReach = ((this.source.index.cellM / 1000) * focalPx * ratio) / GRAIN_AT_PX;
    const views: Tile[] = [];
    for (const t of this.tiles) {
      t.dist = Math.max(0, Math.hypot(t.x - eye.x, eye.y, t.z - eye.z) - r);
      const inView = seen(t.x, t.z, r);
      t.near = t.dist < shapeReach && (t.full !== null || inView); // until its full shape is made it shows the thinned one
      t.want = 0;
      if (inView && t.dist < pictureReach && this.source.has(t.col, t.row)) views.push(t);
    }
    views.sort((a, b) => a.dist - b.dist);
    this.shapes = this.tiles.filter(t => t.near && !t.full).sort((a, b) => a.dist - b.dist);
    const maxGrain = this.ctx.small ? MAX_GRAIN_SMALL : MAX_GRAIN, maxPlain = this.ctx.small ? MAX_PLAIN_SMALL : MAX_PLAIN;
    views.forEach((t, i) => { t.want = i < maxGrain && t.dist < grainReach ? 2 : i < maxPlain ? 1 : 0; });
    // Give back pictures out of view once more than the limit are held, farthest first.
    const held = this.tiles.filter(t => t.has > 0 && t.want === 0).sort((a, b) => b.dist - a.dist);
    let over = this.tiles.filter(t => t.has > 0 || t.want > 0).length - maxPlain;
    for (const t of held) { if (over-- <= 0) break; this.drop(t); }
    this.fetch();
    this.show();
  }

  private drop(t: Tile): void {
    t.mat?.emissiveTexture?.dispose();
    t.mat?.dispose();
    t.mat = null; t.has = 0;
    t.far.material = this.mat; if (t.full) t.full.material = this.mat;
  }

  /** Start loading the nearest tiles whose picture is not good enough yet. */
  private fetch(): void {
    if (!this.grid || !this.terrain) return;
    const next = this.tiles.filter(t => t.want > t.has && !t.busy).sort((a, b) => a.dist - b.dist);
    for (const t of next) {
      if (this.loading >= 6) return;
      t.busy = true; this.loading++;
      const detail = t.want, stamp = this.stamp;
      this.source.tile(t.col, t.row).then(px => { this.ready.push({ tile: t, px, detail, stamp }); }, e => { t.busy = false; console.warn('map: ground tile failed', e); })
        .finally(() => { this.loading--; });
    }
  }

  /** Something waits to be drawn: call `step`, as often as the frame has time for. */
  get busy(): boolean { return !!this.painting || this.shapes.length > 0 || this.ready.length > 0; }
  /** The next bit of a picture or a tile's shape, a few milliseconds at most. True when the view has changed. */
  step(): boolean {
    if (!this.painting) {
      const t = this.shapes.shift();
      if (t) { t.full ??= this.patch(`mapFull${t.col},${t.row}`, t.i0, t.j0, t.i1, t.j1, 1); if (t.mat) t.full.material = t.mat; this.show(); return true; }
      this.painting = this.paintNext();
    }
    const s = this.painting.next();
    if (s.done) this.painting = null;
    return s.done === true && s.value;
  }

  private *paintNext(): Generator<void, boolean> {
    this.ready.sort((a, b) => a.tile.dist - b.tile.dist);
    const job = this.ready.shift();
    if (!job) return false;
    const { tile: t, px, detail } = job, wanted = (): boolean => job.stamp === this.stamp && t.want > 0;
    let changed = false;
    if (wanted()) {
      const scale = detail === 2 ? 2 : 1, w = this.hf.west + t.col * this.tileKm, n = this.hf.north - t.row * this.tileKm, at = { x: w, z: n, km: this.tileKm / px.w }, metres = (x: number, z: number): number => this.hf.metresAt(x, z);
      const img = new ImageData(px.w, px.h);
      for (let j = 0; j < px.h; j += ROWS) { mix(px, at, metres, img, j, Math.min(px.h, j + ROWS)); yield; }
      if (scale > 1) yield* prepareGrain();
      const tex = yield* this.picture(img, scale, at, (d, from, to) => addGrain(d, px.cover, px.w, scale, t.col * px.w * scale, t.row * px.h * scale, from, to));
      // The camera may have gone on meanwhile, or the walls are drawn otherwise now.
      if (wanted()) {
        tex.coordinatesIndex = 1;
        this.drop(t);
        t.mat = this.unlit(`mapTileMat${t.col},${t.row}`);
        t.mat.emissiveTexture = tex;
        t.has = detail;
        this.painted++;
        t.far.material = t.mat; if (t.full) t.full.material = t.mat;
        changed = true;
      } else tex.dispose();
    }
    t.busy = false;
    this.fetch(); this.show();
    return changed;
  }

  /** Pictures still on their way (for the QA scripts). */
  get pending(): number { return this.loading + this.ready.length + this.shapes.length + (this.painting ? 1 : 0) + this.tiles.filter(t => t.want > t.has).length; }

  /** Colors to a texture: scaled up smoothly, grain worked in, then walls and passes over the top. */
  private *picture(img: ImageData, scale: number, at: { x: number; z: number; km: number }, grain: (d: ImageData, from: number, to: number) => void): Generator<void, Texture> {
    const W = img.width * scale, H = img.height * scale;
    const src = document.createElement('canvas'), c = document.createElement('canvas');
    src.width = img.width; src.height = img.height; c.width = W; c.height = H;
    src.getContext('2d')!.putImageData(img, 0, 0);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, W, H);
    if (scale > 1) {
      yield;
      const d = g.getImageData(0, 0, W, H);
      for (let j = 0; j < H; j += ROWS * 2) { yield; grain(d, j, Math.min(H, j + ROWS * 2)); }
      yield;
      g.putImageData(d, 0, 0);
    }
    const pxPerKm = scale / at.km;
    if (this.walls && this.grid && this.terrain) this.paintWalls(g, this.grid, this.terrain, {
      mx: x => (x / 1000 - at.x) * pxPerKm, my: y => (at.z - y / 1000) * pxPerKm, pxPerKm, x0: at.x, x1: at.x + W / pxPerKm, z0: at.z - H / pxPerKm, z1: at.z,
    });
    yield;
    const done = g.getImageData(0, 0, W, H), { data } = done;
    yield;
    this.mist.paint(done, at.x, at.z, 1 / pxPerKm);
    yield;
    src.width = src.height = c.width = c.height = 0; // phones hold on to canvas memory otherwise
    const tex = RawTexture.CreateRGBATexture(new Uint8Array(data.buffer), W, H, this.ctx.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    tex.wrapU = Texture.CLAMP_ADDRESSMODE; tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 8;
    return tex;
  }

  /** Repaint everything for a hex size (walls follow the hexes) or a changed setting. */
  setTerrain(grid: HexGridFile, terrain: HexTerrainFile): void { this.grid = grid; this.terrain = terrain; this.repaint(); }

  /** Show or hide the impassable shading and pass outlines. */
  setWalls(on: boolean): void { if (on !== this.walls) { this.walls = on; this.repaint(); } }

  private repaint(): void {
    this.stamp++;
    let o = this.source.overview;
    if (this.ctx.small) o = half(o);
    const km = (this.hf.cellKm * this.hf.width) / o.w, at = { x: this.hf.west, z: this.hf.north, km };
    const img = mix(o, at, (x, z) => this.hf.metresAt(x, z));
    this.mat.emissiveTexture?.dispose();
    const all = this.picture(img, 1, at, () => {});
    for (;;) { const s = all.next(); if (s.done) { this.mat.emissiveTexture = s.value; break; } } // at once: without it there is no ground
    // Tiles keep their old picture until the new one is painted.
    for (const t of this.tiles) t.has = 0;
    this.fetch();
  }

  /**
   * Impassable hexes: darkened, lightly hatched on the diagonal, and walled with a dark line wherever
   * they meet passable ground. Pass hexes (on a named pass route) get a gold inset outline and a light
   * wash, so the openings in a wall stand out. Close in, everything is drawn finer, so the ground shows.
   */
  private paintWalls(g: CanvasRenderingContext2D, grid: HexGridFile, terrain: HexTerrainFile, f: Frame): void {
    const { mx, my, pxPerKm } = f, close = pxPerKm > 4, R = grid.meta.radiusM;
    const byId = new Map(terrain.hexes.map(t => [t.id, t]));
    const blocked = (q: number, r: number) => byId.get(`${q},${r}`)?.impassable === true;
    const here = terrain.hexes.filter(t => {
      if (!t.impassable && !t.passes?.length) return false;
      const [cx, cy] = hexCenter(...qr(t), R), pad = R + 3000;
      return cx + pad > f.x0 * 1000 && cx - pad < f.x1 * 1000 && cy + pad > f.z0 * 1000 && cy - pad < f.z1 * 1000;
    });
    const walls = here.filter(t => t.impassable), passes = here.filter(t => t.passes?.length);
    const hexPath = (q: number, r: number, scale: number) => {
      const [cx, cy] = hexCenter(q, r, R);
      hexCorners(cx, cy, R * scale).forEach(([x, y], i) => { if (i) g.lineTo(mx(x), my(y)); else g.moveTo(mx(x), my(y)); });
      g.closePath();
    };
    if (walls.length) {
      g.beginPath();
      for (const t of walls) hexPath(...qr(t), 1.001);
      g.fillStyle = close ? 'rgba(24,16,12,0.26)' : 'rgba(28,18,10,0.24)';
      g.fill();
      g.save();
      g.clip();
      // Hatch lines sit at fixed places on the map (multiples of `step`), so they join across tiles.
      const step = 7, W = g.canvas.width, H = g.canvas.height, c0 = f.x0 + f.z1, span = (W + H) / pxPerKm;
      g.strokeStyle = close ? 'rgba(20,12,6,0.22)' : 'rgba(20,12,6,0.28)';
      g.lineWidth = Math.max(1, pxPerKm * (close ? 0.5 : 1.4));
      g.beginPath();
      for (let k = Math.floor((f.x0 + f.z0) / step) * step; k <= c0 + span; k += step) { g.moveTo((k - f.z1 - f.x0) * pxPerKm, 0); g.lineTo((k - f.z1 - f.x0) * pxPerKm + H, H); }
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
      g.strokeStyle = close ? 'rgba(20,11,5,0.85)' : 'rgba(24,14,6,0.8)';
      g.lineWidth = Math.max(1.5, pxPerKm * (close ? 0.9 : 1.7));
      g.lineCap = 'round';
      g.stroke();
    }
    if (passes.length) {
      g.beginPath();
      for (const t of passes) hexPath(...qr(t), 0.86);
      g.fillStyle = 'rgba(255,214,110,0.12)';
      g.fill();
      g.strokeStyle = close ? 'rgba(255,207,90,0.8)' : 'rgba(255,207,90,0.95)';
      g.lineWidth = Math.max(1.5, pxPerKm * (close ? 0.45 : 1.5));
      g.setLineDash([pxPerKm * (close ? 2 : 5), pxPerKm * (close ? 1.4 : 3)]);
      g.stroke();
      g.setLineDash([]);
    }
  }

  /** What is drawn now, for the QA scripts. */
  get detail(): Record<string, number> {
    const n = (d: Detail) => this.tiles.filter(t => t.has === d && t.mat).length;
    return { shapes: this.tiles.filter(t => t.near && t.full).length, plain: n(1), grain: n(2), pending: this.pending, painted: this.painted };
  }

  /** Whether the ground at world x, z shows its own close-up picture, or has none to show (for the QA scripts). */
  sharpAt(x: number, z: number): boolean {
    const t = this.tiles.find(q => q.col === Math.floor((x - this.hf.west) / this.tileKm) && q.row === Math.floor((this.hf.north - z) / this.tileKm));
    return !t || !this.source.has(t.col, t.row) || t.has > 0;
  }

  private show(): void {
    const any = this.tiles.some(t => t.near || t.mat);
    this.whole.setEnabled(this.visible && !any);
    for (const t of this.tiles) { const full = t.near && !!t.full; t.far.setEnabled(this.visible && any && !full); t.full?.setEnabled(this.visible && full); }
  }

  setVisible(on: boolean): void { this.visible = on; this.show(); }
  dispose(): void {
    for (const t of this.tiles) { this.drop(t); t.far.dispose(); t.full?.dispose(); }
    this.whole.dispose(); this.mat.emissiveTexture?.dispose(); this.mat.dispose();
  }
}

/** Half-size overview for phones: shading averaged, cover taken from one pixel of each four. */
function half(p: GroundPixels): GroundPixels {
  const w = p.w >> 1, h = p.h >> 1, shade = new Uint8Array(w * h), cover = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = 2 * j * p.w + 2 * i;
    shade[j * w + i] = (p.shade[a]! + p.shade[a + 1]! + p.shade[a + p.w]! + p.shade[a + p.w + 1]!) >> 2;
    cover[j * w + i] = p.cover[a]!;
  }
  return { w, h, shade, cover };
}
