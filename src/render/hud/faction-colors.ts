// Side colors for everything Render draws outside the soldier meshes: banners, minimap, HUD and
// overlays. Every value comes from Art's palettes in src/render/style/ (#126); nothing here picks a
// faction color of its own. What this file adds is derived, not chosen: the text color that stays
// readable on a faction color (dark on the Clans' gold, white on the Republic's blue), a deeper shade
// for gradients, and pale tints for routing dots and quiet log lines.
import type { Side } from '../../shared/battle';
import { battlePage } from '../page';
import { STYLES } from '../style';
import { peopleOf, type SideId } from '../../shared/campaign';
import type { FactionId, FactionPalette } from '../style';
import { ARMY_FACTION, dyeOf, paletteOf, ROUT } from '../style/palettes';

/** The look the battle draws in. The ?style= switch is issue #20; until then it is always the sandbox. */
export const BATTLE_STYLE = STYLES.sandbox;

/** Dark text for light faction colors: the warm near-black of the HUD stone, darker. */
const DARK_TEXT = '#1a1608';
const LIGHT_TEXT = '#ffffff';
/** What the strength bars run on (.track in page/battle.css). */
const BAR_TRACK = '#111111';
/** Selected units on the minimap and full map. White, because the Clans' dots are already gold. */
export const MAP_SELECTED = '#ffffff';

type Rgb8 = readonly [number, number, number];
const parse = (h: string): Rgb8 => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const fmt = (c: Rgb8): string => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** Mix color a toward color b by t (0 keeps a, 1 gives b). */
export const mix = (a: string, b: string, t: number): string => { const x = parse(a), y = parse(b); return fmt([0, 1, 2].map(i => x[i]! + (y[i]! - x[i]!) * t) as unknown as Rgb8); };
/** WCAG relative luminance of a #rrggbb color. */
export function luminance(h: string): number {
  const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = parse(h);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/** WCAG contrast ratio between two #rrggbb colors, 1 to 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/** White or dark text, whichever reads better on this background. */
export const textOn = (bg: string): string => contrast(bg, LIGHT_TEXT) >= contrast(bg, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;

export interface SideColors {
  readonly faction: FactionId;
  /** Which shapes the box soldiers take: 0 the Republic's, 1 the Clans'. The baked figures go by the faction. */
  readonly kit: Side;
  readonly palette: FactionPalette;
  /** What the baked figures' cloth is dyed in, or null (palettes.ts). */
  readonly dye: string | null;
  /** Bars, card icon tiles, command lines in the log. */
  readonly main: string;
  /** The far end of gradients that start at main. Shallower under dark text, so the text keeps its contrast. */
  readonly deep: string;
  /** Text on main and deep. */
  readonly on: string;
  readonly onShadow: string;
  /** Faction color for text and borders on the dark HUD stone. */
  readonly light: string;
  /** Paler still: the player's own order lines in the log. */
  readonly pale: string;
  /** Minimap soldier dots. */
  readonly dot: string;
  /** Minimap dots of routing soldiers. */
  readonly rout: string;
}

/** The box soldiers (soldiers/meshes.ts), drawn when the figures do not load, know only two peoples. */
const KIT: Readonly<Record<FactionId, Side>> = { valley: 0, basin: 0, cascadia: 1, southland: 1 };

function sideColors(side: SideId): SideColors {
  const faction = peopleOf(side), palette = paletteOf(side, BATTLE_STYLE.id), { main, light, dot } = palette.ui, on = textOn(main), dark = on === DARK_TEXT;
  return {
    faction, kit: KIT[faction], palette, dye: dyeOf(side), main, light, dot, on,
    deep: mix(main, '#000000', dark ? 0.12 : 0.42),
    onShadow: dark ? 'none' : '0 1px 2px rgba(0,0,0,.7)',
    pale: mix(light, '#ffffff', 0.5),
    rout: mix(dot, ROUT.cloth, 0.7),
  };
}

/** The two sides of the battle on the field, by the sim's side number. dressSides() changes them before a battle is drawn. */
export const SIDE: [SideColors, SideColors] = [sideColors(ARMY_FACTION[0]), sideColors(ARMY_FACTION[1])];
export function dressSides(sides: readonly [SideId, SideId]): void { SIDE[0] = sideColors(sides[0]); SIDE[1] = sideColors(sides[1]); }

/**
 * Publish the side colors as CSS variables for the battle page and the battle log: --s0, --s0-deep,
 * --s0-on, --s0-on-shadow, --s0-light, --s0-pale, --s0-dot, and --s0-rgb (r,g,b for rgba()); same for s1.
 * On the page s0 is always the player and s1 the enemy, whichever side of the sim he has (`me`).
 */
export function applySideCss(me: Side, root: HTMLElement = battlePage().root): void {
  (me === 0 ? [SIDE[0], SIDE[1]] : [SIDE[1], SIDE[0]]).forEach((c, i) => {
    const v = (k: string, val: string) => root.style.setProperty(`--s${i}${k}`, val);
    // Tallas's black does not show on the dark track of the strength bars, so its bar takes the light and trim colors.
    v('-bar', contrast(c.main, BAR_TRACK) < 1.5 ? `linear-gradient(180deg,${c.light},${c.palette.banner.trim})` : `linear-gradient(180deg,${c.dot},${c.main})`);
    v('', c.main); v('-deep', c.deep); v('-on', c.on); v('-on-shadow', c.onShadow); v('-light', c.light); v('-pale', c.pale); v('-dot', c.dot);
    v('-rgb', parse(c.main).join(',')); v('-deep-rgb', parse(c.deep).join(','));
  });
}
