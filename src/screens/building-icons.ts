// One small picture for each building (#352), drawn here for this game. They are masks: CSS gives the color, so the
// same drawing is struck gold when the building stands and cold stone when it does not. A part that is half clear is
// the shaded side. Like the pictures of the units in armies.ts, no page is made from strings.
import type { Building, Want } from '../shared/campaign';

const svg = (body: string): string => `--i:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${body}</svg>`)}")`;
const line = (d: string, w: number, more = ''): string => `<path d="${d}" fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
/** One grain of an ear of wheat, leaning out from the stalk. */
const grain = (x: number, y: number, turn: number): string => `<ellipse cx="${x}" cy="${y}" rx="2.7" ry="5" transform="rotate(${turn} ${x} ${y})"/>`;
const ear = (turn: number, soft = ''): string => `<g transform="rotate(${turn} 24 40)" ${soft}>${grain(24, 7, 0)}${[14, 21.5].map(y => grain(19.6, y, -28) + grain(28.4, y, 28)).join('')}${line('M24 12V40', 2.2)}</g>`;

const SHIELD = 'M24 7c4.5 2.7 8 3.5 12 3.5V24c0 9.5-5.5 15-12 18.5C17.5 39 12 33.5 12 24V10.5c4 0 7.5-.8 12-3.5z';

export const BUILDING_ICON: Readonly<Record<Building, string>> = {
  // A shield before two crossed spears.
  barracks: svg(`<mask id="m"><path d="M0 0h48v48H0z" fill="#fff"/><path d="${SHIELD}" stroke="#000" stroke-width="4"/></mask><g mask="url(#m)">${line('M6 44 41 7M42 44 7 7', 3)}<path d="M46 2l-1.5 9-7-6.5zM2 2l1.5 9 7-6.5z"/></g>
    <path d="${SHIELD}" opacity=".5"/><path d="M24 7v35.5C17.5 39 12 33.5 12 24V10.5c4 0 7.5-.8 12-3.5z"/><path d="${SHIELD}" fill="none" stroke="#000" stroke-width="2"/>`),
  // An arrow in the middle of a butt.
  range: svg(`<circle cx="21" cy="25" r="18" opacity=".45"/><circle cx="21" cy="25" r="17" fill="none" stroke="#000" stroke-width="3.5"/><circle cx="21" cy="25" r="9.5" fill="none" stroke="#000" stroke-width="3.5"/><circle cx="21" cy="25" r="3.5"/>
    ${line('M21 25 40 6', 3)}<path d="M37 9V2l7-1-1 5 5-1-1 7h-7z"/>${line('M12 41 8 47M30 41l4 6', 3.2)}`),
  // The head of a horse.
  stables: svg(`<path fill-rule="evenodd" d="M11 46c0-9 4-13.5 6.5-18.5-2.5.8-4.5 2-6.5 3.3C8.5 32.5 5 30.5 4.5 27.5 4.3 25 6 22.5 8 20L15.5 10.5C16.5 9 18 8 20 7.5L20.5 1.5 26 6.8C36 9.5 43 21 43 46zM18 14.5a1.9 1.9 0 1 0 .01 0z" opacity=".62"/>
    <path d="M20.5 1.5 26 6.8C36 9.5 43 21 43 46H33c1-15-2-27-13-38.5z"/>`),
  // A stall under a striped awning.
  market: svg(`<path d="M10 5h28l7 14H3z" opacity=".5"/><path d="M10 5h5.6L11.4 19H3zM21.2 5h5.6l1 14h-7.6zM32.4 5H38l7 14h-8.4z"/>
    <path d="M3 19h8.4a4.2 4.2 0 0 1-8.4 0zM19.8 19h8.4a4.2 4.2 0 0 1-8.4 0zM36.6 19H45a4.2 4.2 0 0 1-8.4 0z"/><path d="M11.4 19h8.4a4.2 4.2 0 0 1-8.4 0zM28.2 19h8.4a4.2 4.2 0 0 1-8.4 0z" opacity=".5"/>
    ${line('M8 25v20M40 25v20', 3)}<path d="M6 35h36v4H6z"/><circle cx="17" cy="31" r="3.5"/><circle cx="24.5" cy="31" r="3.5" opacity=".6"/><circle cx="32" cy="31" r="3.5"/>`),
  // A sheaf of wheat.
  granary: svg(`${ear(-27, 'opacity=".62"')}${ear(27, 'opacity=".62"')}${ear(0)}<path d="M17 34h14v4.5H17z"/>${line('M22 40l-4 6M24 40v6M26 40l4 6', 2.4)}`),
  // A hull on the stocks, its ribs still bare.
  shipyard: svg(`<path d="M1 34.5 9.5 26H36c5-1.5 6.5-8 3-16 7.5 4 9.5 14 5 21.5C41.5 36 37 38 31 38H10z"/>${line('M13.5 25V13M20.5 25V9M27.5 25V9M34 25V13', 3, 'opacity=".62"')}${line('M10 17.5h27', 2.2, 'opacity=".62"')}
    ${line('M14 42.5v3M24 42.5v3M34 42.5v3', 3.5)}`),
};
/** What a place needs to grow: men, bread and peace. A crowd, a loaf, and a branch of olive. */
export const WANT_ICON: Readonly<Record<Want['want'], string>> = {
  men: svg(`<g opacity=".55"><circle cx="11" cy="17" r="6"/><path d="M1 40c0-10 4-14 10-14s10 4 10 14z"/><circle cx="37" cy="17" r="6"/><path d="M27 40c0-10 4-14 10-14s10 4 10 14z"/></g><circle cx="24" cy="13.5" r="8"/><path d="M10 44c0-14 5-20 14-20s14 6 14 20z"/>`),
  bread: svg(`<path fill-rule="evenodd" d="M24 9C11 9 3 17 3 27c0 8 6 12 21 12s21-4 21-12C45 17 37 9 24 9zM13 18l5 12-3 1-5-11zM23 15l4 14-3 .8-4-14zM33 17l3 12-3 .8-3.5-12.5z"/>`),
  peace: svg(`${line('M8 44C14 30 24 18 40 6', 3)}${[[13, 26, 20], [22, 15, 25], [22, 37, 75], [32, 27, 80], [37, 17, 78], [31, 8, 18]].map(([x, y, turn]) => `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="9" transform="rotate(${turn} ${x} ${y})"/>`).join('')}`),
};
/** One good turn. */
export const FLAME = svg(`<path fill-rule="evenodd" d="M25 2c2 9 13 15 13 28 0 9-6 16-14 16S10 39 10 30c0-6 3-10 6-14 1 4 2 6 4 7 2-6 6-12 5-21zM24 42c4 0 7-3 7-7 0-5-4-7-6-11-1 5-8 7-8 12 0 4 3 6 7 6z"/>`);
/** A town: it can grow, or is growing. */
export const TOWN = svg(`<path d="M19 46V15L25.5 4 32 15v31z" opacity=".62"/><path fill-rule="evenodd" d="M2 46V28l9-9 9 9v18zM8.5 46h5v-9h-5zM28 46V31l9-9 9 9v15zM34.5 46h5v-8h-5z"/>`);
/** A hammer: something can be built, or is going up. */
export const HAMMER = svg(`<path d="M9 7h23c5 0 8 3 9 8H32v6H9z"/><path d="M17 21h8v21a4 4 0 0 1-8 0z" opacity=".7"/>`);
