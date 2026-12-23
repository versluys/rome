// What the player is told while an order is carried out. Every event goes through here, so nothing he cannot
// see gets out: another faction's march is cut to the part he saw, and never says where it is going.
import { type CampaignArmy, type CampaignEvent, type CampaignState } from '../shared/campaign';
import type { Land } from './land';
import { eyes, sight, sizeOf } from './sight';

export class News {
  readonly events: CampaignEvent[] = [];
  /** Where other factions' armies stood in his sight when he gave the order. Only there can he have meant to attack one. */
  readonly stood: ReadonlySet<string>;
  /** Every hex his own armies have been in since. */
  readonly trod = new Set<string>();
  /** In sight when he gave the order, or reported since. */
  private readonly told: Set<number>;
  constructor(private readonly l: Land, s: CampaignState) {
    this.told = new Set(sight(l, s).keys());
    this.stood = new Set(s.armies.filter(a => a.faction !== s.player && this.told.has(a.id)).map(a => a.hex));
  }

  add(e: CampaignEvent): void { this.events.push(e); }

  heard(a: CampaignArmy): boolean { return this.told.has(a.id); }
  /** Another faction's army has come into sight. Said once for each order. */
  spot(a: CampaignArmy, hex = a.hex): void {
    if (this.told.has(a.id)) return;
    this.told.add(a.id);
    this.add({ kind: 'spotted', hex, army: a.id, text: `The ${a.name} comes into sight ${this.l.at(hex)}: ${sizeOf(a)}.` });
  }
  /** Report everybody in sight who has not been reported yet. */
  look(s: CampaignState): void {
    const seen = sight(this.l, s);
    for (const a of s.armies) if (seen.has(a.id)) this.spot(a);
  }

  /**
   * An army walked a way. `text` is for one the player sees all the way. Of another faction's march he hears
   * the parts he saw, as he stood then (`s`), and nothing when he saw none.
   */
  walked(s: CampaignState, a: CampaignArmy, path: readonly string[], text: string): void {
    if (a.faction === s.player) { path.forEach(h => this.trod.add(h)); this.add({ kind: 'marched', hex: path[path.length - 1]!, army: a.id, ...(path.length > 1 && { path }), text }); return; }
    const see = eyes(this.l, s);
    let lost = false;
    for (let i = 0; i < path.length; i++) {
      if (!see(path[i]!)) continue;
      let j = i;
      while (j + 1 < path.length && see(path[j + 1]!)) j++;
      const hex = path[j]!, part = path.slice(i, j + 1), gone = j < path.length - 1;
      this.spot(a, path[i]);
      if (part.length > 1 || gone || lost) this.add({
        kind: 'marched', hex, army: a.id, ...(part.length > 1 && { path: part }),
        text: gone ? `The ${a.name} marches out of sight ${this.l.at(hex)}.` : part.length === path.length ? text : `The ${a.name} is on the march ${this.l.at(hex)}.`,
      });
      lost = gone; i = j;
    }
  }

  /** A far smaller army got away from another. When the player does not see that other army, he sees only a march. */
  slipped(s: CampaignState, a: CampaignArmy, path: readonly string[], by: CampaignArmy): void {
    const see = eyes(this.l, s), mine = a.faction === s.player;
    if (mine) path.forEach(h => this.trod.add(h));
    if (!mine && by.faction !== s.player && !see(by.hex)) { this.walked(s, a, path, `The ${a.name} is on the march ${this.l.at(path[path.length - 1]!)}.`); return; }
    let n = 0;
    while (n < path.length && (mine || see(path[n]!))) n++;
    if (n) {
      this.spot(a, path[0]);
      const hex = path[n - 1]!, part = path.slice(0, n);
      this.add({ kind: 'slipped', hex, army: a.id, ...(n > 1 && { path: part }), text: `The ${a.name} is far outnumbered by the ${by.name}. It slips away ${n < path.length ? 'out of sight' : `and stands ${this.l.at(hex)}`}.` });
    }
    // It may come into sight again farther on.
    if (n < path.length) this.walked(s, a, path.slice(n), `The ${a.name} is on the march ${this.l.at(path[path.length - 1]!)}.`);
  }
}
