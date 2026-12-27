// The wreath of an elite unit (#359) on the battle's cards and lists. An elite wears no arms or armor of a forge,
// so the wreath stands where the sword and the breastplate stand on another unit (kit-marks.ts).
import { ELITE_ICON, ELITE_WORDS } from '../style/elite-sign';
import { WEARY_FREE } from '../../sim/battle';
import { tipAttr } from '../../ui/tip';
import { SIM } from '../../sim';
import type { UnitView } from '../sim-view';

/** The bare sign, for a line of signs that has its own words. */
export const ELITE_MARK = `<i class="kp" style="${ELITE_ICON.replace(/"/g, '&quot;')}"></i>`;
type Kind = { readonly elite?: true; readonly key?: string };
/** How each elite fights, for who commands it (docs/sim-spec.md). Also on the first card of the battle to try them in. */
export const ELITE_FIGHTS: Readonly<Record<string, string>> = {
  rr_bolts: 'They set their machines down before they shoot, and pack them up before they move. A bolt needs a clear line: friends, hills and walls are in its way.',
  ta_whistle: 'They shoot as they ride. The captain\u2019s arrow calls an enemy, and the rest shoot at him. With Skirmish on they stay out of reach. Guard keeps them in place.',
  al_sealed: 'Arrows and most foot can hardly hurt them. In a long fight they tire, and their guard sinks. Heavy horse knocks them down for a while.',
  hc_mourned: 'Clubs swung with both hands. They hit hardest in the charge, and die fast in a long fight.',
};
/** What the wreath means. No numbers: they belong to the rules. */
export const ELITE_TIP = 'Elite\tThe best soldiers of their people. A general leads one such unit at most.';
/** The same, for the list of signs in the help. */
export const ELITE_RULE = ['Wreath', 'An elite unit, on its flag and on its card. The best soldiers of their people. A general leads one such unit at most.'] as const;
export const eliteWords = (T: Kind): string => (T.elite ? ELITE_WORDS.toLowerCase() : '');
/** The wreath, or nothing for any other unit. `tip`: what it means is behind it, where the card itself does not say it. */
export const eliteHtml = (T: Kind, tip = true): string => (T.elite ? `<span class="kt el" role="img" aria-label="${ELITE_WORDS}"${tip ? tipAttr(T.key && ELITE_FIGHTS[T.key] ? `${ELITE_TIP} ${ELITE_FIGHTS[T.key]}` : ELITE_TIP) : ''}>${ELITE_MARK}</span>` : '');

/** What a unit is busy with that its spirits do not say, as [a word for its card, a sentence]. Null for nothing, and while it wavers or runs, which matters more. */
export function busy(u: Pick<UnitView, 'state' | 'mlabel' | 'engaged' | 'moving' | 'rested' | 'masked' | 'packT' | 'weary' | 'order'> & { readonly fireAtWill?: boolean }, tick: number): readonly [string, string] | null {
  if (u.state !== 'ready' || u.mlabel === 'Wavering') return null;
  if (u.weary > WEARY_FREE) return ['Tired', 'Tired. Their guard sinks until they rest'];
  if (u.engaged || !(u.rested > 0) || u.moving) return null;
  if (u.packT >= 0 && tick - u.packT <= 1) return ['Packing up', 'Packing up the machines'];
  if (u.rested < 1) return ['Setting up', 'Setting up the machines'];
  return u.masked && (u.fireAtWill || u.order.kind === 'attack') ? ['No clear shot', 'No clear shot. Friends, a rise or a wall are in the way'] : null;
}
/** The state of a unit in one word, for its card. */
export const stateWord = (u: UnitView): string => busy(u, SIM.S.tick)?.[0] ?? u.mlabel;
/** The same in words, for the card under the mouse and the line on the phone. */
export const stateWords = (u: UnitView): string => { const b = busy(u, SIM.S.tick); return b ? `${u.mlabel}. ${b[1]}` : u.mlabel; };
