// Trees (Eric, Dec 21): small 3D pines and oaks standing where the ground cover is forest, thinned
// out so the land shows between them. Each is a map symbol, far larger than life. Which kind stands
// where comes from the land cover data's evergreen, deciduous and mixed forest (pipeline/ground.py).
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CODE, snowLine, type GroundPixels, type GroundSource } from '../ground';
import { ALL, type Known } from '../holdings';
import { GROUP, type MapContext, type MapLayer } from './layer';

/** One possible tree every this many km, and the share of those that stand in full forest. */
export const SPACING_KM = 1.35, FILL = 0.5;
const PINE_KM = 1.9, OAK_KM = 1.2;
/** How far out trees are drawn, km from the camera. */
const REACH_KM = 300, REACH_KM_SMALL = 190;
const MAX_TILES = 60, MAX_TILES_SMALL = 26;

export interface Tree { x: number; z: number; oak: boolean; size: number; tone: number; /** Hexes of the places whose room it stands in: it goes when one of them is found (#287). */ until?: readonly string[] }
/** Whether a spot stays open: for good, never, or once the place in one of these hexes shows. */
export type Clear = (x: number, z: number) => boolean | readonly string[];

/** The trees of one mesh, all of them, and which stand only until a place is found. `down`: how many are gone. */
interface Wood { mesh: Mesh; mats: Float32Array; cols: Float32Array; until: (readonly [number, readonly string[]])[]; down: number }

/** Repeatable 0 to 1 from a cell, so trees never move between visits. */
const hash = (a: number, b: number, k: number) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Places for one tile's trees. `x`, `z`: its north-west corner, km. `clear` keeps roads and towns open. */
export function plant(p: GroundPixels, x: number, z: number, km: number, clear: Clear): Tree[] {
  const out: Tree[] = [], size = p.w * km, n = Math.round(size / SPACING_KM), step = size / n;
  const c0 = Math.round(x / size) * n, r0 = Math.round(z / size) * n;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const a = c0 + c, b = r0 - r;
    // Clumps and clearings: a slow wave of density over the even spacing.
    const grove = 0.55 + 0.45 * Math.sin(a * 0.31 + 2 * Math.sin(b * 0.17)) * Math.sin(b * 0.27 + 2 * Math.sin(a * 0.13));
    if (hash(a, b, 1) > FILL * 2 * grove) continue;
    const u = (c + 0.1 + 0.8 * hash(a, b, 2)) * step, v = (r + 0.1 + 0.8 * hash(a, b, 3)) * step;
    const code = p.cover[Math.min(p.h - 1, Math.floor(v / km)) * p.w + Math.min(p.w - 1, Math.floor(u / km))]!;
    const oak = code === CODE.oak || (code === CODE.mixed && hash(a, b, 4) < 0.5);
    if (!oak && code !== CODE.pine && code !== CODE.mixed) continue;
    const open = clear(x + u, z - v);
    if (open === true) continue;
    out.push({ ...(open && { until: open }), x: x + u, z: z - v, oak, size: 0.72 + 0.5 * hash(a, b, 5), tone: hash(a, b, 6) });
  }
  return out;
}

/** A shape built from rings of `sides` points up a trunk line, lit from the north-west in its vertex colors. */
function shape(rings: { y: number; r: number; c: [number, number, number] }[], sides: number, breaks: number[]): VertexData {
  const vd = new VertexData(), pos: number[] = [], col: number[] = [], idx: number[] = [];
  rings.forEach((k, j) => {
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * (i + (j % 2) * 0.5)) / sides, x = Math.cos(a), z = Math.sin(a);
      pos.push(x * k.r, k.y, z * k.r);
      // The camera looks north, so it sees the shaded south side: keep that readable.
      const light = 0.84 + 0.3 * (-x * 0.75 + z * 0.35) + 0.12 * k.y;
      col.push(k.c[0] * light, k.c[1] * light, k.c[2] * light, 1);
    }
    if (!j || breaks.includes(j)) return;
    for (let i = 0; i < sides; i++) {
      const a = (j - 1) * sides + i, b = (j - 1) * sides + ((i + 1) % sides), c = j * sides + i, d = j * sides + ((i + 1) % sides);
      idx.push(a, b, c, b, d, c);
    }
  });
  vd.positions = pos; vd.colors = col; vd.indices = idx;
  return vd;
}
const TRUNK: [number, number, number] = [0.3, 0.22, 0.15], DARK: [number, number, number] = [0.15, 0.25, 0.14], PINE: [number, number, number] = [0.25, 0.39, 0.21], TIP: [number, number, number] = [0.36, 0.5, 0.29];
const OAK_LOW: [number, number, number] = [0.2, 0.25, 0.12], OAK: [number, number, number] = [0.32, 0.38, 0.17], OAK_TOP: [number, number, number] = [0.43, 0.48, 0.23];
export const pineShape = () => shape([
  { y: -0.15, r: 0.05, c: TRUNK }, { y: 0.16, r: 0.05, c: TRUNK },
  { y: 0.12, r: 0.27, c: DARK }, { y: 0.5, r: 0.07, c: PINE },
  { y: 0.36, r: 0.21, c: DARK }, { y: 0.74, r: 0.05, c: PINE },
  { y: 0.6, r: 0.145, c: DARK }, { y: 1, r: 0.004, c: TIP },
], 6, [2, 4, 6]);
export const oakShape = () => shape([
  { y: -0.15, r: 0.08, c: TRUNK }, { y: 0.34, r: 0.07, c: TRUNK },
  { y: 0.24, r: 0.2, c: OAK_LOW }, { y: 0.4, r: 0.44, c: OAK_LOW }, { y: 0.68, r: 0.48, c: OAK }, { y: 0.95, r: 0.34, c: OAK_TOP }, { y: 1.1, r: 0.05, c: OAK_TOP },
], 7, [2]);

