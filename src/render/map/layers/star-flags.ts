// The small flag with a star over a capital or town with a general inside (#341). Eric: "When a general is in garrison,
// the town should have a small star flag on it. When multiple generals are there, the flags stack." One pole, and one
// cloth on it for each general. The star is the general's on the unit cards and the minimap.
// It stands on the place itself and not in its name: a town has no name on the map until he is near, and the name of a
// capital goes when there is no room for it. A flag is never left out. It only steps aside.
import { STAR_D } from '../../hud/icons';

/** A cloth, the room from one to the next, and the pole under the last, CSS px. */
interface Cut { readonly w: number; readonly h: number; readonly gap: number; readonly foot: number }
const DESK: Cut = { w: 23, h: 17, gap: 1, foot: 7 }, PHONE: Cut = { w: 18, h: 14, gap: 1, foot: 5 };
/** The pole stands this far in from the left edge. */
const POLE = 2;

export interface FlagSize { readonly w: number; readonly h: number }
/** The cloths alone. The pole goes on under them. */
export const flagSize = (n: number, small: boolean): FlagSize => { const c = small ? PHONE : DESK; return { w: c.w + POLE + 1, h: n * (c.h + c.gap) + 1 }; };
/** The length of the pole under the last cloth, at least. */
export const footOf = (small: boolean): number => (small ? PHONE : DESK).foot;

export function flagSvg(n: number, color: string, small: boolean): string {
  const c = small ? PHONE : DESK, { w, h } = flagSize(n, small), k = (c.h - 2) / 25;
  const cloths = Array.from({ length: n }, (_, i) => {
    const y = 1 + i * (c.h + c.gap), r = POLE + c.w, b = y + c.h - 1;
    return `<path d="M${POLE} ${y}H${r - 0.5}L${r - 3.5} ${(y + b) / 2}L${r - 0.5} ${b}H${POLE}Z" fill="${color}" stroke="#1d120a" stroke-width="1.4" stroke-linejoin="round"/>`
      + `<path d="${STAR_D}" transform="translate(${POLE + (c.w - 3) / 2} ${(y + b) / 2 + 0.3}) scale(${k}) translate(-16 -16)" fill="#fff7e2" stroke="#1d120a" stroke-width="${(1.7 / k).toFixed(2)}" paint-order="stroke" stroke-linejoin="round"/>`;
  }).join('');
  return `<i></i><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${cloths}</svg>`;
}

export type Edges = readonly [left: number, top: number, right: number, bottom: number];
/** How much two boxes cover of each other, px². */
const shared = (a: Edges, b: Edges): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** Covering one px² of something else is as bad as standing this much of a px farther from the middle of the town. And it stays where it is until another place is this many px better, so that it does not hop to and fro while he zooms. */
const COVERS = 1, STAYS = 7;
/** Where the flag is: px to the side of the middle, and how much longer the pole is. */
export interface FlagSpot { readonly box: Edges; readonly foot: number; readonly dx: number; readonly up: number }
/**
 * Where the cloths fly. The pole stands in the town at `x`, `y`, or as near to that as there is room for the cloths: a
 * little to the side, and on a longer pole when there is something in the way. It never goes farther than that, or nobody
 * could tell whose flag it is: then it stands where it covers least. `reach`: half the width of the town as drawn, px.
 * The pole goes from the top of the box down to `foot`.
 */
export function flagSpot(x: number, y: number, size: FlagSize, pole: number, reach: number, taken: readonly Edges[], was?: Pick<FlagSpot, 'dx' | 'up'>): FlagSpot {
  const most = Math.max(reach * 0.8, size.w * 1.4), step = 4, near = taken.filter(t => t[2] > x - most - size.w && t[0] < x + most + size.w);
  let best: FlagSpot | null = null, least = Infinity;
  const look = (dx: number, up: number, less = 0): void => {
    const far = Math.abs(dx) + up * 0.8 - less;
    if (far >= least) return;
    const l = x - POLE + dx, b = y - pole - up, box: Edges = [l, b - size.h, l + size.w, b], bad = far + COVERS * near.reduce((n, t) => n + shared(box, t), 0);
    if (bad < least) { least = bad; best = { box, foot: y, dx, up }; }
  };
  if (was && Math.abs(was.dx) <= most) look(was.dx, was.up, STAYS);
  for (let up = 0; up <= 36; up += 6) for (let dx = 0; dx <= most; dx += step) { look(dx, up); if (dx) look(-dx, up); }
  return best!;
}
