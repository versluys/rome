// The trade ships on the map (#316): what a caravan is while it is at sea. All of them together are a handful of meshes drawn
// many times, like the caravans, so six ships cost as many draw calls as one. Their shapes and how they ride the swell are in
// trader-model.ts, where they are and how they sail in src/render/campaign/caravans.ts.
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import type { SideId } from '../../../shared/campaign';
import type { Geo } from '../../style/hero/geom';
import { hullMaterial } from '../../style/ships/load';
import { rgb, type Shape } from '../settlements/solid';
import { PACKS, type Pack } from './caravan-model';
import { Many } from './caravans';
import { GROUP, type MapContext } from './layer';
import { mapColorOf } from './regions';
import { TRADER } from './ship-size';
import { LASTS_S, lengthOf, MARKS, type Trader } from './trader-motion';
import { DECK, PILES, pileShape, TRADER_LONG, traderParts, traderPose, type TraderLevel, type Trading } from './trader-model';

/** How long a ship is on the screen, device pixels, from which the finer shapes are drawn. */
const FINE = 100, FINEST = 300;
/** What of a caravan a ship shows too. */
export interface Aboard { readonly faction: SideId; readonly packs: readonly [Pack, Pack]; readonly selected: boolean; /** Missing for one that has never been at sea. */ readonly boat?: Trader }

const meshOf = (scene: Scene, name: string, s: Shape): Mesh => { const m = new Mesh(name, scene), vd = new VertexData(); vd.positions = s.positions; vd.normals = s.normals; vd.colors = s.colors; vd.indices = s.indices; vd.applyToMesh(m); m.hasVertexAlpha = false; return m; };
const shapeOf = (g: Geo): Shape => { const colors: number[] = []; for (let i = 0; i < g.verts; i++) colors.push(g.col[i * 3]!, g.col[i * 3 + 1]!, g.col[i * 3 + 2]!, 1); return { positions: g.pos, normals: g.nrm, colors, indices: g.idx }; };
interface Fleet { readonly hull: Many; readonly rig: Many; readonly cloth: Many; readonly piles: ReadonlyMap<Pack, Many> }

export class TraderLayer {
  /** By level of detail. Each is made the first time he is near enough, or far enough, to want it. */
  private readonly levels: (Fleet | undefined)[] = [];
  private readonly wood: StandardMaterial; private readonly canvas: StandardMaterial;
  private readonly shadow: Many; private readonly ring: Many; private readonly foam: Many;
  private readonly tint = new Map<SideId, readonly [number, number, number]>();
  private colorOf(f: SideId): readonly [number, number, number] { let c = this.tint.get(f); if (!c) this.tint.set(f, c = rgb(mapColorOf(f))); return c; }
  private readonly at: Trading = { x: 0, y: 0, z: 0, heading: 0, scale: 1, clock: 0, way: 0, brace: 0, heel: 0, sink: 0 };
  visible = true;

  constructor(private readonly ctx: MapContext, private readonly lit: (m: Mesh) => void) {
    const { scene } = ctx;
    this.wood = hullMaterial(scene);
    this.canvas = new StandardMaterial('trader-sail', scene);
    this.canvas.specularColor = Color3.Black(); this.canvas.emissiveColor = new Color3(0.12, 0.12, 0.12); this.canvas.backFaceCulling = false; this.canvas.twoSidedLighting = true; // cloth lets some light through
    const soft = new StandardMaterial('trader-soft', scene);
    soft.disableLighting = true; soft.backFaceCulling = false; soft.emissiveColor = Color3.White(); soft.diffuseColor = Color3.Black(); soft.specularColor = Color3.Black(); soft.disableDepthWrite = true;
    /** Something flat on the water, in rows from the middle to the rim: how far out and what color. */
    const lying = (name: string, rows: readonly (readonly [number, readonly [number, number, number, number]])[], sides: number, order: number, kinds: readonly (readonly [string, number])[]): Many => {
      const s: Shape = { positions: [], normals: [], colors: [], indices: [] }, w = rows.length;
      for (let i = 0; i <= sides; i++) for (const [r, c] of rows) { const a = (2 * Math.PI * i) / sides; s.positions.push(Math.cos(a) * r, 0, Math.sin(a) * r); s.normals.push(0, 1, 0); s.colors.push(...c); }
      for (let i = 0; i < sides; i++) for (let k = 0; k < w - 1; k++) { const a = i * w + k, c = a + w; s.indices.push(a, a + 1, c, a + 1, c + 1, c); }
      const m = meshOf(scene, name, s);
      m.hasVertexAlpha = true; m.material = soft; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.renderingGroupId = GROUP.highlight; m.alphaIndex = order;
      return new Many(m, kinds);
    };
    const dark = (a: number) => [0.01, 0.04, 0.07, a] as const, gold = (a: number) => [1, 0.88, 0.5, a] as const, white = (a: number) => [1, 1, 1, a] as const;
    this.shadow = lying('traderShadow', [[0, dark(0.62)], [0.5, dark(0.5)], [0.8, dark(0.16)], [1, dark(0)]], 24, 1, []);
    this.foam = lying('traderFoam', [[0, white(1)], [0.45, white(0.75)], [1, white(0)]], 10, 2, [['color', 4]]);
    this.ring = lying('traderRing', [[0.86, gold(0)], [0.92, gold(0.95)], [0.98, gold(0.95)], [1.06, gold(0)]], 40, 3, []);
  }

