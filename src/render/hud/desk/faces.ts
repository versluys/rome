// The pictures of the units (../portraits/), by the figure that stands for them on the field, so that the man in the
// panel is the man he sees. A browser loads one only when it is shown, so a phone loads none.
import type { Side } from '../../../shared/battle';
import { drawn } from '../../soldiers/figures';
import type { FactionId } from '../../style';
import type { UnitView } from '../../sim-view';

const ALL = import.meta.glob<string>('../portraits/*.webp', { eager: true, query: '?url', import: 'default' });
/** The picture of a unit, or nothing if there is none. */
export const faceOf = (u: { readonly T: Pick<UnitView['T'], 'key' | 'cls'>; readonly side: Side }, factions: readonly [FactionId, FactionId]): string => ALL[`../portraits/${drawn(u.T, u.side, factions[u.side]).man}.webp`] ?? '';
/** The different pictures among these units, in their order, at most `most` of them. */
export const facesOf = (us: readonly Parameters<typeof faceOf>[0][], factions: readonly [FactionId, FactionId], most: number): string[] => [...new Set(us.map(u => faceOf(u, factions)))].filter(Boolean).slice(0, most);
