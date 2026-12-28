// The border between the campaign and a naval battle that is played (#379, step 3). The campaign makes a `SeaBattleSetup`,
// the battle in src/naval and its screen give back a `SeaBattleResult`. Neither side reads anything else of the other. Owner: Lead.
import type { Side } from './battle';
import type { FactionCode } from './hexmap';

/** The most squadrons a side that the battle can take. With more on either side the map offers only settling. The Lead of Phases 4 and 5 owns this number and raises it. */
export const MOST_SQUADRONS = 8;

/** One squadron as it goes into the battle. */
export interface SeaSquadron {
  /** `Ship.id` of the campaign. The result names it again. */
  readonly id: number;
  /** Key in the list of ship types (src/campaign/ships.ts): what is built in a harbor, whoever leads it now. */
  readonly t: string;
  readonly name: string;
  /** What is left of it, 1 to 100. Every one of its ships starts with this hull. */
  readonly hull: number;
  /** How many ships it is drawn as. Always 3 for now. */
  readonly ships: number;
}
/** One side. Several fleets of a faction in one hex fight as one (#319), so this can be more than one fleet. */
export interface SeaForce {
  /** Who leads it: the colors of hulls, sails and flags. The two sides are never the same faction. */
  readonly faction: FactionCode;
  /** The fleet that leads, "Aquilar fleet". */
  readonly name: string;
  /** In the order of the fleet. At least one. */
  readonly squadrons: readonly SeaSquadron[];
}
export interface SeaBattleSetup {
  /** The same seed and the same orders bring the same battle. The battle rolls its wind from it. */
  readonly seed: number;
  /** Side 0 is whoever sailed at the other. */
  readonly sides: readonly [SeaForce, SeaForce];
  /** The side the player leads. The computer leads the other. */
  readonly player: Side;
  /** Where it is, in plain words: "off the Willapa region". */
  readonly where: string;
}

/** What became of one ship. */
export interface ShipOutcome {
  /** `SeaSquadron.id`. */
  readonly squadron: number;
  /** Whole, 0 to 100, rounded up. 0: it sank or burned, taken or not. */
  readonly hull: number;
  /** The other side holds it at the end. */
  readonly taken?: true;
  /** It fled over the edge of the map. */
  readonly gone?: true;
  /** Afloat and not taken when the battle ended, but it could not get away by itself: no oars left, or held by an enemy's hooks or bridge. */
  readonly stuck?: true;
}
/**
 * How a played battle ended. Every ship that went in is listed once, under the side it belonged to at the start. What becomes of
 * ships that are taken, or `stuck`, is for the campaign's rules to say. A taken ship is never taken back during the battle.
 */
export interface SeaBattleResult {
  /** -1 is a draw. */
  readonly winner: Side | -1;
  readonly ships: readonly [readonly ShipOutcome[], readonly ShipOutcome[]];
}