  private level(n: TraderLevel): Fleet {
    let f = this.levels[n];
    if (!f) {
      const { scene } = this.ctx, p = traderParts(n), many = (name: string, s: Shape, mat: StandardMaterial, kinds: readonly (readonly [string, number])[] = []): Many => { const m = meshOf(scene, `trader-${name}-${n}`, s); m.material = mat; this.lit(m); return new Many(m, kinds); };
      this.levels[n] = f = { hull: many('hull', shapeOf(p.hull), this.wood), rig: many('rig', shapeOf(p.rig), this.canvas), cloth: many('cloth', shapeOf(p.cloth), this.canvas, [['color', 4]]), piles: new Map(PACKS.map(k => [k, many(k, pileShape(k, n), this.wood)])) };
    }
    return f;
  }
  /** Lay something flat on the water: `across` and `along` its two halves, km, turned by `a` from north toward east. */
  private lay(m: Many, x: number, z: number, y: number, a: number, across: number, along: number): number {
    const o = m.n * 16, d = m.data(0), c = Math.cos(a), n = Math.sin(a);
    d[o] = c * across; d[o + 1] = 0; d[o + 2] = -n * across; d[o + 3] = 0; d[o + 4] = 0; d[o + 5] = 1; d[o + 6] = 0; d[o + 7] = 0; d[o + 8] = n * along; d[o + 9] = 0; d[o + 10] = c * along; d[o + 11] = 0; d[o + 12] = x; d[o + 13] = y; d[o + 14] = z; d[o + 15] = 1;
    return m.n++ * 4;
  }
  private spray(x: number, z: number, y: number, a: number, across: number, along: number, alpha: number): void {
    if (alpha < 0.01) return;
    const o = this.lay(this.foam, x, z, y, a, across, along), c = this.foam.data(1);
    c[o] = 0.9; c[o + 1] = 0.97; c[o + 2] = 1; c[o + 3] = Math.min(1, alpha);
  }

