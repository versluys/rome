// Settlement layer (issue #232): capitals, towns and villages as small 3D buildings on the relief.
// Places are grouped in square tiles; a tile's layouts are worked out the first time it comes near.
// Every kind of building is one mesh drawn many times (thin instances), so a view costs one draw per
// kind in sight. Each tile also has one ground mesh: trodden earth, fields and shadows.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { FactionCode } from '../../../shared/hexmap';
import { KIT, type Part } from '../settlements/kit';
import { floorOf, layout, matrix, stream, type Item, type Layout, type Place, type Site } from '../settlements/layout';
import type { Rgb } from '../settlements/solid';
import { GROUP, type MapContext, type MapLayer } from './layer';

const TILE_KM = 64;
/** How far out places are drawn, km from the camera: [towns and capitals, villages]. */
const REACH = [900, 330] as const, REACH_SMALL = [620, 210] as const;
/** Trodden or paved ground, [middle, edge]. */
const EARTH: Record<FactionCode, readonly [Rgb, Rgb]> = { valley: [[0.76, 0.69, 0.54], [0.68, 0.58, 0.41]], southland: [[0.85, 0.74, 0.53], [0.74, 0.61, 0.41]], cascadia: [[0.6, 0.51, 0.35], [0.5, 0.46, 0.29]], basin: [[0.8, 0.78, 0.7], [0.66, 0.61, 0.5]] };
const CROPS: readonly Rgb[] = [[0.8, 0.67, 0.3], [0.45, 0.52, 0.24], [0.5, 0.38, 0.25]];
/** Drawn height of each part's shadow caster, km. */
const TALL: Partial<Record<Part, number>> = { landmark: 1.9, second: 0.9, market: 0.45, hall: 0.8, tower: 1.2, gate: 1.1, plant: 0.6, beacon: 1.7, wall: 0.7, hut: 0.45 };

interface Tile { x: number; z: number; minor: boolean; places: Place[]; built: { packs: Map<string, { m: Float32Array; c: Float32Array }>; ground: Mesh | null } | null }

export class SettlementLayer implements MapLayer {
  private readonly protos = new Map<string, Mesh>();
  private readonly tiles: Tile[] = [];
  private readonly solid: StandardMaterial; private readonly flat: StandardMaterial;
  private readonly lights: [HemisphericLight, DirectionalLight];
  private shown = ''; private visible = true;
  readonly layouts = new Map<string, Layout>();

  constructor(private readonly ctx: MapContext, places: readonly Place[], private readonly site: Site) {
    const hemi = new HemisphericLight('mapTownHemi', new Vector3(-0.25, 1, -0.55), ctx.scene), sun = new DirectionalLight('mapTownSun', new Vector3(0.8, -0.58, 0.1), ctx.scene);
    hemi.intensity = 0.72; hemi.groundColor = new Color3(0.42, 0.4, 0.42); hemi.specular = Color3.Black();
    sun.intensity = 0.5; sun.diffuse = new Color3(1, 0.95, 0.84); sun.specular = Color3.Black();
    this.lights = [hemi, sun];
    this.solid = new StandardMaterial('mapTownMat', ctx.scene);
    this.solid.specularColor = Color3.Black(); this.solid.backFaceCulling = false; this.solid.maxSimultaneousLights = 2;
    this.flat = new StandardMaterial('mapTownGroundMat', ctx.scene);
    this.flat.disableLighting = true; this.flat.emissiveColor = Color3.White(); this.flat.diffuseColor = Color3.Black(); this.flat.specularColor = Color3.Black(); this.flat.backFaceCulling = false; this.flat.zOffset = -5;
    this.setPlaces(places);
  }

  setPlaces(places: readonly Place[]): void {
    this.drop();
    const by = new Map<string, Tile>();
    for (const p of places) {
      const minor = p.id.startsWith('village:'), c = Math.floor(p.x / TILE_KM), r = Math.floor(p.z / TILE_KM), k = `${minor}${c},${r}`;
      let t = by.get(k);
      if (!t) { t = { x: (c + 0.5) * TILE_KM, z: (r + 0.5) * TILE_KM, minor, places: [], built: null }; by.set(k, t); this.tiles.push(t); }
      t.places.push(p);
    }
  }

