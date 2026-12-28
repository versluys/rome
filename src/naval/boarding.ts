// Boarding (#379): a bridge falls from the bow, and the marines go over it at once. Hooks have to haul the two ships side by side first,
// and until then her crew can cut the ropes. Then the marines fight on her deck until she is taken or they are thrown off. Nobody commands
// them. The player's part is to choose the ship and how many come alongside.
import { cos, hypot, sin } from '../sim/dmath';
import type { Rng } from '../sim/rng';
import { AT_ONCE, BACK_AT, BACKS, CATCH, CRAFT, CUT, FELLS, FRONT, GIVES_UP, HAUL, MEN_LEAST, OVER, READY, RETURN } from './ships';
import type { SeaBattle, Ship } from './battle';
import type { SeaEvent, Side } from './types';

/** It is afloat, nobody took it, and it is still on the map. */
export const fit = (s: { readonly hull: number; readonly taken: Side | null; readonly gone: boolean }): boolean => s.hull > 0 && s.taken === null && !s.gone;
/** The two hold each other. */
export const locked = (a: Ship, b: Ship): boolean => a.grip === b.id || b.grip === a.id;
/** The ships that lie at this one with their marines on its deck. */
export const holders = (b: SeaBattle, s: { readonly id: number }): Ship[] => b.ships.filter(x => x.grip === s.id && x.hull > 0);

/** It has its hooks in another and hauls, but the two do not lie side by side yet: nobody is over. */
export const hauls = (s: { readonly grip: number | null; readonly held: number }): boolean => s.grip !== null && s.held === 0;
/** The side of `x` on which `a` lies: 1 right, -1 left. */
export const flank = (x: Lies, a: Lies): 1 | -1 => ((a.x - x.x) * cos(x.heading) - (a.z - x.z) * sin(x.heading) > 0 ? 1 : -1);
type Lies = { readonly x: number; readonly z: number; readonly heading: number };

/** Whether `a` can lay its bridge on `x` or throw its hooks at her. She is `gap` metres from its hull, or from its bow when it has a bridge. */
export function reaches(b: SeaBattle, a: Ship, x: Ship, gap: number): boolean {
  const q = b.squads[a.squad]!, bridge = a.navy === 'span';
  if (q.how !== 'board' || q.target !== x.squad || q.course.length || !fit(a) || !fit(x) || a.grip !== null || a.men < MEN_LEAST || a.backs > 0 || gap > CRAFT[a.navy].reach) return false;
  const apart = hypot(sin(a.heading) * a.speed - sin(x.heading) * x.speed, cos(a.heading) * a.speed - cos(x.heading) * x.speed);
  const on = holders(b, x), beside = x.grip === null ? on : [...on, b.ships[x.grip]!];
  // To be hauled alongside it needs a side of her where nobody lies yet.
  return apart <= (bridge ? CATCH.bridge : CATCH.hooks) && !holders(b, a).length && on.length < AT_ONCE && (bridge || !beside.some(h => flank(x, h) === flank(x, a)));
}
/** They come apart. The attacker backs away, or it would lie there for good. */
export function loose(a: Ship): void { a.grip = null; a.hooked = 0; a.held = 0; a.cut = 0; a.leaves = 0; if (a.hull > 0) a.backs = BACKS; }

/** Its marines are called back. Those who are over need a moment, and the ropes are cut behind the last. */
export function callBack(a: Ship): void { if (a.grip !== null && !a.leaves) a.leaves = Math.max(0.5, Math.min(RETURN, a.held - 1)); }

/** `a` lays its bridge on `x` or throws its hooks at her, and one roll decides whether her crew will cut the ropes, and when. Men can fight on one deck only: if those of `x` are on a third ship, they run home to defend their own. */
export function board(a: Ship, x: Ship, rng: Rng): void {
  a.grip = x.id; a.hooked = 0; a.held = 0; a.leaves = 0; a.prey = x.id; callBack(x);
  a.cut = a.navy !== 'span' && rng.next() < CUT.chance[x.navy] ? rng.range(CUT.from, CUT.to) : 0;
}
/** One step of the hauling. `beside`: whether a ship lies side by side with the one it hauls in. */
export function haul(b: SeaBattle, dt: number, beside: (a: Ship, x: Ship) => boolean, tell: (e: SeaEvent) => void): void {
  for (const a of b.ships) {
    if (a.grip === null) continue;
    const x = b.ships[a.grip]!, e = { tick: b.tick, by: a.id, ship: x.id }; a.hooked += dt;
    if (a.navy === 'span' || !hauls(a) || a.leaves > 0 || !fit(a) || !fit(x)) continue;
    const near = beside(a, x);
    // The roll holds however quickly they come together: whoever was to cut the ropes does it before the first man is over.
    if (a.cut > 0 && (near || a.hooked >= a.cut)) { loose(a); tell({ kind: 'cut', ...e }); }
    else if (near) { a.held = READY; tell({ kind: 'boards', ...e }); }
    else if (a.hooked > HAUL.most) { loose(a); tell({ kind: 'letsgo', ...e }); }
  }
}

/** One step of every fight on a deck. */
export function melee(b: SeaBattle, rng: Rng, dt: number, tell: (e: SeaEvent) => void): void {
  const fights = b.ships.filter(a => a.grip !== null).map(a => ({ a, x: b.ships[a.grip!]! }));
  for (const { a, x } of fights) if (!fit(a) || !fit(x)) loose(a);
  const falls = new Map<Ship, number>(), fell = (s: Ship): void => { falls.set(s, (falls.get(s) ?? 0) + 1); };
  // All blows of this moment are rolled before anybody falls, so that neither side strikes first.
  for (const { a, x } of fights) {
    if (a.grip === null || (hauls(a) && a.navy !== 'span') || (a.held += dt) < OVER) continue;
    const both = Math.max(1, holders(b, x).filter(h => h.held >= OVER).length), front = Math.min(a.men, a.navy === 'span' ? FRONT.bridge : FRONT.hooks) * CRAFT[x.navy].climb, deck = Math.min(x.men, FRONT.deck) / both;
    // Whoever goes back no longer strikes.
    if (rng.next() < front * FELLS * dt && !a.leaves) fell(x);
    if (rng.next() < deck * FELLS * dt) fell(a);
  }
  for (const [s, n] of falls) s.men = Math.max(0, s.men - n);
  for (const { a, x } of fights) {
    if (a.grip !== null && a.leaves > 0 && (a.leaves -= dt) <= 0) { const kind = hauls(a) ? 'letsgo' as const : 'recalled' as const; loose(a); tell({ kind, tick: b.tick, by: a.id, ship: x.id }); }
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
