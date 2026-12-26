// What a tap on the field means while an army is picked (#369): the target names the order, so there is no menu.
import type { ArmyOrder, CommandView } from '../../shared/battle';

/** What lies under the finger: one of his armies, an enemy army, the way round one, or open ground. */
export type Mark =
  | { readonly on: 'own' | 'foe'; readonly army: number }
  | { readonly on: 'round'; readonly army: number; readonly hand: 'left' | 'right' }
  | { readonly on: 'ground'; readonly x: number; readonly z: number };

/** The order a tap on `at` gives army `k`. Open ground ahead of it is to be taken; ground behind it is where it falls back to. */
export function orderFor(at: Mark, k: number, own: Pick<CommandView, 'x' | 'z' | 'facing'>): ArmyOrder {
  switch (at.on) {
    case 'own': return at.army === k ? { kind: 'hold', x: own.x, z: own.z } : { kind: 'support', friend: at.army };
    case 'foe': return { kind: 'attack', foe: at.army };
    case 'round': return { kind: 'round', foe: at.army, hand: at.hand };
    case 'ground': return { kind: ahead(own, at.x, at.z) >= 0 ? 'advance' : 'fallBack', x: at.x, z: at.z };
  }
}
/** Metres (x, z) lies in front of the middle of an army, below 0 behind it. */
export const ahead = (own: Pick<CommandView, 'x' | 'z' | 'facing'>, x: number, z: number): number => (x - own.x) * Math.sin(own.facing) + (z - own.z) * Math.cos(own.facing);
/** Metres an army goes back when a cry for help is answered with Fall back. */
const BACK = 110;
/** Where that is, on a field `half` metres to each side. */
export function backOf(own: Pick<CommandView, 'x' | 'z' | 'facing'>, half: number): ArmyOrder {
  const lim = half - 25, on = (v: number): number => Math.max(-lim, Math.min(lim, v));
  return { kind: 'fallBack', x: on(own.x - Math.sin(own.facing) * BACK), z: on(own.z - Math.cos(own.facing) * BACK) };
}
export const sameMark = (a: Mark | null, b: Mark | null): boolean => a === b || (!!a && !!b && a.on === b.on && (a.on === 'ground' ? false : a.army === (b as { army: number }).army && (a.on !== 'round' || a.hand === (b as { hand: string }).hand)));