export class TreeLayer implements MapLayer {
  private readonly protos: [Mesh, Mesh];
  private readonly tiles = new Map<string, { meshes: Mesh[]; used: number; /** The trees of its meshes. */ woods: Wood[]; /** Its north-west corner, km. */ x: number; z: number }>();
  private known: Known = ALL;
  private readonly busyWith = new Set<string>();
  private readonly tileKm: number;
  private visible = true;
  private tick = 0;
  private wanted = new Set<string>();
  private gone = false;
  /** Tiles that have arrived and are being planted, in steps. */
  private readonly todo: { key: string; steps: Generator<void, void> }[] = [];
  get busy(): boolean { return this.todo.length > 0; }
  /** True when the view has changed. */
  step(): boolean {
    const j = this.todo.find(x => this.wanted.has(x.key)) ?? this.todo[0];
    if (!j) return false;
    if (!j.steps.next().done) return false;
    this.todo.splice(this.todo.indexOf(j), 1); this.busyWith.delete(j.key);
    return true;
  }

  constructor(private readonly ctx: MapContext, private readonly source: GroundSource, private readonly west: number, private readonly north: number, private readonly clear: Clear) {
    this.tileKm = (source.index.cellM * source.index.tilePx) / 1000;
    const mat = new StandardMaterial('mapTreeMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    const proto = (name: string, vd: VertexData) => { const m = new Mesh(name, ctx.scene); vd.applyToMesh(m); m.material = mat; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.setEnabled(false); return m; };
    this.protos = [proto('mapPine', pineShape()), proto('mapOak', oakShape())];
  }

  /** Plant the forest tiles near the camera and clear those left behind. */
  setView(eye: { x: number; y: number; z: number }, seen: (x: number, z: number, r: number) => boolean): void {
    this.tick++;
    const s = this.tileKm, reach = this.ctx.small ? REACH_KM_SMALL : REACH_KM, near: { key: string; col: number; row: number; d: number }[] = [];
    if (eye.y < reach) {
      const c0 = Math.floor((eye.x - reach - this.west) / s), c1 = Math.floor((eye.x + reach - this.west) / s), r0 = Math.floor((this.north - eye.z - reach) / s), r1 = Math.floor((this.north - eye.z + reach) / s);
      for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
        if (!this.source.has(col, row)) continue;
        const x = this.west + (col + 0.5) * s, z = this.north - (row + 0.5) * s, d = Math.hypot(x - eye.x, eye.y, z - eye.z) - s * 0.7;
        if (d < reach && seen(x, z, s * 0.7)) near.push({ key: `${col}-${row}`, col, row, d });
      }
    }
    near.sort((a, b) => a.d - b.d);
    const max = this.ctx.small ? MAX_TILES_SMALL : MAX_TILES;
    this.wanted = new Set(near.slice(0, max).map(t => t.key));
    for (const t of near.slice(0, max)) {
      const have = this.tiles.get(t.key);
      if (have) have.used = this.tick; else void this.grow(t.key, t.col, t.row);
    }
    for (const [k, t] of this.tiles) for (const m of t.meshes) m.setEnabled(this.visible && this.wanted.has(k));
    if (this.tiles.size > max * 2) for (const [k, t] of [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - max * 2)) { if (this.wanted.has(k)) continue; for (const m of t.meshes) m.dispose(); this.tiles.delete(k); }
  }

