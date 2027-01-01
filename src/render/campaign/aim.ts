// What becomes of a march at another army (#280), or at a capital or town of another faction (#297), asked of the
// engine and never worked out here.
import { FACTION_NAMES, type CampaignApi, type CampaignState } from '../../shared/campaign';
import { menOf, strengthOf, garrisonAs, inCity, called, type Force, type OwnArmy, type SeenArmy, type SeenPlace } from './seen';
import type { PanelFact } from '../map/army/panel';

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
 * `city`: the foe stands in his own city. There nobody runs, and if he is gone by then the garrison is not (#301).
 */
export function aimAt(api: CampaignApi, s: CampaignState, army: OwnArmy, foe: SeenArmy, city?: SeenPlace): Aim {
  const may = api.canAttack(s, army.id, foe.id);
  if (may !== true) return { kind: 'no', why: may };
  if (city) return { kind: 'fights' };
  if (s.battle) return { kind: 'unsure' };
  if (foe.detail !== 'full') return { kind: outmatched(api, s, army, foe) ? 'flees' : 'unsure' };
  const r = api.apply(inSight(api, s), { kind: 'march', army: army.id, to: foe.hex });
  // The army he meets there, or another of the same faction. With only a garrison to fight, this one has run.
  const met = r.ok && r.state.battle?.hex === foe.hex ? r.state.battle.defender : 0;
  if (met && s.armies.some(a => a.id === met && a.faction === foe.faction)) return { kind: 'fights' };
  // It runs, over open ground or into a capital, before he has beaten it.
  return { kind: r.ok && r.events.some(e => (e.kind === 'slipped' || e.kind === 'sheltered') && e.army === foe.id) ? 'flees' : 'unsure' };
}

/** The state with nobody in it whom he cannot see: no such army, and no garrison where he cannot look in. */
function inSight(api: Pick<CampaignApi, 'sight' | 'places'>, s: CampaignState): CampaignState {
  const sight = api.sight(s), places = api.places(s);
  return { ...s, armies: s.armies.filter(a => sight.has(a.id)), ...(s.garrisons && { garrisons: Object.fromEntries(Object.entries(s.garrisons).filter(([id]) => places.get(id)?.garrison)) }) };
}

export type PlaceAim =
  /** Far too big a garrison, and why. */ | { readonly kind: 'no'; readonly why: string }
  | { readonly kind: 'fights' }
  /** Nobody is inside: marching in takes it. */ | { readonly kind: 'takes' }
  /** He cannot see in from here. */ | { readonly kind: 'unseen' };

/** What becomes of a march into a place of another faction, when no army stands before it. */
export function placeAim(api: Pick<CampaignApi, 'canTake'>, s: CampaignState, army: OwnArmy, place: SeenPlace): PlaceAim {
  const may = api.canTake(s, army.id, place.id);
  if (may !== true) return { kind: 'no', why: may };
  return { kind: place.inside === 'unseen' ? 'unseen' : place.inside === 'nobody' ? 'takes' : 'fights' };
}
/** Heading, facts and button for a march. What a fact means is in its tooltip, made of nothing but what he sees. */
export interface AimWords { readonly title: string; readonly facts: readonly PanelFact[]; readonly go: string }
/** "260 men against 80". */
/** What the place is worth: "Antelope and its region are yours". */
const won = (p: SeenPlace): string => (p.kind === 'capital' ? `${p.name} and its region are yours` : `${p.name} is yours`);
const odds = (army: Parameters<typeof menOf>[0], foe: Force): PanelFact => ({
  text: `${menOf(army).toLocaleString('en-US')} men against ${foe.detail === 'full' ? menOf(foe).toLocaleString('en-US') : strengthOf(foe)}`,
  ...(foe.detail === 'rough' && { tip: 'As far as you can tell from here. Bring an army closer to count them.' }),
});
export function placeWords(army: OwnArmy, p: SeenPlace, aim: Exclude<PlaceAim, { kind: 'no' }>): AimWords {
  const prize = won(p);
  if (aim.kind === 'takes') return { title: `Take ${p.name}`, go: 'Take it', facts: [{ text: 'Nobody inside', tip: `March in and ${prize}.` }] };
  if (aim.kind === 'unseen') return { title: `March on ${p.name}`, go: 'March', facts: [{ text: 'Garrison not in sight', tip: `You cannot see from here who is inside. If nobody is, march in and ${prize}. A garrison always fights.` }] };
  return { title: `Attack ${p.name}`, go: 'Attack', facts: [odds(army, garrisonAs(p)), { text: 'Will fight', tip: `A garrison always fights. Beat it and ${prize}.` }] };
}

/** Before he marches on the city that makes the throne his again after he gave it up (#427): what taking it means. Nothing for any other place. */
export function claimFacts(api: Pick<CampaignApi, 'standing'>, s: CampaignState, place: string | undefined): PanelFact[] {
  const x = s.yielded?.[s.player] ? api.standing?.(s) : undefined;
  if (!x?.claim || x.claim.place !== place) return [];
  return [{ text: 'Claims the throne', bad: true, tip: `You gave up the throne for ${FACTION_NAMES[x.yielded!]}. Take ${x.claim.name} and you claim it again. That is war with ${FACTION_NAMES[x.yielded!]} from the next turn on, and a broken word that everybody remembers for three years.` }];
}

/** The same for a city with an army of its own faction in it: they fight together with the garrison, and all he can see there is counted (#301). */
export function cityWords(army: OwnArmy, foe: SeenArmy, p: SeenPlace, seen: readonly SeenArmy[]): AimWords {
  const all = inCity(foe, seen, p), many = !!all.parts;
  return { title: `Attack ${p.name}`, go: 'Attack', facts: [odds(army, all), { text: 'Will fight', tip: `The ${all.name} ${many ? 'fight together' : 'fights'} behind the gate. In ${many ? 'their' : 'its'} own city nobody runs. Beat ${many ? 'them all' : 'it'} and ${won(p)}.` }] };
}

/** The same for an army that attacks straight from its ships, because nobody can walk to that hex (#316). `foe`: everybody who fights there. */
export function stormWords(army: Parameters<typeof menOf>[0], foe: Force, p?: SeenPlace): AimWords {
  return { title: `Storm ${p ? p.name : called(foe.name)}`, go: 'Attack', facts: [odds(army, foe), { text: 'Straight from the ships', tip: `Nobody can walk there, so your men attack from the ships.${p ? ` Win and ${won(p)}.` : ''} If they lose, those who are left go back aboard.` }] };
}

/** The same for a march at another army. A battle is promised only when there will be one. */
export function aimWords(army: OwnArmy, foe: SeenArmy, aim: Exclude<Aim, { kind: 'no' }>): AimWords {
  const sure = aim.kind === 'fights', flees = aim.kind === 'flees', rough = foe.detail === 'rough';
  return {
    title: `${sure ? 'Attack' : flees ? 'Chase' : 'March on'} ${called(foe.name)}`, go: sure ? 'Attack' : flees ? 'Chase' : 'March',
    facts: [odds(army, foe), sure ? { text: 'Will fight', tip: 'It stands and gives battle. An army that is far outnumbered would slip away.' }
      : flees ? rough ? { text: 'Likely to flee', tip: 'It looks far outnumbered. Expect it to slip away rather than fight.' } : { text: 'Will flee', tip: 'It is far outnumbered and slips away, so expect no battle.' }
        : rough ? { text: 'May fight or flee', tip: 'It may give battle, or slip away if your army is far bigger.' } : { text: 'May be gone', tip: 'It may have moved by the time you get there.' }],
  };
}
