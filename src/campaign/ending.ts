// How a campaign ends (Eric, Dec 26, #344). Looked at after every order, once no battle waits:
//   - Another faction is out when its seat is another's and it has no general in the field. Its cities stand alone from then on:
//     they keep their garrisons, send nobody out, and anybody can take them.
//   - The player has won with WIN.regions regions, his own seat among them, and another faction out: a
//     beaten brother or sister does not count (Eric, Dec 31, #419), nor the council. Or with his faction's own
//     goal: the place, his seat and WIN.withGoal regions. He may play on.
//   - An heir in the civil war wins only by such a goal, and his is Gabriel (Eric, Jan 1, #419).
//   - An heir who gave up the throne for him counts with him, and he cannot win while he has given up his own (#427). He claims it again by war with them, or by taking Gabriel.
//   - The player has lost when he holds no capital and has no army left. Men inside a town of his still count: they can march out.
// Computer factions do not win.
import { FACTION_NAMES, sidesOf, type CampaignState, type Standing, type SideId } from '../shared/campaign';
import { prize } from './aims';
import { aboard, inOrder, isGeneral } from './armies';
import { withGrowing, withWork } from './built';
import { change } from './economy';
import type { Land } from './land';
import type { News } from './news';
import { garrisonOf, holderOf, withGarrison } from './places';
import { parted, under } from './peace';
import { WIN } from './rules';
import { kin, seatOf } from './sides';
import { claimAt } from './throne';

/** Eliminated, or for the player: lost. */
export const isOut = (s: CampaignState, f: SideId): boolean => s.out?.[f] !== undefined;
const regionsOf = (s: CampaignState, f: SideId): number => Object.values(s.regions).filter(x => x === f).length;
const hasSeat = (l: Land, s: CampaignState, f: SideId): boolean => { const p = seatOf(l, s, f); return !!p && holderOf(s, p) === f; };
const armiesOf = (s: CampaignState, f: SideId) => [...s.armies, ...aboard(s)].filter(a => a.faction === f);

/** Its seat was captured and nobody leads it in the field. A general behind the walls of a city does not count. */
const fallen = (l: Land, s: CampaignState, f: SideId): boolean => !!seatOf(l, s, f) && !hasSeat(l, s, f) && !armiesOf(s, f).some(a => a.units.some(isGeneral));
const noCapital = (s: CampaignState, f: SideId): boolean => !regionsOf(s, f);
const beaten = (l: Land, s: CampaignState): boolean => noCapital(s, s.player) && !armiesOf(s, s.player).length && !l.places.some(p => holderOf(s, p) === s.player && garrisonOf(s, p.id).length);

function won(l: Land, s: CampaignState): 'regions' | 'goal' | null {
  // Whoever gave up the throne cannot win it. The land of those who gave up theirs for him counts as his (#427).
  const f = s.player, { own, allies } = under(s, f), n = own + allies, goal = prize(l, s);
  if (!hasSeat(l, s, f) || s.yielded?.[f]) return null;
  if (n >= WIN.withGoal && goal?.holder === f) return 'goal';
  return !goal?.only && n >= WIN.regions && sidesOf(s).some(x => x !== f && !kin(x, f) && isOut(s, x)) ? 'regions' : null;
}

/** A faction is out. Armies in a city of its own go inside, all others scatter, and its ships, caravans, building sites and trainings are gone. */
function dissolve(l: Land, start: CampaignState, f: SideId): CampaignState {
  let s = start;
  for (const a of start.armies) {
    const p = a.faction === f ? l.placeAt.get(a.hex) : undefined;
    if (p && holderOf(s, p) === f) s = withGarrison(s, p.id, inOrder([...garrisonOf(s, p.id), ...a.units]));
  }
  s = { ...s, armies: s.armies.filter(a => a.faction !== f), out: { ...s.out, [f]: s.turn } };
  if (s.fleets) { const { fleets, ...rest } = s, left = fleets.filter(x => x.faction !== f); s = left.length ? { ...rest, fleets: left } : rest; }
  if (s.shipyards) { const { shipyards, ...rest } = s, left = shipyards.filter(x => x.faction !== f); s = left.length ? { ...rest, shipyards: left } : rest; }
  if (s.aims) { const { aims, ...rest } = s, left = Object.fromEntries(Object.entries(aims).filter(([x]) => x !== f)); s = Object.keys(left).length ? { ...rest, aims: left } : rest; }
  if (s.founded) { const { founded, ...rest } = s, left = Object.fromEntries(Object.entries(founded).filter(([id, x]) => s.towns[id] !== undefined || x.by !== f)); s = Object.keys(left).length ? { ...rest, founded: left } : rest; }
  if (!s.economy) return s;
  const own = l.places.filter(p => holderOf(s, p) === f), ids = new Set(own.map(p => p.id));
  s = own.reduce((x, p) => withGrowing(withWork(x, p, undefined), p, undefined), change(s, { training: s.economy.training.filter(t => !ids.has(t.place)) }));
  const { caravans, ...e } = s.economy!;
  if (caravans) { const left = caravans.filter(c => c.from !== f && c.to !== f); s = { ...s, economy: left.length ? { ...e, caravans: left } : e }; }
  return s;
}

