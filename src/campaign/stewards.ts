// The stewards, who run the factions nobody plays until Phase 5 (Eric, Dec 23: "defend, and retake lost ground").
// A few simple rules, and no wars of their own. They know where everybody is.
//   1. While an enemy too strong for it is near its post, an army stays at its post or goes back there.
//   2. It marches at an enemy army in its faction's land that it can beat, or at a place the player has taken from
//      them, whichever is nearer by march.
//   3. With neither it finishes the march it has begun, and then goes back to its post.
//   4. Men who fled into a capital or were trained there come out again as an army when enough of them are there and nobody stops them.
import { FACTIONS, type CampaignArmy, type CampaignState } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { reach } from '../shared/march';
import { inOrder, isGeneral, menOf, strongest, whoMarches, withArmy, withoutArmy } from './armies';
import type { Block } from './blocks';
import { apart, type Land, type Place } from './land';
import { walk } from './marching';
import type { News } from './news';
import { asArmy, asOne, garrisonOf, holderOf, sideOf, withGarrison } from './places';
import { newArmy } from './ranks';
import { ARMY_UNITS, SCOUTS_NAME, START_LIST, STEWARD_ODDS_PERCENT, STEWARD_SALLY, STEWARD_TURNS, STEWARD_WATCH } from './rules';
import { garrisonSize } from './start';

type Men = Parameters<typeof menOf>[0];
/** Enough men to try it. */
const beats = (a: Men, foe: Men): boolean => menOf(a) * 100 >= menOf(foe) * STEWARD_ODDS_PERCENT;
/** The scouts of a campaign saved before Dec 24, 2026 wait where they are to be chased. */
const scouts = (a: CampaignArmy): boolean => a.name.endsWith(SCOUTS_NAME);

/** Where an army belongs: the first of a faction's at its seat, the second at the border, the others at the seat. Its seat, or any capital it still has, when that one is lost. */
export function postOf(l: Land, s: CampaignState, a: CampaignArmy): Place | undefined {
  const n = s.armies.filter(x => x.faction === a.faction && !scouts(x)).findIndex(x => x.id === a.id), posts = l.posts[a.faction], held = (p: Place | undefined) => p && holderOf(s, p) === a.faction;
  return [posts[n], posts[0], ...l.places.filter(p => p.kind === 'capital')].find(held);
}

/** Where a steward sends an army, best first. Empty when it stays where it is. */
export function orders(l: Land, s: CampaignState, a: CampaignArmy): string[] {
  if (scouts(a)) return a.goal ? [a.goal] : [];
  const f: FactionCode = a.faction, his = s.armies.filter(x => x.faction === s.player), post = postOf(l, s, a), back = post && post.hex !== a.hex ? [post.hex] : [];
  const best = (hex: string): CampaignArmy | undefined => strongest(his.filter(y => y.hex === hex));
  // Only an army can march on his post. When he goes for one that is in its city, he has the garrison against him too.
  const strong = (hex: string): boolean => { const x = best(hex); return !!x && !beats(a, asOne(sideOf(l, s, x))); };
  if (post && his.some(x => apart(x.hex, post.hex) <= STEWARD_WATCH && !beats(a, best(x.hex)!))) return back;

  const homeOf = (hex: string): boolean => { const r = l.regionOf.get(hex); return !!r && (s.regions[r] === f || l.placeById.get(`capital:${r}`)?.home === f); };
  const inside = new Set(his.filter(x => homeOf(x.hex)).map(x => x.hex)), lost = l.places.filter(p => p.home === f && holderOf(s, p) === s.player && (p.kind === 'capital' || s.regions[p.region] === f) && beats(a, asArmy(s, p))).map(p => p.hex);
  const aims = [...new Set([...inside, ...lost])].filter(h => !strong(h));
  if (aims.length) {
    const who = whoMarches(s, a), cost = reach(l.map, a.hex, Infinity, who), far = (h: string): number => cost.get(h) ?? Infinity, most = STEWARD_TURNS * l.map.rules.allowance;
    const near = aims.filter(h => far(h) < Infinity && (lost.includes(h) || far(h) <= most)).sort((x, y) => far(x) - far(y) || (x < y ? -1 : 1));
    // What it is already after comes first, so that it never turns to and fro between two of the same distance.
    if (near.length) return [...new Set([...near.filter(h => h === a.goal), ...near, ...back])];
  }
  return a.goal && a.goal !== a.hex && !strong(a.goal) ? [a.goal, ...back] : back;
}

/** One army's turn. */
export function steer(l: Land, s: CampaignState, a: CampaignArmy, news: News): CampaignState {
  const dares = (b: Block): boolean => b.army.faction !== s.player || beats(a, asOne(b.side));
  for (const to of orders(l, s, a)) { const next = walk(l, s, a, to, news, dares); if (next) return next; }
  return a.goal ? withArmy(s, a.id, { goal: null }) : s;
}

/** Men over the starting garrison leave a capital as an army. They march next turn. */
export function comeOut(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const f of FACTIONS) for (const p of l.places) {
    if (f === s.player || p.kind !== 'capital' || holderOf(s, p) !== f) continue;
    const inside = garrisonOf(s, p.id), stay = inside.filter(u => !isGeneral(u)).slice(0, garrisonSize(p)), out = inside.filter(u => !stay.includes(u)).slice(0, ARMY_UNITS);
    if (!out.length || menOf({ units: out }) < STEWARD_SALLY) continue;
    if (s.armies.some(x => x.faction === s.player && apart(x.hex, p.hex) <= STEWARD_WATCH && !beats({ units: out }, x))) continue;
    s = newArmy(withGarrison(s, p.id, inside.filter(u => !out.includes(u))), f, p.hex, 0, out).state;
  }
  return s;
}

/** Two armies of a faction in one of its capitals become one, as long as it is no bigger than the one it started with. The one with a general, or else the older, takes in the other. */
export function gather(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const { id } of start.armies) {
    const a = s.armies.find(x => x.id === id), p = a && l.placeAt.get(a.hex);
    if (!a || a.faction === s.player || scouts(a) || !p || holderOf(s, p) !== a.faction) continue;
    for (const b of s.armies.filter(x => x.id > a.id && x.hex === a.hex && x.faction === a.faction && !scouts(x))) {
      const now = s.armies.find(x => x.id === id);
      if (!now) break; // it went into a younger army with a general, which takes in the rest when its turn comes
      const [into, from] = !now.units.some(isGeneral) && b.units.some(isGeneral) ? [b.id, a.id] : [a.id, b.id], units = [into, from].flatMap(i => s.armies.find(x => x.id === i)?.units ?? []);
      if (units.length > Math.min(ARMY_UNITS, START_LIST[a.faction].units.length)) continue;
      s = withArmy(withoutArmy(s, from), into, { units: inOrder(units) });
    }
  }
  return s;
}
