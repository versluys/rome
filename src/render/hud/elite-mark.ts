// The wreath of an elite unit (#359) on the battle's cards and lists. An elite wears no arms or armor of a forge,
// so the wreath stands where the sword and the breastplate stand on another unit (kit-marks.ts).
import { ELITE_ICON, ELITE_WORDS } from '../style/elite-sign';
import { tipAttr } from '../../ui/tip';

type Kind = { readonly elite?: true };
/** What the wreath means. No numbers: they belong to the rules. */
export const ELITE_TIP = 'Elite\tThe best soldiers of their people. A general leads one such unit at most.';
/** The same, for the list of signs in the help. */
export const ELITE_RULE = ['Wreath', 'An elite unit, on its flag and on its card. The best soldiers of their people. A general leads one such unit at most.'] as const;
export const eliteWords = (T: Kind): string => (T.elite ? ELITE_WORDS.toLowerCase() : '');
/** The wreath, or nothing for any other unit. */
export const eliteHtml = (T: Kind): string => (T.elite ? `<span class="kt el" role="img" aria-label="${ELITE_WORDS}"${tipAttr(ELITE_TIP)}><i class="kp" style="${ELITE_ICON.replace(/"/g, '&quot;')}"></i></span>` : '');
