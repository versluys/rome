// A new campaign: who holds what, and one army for each faction at its capital.
import { ARMIES } from '../data/units';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, seasonOf, type CampaignArmy, type CampaignState, type CampaignUnit, type CampaignWorld, type NewCampaign } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { reach } from '../shared/march';
import { isGeneral, typeOf } from './armies';
import { explore } from './ground';
import { apart, type Land } from './land';
import { GENERAL_NAME, SCOUT_UNITS, SCOUTS_OF, SCOUTS_OUT, SCOUTS_ROOM_PERCENT, SLIP_MOST, START_LIST } from './rules';

/** Throws, in plain words, when the choices are not allowed: the contract gives a new game no other way to refuse. */
export function newGame(world: CampaignWorld, land: Land, o: NewCampaign): CampaignState {
  if (!FACTIONS.includes(o.faction)) throw new Error('Pick one of the four factions.');
  if (!Number.isSafeInteger(o.seed)) throw new Error('The seed of a campaign has to be a whole number.');
  if (o.faction === 'valley' && !(o.heir && Object.hasOwn(HEIR_NAMES, o.heir))) throw new Error(`${FACTION_NAMES.valley} needs an heir: ${Object.values(HEIR_NAMES).join(', ')}.`);
  if (o.faction !== 'valley' && o.heir) throw new Error(`Only ${FACTION_NAMES.valley} picks an heir.`);

  const regions: Record<string, FactionCode> = {}, towns: Record<string, FactionCode> = {};
  for (const r of world.regions.regions) regions[r.id] = r.faction;
  for (const t of world.settlements.towns) {
    const owner = regions[t.region];
    if (!owner) throw new Error(`${t.name} is in a region that is not on the map: ${t.region}.`);
    towns[t.id] = owner;
  }

  // Armies take the first ids, their units the ones after.
  const seats = FACTIONS.flatMap(faction => { const seat = world.regions.regions.find(r => r.seat && r.faction === faction); return seat ? [{ faction, hex: seat.hex }] : []; });
  let nextId = seats.length + 1;
  const armies: CampaignArmy[] = seats.map(({ faction, hex }, i) => {
    const list = ARMIES[START_LIST[faction].list].units, units: CampaignUnit[] = [...list.filter(isGeneral), ...list.filter(u => !isGeneral(u))]
      .map(u => ({ id: nextId++, t: u.t, name: isGeneral(u) ? GENERAL_NAME : u.n, men: typeOf(u.t).men }));
    return { id: i + 1, faction, name: `${FACTION_NAMES[faction]} army`, hex, left: land.full, units };
  });
  const scouts = scoutingParty(world, land, armies.find(a => a.faction === o.faction), nextId); // STAND-IN
  if (scouts) { armies.push(scouts); nextId += 1 + scouts.units.length; }
  const s: CampaignState = { seed: o.seed, rng: o.seed >>> 0, turn: 1, player: o.faction, ...(o.heir && { heir: o.heir }), regions, towns, armies, nextId, won: 0, lost: 0 };
  return { ...s, explored: explore(land, s) };
}

// ---- STAND-IN SCOUTS, until recruiting in spiral 2 (#286). See rules.ts. ----
/**
 * A small army of another faction for the player to chase, or nothing when the map has no place for it. It
 * stands in the hex cheapest to march to of those SCOUTS_OUT from his capital that he can reach in the first
 * turn, not in a town or on a pass, with open ground round it. It takes the ids after everybody else's.
 */
function scoutingParty(world: CampaignWorld, land: Land, his: CampaignArmy | undefined, id: number): CampaignArmy | undefined {
  if (!his) return undefined;
  const faction = SCOUTS_OF[his.faction], list = ARMIES[START_LIST[faction].list].units, towns = new Set(world.settlements.towns.map(t => t.hex)), ground = [...land.map.parts.keys()];
  const disc = 3 * SLIP_MOST * (SLIP_MOST + 1) + 1, room = (hex: string): boolean => ground.filter(h => apart(h, hex) <= SLIP_MOST).length * 100 >= disc * SCOUTS_ROOM_PERCENT;
  const near = [...reach(land.map, his.hex, land.map.rules.allowance, { season: seasonOf(1), faction: his.faction })]
    .filter(([h]) => apart(h, his.hex) === SCOUTS_OUT && !towns.has(h) && !land.map.snow.has(h)).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const hex = near.find(([h]) => room(h))?.[0], units = SCOUT_UNITS.flatMap(cls => list.find(u => typeOf(u.t).cls === cls) ?? []);
  return hex && units.length ? { id, faction, name: `${FACTION_NAMES[faction]} scouting party`, hex, left: land.full, units: units.map((u, i) => ({ id: id + 1 + i, t: u.t, name: u.n, men: typeOf(u.t).men })) } : undefined;
}
