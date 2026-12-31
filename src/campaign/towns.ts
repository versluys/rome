// Founding towns (#316; Eric, Dec 25: "Land men at a harbor without a town and pay coin; a small town starts there").
// While it is being built a town is only a line in `founded` of the state. When it stands it gets a holder in `towns`, and from
// then on it is a place like any other: `Land.of` puts it among them, so nothing else has to know that it was founded.
import { FACTION_NAMES, type CampaignArmy, type CampaignOrder, type CampaignState, type FoundedTown, type SiteView } from '../shared/campaign';
import { aboard, enemies, isGeneral, men, menOf, withArmy } from './armies';
import { pay } from './economy';
import { sitesOf, townAt, type Land } from './land';
import type { News } from './news';
import { friends } from './places';
import { pick } from './ranks';
import { FOUND } from './rules';
import { eyes } from './sight';
import type { Port } from './water';
import { purseOf } from './sides';

const [LEAST, MOST] = FOUND.men;
const turns = (n: number): string => (n === 1 ? '1 turn' : `${n} turns`);

/** The state with other building sites and founded towns, by id. With none there is no list, so a campaign without them stays as it always was. */
function withFounded(s: CampaignState, all: Readonly<Record<string, FoundedTown>>): CampaignState {
  const { founded: _, ...rest } = s, ids = Object.keys(all).sort();
  return ids.length ? { ...rest, founded: Object.fromEntries(ids.map(id => [id, all[id]!])) } : rest;
}
/** What is being built at a harbor, and stands not yet. */
const buildingAt = (s: CampaignState, p: Port): FoundedTown | undefined => (s.towns[p.id] === undefined ? s.founded?.[p.id] : undefined);

/** Why nobody can found a town where this army stands, whoever would settle. */
function noSite(l: Land, s: CampaignState, a: CampaignArmy): string | Port {
  const here = l.placeAt.get(a.hex), p = l.water.portAt.get(a.hex), foe = s.armies.find(x => x.hex === a.hex && enemies(x.faction, a.faction));
  if (here) return `${here.name} stands here already.`;
  if (!p) return `The ${a.name} is at no harbor. A town can be founded only at a harbor that has none.`;
  if (p.town) return `${p.name} is the harbor of ${p.town.name}. A new town needs a harbor that has none.`;
  if (!sitesOf(l).includes(p)) return 'There is no ground for a town there.';
  if (buildingAt(s, p)) return 'A town is being built there already.';
  return foe ? `The ${foe.name} stands there too.` : p;
}
const poor = (s: CampaignState, a: CampaignArmy): string | undefined => { const { coin } = purseOf(s, a.faction); return coin < FOUND.coin ? `A town costs ${FOUND.coin} coin, and you have ${coin}.` : undefined; };
/** Which units of an army may settle, and why it can found no town with them. No type has more than MOST men, so with LEAST men in all some of the units always do. */
function settlers(s: CampaignState, a: CampaignArmy): { units: readonly number[]; ok: true | string } {
  const able = a.units.filter(u => !isGeneral(u)), n = menOf({ units: able });
  const why = !able.length ? 'A general and his guard do not settle.' : n < LEAST ? `It takes ${LEAST} settlers, and the ${a.name} has ${n}.` : poor(s, a);
  return { units: able.map(u => u.id), ok: why ?? true };
}
const atSea = (s: CampaignState, a: CampaignArmy): string => `The ${a.name} is aboard the ${s.fleets!.find(f => f.army?.id === a.id)!.name}. Bring it ashore first.`;

/** The order `found`, for any faction's army. Words when refused. */
export function found(l: Land, s: CampaignState, a: CampaignArmy, ids: readonly number[], news: News): CampaignState | string {
  if (aboard(s).some(x => x.id === a.id)) return atSea(s, a);
  const p = noSite(l, s, a), got = pick(a.units, ids, `in the ${a.name}`);
  if (typeof p === 'string') return p;
  if (typeof got === 'string') return got;
  if (got.out.some(isGeneral)) return 'A general and his guard do not settle. Pick other units.';
  const n = menOf({ units: got.out }), short = poor(s, a), name = townAt(l, p).name;
  if (n < LEAST || n > MOST) return `It takes ${LEAST} to ${MOST} settlers. The units you picked have ${n}.`;
  if (short) return short;
  const next = withFounded(pay(withArmy(s, a.id, { units: got.stay }), a.faction, -FOUND.coin), { ...s.founded, [p.id]: { by: a.faction, ready: s.turn + FOUND.turns } });
  if (a.faction === s.player) news.add({
    kind: 'town', town: 'begun', hex: p.hex, ...(got.stay.length && { army: a.id }),
    text: `${got.stay.length ? `${men(n)} leave the ${a.name}` : `The ${a.name} lays down its arms`} to build a town: ${name}. It stands in ${turns(FOUND.turns)}, if no enemy comes there first.`,
  });
  return next;
}