  /** Draw them all. `k`: km for a metre of an army's man. `px`: how long that metre is on the screen, device pixels. `dt`: seconds since they were drawn, for the swell. */
  draw(all: readonly Aboard[], k: number, px: number, dt: number): void {
    let N = 0;
    for (const t of all) if (t.boat && t.boat.grow > 0) N++;
    const { shadow, ring, foam, at } = this, long = lengthOf(k), size = px * TRADER, n: TraderLevel = size > FINEST ? 0 : size > FINE ? 1 : 2;
    shadow.n = ring.n = foam.n = 0;
    if (N) {
      const f = this.level(n), s0 = long / TRADER_LONG;
      for (const m of [f.hull, f.rig, f.cloth, shadow, ring]) m.room(N);
      for (const m of f.piles.values()) { m.room(N * 2); m.n = 0; }
      foam.room(N * (MARKS * 3 + 5));
      let i = 0;
      for (const t of all) {
        const b = t.boat;
        if (!b || b.grow <= 0) continue;
        b.clock += dt;
        const y = this.ctx.groundY(b.x, b.z), L = long * b.grow, fx = Math.sin(b.face), fz = Math.cos(b.face), up = 0.02 * long, dry = 1 - Math.min(1, b.sink * 1.4);
        at.x = b.x; at.y = y; at.z = b.z; at.heading = b.face; at.scale = s0 * b.grow; at.clock = b.clock; at.way = b.way; at.brace = b.brace; at.heel = b.heel; at.sink = b.sink;
        traderPose(at, f.hull.data(0), i * 16, f.rig.data(0), i * 16);
        f.cloth.data(0).set(f.rig.data(0).subarray(i * 16, i * 16 + 16), i * 16);
        const c = this.colorOf(t.faction), q = f.cloth.data(1), j = i * 4, h = f.hull.data(0), o = i * 16;
        q[j] = c[0]; q[j + 1] = c[1]; q[j + 2] = c[2]; q[j + 3] = 1;
        for (let p = 0; p < 2; p++) {
          const pile = f.piles.get(t.packs[p]!)!, d = pile.data(0), e = pile.n++ * 16, turn = p ? -1 : 1; // the canvas of both is toward the mast
          for (let a = 0; a < 3; a++) { d[e + a] = h[o + a]! * turn; d[e + 4 + a] = h[o + 4 + a]!; d[e + 8 + a] = h[o + 8 + a]! * turn; d[e + 12 + a] = h[o + 12 + a]! + h[o + 4 + a]! * DECK + h[o + 8 + a]! * PILES[p]!; }
          d[e + 3] = d[e + 7] = d[e + 11] = 0; d[e + 15] = 1;
        }
        if (dry > 0) this.lay(shadow, b.x + 0.07 * L, b.z - 0.03 * L, y, b.face, 0.3 * L * dry, 0.58 * L * dry);
        if (t.selected && !b.sink) this.lay(ring, b.x, b.z, y + up, b.face, 0.42 * L, 0.72 * L);
        // Water breaks at the bow, and goes white all round one that sinks.
        const race = b.way * b.grow;
        for (const e of [1, -1]) this.spray(b.x + (fx * 0.3 + fz * 0.17 * e) * L, b.z + (fz * 0.3 - fx * 0.17 * e) * L, y + up, b.face - e * 0.42, 0.045 * L, 0.24 * L, 0.8 * race);
        this.spray(b.x, b.z, y + up * 0.5, b.face, 0.26 * L, 0.56 * L, 0.2 + 0.16 * race);
        if (b.sink > 0) { const w = Math.sin(Math.PI * Math.min(1, b.sink)); for (const e of [0, 1]) this.spray(b.x + (e ? 0.16 : -0.1) * L, b.z + (e ? -0.05 : 0.08) * L, y + up, b.face + e, (0.3 + 0.35 * b.sink) * L, (0.4 + 0.3 * b.sink) * L, 0.8 * w); }
        // The wake: churned water in the middle, and an arm on either side that opens as it falls behind.
        const { foam: tr } = b;
        let wx = b.x - fx * 0.42 * L, wz = b.z - fz * 0.42 * L;
        for (let m = 0; m < b.marks; m++) {
          const ox = tr[m * 3]!, oz = tr[m * 3 + 1]!, gap = Math.hypot(wx - ox, wz - oz), age = Math.max((m + 1) / (MARKS + 1), tr[m * 3 + 2]! / LASTS_S), a = gap > 1e-6 ? Math.atan2(wx - ox, wz - oz) : b.face, cx = (wx + ox) / 2, cz = (wz + oz) / 2, arm = (0.13 + 0.24 * age) * long, len = Math.max(0.1 * long, gap * 0.95), fade = (1 - age) ** 1.3 * b.grow;
          this.spray(cx, cz, y + up * 0.5, a, (0.1 + 0.08 * age) * long, len, 0.6 * fade);
          for (const e of [1, -1]) this.spray(cx + Math.cos(a) * arm * e, cz - Math.sin(a) * arm * e, y + up * 0.5, a - e * 0.12, 0.05 * long, len, 0.65 * fade);
          wx = ox; wz = oz;
        }
        i++;
      }
      f.hull.n = f.rig.n = f.cloth.n = i;
    }
    this.levels.forEach((f, l) => { if (!f) return; if (l !== n || !N) for (const m of [f.hull, f.rig, f.cloth, ...f.piles.values()]) m.n = 0; for (const m of [f.hull, f.rig, f.cloth, ...f.piles.values()]) m.done(this.visible); });
    shadow.done(this.visible); ring.done(this.visible); foam.done(this.visible);
  }
}
