// Where ships go (#316), read once from the hex files: water hexes, the rivers boats go up, harbors, and the mouths
// that decide who passes. What a step costs is in the movement file. Armies march by src/shared/march.ts, never by this.
import { MARCH_UNIT, type CampaignState, type CampaignWorld, type SideId, peopleOf } from '../shared/campaign';
import type { FactionCode, Harbor, MovementRules, Season, WaterKind } from '../shared/hexmap';
import { neighbours } from '../shared/march';
import type { Place } from './land';
import { PASSAGES, RIVER_PACE, SUMMER_WIND, TREATY, YARD_SLOTS } from './rules';
import { portStartedWith } from './sides';

/** A harbor. Whoever holds the town that sits on it holds it, or else whoever holds its region. */
export interface Port { readonly id: string; readonly name: string; readonly hex: string; readonly quality: Harbor['quality']; readonly slots: number; readonly region: string; readonly town?: Place; /** The people it belongs to, who build its ships. Who held it at the start is in sides.ts. */ readonly home: FactionCode }
export interface Passage { readonly id: string; readonly name: string; readonly hex: string; readonly port: Port; /** The water behind it, the mouth itself left out. */ readonly inside: ReadonlySet<string> }

type Kind = WaterKind | 'riverUp' | 'riverDown';
export interface Step { readonly to: string; readonly kind: Kind; readonly north: boolean }
export interface Waters {
  /** From each hex a ship can be in, the steps it can take. Going into a mouth also needs leave: ask `mayEnter`. */
  readonly steps: ReadonlyMap<string, readonly Step[]>;
  /** The water of each hex. A river hex is in it only where the sea or a bay reaches it. */
  readonly kinds: ReadonlyMap<string, WaterKind>;
  readonly ports: readonly Port[];
  readonly portAt: ReadonlyMap<string, Port>;
  readonly passages: readonly Passage[];
  readonly rules: MovementRules;
}

const north = (a: string, b: string): boolean => { const [q, r] = a.split(',').map(Number) as [number, number], [p, t] = b.split(',').map(Number) as [number, number]; return 2 * (t - r) + (p - q) < 0; };

export function readWaters(w: CampaignWorld, places: readonly Place[]): Waters {
  const wet = new Map(w.movement.hexes.flatMap(h => (h.water ? [[h.id, h.water] as const] : []))), steps = new Map<string, Step[]>([...wet.keys()].map(h => [h, []])), rivers = w.rivers.navigable ?? [];
  const add = (from: string, to: string, kind: Kind): void => { const all = steps.get(from); if (!all) steps.set(from, [{ to, kind, north: north(from, to) }]); else if (!all.some(x => x.to === to)) all.push({ to, kind, north: north(from, to) }); };
  for (const [h] of wet) for (const n of neighbours(h)) if (wet.has(n)) add(h, n, wet.get(n)!);
  // A route runs from the sea to its head. Where both hexes are open water already, it is that.
  for (const { hexes } of rivers) hexes.forEach((h, i) => { if (i) { add(hexes[i - 1]!, h, 'riverUp'); add(h, hexes[i - 1]!, 'riverDown'); } });

  const regionOf = new Map(w.regions.regions.flatMap(r => r.hexes.map(h => [h, r] as const))), towns = new Map(w.settlements.towns.flatMap(t => (t.holds ?? []).flatMap(x => (x.kind === 'harbor' && x.id ? [[x.id, `town:${t.id}`] as const] : []))));
  const ports = w.movement.harbors.flatMap((h): Port[] => {
    const r = regionOf.get(h.hex), town = places.find(p => p.id === towns.get(h.id));
    return r && steps.has(h.hex) ? [{ id: h.id, name: h.name, hex: h.hex, quality: h.quality, slots: YARD_SLOTS[h.quality], region: town?.region ?? r.id, home: town?.home ?? r.faction, ...(town && { town }) }] : [];
  }).sort((a, b) => (a.id < b.id ? -1 : 1));

  const passages = PASSAGES.flatMap((p): Passage[] => {
    const port = ports.find(x => x.id === p.gate), start = ports.find(x => x.id === p.inside);
    if (!port || !start) return [];
    // Sheltered water and rivers from the harbor inside, without going through the mouth.
    const inside = new Set([start.hex]);
    for (const h of inside) for (const x of steps.get(h)!) if (x.to !== port.hex && (x.kind === 'riverUp' || x.kind === 'riverDown' || x.kind === 'sheltered')) inside.add(x.to);
    // Hexes are 10 miles wide, so the bay and the sea touch across land as well. There is one way in, and it is the mouth.
    for (const [h, all] of steps) if (h !== port.hex) steps.set(h, all.filter(x => x.to === port.hex || inside.has(x.to) === inside.has(h)));
    return [{ id: p.id, name: p.name, hex: port.hex, port, inside }];
  });
  return { steps, kinds: wet, ports, portAt: new Map(ports.map(p => [p.hex, p])), passages, rules: w.movement.rules };
}

