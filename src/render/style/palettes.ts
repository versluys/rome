// Faction palettes. Owned by the Art agent.
//
// Eric picked option A, the "lightness ladder", on #113 (Dec 12, built in #121). Each of the four
// factions owns a step of lightness against the grass, so armies stay apart for color-blind players:
// under deuteranopia and protanopia (red-green color blindness) red and green both collapse toward the
// olive of the grass, and only lightness and the blue-to-yellow axis are left.
//
//   Basin (horse)      obsidian black, turquoise trim   darkest
//   Valley (eagle)     river blue, red trim             dark, and the only blue
//   (the grass)                                         middle
//   Cascadia (orca)    bright gold, fir green trim      bright
//   Southland (sun)    linen white, sun yellow trim     lightest
//
// Red and green live on trim (`accent` and the banner trim), where they are read against the lead
// color they sit on, not against the grass. In the sandbox the River Republic army fights in Valley
// colors and the Highland Clans army in Cascadia colors (#104). Southland and Basin are palettes
// only, ready for when their rosters exist.
//
// `palettes.test.ts` checks every lead color against the grass of every style and against each
// other, under normal vision, deuteranopia and protanopia. `npx tsx src/render/style/preview/report.ts`
// prints the full table.
import { peopleOf, type SideId } from '../../shared/campaign';
import type { FactionId, FactionPalette, Rgb, Role, StyleId } from './types';

export const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const toHex = (c: Rgb): string => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

type Roles = Record<Role, Rgb>;
type HexRoles = Record<Role, string>;
const roles = (r: HexRoles): Roles => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, hex(v)])) as Roles;

export const FACTION_IDS: readonly FactionId[] = ['valley', 'cascadia', 'southland', 'basin'];

/** Option A as Eric picked it (#113, #121): lead, trim, banner field and emblem ink of each faction. */
export const FACTION_COLORS: Readonly<Record<FactionId, { readonly name: string; readonly lead: string; readonly trim: string; readonly field: string; readonly ink: string }>> = {
  valley: { name: 'Valley', lead: '#2650c8', trim: '#c8202a', field: '#2650c8', ink: '#f6f3ea' },
  cascadia: { name: 'Cascadia', lead: '#ffc83c', trim: '#1e5a34', field: '#ffc83c', ink: '#14402a' },
  southland: { name: 'Southland', lead: '#f5f0dc', trim: '#f2c230', field: '#f5f0dc', ink: '#d9a20e' },
  basin: { name: 'Basin', lead: '#24242a', trim: '#2aa39a', field: '#24242a', ink: '#3fc2b6' },
};

type Colors = (typeof FACTION_COLORS)[FactionId];
/**
 * The banners of a divided Aquilar (#419). Tavian keeps the republic's blue. The other two stay on the lightness ladder, so that
 * color-blind players can tell them apart too: Livara lilac, very light, and Cassor oxblood, very dark. The council holds one city
 * and never marches, so its purple is only ever seen on a garrison.
 */
export const HEIR_COLORS: Readonly<Record<Exclude<SideId, FactionId>, Colors>> = {
  tavian: { ...FACTION_COLORS.valley, name: 'Tavian' },
  livara: { name: 'Livara', lead: '#e2b4fa', trim: '#5b2a86', field: '#e2b4fa', ink: '#43206a' },
  cassor: { name: 'Cassor', lead: '#6b1a06', trim: '#e0b050', field: '#6b1a06', ink: '#f3dfae' },
  council: { name: 'Council', lead: '#2a0a68', trim: '#f3ecd8', field: '#2a0a68', ink: '#f3ecd8' },
};
/** The colors of a side. */
export const colorsOf = (side: SideId): Colors => ({ ...FACTION_COLORS, ...HEIR_COLORS })[side];

/** The faction each sandbox army fights for: River Republic is the Valley's, Highland Clans Cascadia's (#104). */
export const ARMY_FACTION: readonly [FactionId, FactionId] = ['valley', 'cascadia'];
const ARMY_NAME: Readonly<Partial<Record<FactionId, string>>> = { valley: 'River Republic', cascadia: 'Highland Clans' };

