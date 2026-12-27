// The contract of the naval battle (#379). The simulation in this folder knows nothing of the screen, and the drawing in
// src/render/naval only reads what is here. Metres, seconds and radians. A heading is measured from +z toward +x, as the ship models do.
export type Navy = 'span' | 'sunbeak' | 'fin';
export type Side = 0 | 1;
export type Point = readonly [x: number, z: number];

/** One ship. Three of them make a squadron. */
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
}
export interface Squad {
  readonly id: number; readonly side: Side; readonly navy: Navy;
  readonly ships: readonly number[];
  /** What is left of the course, from the next point on. */
  readonly course: readonly Point[];
  /** The squadron it is to ram at the end of the course, and keeps after until it has a new order. */
  readonly target: number | null;
}
/** `to`: where it blows to. `force`: 0 a calm, 1 as strong as the oars. */
export interface Wind { readonly to: number; readonly force: number }

export type SeaOrder =
  | { readonly kind: 'course'; readonly squad: number; readonly points: readonly Point[]; readonly target?: number }
  | { readonly kind: 'halt'; readonly squad: number };

export type SeaEvent =
  /** `by` drove its ram into `ship`. `square`: 1 at a right angle, 0 along the hull. */
  | { readonly kind: 'ram'; readonly tick: number; readonly by: number; readonly ship: number; readonly harm: number; readonly square: number }
  /** Two hulls scraped along each other and broke oars. */
  | { readonly kind: 'scrape'; readonly tick: number; readonly by: number; readonly ship: number }
  /** It has lost its last oars: from now on it sails by the wind or drifts. */
  | { readonly kind: 'adrift'; readonly tick: number; readonly ship: number }
  | { readonly kind: 'sinks'; readonly tick: number; readonly ship: number }
  | { readonly kind: 'over'; readonly tick: number; readonly winner: Side | -1 };

export interface SeaSetup {
  readonly seed: number;
  /** The squadrons of each side, from its left to its right. */
  readonly fleets: readonly [readonly Navy[], readonly Navy[]];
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
export interface Strike { readonly part: 'side' | 'bow' | 'stern'; readonly square: number; /** Hull it would cost, in a hundred. */ readonly harm: number; readonly t: number }
export interface Foretold { readonly track: readonly Mark[]; readonly strike: Strike | null; /** It gets there. If not, the way is longer than the line looks ahead. */ readonly ends: boolean }
/** Two squadrons of one side would come this close at the same moment. */
export interface Crossing { readonly a: number; readonly b: number; readonly x: number; readonly z: number; readonly t: number }
