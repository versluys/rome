// Road layer (issue #189): the tracks between regional capitals, drawn as Eric asked, in the manner
// of the campaign roads in Rome: Total War: narrow beaten-earth tracks that wind with the ground,
// pale down the middle and darker at worn, uneven edges. Colors and drawing are our own.
//
// A road he has had paved (#306) is stone: fitted slabs between two even curbs, wider and lighter than any track, so it stands
// out from as far off as the whole map. While it is being paved the stone comes from both of its ends and meets in the middle,
// and between them its bed is laid out with stakes.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { CapitalRecord, RoadsFile } from '../../../shared/hexmap';
import { addRibbon, resample, type Ribbon, type Row } from '../ribbon';
import { pieceOf, roadLines, walked, type RoadLine } from '../road-lines';
import { GROUP, skipBuildings, type MapContext, type MapLayer } from './layer';

/** Half width of a road, km: a map symbol, far wider than a real road. */
const HALF_KM = 0.95;
/** The strip widens by this factor when the whole map is in view, so roads still read. */
const FAR_WIDEN = 2.4;
const STEP_KM = 0.7;
const LIFT_KM = 0.12;
/** Edge to edge: a soft dark verge, the worn track, two faint wheel ruts either side of a pale crown. */
const DIRT: Row[] = [
  { at: -1.45, color: [0.23, 0.16, 0.09, 0] },
  { at: -1.0, color: [0.27, 0.19, 0.11, 0.8] },
  { at: -0.72, color: [0.74, 0.6, 0.4, 1] },
  { at: -0.36, color: [0.66, 0.52, 0.34, 1] },
  { at: 0, color: [0.86, 0.74, 0.53, 1] },
  { at: 0.36, color: [0.66, 0.52, 0.34, 1] },
  { at: 0.72, color: [0.74, 0.6, 0.4, 1] },
  { at: 1.0, color: [0.27, 0.19, 0.11, 0.8] },
  { at: 1.45, color: [0.23, 0.16, 0.09, 0] },
];

const FERRY: Row[] = [{ at: -1.5, color: [0.12, 0.2, 0.27, 0.7] }, { at: -1, color: [0.95, 0.9, 0.76, 1] }, { at: 1, color: [0.95, 0.9, 0.76, 1] }, { at: 1.5, color: [0.12, 0.2, 0.27, 0.7] }];

/** A small repeatable wobble, 0 to 1, so edges look worn (no randomness between visits). */
const wobble = (x: number, z: number) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** A road that is not the dirt it began as. */
export interface RoadLook { readonly id: string; readonly paved?: true; /** While it is being paved: how much of the work is done, from 0 to 1, and the turns that are left. */ readonly works?: { readonly done: number; readonly turns: number } }

/** Half width of a paved road, km, curbs and all. */
const PAVED_KM = 1.12;
/** How much wider it is drawn at each range of zoom, and up to where each goes (0 closest, 1 the whole map). Only from near are its stones seen. */
const STONE = [{ wide: 1, upTo: 0.4 }, { wide: 2, upTo: 0.62 }, { wide: 4, upTo: 9 }] as const;
/** From farther off: a pale line between two dark ones, as an inlay in the ground. */
const PALE: Row[] = [{ at: -1.12, color: [0.1, 0.08, 0.07, 0] }, { at: -0.98, color: [0.1, 0.08, 0.07, 0.95] }, { at: -0.62, color: [0.13, 0.11, 0.1, 1] }, { at: -0.56, color: [0.99, 0.94, 0.82, 1] }, { at: 0.56, color: [0.99, 0.94, 0.82, 1] }, { at: 0.62, color: [0.13, 0.11, 0.1, 1] }, { at: 0.98, color: [0.1, 0.08, 0.07, 0.95] }, { at: 1.12, color: [0.1, 0.08, 0.07, 0] }];
/** Stone laid at each end from the first turn on, as a share of the road, so that it is seen that somebody is at work. */
const BEGUN = 0.12;
/** The bed of a road that is being paved, before the stones lie: swept earth between two lines of pale stakes. */
const BED: Row[] = [{ at: -1.1, color: [0.16, 0.11, 0.07, 0] }, { at: -0.95, color: [0.2, 0.14, 0.09, 0.85] }, { at: -0.6, color: [0.63, 0.47, 0.3, 1] }, { at: 0.6, color: [0.63, 0.47, 0.3, 1] }, { at: 0.95, color: [0.2, 0.14, 0.09, 0.85] }, { at: 1.1, color: [0.16, 0.11, 0.07, 0] }];
const STAKE: Row[] = [{ at: -1.02, color: [0.98, 0.92, 0.76, 1] }, { at: -0.7, color: [0.98, 0.92, 0.76, 1] }, { at: -0.69, color: [0, 0, 0, 0] }, { at: 0.69, color: [0, 0, 0, 0] }, { at: 0.7, color: [0.98, 0.92, 0.76, 1] }, { at: 1.02, color: [0.98, 0.92, 0.76, 1] }];

