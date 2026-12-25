// Which baked figure a unit is drawn with. The loader fetches these and the armies draw these, so the two
// cannot disagree. An army wears its own faction's clothes, also a unit whose type is another faction's.
import type { ArmySpec, Side, UnitType } from '../../shared/battle';
import type { FactionId } from '../style';
import { figureFor, type FigureId } from '../style/troops/roster';

type Kind = Pick<UnitType, 'key' | 'cls'>;
/** `man`, and `roof`: his pose under a roof of shields, for the types that can form one. */
export interface Drawn { readonly man: FigureId; readonly roof: FigureId | null }

export function drawn(T: Kind, side: Side, faction: FactionId): Drawn {
  const man = figureFor(T.key, T.cls, side, faction);
  return { man, roof: T.key !== 'heavy' ? null : man === 'heavy' ? 'heavyT' : man }; // only the Legionary has a second model for it
}

/** Every figure of a battle, each once. */
export function figuresOf(armies: readonly ArmySpec[], factions: readonly [FactionId, FactionId], types: Readonly<Record<string, Kind>>): FigureId[] {
  const out = new Set<FigureId>();
  armies.forEach((a, side) => { for (const u of a.units) { const { man, roof } = drawn(types[u.t]!, side as Side, factions[side as Side]); out.add(man); if (roof) out.add(roof); } });
  return [...out];
}