  private proto(style: FactionCode, part: Part): Mesh {
    const key = `${style}/${part}`;
    let m = this.protos.get(key);
    if (!m) {
      const s = KIT[style][part](), vd = new VertexData();
      vd.positions = s.positions; vd.normals = s.normals; vd.colors = s.colors; vd.indices = s.indices;
      m = new Mesh(`mapTown:${key}`, this.ctx.scene);
      vd.applyToMesh(m);
      m.material = this.solid; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.alwaysSelectAsActiveMesh = true;
      for (const l of this.lights) l.includedOnlyMeshes.push(m);
      this.protos.set(key, m);
    }
    return m;
  }

  private build(t: Tile): NonNullable<Tile['built']> {
    const packs = new Map<string, Item[]>(), g = new GroundPaint(this.ctx.groundY);
    for (const p of t.places) {
      const l = layout(p, this.site);
      this.layouts.set(p.id, l);
      g.earth(p, l, this.site);
      for (const f of l.fields) g.field(f);
      for (const i of l.items) { g.shadow(i, TALL[i.part] ?? 0.62); const k = `${p.style}/${i.part}`; let a = packs.get(k); if (!a) packs.set(k, a = []); a.push(i); }
    }
    return { packs: new Map([...packs].map(([k, a]) => [k, pack(a, this.ctx.groundY)])), ground: g.mesh(this.ctx, this.flat) };
  }

  /** Show the tiles near the camera. */
  setView(eye: { x: number; y: number; z: number }, seen: (x: number, z: number, r: number) => boolean): void {
    const reach = this.ctx.small ? REACH_SMALL : REACH, near = this.tiles.filter(t => Math.hypot(t.x - eye.x, eye.y, t.z - eye.z) - TILE_KM * 0.7 < reach[t.minor ? 1 : 0] && seen(t.x, t.z, TILE_KM * 0.78));
    const key = near.map(t => this.tiles.indexOf(t)).join();
    if (key === this.shown) return;
    this.shown = key;
    for (const t of near) t.built ??= this.build(t);
    const on = new Set(near);
    for (const t of this.tiles) t.built?.ground?.setEnabled(this.visible && on.has(t));
    const all = new Map<string, { m: Float32Array; c: Float32Array }[]>();
    for (const t of near) for (const [k, v] of t.built!.packs) { const a = all.get(k); if (a) a.push(v); else all.set(k, [v]); }
    for (const [k, m] of this.protos) if (!all.has(k)) m.setEnabled(false); // keeps its instances: an empty one would not compile
    for (const [k, parts] of all) {
      const [style, part] = k.split('/') as [FactionCode, Part], m = this.proto(style, part), n = parts.reduce((s, q) => s + q.c.length / 4, 0), mats = new Float32Array(n * 16), cols = new Float32Array(n * 4);
      let o = 0;
      for (const q of parts) { mats.set(q.m, o * 16); cols.set(q.c, o * 4); o += q.c.length / 4; }
      m.thinInstanceSetBuffer('matrix', mats, 16, true);
      m.thinInstanceSetBuffer('color', cols, 4, true);
      m.setEnabled(this.visible);
    }
  }

  /** Buildings drawn now, for the QA scripts. */
  get count(): number { let n = 0; for (const m of this.protos.values()) if (m.isEnabled()) n += m.thinInstanceCount; return n; }
  setVisible(on: boolean): void { this.visible = on; this.shown = ''; for (const m of this.protos.values()) m.setEnabled(false); for (const t of this.tiles) t.built?.ground?.setEnabled(false); }
  private drop(): void { for (const t of this.tiles) t.built?.ground?.dispose(); this.tiles.length = 0; this.shown = ''; this.layouts.clear(); }
  dispose(): void { this.drop(); for (const m of this.protos.values()) m.dispose(); this.solid.dispose(); this.flat.dispose(); for (const l of this.lights) l.dispose(); }
}

/** Matrices and a small spread of brightness for a list of buildings. */
function pack(items: readonly Item[], groundY: Site['groundY']): { m: Float32Array; c: Float32Array } {
  const m = new Float32Array(items.length * 16), c = new Float32Array(items.length * 4);
  items.forEach((i, k) => { matrix(i, groundY, m, k * 16); const t = i.to ? 1 : 0.92 + 0.13 * i.tone; c.set([t, t, t * (0.97 + 0.05 * i.tone), 1], k * 4); });
  return { m, c };
}

