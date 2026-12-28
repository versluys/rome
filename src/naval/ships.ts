// What the warships do on the water (#379), from their ratings in the campaign: 1 poor to 10 best. EVERY NUMBER HERE IS A FIRST GUESS.
import { SHIPS } from '../campaign/ships';
import type { How, Navy } from './types';

export interface Craft {
  /** Metres, ram and all, and half the width without the oars. The same as the models have. */
  readonly length: number; readonly beam: number;
  /** Metres a second under oars in a calm, and how fast it gets there, in metres a second each second. */
  readonly speed: number; readonly pull: number;
  /** Radians a second at full speed. */
  readonly turn: number;
  readonly hull: number; readonly ram: number;
  /** Marines aboard at the start, and metres its bridge or its hooks reach beyond the hull. */
  readonly men: number; readonly reach: number;
  /** The share of the boarders who can fight at once on its deck. Less than 1: it stands high above the others, and they have to climb. */
  readonly climb: number;
}
const of = (key: Navy, length: number, beam: number, pull: number, turn: number, own: Partial<Craft> = {}): Craft => { const t = SHIPS[key]!; return { length, beam, speed: 2 + 0.75 * t.speed, pull, turn, hull: t.hull, ram: t.ram, men: 2 * t.marines, reach: key === 'span' ? 5 : 7, climb: 1, ...own }; };
/**
 * The Sunbeak has numbers of its own, which its ratings do not give. Eric, Dec 28: stronger in the battle, at the same price (860 coin, 12 bronze). With 10 marines
 * and a hull of 8 it was boarded or rammed before it could use its ram, and 3 squadrons beat 5 Span Galleys or 6 Fin Boats, for about the same coin, in no more than 1
 * battle of 100. Now it is 44 and 56 of 100 (200 battles each), and 5 beat 8 Span Galleys in 69, 4 beat 8 Fin Boats in 59. One squadron of Span Galleys more or less is worth about 35 in
 * 100, so these cannot all be even. It keeps its ram and its pace, and turns a little better than at first (0.085), but still the widest of all.
 */
export const CRAFT: Readonly<Record<Navy, Craft>> = {
  span: of('span', 24, 2.75, 0.55, 0.105),
  sunbeak: of('sunbeak', 34, 3, 0.45, 0.1, { hull: 16, men: 16, climb: 0.55 }),
  fin: of('fin', 16.5, 1.5, 1.1, 0.21),
};
export const NAVIES = Object.keys(CRAFT) as Navy[];
/** Ships in a full squadron, and metres between them. */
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
/** A fleet flees, and has lost, when less than a third of its ships is left and the other has at least twice as many. */
export const FLEES = 0.33;
/**
 * A fleet that has only ships left which fight by boarding (`HABIT`) also flees when it has less than this share of the marines it set out with, and fewer than the
 * enemy. Without it Span Galleys went round Sunbeaks for minutes, with nobody left to board them: such battles took 6 to 7 minutes, and now 4 to 5.
 */
export const SPENT_CREWS = 0.33;
/**
 * Seconds in which no hull, no marine and no ship is lost on either side, after which the fleets part and nobody has won. Without it a fleet
 * that gets no orders could lie there for ever, with enemies who have rowers but no marines going round it. Between fleets that fight, the longest such stretch
 * measured was 155 s.
 */
export const QUIET = 240;
/** Seconds after which they part in any case. Battles that are fought take 2 to 8 minutes. */
export const DUSK = 1800;
/** Oars broken when two hulls scrape at one metre a second. */
export const SCRAPE = 0.05;
/** Oars that a ram square into the side smashes there, as a share of that bank. */
export const SMASH = 0.8;
/** With no more than this left of both banks together (2 is all of them) nobody can row any more. */
export const OARS_LEAST = 0.9;
/** The mast stands while the hull is above this. Without oars a ship then sails by the wind; else it is adrift. */
export const MAST = 50;
/** Metres a second of a sail straight before a wind of force 1, and of a hull that only drifts. */
export const SAIL = 3.4, DRIFT = 0.7;
/** A bow that comes slower than this, in metres a second, only bumps. */
export const BUMP = 2;

