// The marks for better arms and armor on a unit (#359): a sword and a breastplate, the same two drawings as on the
// panels of a city (src/screens/building-icons.ts), so the whole game has one set of signs. Strings only: the battle's
// cards and the map's cards are both made of strings.
import { KIT_ICON } from '../../screens/building-icons';
import type { Kit } from '../../shared/battle';
import { joinTips, tipAttr } from '../../ui/tip';

export const PIECES = ['arms', 'armor'] as const;
type Piece = (typeof PIECES)[number];
export const piecesOf = (k: Kit | undefined): Piece[] => PIECES.filter(p => k?.[p]);
/** What each does for the men, and that it stays with them. No numbers here: they belong to the rules. */
const DOES: Readonly<Record<Piece, string>> = { arms: 'Better arms\tThey hit harder. ', armor: 'Better armor\tFewer of them fall to blows and arrows. ' }, KEEPS = 'They keep it until the unit is gone.';
/** "better arms and armor", or nothing. */
export const kitWords = (k: Kit | undefined): string => { const p = piecesOf(k); return p.length ? `better ${p.join(' and ')}` : ''; };
export const kitTip = (k: Kit | undefined): string => joinTips(...piecesOf(k).map(p => DOES[p] + KEEPS));
/** What the two signs mean, for a list of what is on the screen. All of them without `units`. */
export const signTips = (units?: readonly { readonly kit?: Kit }[]): string => joinTips(...PIECES.map(p => (!units || units.some(u => u.kit?.[p])) && `${p === 'arms' ? 'Sword' : 'Breastplate'}\t${DOES[p].replace('\t', '. ')}${KEEPS}`));
/** The marks of one unit, or nothing for a plain one. `tip`: the meaning is behind them, where the card itself has none. */
export function kitHtml(k: Kit | undefined, tip = false): string {
  const p = piecesOf(k);
  return p.length ? `<span class="kt" role="img" aria-label="${kitWords(k)}"${tip ? tipAttr(kitTip(k)) : ''}>${p.map(x => `<i class="kp" style="${KIT_ICON[x].replace(/"/g, '&quot;')}"></i>`).join('')}</span>` : '';
}