// ---------- the faction identities ----------
// These are the "true" colors for the heroic silhouettes. Each style below adjusts them a little
// (flatter, earthier, glossier) but keeps the hue families, so a faction looks like itself in every style.
// primary: tunics, shield fields. primaryDark: cloaks. secondary: light cloth, shield rims, caps.
// accent: the trim color on bosses, plumes and the Torcbearer shield. base and baseRim: miniature bases.
const IDENTITY: Readonly<Record<FactionId, HexRoles>> = {
  valley: {
    primary: '#2650c8', primaryDark: '#1a347f', secondary: '#f2f2ee', accent: '#c8202a',
    legs: '#3c3a44', skin: '#d9a77f', hair: '#3b2a1e', metal: '#b9bcc4', bronze: '#c9973f',
    wood: '#6b4a2b', leather: '#5a3d26', horse: '#7a4a2a', horseDark: '#3e2616', pony: '#bc9c6c', base: '#1f3f9e', baseRim: '#0f1a40',
  },
  cascadia: {
    primary: '#ffc83c', primaryDark: '#b07818', secondary: '#f3e6c6', accent: '#1e5a34',
    legs: '#5b4029', skin: '#e2b48c', hair: '#8a3c18', metal: '#8f8b84', bronze: '#a87b3a',
    wood: '#6e4d2c', leather: '#6a4426', horse: '#5e3d24', horseDark: '#2a1c12', pony: '#c4a272', base: '#e8aa24', baseRim: '#14402a',
  },
  southland: {
    primary: '#f5f0dc', primaryDark: '#cfc5a6', secondary: '#f2c230', accent: '#d9a20e',
    legs: '#8a6a44', skin: '#c99064', hair: '#2e2018', metal: '#c4c2bc', bronze: '#c9973f',
    wood: '#7a5634', leather: '#7a5230', horse: '#8a5a30', horseDark: '#3e2616', pony: '#c8aa7c', base: '#ece6cf', baseRim: '#7a6234',
  },
  basin: {
    primary: '#24242a', primaryDark: '#141418', secondary: '#c9c6bb', accent: '#2aa39a',
    legs: '#4a4038', skin: '#c8946c', hair: '#1c1612', metal: '#9a9ca2', bronze: '#b08a4a',
    wood: '#5e4430', leather: '#4e3826', horse: '#6a4428', horseDark: '#2a1c12', pony: '#b89a6e', base: '#24242a', baseRim: '#2aa39a',
  },
};
// Horses are bay or dark for every faction: seen from behind, pale horses read as men in pale trousers.
// The one exception is the Clan Riders' dun hill pony (`pony`). The Clans are seen from the front at the
// default camera, where a light pony under a dark mane reads as "many small riders", and it keeps them
// apart from the chief's guard, whose horses are hidden under the faction cloth.

// ---------- the sandbox look ----------
// The sandbox figures paint shields in `primaryDark` and crests in `secondary`, and never use `accent`
// except on the v1 roster units (#33). Shields stay in the lead color's lane (a lighter or deeper shade),
// so an army keeps one color from the front; crests carry the trim.
const SANDBOX_COMMON = { skin: '#dbad85', metal: '#a8a8ad', bronze: '#c7994d', wood: '#66452a', leather: '#6b5338', hair: '#52331a', horseDark: '#2e2119', pony: '#c8aa7c' };
const SANDBOX_ROLES: Readonly<Record<FactionId, HexRoles>> = {
  valley: { ...SANDBOX_COMMON, primary: '#2650c8', primaryDark: '#3d6be0', secondary: '#c8202a', accent: '#c8202a', legs: '#5c452e', horse: '#734d2e', base: '#1f3f9e', baseRim: '#0f1a40' },
  cascadia: { ...SANDBOX_COMMON, primary: '#ffc83c', primaryDark: '#f2b634', secondary: '#1e5a34', accent: '#1e5a34', legs: '#664d2b', horse: '#4d3626', base: '#e8aa24', baseRim: '#14402a' },
  southland: { ...SANDBOX_COMMON, primary: '#f5f0dc', primaryDark: '#d8cfb0', secondary: '#f2c230', accent: '#d9a20e', legs: '#7a5c3a', horse: '#734d2e', base: '#ece6cf', baseRim: '#7a6234' },
  basin: { ...SANDBOX_COMMON, primary: '#24242a', primaryDark: '#3a3a44', secondary: '#2aa39a', accent: '#2aa39a', legs: '#4a4038', horse: '#4d3626', base: '#24242a', baseRim: '#2aa39a' },
};

