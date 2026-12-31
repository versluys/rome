// The stewards' ships (#316). A steward wants no war at sea of his own: he builds warships only while the player has
// some, keeps them at one harbor, and goes for a player's fleet near his coast that he can beat.
import { seasonOf, type CampaignFleet, type CampaignState, type SideId } from '../shared/campaign';
import { books, priceOf } from './economy';
import { buildable, canBuild, fleetById, fleetsOf, layKeel, shutIn, withFleet } from './fleets';
import { apart, type Land } from './land';
import type { News } from './news';
import { STEWARD_COIN, STEWARD_FLEET, STEWARD_ODDS_PERCENT, STEWARD_SEA_WATCH } from './rules';
import { sail, sailOn } from './sailing';
import { asOne, beside } from './seabattle';
import { crewEats, shipType, worthOf } from './ships';
import { holds, type Port } from './water';
import { portStartedWith, seatOf, purseOf, staysHome } from './sides';

/** What a faction has afloat and on the stocks, in coin times 100. */
export const navy = (s: CampaignState, f: SideId): number => fleetsOf(s, f).reduce((n, x) => n + worthOf(x), 0) + (s.shipyards ?? []).reduce((n, b) => n + (b.faction === f ? shipType(b.t).coin * 100 : 0), 0);

const QUALITY = { great: 0, good: 1, poor: 2 } as const;
const portsOf = (l: Land, s: CampaignState, f: SideId): Port[] => {
  const seat = seatOf(l, s, f)?.hex;
  return l.water.ports.filter(p => holds(s, p) === f).sort((a, b) => QUALITY[a.quality] - QUALITY[b.quality] || (seat ? apart(a.hex, seat) - apart(b.hex, seat) : 0) || (a.id < b.id ? -1 : 1));
};
/** Where a steward's ships lie: in the mouth he holds, or else in his best harbor, the nearest to his seat of equals. */
export const seaPost = (l: Land, s: CampaignState, f: SideId): Port | undefined => l.water.passages.find(p => holds(s, p.port) === f && portStartedWith(s, p.port) === f)?.port ?? portsOf(l, s, f)[0];

/** At the end of a turn, before the books are closed. Each harbor builds the ships of its people, so a steward who has taken some has several kinds, and Tallas has ships too. */
export function layDown(l: Land, start: CampaignState, f: SideId): CampaignState {
  let s = start;
  const want = Math.min(navy(s, s.player), STEWARD_FLEET * 100);
  if (!want || staysHome(f)) return s;
  for (const p of portsOf(l, s, f)) for (;;) {
    const t = buildable(p)[0]; if (!t) break;
    const b = books(l, s, f), feed = 2 * priceOf(Math.max(0, b.armies + b.ships + b.inside - b.farms + crewEats(t)));
    if (navy(s, f) >= want) return s;
    if (canBuild(l, s, p, t) !== true || purseOf(s, f).coin - shipType(t).coin < STEWARD_COIN.short + feed) break;
    s = layKeel(l, s, p, t);
  }
  return s;
}

/** Every fleet once, by id, when a turn begins: the player's sail on toward their goals, the others do what their steward says. At a sea battle of the player's it stops, and `waiting` names those that have not sailed. Called with them after it, it goes on. */
export function sendOut(l: Land, start: CampaignState, news: News, ids: readonly number[] = (start.fleets ?? []).map(f => f.id)): CampaignState {
  let s = start;
  for (const [i, id] of ids.entries()) {
    if (s.seaBattle) return { ...s, seaBattle: { ...s.seaBattle, waiting: ids.slice(i) } };
    const f = fleetById(s, id);
    if (!f) continue;
    if (f.faction !== s.player) s = command(l, s, f, news);
    else if (f.goal) s = sailOn(l, s, f, news);
  }
  return s.seaBattle ? { ...s, seaBattle: { ...s.seaBattle, waiting: [] } } : s;
}
function command(l: Land, s: CampaignState, f: CampaignFleet, news: News): CampaignState {
  const own = portsOf(l, s, f.faction), beats = (x: CampaignFleet): boolean => worthOf(f) * 100 >= worthOf(asOne(beside(s, x))) * STEWARD_ODDS_PERCENT, post = seaPost(l, s, f.faction);
  // In winter he hunts nobody and brings his ships home.
  const prey = (seasonOf(s.turn) === 'winter' ? [] : fleetsOf(s, s.player)).filter(x => beats(x) && own.some(p => apart(p.hex, x.hex) <= STEWARD_SEA_WATCH)).sort((a, b) => apart(f.hex, a.hex) - apart(f.hex, b.hex) || a.id - b.id);
  for (const to of [...prey.map(x => x.hex), ...(post && post.hex !== f.hex && !shutIn(l, s, post) ? [post.hex] : [])]) { const next = sail(l, s, f, to, news); if (typeof next !== 'string') return fleetById(next, f.id)?.goal ? withFleet(next, f.id, { goal: null }) : next; }
  return s;
}
