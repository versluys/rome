// What the map shows after an order, one picture after the other (#280): what is told, who stands where,
// who walks together, and who leaves sight. No 3D and no rules, so it is tested by itself. Another
// faction's army is only ever put where an event says the player saw it.
//
// The engine cuts the march of the player's army in every hex where somebody new comes into sight (#286).
// Here the pieces are one walk again (#287), and what happened between two of them becomes a cue: it is
// shown when the army comes to that hex, while it walks on.
//
// An army that runs into a capital (#297) walks there and is gone from the map: it is part of the garrison.
// Other factions' armies that march while the turn ends walk together where they can, so he does not wait long.
import type { CampaignEvent, CampaignState, SeaSide } from '../../shared/campaign';
import { toldOf, type SeenArmy } from './seen';

/** Shown while an army walks, when it comes to the hex numbered `at` on its path. */
export interface Cue { readonly at: number; readonly shots: readonly Shot[] }
export interface Walk {
  readonly army: number; readonly path: readonly string[];
  readonly cues?: readonly Cue[];
  /** It runs from another army. */ readonly flees?: true;
}
export type Shot =
  | { readonly do: 'tell'; readonly event: CampaignEvent }
  /** The army stands in this hex now, whether it was on the map or not. */
  | { readonly do: 'stand'; readonly army: SeenArmy }
  /** These walk at the same time, each from where it stands. */
  | { readonly do: 'walk'; readonly walks: readonly Walk[] }
  /** These fleets of his sail at the same time, each along its hexes (#316). */
  | { readonly do: 'sail'; readonly sails: readonly { readonly fleet: number; readonly path: readonly string[] }[] }
  /** A winter storm has struck this fleet of his. */
  | { readonly do: 'storm'; readonly fleet: number; /** It does not live through it. */ readonly sinks?: true }
  /** This fleet is lost in a battle: it goes down where it is. */
  | { readonly do: 'sink'; readonly fleet: number }
  /** The film of a battle at sea (#319), before its card. `gone`: the fleets that are no more when it is over. */
  | { readonly do: 'fight'; readonly event: CampaignEvent; readonly gone: readonly number[] }
  /** A caravan is taken, his own or by his army (#257), or a trade ship goes down in a storm (#316). */
  | { readonly do: 'seize'; readonly event: CampaignEvent }
  /** It has left sight. */
  | { readonly do: 'hide'; readonly army: number };

/** An army slips away when its hunter is this many hexes from the end of his march, so that both are on the screen and he sees it run. */
const BOLT = 4;

/** The fleets of one side of a battle, the leading one first. */
export const fleetsOf = (x: SeaSide): readonly number[] => x.fleets ?? [x.fleet];
const fought = (e: CampaignEvent, fleet: number): boolean => !!e.sea?.sides.some(x => fleetsOf(x).includes(fleet));
const runs = (e: CampaignEvent | undefined): boolean => e?.kind === 'slipped' || e?.kind === 'sheltered';