/** After an order: who is out, what became of the player's seat, and whether the campaign is won or lost. `was` is the state before the order. */
export function judge(l: Land, was: CampaignState, start: CampaignState, news: News): CampaignState {
  if (start.battle || isOut(start, start.player)) return start;
  let s = start;
  const me = s.player, seat = seatOf(l, s, me);
  for (const f of sidesOf(s)) {
    if (f === me || isOut(s, f) || !fallen(l, s, f)) continue;
    s = dissolve(l, s, f);
    for (const x of sidesOf(s)) s = parted(s, f, x);
    const n = regionsOf(s, f), at = seatOf(l, s, f)!;
    news.add({ kind: 'end', end: 'out', faction: f, hex: at.hex, place: at.id, text: `${FACTION_NAMES[f]} is eliminated: ${at.name} has fallen, and no general is left in the field.${n ? ` ${n === 1 ? 'One city still holds' : `${n} cities still hold`} out alone.` : ''}` });
  }
  if (seat && hasSeat(l, was, me) !== hasSeat(l, s, me)) news.add(hasSeat(l, s, me)
    ? { kind: 'end', end: 'seatBack', hex: seat.hex, place: seat.id, text: `${seat.name}, your seat, is yours again.` }
    : { kind: 'end', end: 'seat', hex: seat.hex, place: seat.id, text: `You have lost ${seat.name}, your seat. Without it you cannot win.` });
  if (beaten(l, s)) {
    news.add({ kind: 'end', end: 'lost', faction: me, text: `${FACTION_NAMES[me]} holds no capital and has no army left. The campaign is lost.` });
    return { ...s, out: { ...s.out, [me]: s.turn } };
  }
  if (noCapital(s, me) && !noCapital(was, me)) news.add({ kind: 'end', end: 'lastArmy', text: 'You hold no capital any more. If your last army falls too, the campaign is lost.' });
  const how = s.victory ? null : won(l, s);
  if (!how) return s;
  news.add({ kind: 'end', end: 'won', faction: me, text: how === 'goal' && prize(l, s)?.only ? `${FACTION_NAMES[me]} holds ${prize(l, s)!.name}, and the throne. The campaign is won.` : how === 'goal' ? `${FACTION_NAMES[me]} has reached its goal. The campaign is won.` : `${FACTION_NAMES[me]} holds ${regionsOf(s, me)} of ${l.regionIds.length} regions${under(s, me).allies ? `, and allies hold ${under(s, me).allies} more` : ''}. The campaign is won.` });
  return { ...s, victory: { how, turn: s.turn } };
}

/** How near the player is to either end. */
export function standing(l: Land, s: CampaignState): Standing {
  const me = s.player, seat = seatOf(l, s, me)!, goal = prize(l, s), lost = s.out?.[me];
  return {
    seat: { place: seat.id, name: seat.name, hex: seat.hex, holder: holderOf(s, seat) },
    regions: { now: under(s, me).own + under(s, me).allies, need: WIN.regions, of: l.regionIds.length, ...(under(s, me).allies && { allies: under(s, me).allies }) }, ...(s.yielded?.[me] && { yielded: s.yielded[me] }), ...((claim => claim && { claim })(claimAt(l, s))),
    ...(goal && { goal: { ...goal, need: WIN.withGoal } }),
    rivals: sidesOf(s).filter(f => f !== me).flatMap(faction => {
      const p = seatOf(l, s, faction), out = s.out?.[faction];
      return p ? [{ faction, regions: regionsOf(s, faction), seat: { name: p.name, hex: p.hex, holder: holderOf(s, p) }, ...(out !== undefined && { out }) }] : [];
    }),
    ...(lost === undefined && noCapital(s, me) && { lastArmy: true as const }), ...(s.victory && { victory: s.victory }), ...(lost !== undefined && { lost }),
  };
}
