// The siege on the field (#373): one object that the battle view makes, asks and draws, or nothing in a battle without one.
//   scene.ts   what is drawn (props.ts: the ram, the roof and the gate, which Art can replace)
//   orders.ts  the panel, taps and hover    words.ts  what they say    map.ts  the small map    setup.ts  the sandbox's choice
import type { Scene } from '@babylonjs/core/scene';
import type { BattleCamera } from '../camera/camera';
import type { Hud } from '../hud/hud';
import type { Minimap } from '../hud/minimap';
import type { MeshKit } from '../scene/mesh-kit';
import type { City } from '../scene/walls';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import { drawSiege } from './map';
import { SiegeOrders } from './orders';
import { SiegeScene } from './scene';

export interface SiegeDeps {
  readonly scene: Scene; readonly kit: MeshKit; readonly camera: BattleCamera; readonly session: Session; readonly sel: Selection; readonly hud: Hud; readonly minimap: Minimap;
  readonly city: City; readonly H: (x: number, z: number) => number; readonly baked: boolean; readonly phone: boolean; select(u: UnitView): void; coarse(): boolean;
}
export class Siege {
  private shown: SiegeScene; private S: Session['S']; private readonly orders: SiegeOrders;
  constructor(private readonly d: SiegeDeps) {
    this.S = d.session.S; this.shown = this.build(); this.orders = new SiegeOrders({ ...d, shown: () => this.shown });
    d.minimap.overlay = (g, W, to) => { const Z = d.session.S.siege; if (Z) drawSiege(g, W, to, Z, d.session.me, this.shown.inward); };
  }
  private build(): SiegeScene { const d = this.d; return new SiegeScene(d.kit, d.session.S, d.H, d.city, d.camera.cam, d.session.me, d.baked, d.phone); }
  /** Before the men are drawn. `part`: how much of the next tick has passed, 0 to 1. */
  frame(dt: number, part: number): void {
    const S = this.d.session.S; if (S !== this.S) { this.S = S; this.shown.dispose(); this.shown = this.build(); this.orders.reset(); } // another battle, or its replay
    this.shown.frame(dt, S.tick + part); this.orders.frame(dt);
  }
  lift(x: number, z: number): number { return this.shown.lift(x, z); }
  tap(x: number, y: number): boolean { return this.orders.tap(x, y); }
  hover(x: number, y: number): readonly [string, string] | null { return this.orders.hover(x, y); }
  leave(): void { this.orders.leave(); }
  get count(): { puffs: number; stones: number } { return this.shown.count; }
}
export const siegeOf = (d: SiegeDeps): Siege | null => (d.session.S.siege ? new Siege(d) : null);
