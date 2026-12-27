// A new campaign: who holds what, a main army for each faction at its seat, a smaller one at the border, and the
// garrisons of the capitals.
import type { ArmySlot } from '../shared/battle';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, type CampaignArmy, type CampaignState, type CampaignUnit, type NewCampaign, type PlaceId } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { inOrder, isGeneral, typeOf } from './armies';
import { withEconomy } from './economy';
import { explore } from './ground';
import { type Land, type Place } from './land';
import { GARRISON_KINDS, GARRISON_NAMES, GARRISON_SEAT, GARRISON_UNITS, GENERAL_NAME, SECOND_ARMY, START_LIST } from './rules';

/** Throws, in plain words, when the choices are not allowed: the contract gives a new game no other way to refuse. */
/** `led` names an army after its leader before anybody sees it. */
const UNNAMED = 'army';

export function newGame(land: Land, o: NewCampaign): CampaignState {
  if (!FACTIONS.includes(o.faction)) throw new Error('Pick one of the four factions.');
  if (!Number.isSafeInteger(o.seed)) throw new Error('The seed of a campaign has to be a whole number.');
  if (o.faction === 'valley' && !(o.heir && Object.hasOwn(HEIR_NAMES, o.heir))) throw new Error(`${FACTION_NAMES.valley} needs an heir: ${Object.values(HEIR_NAMES).join(', ')}.`);
  if (o.faction !== 'valley' && o.heir) throw new Error(`Only ${FACTION_NAMES.valley} picks an heir.`);

  const regions: Record<string, FactionCode> = {}, towns: Record<string, FactionCode> = {}, garrisons: Record<PlaceId, CampaignUnit[]> = {}, armies: CampaignArmy[] = [];
  for (const p of land.places) (p.kind === 'capital' ? regions : towns)[p.key] = p.home;
  const rested = (f: FactionCode): number => (f === o.faction ? land.full : 0); // the others march when the turn ends
  const list = (f: FactionCode) => START_LIST[f].units, fresh = (id: number, u: { readonly t: string; readonly n: string }): CampaignUnit => ({ id, t: u.t, name: isGeneral(u) ? GENERAL_NAME : u.n, men: typeOf(u.t).men });

  // The main armies take the first ids, their units the ones after. Then the second armies, then the garrisons.
  const seats = FACTIONS.flatMap(faction => land.posts[faction].slice(0, 1).filter(p => p.seat).map(({ hex }) => ({ faction, hex })));
  let nextId = seats.length + 1;
  seats.forEach(({ faction, hex }, i) => armies.push({ id: i + 1, faction, name: UNNAMED, hex, left: rested(faction), units: inOrder(list(faction).map(u => fresh(0, u))).map(u => ({ ...u, id: nextId++ })) }));
  for (const faction of FACTIONS) for (const { hex } of land.posts[faction].filter(p => !p.seat)) {
    const units = picked(list(faction), SECOND_ARMY);
    if (units.length) armies.push({ id: nextId++, faction, name: UNNAMED, hex, left: rested(faction), units: units.map(u => fresh(nextId++, u)) });
  }
  for (const p of land.places) {
    if (p.kind !== 'capital' || !p.size) continue;
    const kinds = GARRISON_KINDS.slice(0, garrisonSize(p)), first = (k: string) => list(p.home).find(u => typeOf(u.t).cls === k), seen = new Map<string, number>();
    const units = kinds.flatMap(k => { const u = first(k), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return u ? [fresh(nextId++, { t: u.t, n: `${p.name} ${GARRISON_NAMES[k]}${n > 1 ? ` ${n}` : ''}` })] : []; });
    if (units.length) garrisons[p.id] = units;
  }
  const s: CampaignState = { seed: o.seed, rng: o.seed >>> 0, turn: 1, player: o.faction, ...(o.heir && { heir: o.heir }), regions, towns, armies, garrisons, nextId, won: 0, lost: 0, renamed: [], ...(o.peace && { relations: {} }) };
  return withEconomy(land, { ...s, explored: explore(land, s) });
}

/** How many units a place's garrison has at the start. A steward never takes out more than what is over this. */
export const garrisonSize = (p: Place): number => (p.kind === 'capital' && p.size ? GARRISON_UNITS[p.size] + (p.seat ? GARRISON_SEAT : 0) : 0);

/** One unit of the list for each kind asked for, in the order of the list, none of them twice. */
function picked(list: readonly ArmySlot[], kinds: readonly string[]): ArmySlot[] {
  const left = [...list];
  return kinds.flatMap(k => { const i = left.findIndex(u => typeOf(u.t).cls === k); return i < 0 ? [] : left.splice(i, 1); });
}
