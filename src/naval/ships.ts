// What the warships do on the water (#379), from their ratings in the campaign: 1 poor to 10 best. EVERY NUMBER HERE IS A FIRST GUESS.
import { SHIPS } from '../campaign/ships';
import type { Navy } from './types';

export interface Craft {
  /** Metres, ram and all, and half the width without the oars. The same as the models have. */
  readonly length: number; readonly beam: number;
  /** Metres a second under oars in a calm, and how fast it gets there, in metres a second each second. */
  readonly speed: number; readonly pull: number;
  /** Radians a second at full speed. */
  readonly turn: number;
  readonly hull: number; readonly ram: number;
}
const of = (key: Navy, length: number, beam: number, pull: number, turn: number): Craft => { const t = SHIPS[key]!; return { length, beam, speed: 2 + 0.75 * t.speed, pull, turn, hull: t.hull, ram: t.ram }; };
export const CRAFT: Readonly<Record<Navy, Craft>> = {
  span: of('span', 24, 2.75, 0.55, 0.105),
  sunbeak: of('sunbeak', 34, 3, 0.45, 0.085),
  fin: of('fin', 16.5, 1.5, 1.1, 0.21),
};
export const NAVIES = Object.keys(CRAFT) as Navy[];
/** Ships in a squadron, and metres between them. */
export const PER_SQUAD = 3, GAP = 30;
/** Metres from its prey at which a ship leaves its place in the squadron to ram, and how far it may be from its leader then. */
export const FIGHT = 90, TOGETHER = 75;
/** Half the width and half the depth of the water, in metres. */
export const SEA = [900, 650] as const;
/** Metres from the edge of the map where a ship that is after another turns back. */
export const EDGE = 40;
/** Metres before an enemy where a drawn course ends and the attack begins. */
export const LAST = 70;
/** Seconds it makes room for the next ram at the most, and metres at which a squadron without an order turns its bow to an enemy. */
export const ROOM = 8, WARY = 160;
/** The run-up a ram needs, in lengths of the ship. */
export const RUN_UP = 2.4;
/** Hull that a ram of rating 1 costs a hull of rating 1 at one metre a second, square on. */
export const BITE = 20;
/** How much of that is left bow to bow, and into the stern. */
export const BOW_ON = 0.12, ASTERN = 0.45;
/** Seconds a ram sticks, seconds it then backs, and the pace of that. */
export const STUCK = 1.5, BACKS = 6, BACK_PACE = -2.5;
/** Seconds until a ship is gone. */
export const SINKS = 22;
/** A fleet flees, and has lost, when no more than this share of its ships is left and the other has at least twice as many. */
export const FLEES = 0.25;
/** Oars broken when two hulls scrape at one metre a second. */
export const SCRAPE = 0.05;
/** The men shift oars across, so a bank never falls under this share. */
export const OARS_LEAST = 0.45;
/** A bow that comes slower than this, in metres a second, only bumps. */
export const BUMP = 2;
