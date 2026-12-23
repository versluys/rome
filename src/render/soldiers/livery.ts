// Puts a baked figure in another faction's colors (#253). The figures were painted in river blue with red
// (the Republic's kit) or gold with fir green (the Clans'), and those colors are in the mesh, one for each
// point. This finds them by hue and swaps them for the lead and trim colors Eric picked for each faction
// on Dec 12 (#113), keeping the shade. Skin, leather, wood, horses and metal stay as they are.
// A stand-in: when Art draws Talassa's and Almadena's own figures, this goes.
import type { Side } from '../../shared/battle';
import type { FactionId, Rgb } from '../style';
import { FACTION_COLORS, hex } from '../style/palettes';

/** The factions the two kits were painted for. */
const PAINTED: readonly [FactionId, FactionId] = ['valley', 'cascadia'];
/** Polished metal has more gloss than this (the alpha of a point), cloth and shields less. */
const METAL = 0.4;

/** What a painted color is: the faction's lead color, its trim, or neither. */
export function part(kit: Side, r: number, g: number, b: number): 'lead' | 'trim' | null {
  if (kit === 0) return b > r * 1.3 && b > g * 1.15 ? 'lead' : r > g * 2.3 && r > b * 2 ? 'trim' : null;
  // Gold is yellower and stronger than skin, leather or hair.
  return g > r * 1.2 && g > b * 1.08 ? 'trim' : r > 0.35 && g > r * 0.62 && g < r * 0.86 && b < r * 0.36 ? 'lead' : null;
}

const luma = (c: Rgb): number => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

/** The colors of a mesh (red, green, blue and gloss for each point) in the colors of `faction`. The same array when nothing changes. */
export function inColors(col: Float32Array, kit: Side, faction: FactionId): Float32Array {
  if (PAINTED[kit] === faction) return col;
  const from = FACTION_COLORS[PAINTED[kit]], to = FACTION_COLORS[faction], out = Float32Array.from(col);
  const lead = hex(to.lead), trim = hex(to.trim), l0 = luma(hex(from.lead)), t0 = luma(hex(from.trim));
  for (let i = 0; i < col.length; i += 4) {
    if (col[i + 3]! > METAL) continue;
    const r = col[i]!, g = col[i + 1]!, b = col[i + 2]!, p = part(kit, r, g, b);
    if (!p) continue;
    const c = p === 'lead' ? lead : trim, k = Math.min(1.35, luma([r, g, b]) / (p === 'lead' ? l0 : t0));
    for (let j = 0; j < 3; j++) out[i + j] = Math.min(1, c[j]! * k);
  }
  return out;
}
