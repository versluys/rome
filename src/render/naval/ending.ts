// What the last card of a sea battle says (#379): where every ship of a side is, and why the battle is over while some still row.
// Words only, so it is tested by itself.
import { fit, rows, type SeaBattle } from '../../naval';
import type { Side } from '../../shared/battle';

/** "2 sunk, 3 taken, 1 without oars, 6 still rowing". Sunk and taken are always there, the others only when there are any. Together they are all ships of the side. */
export function endCount(b: SeaBattle, side: Side): string {
  const all = b.ships.filter(s => s.side === side), sunk = all.filter(s => s.hull <= 0).length, taken = all.filter(s => s.hull > 0 && s.taken !== null).length, fled = all.filter(s => s.hull > 0 && s.taken === null && s.gone).length;
  const left = all.filter(fit), able = left.filter(rows).length, lame = left.length - able;
  return [`${sunk} sunk`, `${taken} taken`, ...(fled ? [`${fled} fled`] : []), ...(lame ? [`${lame} without oars`] : []), ...(able ? [`${able} still rowing`] : [])].join(', ');
}
/** The heading. */
export const endTitle = (b: SeaBattle): string => (b.winner === 0 ? 'Victory' : b.winner === 1 ? 'Defeat' : b.ships.some(fit) ? 'A draw' : 'Nobody is left');
/** Why a fleet has lost that still has ships which can row, or why nobody has won. Null when it is plain. */
export function endReason(b: SeaBattle): string | null {
  if (b.winner !== 0 && b.winner !== 1) return b.ships.some(fit) ? 'Neither side came to an end, so the fleets part.' : null;
  const lost = b.winner ? 0 : 1;
  if (!b.ships.some(s => s.side === lost && fit(s) && rows(s))) return null;
  return lost ? 'The enemy gives up the fight, with too few ships left against yours.' : 'Your fleet gives up the fight, with too few ships left against theirs.';
}
