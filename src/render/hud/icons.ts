// Icon outlines in a 32 x 32 box, shared by the unit cards (SVG) and the minimap (Path2D).
// The general is a five-pointed star. Line cavalry is a horse head in profile over a ground bar,
// the same shape as Art's banner icon (drawUnitIcon in src/render/style/banner.ts).
import type { UnitClass } from '../../shared/battle';

export const STAR_D = 'M16 4l3.5 7.5 8 .9-6 5.5 1.7 8-7.2-4.2-7.2 4.2 1.7-8-6-5.5 8-.9z';
export const HORSE_D = 'M9.4 27L11.6 13.8L17.1 5L20.4 8.3L27 14.9L23.7 17.6L18.8 14.4L19.9 27M5 27H27';

export const ICONS: Readonly<Record<UnitClass, string>> = {
  inf: '<svg viewBox="0 0 32 32"><path d="M7 7l18 18M25 7L7 25M9 19l4 4M23 19l-4 4"/></svg>',
  archer: '<svg viewBox="0 0 32 32"><path d="M11 5a14 14 0 0 1 0 22M11 5v22M8 16h19M23 12l4 4-4 4"/></svg>',
  skirm: '<svg viewBox="0 0 32 32"><path d="M6 25L24 7M11 28L28 11M24 7l3-3M28 11l2-3"/></svg>',
  cav: `<svg viewBox="0 0 32 32"><path d="${HORSE_D}" stroke-linejoin="round"/></svg>`,
  cap: `<svg viewBox="0 0 32 32"><path d="${STAR_D}"/></svg>`,
};
