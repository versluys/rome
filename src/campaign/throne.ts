// The throne in a treaty (Eric, Dec 31, #427): "The diplomacy should have the option to have the heir give up their rights to the throne for
// something. Could go both ways." Whoever gives it up stays a side of its own and becomes the ally of the other. The ally of the player joins
// his wars, and he names the city it goes for, anybody's: its own generals gather, and march when they expect to win (aims.ts). When the player has given
// up his, the other asks him, and he may stay away. The claim can be taken back by declaring war, or by taking Gabriel (`take` in places.ts), and that is a broken word like any other.
import { FACTION_NAMES, sidesOf, type Call, type CampaignState, type ClaimView, type SideId, type Term } from '../shared/campaign';
import { apart, type Land, type Place } from './land';
import type { News } from './news';
import { allied, atPeace, bound, declare, relationOf, stanceOf, warsOf } from './peace';
import { allies, holderOf } from './places';
import { THRONE } from './rules';
import { startedWith } from './sides';
import { COUNCIL, isHeir } from './story';

/** The state with another city an ally is asked for, or with none. */
export function withCall(s: CampaignState, f: SideId, call: Call | undefined): CampaignState {
  const { called, ...rest } = s, { [f]: _, ...others } = called ?? {}, next = call ? { ...others, [f]: call } : others;
  return Object.keys(next).length ? { ...rest, called: next } : rest;
}

/** Why `by` cannot give up the throne for `to`. */
export function mayYield(s: CampaignState, by: SideId, to: SideId): true | string {
  const me = s.player, who = (f: SideId, one: string, other: string): string => (f === me ? `You ${one}` : `${FACTION_NAMES[f]} ${other}`);
  if (!isHeir(by) || !isHeir(to) || !sidesOf(s).includes(by) || !sidesOf(s).includes(to)) return 'Only the heirs have a claim to the throne.';
  for (const f of [by, to]) if (s.yielded?.[f]) return `${who(f, 'have', 'has')} given up the throne already.`;
  const own = Object.entries(s.yielded ?? {}).find(([, x]) => x === by)?.[0] as SideId | undefined;
  return own ? `${FACTION_NAMES[own]} gave up the throne for ${by === me ? 'you, and you cannot give it away' : `${FACTION_NAMES[by]}, who cannot give it away`}.` : true;
}

/**
 * Why an ally cannot go for a city. It may be anybody's but `by`'s own or another ally's (Eric, Dec 31: "This allows for more backstabbing and treason"):
 * the ally declares war for it when its army is ready to go, also on those it has given its word, and `by` need not be at war with them himself.
 */
export function mayCall(l: Land, s: CampaignState, f: SideId, by: SideId, p: Place | undefined): true | string {
  const name = FACTION_NAMES[f];
  if (s.yielded?.[f] !== by || s.out?.[f] !== undefined) return `${name} is not your ally.`;
  if (!p || p.kind !== 'capital') return 'Pick a city.';
  const g = holderOf(s, p), whose = FACTION_NAMES[g];
  if (g === f) return `${name} holds ${p.name}.`;
  if (g === by) return `${p.name} is yours.`;
  return allied(s, f, g) ? `${whose} is ${by === s.player ? 'your' : 'their'} ally too.` : true;
}

/** The player's order: this city, or none any more. */
export function call(l: Land, s: CampaignState, f: SideId, place: string | null, news: News): CampaignState | string {
  if (place === null) return s.called?.[f]?.by === s.player ? withCall(s, f, undefined) : `You have named no city to ${FACTION_NAMES[f]}.`;
  const p = l.placeById.get(place), ok = mayCall(l, s, f, s.player, p);
  if (ok !== true) return ok;
  news.add({ kind: 'treaty', treaty: 'envoy', faction: f, on: s.player, hex: p!.hex, text: `You ask ${FACTION_NAMES[f]} to take ${p!.name}.` });
  return withCall(s, f, { place: p!.id, by: s.player, since: s.turn });
}

/** When a turn begins: an ally joins the wars of the one it gave up the throne for, and what was asked for is done, or no longer to be had. */
export function keepOaths(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  const me = s.player;
  for (const [y, x] of Object.entries(start.yielded ?? {}) as [SideId, SideId][]) {
    if (y !== me) for (const z of warsOf(s, x)) if (z !== y && stanceOf(s, y, z) !== 'war' && relationOf(s, y, z)?.war === undefined && !bound(s, y, z) && !allies(l, s, y, z)) s = declare(s, y, z, news);
    const c = s.called?.[y], p = c && l.placeById.get(c.place), other = FACTION_NAMES[y === me ? x : y], tell = (treaty: 'yes' | 'no' | 'over' | 'offer', at: Place, text: string): void => news.add({ kind: 'treaty', treaty, faction: y === me ? x : y, on: me, hex: at.hex, text });
    if (c && p) {
      const g = holderOf(s, p);
      if (g === x || g === y) {
        s = withCall(s, y, undefined);
        if (y === me) tell('yes', p, `${p.name} is taken. ${other} thanks you for your help.`);
        else if (g === y) tell('yes', p, `${other} holds ${p.name} now, as you asked.`);
      } else if (y !== me) {
        const ok = mayCall(l, s, y, x, p);
        if (ok !== true) { s = withCall(s, y, undefined); tell('over', p, `${other} no longer goes for ${p.name}. ${ok}`); }
      } else if (atPeace(s, me, g)) s = withCall(s, y, undefined);
      else if (!c.came && s.armies.some(a => a.faction === me && apart(a.hex, p.hex) <= THRONE.near)) s = withCall(s, y, { ...c, came: true });
      else if (s.turn - c.since >= THRONE.waits) {
        s = withCall(s, y, undefined);
        if (!c.came) { s = { ...s, slighted: { ...s.slighted, [x]: s.turn } }; tell('no', p, `You did not go to ${p.name} when ${other} asked you. That will be remembered for three years.`); }
      }
    }
    // Who holds the player's claim asks him for the city it has just set its mind on.
    const aim = y === me && !s.called?.[me] ? s.aims?.[x] : undefined, at = aim && l.placeById.get(aim.place);
    if (at && at.kind === 'capital' && s.turn - aim.since <= 1 && holderOf(s, at) !== me && !atPeace(s, me, holderOf(s, at))) {
      s = withCall(s, me, { place: at.id, by: x, since: s.turn });
      tell('offer', at, `${other} marches on ${at.name} and asks you to come.`);
    }
  }
  return s;
}

/** The city that makes the throne his again, for a player who gave it up and does not hold it. */
export function claimAt(l: Land, s: CampaignState): ClaimView | undefined {
  const p = s.yielded?.[s.player] ? l.places.find(x => x.kind === 'capital' && x.key === COUNCIL.seat) : undefined;
  return p && holderOf(s, p) !== s.player ? { place: p.id, name: p.name, hex: p.hex, holder: holderOf(s, p) } : undefined;
}

/** The throne in an offer between the player and `f`, in words. */
export const throneWords = (s: CampaignState, x: Extract<Term, { t: 'throne' }>): string => (x.by === s.player ? 'You give up the throne and become their ally' : 'They give up the throne and become your ally');