/** What a navy does with an enemy when nobody says how: Span Galleys send their marines over, the others ram. */
export const HABIT: Readonly<Record<Navy, How>> = { span: 'board', sunbeak: 'ram', fin: 'ram' };
/** Seconds until rowers are out of breath at a full pull, at the pace of a course (0.92), and until they have it back at rest. Up to `idle` of a full pull they recover. */
export const BREATH = { full: 90, easy: 300, rest: 100, idle: 0.6 } as const;
/** The speed that is left when they are out of breath. */
export const SPENT = 0.62;
/** Metres a second between two ships at which a bridge still finds a deck, and at which hooks thrown by hand hold. */
export const CATCH = { bridge: 8, hooks: 4.5 } as const;
/** Seconds the marines need to come back over when they are called. The enemy strikes at them meanwhile. */
export const RETURN = 2.4;
/**
 * How hooks draw two ships together: metres a second toward each other and along each other, radians a second until they lie side by side, and
 * the metres that are left between them. `out`: metres a second at which hulls that swing into each other are kept apart. `most`: seconds
 * after which they give it up, because something lies in the way.
 */
export const HAUL = { in: 2.4, along: 2.2, turn: 0.32, gap: 0.35, out: 6, most: 25 } as const;
/** They lie fast within so many radians, metres of a gap, and shares of their lengths along each other. */
export const FAST = { turn: 0.12, gap: 0.5, along: 0.35 } as const;
/**
 * The chance that the crew of a ship cuts the ropes before it is hauled alongside, rolled once for each throw. A Fin Boat is light and quick,
 * and has the fewest marines (#379). Nobody cuts a bridge. `from`, `to`: the seconds after the throw between which it happens.
 */
export const CUT = { chance: { span: 0.25, sunbeak: 0.25, fin: 0.5 }, from: 1.5, to: 6 } as const;
/** Seconds from the bridge, or from lying side by side, until the first man is over. With hooks the men stand ready at the rail, so that much of it has passed. */
export const OVER = 4, READY = 1.4;
/** Men who can fight at once: over a bridge, over the rail, and against them. */
export const FRONT = { bridge: 8, hooks: 5, deck: 8 } as const;
/** Men one man brings down in a second. */
export const FELLS = 0.028;
/** No more than two ships can lie at one enemy. With fewer than `least` marines nobody boards. */
export const AT_ONCE = 2, MEN_LEAST = 3;
/** A crew gives up when so many enemies stand on its deck for each man it has left. */
export const GIVES_UP = 5;
/** Attackers go back when they are fewer than this share of the defenders, and of those they began with. */
export const BACK_AT = 0.4;
/** Arrows and javelins: metres, seconds between two showers, men who throw, and how many in a hundred hit a man. */
export const ARROWS = { range: 60, every: 6, most: 12, hits: 1 } as const;
/** The machine on the deck of the largest ship: metres, seconds to span it, hits in a hundred, the hull and the oars a bolt costs. */
export const BOLT = { navy: 'sunbeak', range: 170, every: 9, hits: 50, hull: 3, oars: 0.05 } as const;
/** The last ship of a squadron flees with less hull, or a smaller share of its marines, than this. */
export const BROKEN = { hull: 50, men: 0.34 } as const;
/**
 * Fire. `starts`: how far a ship burns when it catches fire. `grows`, `dies`: seconds from nothing to all of it while nobody can fight it, and
 * back while the crew does. `lost`: from here on nobody puts it out. `eats`: hull in a second when all of it burns. `kills`: marines a second.
 * `bolt`: bolts in a hundred that hit and set fire. `fights`: chance a second on a deck that is fought over, `after` so many seconds.
 * `leaps`: chance a second to go over to a ship held fast to it. `drowns`: seconds until the water has put it out on a ship that sinks.
 */
export const FIRE = { starts: 0.12, grows: 45, dies: 60, lost: 0.7, eats: 1.3, kills: 0.06, bolt: 7, fights: 0.004, after: 8, leaps: 0.02, drowns: 9 } as const;
