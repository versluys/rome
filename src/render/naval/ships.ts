// The ships and their wakes on the water (#379). Every piece of every kind of ship is one mesh with an instance for each ship, so a
// fleet costs the same number of draw calls however large it is.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CRAFT, rows, sails, type Navy, type Vessel, type Wind } from '../../naval';
import { SHIP_PARTS, shipMeshes, shipPose, wearOf, WEARS, type ShipId, type Wear } from '../style/ships/load';

export const MODEL: Readonly<Record<Navy, ShipId>> = { span: 'span_galley', sunbeak: 'sunbeak', fin: 'fin_boat' };
/** The banks of oars among the pieces: a side that has lost all its oars is drawn without them. */
const RIGHT = SHIP_PARTS.indexOf('oarsR'), LEFT = SHIP_PARTS.indexOf('oarsL');
/** Where a ship is at the moment that is drawn, between two steps of the battle. */
export interface Seen { x: number; z: number; heading: number }

class Many {
  private readonly m: Float32Array; private n = 0;
  constructor(private readonly mesh: Mesh, most: number) { this.m = new Float32Array(16 * most); mesh.thinInstanceSetBuffer('matrix', this.m, 16, false); mesh.thinInstanceCount = 0; mesh.setEnabled(false); }
  begin(): void { this.n = 0; }
  add(from: Float32Array, at: number): void { this.m.set(from.subarray(at, at + 16), 16 * this.n++); }
  end(): void { this.mesh.setEnabled(this.n > 0); this.mesh.thinInstanceCount = this.n; if (this.n) this.mesh.thinInstanceBufferUpdated('matrix'); }
}

export class Fleet {
  private readonly kinds = new Map<string, (Many | null)[]>();
  private readonly wakes: Many;
  private readonly one = new Float32Array(16 * SHIP_PARTS.length);
  constructor(scene: Scene, ships: readonly Vessel[], lod: 0 | 1 | 2) {
    for (const navy of new Set(ships.map(s => s.navy))) {
      const most = ships.filter(s => s.navy === navy).length;
      for (const wear of WEARS) { const parts = shipMeshes(scene, MODEL[navy], lod, { wear }); this.kinds.set(`${navy} ${wear}`, SHIP_PARTS.map(p => (parts[p] ? new Many(parts[p]!, most) : null))); }
    }
    this.wakes = new Many(wake(scene), ships.length);
  }
  draw(ships: readonly Vessel[], seen: readonly Seen[], time: number, wind: Wind): void {
    for (const k of this.kinds.values()) for (const m of k) m?.begin();
    this.wakes.begin();
    ships.forEach((s, i) => {
      if (s.sink >= 1) return;
      const at = seen[i]!, craft = CRAFT[s.navy], share = s.speed / craft.speed, wear: Wear = wearOf(s.hull), sailing = !rows(s) && sails(s, wind), blow = Math.max(0, 1 - s.struckAgo / 1.6);
      shipPose(MODEL[s.navy], { x: at.x, y: 0, z: at.z, heading: at.heading, scale: 1, time: time + i * 1.7, speed: sailing ? 1 : Math.min(1, Math.abs(share)), hull: s.hull, lean: s.lean, sink: s.sink, heel: s.lean * -0.16 * blow * Math.cos(s.struckAgo * 5),
        ...(!rows(s) && !sailing && s.hull > 0 && { strike: 1 }), ...(share < -0.05 && { oars: [-0.7, -0.7] as const }) }, this.one);
      this.kinds.get(`${s.navy} ${wear}`)!.forEach((m, k) => { if (!(k === RIGHT && s.oars[0] <= 0) && !(k === LEFT && s.oars[1] <= 0)) m?.add(this.one, k * 16); });
      if (share > 0.15 && s.sink === 0) {
        const c = Math.cos(at.heading), n = Math.sin(at.heading), wide = craft.beam * 1.6, long = craft.length * (0.6 + 1.6 * Math.min(1.4, share)), back = craft.length * 0.3;
        this.one.set([c * wide, 0, -n * wide, 0, 0, 1, 0, 0, n * long, 0, c * long, 0, at.x + n * back, 0.06, at.z + c * back, 1]);
        this.wakes.add(this.one, 0);
      }
    });
    for (const k of this.kinds.values()) for (const m of k) m?.end();
    this.wakes.end();
  }
}

/** The white water behind a ship: it opens and fades astern. */
function wake(scene: Scene): Mesh {
  const m = new Mesh('wake', scene), v = new VertexData(), pos: number[] = [], col: number[] = [], idx: number[] = [], N = 6;
  for (let i = 0; i <= N; i++) { const t = i / N, w = 0.55 + 1.1 * t, a = 0.5 * (1 - t) * Math.min(1, 6 * t + 0.25); for (const [x, k] of [[-w, 0], [-w * 0.45, 1], [0, 0.35], [w * 0.45, 1], [w, 0]] as const) { pos.push(x, 0, -t); col.push(0.93, 0.97, 1, a * k); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, b = a + 5; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  v.positions = pos; v.colors = col; v.indices = idx; v.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0)); v.applyToMesh(m);
  const mat = new StandardMaterial('wake', scene); mat.disableLighting = true; mat.emissiveColor = Color3.White(); mat.backFaceCulling = false; mat.zOffset = -2;
  m.material = mat; m.hasVertexAlpha = true; m.isPickable = false; m.alwaysSelectAsActiveMesh = true;
  return m;
}