/** `before`: the armies on the map now. `seen`: those in sight in the state `after` the order. `was`: the state before it. */
export function film(events: readonly CampaignEvent[], before: readonly SeenArmy[], after: CampaignState, seen: readonly SeenArmy[], was?: CampaignState): Shot[] {
  const told = (e: CampaignEvent): SeenArmy | null => toldOf(e, after, seen, before, was);
  const at = new Map(before.map(a => [a.id, a.hex]));
  const mine = (id: number | undefined): boolean => after.armies.find(a => a.id === id)?.faction === after.player || before.some(a => a.id === id && a.mine);
  const wayOf = (e: CampaignEvent): readonly string[] | null => (e.path && e.path.length > 1 ? e.path : null);
  /** Whether the next that is heard of an army begins in the hex where it stands now. */
  const stays = (id: number, from: number): boolean => {
    for (const e of events.slice(from)) { const a = e.army === id ? told(e) : null; if (a) return a.hex === at.get(id); }
    return seen.some(a => a.id === id && a.hex === at.get(id));
  };

  /** Another faction's armies, between two pieces of a march or just before it. */
  const others = (e: CampaignEvent | undefined): boolean => !!e && !mine(e.army) && (e.kind === 'spotted' || e.kind === 'marched' || runs(e));
  /** The march of the player's army that begins with the event `i`, or with an army that slips away from the hex where it ends: the events of its pieces. */
  const marchFrom = (i: number): number[] | null => {
    let j = i;
    if (runs(events[i])) while (others(events[j])) j++;
    const first = events[j];
    if (!first || first.kind !== 'marched' || !mine(first.army) || !wayOf(first)) return null;
    const pieces = [j];
    const hunted = (): boolean => j === i || events.slice(i, j).some(e => e.path?.[0] === events[pieces[pieces.length - 1]!]!.hex);
    for (;;) {
      const last = events[pieces[pieces.length - 1]!]!;
      let k = pieces[pieces.length - 1]! + 1;
      while (others(events[k])) k++;
      const next = events[k];
      if (!next || next.kind !== 'marched' || next.army !== first.army || !wayOf(next) || next.path![0] !== last.path![last.path!.length - 1]) return hunted() ? pieces : null;
      pieces.push(k);
    }
  };

  const fleetOf = (s: CampaignState | undefined, id: number): boolean => !!s?.fleets?.some(f => f.id === id && f.faction === s.player);
  /** A storm that has struck a fleet of his. The other news with a fleet in it is of ships that come into sight. */
  const storm = (e: CampaignEvent | undefined): boolean => e?.kind === 'ships' && e.fleet !== undefined && fleetOf(was, e.fleet);
  /** The engine tells of a storm on the way before the voyage. On the map it strikes where the voyage ends. */
  const stormed = (i: number): boolean => { const e = events[i], n = events[i + 1]; return storm(e) && n?.kind === 'sailed' && n.fleet === e!.fleet && !!wayOf(n) && n.hex === e!.hex; };
  /** The fleets that are gone with this event. One that has joined another is gone too, but not lost. */
  const lost = (i: number): number[] => {
    const e = events[i]!;
    // Every fleet that fought, those that helped too. Of another faction's it matters only for the ships he has on his map.
    // One that fights again afterwards is not lost yet.
    if (e.sea) return e.sea.sides.flatMap(x => (x.sunk ? fleetsOf(x) : []).filter(id => (x.faction === after.player ? fleetOf(was, id) && !fleetOf(after, id) : x.sunk === x.ships || !after.fleets?.some(f => f.id === id)) && !events.slice(i + 1).some(n => fought(n, id))));
    if (!storm(e) || fleetOf(after, e.fleet!)) return [];
    return events.slice(i + 1).some(n => fought(n, e.fleet!) || (n.kind === 'sailed' && n.fleet !== e.fleet && n.army === undefined && !n.path && n.hex === e.hex)) ? [] : [e.fleet!];
  };

  const roll = (from: number, to: number): Shot[] => {
    const shots: Shot[] = [];
    let group: Walk[] = [], said: CampaignEvent[] = [];
    const settle = (id: number, next: number): void => { if (!stays(id, next)) { at.delete(id); shots.push({ do: 'hide', army: id }); } };
    const tell = (event: CampaignEvent): void => {
      const gone = lost(events.indexOf(event)), shown = !!event.sea?.film && event.sea.sides.some(x => x.faction === after.player);
      if (shown) shots.push({ do: 'fight', event, gone });
      if (event.text) shots.push({ do: 'tell', event });
      if (shown) return;
      const fate = event.fate;
      if (fate === 'taken' || fate === 'raided' || fate === 'sunk') shots.push({ do: 'seize', event });
      if (storm(event)) shots.push({ do: 'storm', fleet: event.fleet!, ...(gone.length && { sinks: true as const }) });
      else for (const fleet of gone) shots.push({ do: 'sink', fleet });
    };
    const walk = (next: number): void => {
      if (group.length) shots.push({ do: 'walk', walks: group });
      const done = group;
      group = [];
      for (const w of done) at.set(w.army, w.path[w.path.length - 1]!);
      for (const w of done) if (!mine(w.army) || !seen.some(a => a.id === w.army)) settle(w.army, next); // one of his own that ran into a capital is gone too
      // Where his army comes to, and what it finds there, is said when it is there.
      said.forEach(tell);
      said = [];
    };
    for (let i = from; i < to; i++) {
      const event = events[i]!, march = marchFrom(i);
      // Fleets sail together, one stretch each, and what became of them is said when they are there.
      const voyage = (k: number): number => { const v = stormed(k) ? k + 1 : k, e = events[v]; return v < to && e?.kind === 'sailed' && e.fleet !== undefined && wayOf(e) ? v : -1; };
      if (voyage(i) >= 0) {
        walk(i);
        const sails: CampaignEvent[] = [], news: CampaignEvent[] = [];
        for (let v = voyage(i); v >= 0 && !sails.some(e => e.fleet === events[v]!.fleet); v = voyage(i)) { sails.push(events[v]!); news.push(...events.slice(i, v + 1)); i = v + 1; }
        i--;
        shots.push({ do: 'sail', sails: sails.map(e => ({ fleet: e.fleet!, path: e.path! })) });
        news.forEach(tell);
        continue;
      }
      if (march && march[march.length - 1]! < to) {
        const first = events[march[0]!]!, a = told(first);
        if (!a || group.some(w => w.army === a.id)) walk(i);
        if (a && at.get(a.id) !== a.hex) { walk(i); at.set(a.id, a.hex); shots.push({ do: 'stand', army: a }); }
        const path = [first.path![0]!], cues: { at: number; from: number; to: number }[] = [];
        /** The events between two pieces: who comes into sight there, and who slips away near the end. */
        const between = (a: number, b: number): void => {
          let k = a;
          while (k < b && !runs(events[k])) k++;
          if (k > a) cues.push({ at: path.length - 1, from: a, to: k });
          if (b > k) cues.push({ at: -1, from: k, to: b });
        };
        between(i, march[0]!);
        march.forEach((k, n) => { path.push(...events[k]!.path!.slice(1)); if (n + 1 < march.length) between(k + 1, march[n + 1]!); });
        let last = march[march.length - 1]!;
        // Who comes into sight at the very end belongs to the march too, not to what comes after it.
        const tail = last + 1;
        while (last + 1 < to && events[last + 1]!.kind === 'spotted' && others(events[last + 1]) && !at.has(events[last + 1]!.army!) && !events.slice(i, last + 1).some(e => e.army === events[last + 1]!.army)) last++;
        if (last >= tail) cues.push({ at: path.length - 1, from: tail, to: last + 1 });
        let least = 0;
        group.push({ army: first.army!, path, ...(cues.length && { cues: cues.map(c => { least = Math.max(least, c.at < 0 ? path.length - 1 - BOLT : c.at); return { at: least, shots: roll(c.from, c.to) }; }).filter(c => c.shots.length) }) });
        said.push(...march.map(k => events[k]!));
        i = last;
        continue;
      }
      const a = told(event), path = wayOf(event);
      // Somebody who comes into sight does not hold up the others who are on the march.
      const beside = event.kind === 'spotted' && !!a && !path && !group.some(w => w.army === a.id || mine(w.army));
      if (!beside && (!a || !path || group.some(w => w.army === a.id))) walk(i);
      if (a && at.get(a.id) !== a.hex) { at.set(a.id, a.hex); shots.push({ do: 'stand', army: a }); }
      tell(event);
      if (a && path) group.push({ army: a.id, path, ...(runs(event) && { flees: true as const }) });
      // A march with no way to show: the player's army waits, or another faction's was seen in one hex and is gone.
      // One that only came into sight stays until the shading passes over it (armies.ts).
      else if (a && !a.mine && event.kind !== 'spotted') settle(a.id, i + 1);
    }
    walk(to);
    return shots;
  };
  return roll(0, events.length);
}
