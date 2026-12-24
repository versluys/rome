// The pending battle as the battle view wants it (#253): the engine's two armies and seed, the player on
// his own side whether he attacks or defends, and each side in its faction's name and colors. The defender may
// be the garrison of a capital or a town (#297): then he comes from the engine's `places`, not from the armies.
import type { ArmySpec, Side } from '../../shared/battle';
import { FACTION_NAMES, type CampaignApi, type CampaignState } from '../../shared/campaign';
import type { BattleSetup, CampaignBattle } from '../setup';
import { garrisonAs, look, lookPlaces, strengthOf, type Force, type SeenPlace } from './seen';

export const NO_RETREAT = 'You cannot break off a battle yet. If you leave it from the menu, Continue brings you back to its start.';

export interface Meeting { readonly armies: readonly [Force, Force]; readonly me: Side; /** The place whose garrison is attacked. */ readonly place?: SeenPlace }
/** The two sides that have met, side 0 first, as the player sees them, and the side he commands. */
export function meeting(api: Pick<CampaignApi, 'sight' | 'places'>, s: CampaignState): Meeting | null {
  if (!s.battle) return null;
  const { attacker, defender, place: at } = s.battle, seen = look(api, s), a = seen.find(x => x.id === attacker);
  const place = at === undefined ? undefined : lookPlaces(api, s).get(at), d = place ? garrisonAs(place) : seen.find(x => x.id === defender);
  return a && d ? { armies: [a, d], me: d.mine ? 1 : 0, ...(place && { place }) } : null;
}

/** "Battle at Yuba", "Battle in the Yuba region". */
export const battleTitle = (place: string): string => (/ region$/.test(place) ? `Battle in the ${place}` : place === 'Open country' ? 'Battle in open country' : `Battle at ${place}`);

/** What a battle for a place decides, in one sentence. */
export function stakes({ place, me }: Meeting): string {
  if (!place) return '';
  const what = place.kind === 'capital' ? `${place.name} and its region` : place.name;
  return me === 0 ? `Beat the garrison and ${what} ${place.kind === 'capital' ? 'are' : 'is'} yours.` : `If the garrison loses, ${what} ${place.kind === 'capital' ? 'are' : 'is'} lost.`;
}

export function setupOf(api: CampaignApi, s: CampaignState, place: string, on: Pick<CampaignBattle, 'menu' | 'decided' | 'leave'>): BattleSetup {
  const m = meeting(api, s), specs = api.battleArmies(s);
  if (!m || !specs || !s.battle) throw new Error('there is no battle to fight');
  const seed = s.battle.seed, [a, d] = m.armies, mine = m.armies[m.me], foe = m.armies[m.me === 0 ? 1 : 0];
  const armies = specs as readonly [ArmySpec, ArmySpec];
  return {
    me: m.me, factions: [a.faction, d.faction], names: [FACTION_NAMES[a.faction], FACTION_NAMES[d.faction]],
    config: () => ({ seed, armies }),
    campaign: {
      ...on, title: battleTitle(place),
      lines: [`You command the ${mine.name}, ${strengthOf(mine)}. ${m.me === 0 ? 'You attack from the south' : 'You are attacked, and hold the north'}. The ${foe.name} has ${strengthOf(foe)}.`, ...(m.place ? [stakes(m)] : []), NO_RETREAT],
    },
  };
}
