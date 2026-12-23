// The pending battle as the battle view wants it (#253): the engine's two armies and seed, the player on
// his own side whether he attacks or defends, and each side in its faction's name and colors.
import type { ArmySpec, Side } from '../../shared/battle';
import { FACTION_NAMES, type CampaignApi, type CampaignState } from '../../shared/campaign';
import type { BattleSetup, CampaignBattle } from '../setup';
import { look, strengthOf, type SeenArmy } from './seen';

export const NO_RETREAT = 'You cannot break off a battle yet. If you leave it from the menu, Continue brings you back to its start.';

export interface Meeting { readonly armies: readonly [SeenArmy, SeenArmy]; readonly me: Side }
/** The two armies that have met, side 0 first, as the player sees them, and the side he commands. */
export function meeting(api: Pick<CampaignApi, 'sight'>, s: CampaignState): Meeting | null {
  const seen = look(api, s), by = (id: number | undefined) => seen.find(a => a.id === id), a = by(s.battle?.attacker), d = by(s.battle?.defender);
  // Only the player's armies march, but whoever attacks, he commands the one that is his.
  return a && d ? { armies: [a, d], me: d.mine ? 1 : 0 } : null;
}

/** "Battle at Yuba", "Battle in the Yuba region". */
export const battleTitle = (place: string): string => (/ region$/.test(place) ? `Battle in the ${place}` : place === 'Open country' ? 'Battle in open country' : `Battle at ${place}`);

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
      lines: [`You command the ${mine.name}, ${strengthOf(mine)}. ${m.me === 0 ? 'You attack from the south' : 'You are attacked, and hold the north'}. The ${foe.name} has ${strengthOf(foe)}.`, NO_RETREAT],
    },
  };
}
