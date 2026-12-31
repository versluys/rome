// The types of warship, as plain data (#316): change a line here and nothing else. Eric approved the kind of ship each
// navy has (Aquilar's on Dec 24: option A, Span Galleys). THE NUMBERS OF ALL THREE ARE FIRST GUESSES: the designer's
// proposals in docs/units/warship-options.md, but for `turns` and `carries`, which are the Campaign agent's.
import type { CampaignFleet, CampaignState, SideId } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { SEA_PACE } from './rules';

/** One squadron. The four ratings run from 1, poor, to 10, best. */
export interface ShipType {
  readonly label: string;
  readonly hull: number;
  readonly speed: number;
  readonly ram: number;
  readonly marines: number;
  readonly coin: number;
  /** For the rams. */
  readonly bronze?: number;
  /** Rowers and marines, from the men of the region. They eat 1 grain a turn for ten men. */
  readonly men: number;
  readonly turns: number;
  /** Men of an army it carries. */
  readonly carries: number;
}

export const SHIPS: Readonly<Record<string, ShipType>> = {
  /** Almadena: few and costly. They ram, and the rams are bronze (Eric, Dec 25). She has no copper, so her navy lives by trade. The amount is a first guess: a little more than a unit of Kiln Riders. Stronger in a battle than these ratings: SEA_OWN in rules.ts. */
  sunbeak: { label: 'Sunbeaks', hull: 8, speed: 4, ram: 9, marines: 8, coin: 860, bronze: 12, men: 120, turns: 3, carries: 200 },
  /** Morivik: many, light and fast. They outrun. */
  fin: { label: 'Fin Boats', hull: 3, speed: 8, ram: 3, marines: 3, coin: 460, men: 60, turns: 1, carries: 160 },
  /** Aquilar: sturdy and slow, with River Marines and a bridge to send them across. They board. */
  span: { label: 'Span Galleys', hull: 5, speed: 4, ram: 2, marines: 9, coin: 540, men: 140, turns: 2, carries: 200 },
};

/** What the shipwrights of each people build, whoever holds their harbor (Eric, Dec 27: "Ship types are based on where they are built"). Those of Tallas build none (Eric, Dec 11). */
export const SHIP_LIST: Readonly<Record<FactionCode, readonly string[]>> = { valley: ['span'], basin: [], southland: ['sunbeak'], cascadia: ['fin'] };

export function shipType(key: string): ShipType {
  const t = Object.hasOwn(SHIPS, key) ? SHIPS[key] : undefined;
  if (!t) throw new Error(`There is no ship type called ${key}.`);
  return t;
}

/** Ten men eat 1 grain a turn, as on land. */
export const crewEats = (t: string): number => Math.ceil(shipType(t).men / 10);
/** What the crews of a faction eat in a turn. */
export const crews = (s: CampaignState, f: SideId): number => (s.fleets ?? []).reduce((n, x) => n + (x.faction === f ? x.ships.reduce((k, y) => k + crewEats(y.t), 0) : 0), 0);

type Sailing = Pick<CampaignFleet, 'ships'>;
/** A fleet is as fast as its slowest squadron. This is the rating. */
export const speedOf = (f: Sailing): number => f.ships.reduce((n, x) => Math.min(n, shipType(x.t).speed), Infinity);
/** The same in a hundred of the pace the movement file sets. */
export const paceOf = (f: Sailing): number => SEA_PACE.base + SEA_PACE.each * speedOf(f);
export const roomOf = (f: Sailing): number => f.ships.reduce((n, x) => n + shipType(x.t).carries, 0);
/** What a fleet is worth in a fight: its price, less what its hulls have lost. Times 100, so it is whole. */
export const worthOf = (f: Sailing): number => f.ships.reduce((n, x) => n + shipType(x.t).coin * x.hull, 0);
