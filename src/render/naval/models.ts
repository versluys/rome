// Which model each navy sails (#379).
import type { Navy, Vessel } from '../../naval';
import type { ShipId } from '../style/ships/fleet';
import type { FactionId } from '../style/types';
export const MODEL: Readonly<Record<Navy, ShipId>> = { span: 'span_galley', sunbeak: 'sunbeak', fin: 'fin_boat' };
/** Who leads each side. Its ships, sails, oars and marines wear the colors of that faction, whichever people built the ships. */
export type Owners = readonly [FactionId, FactionId];
/** The kinds of ship that each side has, once each. */
export const fleets = (ships: readonly Vessel[]): { readonly side: 0 | 1; readonly navy: Navy; readonly key: string; readonly count: number }[] =>
  ([0, 1] as const).flatMap(side => [...new Set(ships.filter(s => s.side === side).map(s => s.navy))].map(navy => ({ side, navy, key: kindOf({ side, navy }), count: ships.filter(s => s.side === side && s.navy === navy).length })));
export const kindOf = (s: Pick<Vessel, 'side' | 'navy'>): string => `${s.side} ${s.navy}`;
