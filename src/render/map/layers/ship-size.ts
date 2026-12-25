// What the squadrons of the engine look like, and how long each ship is drawn, in metres of the map's figures. Plain
// data without Babylon, for the ship of a fleet (ship-model.ts), the film of a battle (sea-fight.ts) and its tests.
import type { ShipId } from '../../style/ships/fleet';

export const LOOKS: Readonly<Record<string, ShipId>> = { span: 'span_galley', sunbeak: 'sunbeak', fin: 'fin_boat' };
/** The small ones are drawn larger than they are, so that they can be made out beside the others. */
export const LONG: Readonly<Record<ShipId, number>> = { span_galley: 2.9, sunbeak: 3.5, fin_boat: 2.4 };
