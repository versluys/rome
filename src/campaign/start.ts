// A new campaign: who holds what, a main army for each faction at its seat, a smaller one at the border, and the
// garrisons of the capitals.
import type { ArmySlot } from '../shared/battle';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, sidesOf, type CampaignArmy, type CampaignFleet, type HeirId, type CampaignState, type CampaignUnit, type NewCampaign, type PlaceId, type SideId, peopleOf } from '../shared/campaign';
import { inOrder, isGeneral, typeOf } from './armies';
import { withEconomy } from './economy';
import { heirName, heirOf } from './commanders';
import { explore } from './ground';
import { kitWith } from './kit';
import { type Land, type Place } from './land';
import { GARRISON_KINDS, GARRISON_NAMES, GARRISON_SEAT, GARRISON_UNITS, GENERAL_NAME, SECOND_ARMY, START_LIST } from './rules';
import { postsOf, seatOf, startedWith, staysHome, type Began } from './sides';
import { SHIP_LIST, shipType } from './ships';
import { begins, COUNCIL, HEIR_STARTS, HEIRS, listOf, STORY_SEATS, STORY_SIDES, storyRelations } from './story';

/** Throws, in plain words, when the choices are not allowed: the contract gives a new game no other way to refuse. */
const QUALITY = ['great', 'good', 'poor'];
/** `led` names an army after its leader before anybody sees it. */
const UNNAMED = 'army';

export function newGame(land: Land, o: NewCampaign): CampaignState {
  if (!FACTIONS.includes(o.faction)) throw new Error('Pick one of the four factions.');
  if (!Number.isSafeInteger(o.seed)) throw new Error('The seed of a campaign has to be a whole number.');
  if (o.faction === 'valley' && !(o.heir && Object.hasOwn(HEIR_NAMES, o.heir))) throw new Error(`${FACTION_NAMES.valley} needs an heir: ${Object.values(HEIR_NAMES).join(', ')}.`);
  if (o.faction !== 'valley' && o.heir) throw new Error(`Only ${FACTION_NAMES.valley} picks an heir.`);
  const story = !!o.story && !!o.heir, me: SideId = story ? o.heir! : o.faction;
  if (o.story && !story) throw new Error('The story is played as an heir of Aquilar.');

  const regions: Record<string, SideId> = {}, towns: Record<string, SideId> = {}, garrisons: Record<PlaceId, CampaignUnit[]> = {}, armies: CampaignArmy[] = [];
  for (const p of land.places) (p.kind === 'capital' ? regions : towns)[p.key] = (story && begins(p.region)) || p.home;
  const who: Began = story ? { sides: STORY_SIDES, began: { ...regions }, seats: STORY_SEATS } : {}, sides = sidesOf(who), marching = sides.filter(f => !staysHome(f));
  const rested = (f: SideId): number => (f === me ? land.full : 0); // the others march when the turn ends
  const fresh = (id: number, u: { readonly t: string; readonly n: string }): CampaignUnit => ({ id, t: u.t, name: isGeneral(u) ? GENERAL_NAME : u.n, men: typeOf(u.t).men });
  /** A unit in the field: in the story an heir's is as his army is, short of men or in armor. A general and his guard are whole. */
  const fielded = (f: SideId, id: number, u: { readonly t: string; readonly n: string }): CampaignUnit => {
    const x = fresh(id, u), h = story ? HEIR_STARTS[f as HeirId] : undefined;
    return !h || isGeneral(x) ? x : { ...x, men: Math.ceil((x.men * h.men) / 100), ...(h.armored && { kit: kitWith(['armor']) }) };
  };

  /** An heir leads the main army in person (Eric, Dec 31, #427). */
  const inPerson = (f: SideId, u: CampaignUnit): CampaignUnit => { const h = heirOf({ player: me, ...(o.heir && { heir: o.heir }) }, f); return h && isGeneral(u) ? { ...u, name: heirName(h) } : u; };

  // The main armies take the first ids, their units the ones after. Then the second armies, then the garrisons.
  const seats = marching.flatMap(faction => { const p = seatOf(land, who, faction); return p ? [{ faction, hex: p.hex }] : []; });
  let nextId = seats.length + 1;
  seats.forEach(({ faction, hex }, i) => armies.push({ id: i + 1, faction, name: UNNAMED, hex, left: rested(faction), units: inOrder(listOf(faction).map(u => inPerson(faction, fielded(faction, 0, u)))).map(u => ({ ...u, id: nextId++ })) }));
  for (const faction of marching) for (const { hex } of postsOf(land, who, faction).filter(p => p !== seatOf(land, who, faction))) {
    const units = picked(START_LIST[peopleOf(faction)].units, SECOND_ARMY);
    if (units.length) armies.push({ id: nextId++, faction, name: UNNAMED, hex, left: rested(faction), units: units.map(u => fielded(faction, nextId++, u)) });
  }
  for (const p of land.places) {
    if (p.kind !== 'capital' || !p.size) continue;
    const kinds = story && startedWith(who, p) === 'council' ? COUNCIL.guard : GARRISON_KINDS.slice(0, garrisonSize(p)), first = (k: string) => START_LIST[p.home].units.find(u => typeOf(u.t).cls === k), seen = new Map<string, number>();
    const units = kinds.flatMap(k => { const u = first(k), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return u ? [fresh(nextId++, { t: u.t, n: `${p.name} ${GARRISON_NAMES[k]}${n > 1 ? ` ${n}` : ''}` })] : []; });
    if (units.length) garrisons[p.id] = units;
  }
  const fleets: CampaignFleet[] = !story ? [] : HEIRS.flatMap(h => {
    const { seat, ships } = HEIR_STARTS[h], port = land.water.ports.filter(p => p.region === seat).sort((a, b) => QUALITY.indexOf(a.quality) - QUALITY.indexOf(b.quality) || (a.id < b.id ? -1 : 1))[0], t = port && SHIP_LIST[port.home][0];
    return ships && t ? [{ id: nextId++, faction: h, name: `${FACTION_NAMES[h]} fleet`, hex: port.hex, left: rested(h), ships: Array.from({ length: ships }, (_, i) => ({ id: nextId++, t, name: `${port.name} ${shipType(t).label}${i ? ` ${i + 1}` : ''}`, hull: 100 })) }] : [];
  });
  const s: CampaignState = { seed: o.seed, rng: o.seed >>> 0, turn: 1, ...who, player: me, ...(o.heir && { heir: o.heir }), regions, towns, armies, garrisons, nextId, ...(fleets.length && { fleets }), won: 0, lost: 0, renamed: [], ...(o.peace && { relations: {} }) };
  const ready = story ? storyRelations(s) : s;
  return withEconomy(land, { ...ready, explored: explore(land, ready) });
}

/** How many units a place's garrison has at the start. A steward never takes out more than what is over this. */
export const garrisonSize = (p: Place): number => (p.kind === 'capital' && p.size ? GARRISON_UNITS[p.size] + (p.seat ? GARRISON_SEAT : 0) : 0);

/** One unit of the list for each kind asked for, in the order of the list, none of them twice. */
function picked(list: readonly ArmySlot[], kinds: readonly string[]): ArmySlot[] {
  const left = [...list];
  return kinds.flatMap(k => { const i = left.findIndex(u => typeOf(u.t).cls === k); return i < 0 ? [] : left.splice(i, 1); });
}