/** Who holds a harbor now. */
export const holds = (s: CampaignState, p: Port): SideId => (p.town && s.towns[p.town.key]) ?? s.regions[p.region] ?? portStartedWith(s, p);
/** Its holder lets the ships of `f` through by treaty (#378). `more`: so many turns after it has run out. */
export const passes = (s: CampaignState, p: Port, f: SideId, more = 0): boolean => { const by = s.pacts && holds(s, p); return !!by && s.pacts!.some(x => x.harbor === p.id && x.by === by && x.to === f && x.until + more >= s.turn); };
/** The one rule of passage (Eric, Dec 22): into a mouth goes only who holds it, or has leave by treaty. Trade by sea has to ask this too. */
export const mayEnter = (w: Waters, s: CampaignState, f: SideId, hex: string): boolean => { const p = w.passages.find(x => x.hex === hex); return !p || holds(s, p.port) === f || passes(s, p.port, f); };
/** The same for a fleet: one that lies inside when a treaty has run out may still leave for some turns. */
export const mayPass = (w: Waters, s: CampaignState, f: { readonly faction: SideId; readonly hex: string }, hex: string): boolean => { if (mayEnter(w, s, f.faction, hex)) return true; const p = w.passages.find(x => x.hex === hex)!; return p.inside.has(f.hex) && passes(s, p.port, f.faction, TREATY.leave); };

export interface Sailor { readonly faction: SideId; /** At sea, in a hundred of the pace the movement file sets. */ readonly speed: number; readonly season: Season }
/** What a step costs, in hundredths of a point, rounded up. */
export function price(w: Waters, x: Step, who: Sailor, summer: { readonly on: boolean; readonly percent: number } = SUMMER_WIND): number {
  const river = x.kind === 'riverUp' || x.kind === 'riverDown', whole = (n: number): number => Math.round(n * 100), base = Math.round((x.kind === 'riverUp' || x.kind === 'riverDown' ? w.rules[x.kind] : w.rules.sea[x.kind]) * MARCH_UNIT);
  const trait = river ? whole(w.rules.traits[peopleOf(who.faction)].river ?? 1) : 100, wind = summer.on && who.season === 'summer' && x.north && (x.kind === 'open' || x.kind === 'coastal') ? summer.percent : 100;
  return Math.ceil((base * trait * wind) / (river ? RIVER_PACE * who.speed : 100 * who.speed));
}

/** A voyage: the hexes, start included, and what it has cost up to each. */
export interface Voyage { readonly hexes: readonly string[]; readonly costs: readonly number[] }
/** The cheapest way to every hex, or the way to one of them. `open` says which hexes may be entered, and a way may end in one of `ends` but not go on from there. Costs are whole, so there is one answer. */
export function chart(w: Waters, from: string, who: Sailor, open: (hex: string) => boolean, ends?: ReadonlySet<string>): { readonly cost: ReadonlyMap<string, number>; to(hex: string): Voyage | null } {
  const cost = new Map([[from, 0]]), back = new Map<string, string>(), due: string[][] = [[from]];
  for (let c = 0; c < due.length; c++) for (const h of due[c] ?? []) {
    if (cost.get(h) !== c || (h !== from && ends?.has(h))) continue;
    for (const x of w.steps.get(h) ?? []) {
      const next = c + price(w, x, who);
      if (next >= (cost.get(x.to) ?? Infinity) || !open(x.to)) continue;
      cost.set(x.to, next); back.set(x.to, h); (due[next] ??= []).push(x.to);
    }
  }
  return {
    cost,
    to(hex) {
      if (!cost.has(hex)) return null;
      const hexes = [hex];
      while (hexes[0] !== from) hexes.unshift(back.get(hexes[0]!)!);
      return { hexes, costs: hexes.map(h => cost.get(h)!) };
    },
  };
}
