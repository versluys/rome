// Between the campaign and the battle (#379, step 3): a battle from the campaign's setup, and what became of its ships for the campaign.
// In here the player is always side 0, who starts at the bottom of the screen. The campaign's side 0 is whoever sailed at the other, so
// both ways the two change places when the player was sailed at.
import { MOST_SQUADRONS, type SeaBattleResult, type SeaBattleSetup, type SeaForce, type ShipOutcome } from '../shared/naval';
import type { SeaBattle } from './battle';
import { fit, holders } from './boarding';
import { rows } from './sailing';
import { NAVIES, PER_SQUAD } from './ships';
import type { Navy, SeaSetup, Side } from './types';

/** The forces of a setup, the player's first. */
export const forces = (c: SeaBattleSetup): readonly [SeaForce, SeaForce] => (c.player ? [c.sides[1], c.sides[0]] : c.sides);
function navyOf(t: string): Navy { const n = NAVIES.find(k => k === t); if (!n) throw new Error(`The naval battle knows no ship type called ${t}.`); return n; }

export function fromCampaign(c: SeaBattleSetup): SeaSetup {
  const both = forces(c);
  for (const f of both) {
    if (!f.squadrons.length || f.squadrons.length > MOST_SQUADRONS) throw new Error(`A side of a naval battle has 1 to ${MOST_SQUADRONS} squadrons, not ${f.squadrons.length}.`);
    for (const s of f.squadrons) if (!(s.hull > 0 && s.hull <= 100) || !(s.ships >= 1 && s.ships <= PER_SQUAD)) throw new Error(`${s.name} cannot fight with a hull of ${s.hull} and ${s.ships} ships.`);
  }
  const of = <T>(f: (s: SeaForce['squadrons'][number]) => T): readonly [readonly T[], readonly T[]] => [both[0].squadrons.map(f), both[1].squadrons.map(f)];
  return { seed: c.seed, fleets: of(s => navyOf(s.t)), sizes: of(s => s.ships), hulls: of(s => s.hull), computer: [false, true] };
}
/** How the battle stands now. Ask it in the step in which the battle is decided: ships go on burning and sinking after that. */
export function toCampaign(c: SeaBattleSetup, b: SeaBattle): SeaBattleResult {
  if (b.winner === null) throw new Error('This battle is not decided yet.');
  const ids = forces(c).flatMap(f => f.squadrons.map(s => s.id));
  const of = (side: Side): ShipOutcome[] => b.ships.filter(s => s.side === side).map(s => ({
    squadron: ids[s.squad]!, hull: Math.max(0, Math.ceil(s.hull)),
    ...(s.taken !== null && { taken: true as const }), ...(s.gone && { gone: true as const }), ...(fit(s) && (!rows(s) || holders(b, s).length > 0) && { stuck: true as const }),
  }));
  const [mine, theirs] = [of(0), of(1)];
  return { winner: b.winner < 0 || !c.player ? b.winner : b.winner ? 0 : 1, ships: c.player ? [theirs, mine] : [mine, theirs] };
}
