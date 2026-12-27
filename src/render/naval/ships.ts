// The ships and their wakes on the water (#379). Every piece of every kind of ship is one mesh with an instance for each ship, so a
// fleet costs the same number of draw calls however large it is.
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CRAFT, fit, rows, sails, type Vessel, type Wind } from '../../naval';
import { alongside } from './places';
import { Many } from './many';
import { MODEL } from './models';
import { flagPose, prizeFlag, SHIP_PARTS, SHIPS, shipMeshes, shipPose, wearOf, WEARS, type Sailing, type Wear } from '../style/ships/load';
import type { FactionId } from '../style/types';

/** The banks of oars among the pieces: a side that has lost all its oars is drawn without them. */
const RIGHT = SHIP_PARTS.indexOf('oarsR'), LEFT = SHIP_PARTS.indexOf('oarsL');
/** Where a ship is at the moment that is drawn, between two steps of the battle. */
export interface Seen { x: number; z: number; heading: number }

/** Metres from the camera within which a ship is drawn with everything there is on it, and with its finest hull. */
export const NEAR = 300, FINE = 150;

export class Fleet {
  private readonly kinds = new Map<string, (Many | null)[]>();
  /** For each ship: 0 far off, 1 near, 2 very near. */ readonly near: Uint8Array;
  private readonly wakes: Many; private readonly flags: Many[]; private readonly hoisted: number[];
  /** The hull of each ship as it was drawn last, sixteen numbers each: the marines stand on it. */
  readonly hulls: Float32Array;
  /** Radians each ship leans over to the wind in its sails, more than 0 to the right. */ readonly heel: number[] = [];
  private readonly one = new Float32Array(16 * SHIP_PARTS.length);
  constructor(scene: Scene, ships: readonly Vessel[]) {
    this.near = new Uint8Array(ships.length);
    for (const navy of new Set(ships.map(s => s.navy))) {
      const most = ships.filter(s => s.navy === navy).length;
      for (const wear of WEARS) for (const lod of [0, 1] as const) { const parts = shipMeshes(scene, MODEL[navy], lod, { wear, bare: true }); this.kinds.set(`${navy} ${wear} ${lod}`, SHIP_PARTS.map(p => (parts[p] ? new Many(parts[p]!, most) : null))); }
    }
    this.wakes = new Many(wake(scene), ships.length); this.hulls = new Float32Array(16 * ships.length); this.hoisted = ships.map(() => 0);
    // The winner of a prize hoists his navy's flag on it.
    this.flags = ([0, 1] as const).map(side => { const faction = SHIPS[MODEL[ships.find(s => s.side === side)!.navy]].faction as FactionId; return new Many(prizeFlag(scene, faction), ships.length); });
  }
  draw(ships: readonly Vessel[], seen: readonly Seen[], time: number, wind: Wind, dt: number, eye: { readonly x: number; readonly y: number; readonly z: number }): void {
    for (const k of this.kinds.values()) for (const m of k) m?.begin();
    this.wakes.begin(); for (const f of this.flags) f.begin();
    ships.forEach((s, i) => {
      if (s.sink >= 1 || s.gone) return;
      const at = seen[i]!, craft = CRAFT[s.navy], share = s.speed / craft.speed, wear: Wear = wearOf(s.hull), far = Math.hypot(at.x - eye.x, eye.y, at.z - eye.z), sailing = !rows(s) && sails(s, wind), blow = Math.max(0, 1 - s.struckAgo / 1.6);
      this.near[i] = far < FINE ? 2 : far < NEAR ? 1 : 0;
      const pose: Sailing = { x: at.x, y: 0, z: at.z, heading: at.heading, scale: 1, time: time + i * 1.7, speed: sailing ? 1 : fit(s) ? Math.min(1, Math.abs(share)) : 0, hull: s.hull, lean: s.lean, sink: s.sink, heel: s.lean * -0.16 * blow * Math.cos(s.struckAgo * 5) + (this.heel[i] ?? 0),
        ...(s.grip !== null && s.navy === 'span' && { bridge: Math.min(1, s.held / 1.3) ** 2 }), ...(share < -0.05 && { oars: [-0.7, -0.7] as const }) };
      shipPose(MODEL[s.navy], pose, this.one); this.hulls.set(this.one.subarray(0, 16), i * 16);
      if (s.taken !== null && s.hull > 0) { this.hoisted[i] = Math.min(1, this.hoisted[i]! + dt / 3); this.flags[s.taken]!.add(flagPose(MODEL[s.navy], pose, this.hoisted[i]!, new Float32Array(16), 0, wind.to), 0); }
      // Oars come in on the side where another ship lies.
      const lies = alongside(ships, s);
      this.kinds.get(`${s.navy} ${wear} ${far < FINE ? 0 : 1}`)!.forEach((m, k) => { if (!(k === RIGHT && (s.oars[0] <= 0 || lies.right)) && !(k === LEFT && (s.oars[1] <= 0 || lies.left))) m?.add(this.one, k * 16); });
      if (share > 0.15 && s.sink === 0) {
        const c = Math.cos(at.heading), n = Math.sin(at.heading), wide = craft.beam * 1.6, long = craft.length * (0.6 + 1.6 * Math.min(1.4, share)), back = craft.length * 0.3;
        this.one.set([c * wide, 0, -n * wide, 0, 0, 1, 0, 0, n * long, 0, c * long, 0, at.x + n * back, 0.06, at.z + c * back, 1]);
        this.wakes.add(this.one, 0);
      }
    });
    for (const k of this.kinds.values()) for (const m of k) m?.end();
    this.wakes.end(); for (const f of this.flags) f.end();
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
