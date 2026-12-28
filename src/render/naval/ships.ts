// The ships on the water (#379); their oars are in oars.ts and their wakes in foam.ts. Every piece of every kind of ship is one mesh with an instance for each ship, so a
// fleet costs the same number of draw calls however large it is.
import type { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CRAFT, fit, rows, sails, type Navy, type SeaEvent, type Vessel, type Wind } from '../../naval';
import { Many } from './many';
import { MODEL } from './models';
import { buildGalley } from '../style/ships/galley';
import { flagPose, prizeFlag, SHIP_PARTS, SHIPS, shipPose, wearOf, WEARS, type Sailing, type Wear } from '../style/ships/load';
import { pack, SKINS, type Bag } from '../style/ships/shapes';
import { sailSkin, skinned, skinOf } from '../style/ships/skin';
import type { FactionId } from '../style/types';

const BRIDGE = SHIP_PARTS.indexOf('bridge');
/** Where a ship is at the moment that is drawn, between two steps of the battle. */
export interface Seen { x: number; z: number; heading: number }

/** Metres from the camera within which a ship is drawn with everything there is on it, and with its finest hull. */
export const NEAR = 300, FINE = 150;

/** The pieces of a kind of ship: one mesh for everything of the same stuff. */
interface Kind { readonly hull: readonly Many[]; readonly bridge: readonly Many[] }
export class Fleet {
  private readonly kinds = new Map<string, Kind>();
  /** For each ship: 0 far off, 1 near, 2 very near. */ readonly near: Uint8Array;
  private readonly flags = new Map<Navy, Many>(); private readonly hoisted: number[]; /** For each ship, the navy whose crew took it. */ private readonly victor: (Navy | null)[];
  /** The hull of each ship as it was drawn last, sixteen numbers each: the marines stand on it. */
  readonly hulls: Float32Array;
  /** Radians each ship leans over to the wind in its sails, more than 0 to the right. */ readonly heel: number[] = [];
  /** What throws a shadow. */ readonly meshes: Mesh[] = [];
  private readonly one = new Float32Array(16 * SHIP_PARTS.length);
  /** `size`: pixels of the pictures of wood and cloth. `reach`: how much of the distances below counts, less on a small device. */
  constructor(scene: Scene, ships: readonly Vessel[], size: number, private readonly reach = 1) {
    this.near = new Uint8Array(ships.length);
    for (const navy of new Set(ships.map(s => s.navy))) {
      const most = ships.filter(s => s.navy === navy).length, id = MODEL[navy];
      const make = (name: string, b: Bag, far: boolean): Many[] => (far ? [['plank', pack(b)] as const] : SKINS.map(k => [k, b[k]] as const)).filter(([, g]) => g.verts).map(([k, g]) => { const m = skinned(scene, `${name}-${k}`, g); m.material = skinOf(scene, k, size); m.receiveShadows = true; this.meshes.push(m); return new Many(m, most); });
      for (const wear of WEARS) for (const lod of [0, 1, 2] as const) { const s = buildGalley(id, lod, wear), name = `${navy}-${wear}-${lod}`; this.kinds.set(`${navy} ${wear} ${lod}`, { hull: make(name, s.hull, lod === 2), bridge: make(`${name}-bridge`, s.bridge, lod === 2) }); }
    }
    this.hulls = new Float32Array(16 * ships.length); this.hoisted = ships.map(() => 0);
    // The winner of a prize hoists his navy's flag on it.
    this.victor = ships.map(() => null);
    for (const navy of new Set(ships.map(s => s.navy))) { const id = MODEL[navy], m = prizeFlag(scene, SHIPS[id].faction as FactionId); m.material = sailSkin(scene, id, size); this.meshes.push(m); this.flags.set(navy, new Many(m, ships.length)); }
  }
  hear(e: SeaEvent, ships: readonly Vessel[]): void { if (e.kind === 'taken') this.victor[e.ship] = ships[e.by]!.navy; }
  draw(ships: readonly Vessel[], seen: readonly Seen[], time: number, wind: Wind, dt: number, eye: { readonly x: number; readonly y: number; readonly z: number }): void {
    for (const k of this.kinds.values()) for (const m of [...k.hull, ...k.bridge]) m.begin();
    for (const f of this.flags.values()) f.begin();
    ships.forEach((s, i) => {
      if (s.sink >= 1 || s.gone) return;
      const at = seen[i]!, share = s.speed / CRAFT[s.navy].speed, wear: Wear = wearOf(s.hull), far = Math.hypot(at.x - eye.x, eye.y, at.z - eye.z) / this.reach, sailing = !rows(s) && sails(s, wind), blow = Math.max(0, 1 - s.struckAgo / 1.6);
      this.near[i] = far < FINE ? 2 : far < NEAR ? 1 : 0;
      const pose: Sailing = { x: at.x, y: 0, z: at.z, heading: at.heading, scale: 1, time: time + i * 1.7, speed: sailing ? 1 : fit(s) ? Math.min(1, Math.abs(share)) : 0, hull: s.hull, lean: s.lean, sink: s.sink, heel: s.lean * -0.16 * blow * Math.cos(s.struckAgo * 5) + (this.heel[i] ?? 0),
        ...(s.grip !== null && s.navy === 'span' && { bridge: Math.min(1, s.held / 1.3) ** 2 }) };
      shipPose(MODEL[s.navy], pose, this.one); this.hulls.set(this.one.subarray(0, 16), i * 16);
      const flag = this.victor[i]; if (flag && s.hull > 0) { this.hoisted[i] = Math.min(1, this.hoisted[i]! + dt / 3); this.flags.get(flag)!.add(flagPose(MODEL[s.navy], pose, this.hoisted[i]!, new Float32Array(16), 0, wind.to), 0); }
      const kind = this.kinds.get(`${s.navy} ${wear} ${far < FINE ? 0 : far < NEAR ? 1 : 2}`)!;
      for (const m of kind.hull) m.add(this.one, 0); for (const m of kind.bridge) m.add(this.one, BRIDGE * 16);
    });
    for (const k of this.kinds.values()) for (const m of [...k.hull, ...k.bridge]) m.end();
    for (const f of this.flags.values()) f.end();
  }
}
