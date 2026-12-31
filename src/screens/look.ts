// The colors the screens use. The first five are Eric's, from docs/screens/design-guide.md. The rest are
// mixes of those five (the mix is beside each), proposed at the end of that guide until he picks.
import { colorsOf } from '../render/style/palettes';
import { FACTION_NAMES, type SideId } from '../shared/campaign';

export const GUIDE = { coin: '#1A120C', dusk: '#594D78', ember: '#EE6A2C', gold: '#E0A93A', light: '#FFD373' } as const;
export const LOOK = {
  ...GUIDE,
  /** Dusk 28% over the coin field: panels, dialogs. */ panel: '#2C232A',
  /** Dusk 45% over the coin field: a button or row under the pointer, or picked. */ raised: '#362D3D',
  /** Last light 22% over white: body text. */ text: '#FFF5E0',
  /** Dusk 35% over body text: second lines, disabled buttons. */ quiet: '#C5BABC',
} as const;

/** Sets the colors as CSS variables for screens.css. */
export function dress(root: HTMLElement): void {
  for (const [k, v] of Object.entries(LOOK)) root.style.setProperty(`--${k}`, v);
  for (const f of Object.keys(FACTION_NAMES) as SideId[]) {
    root.style.setProperty(`--${f}-lead`, colorsOf(f).lead);
    root.style.setProperty(`--${f}-trim`, colorsOf(f).trim);
  }
}
