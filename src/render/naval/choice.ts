// Which ships fight in the test battle (#379): so many of each kind for each side, chosen with the pointer or written in the address,
// as in /naval?mine=span:9,fin:6&theirs=sunbeak. &me=valley&foe=basin says who leads them, which changes the colors only. Numbers only, so it is tested headless.
import { NAVIES, PER_SQUAD, type Navy } from '../../naval';
import { FACTION_IDS } from '../style/palettes';
import { SHIPS } from '../style/ships/fleet';
import type { FactionId } from '../style/types';
import { MODEL, type Owners } from './models';

export type Count = Readonly<Record<Navy, number>>;
/** Ships a side at the most, and how many a fleet has when only its kind is named. */
export const MOST = 20, FULL = 18;
export const NONE: Count = { span: 0, sunbeak: 0, fin: 0 };
export const total = (c: Count): number => NAVIES.reduce((n, k) => n + c[k], 0);
/** One more or fewer of a kind, as far as that goes. */
export function step(c: Count, navy: Navy, by: 1 | -1): Count { const n = c[navy] + by; return n < 0 || (by > 0 && total(c) >= MOST) ? c : { ...c, [navy]: n }; }

/** Reads a fleet from the address. Whatever makes no sense is left out, and what is over the most. */
export function read(text: string | null, otherwise: Count): Count {
  let c = NONE;
  for (const part of (text ?? '').split(',')) {
    const [name, n] = part.split(':'), navy = NAVIES.find(k => k === name); if (!navy) continue;
    const want = n === undefined ? FULL : Math.floor(Number(n)); if (!(want > 0)) continue;
    c = { ...c, [navy]: Math.min(want, MOST - total(c) + c[navy]) };
  }
  return total(c) ? c : otherwise;
}
/** The squadrons of a fleet from its left to its right: three of one kind to each, and what is left over in a smaller one. */
export function squadrons(c: Count): { readonly navies: readonly Navy[]; readonly sizes: readonly number[] } {
  const all = NAVIES.flatMap(navy => Array.from({ length: Math.ceil(c[navy] / PER_SQUAD) }, (_, i) => ({ navy, size: Math.min(PER_SQUAD, c[navy] - i * PER_SQUAD) })));
  return { navies: all.map(s => s.navy), sizes: all.map(s => s.size) };
}
/** Who leads the two sides: as the address says, or else the people who build most of the ships. Never the same faction twice. */
export function owners(me: string | null, foe: string | null, mine: Count, theirs: Count): Owners {
  const named = (f: string | null, c: Count): FactionId => FACTION_IDS.find(x => x === f) ?? SHIPS[MODEL[NAVIES.reduce((a, n) => (c[n] > c[a] ? n : a))]].faction, a = named(me, mine), b = named(foe, theirs);
  return [a, a === b ? FACTION_IDS.find(x => x !== a)! : b];
}
/** Another faction for one side. If the other side has it, the two change places. */
export function lead(o: Owners, side: 0 | 1, f: FactionId): Owners { const other = o[1 - side]! === f ? o[side] : o[1 - side]!; return side ? [other, f] : [f, other]; }