/** At the start of a turn: towns that are ready stand. Also the land with them in it, which everything after this has to use. */
export function rise(l: Land, start: CampaignState, news: News): { l: Land; s: CampaignState } {
  const up = sitesOf(l).filter(p => { const b = buildingAt(start, p); return b && b.ready <= start.turn; });
  if (!up.length) return { l, s: start };
  const s: CampaignState = { ...start, towns: { ...start.towns, ...Object.fromEntries(up.map(p => [p.id, start.founded![p.id]!.by])) } }, grown = l.of(s);
  news.onto(grown, s);
  for (const p of up) {
    const { by } = s.founded![p.id]!, { id, name } = townAt(l, p);
    if (by === s.player) news.add({ kind: 'town', town: 'stands', hex: p.hex, place: id, text: `Your new town ${name} stands.${s.armies.some(a => a.faction === by && a.hex === p.hex) ? '' : ' Nobody guards it yet.'}` });
    else if (news.knows(p.hex)) news.add({ kind: 'town', town: 'stands', hex: p.hex, place: id, text: `${FACTION_NAMES[by]} has a new town: ${name}.` });
  }
  return { l: grown, s };
}

/**
 * An army has been in these hexes, one after the other. What another faction was building in one of them is destroyed, also
 * when the army only passed through. Whatever moves an army has to ask this: a march, a flight, a battle won, a landing.
 */
export function trample(l: Land, start: CampaignState, a: CampaignArmy, hexes: readonly string[], news: News): CampaignState {
  if (!start.founded) return start;
  let s = start;
  for (const h of hexes) {
    const p = l.water.portAt.get(h), b = p && buildingAt(s, p);
    if (!p || !b || !enemies(b.by, a.faction) || friends(l, s, b.by, a.faction)) continue;
    const { [p.id]: _, ...rest } = s.founded!, { name } = townAt(l, p), see = a.faction === s.player || !!eyes(l, s)(h);
    s = withFounded(s, rest);
    if (b.by === s.player) news.add({ kind: 'town', town: 'lost', hex: h, ...(see && { army: a.id }), text: `${see ? `The ${a.name} destroys` : 'Enemies destroy'} your town ${name} before it is built. The coin and the settlers are lost.` });
    else if (see) news.add({ kind: 'town', town: 'lost', hex: h, army: a.id, text: `The ${a.name} destroys a town that ${FACTION_NAMES[b.by]} was building: ${name}.` });
  }
  return s;
}

/** The harbors the player has found where a town could be founded or is being built. Of another faction's building he is told only while he sees the hex. */
export function sites(l: Land, s: CampaignState, known: ReadonlySet<string>): SiteView[] {
  const see = eyes(l, s), at = (all: readonly CampaignArmy[], hex: string): CampaignArmy[] => all.filter(a => a.faction === s.player && a.hex === hex);
  return sitesOf(l).filter(p => known.has(p.hex)).map((p): SiteView => {
    const b = buildingAt(s, p), base = { id: p.id, name: townAt(l, p).name, hex: p.hex, region: p.region };
    if (b && (b.by === s.player || see(p.hex))) return { ...base, building: { by: b.by, turns: b.ready - s.turn } };
    const ashore = at(s.armies, p.hex).map(a => { const site = noSite(l, s, a), { units, ok } = settlers(s, a); return { army: a.id, units, ok: typeof site === 'string' ? site : ok }; });
    const afloat = (s.fleets ?? []).filter(f => f.hex === p.hex).flatMap(f => at(f.army ? [{ ...f.army, hex: f.hex }] : [], p.hex)).map(a => ({ army: a.id, units: settlers(s, a).units, ok: atSea(s, a) }));
    return { ...base, offer: { coin: FOUND.coin, men: FOUND.men, turns: FOUND.turns, armies: [...ashore, ...afloat] } };
  });
}
/** One of the player's armies, also one that is still aboard. */
export const afloat = (s: CampaignState, id: number): CampaignArmy | undefined => aboard(s).find(a => a.id === id && a.faction === s.player);