// ---------- banners and HUD ----------
// Faction is told by banner shape as well as color, so it survives color blindness: the Valley's square
// cloth with a fringe, Cascadia's swallowtail. Southland and Basin borrow the pointed and swallowtail cuts
// until the larger banners (#72) give every faction its own shape.
type Banner = FactionPalette['banner'];
const BANNER: Readonly<Record<FactionId, Banner>> = {
  valley: { field: '#2650c8', ink: '#f6f3ea', trim: '#c8202a', edge: 'rgba(10,14,30,.85)', shape: 'square' },
  cascadia: { field: '#ffc83c', ink: '#14402a', trim: '#1e5a34', edge: 'rgba(30,24,8,.85)', shape: 'swallowtail' },
  southland: { field: '#f5f0dc', ink: '#d9a20e', trim: '#f2c230', edge: 'rgba(60,44,16,.85)', shape: 'plain' },
  basin: { field: '#24242a', ink: '#3fc2b6', trim: '#2aa39a', edge: 'rgba(200,200,190,.7)', shape: 'swallowtail' },
};
/**
 * A routing unit's banner, the same for every side: ash grey with near-black ink. It was pale linen, which is
 * almost Almadena's own cloth (Eric, Dec 23). tests in palettes.test.ts keep it apart from every faction's field.
 */
export const ROUT = { cloth: '#8a8a92', ink: '#1d1a17' } as const;
/** HUD colors: bars and card headers (main), text on dark (light), minimap dots (dot). */
const UI: Readonly<Record<FactionId, FactionPalette['ui']>> = {
  valley: { main: '#2650c8', light: '#a9c0ff', dot: '#4f7dff' },
  cascadia: { main: '#e0a820', light: '#ffe08a', dot: '#ffc83c' },
  southland: { main: '#c9c0a2', light: '#fffaf0', dot: '#f5f0dc' },
  basin: { main: '#24242a', light: '#7fd8cf', dot: '#18181c' },
};

/** Mix every role toward a target color by amount t, then scale by gain. Used to derive style variants. */
function shift(r: HexRoles, target: string, t: number, gain = 1, keep: readonly Role[] = []): Roles {
  const tg = hex(target), out = {} as Roles;
  for (const [k, v] of Object.entries(r) as [Role, string][]) {
    const c = hex(v);
    out[k] = keep.includes(k) ? c : [0, 1, 2].map(i => Math.min(1, (c[i]! * (1 - t) + tg[i]! * t) * gain)) as unknown as Rgb;
  }
  return out;
}
/** Push saturation up around the color's own luminance. */
function saturate(r: HexRoles, amt: number, keep: readonly Role[] = []): Roles {
  const out = {} as Roles;
  for (const [k, v] of Object.entries(r) as [Role, string][]) {
    const c = hex(v), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    out[k] = keep.includes(k) ? c : c.map(x => Math.max(0, Math.min(1, l + (x - l) * (1 + amt)))) as unknown as Rgb;
  }
  return out;
}
const NEUTRALS: readonly Role[] = ['skin', 'metal', 'secondary', 'horse', 'horseDark', 'pony'];
const PAINTED_TINT = '#7a6a50';

