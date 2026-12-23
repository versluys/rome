// What becomes of a march at another army (#280), asked of the engine and never worked out here.
import type { CampaignApi, CampaignState } from '../../shared/campaign';
import { menOf, strengthOf, type OwnArmy, type SeenArmy } from './seen';
import { upper } from './roster';

export type Aim =
  /** He may not attack it, and why. */ | { readonly kind: 'no'; readonly why: string }
  | { readonly kind: 'fights' }
  /** Far outnumbered: it slips away. Of an army seen roughly this is what he can reckon himself. */ | { readonly kind: 'flees' }
  /** Too far away to say, or not seen well enough. */ | { readonly kind: 'unsure' };

/** What anybody makes of the engine's words for a size, in men. Words that are not here promise nothing. */
export const RECKON: Readonly<Record<string, number>> = {
  'a handful of men': 15, 'a few dozen men': 60, 'one or two hundred men': 150, 'a few hundred men': 350,
  'several hundred men': 700, 'about a thousand men': 1100, 'well over a thousand men': 2000, 'thousands of men': 3500,
};
/**
 * Whether an army with as many men as the words say would be far outnumbered by his. The engine is asked the
 * other way round, whether that many men might attack an army the size of his own, so its rule stays its own.
 * The true number is not in the question, so the answer tells him no more than the words do.
 */
function outmatched(api: CampaignApi, s: CampaignState, army: OwnArmy, foe: SeenArmy): boolean {
  const men = RECKON[foe.size], own = s.armies.find(a => a.id === army.id);
  if (!men || !own) return false;
  const u = own.units[0]!, n = menOf(own);
  let left = men;
  const few = Array.from({ length: Math.ceil(men / u.men) }, (_, i) => { const k = Math.min(left, u.men); left -= k; return { ...u, id: -1 - i, men: k }; });
  // Nobody else may stand there, or the largest in the hex would answer.
  const armies = s.armies.filter(a => a === own || a.id === foe.id).map(a => ({ ...a, units: a === own ? few : own.units }));
  return n > men && api.canAttack({ ...s, armies }, army.id, foe.id) !== true;
}

/**
 * The engine says whether he may attack. For whether the other army would stand, the order is tried on a
 * state with only the armies he sees in it, and the answer thrown away. A hidden army therefore changes
 * nothing. Of an army seen only roughly the engine is not asked that, because the answer would tell him its
 * size: there he is told what follows from the words he reads.
 */
export function aimAt(api: CampaignApi, s: CampaignState, army: OwnArmy, foe: SeenArmy): Aim {
  const may = api.canAttack(s, army.id, foe.id);
  if (may !== true) return { kind: 'no', why: may };
  if (s.battle) return { kind: 'unsure' };
  if (foe.detail !== 'full') return { kind: outmatched(api, s, army, foe) ? 'flees' : 'unsure' };
  const sight = api.sight(s), r = api.apply({ ...s, armies: s.armies.filter(a => sight.has(a.id)) }, { kind: 'march', army: army.id, to: foe.hex });
  if (r.ok && r.state.battle?.hex === foe.hex) return { kind: 'fights' };
  return { kind: r.ok && r.events.some(e => e.kind === 'slipped' && e.army === foe.id) ? 'flees' : 'unsure' };
}

/** Heading, line and button for a march at another army. A battle is promised only when there will be one. */
export function aimWords(army: OwnArmy, foe: SeenArmy, aim: Exclude<Aim, { kind: 'no' }>): { title: string; line: string; go: string } {
  const own = menOf(army).toLocaleString('en-US'), sure = aim.kind === 'fights', flees = aim.kind === 'flees';
  return {
    title: `${sure ? 'Attack' : flees ? 'Chase' : 'March on'} the ${foe.name}`, go: sure ? 'Attack' : flees ? 'Chase' : 'March',
    line: foe.detail === 'rough' ? (flees ? `${upper(strengthOf(foe))}, as far as you can tell, against your ${own}. Expect it to slip away rather than fight.` : `${upper(strengthOf(foe))}, as far as you can tell. It may give battle, or slip away if your army is far bigger.`)
      : flees ? `${strengthOf(foe)} against your ${own}. It is far outnumbered and will slip away, so expect no battle.`
        : `${strengthOf(foe)} against your ${own}.${sure ? '' : ' It may have moved by the time you get there.'}`,
  };
}
