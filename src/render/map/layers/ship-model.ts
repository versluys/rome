// The ship of a fleet on the campaign map (#316): Art's warships (src/render/style/ships/) as one figure on the map.
// Nothing else on the map knows how a ship is made. Its bow is toward +z, its water line at y 0, and it is as long as
// `LONG` says (ship-size.ts), in metres of the figures: a ship stands beside a man of 1.8 and is read from the same distance.
//
// Every fleet of a faction with the same kind of ship shares one set of shapes on the graphics card, so another fleet costs a few draw calls and no
// memory. The finer shapes are made the first time he comes near enough to see them.
import type { Scene } from '@babylonjs/core/scene';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { FactionCode } from '../../../shared/hexmap';
import { SAIL_Z } from '../../style/ships/fleet';
import { GROUP } from './layer';
import { LONG, LOOKS } from './ship-size';
import { SHIP_PARTS, SHIPS, shipFor, shipMeshes, shipPose, waterline, wearOf, type ShipId, type ShipPart, type Wear } from '../../style/ships/load';

/** The least size of a man on the screen, in the device's own pixels, for the middle shapes and for the finest. */
const NEARER = 62, NEAREST = 190;

type Level = 0 | 1 | 2;
const levelAt = (px: number): Level => (px > NEAREST ? 0 : px > NEARER ? 1 : 2);
type Parts = Partial<Record<ShipPart, Mesh>>;
const made = new WeakMap<Scene, Map<string, Parts>>();
/** The shapes all ships of a kind and an owner share. They are never drawn themselves. */
function shapes(scene: Scene, id: ShipId, faction: FactionCode, level: Level, wear: Wear): Parts {
  let all = made.get(scene);
  if (!all) made.set(scene, all = new Map());
  const key = `${id}-${faction}-${level}-${wear}`;
  let parts = all.get(key);
  if (!parts) { all.set(key, parts = shipMeshes(scene, id, level, { wear, faction })); for (const m of Object.values(parts)) m.setEnabled(false); }
  return parts;
}

export class ShipModel {
  readonly node: TransformNode;
  /** Where its mast stands, along the ship: the banner is on it. */
  readonly mast: number;
  /** Its hull in a hundred: under 90 it is torn and lies lower, under 50 it is a wreck (#319). */
  hull = 100;
  /** The pieces it has been drawn with so far, by level and wear. */
  private readonly made = new Map<string, Parts>();
  /** Hides what of a hurt or sinking hull is under the water, which the map cannot, because ships are drawn over it. */
  private line: Mesh | null = null;
  private readonly mats = new Float32Array(16 * SHIP_PARTS.length);
  private readonly one = new Matrix();
  /** What its oars and its rocking go by, seconds. A fleet does not row as one with another. */
  clock = Math.random() * 60;
  private shown = '';

  constructor(private readonly scene: Scene, private readonly id: ShipId, private readonly faction: FactionCode, private readonly lit: (m: Mesh) => void) {
    this.node = new TransformNode(`ship-${id}`, scene);
    this.mast = id === 'span_galley' ? (SAIL_Z * LONG[id]) / SHIPS[id].length : 0;
  }
  /** Makes the pieces it will need at a size and with a hull, ahead of time. */
  warm(px: number, hull: number): void { const was = this.shown; this.parts(levelAt(px), wearOf(hull)); if (was) this.turnOn(was); }
  /** Lets go of the pieces that are not on show: after a battle there are some for each size and wear it was seen in. */
  trim(): void { for (const [k, l] of [...this.made]) if (k !== this.shown) { this.made.delete(k); for (const m of Object.values(l)) m.dispose(); } }
  private turnOn(key: string): void { this.shown = key; for (const [k, l] of this.made) for (const m of Object.values(l)) m.setEnabled(k === key); }
  private parts(level: Level, wear: Wear): Parts {
    const key = `${level}${wear}`;
    let parts = this.made.get(key);
    if (!parts) this.made.set(key, parts = Object.fromEntries(Object.entries(shapes(this.scene, this.id, this.faction, level, wear)).map(([p, m]) => {
      const c = m.clone(`${m.name}-of-fleet`, this.node)!;
      this.lit(c);
      return [p, c];
    })) as Parts);
    if (key !== this.shown) this.turnOn(key);
    return parts;
  }
  /** One frame. `way`: 0 it lies still, 1 it is under way. `px`: how big a man is on the screen. `sink`: 0 afloat, 1 gone under, in the way of her navy. */
  update(dt: number, way: number, px: number, sink = 0): void {
    const level = levelAt(px), wear = wearOf(this.hull), wet = wear !== 'whole' || sink > 0, parts = this.parts(level, wear);
    if (wet && !this.line) { this.line = waterline(this.scene); this.line.parent = this.node.parent; this.line.renderingGroupId = GROUP.highlight; }
    this.line?.setEnabled(wet);
    this.line?.scaling.setAll(LONG[this.id] * (sink ? 3 : 0.75)); // seen at a slant, what is deep under shows past the edge of a small one
    this.clock += dt;
    shipPose(this.id, { x: 0, y: 0, z: 0, heading: 0, scale: LONG[this.id] / SHIPS[this.id].length, time: this.clock, speed: sink ? 0 : way, hull: this.hull, sink }, this.mats);
    SHIP_PARTS.forEach((p, i) => { const m = parts[p]; if (m) m.setPreTransformMatrix(Matrix.FromArrayToRef(this.mats, i * 16, this.one)); });
  }
}

/** The ship of a fleet: the kind of its squadrons, or of the faction when they cannot be made out. Tallas builds none, so it is shown in the plainest. She wears the colors of the faction that leads the fleet, whoever built her (Eric, Dec 27). `lit` puts the figures' light on a mesh. */
export const shipModel = (scene: Scene, faction: FactionCode, type: string | undefined, lit: (m: Mesh) => void): ShipModel =>
  new ShipModel(scene, (type && LOOKS[type]) || shipFor(faction) || 'span_galley', faction, lit);
