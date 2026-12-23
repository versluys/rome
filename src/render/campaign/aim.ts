// What becomes of a march at another army (#280), asked of the engine and never worked out here.
import type { CampaignApi, CampaignState } from '../../shared/campaign';
import { menOf, strengthOf, type OwnArmy, type SeenArmy } from './seen';
import { upper } from './roster';

export type Aim =
  /** He may not attack it, and why. */ | { readonly kind: 'no'; readonly why: string }
  | { readonly kind: 'fights' }
  /** Far outnumbered: it slips away. */ | { readonly kind: 'flees' }
  /** Too far away to say, or not seen well enough. */ | { readonly kind: 'unsure' };

/**
 * The engine says whether he may attack. For whether the other army would stand, the order is tried on a
 * state with only the armies he sees in it, and the answer thrown away. A hidden army therefore changes
 * nothing, and an army seen only roughly is not asked about: "it would flee" would tell him its size.
 */
export function aimAt(api: CampaignApi, s: CampaignState, army: OwnArmy, foe: SeenArmy): Aim {
  const may = api.canAttack(s, army.id, foe.id);
  if (may !== true) return { kind: 'no', why: may };
  if (foe.detail !== 'full' || s.battle) return { kind: 'unsure' };
  const sight = api.sight(s), r = api.apply({ ...s, armies: s.armies.filter(a => sight.has(a.id)) }, { kind: 'march', army: army.id, to: foe.hex });
  if (r.ok && r.state.battle?.hex === foe.hex) return { kind: 'fights' };
  return { kind: r.ok && r.events.some(e => e.kind === 'slipped' && e.army === foe.id) ? 'flees' : 'unsure' };
}

/** Heading, line and button for a march at another army. A battle is promised only when there will be one. */
export function aimWords(army: OwnArmy, foe: SeenArmy, aim: Exclude<Aim, { kind: 'no' }>): { title: string; line: string; go: string } {
  const own = menOf(army).toLocaleString('en-US'), sure = aim.kind === 'fights';
  return {
    title: `${sure ? 'Attack' : 'March on'} the ${foe.name}`, go: sure ? 'Attack' : 'March',
    line: foe.detail === 'rough' ? `${upper(strengthOf(foe))}, as far as you can tell. It may give battle, or slip away if your army is far bigger.`
      : aim.kind === 'flees' ? `${strengthOf(foe)} against your ${own}. It is far outnumbered and will slip away, so expect no battle.`
        : `${strengthOf(foe)} against your ${own}.${sure ? '' : ' It may have moved by the time you get there.'}`,
  };
}
