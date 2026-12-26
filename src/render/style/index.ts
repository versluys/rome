// Public surface of the art style module. Owned by the Art agent.
// Render imports from here only.
//
// Switching styles: add ?style=flat, ?style=painted or ?style=miniature to the page URL.
// DEFAULT_STYLE is what players get without the parameter; it stays 'sandbox' until Eric picks.
import { STYLES, STYLE_IDS } from './styles';
import type { StyleId, StyleOption } from './types';

export const DEFAULT_STYLE: StyleId = 'sandbox';

/** The style chosen by the ?style= URL parameter, or the default. Safe to call outside a browser. */
export function activeStyle(search: string = typeof location === 'undefined' ? '' : location.search): StyleOption {
  const id = new URLSearchParams(search).get('style');
  return id && (STYLE_IDS as string[]).includes(id) ? STYLES[id as StyleId] : STYLES[DEFAULT_STYLE];
}

export { STYLES, STYLE_IDS };
export { buildSoldierMesh, soldierMaterial } from './build';
export type { SoldierMeshOptions } from './build';
export { groundColor, applySceneStyle, color3 } from './scene';
export { drawBanner, drawUnitIcon } from './banner';
export type { BannerState } from './banner';
export { drawEliteSign, ELITE_ICON, ELITE_WORDS } from './elite-sign';
export { checkStyle, simulate, deltaE, CVD_MATRIX } from './colorblind';
export type * from './types';
