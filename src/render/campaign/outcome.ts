// What a battle did to the armies, in the form the campaign's `battle` order wants (#253).
//
// The count is taken on the tick the battle is decided, so what the player does afterwards, or how long he
// watches, changes nothing. By then nobody on the beaten side is still in the fight, but men of his may
// still be running across the field. They count as fled: the campaign gives some of them back (half today,
// docs/campaign-spec.md). Men of the winning side who are running at that moment have nobody behind them
// any more, so they are back in the ranks and count as left. After a draw everybody still running has fled.
import type { Side, Unit } from '../../shared/battle';
import type { UnitOutcome } from '../../shared/campaign';

export interface BattleResult { readonly winner: Side | -1; readonly units: readonly [readonly UnitOutcome[], readonly UnitOutcome[]] }

/** `units` as the sim keeps them: side 0's in the order of its ArmySpec, then side 1's. The outcomes keep that order. */
export function resultOf(units: readonly Pick<Unit, 'side' | 'n' | 'killed' | 'fled'>[], winner: Side | -1): BattleResult {
  const of = (side: Side): UnitOutcome[] => units.filter(u => u.side === side)
    .map(u => (side === winner ? { left: u.n, killed: u.killed, fled: u.fled } : { left: 0, killed: u.killed, fled: u.fled + u.n }));
  return { winner, units: [of(0), of(1)] };
}
