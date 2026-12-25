// The ship of a fleet on the campaign map (#316): Art's warships (src/render/style/ships/) as one figure on the map.
// Nothing else on the map knows how a ship is made. Its bow is toward +z, its water line at y 0, and it is as long as
// `LONG` says, in metres of the figures: a ship stands beside a man of 1.8 and is read from the same distance.
//
// Every fleet of a navy shares one set of shapes on the graphics card, so another fleet costs a few draw calls and no
// memory. The finer shapes are made the first time he comes near enough to see them.
import type { Scene } from '@babylonjs/core/scene';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { FactionCode } from '../../../shared/hexmap';
import { SAIL_Z } from '../../style/ships/fleet';
import { SHIP_PARTS, SHIPS, shipFor, shipMeshes, shipPose, type ShipId, type ShipPart } from '../../style/ships/load';

/** What the squadrons of the engine look like. */
const LOOKS: Readonly<Record<string, ShipId>> = { span: 'span_galley', sunbeak: 'sunbeak', fin: 'fin_boat' };
/** How long each is drawn. The small ones are drawn larger than they are, so that they can be made out beside the others. */
const LONG: Readonly<Record<ShipId, number>> = { span_galley: 2.9, sunbeak: 3.5, fin_boat: 2.4 };
/** The least size of a man on the screen, in the device's own pixels, for the middle shapes and for the finest. */
const NEARER = 62, NEAREST = 190;

type Level = 0 | 1 | 2;
type Parts = Partial<Record<ShipPart, Mesh>>;
const made = new WeakMap<Scene, Map<string, Parts>>();
/** The shapes all ships of a navy share. They are never drawn themselves. */
function shapes(scene: Scene, id: ShipId, level: Level): Parts {
  let all = made.get(scene);
  if (!all) made.set(scene, all = new Map());
  const key = `${id}-${level}`;
  let parts = all.get(key);
  if (!parts) { all.set(key, parts = shipMeshes(scene, id, level)); for (const m of Object.values(parts)) m.setEnabled(false); }
  return parts;
}

export class ShipModel {
  readonly node: TransformNode;
  /** Where its mast stands, along the ship: the banner is on it. */
  readonly mast: number;
  private readonly levels: (Parts | undefined)[] = [];
  private readonly mats = new Float32Array(16 * SHIP_PARTS.length);
  private readonly one = new Matrix();
  private readonly start = Math.random() * 60; // a fleet does not row as one with another
  private time = 0; private level: Level | null = null;

  constructor(private readonly scene: Scene, private readonly id: ShipId, private readonly lit: (m: Mesh) => void) {
    this.node = new TransformNode(`ship-${id}`, scene);
    this.mast = id === 'span_galley' ? (SAIL_Z * LONG[id]) / SHIPS[id].length : 0;
  }
  private parts(level: Level): Parts {
    return this.levels[level] ??= Object.fromEntries(Object.entries(shapes(this.scene, this.id, level)).map(([p, m]) => {
      const c = m.clone(`${m.name}-of-fleet`, this.node)!;
      this.lit(c);
      return [p, c];
    })) as Parts;
  }
  /** One frame. `way`: 0 it lies still, 1 it is under way. `px`: how big a man is on the screen. */
  update(dt: number, way: number, px: number): void {
    const level: Level = px > NEAREST ? 0 : px > NEARER ? 1 : 2, parts = this.parts(level);
    if (level !== this.level) { this.level = level; this.levels.forEach((l, k) => { for (const m of Object.values(l ?? {})) m.setEnabled(k === level); }); }
    this.time += dt;
    shipPose(this.id, { x: 0, y: 0, z: 0, heading: 0, scale: LONG[this.id] / SHIPS[this.id].length, time: this.start + this.time, speed: way }, this.mats);
    SHIP_PARTS.forEach((p, i) => { const m = parts[p]; if (m) m.setPreTransformMatrix(Matrix.FromArrayToRef(this.mats, i * 16, this.one)); });
  }
}

/** The ship of a fleet: the kind of its squadrons, or of the faction when they cannot be made out. Tallas builds none, so it is shown in the plainest. `lit` puts the figures' light on a mesh. */
export const shipModel = (scene: Scene, faction: FactionCode, type: string | undefined, lit: (m: Mesh) => void): ShipModel =>
  new ShipModel(scene, (type && LOOKS[type]) || shipFor(faction) || 'span_galley', lit);
