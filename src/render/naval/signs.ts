// A small picture of each kind of ship (#379), 24 by 12: with the bridge up at the bow, with a ram under a slanted sail, or low with both
// ends curled. Its colors say whose ship it is, so the shape has to say which kind.
import type { Navy } from '../../naval';
import { FACTION_COLORS } from '../style/palettes';
import { LIVERY } from '../style/ships/livery';
import type { FactionId } from '../style/types';
import { h } from '../../ui/aar/dom';

export const SIGN: Readonly<Record<Navy, string>> = {
  span: 'M1 7H20L18 12H4ZM15 7L21 0L23 1.5L18.5 7Z',
  sunbeak: 'M1 6L3 7.5H18L24 11H18L17 12H4ZM5 6.5L15 0V6.5Z',
  fin: 'M4 2C2 8 5 12 12 12C19 12 22 8 20 2L17.5 3.5C19 7 17 9 12 9C7 9 5 7 6.5 3.5Z',
};
/** The sign of a kind of ship on its owner's colors. */
export function sign(n: Navy, f: FactionId): HTMLElement { const { lead, trim } = FACTION_COLORS[f]; return h('i', { class: 'sign', style: `--lead:${lead};--trim:${trim}` }, h('b', { style: `clip-path:path('${SIGN[n]}');background:${LIVERY[f].ink}` })); }
