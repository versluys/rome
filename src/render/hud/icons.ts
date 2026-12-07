// Icon outlines in a 32 x 32 box, shared by the unit cards (SVG) and the minimap (Path2D).
// The general is a five-pointed star. Line cavalry is a horse head in profile over a ground bar,
// the same shape as Art's banner icon (drawUnitIcon in src/render/style/banner.ts).
import type { UnitClass } from '../../shared/battle';

export const STAR_D = 'M16 4l3.5 7.5 8 .9-6 5.5 1.7 8-7.2-4.2-7.2 4.2 1.7-8-6-5.5 8-.9z';
export const HORSE_D = 'M9.4 27L11.6 13.8L17.1 5L20.4 8.3L27 14.9L23.7 17.6L18.8 14.4L19.9 27M5 27H27';
/**
 * The captain's emblem, an original drawing for the battle log (#44): a spread eagle seen from the
 * front like a rank insignia, wings raised with stepped feather tips, head turned to one side, a
 * fanned tail. Filled; draw it with a dark outline so it reads on any background.
 */
export const EAGLE_D = 'M13.4 11.6L2 4.6L3.4 8.4L1.4 9.4L4.4 12.2L3 14.2L6.6 15.2L6 17.6L10.2 17L13 18.4Z'
  + 'M18.6 11.6L30 4.6L28.6 8.4L30.6 9.4L27.6 12.2L29 14.2L25.4 15.2L26 17.6L21.8 17L19 18.4Z'
  + 'M16 9C18.4 9 19.4 12.4 19 16C18.7 19 17.6 21 16 21C14.4 21 13.3 19 13 16C12.6 12.4 13.6 9 16 9Z'
  + 'M13.2 6.4C13.2 4.6 14.6 3.4 16.2 3.4C17.6 3.4 18.6 4.4 18.9 5.4L21 6.4L18.6 7.4C18.1 8.6 17.2 9.4 16 9.4C14.4 9.4 13.2 8.2 13.2 6.4Z'
  + 'M14.2 20.4H17.8L20.4 27L18.2 25.8L16 28.4L13.8 25.8L11.6 27Z';

export const ICONS: Readonly<Record<UnitClass, string>> = {
  inf: '<svg viewBox="0 0 32 32"><path d="M7 7l18 18M25 7L7 25M9 19l4 4M23 19l-4 4"/></svg>',
  archer: '<svg viewBox="0 0 32 32"><path d="M11 5a14 14 0 0 1 0 22M11 5v22M8 16h19M23 12l4 4-4 4"/></svg>',
  skirm: '<svg viewBox="0 0 32 32"><path d="M6 25L24 7M11 28L28 11M24 7l3-3M28 11l2-3"/></svg>',
  cav: `<svg viewBox="0 0 32 32"><path d="${HORSE_D}" stroke-linejoin="round"/></svg>`,
  cap: `<svg viewBox="0 0 32 32"><path d="${STAR_D}"/></svg>`,
};
