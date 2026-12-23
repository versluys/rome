// The pending battle as the battle view wants it (#253): the engine's two armies and seed, the player on
// his own side whether he attacks or defends, and each side in its faction's name and colors.
import type { ArmySpec, Side } from '../../shared/battle';
import { FACTION_NAMES, type CampaignApi, type CampaignArmy, type CampaignState } from '../../shared/campaign';
import type { BattleSetup, CampaignBattle } from '../setup';

export const menOf = (a: Pick<CampaignArmy, 'units'>): number => a.units.reduce((n, u) => n + u.men, 0);
export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const NO_RETREAT = 'You cannot break off a battle yet. If you leave it from the menu, Continue brings you back to its start.';

/** The two armies that have met, side 0 first, and the side the player commands. */
export function meeting(s: CampaignState): { readonly armies: readonly [CampaignArmy, CampaignArmy]; readonly me: Side } | null {
  const by = (id: number | undefined) => s.armies.find(a => a.id === id), a = by(s.battle?.attacker), d = by(s.battle?.defender);
  // Only the player's armies march, but whoever attacks, he commands the one that is his.
  return a && d ? { armies: [a, d], me: d.faction === s.player ? 1 : 0 } : null;
}

/** "Battle at Yuba", "Battle in the Yuba region". */
export const battleTitle = (place: string): string => (/ region$/.test(place) ? `Battle in the ${place}` : place === 'Open country' ? 'Battle in open country' : `Battle at ${place}`);

export function setupOf(api: CampaignApi, s: CampaignState, place: string, on: Pick<CampaignBattle, 'menu' | 'decided' | 'leave'>): BattleSetup {
  const m = meeting(s), specs = api.battleArmies(s);
  if (!m || !specs || !s.battle) throw new Error('there is no battle to fight');
  const seed = s.battle.seed, [a, d] = m.armies, mine = m.armies[m.me], foe = m.armies[m.me === 0 ? 1 : 0];
  const armies = specs as readonly [ArmySpec, ArmySpec];
  return {
    me: m.me, factions: [a.faction, d.faction], names: [FACTION_NAMES[a.faction], FACTION_NAMES[d.faction]],
    config: () => ({ seed, armies }),
    campaign: {
      ...on, title: battleTitle(place),
      lines: [`You command the ${mine.name}, ${count(menOf(mine), 'man', 'men')}. ${m.me === 0 ? 'You attack from the south' : 'You are attacked, and hold the north'}. The ${foe.name} has ${count(menOf(foe), 'man', 'men')}.`, NO_RETREAT],
    },
  };
}
