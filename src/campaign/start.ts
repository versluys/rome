// A new campaign: who holds what, and one army for each faction at its capital.
import { ARMIES } from '../data/units';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, type CampaignArmy, type CampaignState, type CampaignUnit, type CampaignWorld, type NewCampaign } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { isGeneral, typeOf } from './armies';
import type { Land } from './land';
import { GENERAL_NAME, START_LIST } from './rules';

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
  return { seed: o.seed, rng: o.seed >>> 0, turn: 1, player: o.faction, ...(o.heir && { heir: o.heir }), regions, towns, armies, nextId, won: 0, lost: 0 };
}
