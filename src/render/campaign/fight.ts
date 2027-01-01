// The pending battle as the battle view wants it (#253): the engine's two armies, walls and seed, the player on
// his own side whether he attacks or defends, and each side in its faction's name and colors. The defender may
// be the garrison of a capital or a town (#297), or everybody inside it together, armies and garrison (#301).
import type { ArmySpec, Side, SiegeSpec } from '../../shared/battle';
import { FACTION_NAMES, type CampaignApi, type CampaignState, type SettleLoss, type SettleLosses, type SettleOffer, type WithdrawOffer, peopleOf } from '../../shared/campaign';
import { joinTips } from '../../ui/tip';
import { compassWord } from '../hud/rose';
import type { BattleSetup, BattleSideWords, CampaignBattle } from '../setup';
import { upper } from './roster';
import { armedWith, gateWords } from './siege';
import { count, inCity, look, lookPlaces, strengthOf, type Force, type SeenPlace } from './seen';

/** What Fight does beyond its name. */
export const NO_RETREAT = 'Once it has begun you cannot break it off. If you leave it from the menu, Continue brings you back to its start.';
/** The button that leaves the battle before it begins (#439). */
export const LEAVE: Readonly<Record<WithdrawOffer['way'], string>> = { fallBack: 'Withdraw', giveUp: 'Give it up', callOff: 'Call it off' };
const all = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`);
/** What that does, for its tooltip. Why it cannot be done stands on the card. */
export function leaveTip(o: WithdrawOffer, place?: SeenPlace): string {
  if (o.ok !== true) return o.ok;
  if (o.way === 'callOff') return 'No battle, and nobody dies. Your army stays where it is and marches no more this turn.';
  const men = `${o.men === 1 ? 'Your one man' : `All ${o.men.toLocaleString('en-US')} men`} ${o.to.length ? `get to ${all(o.to)}` : 'get away and stay in the field'}`;
  return `${o.way === 'giveUp' && place ? `No battle. ${whole(place)} lost, with everything in ${place.kind === 'capital' ? 'them' : 'it'}. ` : 'No battle. The enemy takes the ground. '}${men}. It does not count as a battle lost.`;
}
/** What a last stand is, for a tooltip (#301). */
export const STAND = 'They hold until half of their men are dead, whatever the odds. After that they may break.';

export const SETTLED = 'Whatever follows is the same as after a battle you fight. The game saves just before, so you can load that save and fight it after all.';
/** Both sides could win it. */
const open = (o: SettleOffer): boolean => o.odds !== undefined && o.odds > 0 && o.odds < 100;
/** At a gate the odds hold on average, but for two given armies they can be far off ("Settling: the measured battles"). So a close one has its number in the tooltip only. */
const unsure = (o: SettleOffer, gate: boolean): boolean => gate && open(o) && o.odds! >= 20 && o.odds! <= 80;
/** Of ten battles like it he wins so many. */
const tens = (o: SettleOffer, me: Side): number => (me ? 100 - o.odds! : o.odds!) / 10;
/** What Settle does, for a tooltip. */
export const settleTip = (o: SettleOffer, me: Side, gate = false): string => `Ends the battle without playing it${open(o) ? '. Either side can win' : ', because one side cannot win. The bigger army wins'}. ${unsure(o, gate) ? `At a gate nobody can tell from the numbers alone. Of ten battles like this one you win about ${tens(o, me)}. ` : ''}${SETTLED}`;
/** What the two ranges on the card are. */
export const SETTLE_LOSS = 'The losses are men gone for good. They come from battles the computer fought against itself, so a battle you fight can cost more or less.';
const range = (l: SettleLoss): string => (l.least === l.most ? count(l.most, 'man', 'men') : `${l.least.toLocaleString('en-US')} to ${count(l.most, 'man', 'men')}`);
/** How often he wins if he settles: "you win 7 times in 10", or that nobody can say. When one side cannot win, which one it is. */
const oddsWords = (o: SettleOffer, me: Side, gate: boolean): string => { if (unsure(o, gate)) return 'either side can win'; if (!open(o)) return `you are sure to ${(o.odds === undefined ? o.order.winner : o.odds ? 0 : 1) === me ? 'win' : 'lose'} the battle`; const n = tens(o, me); return `you win ${n === 1 ? 'once' : `${n} times`} in 10`; };
const lossWords = (l: SettleLosses, me: Side): string => `you lose ${range(l[me])}, they lose ${range(l[me ? 0 : 1])}`;
/**
 * What settling brings, a line each on the card. First how it ends: the odds, or that he is sure to win or to lose the battle.
 * Then what it costs, apart for winning and losing when both can happen.
 */
export function settleWords(o: SettleOffer, me: Side, gate = false): readonly string[] {
  const odds = oddsWords(o, me, gate), [won, lost] = [o.byWinner?.[me], o.byWinner?.[me ? 0 : 1]];
  return [`If settled: ${odds}`, ...(won && lost ? [`If you win: ${lossWords(won, me)}`, `If you lose: ${lossWords(lost, me)}`] : [lossWords(o.losses, me).replace('you', 'You')])];
}

export interface Meeting { readonly armies: readonly [Force, Force]; readonly me: Side; /** The place that is attacked. */ readonly place?: SeenPlace; /** Side 1 makes a stand. */ readonly stand?: true; /** On real ground (#229): which way side 0 faces there, degrees clockwise from north. */ readonly facing?: number }
/** The two sides that have met, side 0 first, as the player sees them, and the side he commands. */
export function meeting(api: Pick<CampaignApi, 'sight' | 'places' | 'battleSite'>, s: CampaignState): Meeting | null {
  if (!s.battle) return null;
  const { attacker, defender, place: at } = s.battle, seen = look(api, s), a = seen.find(x => x.id === attacker), army = seen.find(x => x.id === defender);
  const place = at === undefined ? undefined : lookPlaces(api, s).get(at), d = place ? inCity(army, seen, place) : army, site = api.battleSite?.(s);
  return a && d ? { armies: [a, d], me: d.mine ? 1 : 0, ...(place && { place }), ...((place || site?.made || s.armies.some(x => x.id === defender && x.stand)) && { stand: true }), ...(site && !site.made && { facing: site.box.facing }) } : null;
}

/** "Battle at Yuba", "Battle in the Yuba region". */
export const battleTitle = (place: string): string => (/ region$/.test(place) ? `Battle in the ${place}` : place === 'Open country' ? 'Battle in open country' : `Battle at ${place}`);

/** Where a side stands, by the compass on the map of the battle, and whether it is his. */
export const standsAt = (m: Meeting, k: Side): string => `${k === 0 ? `Attacks from the ${compassWord((m.facing ?? 0) + 180)}` : m.place ? 'Holds the gate in the north' : `Holds the ${compassWord(m.facing ?? 0)}`}${k === m.me ? '. Yours.' : '.'}`;
/** Who is on a side, each with his men: an army, and in a city the garrison beside it. */
export const partsOf = (f: Force): readonly Force[] => f.parts ?? [f];

const whole = (p: SeenPlace): string => (p.kind === 'capital' ? `${p.name} and its region are` : `${p.name} is`);
/** Only the garrison is inside. */
const alone = (m: Meeting): boolean => !m.armies[1].parts;
/** What a victory over a city brings him, for a tooltip. */
export const prize = (m: Meeting): string => (m.place && m.me === 0 ? `Beat ${alone(m) ? 'the garrison' : 'them all'} and ${whole(m.place)} yours.` : '');
/** What he is about to lose. That is a warning, so it stands on the screen. */
export const loss = (m: Meeting): string => (m.place && m.me === 1 ? `If ${alone(m) ? 'the garrison loses' : 'they lose'}, ${whole(m.place)} lost.` : '');
/** What the battle decides and how it is fought, for the mark of its card. */
export const battleHelp = (m: Meeting, siege?: SiegeSpec): string => joinTips(prize(m), m.stand && `${m.me ? 'Your men make' : 'The defenders make'} a stand\t${STAND}`, m.place && (siege ? `The gate\t${gateWords(siege, m.me === 0).tip.replace(/\n/g, ' ').replace(/\t/g, ': ')}` : 'The gate\tIt is the only way through the wall. Arrows and javelins fly over.'), NO_RETREAT);

export function setupOf(api: CampaignApi, s: CampaignState, place: string, on: Pick<CampaignBattle, 'menu' | 'decided' | 'leave'>): BattleSetup {
  const m = meeting(api, s), specs = api.battleArmies(s);
  if (!m || !specs || !s.battle) throw new Error('there is no battle to fight');
  const { seed, siege } = s.battle, [a, d] = m.armies, side = (k: Side): BattleSideWords => ({ who: partsOf(m.armies[k]).map(f => ({ name: upper(f.name), men: upper(strengthOf(f)) })), stand: `${standsAt(m, k)}${siege ? ` ${k ? 'The gate is shut.' : armedWith(siege)}` : ''}` });
  const armies = specs as readonly [ArmySpec, ArmySpec], walls = api.battleWalls(s), site = api.battleSite?.(s) ?? null;
  return {
    me: m.me, factions: [peopleOf(a.faction), peopleOf(d.faction)], banners: [a.faction, d.faction], names: [FACTION_NAMES[a.faction], FACTION_NAMES[d.faction]],
    ...(site && { site }),
    config: () => ({ seed, armies, ...(walls.length && { walls }), ...(siege && { siege }) }),
    campaign: { ...on, title: battleTitle(place), sides: [side(0), side(1)], warning: loss(m), help: battleHelp(m, siege) },
  };
}
