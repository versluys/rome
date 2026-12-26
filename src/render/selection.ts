// The player's selected units. Selecting one unit of a group selects the whole group.
import type { BattleStateView, UnitView } from './sim-view';

export class Selection {
  private readonly set = new Set<UnitView>();

  /**
   * orderable is false while no unit may take orders (a post-battle replay, issue #71): units can
   * still be selected and looked at, but ready() is empty, so every order path has nothing to order.
   */
  constructor(
    private readonly state: () => BattleStateView, private readonly active: (u: UnitView) => boolean,
    private readonly orderable: () => boolean = () => true,
    /** Under generals (#369) he can only pick units of the army he leads himself. */ private readonly may: (u: UnitView) => boolean = () => true,
  ) {}

  get size(): number { return this.set.size; }
  has(u: UnitView): boolean { return this.set.has(u); }
  /** Every selected unit, in selection order. */
  all(): UnitView[] { return [...this.set]; }
  /** Selected units that can take orders (not routing or gone). */
  ready(): UnitView[] { return this.orderable() ? [...this.set].filter(u => u.state === 'ready') : []; }
  clear(): void { this.set.clear(); }

  /** Add a unit, and every active unit of its group. */
  add(u: UnitView): void {
    if (u.group) { for (const o of this.state().units) if (o.group === u.group && this.active(o) && this.may(o)) this.set.add(o); }
    else if (this.may(u)) this.set.add(u);
  }
  /** Remove a unit, and its whole group. */
  remove(u: UnitView): void {
    if (u.group) { for (const o of this.state().units) if (o.group === u.group) this.set.delete(o); }
    else this.set.delete(u);
  }
  /** Add a single unit without group expansion (the All button). */
  addOnly(u: UnitView): void { if (this.may(u)) this.set.add(u); }
  /** The same units in a battle that was set up anew: a unit keeps its place in the list. */
  follow(units: readonly UnitView[]): void { const ids = [...this.set].map(u => u.id); this.set.clear(); for (const i of ids) { const u = units[i]; if (u) this.set.add(u); } }
  /** Drop units that left the field. */
  prune(): void { for (const u of [...this.set]) if (!this.active(u)) this.set.delete(u); }
}
