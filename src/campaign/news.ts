// What the player is told while an order is carried out. Every event goes through here, so nothing he cannot
// see gets out: another faction's march is cut to the part he saw, and never says where it is going.
import { FACTION_NAMES, type CampaignArmy, type CampaignEvent, type CampaignState, type Sighting, type SideId } from '../shared/campaign';
import { ground } from './ground';
import type { Land, Place } from './land';
import { eyes, lookFrom, made, posts, sight, sizeOf } from './sight';

export const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`);

export class News {
  readonly events: CampaignEvent[] = [];
  /** Where other factions' armies stood in his sight when he gave the order. Only there can he have meant to attack one. */
  readonly stood: ReadonlySet<string>;
  /** Every hex his own armies have been in since. */
  readonly trod = new Set<string>();
  /** Fleets a sea battle has told him of. */
  readonly met = new Set<number>();
  /** In sight when he gave the order, or reported since. */
  private readonly told: Set<number>;
  /** The state as far as it has come. */
  now: CampaignState;
  private old: ReadonlySet<string> | undefined;
  constructor(private l: Land, private readonly s: CampaignState) {
    this.now = s;
    this.told = new Set(sight(l, s).keys());
    this.stood = new Set(s.armies.filter(a => a.faction !== s.player && this.told.has(a.id)).map(a => a.hex));
  }

  /** New towns stand: from now on he is told of the land with them. */
  onto(l: Land, s: CampaignState): void { this.l = l; this.now = s; }

  add(e: CampaignEvent): void { this.events.push(e); }

  /** What stands in this hex was known to him when he gave the order. */
  knew(hex: string): boolean { return (this.old ??= ground(this.l, this.s).known).has(hex); }
  /** The same by now, with all he has seen since. */
  knows(hex: string): boolean { return this.knew(hex) || made(lookFrom(this.l, this.now, [...new Set([...this.trod, ...posts(this.now)])]), this.l.spot(hex)) !== null; }
  /** What a hex is called after "to" or "toward", without the name of a town he has not found (#291). */
  place(hex: string): string { return this.name(hex)[1]; }
  /** "at Yuba", "on Donner Pass", "in the Yuba region". */
  at(hex: string): string { return this.name(hex).join(' '); }
  private name(hex: string): readonly [string, string] { return this.l.name(hex, this.l.placeAt.get(hex)?.kind === 'town' && this.knows(hex)); }

  /** How well he sees what happens in these hexes, which is how well he sees the worst of them. Null when he does not see them all. */
  sees(s: CampaignState, hexes: readonly string[]): Sighting['detail'] | null { const see = eyes(this.l, s), all = hexes.map(see); return all.includes(null) ? null : all.includes('rough') ? 'rough' : 'full'; }

  /** What others have taken from each other in this order, in the order it fell. */
  private readonly wins: { readonly place: Place; readonly by: SideId; readonly from: SideId }[] = [];
  won(place: Place, by: SideId, from: SideId): void { this.wins.push({ place, by, from }); }
  /** One line for each pair of factions, at the end of the order. Who holds a region is common knowledge. A town that fell alone is told of only when he has found it. */
  tidings(): void {
    const told = this.wins.filter(w => w.place.kind === 'capital' || this.knows(w.place.hex)), pairs = [...new Set(told.map(w => `${w.by} ${w.from}`))];
    for (const pair of pairs) {
      const all = told.filter(w => `${w.by} ${w.from}` === pair), { by, from, place } = all[0]!, names = [...new Set(all.map(w => w.place.name))];
      this.add({ kind: 'taken', hex: place.hex, place: place.id, text: `${FACTION_NAMES[by]} takes ${list(names)} from ${FACTION_NAMES[from]}.` });
    }
  }

  heard(a: CampaignArmy): boolean { return this.told.has(a.id); }
  /** Another faction's army has come into sight. Said once for each order. */
  spot(a: CampaignArmy, hex = a.hex): void {
    if (this.told.has(a.id)) return;
    this.told.add(a.id);
    this.add({ kind: 'spotted', hex, army: a.id, text: `The ${a.name} comes into sight ${this.at(hex)}: ${sizeOf(a)}.` });
  }
  /** Report everybody of the other factions in sight who has not been reported yet. */
  look(s: CampaignState): void {
    this.now = s;
    const seen = sight(this.l, s);
    for (const a of s.armies) if (a.faction !== s.player && seen.has(a.id)) this.spot(a);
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
        text: gone ? `The ${a.name} marches out of sight ${this.at(hex)}.` : part.length === path.length ? text : `The ${a.name} is on the march ${this.at(hex)}.`,
      });
      lost = gone; i = j;
    }
  }

  /**
   * An army runs from another, `by`: it is far smaller, it lost the battle, or the player withdraws it. `into` is the capital it runs to.
   * He hears where it goes only when he sees it get there.
   */
  ran(s: CampaignState, a: CampaignArmy, path: readonly string[], by: CampaignArmy, beaten: boolean | 'withdraws', into?: Place): void {
    const see = eyes(this.l, s), mine = a.faction === s.player, end = path[path.length - 1]!, army = a.id ? { army: a.id } : {}, passing = `The ${a.name} is on the march ${this.at(end)}.`;
    if (mine) path.forEach(h => this.trod.add(h));
    const why = beaten ? '' : `The ${a.name} is far outnumbered${mine || by.faction === s.player || see(by.hex) ? ` by the ${by.name}` : ''}. `, It = beaten ? `The ${a.name}` : 'It';
    const home = into && `${It} ${beaten === 'withdraws' ? 'withdraws' : 'flees'} to ${into.name} and joins the garrison.`;
    let n = 0;
    while (n < path.length && (mine || see(path[n]!))) n++;
    if (n) {
      if (a.id) this.spot(a, path[0]);
      const hex = path[n - 1]!, part = path.slice(0, n), all = n === path.length;
      this.add({
        kind: all && into ? 'sheltered' : 'slipped', hex, ...army, ...(all && into && { place: into.id }), ...(n > 1 && { path: part }),
        text: `${why}${all && home ? home : `${It} ${beaten === 'withdraws' ? 'withdraws' : beaten ? 'runs' : 'slips away'} ${all ? `and stands ${this.at(hex)}` : 'out of sight'}.`}`,
      });
    }
    // It may come into sight again farther on. The men of a garrison are no army, so nobody tells of them then.
    if (n < path.length && a.id) this.walked(s, a, path.slice(n), passing);
  }
}
