// Eric's paintings of the soldiers, cut small: beside each unit that a city can train, and each that stands in it.
// A file `unit-<type>.webp` in assets/paintings/ is all a unit needs. Archers and skirmishers are one type for every
// people, so theirs say whose they are: `unit-valley-archer.webp`. A unit without a painting shows none.
import { h } from '../ui/aar/dom';
import { peopleOf, type SideId } from '../shared/campaign';

const FILES = import.meta.glob('../../assets/paintings/unit-*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const PICTURES = new Map(Object.entries(FILES).map(([path, url]) => [/unit-(.+)\.webp$/.exec(path)![1]!, url]));

export const unitPicture = (t: string, side: SideId): string | undefined => PICTURES.get(`${peopleOf(side)}-${t}`) ?? PICTURES.get(t);
/** The name stands beside it, so it says nothing to a screen reader. */
export const soldier = (t: string, side: SideId): HTMLElement | false => { const src = unitPicture(t, side); return src !== undefined && h('img', { class: 'soldier', src, alt: '' }); };
/** The names of the files, for the test. */
export const PAINTED: readonly string[] = [...PICTURES.keys()];
