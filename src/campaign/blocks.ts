// The ground enemies hold against a march (Eric, Dec 23). An army holds its own hex and those of the six around it
// that it could step into itself, so its hold never reaches across a river or a cliff it could not cross. A
// garrison holds only the hex of its place.
import type { CampaignArmy, CampaignState } from '../shared/campaign';
import { neighbours, stepCost } from '../shared/march';
import { enemies, farMore, weightOf, whoMarches } from './armies';
import type { Land, Place } from './land';
import { atPeace } from './peace';
import { asArmy, asOne, friends, garrisonOf, holderOf, sideOf } from './places';
import { eyes } from './sight';

export interface Block {
  /** The same for the same army or garrison. */
  readonly key: string;
  readonly hex: string;
  /** All the hexes it holds, its own among them. */
  readonly ground: ReadonlySet<string>;
  /** Everybody who fights when he is attacked: he alone, or all who stand in the city with him. */
  readonly side: readonly CampaignArmy[];
  /** Its men, arms and armor counted (`weightOf`). */
  readonly weight: number;
  /** The army, or the garrison as if it were one. */
  readonly army: CampaignArmy;
  /** For a garrison: its place. */
  readonly place?: Place;
}

/** The hexes an army holds: its own, and those round it that it could step into. */
export const groundOf = (l: Land, s: CampaignState, x: CampaignArmy): Set<string> => { const who = whoMarches(s, x); return new Set([x.hex, ...neighbours(x.hex).filter(h => Number.isFinite(stepCost(l.map, x.hex, h, who)))]); };
/** Everybody who holds ground against an army, whoever knows of him: armies by id, then garrisons. A garrison lets the army of a friend through, and an army at peace holds only the hex it stands in. */
export function allBlocks(l: Land, s: CampaignState, a: CampaignArmy): Block[] {
  const out: Block[] = [];
  for (const x of s.armies) if (enemies(x.faction, a.faction)) { const side = sideOf(l, s, x); out.push({ key: String(x.id), hex: x.hex, ground: atPeace(s, x.faction, a.faction) ? new Set([x.hex]) : groundOf(l, s, x), side, weight: weightOf(asOne(side)), army: x }); }
  if (s.garrisons) for (const p of l.places) if (garrisonOf(s, p.id).length && enemies(holderOf(s, p), a.faction) && !friends(l, s, holderOf(s, p), a.faction)) { const army = asArmy(s, p); out.push({ key: p.id, hex: p.hex, ground: new Set([p.hex]), side: [army], weight: weightOf(army), army, place: p }); }
  return out;
}
/** Those an army's faction knows of. The player knows only the ones he sees, so no answer to him can give another away. */
export function knownBlocks(l: Land, s: CampaignState, a: CampaignArmy): Block[] {
  const all = allBlocks(l, s, a), see = a.faction === s.player ? eyes(l, s) : null;
  return see ? all.filter(b => see(b.hex)) : all;
}

/** Who leads those that have to be fought first in a hex: the largest army there, the oldest of equals. A garrison only when no army is there. */
export function hostAt(blocks: readonly Block[], hex: string): Block | undefined {
  let best: Block | undefined;
  for (const b of blocks) if (b.hex === hex && (!best || (!b.place && (best.place || weightOf(b.army) > weightOf(best.army))))) best = b;
  return best;
}
/** Hex to whoever holds it. In the hex somebody stands in it is he; elsewhere the first of the list. */
export function heldBy(blocks: readonly Block[]): Map<string, Block> {
  const hosts = [...new Set(blocks.map(b => b.hex))].map(h => hostAt(blocks, h)!), out = new Map<string, Block>();
  for (const b of hosts) out.set(b.hex, b);
  for (const b of hosts) for (const h of b.ground) if (!out.has(h)) out.set(h, b);
  return out;
}
/** Far too big for the army to attack. */
export const tooBig = (b: Block, a: CampaignArmy): boolean => farMore(b.weight, weightOf(a));