/** A picture of the paving, `w` across the road and `h` along it, that repeats along it: stones of many corners that fit, a curb on either side, and a dark verge that fades out. */
export function paving(w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 4), hash = (a: number, b: number): number => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const EDGE = 0.13, CURB = 0.115, cols = 4, rows = Math.round((cols * h) / w / (1 - 2 * (EDGE + CURB))), curbs = Math.round(rows * 0.8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h, side = Math.min(u, 1 - u), o = (y * w + x) * 4;
    let r: number, g: number, b: number, a = 255;
    if (side < EDGE) { const t = side / EDGE; [r, g, b] = [38, 32, 27]; a = Math.round(235 * Math.min(1, t * t * 1.9)); }
    else if (side < EDGE + CURB) {
      const t = (side - EDGE) / CURB, k = v * curbs, joint = Math.min(k % 1, 1 - (k % 1)) < 0.05, tone = 0.93 + 0.07 * hash(Math.floor(k), u < 0.5 ? 3 : 7);
      [r, g, b] = joint || t > 0.88 ? [92, 84, 74] : [250 * tone, 243 * tone, 224 * tone];
    } else {
      const p = ((u - EDGE - CURB) / (1 - 2 * (EDGE + CURB))) * cols, q = v * rows, ci = Math.floor(p), cj = Math.floor(q);
      let one = 9, two = 9, id = 0;
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        const J = ((j % rows) + rows) % rows, d = Math.hypot(p - i - 0.5 - 0.62 * (hash(i, J) - 0.5), q - j - 0.5 - 0.62 * (hash(i + 17, J + 5) - 0.5));
        if (d < one) { two = one; one = d; id = hash(i + 31, J + 11); } else if (d < two) two = d;
      }
      const gap = two - one, tone = 0.86 + 0.2 * id - 0.1 * Math.max(0, 1 - gap / 0.3);
      [r, g, b] = gap < 0.075 ? [104, 96, 86] : [(212 + 10 * id) * tone, 205 * tone, (190 - 8 * id) * tone];
    }
    out.set([Math.min(255, r), Math.min(255, g), Math.min(255, b), a], o);
  }
  return out;
}

export class RoadLayer implements MapLayer {
  private readonly levels: Mesh[] = [];
  /** Of each level: the corners of every track, so that those that are paved now can be left out. */
  private readonly parts: number[][][] = [];
  private readonly stone: (Mesh | null)[] = STONE.map(() => null);
  private readonly bed: (Mesh | null)[] = STONE.map(() => null);
  private readonly mat: StandardMaterial;
  private paved: StandardMaterial | null = null;
  private lines: Map<string, RoadLine> | null = null;
  private far = true;
  private range = STONE.length - 1;
  private visible = true;

