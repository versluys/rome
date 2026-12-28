// The contract of the naval battle (#379). The simulation in this folder knows nothing of the screen, and the drawing in
// src/render/naval only reads what is here. Metres, seconds and radians. A heading is measured from +z toward +x, as the ship models do.
export type Navy = 'span' | 'sunbeak' | 'fin';
export type Side = 0 | 1;
/** Drive the ram in, or come alongside and send the marines over. */
export type How = 'ram' | 'board';
export type Point = readonly [x: number, z: number];

/** One ship. Three of them make a full squadron. */
export interface Vessel {
  readonly id: number; readonly squad: number; readonly side: Side; readonly navy: Navy;
  readonly x: number; readonly z: number; readonly heading: number;
  /** Metres a second over the bow. Less than 0: it backs out of a ship it rammed. */
  readonly speed: number;
  /** From 100 down. At 0 it sinks. */
  readonly hull: number;
  /** The share of oars left on the right and on the left. */
  readonly oars: readonly [right: number, left: number];
  /** From 0, afloat, to 1, gone. */
  readonly sink: number;
  /** The side of its last bad wound, which it leans to: 1 right, -1 left. */
  readonly lean: 1 | -1;
  /** Seconds since it was last hit, for the drawing. */
  readonly struckAgo: number;
  /** Marines who can still fight. */
  readonly men: number;
  /** The breath of its rowers, from 1 down to 0. */
  readonly fresh: number;
  /** The ship it holds with its bridge or its hooks. Null: none. */
  readonly grip: number | null;
  /** Seconds since the bridge fell or the hooks were thrown, and since the marines could go over. With hooks that is 0 until the two lie side by side. */
  readonly hooked: number; readonly held: number;
  /** Seconds until its marines are back aboard, once they are called back. 0: nobody called them. */
  readonly leaves: number;
  /** How far it burns, from 0, not at all, to 1, from end to end. */
  readonly fire: number;
  /** The side that took it. It lies there and is out of the fight. */
  readonly taken: Side | null;
  /** It fled over the edge of the map. */
  readonly gone: boolean;
}
export interface Squad {
  readonly id: number; readonly side: Side; readonly navy: Navy;
  readonly ships: readonly number[];
  /** What is left of the course, from the next point on. */
  readonly course: readonly Point[];
  /** The squadron it is to ram at the end of the course, and keeps after until it has a new order. */
  readonly target: number | null;
  /** What it does when it gets there. */
  readonly how: How;
  /** Beaten: it rows for its own edge of the map and takes no orders. */
  readonly flees: boolean;
}
/** `to`: where it blows to. `force`: 0 a calm, 1 as strong as the oars. */
export interface Wind { readonly to: number; readonly force: number }

export type SeaOrder =
  | { readonly kind: 'course'; readonly squad: number; readonly points: readonly Point[]; readonly target?: number; /** Left out: what this navy is built for. */ readonly how?: How }
  | { readonly kind: 'halt'; readonly squad: number }
  /** Its marines come back from every deck they are on, and it waits for a new order. */
  | { readonly kind: 'recall'; readonly squad: number };

export type SeaEvent =
  /** `by` drove its ram into `ship`. `square`: 1 at a right angle, 0 along the hull. */
  | { readonly kind: 'ram'; readonly tick: number; readonly by: number; readonly ship: number; readonly harm: number; readonly square: number }
  /** Two hulls scraped along each other and broke oars. */
  | { readonly kind: 'scrape'; readonly tick: number; readonly by: number; readonly ship: number }
  /** It has lost its last oars: from now on it sails by the wind or drifts. */
  | { readonly kind: 'adrift'; readonly tick: number; readonly ship: number }
  | { readonly kind: 'sinks'; readonly tick: number; readonly ship: number }
  /** `by` has its hooks in `ship` and hauls her alongside. Before that her crew can cut the ropes, or `by` lets go of them by itself. */
  | { readonly kind: 'hooks' | 'cut' | 'letsgo'; readonly tick: number; readonly by: number; readonly ship: number }
  /** The marines of `by` go over to `ship`. Then she is taken, or they are thrown off, or the ships come apart before that. */
  | { readonly kind: 'boards' | 'taken' | 'thrown'; readonly tick: number; readonly by: number; readonly ship: number; /** Taken without a fight to the last: so many of her marines gave up. */ readonly gave?: number }
  /** The marines of `by` were called back from `ship`, and are aboard again. */
  | { readonly kind: 'recalled'; readonly tick: number; readonly by: number; readonly ship: number }
  /** It has caught fire, and its crew has put the fire out. */
  | { readonly kind: 'burns' | 'out'; readonly tick: number; readonly ship: number }
  /** Arrows and javelins, `shots` of them, or one bolt of the machine on deck. `fell`: marines who fell. */
  | { readonly kind: 'arrows' | 'bolt'; readonly tick: number; readonly by: number; readonly ship: number; readonly shots: number; readonly fell: number; readonly hit: boolean }
  /** The rest of a beaten squadron turns for home, and a ship of it is over the edge. */
  | { readonly kind: 'flees'; readonly tick: number; readonly ship: number }
  | { readonly kind: 'escapes'; readonly tick: number; readonly ship: number }
  | { readonly kind: 'over'; readonly tick: number; readonly winner: Side | -1 };

export interface SeaSetup {
  readonly seed: number;
  /** The squadrons of each side, from its left to its right. */
  readonly fleets: readonly [readonly Navy[], readonly Navy[]];
  /** Ships in each of these squadrons, from 1 to 3. Left out: all are full. */
  readonly sizes?: readonly [readonly number[], readonly number[]];
  /** The hull that every ship of each of these squadrons starts with, up to 100. Left out: all are whole. */
  readonly hulls?: readonly [readonly number[], readonly number[]];
  readonly wind?: Wind;
  /** Which sides the computer leads. */
  readonly computer?: readonly [boolean, boolean];
}
/** Where a squadron would be, with the course it is given. */
export interface Mark {
  readonly x: number; readonly z: number; readonly t: number;
  /** Speed there as a share of what the oars do in a calm: under 1 the wind holds it back. */
  readonly pace: number;
}
/** How the ram would strike if the other holds its heading. */
export interface Strike { readonly part: 'side' | 'bow' | 'stern' | 'board'; readonly square: number; /** Hull it would cost, in a hundred. */ readonly harm: number; readonly t: number; /** For boarding: marines, his and theirs. */ readonly men?: readonly [number, number] }
export interface Foretold { readonly track: readonly Mark[]; readonly strike: Strike | null; /** It gets there. If not, the way is longer than the line looks ahead. */ readonly ends: boolean }
/** Two squadrons of one side would come this close at the same moment. */
export interface Crossing { readonly a: number; readonly b: number; readonly x: number; readonly z: number; readonly t: number }
