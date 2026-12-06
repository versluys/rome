// Faction palettes. Owned by the Art agent.
//
// Why these colors: the sandbox used blue against red. Blue and red stay apart for color-blind
// players, but red does not stay apart from green grass. Under deuteranopia (the most common
// form, about 1 in 20 men) the sandbox red sits about 8 CIEDE2000 units from the grass, which
// is hard to see at all. The Highland Clans therefore move to saffron and bone with an oxblood
// accent: warm, tribal, and light enough to stand off the grass in every simulation.
// `colorblind.ts` checks every palette below against the grass; run
// `npx tsx src/render/style/preview/report.ts` for the table.
//
// River Republic: cobalt blue, white linen, bronze. Ordered, civic, river water.
// Highland Clans: saffron wool, bone shields, oxblood paint. Hill people, bright on the field.
import type { FactionPalette, Rgb, Role } from './types';

export const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const toHex = (c: Rgb): string => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

type Roles = Record<Role, Rgb>;
const roles = (r: Record<Role, string>): Roles => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, hex(v)])) as Roles;

// ---------- the sandbox look, kept as the baseline ----------
// The sandbox meshes never use `accent`. The Clans' sandbox accent is oxblood so the v1 roster units
// (#33), which share one silhouette across styles, keep their dark Torcbearer shields in this look.
const SANDBOX_COMMON = { skin: '#dbad85', metal: '#a8a8ad', bronze: '#c7994d', wood: '#66452a', leather: '#6b5338', hair: '#52331a', horseDark: '#2e2119', pony: '#c8aa7c', base: '#5a6b3a', baseRim: '#2a2a20' };
export const SANDBOX: readonly [FactionPalette, FactionPalette] = [
  { name: 'River Republic',
    roles: roles({ ...SANDBOX_COMMON, primary: '#294cbd', primaryDark: '#3d6be0', secondary: '#e0c25c', accent: '#e0c25c', legs: '#5c452e', horse: '#734d2e' }),
    banner: { field: '#2d58c8', ink: '#f6efdc', edge: 'rgba(20,16,10,.8)', shape: 'plain' },
    ui: { main: '#2d58c8', light: '#9db8ff', dot: '#4f7dff' } },
  { name: 'Highland Clans',
    roles: roles({ ...SANDBOX_COMMON, primary: '#b32b1f', primaryDark: '#94663a', secondary: '#eadbb3', accent: '#5e1a14', legs: '#664d2b', horse: '#4d3626' }),
    banner: { field: '#b52e22', ink: '#f6efdc', edge: 'rgba(20,16,10,.8)', shape: 'plain' },
    ui: { main: '#b52e22', light: '#ffaa9e', dot: '#ff4a35' } },
];

// ---------- the proposed faction identities ----------
// These are the "true" colors. Each style below adjusts them a little (flatter, earthier,
// glossier) but keeps the hue families, so a faction looks like itself in every style.
const RIVER = {
  primary: '#2650c8', primaryDark: '#1a347f', secondary: '#f2f2ee', accent: '#c9973f',
  legs: '#3c3a44', skin: '#d9a77f', hair: '#3b2a1e', metal: '#b9bcc4', bronze: '#c9973f',
  wood: '#6b4a2b', leather: '#5a3d26', horse: '#7a4a2a', horseDark: '#3e2616', pony: '#bc9c6c', base: '#1f3f9e', baseRim: '#0f1a40',
};
const CLANS = {
  primary: '#f0b030', primaryDark: '#a8661c', secondary: '#f3e6c6', accent: '#7c2420',
  legs: '#5b4029', skin: '#e2b48c', hair: '#8a3c18', metal: '#8f8b84', bronze: '#a87b3a',
  wood: '#6e4d2c', leather: '#6a4426', horse: '#5e3d24', horseDark: '#2a1c12', pony: '#c4a272', base: '#d9951f', baseRim: '#4a2a0c',
};
// Horses are bay or dark for both factions: seen from behind, pale horses read as men in pale trousers.
// The one exception is the Clan Riders' dun hill pony (`pony`). The Clans are seen from the front at the
// default camera, where a light pony under a dark mane reads as "many small riders", and it keeps them
// apart from the chief's guard, whose horses are hidden under saffron cloth.

const RIVER_BANNER = { field: '#2650c8', ink: '#f6f3ea', edge: 'rgba(10,14,30,.85)', shape: 'square' as const };
const CLANS_BANNER = { field: '#f0b030', ink: '#5a1712', edge: 'rgba(40,20,8,.85)', shape: 'swallowtail' as const };
const RIVER_UI = { main: '#2650c8', light: '#a9c0ff', dot: '#4f7dff' };
const CLANS_UI = { main: '#d9951f', light: '#ffd98a', dot: '#ffbf3a' };

/** Mix every role toward a target color by amount t, then scale by gain. Used to derive style variants. */
function shift(r: Record<Role, string>, target: string, t: number, gain = 1, keep: readonly Role[] = []): Roles {
  const tg = hex(target), out = {} as Roles;
  for (const [k, v] of Object.entries(r) as [Role, string][]) {
    const c = hex(v);
    out[k] = keep.includes(k) ? c : [0, 1, 2].map(i => Math.min(1, (c[i]! * (1 - t) + tg[i]! * t) * gain)) as unknown as Rgb;
  }
  return out;
}
/** Push saturation up around the color's own luminance. */
function saturate(r: Record<Role, string>, amt: number, keep: readonly Role[] = []): Roles {
  const out = {} as Roles;
  for (const [k, v] of Object.entries(r) as [Role, string][]) {
    const c = hex(v), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    out[k] = keep.includes(k) ? c : c.map(x => Math.max(0, Math.min(1, l + (x - l) * (1 + amt)))) as unknown as Rgb;
  }
  return out;
}
const NEUTRALS: readonly Role[] = ['skin', 'metal', 'secondary', 'horse', 'horseDark', 'pony'];

/** Flat colors with outlines: the identities as they are, a touch more saturated. */
export const FLAT: readonly [FactionPalette, FactionPalette] = [
  { name: 'River Republic', roles: saturate(RIVER, 0.12, NEUTRALS), banner: RIVER_BANNER, ui: RIVER_UI },
  { name: 'Highland Clans', roles: saturate(CLANS, 0.12, NEUTRALS), banner: CLANS_BANNER, ui: CLANS_UI },
];

/** Painted low-poly: earthier, a little warm, like gouache. */
export const PAINTED: readonly [FactionPalette, FactionPalette] = [
  { name: 'River Republic', roles: shift(RIVER, '#7a6a50', 0.2, 1.04), banner: { ...RIVER_BANNER, field: '#33549f' }, ui: RIVER_UI },
  { name: 'Highland Clans', roles: shift(CLANS, '#7a6a50', 0.14, 1.02), banner: { ...CLANS_BANNER, field: '#dca23a' }, ui: CLANS_UI },
];

/** Tabletop miniatures: bright enamel colors on faction-colored bases. */
export const MINIATURE: readonly [FactionPalette, FactionPalette] = [
  { name: 'River Republic', roles: saturate(RIVER, 0.3, NEUTRALS), banner: RIVER_BANNER, ui: RIVER_UI },
  { name: 'Highland Clans', roles: saturate(CLANS, 0.28, NEUTRALS), banner: CLANS_BANNER, ui: CLANS_UI },
];
