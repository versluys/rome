// A new campaign: who holds what, a main army for each faction at its seat, a smaller one at the border, and the
// garrisons of the capitals.
import type { ArmySlot } from '../shared/battle';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, seasonOf, type CampaignArmy, type CampaignState, type CampaignUnit, type NewCampaign, type PlaceId } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { reach } from '../shared/march';
import { freshName, inOrder, isGeneral, typeOf } from './armies';
import { withEconomy } from './economy';
import { explore } from './ground';
import { apart, type Land, type Place } from './land';
import { GARRISON_KINDS, GARRISON_NAMES, GARRISON_SEAT, GARRISON_UNITS, GENERAL_NAME, SCOUT_UNITS, SCOUTS_NAME, SCOUTS_OF, SCOUTS_OUT, SCOUTS_ROOM_PERCENT, SECOND_ARMY, SLIP_MOST, START_LIST } from './rules';

/** Throws, in plain words, when the choices are not allowed: the contract gives a new game no other way to refuse. */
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
  seats.forEach(({ faction, hex }, i) => armies.push({ id: i + 1, faction, name: `${FACTION_NAMES[faction]} army`, hex, left: rested(faction), units: inOrder(list(faction).map(u => fresh(0, u))).map(u => ({ ...u, id: nextId++ })) }));
  for (const faction of FACTIONS) for (const { hex } of land.posts[faction].filter(p => !p.seat)) {
    const units = picked(list(faction), SECOND_ARMY);
    if (units.length) armies.push({ id: nextId++, faction, name: freshName({ armies }, faction), hex, left: rested(faction), units: units.map(u => fresh(nextId++, u)) });
  }
  for (const p of land.places) {
    if (p.kind !== 'capital' || !p.size) continue;
    const kinds = GARRISON_KINDS.slice(0, garrisonSize(p)), first = (k: string) => list(p.home).find(u => typeOf(u.t).cls === k), seen = new Map<string, number>();
    const units = kinds.flatMap(k => { const u = first(k), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return u ? [fresh(nextId++, { t: u.t, n: `${p.name} ${GARRISON_NAMES[k]}${n > 1 ? ` ${n}` : ''}` })] : []; });
    if (units.length) garrisons[p.id] = units;
  }
  const scouts = scoutingParty(land, armies.find(a => a.faction === o.faction), nextId); // STAND-IN
  if (scouts) { armies.push(scouts); nextId += 1 + scouts.units.length; }
  const s: CampaignState = { seed: o.seed, rng: o.seed >>> 0, turn: 1, player: o.faction, ...(o.heir && { heir: o.heir }), regions, towns, armies, garrisons, nextId, won: 0, lost: 0 };
  return withEconomy(land, { ...s, explored: explore(land, s) });
}

/** How many units a place's garrison has at the start. A steward never takes out more than what is over this. */
export const garrisonSize = (p: Place): number => (p.kind === 'capital' && p.size ? GARRISON_UNITS[p.size] + (p.seat ? GARRISON_SEAT : 0) : 0);

/** One unit of the list for each kind asked for, in the order of the list, none of them twice. */
function picked(list: readonly ArmySlot[], kinds: readonly string[]): ArmySlot[] {
  const left = [...list];
  return kinds.flatMap(k => { const i = left.findIndex(u => typeOf(u.t).cls === k); return i < 0 ? [] : left.splice(i, 1); });
}

// ---- STAND-IN SCOUTS, until recruiting in spiral 2 (#286). See rules.ts. ----
/**
 * A small army of another faction for the player to chase, or nothing when the map has no place for it. It
 * stands in the hex cheapest to march to of those SCOUTS_OUT from his capital that he can reach in the first
 * turn, not in a town or on a pass, with open ground round it. It takes the ids after everybody else's.
 */
function scoutingParty(land: Land, his: CampaignArmy | undefined, id: number): CampaignArmy | undefined {
  if (!his) return undefined;
  const faction = SCOUTS_OF[his.faction], list = START_LIST[faction].units, ground = [...land.map.parts.keys()];
  const disc = 3 * SLIP_MOST * (SLIP_MOST + 1) + 1, room = (hex: string): boolean => ground.filter(h => apart(h, hex) <= SLIP_MOST).length * 100 >= disc * SCOUTS_ROOM_PERCENT;
  const near = [...reach(land.map, his.hex, land.map.rules.allowance, { season: seasonOf(1), faction: his.faction })]
    .filter(([h]) => apart(h, his.hex) === SCOUTS_OUT && !land.placeAt.has(h) && !land.map.snow.has(h)).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const hex = near.find(([h]) => room(h))?.[0], units = SCOUT_UNITS.flatMap(cls => list.find(u => typeOf(u.t).cls === cls) ?? []);
  return hex && units.length ? { id, faction, name: `${FACTION_NAMES[faction]} ${SCOUTS_NAME}`, hex, left: 0, units: units.map((u, i) => ({ id: id + 1 + i, t: u.t, name: u.n, men: typeOf(u.t).men })) } : undefined;
}