/** The flat marks under a settlement, gathered into one see-through mesh that lies on the relief. */
class GroundPaint {
  private readonly pos: number[] = []; private readonly col: number[] = []; private readonly idx: number[] = [];
  constructor(private readonly groundY: Site['groundY']) {}
  private at(x: number, z: number, lift: number, c: Rgb, a: number): number { this.pos.push(x, this.groundY(x, z) + lift, z); this.col.push(c[0], c[1], c[2], a); return this.pos.length / 3 - 1; }

  /** Trodden earth: firm in the middle, ragged and fading at the edge, none on water. */
  earth(p: Place, l: Layout, site: Site): void {
    const [mid, edge] = EARTH[p.style], rnd = stream(`${p.id}:earth`), n = p.size < 3 ? 14 : p.size < 5 ? 28 : 40, rows = p.size < 3 ? [0, 0.55, 0.85, 1.15] : [0, 0.3, 0.6, 0.85, 1, 1.16], walled = l.wall.length > 0;
    const wob = Array.from({ length: n }, () => 0.86 + 0.28 * rnd()), first = this.pos.length / 3;
    for (const k of rows) for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n, w = l.wall[Math.round((i * l.wall.length) / n) % (l.wall.length || 1)], [ex, ez] = w ? [(w[0] - p.x) * 1.06, (w[1] - p.z) * 1.06] : [Math.cos(a) * (l.radius + 0.1) * wob[i]!, Math.sin(a) * (l.radius + 0.1) * wob[i]!];
      const x = p.x + ex * k, z = p.z + ez * k, t = Math.min(1, k), c: Rgb = [mid[0] + (edge[0] - mid[0]) * t, mid[1] + (edge[1] - mid[1]) * t, mid[2] + (edge[2] - mid[2]) * t];
      this.at(x, z, 0.1, c, k > 1.1 || !site.dry(x, z) ? 0 : walled ? 0.92 : k > 0.8 ? 0.55 : 0.85);
    }
    for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < n; i++) { const a = first + k * n + i, b = first + k * n + ((i + 1) % n); this.idx.push(a, b, a + n, b, b + n, a + n); }
  }

  /** Ploughed strips in a crop's color. */
  field(f: Layout['fields'][number]): void {
    const c = Math.cos(f.turn), s = Math.sin(f.turn), base = CROPS[f.crop]!, rows = 6;
    for (let r = 0; r < rows; r++) {
      const v0 = -f.d + (2 * f.d * r) / rows, v1 = v0 + (2 * f.d) / rows, k = r % 2 ? 0.8 : 1.06, col: Rgb = [base[0] * k, base[1] * k, base[2] * k], q = ([[-f.w, v0], [0, v0], [f.w, v0], [-f.w, v1], [0, v1], [f.w, v1]] as const).map(([u, v]) => this.at(f.x + u * c - v * s, f.z + u * s + v * c, 0.1, col, 0.9));
      this.idx.push(q[0]!, q[1]!, q[3]!, q[1]!, q[4]!, q[3]!, q[1]!, q[2]!, q[4]!, q[2]!, q[5]!, q[4]!);
    }
  }

  /** A shadow falling east, away from the light on the relief. */
  shadow(i: Item, tall: number): void {
    const h = tall * i.scale * 0.8, sx = h, sz = -0.12 * h, foot: [number, number][] = i.to ? [[i.x, i.z], [i.to[0], i.to[1]]] : floorOf(i);
    const hull = convex([...foot, ...foot.map(([x, z]): [number, number] => [x + sx, z + sz])]), dark: Rgb = [0.1, 0.08, 0.07], ids = hull.map(([x, z]) => this.at(x, z, 0.13, dark, 0.3));
    for (let k = 1; k < ids.length - 1; k++) this.idx.push(ids[0]!, ids[k]!, ids[k + 1]!);
  }

  mesh(ctx: MapContext, mat: StandardMaterial): Mesh | null {
    if (!this.idx.length) return null;
    const m = new Mesh('mapTownGround', ctx.scene), vd = new VertexData();
    vd.positions = this.pos; vd.colors = this.col; vd.indices = this.idx;
    vd.applyToMesh(m);
    m.hasVertexAlpha = true; m.material = mat; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.alphaIndex = 3; m.freezeWorldMatrix();
    return m;
  }
}

function convex(p: [number, number][]): [number, number][] {
  const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts: [number, number][]) => { const h: [number, number][] = []; for (const v of pts) { while (h.length > 1 && turn(h[h.length - 2]!, h[h.length - 1]!, v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
  return [...half(q), ...half(q.reverse())];
}
