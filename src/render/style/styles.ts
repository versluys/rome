// The style options for Eric to choose from. Owned by the Art agent.
// Each option is pure data. build.ts turns it into meshes and materials, scene.ts into terrain
// colors and lights. Render picks one with activeStyle() from index.ts.
import { FLAT, MINIATURE, PAINTED, SANDBOX } from './palettes';
import type { StyleId, StyleOption } from './types';

const SANDBOX_STYLE: StyleOption = {
  id: 'sandbox', label: 'Sandbox (current)',
  blurb: 'The look before this PR, kept as the baseline and the default until Eric picks.',
  silhouettes: 'sandbox', factions: SANDBOX, figureScale: 1,
  material: { diffuse: 1, emissive: 0, specular: 0.08, specularPower: 64 },
  outline: { width: 0, color: [0, 0, 0] }, flatShaded: false, sphereSegments: 5,
  footShade: 0, topLight: 0, jitter: 0, bases: false,
  terrain: {
    base: [0.33, 0.46, 0.2], variation: [0.07, 0.09, 0.03], dry: [0.2, 0.07, 0.03], heightTint: [0.004, 0.006, 0],
    trunk: [0.35, 0.24, 0.14], leaf: [0.16, 0.33, 0.15], leafTop: [0.2, 0.38, 0.17],
    sky: [0.67, 0.77, 0.87], fogDensity: 0.0017,
  },
  lighting: { hemi: 0.72, hemiGround: [0.38, 0.35, 0.3], sun: 0.8, sunColor: [1, 1, 1] },
  deadTint: [0.62, 0.58, 0.55],
};

/** A: flat colors, strong outlines. Reads like a board game or a clean cartoon. Cheapest to draw. */
const FLAT_STYLE: StyleOption = {
  id: 'flat', label: 'A. Bold flat',
  blurb: 'Flat faction colors, dark outlines, larger-than-life figures, quiet meadow. Lighting barely matters, so units read the same in any light and on any phone screen.',
  silhouettes: 'heroic', factions: FLAT, figureScale: 1.3,
  material: { diffuse: 0.42, emissive: 0.64, specular: 0, specularPower: 16 },
  outline: { width: 0.065, color: [0.06, 0.05, 0.05] }, flatShaded: false, sphereSegments: 3,
  footShade: 0.08, topLight: 0, jitter: 0, bases: false,
  terrain: {
    base: [0.34, 0.46, 0.23], variation: [0.03, 0.035, 0.015], dry: [0.12, 0.07, 0.02], heightTint: [0.003, 0.004, 0.001],
    trunk: [0.32, 0.23, 0.15], leaf: [0.2, 0.36, 0.25], leafTop: [0.25, 0.42, 0.28],
    sky: [0.74, 0.83, 0.9], fogDensity: 0.0012,
  },
  lighting: { hemi: 0.85, hemiGround: [0.55, 0.55, 0.5], sun: 0.45, sunColor: [1, 1, 1] },
  deadTint: [0.6, 0.58, 0.56],
};

/** B: painted low-poly. Faceted, warm sun, earthy colors, darker feet. The most "painterly". */
const PAINTED_STYLE: StyleOption = {
  id: 'painted', label: 'B. Painted low-poly',
  blurb: 'Faceted shapes under a warm sun, earthy gouache colors, each part a slightly different shade, darker toward the feet. No outlines. Moodier, closer to a painting.',
  silhouettes: 'heroic', factions: PAINTED, figureScale: 1.2,
  material: { diffuse: 1.0, emissive: 0.06, specular: 0.03, specularPower: 24 },
  outline: { width: 0, color: [0, 0, 0] }, flatShaded: true, sphereSegments: 2,
  footShade: 0.32, topLight: 0, jitter: 0.07, bases: false,
  terrain: {
    base: [0.34, 0.4, 0.2], variation: [0.12, 0.1, 0.03], dry: [0.3, 0.17, 0.05], heightTint: [0.004, 0.003, 0],
    trunk: [0.36, 0.25, 0.15], leaf: [0.26, 0.33, 0.15], leafTop: [0.38, 0.42, 0.18],
    sky: [0.88, 0.83, 0.74], fogDensity: 0.0026,
  },
  lighting: { hemi: 0.42, hemiGround: [0.45, 0.32, 0.22], sun: 1.25, sunColor: [1, 0.9, 0.74] },
  deadTint: [0.58, 0.54, 0.5],
};

/** C: tabletop miniatures. A painted army on a gaming table under a lamp. Every man stands on a base in the faction color, so a unit reads as a colored tray. */
const MINI_STYLE: StyleOption = {
  id: 'miniature', label: 'C. Tabletop miniatures',
  blurb: 'Glossy enamel figures on bases painted in the faction color, set on a flocked gaming table that fades into a dark room under a warm lamp. Every unit reads as a colored tray even when the men are a few pixels tall. Base shape marks the type: square infantry, round archers, small round skirmishers, long cavalry.',
  silhouettes: 'heroic', factions: MINIATURE, figureScale: 1.3,
  material: { diffuse: 0.85, emissive: 0.26, specular: 0.55, specularPower: 18 },
  outline: { width: 0.022, color: [0.08, 0.07, 0.06] }, flatShaded: false, sphereSegments: 3,
  footShade: 0, topLight: 0.3, jitter: 0, bases: true,
  terrain: {
    base: [0.36, 0.42, 0.2], variation: [0.05, 0.05, 0.02], dry: [0.26, 0.18, 0.07], heightTint: [0.003, 0.004, 0],
    trunk: [0.4, 0.28, 0.17], leaf: [0.2, 0.36, 0.17], leafTop: [0.27, 0.45, 0.2],
    sky: [0.14, 0.12, 0.11], fogDensity: 0.0022,
  },
  lighting: { hemi: 0.55, hemiGround: [0.3, 0.27, 0.22], sun: 1.05, sunColor: [1, 0.94, 0.84] },
  deadTint: [0.6, 0.56, 0.52],
};

export const STYLES: Readonly<Record<StyleId, StyleOption>> = {
  sandbox: SANDBOX_STYLE, flat: FLAT_STYLE, painted: PAINTED_STYLE, miniature: MINI_STYLE,
};
export const STYLE_IDS = Object.keys(STYLES) as StyleId[];
