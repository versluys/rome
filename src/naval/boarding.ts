// Boarding (#379): a bridge or hooks hold two ships together, and the marines fight on her deck until she is taken or they are
// thrown off. Nobody commands them. The player's part is to choose the ship and how many come alongside.
import { cos, hypot, sin } from '../sim/dmath';
import type { Rng } from '../sim/rng';
import { AT_ONCE, BACK_AT, BACKS, CATCH, CRAFT, FELLS, FRONT, GIVES_UP, MEN_LEAST, OVER, RETURN } from './ships';
import type { SeaBattle, Ship } from './battle';
import type { SeaEvent, Side } from './types';

/** It is afloat, nobody took it, and it is still on the map. */
export const fit = (s: { readonly hull: number; readonly taken: Side | null; readonly gone: boolean }): boolean => s.hull > 0 && s.taken === null && !s.gone;
/** The two hold each other. */
export const locked = (a: Ship, b: Ship): boolean => a.grip === b.id || b.grip === a.id;
/** The ships that lie at this one with their marines on its deck. */
export const holders = (b: SeaBattle, s: { readonly id: number }): Ship[] => b.ships.filter(x => x.grip === s.id && x.hull > 0);

/** Whether `a` can send its marines over to `x`, which is `gap` metres from its hull, or from its bow when it has a bridge. */
export function reaches(b: SeaBattle, a: Ship, x: Ship, gap: number): boolean {
  const q = b.squads[a.squad]!, bridge = a.navy === 'span';
  if (q.how !== 'board' || q.target !== x.squad || q.course.length || !fit(a) || !fit(x) || a.grip !== null || a.men < MEN_LEAST || a.backs > 0 || gap > CRAFT[a.navy].reach) return false;
  const apart = hypot(sin(a.heading) * a.speed - sin(x.heading) * x.speed, cos(a.heading) * a.speed - cos(x.heading) * x.speed);
  return apart <= (bridge ? CATCH.bridge : CATCH.hooks) && !holders(b, a).length && holders(b, x).length < AT_ONCE;
}
/** They come apart. The attacker backs away, or it would lie there for good. */
export function loose(a: Ship): void { a.grip = null; a.held = 0; a.leaves = 0; if (a.hull > 0) a.backs = BACKS; }

/** Its marines are called back. Those who are over need a moment, and the ropes are cut behind the last. */
export function callBack(a: Ship): void { if (a.grip !== null && !a.leaves) a.leaves = Math.max(0.5, Math.min(RETURN, a.held - 1)); }

/** The marines of `a` go over to `x`. Men can fight on one deck only: if those of `x` are on a third ship, they run home to defend their own. */
export function board(a: Ship, x: Ship): void { a.grip = x.id; a.held = 0; a.leaves = 0; a.prey = x.id; callBack(x); }

/** One step of every fight on a deck. */
export function melee(b: SeaBattle, rng: Rng, dt: number, tell: (e: SeaEvent) => void): void {
  const fights = b.ships.filter(a => a.grip !== null).map(a => ({ a, x: b.ships[a.grip!]! }));
  for (const { a, x } of fights) if (!fit(a) || !fit(x)) loose(a);
  const falls = new Map<Ship, number>(), fell = (s: Ship): void => { falls.set(s, (falls.get(s) ?? 0) + 1); };
  // All blows of this moment are rolled before anybody falls, so that neither side strikes first.
  for (const { a, x } of fights) {
    if (a.grip === null || (a.held += dt) < OVER) continue;
    const both = holders(b, x).length, front = Math.min(a.men, a.navy === 'span' ? FRONT.bridge : FRONT.hooks), deck = Math.min(x.men, FRONT.deck) / both;
    // Whoever goes back no longer strikes.
    if (rng.next() < front * FELLS * dt && !a.leaves) fell(x);
    if (rng.next() < deck * FELLS * dt) fell(a);
  }
  for (const [s, n] of falls) s.men = Math.max(0, s.men - n);
  for (const { a, x } of fights) {
    if (a.grip !== null && a.leaves > 0 && (a.leaves -= dt) <= 0) { loose(a); tell({ kind: 'recalled', tick: b.tick, by: a.id, ship: x.id }); }
    if (a.grip === null || a.held < OVER) continue;
    // A handful against a whole crew lay down their arms.
    const there = holders(b, x).reduce((n, h) => n + (h.held < OVER || h.leaves > 0 ? 0 : h.men), 0), gave = x.men > 0 && a.leaves <= 0 && x.men * GIVES_UP <= there ? x.men : 0;
    if (gave) x.men = 0;
    if (x.men <= 0) {
      x.taken = a.side; x.speed = 0; if (x.grip !== null) loose(x);
      for (const h of holders(b, x)) loose(h);
      tell({ kind: 'taken', tick: b.tick, by: a.id, ship: x.id, ...(gave && { gave }) });
    } else if (a.men < MEN_LEAST || (a.men < x.men * BACK_AT && a.men < CRAFT[a.navy].men * BACK_AT)) { loose(a); tell({ kind: 'thrown', tick: b.tick, by: a.id, ship: x.id }); }
  }
}
