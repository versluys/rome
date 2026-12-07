// Icon outlines in a 32 x 32 box, shared by the unit cards (SVG) and the minimap (Path2D).
// The general is a five-pointed star. Line cavalry is a horse head in profile over a ground bar,
// the same shape as Art's banner icon (drawUnitIcon in src/render/style/banner.ts).
import type { UnitClass } from '../../shared/battle';

export const STAR_D = 'M16 4l3.5 7.5 8 .9-6 5.5 1.7 8-7.2-4.2-7.2 4.2 1.7-8-6-5.5 8-.9z';
export const HORSE_D = 'M9.4 27L11.6 13.8L17.1 5L20.4 8.3L27 14.9L23.7 17.6L18.8 14.4L19.9 27M5 27H27';
/**
 * The captain's emblem, an original drawing for the battle log (#44): a spread eagle seen from the
 * front like a rank insignia, wings raised with stepped feather tips, head turned to one side, a
 * fanned tail. Filled; draw it with a dark outline so it reads on any background. Every part winds
 * clockwise so the overlaps stay filled under the default fill rule.
 */
export const EAGLE_D = 'M13.4 16L8 17.8L8.2 15.8L4.2 15.8L5.8 13.8L2 12.2L4.4 10.8L1.2 7.8L3.8 7L1.8 2.6C6 5.6 11 8.6 14 10.4Z'
  + 'M18 10.4C21 8.6 26 5.6 30.2 2.6L28.2 7L30.8 7.8L27.6 10.8L30 12.2L26.2 13.8L27.8 15.8L23.8 15.8L24 17.8L18.6 16Z'
  + 'M16 7.6C18.4 7.8 19.6 10.6 19.2 14.6C18.9 17.8 17.6 20.4 16 20.4C14.4 20.4 13.1 17.8 12.8 14.6C12.4 10.6 13.6 7.8 16 7.6Z'
  + 'M14.2 5.6C14.2 4.2 15.1 3.2 16.3 3.2C17.3 3.2 18 3.8 18.3 4.6L20.8 5.4L19.4 6.2L19.6 7.4L18 6.8C17.6 7.6 16.9 8 16.2 8C15 8 14.2 7 14.2 5.6Z'
  + 'M14.4 19.6H17.6L20.2 25.4L18.2 24.6L17.4 27.2L16 25.4L14.6 27.2L13.8 24.6L11.8 25.4Z';

export const ICONS: Readonly<Record<UnitClass, string>> = {
  inf: '<svg viewBox="0 0 32 32"><path d="M7 7l18 18M25 7L7 25M9 19l4 4M23 19l-4 4"/></svg>',
  archer: '<svg viewBox="0 0 32 32"><path d="M11 5a14 14 0 0 1 0 22M11 5v22M8 16h19M23 12l4 4-4 4"/></svg>',
  skirm: '<svg viewBox="0 0 32 32"><path d="M6 25L24 7M11 28L28 11M24 7l3-3M28 11l2-3"/></svg>',
  cav: `<svg viewBox="0 0 32 32"><path d="${HORSE_D}" stroke-linejoin="round"/></svg>`,
  cap: `<svg viewBox="0 0 32 32"><path d="${STAR_D}"/></svg>`,
};