  constructor(private readonly ctx: MapContext, private readonly file: RoadsFile, private readonly regions: readonly Pick<CapitalRecord, 'id' | 'xy'>[], private readonly radiusM: number) {
    const mat = this.mat = this.plain('mapRoadMat', -4);
    // Two widths: close in, and the whole map.
    for (const w of [1, FAR_WIDEN]) {
      const r: Ribbon = { positions: [], colors: [], indices: [] }, parts: number[][] = [];
      for (const t of file.tracks) {
        const from = r.indices.length;
        if (t.ferry) {
          // A ferry: pale dashes from landing to landing.
          const [a, b] = [t.points[0]!, t.points[t.points.length - 1]!], km = Math.hypot(b[0] - a[0], b[1] - a[1]) / 1000, n = Math.max(3, Math.round(km / (0.5 * w)));
          for (let k = 0; k < n; k++) {
            const at = (f: number): [number, number] => [(a[0] + (b[0] - a[0]) * f) / 1000, (a[1] + (b[1] - a[1]) * f) / 1000];
            addRibbon(r, [at((k + 0.2) / n), at((k + 0.8) / n)], FERRY, () => 0.45 * w, ctx.groundY, LIFT_KM * w * 1.5);
          }
        } else {
          const line = resample(t.points.map(([x, y]) => [x / 1000, y / 1000] as const), STEP_KM * Math.sqrt(w));
          addRibbon(r, line, DIRT, i => HALF_KM * w * (0.86 + 0.28 * wobble(line[i]![0], line[i]![1])), ctx.groundY, LIFT_KM * w * 1.5);
        }
        parts.push(r.indices.slice(from));
      }
      this.levels.push(this.mesh(`mapRoads${w}`, r, mat, 2));
      this.parts.push(parts);
    }
    this.show();
  }
  private plain(name: string, zOffset: number): StandardMaterial {
    const mat = new StandardMaterial(name, this.ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.zOffset = zOffset;
    skipBuildings(mat);
    return mat;
  }
  private mesh(name: string, r: Ribbon & { uvs?: number[] | undefined }, mat: StandardMaterial, order: number): Mesh {
    const mesh = new Mesh(name, this.ctx.scene), vd = new VertexData();
    vd.positions = r.positions; vd.colors = r.colors; vd.indices = r.indices; if (r.uvs) vd.uvs = r.uvs;
    vd.applyToMesh(mesh, true);
    mesh.hasVertexAlpha = true;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.renderingGroupId = GROUP.ground; // with the ground, so a ridge hides the road behind it
    mesh.alphaIndex = order;
    mesh.freezeWorldMatrix();
    return mesh;
  }
  private over: StandardMaterial | null = null;
  private get lineMat(): StandardMaterial { return this.over ??= this.plain('mapRoadOverMat', -6); }
  private get stoneMat(): StandardMaterial {
    if (this.paved) return this.paved;
    const mat = this.paved = this.plain('mapPavedMat', -6), w = 128, h = 256, tex = RawTexture.CreateRGBATexture(paving(w, h), w, h, this.ctx.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    tex.wrapU = Texture.CLAMP_ADDRESSMODE; tex.wrapV = Texture.WRAP_ADDRESSMODE; tex.anisotropicFilteringLevel = 8;
    tex.hasAlpha = true;
    mat.diffuseTexture = tex; mat.diffuseColor = Color3.White(); mat.useAlphaFromDiffuseTexture = true;
    return mat;
  }
  /** Each road's own line, worked out when the first of them is paved. */
  private lineOf(id: string): RoadLine | undefined { return (this.lines ??= roadLines(this.file, this.regions, this.radiusM)).get(id); }
  /** The middle of a road, km: where its two halves meet when it is paved. */
  middle(id: string): readonly [number, number] | null {
    const l = this.lineOf(id);
    if (!l) return null;
    const km = walked(l.line), end = km[km.length - 1]!;
    return pieceOf(l.line, end / 2 - 0.01, end / 2, km)[0] ?? null;
  }
  /** Where the men are at work: the end of the stone on either side, and which way the road goes on from there. */
  fronts(look: RoadLook): { readonly at: readonly [number, number]; readonly on: readonly [number, number] }[] {
    const l = this.lineOf(look.id);
    if (!l || !look.works) return [];
    const km = walked(l.line), end = km[km.length - 1]!, s = (end / 2) * laid(look.works.done);
    return ([[s, s + 1.5], [end - s, end - s - 1.5]] as const).map(([a, b]) => { const [p, q] = a < b ? pieceOf(l.line, a, b, km) : [...pieceOf(l.line, b, a, km)].reverse(); return { at: p!, on: q! }; });
  }

  /** The roads that are not dirt any more. All others are. */
  setRoads(list: readonly RoadLook[]): void {
    const whole = new Set(list.flatMap(r => (r.paved ? this.lineOf(r.id)?.tracks ?? [] : []))), { tracks } = this.file;
    this.levels.forEach((m, k) => m.setIndices(this.parts[k]!.flatMap((p, i) => (whole.has(i) && !tracks[i]!.ferry ? [] : p)), null, true));
    for (const k of STONE.keys()) { this.stone[k]?.dispose(); this.bed[k]?.dispose(); this.stone[k] = this.bed[k] = null; }
    if (list.length) STONE.forEach(({ wide: w }, k) => {
      const r = { positions: [] as number[], colors: [] as number[], indices: [] as number[], uvs: [] as number[] }, bed: Ribbon = { positions: [], colors: [], indices: [] }, { groundY } = this.ctx, half = PAVED_KM * w, step = STEP_KM * Math.sqrt(w), lift = LIFT_KM * w * 1.7;
      const lay = (line: readonly (readonly [number, number])[]): void => {
        if (line.length < 2) return;
        const pts = resample(line, step), km = walked(pts);
        addRibbon(r, pts, k ? PALE : FLAT, () => half, groundY, lift);
        if (!k) for (let i = 0; i < pts.length; i++) for (const row of FLAT) r.uvs.push((row.at + 1) / 2, km[i]! / (half * 4));
      };
      for (const i of whole) if (!tracks[i]!.ferry) lay(tracks[i]!.points.map(([x, y]) => [x / 1000, y / 1000] as const));
      for (const look of list) {
        const l = look.works && this.lineOf(look.id);
        if (!l) continue;
        const km = walked(l.line), end = km[km.length - 1]!, s = (end / 2) * laid(look.works.done), rest = pieceOf(l.line, s, end - s, km), long = walked(rest), dash = 1.5 * w;
        lay(pieceOf(l.line, 0, s, km)); lay(pieceOf(l.line, end - s, end, km));
        addRibbon(bed, resample(rest, step), BED, () => half, groundY, lift * 0.94);
        for (let at = 0.3 * dash; at < long[long.length - 1]! - dash; at += dash * 1.7) addRibbon(bed, resample(pieceOf(rest, at, at + dash * 0.6, long), step), STAKE, () => half * 0.86, groundY, lift * 1.02);
      }
      if (r.indices.length) this.stone[k] = this.mesh(`mapPaved${w}`, k ? { ...r, uvs: undefined } : r, k ? this.lineMat : this.stoneMat, 4);
      if (bed.indices.length) this.bed[k] = this.mesh(`mapRoadBed${w}`, bed, this.lineMat, 3);
    });
    this.show();
  }

  /** 0 = closest, 1 = whole map. */
  setZoom(zoomOut: number): void { this.far = zoomOut > 0.62; this.range = STONE.findIndex(r => zoomOut <= r.upTo); this.show(); }
  private show(): void {
    this.levels.forEach((m, i) => m.setEnabled(this.visible && (i === 1) === this.far));
    for (const list of [this.stone, this.bed]) list.forEach((m, i) => m?.setEnabled(this.visible && i === this.range));
  }
  setVisible(on: boolean): void { this.visible = on; this.show(); }
  dispose(): void { this.paved?.dispose(false, true); this.over?.dispose(); this.mat.dispose(); for (const m of [...this.levels, ...this.stone, ...this.bed]) m?.dispose(); }
}
/** The rows of the paving: it lies flat across, and what it looks like is in its picture. */
const FLAT: Row[] = [-1, -0.5, 0, 0.5, 1].map(at => ({ at, color: [1, 1, 1, 1] }));
/** How much of the road is stone when so much of the work is done. */
const laid = (done: number): number => BEGUN + (1 - BEGUN) * Math.min(1, Math.max(0, done)) * 0.9;