function palette(f: FactionId, style: StyleId): FactionPalette {
  const name = ARMY_NAME[f] ?? FACTION_COLORS[f].name, banner = BANNER[f], ui = UI[f], id = IDENTITY[f];
  switch (style) {
    case 'sandbox': return { name, roles: roles(SANDBOX_ROLES[f]), banner: { ...banner, shape: f === 'valley' || f === 'cascadia' ? 'plain' : banner.shape }, ui };
    // A, bold flat: the identities as they are, a touch more saturated.
    case 'flat': return { name, roles: saturate(id, 0.12, NEUTRALS), banner, ui };
    // B, painted low-poly: earthier and a little warm, like gouache. The banner field gets the same wash.
    case 'painted': {
      const r = shift(id, PAINTED_TINT, f === 'valley' ? 0.2 : 0.14, f === 'valley' ? 1.04 : 1.02);
      return { name, roles: r, banner: { ...banner, field: toHex(r.primary) }, ui };
    }
    // C, tabletop miniatures: bright enamel on bases painted in the faction color.
    case 'miniature': return { name, roles: saturate(id, 0.28, NEUTRALS), banner, ui };
  }
}

const STYLE_KEYS: readonly StyleId[] = ['sandbox', 'flat', 'painted', 'miniature'];

/** Every faction's palette in every style. Southland and Basin have no army yet. */
export const FACTION_PALETTES: Readonly<Record<FactionId, Readonly<Record<StyleId, FactionPalette>>>> = Object.fromEntries(
  FACTION_IDS.map(f => [f, Object.fromEntries(STYLE_KEYS.map(s => [s, palette(f, s)]))]),
) as Record<FactionId, Record<StyleId, FactionPalette>>;

/** Bars, text on dark and minimap dots of the sides that are no faction, as in UI above. */
const HEIR_UI: Readonly<Record<keyof typeof HEIR_COLORS, FactionPalette['ui']>> = {
  tavian: UI.valley,
  livara: { main: '#c08fe0', light: '#efd6ff', dot: '#e2b4fa' },
  cassor: { main: '#7d230c', light: '#f0b9a0', dot: '#a03a1c' },
  council: { main: '#2a0a68', light: '#cdbcf2', dot: '#4a22a0' },
};
/** What a side wears in a battle: the clothes of its people, in its own color. */
export function paletteOf(side: SideId, style: StyleId): FactionPalette {
  const p = FACTION_PALETTES[peopleOf(side)][style];
  if (!(side in HEIR_COLORS) || side === 'tavian') return p;
  const c = colorsOf(side), ui = HEIR_UI[side as keyof typeof HEIR_COLORS], lead = hex(c.lead), trim = hex(c.trim);
  return { name: c.name, roles: { ...p.roles, primary: lead, primaryDark: hex(ui.main), secondary: trim, accent: trim, base: lead, baseRim: trim }, banner: { ...p.banner, field: c.field, ink: c.ink, trim: c.trim }, ui };
}
/** The figures and ships are baked in the colors of their people (troops/). What their cloth is dyed in for this side, or null where it is right as it is. */
export const dyeOf = (side: SideId): string | null => (colorsOf(side).lead === FACTION_COLORS[peopleOf(side)].lead ? null : colorsOf(side).lead);
/** Blue cloth in another color, lights and folds kept. Everything that is not the republic's blue stays. Four numbers a vertex, 0 to 1. */
export function dyed(col: ArrayLike<number>, lead: string): Float32Array {
  const out = Float32Array.from(col), to = hex(lead), top = hex(FACTION_COLORS.valley.lead)[2];
  for (let i = 0; i + 3 < out.length; i += 4) {
    const r = out[i]!, g = out[i + 1]!, b = out[i + 2]!;
    if (b < 0.12 || b < 1.6 * r || b < 1.25 * g) continue;
    for (let j = 0; j < 3; j++) out[i + j] = Math.min(1, (to[j]! * b) / top);
  }
  return out;
}

const armies = (s: StyleId): readonly [FactionPalette, FactionPalette] => [FACTION_PALETTES[ARMY_FACTION[0]][s], FACTION_PALETTES[ARMY_FACTION[1]][s]];

/** The sandbox look: the sandbox figures in the faction colors. The default style until Eric picks one. */
export const SANDBOX = armies('sandbox');
/** A: flat colors with outlines. */
export const FLAT = armies('flat');
/** B: painted low-poly. */
export const PAINTED = armies('painted');
/** C: tabletop miniatures. */
export const MINIATURE = armies('miniature');
