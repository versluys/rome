// Shared types for the art style module. Owned by the Art agent.
// Nothing here imports Babylon, so palettes and silhouettes can be read by tests and tools in Node.

/** Linear 0..1 RGB as used by Babylon vertex colors (treated as sRGB values by StandardMaterial). */
export type Rgb = readonly [number, number, number];

/**
 * Color roles. Silhouettes name a role, never a color, so one silhouette serves every faction
 * and every style.
 */
export type Role =
  | 'primary'      // the faction signal color: tunics, shield fields, saddle cloths
  | 'primaryDark'  // cloaks and shaded cloth in the faction color
  | 'secondary'    // light cloth: shield bands and rims, crests, archer caps
  | 'accent'       // small painted details: shield bosses, plumes
  | 'legs'         // trousers, greaves, leg wraps
  | 'skin' | 'hair' | 'metal' | 'bronze' | 'wood' | 'leather'
  | 'horse' | 'horseDark'
  | 'pony'         // hill pony coat (Clan Riders): dun, lighter than the bay horses of every other mounted unit
  | 'base'         // tabletop base top (miniature style)
  | 'baseRim';     // tabletop base edge

/** The four factions of the campaign map. Only Valley and Cascadia field armies so far (#104). */
export type FactionId = 'valley' | 'cascadia' | 'southland' | 'basin';

export interface FactionPalette {
  readonly name: string;
  readonly roles: Readonly<Record<Role, Rgb>>;
  /** Banner field, ink (emblem and unit icon), trim (border and foot band) and outline, as CSS colors. */
  readonly banner: { readonly field: string; readonly ink: string; readonly trim: string; readonly edge: string; readonly shape: 'plain' | 'square' | 'swallowtail' };
  /** HUD colors for this faction: bars, card headers, minimap dots. */
  readonly ui: { readonly main: string; readonly light: string; readonly dot: string };
}

/** One primitive in a soldier silhouette. Sizes and positions are metres at figure scale 1, facing +z. */
export type Part =
  | { readonly k: 'box'; readonly s: readonly [number, number, number]; readonly p: readonly [number, number, number]; readonly r?: readonly [number, number, number]; readonly c: Role; readonly o?: boolean }
  | { readonly k: 'sph'; readonly d: number; readonly p: readonly [number, number, number]; readonly c: Role; readonly o?: boolean }
  | { readonly k: 'cyl'; readonly h: number; readonly dt: number; readonly db: number; readonly p: readonly [number, number, number]; readonly r?: readonly [number, number, number]; readonly c: Role; readonly t?: number; readonly o?: boolean };
// `o: true` marks a part that gets an outline hull in styles that draw outlines.
// Keep outlines on the big shapes (body, head, shield, horse) and off thin ones (spears, bows).

export type Pose = 'stand' | 'testudo';
export type Side = 0 | 1;

export interface TerrainStyle {
  /** Ground color = base + variation * noise + dry * dryness + height * heightTint (metres). */
  readonly base: Rgb; readonly variation: Rgb; readonly dry: Rgb; readonly heightTint: Rgb;
  readonly trunk: Rgb; readonly leaf: Rgb; readonly leafTop: Rgb;
  readonly sky: Rgb; readonly fogDensity: number;
}

export interface LightingStyle {
  readonly hemi: number; readonly hemiGround: Rgb; readonly sun: number; readonly sunColor: Rgb;
}

export interface StyleOption {
  readonly id: StyleId;
  readonly label: string;
  readonly blurb: string;
  readonly silhouettes: 'sandbox' | 'heroic';
  readonly factions: readonly [FactionPalette, FactionPalette];
  /** Uniform scale baked into soldier meshes. Bigger than life reads better at battle distance. */
  readonly figureScale: number;
  /** Soldier material. Babylon multiplies (light * diffuse + emissive) by the vertex color. */
  readonly material: { readonly diffuse: number; readonly emissive: number; readonly specular: number; readonly specularPower: number };
  /** Inverted-hull outline: width in metres (0 = none) and color. */
  readonly outline: { readonly width: number; readonly color: Rgb };
  readonly flatShaded: boolean;
  readonly sphereSegments: number;
  /** Vertex color shaping: darker toward the feet (0 = off, 0.3 = feet at 70%). */
  readonly footShade: number;
  /** Brighten up-facing surfaces, like a dry-brushed miniature (0 = off). */
  readonly topLight: number;
  /** Random per-part brightness jitter, for a hand-painted look (0 = off). */
  readonly jitter: number;
  /** Tabletop bases under each figure. */
  readonly bases: boolean;
  readonly terrain: TerrainStyle;
  readonly lighting: LightingStyle;
  /** Corpse tint multiplied into the vertex colors by Render's dead material. */
  readonly deadTint: Rgb;
}

export type StyleId = 'sandbox' | 'flat' | 'painted' | 'miniature';