  private async grow(key: string, col: number, row: number): Promise<void> {
    if (this.busyWith.has(key)) return;
    this.busyWith.add(key);
    try {
      const px = await this.source.tile(col, row);
      if (!this.gone) this.todo.push({ key, steps: this.planting(key, px, this.west + col * this.tileKm, this.north - row * this.tileKm) });
    } catch (e) { console.warn('map: trees failed', e); this.busyWith.delete(key); }
  }
  private *planting(key: string, px: GroundPixels, x: number, z: number): Generator<void, void> {
      const trees = plant(px, x, z, this.tileKm / px.w, this.clear);
      yield;
      const meshes: Mesh[] = [], woods: Wood[] = [];
      for (const oak of [false, true]) {
        // No trees in the snow, and smaller ones just below it.
        const kind = trees.filter(t => t.oak === oak).map(t => ({ t, y: this.ctx.groundY(t.x, t.z) })).map(o => ({ ...o, room: snowLine(40 + o.t.z / 111, -118 + o.t.x / 85) - 150 - this.ctx.metresAt(o.t.x, o.t.z) })).filter(o => o.room > 0);
        if (!kind.length) continue;
        const m = this.protos[oak ? 1 : 0].clone(`mapTrees${key}${oak ? 'o' : 'p'}`);
        m.makeGeometryUnique(); // clones share buffers, and the tree positions are stored in them
        const mats = new Float32Array(kind.length * 16), cols = new Float32Array(kind.length * 4);
        kind.forEach(({ t, y, room }, i) => {
          const h = (oak ? OAK_KM : PINE_KM) * t.size * Math.min(1, 0.45 + room / 900), a = t.tone * 6.28, c = Math.cos(a) * h, s = Math.sin(a) * h;
          mats.set([c, 0, s, 0, 0, h, 0, 0, -s, 0, c, 0, t.x, y, t.z, 1], 16 * i);
          const k = 0.85 + 0.3 * t.tone;
          cols.set([k * (0.95 + 0.12 * t.tone), k, k * 0.96, 1], 4 * i);
        });
        m.thinInstanceSetBuffer('matrix', mats, 16, true);
        m.thinInstanceSetBuffer('color', cols, 4, true);
        m.thinInstanceRefreshBoundingInfo();
        const wood: Wood = { mesh: m, mats, cols, until: kind.flatMap(({ t }, i) => (t.until ? [[i, t.until] as const] : [])), down: 0 };
        woods.push(wood); this.fell(wood, x, z);
        m.setEnabled(this.visible && this.wanted.has(key));
        meshes.push(m);
        yield;
      }
      this.tiles.set(key, { meshes, used: this.tick, woods, x, z });
  }

  /** Which hexes the player has seen. Forest covers the clearing of a place he has not found. */
  setKnown(known: Known): void { this.known = known; for (const t of this.tiles.values()) for (const w of t.woods) if (w.until.length) this.fell(w, t.x, t.z); }
  /** Where towns were founded in this campaign (#316), x, z, radius, km. Their timber comes from here, so what is felled stays felled while the map is open. */
  private cut: readonly (readonly [number, number, number])[] = [];
  setCut(rooms: readonly (readonly [number, number, number])[]): void {
    const had = new Set(this.cut.map(String)), more = rooms.filter(r => !had.has(String(r)));
    if (!more.length && rooms.length === this.cut.length) return;
    this.cut = rooms;
    // Only the forest near what is new is gone through again.
    for (const t of this.tiles.values()) if (rooms.length - more.length < had.size || this.within(more, t.x, t.z).length) for (const w of t.woods) this.fell(w, t.x, t.z);
  }
  /** Those that reach into the tile with this north-west corner. */
  private within(rooms: TreeLayer['cut'], x: number, z: number): TreeLayer['cut'] { return rooms.filter(([a, b, r]) => a + r > x && a - r < x + this.tileKm && b - r < z && b + r > z - this.tileKm); }
  /** Take down the trees where a place shows now. */
  private fell(w: Wood, x: number, z: number): void {
    const cut = this.within(this.cut, x, z);
    const down = new Set(w.until.filter(([, hexes]) => hexes.some(this.known)).map(([i]) => i));
    if (cut.length) for (let i = 0; i < w.cols.length / 4; i++) { const u = w.mats[16 * i + 12]!, v = w.mats[16 * i + 14]!; if (cut.some(([a, b, r]) => (a - u) ** 2 + (b - v) ** 2 < r * r)) down.add(i); }
    if (down.size === w.down) return;
    w.down = down.size;
    const n = w.cols.length / 4 - down.size, mats = new Float32Array(n * 16), cols = new Float32Array(n * 4);
    for (let i = 0, k = 0; i < w.cols.length / 4; i++) if (!down.has(i)) { mats.set(w.mats.subarray(16 * i, 16 * i + 16), 16 * k); cols.set(w.cols.subarray(4 * i, 4 * i + 4), 4 * k++); }
    w.mesh.thinInstanceSetBuffer('matrix', mats, 16, true);
    w.mesh.thinInstanceSetBuffer('color', cols, 4, true);
  }

  /** Trees drawn now, for the QA scripts. */
  get count(): number { let n = 0; for (const [k, t] of this.tiles) if (this.wanted.has(k)) for (const m of t.meshes) n += m.thinInstanceCount; return n; }
  setVisible(on: boolean): void { this.visible = on; for (const [k, t] of this.tiles) for (const m of t.meshes) m.setEnabled(on && this.wanted.has(k)); }
  dispose(): void { this.gone = true; for (const t of this.tiles.values()) for (const m of t.meshes) m.dispose(); for (const p of this.protos) p.dispose(false, true); }
}
