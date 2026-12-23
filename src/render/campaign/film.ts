// What the map shows after an order, one picture after the other (#280): what is told, who stands where,
// who walks together, and who leaves sight. No 3D and no rules, so it is tested by itself. Another
// faction's army is only ever put where an event says the player saw it.
import type { CampaignEvent, CampaignState } from '../../shared/campaign';
import { toldOf, type SeenArmy } from './seen';

export interface Walk { readonly army: number; readonly path: readonly string[] }
export type Shot =
  | { readonly do: 'tell'; readonly event: CampaignEvent }
  /** The army stands in this hex now, whether it was on the map or not. */
  | { readonly do: 'stand'; readonly army: SeenArmy }
  /** These walk at the same time, each from where it stands. */
  | { readonly do: 'walk'; readonly walks: readonly Walk[] }
  /** It has left sight. */
  | { readonly do: 'hide'; readonly army: number };

/** `before`: the armies on the map now. `seen`: those in sight in the state `after` the order. */
export function film(events: readonly CampaignEvent[], before: readonly SeenArmy[], after: CampaignState, seen: readonly SeenArmy[]): Shot[] {
  const shots: Shot[] = [], at = new Map(before.map(a => [a.id, a.hex]));
  let group: Walk[] = [];
  /** Whether the next that is heard of an army begins in the hex where it stands now. */
  const stays = (id: number, from: number): boolean => {
    for (const e of events.slice(from)) { const a = e.army === id ? toldOf(e, after, seen) : null; if (a) return a.hex === at.get(id); }
    return seen.some(a => a.id === id && a.hex === at.get(id));
  };
  const settle = (id: number, from: number): void => { if (!stays(id, from)) { at.delete(id); shots.push({ do: 'hide', army: id }); } };
  const walk = (from: number): void => {
    if (!group.length) return;
    shots.push({ do: 'walk', walks: group });
    const done = group;
    group = [];
    for (const w of done) at.set(w.army, w.path[w.path.length - 1]!);
    for (const w of done) if (after.armies.find(a => a.id === w.army)?.faction !== after.player) settle(w.army, from);
  };
  events.forEach((event, i) => {
    const a = toldOf(event, after, seen), path = event.path && event.path.length > 1 ? event.path : null;
    if (!a || !path || group.some(w => w.army === a.id)) walk(i);
    if (a && at.get(a.id) !== a.hex) { at.set(a.id, a.hex); shots.push({ do: 'stand', army: a }); }
    shots.push({ do: 'tell', event });
    if (a && path) group.push({ army: a.id, path });
    // A march with no way to show: the player's army waits, or another faction's was seen in one hex and is gone.
    else if (a && !a.mine) settle(a.id, i + 1);
  });
  walk(events.length);
  return shots;
}
