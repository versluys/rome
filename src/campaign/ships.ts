// The types of warship, as plain data (#316): change a line here and nothing else. Every number is a first guess.
// They were set so that the same coin in any two types makes about an even fight (docs/campaign-spec.md, "Ships").
import type { CampaignFleet, CampaignState } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';

export interface ShipType {
  readonly label: string;
  readonly coin: number;
  /** Crew, from the men of the region. */
  readonly men: number;
  readonly turns: number;
  /** In a hundred of the pace the movement file sets. */
  readonly speed: number;
  /** What it hits with, and what it stands: a blow takes attack over tough, times SEA_HIT, off a hull of 100 when it lands. */
  readonly attack: number;
  readonly tough: number;
  /** Men of an army it carries. */
  readonly carries: number;
  readonly standIn?: true;
}

export const SHIPS: Readonly<Record<string, ShipType>> = {
  /** Almadena: few, costly, heavily armoured, made to ram (ROADMAP, "Maritime layer"). */
  ram: { label: 'Armored Ram', coin: 600, men: 60, turns: 3, speed: 80, attack: 17, tough: 26, carries: 150 },
  /** Morivik: many light, fast ships from its forests (the same). */
  light: { label: 'Light Ship', coin: 180, men: 25, turns: 1, speed: 125, attack: 5, tough: 5, carries: 80 },
  /** STAND-IN. Aquilar's warships are not decided: Eric picks from the options of #316. Neutral on purpose, between the other two in everything. */
  galley: { label: 'Galley', coin: 350, men: 40, turns: 2, speed: 100, attack: 11, tough: 12, carries: 110, standIn: true },
};

/** What each faction builds. Talassa has no navy and no shipwrights (Eric, Dec 11): in a harbor it has taken it builds what the people there built before. */
export const SHIP_LIST: Readonly<Record<FactionCode, readonly string[]>> = { valley: ['galley'], basin: [], southland: ['ram'], cascadia: ['light'] };

export function shipType(key: string): ShipType {
  const t = Object.hasOwn(SHIPS, key) ? SHIPS[key] : undefined;
  if (!t) throw new Error(`There is no ship type called ${key}.`);
  return t;
}

/** Ten men eat 1 grain a turn, as on land. */
export const crewEats = (t: string): number => Math.ceil(shipType(t).men / 10);
/** What the crews of a faction eat in a turn. */
export const crews = (s: CampaignState, f: FactionCode): number => (s.fleets ?? []).reduce((n, x) => n + (x.faction === f ? x.ships.reduce((k, y) => k + crewEats(y.t), 0) : 0), 0);

type Sailing = Pick<CampaignFleet, 'ships'>;
/** A fleet is as fast as its slowest ship. */
export const speedOf = (f: Sailing): number => f.ships.reduce((n, x) => Math.min(n, shipType(x.t).speed), Infinity);
export const roomOf = (f: Sailing): number => f.ships.reduce((n, x) => n + shipType(x.t).carries, 0);
/** What a fleet is worth in a fight: its price, less what its hulls have lost. Times 100, so it is whole. */
export const worthOf = (f: Sailing): number => f.ships.reduce((n, x) => n + shipType(x.t).coin * x.hull, 0);
