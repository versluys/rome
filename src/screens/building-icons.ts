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
  // A stretch of wall between two towers, its gate shut.
  wall: svg(`<path d="M12 17h24v29H12z" opacity=".5"/><path d="M12 17v-5h4.5v3h4v-3h7v3h4v-3H36v5z"/><path d="M1 46V15H0V5h4v3.5h3V5h3v3.5h3V5h4v10h-1v31zM32 46V15h-1V5h4v3.5h3V5h3v3.5h3V5h4v10h-1v31z" opacity=".62"/><path d="M1 46V15H0V5h4v3.5h3V5h2v41zM32 46V15h-1V5h4v3.5h3V5h2v41z"/>
    <path fill-rule="evenodd" d="M16.5 46V33a7.5 7.5 0 0 1 15 0v13zM19 46h4.2V28.4A5 5 0 0 0 19 33zM24.8 46H29V33a5 5 0 0 0-4.2-4.6z"/><path d="M19 34h10v2H19zM19 40h10v2H19z"/>`),
  // A shield before two crossed spears.
  barracks: svg(`<mask id="m"><path d="M0 0h48v48H0z" fill="#fff"/><path d="${SHIELD}" stroke="#000" stroke-width="4"/></mask><g mask="url(#m)">${line('M6 44 41 7M42 44 7 7', 3)}<path d="M46 2l-1.5 9-7-6.5zM2 2l1.5 9 7-6.5z"/></g>
    <path d="${SHIELD}" opacity=".5"/><path d="M24 7v35.5C17.5 39 12 33.5 12 24V10.5c4 0 7.5-.8 12-3.5z"/><path d="${SHIELD}" fill="none" stroke="#000" stroke-width="2"/>`),
  // An arrow in the middle of a butt.
  range: svg(`<circle cx="21" cy="25" r="18" opacity=".45"/><circle cx="21" cy="25" r="17" fill="none" stroke="#000" stroke-width="3.5"/><circle cx="21" cy="25" r="9.5" fill="none" stroke="#000" stroke-width="3.5"/><circle cx="21" cy="25" r="3.5"/>
    ${line('M21 25 40 6', 3)}<path d="M37 9V2l7-1-1 5 5-1-1 7h-7z"/>${line('M12 41 8 47M30 41l4 6', 3.2)}`),
  // The head of a horse.
  stables: svg(`<path fill-rule="evenodd" d="M11 46c0-9 4-13.5 6.5-18.5-2.5.8-4.5 2-6.5 3.3C8.5 32.5 5 30.5 4.5 27.5 4.3 25 6 22.5 8 20L15.5 10.5C16.5 9 18 8 20 7.5L20.5 1.5 26 6.8C36 9.5 43 21 43 46zM18 14.5a1.9 1.9 0 1 0 .01 0z" opacity=".62"/>
    <path d="M20.5 1.5 26 6.8C36 9.5 43 21 43 46H33c1-15-2-27-13-38.5z"/>`),
  // A crucible that pours into a mold.
  foundry: svg(`<g transform="rotate(38 20 18)"><path d="M9 8h23l-3 17.5c-.6 3.2-2.6 4.5-5.6 4.5h-5.8c-3 0-5-1.3-5.6-4.5z" opacity=".55"/><path d="M9 8h8l1.3 22h-.7c-3 0-5-1.3-5.6-4.5z"/><path d="M6.5 5.5h28v4.5h-28z"/></g>
    <path d="M33.5 20.5c3 1.2 4.3 3.5 4.3 7V37h-5V28c0-2.5-.4-3.8-2.3-4.8z"/><path d="M20 36.5h27L43.5 46h-20z"/>${line('M7 40.5h8M3.5 45.5H16', 2.6, 'opacity=".62"')}`),
  // An anvil under a hammer, and the sparks it strikes.
  forge: svg(`<path d="M12 23h33v4.5c-7 .3-11 2.7-12 7.5l5 6v5H14v-5l5-6c-.8-3.6-3-5.7-7-6.3z" opacity=".62"/><path d="M12 23h33v4.5c-3 .1-5.5.6-7.5 1.5H12z"/><path d="M12 24c-4.5 0-8 .4-10.5 1.3C3.5 29.5 7 32 12 32z"/><path d="M14 41h24v5H14z"/>
    <g transform="rotate(-24 27 11)"><path d="M18 6h14v10H18z"/><path d="M32 9h15v4H32z" opacity=".62"/></g>${line('M13.5 17.5 9.5 14.5M15.5 12 13 7M11 21l-5-1', 2.4)}`),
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
/** What a forge gives the men (#359): a short sword, and a breastplate. */
export const KIT_ICON: Readonly<Record<'arms' | 'armor', string>> = {
  arms: svg(`<path d="M24 1.5l6.5 8L28.5 30h-9L17.5 9.5z" opacity=".55"/><path d="M24 1.5V30h-4.5L17.5 9.5z"/><path d="M12.5 29.5h23v5h-23z"/><path d="M21.5 34.5h5V41h-5z"/><circle cx="24" cy="43.5" r="3.7"/>`),
  armor: svg(`<path d="M12.5 2.5h6c1 5 10 5 11 0h6c.3 5 1.5 8.5 4.5 11.5-2.6 3-3.3 8-2.5 14 .3 2.5.5 4.5.5 7H10c0-2.5.2-4.5.5-7 .8-6 .1-11-2.5-14 3-3 4.2-6.5 4.5-11.5z" opacity=".5"/><path d="M12.5 2.5h6c.6 3 3 4 5.5 4V35H10c0-2.5.2-4.5.5-7 .8-6 .1-11-2.5-14 3-3 4.2-6.5 4.5-11.5z"/>
    <path d="M9.5 37h6l-.8 9H8.5zM17.3 37h6V46h-6.3zM25 37h6l.3 9H25zM32.7 37h6l1 9h-6.2z"/><path d="M12.5 17.5c3.5 4 8 4.2 11.5 1 3.5 3.2 8 3 11.5-1" fill="none" stroke="#000" stroke-width="2.6"/>`),
};
/** The mouth of a mine under its mountain, with the timber that holds it. */
export const MINE = svg(`<path fill-rule="evenodd" d="M1 45 15 17l5 6L30 5l17 40zM16 45h16V32a8 8 0 0 0-16 0z" opacity=".55"/><path d="M1 45 15 17l5 6L30 5v18.5A11 11 0 0 0 13 32v13z"/><path fill-rule="evenodd" d="M13 45V32a11 11 0 0 1 22 0v13h-3.5V32a7.5 7.5 0 0 0-15 0v13z"/><path d="M20 45c0-4 2-6 4.5-6s4.5 2 4.5 6z"/>`);
/** Two carts of a caravan: something is on the road. */
export const CARAVAN = svg(`<path d="M3 17h26l-3 13H6z" opacity=".62"/><path d="M3 17h26l-1 4H4z"/><path d="M8 17c1-6 4-8 8-8s7 2 8 8z"/><path fill-rule="evenodd" d="M10 28a6 6 0 1 0 .01 0zM10 32a2 2 0 1 1-.01 0zM23 28a6 6 0 1 0 .01 0zM23 32a2 2 0 1 1-.01 0z"/><path d="M29 24h8v3h-8z"/><path d="M35 22c1-4 3-5 5-5l1-4 3 3c2 1 3 3 3 5l-4 1v17h-3v-8h-3v8h-3z"/>`);
/** A hammer: something can be built, or is going up. */
export const HAMMER = svg(`<path d="M9 7h23c5 0 8 3 9 8H32v6H9z"/><path d="M17 21h8v21a4 4 0 0 1-8 0z" opacity=".7"/>`);
/** A road of fitted stone that runs to the horizon between its curbs. */
export const ROAD = svg(`<path d="M18.5 5h11L46 45H2z" opacity=".42"/><path d="M18.5 5h2.6L8 45H2zM26.9 5h2.6L46 45h-6z"/><path d="M21.6 7h2.6v4.5h-3.4zM25.6 7h1.6l1.6 6.5h-3.2zM20.4 13h4v6h-5.6zM25.8 15h3.4l1.7 7h-5.1zM18.2 20.5h6.2V28h-8.2zM25.8 23.6h5.5l2.3 9h-7.8zM15.8 29.6h8.6v7H13.8zM25.8 34.2H34l2.6 10.3H25.8zM13.2 38.3h11.2v6.2h-13z"/>`);
