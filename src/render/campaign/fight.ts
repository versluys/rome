// The pending battle as the battle view wants it (#253): the engine's two armies and seed, the player on
// his own side whether he attacks or defends, and each side in its faction's name and colors. The defender may
// be the garrison of a capital or a town (#297): then he comes from the engine's `places`, not from the armies.
import type { ArmySpec, Side } from '../../shared/battle';
import { FACTION_NAMES, type CampaignApi, type CampaignState } from '../../shared/campaign';
import { joinTips } from '../../ui/tip';
import type { BattleSetup, BattleSideWords, CampaignBattle } from '../setup';
import { upper } from './roster';
import { garrisonAs, look, lookPlaces, strengthOf, type Force, type SeenPlace } from './seen';

/** What Fight does beyond its name. */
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

const whole = (p: SeenPlace): string => (p.kind === 'capital' ? `${p.name} and its region are` : `${p.name} is`);
/** What a victory over a garrison brings him, for a tooltip. */
export const prize = ({ place, me }: Meeting): string => (place && me === 0 ? `Beat the garrison and ${whole(place)} yours.` : '');
/** What he is about to lose. That is a warning, so it stands on the screen. */
export const loss = ({ place, me }: Meeting): string => (place && me === 1 ? `If the garrison loses, ${whole(place)} lost.` : '');

export function setupOf(api: CampaignApi, s: CampaignState, place: string, on: Pick<CampaignBattle, 'menu' | 'decided' | 'leave'>): BattleSetup {
  const m = meeting(api, s), specs = api.battleArmies(s);
  if (!m || !specs || !s.battle) throw new Error('there is no battle to fight');
  const seed = s.battle.seed, [a, d] = m.armies, side = (k: 0 | 1): BattleSideWords => ({ name: upper(m.armies[k].name), men: upper(strengthOf(m.armies[k])), stand: `${k === 0 ? 'Attacks from the south' : 'Holds the north'}${k === m.me ? '. Yours.' : '.'}` });
  const armies = specs as readonly [ArmySpec, ArmySpec];
  return {
    me: m.me, factions: [a.faction, d.faction], names: [FACTION_NAMES[a.faction], FACTION_NAMES[d.faction]],
    config: () => ({ seed, armies }),
    campaign: {
      ...on, title: battleTitle(place),
      sides: [side(0), side(1)], warning: loss(m), help: joinTips(prize(m), NO_RETREAT),
    },
  };
}
