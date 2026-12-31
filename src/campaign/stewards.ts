// The stewards, who run the factions nobody plays (Eric, Dec 23: "defend, and retake lost ground"). A few simple
// rules, the same toward the player and toward each other (#326). They know where everybody is.
//   1. An army on its way to the war aim goes on while it still expects to win. aims.ts has looked after the seat before that (#342).
//   2. While an enemy too strong for it is near its post, an army stays at its post or goes back there.
//   3. It marches at an enemy army in its faction's land that it can beat, or at a place somebody has taken from them,
//      whichever is nearer by march. The place of the war aim it leaves alone until all have met. The guard of the seat goes only a turn's march while the others are away.
//      Before a wall of stone it camps for a season, builds a ram and attacks the season after (#373, sieges.ts).
//   4. With neither it goes where the armies meet for the war aim if it takes part, and else to its post.
//   5. Two who trade metal never fight (`friends` in places.ts).
//   6. Men who fled into a capital or were trained there come out again as an army when enough of them are there and nobody stops them.
import { sidesOf, type CampaignArmy, type CampaignState, type SideId } from '../shared/campaign';
import { reach } from '../shared/march';
import { aimOf, armiesOf, holdsOn, homeOf, howWith, odds, onward, scouts, threats, withAim, worthIt } from './aims';
import { inOrder, isGeneral, menOf, strongest, typeOf, whoMarches, withArmy, withoutArmy } from './armies';
import type { Block } from './blocks';
import type { Land, Place } from './land';
import { beside, walk } from './marching';
import type { News } from './news';
import { asArmy, asOne, cityOf, friends, garrisonOf, holderOf, sideOf, withGarrison } from './places';
import { fetch, isElite, ledOnly, misled } from './elites';
import { newArmy } from './ranks';
import { ARMY_UNITS, STEWARD_EVEN, STEWARD_SALLY, STEWARD_TURNS } from './rules';
import type { Circumstance } from './settle';
import { camp, gateOf, needsCamp } from './sieges';
import { garrisonSize } from './start';
import { postsOf, startedWith, staysHome } from './sides';
import { listOf } from './story';

type Men = Pick<CampaignArmy, 'units'>;
/** He expects to win, by the rule that settles battles, against the player's men as against anybody's. */
const beats = (a: Men, foe: Men, how: Circumstance): boolean => odds(a.units, foe.units, how) >= STEWARD_EVEN;

/** The armies that can hold a post: all but those out for the war aim, unless it is one of them that asks. */
const guards = (s: CampaignState, a: CampaignArmy): CampaignArmy[] => armiesOf(s, a.faction).filter(x => x.id === a.id || !aimOf(s, x));
/**
 * Where an army belongs. The seat and then the border post each have one army: whoever stands there, or else whoever is on
 * the way, or else the first who has no post yet. So nobody changes places when one marches out or comes home. All others
 * belong at the seat. When a post is lost: the seat, or any capital the faction still has.
 */
export function postOf(l: Land, s: CampaignState, a: CampaignArmy): Place | undefined {
  const free = guards(s, a), held = (p: Place | undefined) => p && holderOf(s, p) === a.faction;
  for (const p of postsOf(l, s, a.faction)) {
    const x = free.find(y => y.hex === p.hex) ?? free.find(y => y.goal === p.hex) ?? free[0];
    if (!held(p) || !x) continue;
    if (x.id === a.id) return p;
    free.splice(free.indexOf(x), 1);
  }
  return [postsOf(l, s, a.faction)[0], ...l.places.filter(p => p.kind === 'capital')].find(held);
}

/** Where a steward sends an army, best first. Empty when it stays where it is. */
export function orders(l: Land, s: CampaignState, a: CampaignArmy): string[] {
  if (scouts(a)) return a.goal ? [a.goal] : [];
  const aim = aimOf(s, a);
  if (aim?.stage === 'attack') return worthIt(l, s, a, aim) ? onward(l, s, a, aim) : [];
  const f: SideId = a.faction, foes = s.armies.filter(x => x.faction !== f && !friends(l, s, f, x.faction)), post = postOf(l, s, a), back = post && post.hex !== a.hex ? [post.hex] : [];
  const best = (hex: string): CampaignArmy | undefined => strongest(foes.filter(y => y.hex === hex));
  // Only an army can march on his post. When he goes for one that is in its city, he has the garrison against him too.
  const strong = (hex: string): boolean => { const x = best(hex); return !!x && !beats(a, asOne(sideOf(l, s, x)), howWith(l, s, x)); };
  if (post && threats(l, s, f, post.hex).some(x => !beats(a, best(x.hex)!, 'open'))) return back;

  const inside = new Set(foes.filter(x => homeOf(l, s, f, x.hex)).map(x => x.hex)), lost = l.places.filter(p => startedWith(s, p) === f && holderOf(s, p) !== f && !friends(l, s, f, holderOf(s, p)) && (p.kind === 'capital' || s.regions[p.region] === f) && beats(a, asArmy(s, p), gateOf(s, p))).map(p => p.hex);
  // Those who are to meet first do not go for the place of the war aim one by one.
  const wait = aim && l.placeById.get(aim.place)?.hex, aims = [...new Set([...inside, ...lost])].filter(h => h !== wait && !strong(h));
  if (aims.length) {
    const who = whoMarches(s, a), alone = s.aims?.[f]?.stage === 'attack' && !!post && (post.seat || post.id === s.seats?.[f]), most = (alone ? 1 : STEWARD_TURNS) * l.map.rules.allowance, close = reach(l.map, a.hex, most, who);
    // The whole map only for a lost place that is farther, when nothing is nearer or he is after it already.
    const wide = !alone && lost.some(h => aims.includes(h) && !close.has(h)) && (!aims.some(h => close.has(h)) || (!!a.goal && aims.includes(a.goal) && !close.has(a.goal))), cost = wide ? reach(l.map, a.hex, Infinity, who) : close, far = (h: string): number => cost.get(h) ?? Infinity;
    const near = aims.filter(h => far(h) < Infinity && ((lost.includes(h) && !alone) || far(h) <= most)).sort((x, y) => far(x) - far(y) || (x < y ? -1 : 1));
    // What it is already after comes first, so that it never turns to and fro between two of the same distance.
    if (near.length) return [...new Set([...near.filter(h => h === (l.placeById.get(a.camp?.place ?? '')?.hex ?? a.goal)), ...near, ...back])];
  }
  // Where they meet may have been taken this turn, before it marches.
  const at = aim && l.placeAt.get(aim.muster), meets = !!at && holderOf(s, at) === f;
  return meets && at.hex !== a.hex ? [at.hex, ...back] : meets || holdsOn(l, s, a) ? [] : back;
}

/** One army's turn. */
export function steer(l: Land, start: CampaignState, was: CampaignArmy, news: News): CampaignState {
  const s = guard(l, start, was);
  const a = s.armies.find(x => x.id === was.id)!, dares = (b: Block): boolean => !friends(l, s, a.faction, b.army.faction) && beats(a, asOne(b.side), b.place ? gateOf(s, b.place) : howWith(l, s, b.army));
  for (const hex of orders(l, s, a)) { const p = l.placeAt.get(hex), next = p && needsCamp(s, a, p) ? besiege(l, s, a, p, news, dares) : walk(l, s, a, hex, news, dares); if (next) return next; }
  // It no longer expects to win the war aim, or somebody bars the way whom it cannot beat, or snow does. It does not wait there: he gives it up, and the army has other orders.
  if (aimOf(s, a)?.stage === 'attack') return steer(l, withAim(s, a.faction, undefined), a, news);
  return a.goal ? withArmy(s, a.id, { goal: null }) : s;
}

/** Before a wall of stone a steward's army stops beside the city and builds a ram, and stays until it is ready. */
function besiege(l: Land, s: CampaignState, a: CampaignArmy, p: Place, news: News, dares: (b: Block) => boolean): CampaignState | null {
  if (a.camp?.place === p.id) return s;
  const spot = beside(l, s, a, p.hex, dares), came = spot === a.hex ? s : spot && walk(l, s, a, spot, news, dares), now = came ? came.armies.find(x => x.id === a.id) : undefined;
  if (!came || came.battle || !now || now.hex !== spot) return came || null;
  const done = camp(l, came, now, p.id, 'ram', news);
  return typeof done !== 'string' ? done : came === s ? null : came;
}

/** An army that has taken a capital which was never its faction's leaves a garrison there before it goes, as many units on foot as such a place has at the start. */
function guard(l: Land, s: CampaignState, a: CampaignArmy): CampaignState {
  const p = cityOf(l, s, a), n = p && startedWith(s, p) !== a.faction && !garrisonOf(s, p.id).length ? garrisonSize(p) : 0, stay = a.units.filter(u => typeOf(u.t).cls === 'inf' && !isElite(u)).slice(-n);
  if (!p || !n || !stay.length || a.units.length - stay.length < 2) return s;
  return withGarrison(withArmy(s, a.id, { units: a.units.filter(u => !stay.includes(u)) }), p.id, stay);
}

/** Men over the starting garrison leave a capital as an army. They march next turn. */
export function comeOut(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const f of sidesOf(s)) for (const p of l.places) {
    if (f === s.player || staysHome(f) || s.out?.[f] !== undefined || p.kind !== 'capital' || holderOf(s, p) !== f) continue;
    const inside = garrisonOf(s, p.id), stay = inside.filter(u => !isGeneral(u) && !isElite(u)).slice(0, garrisonSize(p)), out = ledOnly(inside.filter(u => !stay.includes(u))).slice(0, ARMY_UNITS);
    if (!out.length || menOf({ units: out }) < STEWARD_SALLY) continue;
    if (threats(l, s, f, p.hex).some(x => !beats({ units: out }, x, 'open'))) continue;
    s = newArmy(withGarrison(s, p.id, inside.filter(u => !out.includes(u))), f, p.hex, 0, out).state;
  }
  return s;
}

/** Two armies of a faction in one of its capitals become one, as long as it is no bigger than the one it started with. The one with a general, or else the older, takes in the other. */
export function gather(l: Land, start: CampaignState): CampaignState {
  let s = fetch(l, start);
  for (const { id } of start.armies) {
    const a = s.armies.find(x => x.id === id), p = a && l.placeAt.get(a.hex);
    if (!a || a.faction === s.player || scouts(a) || aimOf(s, a) || !p || holderOf(s, p) !== a.faction) continue;
    for (const b of s.armies.filter(x => x.id > a.id && x.hex === a.hex && x.faction === a.faction && !scouts(x) && !aimOf(s, x))) {
      const now = s.armies.find(x => x.id === id);
      if (!now) break; // it went into a younger army with a general, which takes in the rest when its turn comes
      const [into, from] = !now.units.some(isGeneral) && b.units.some(isGeneral) ? [b.id, a.id] : [a.id, b.id], units = [into, from].flatMap(i => s.armies.find(x => x.id === i)?.units ?? []);
      if (units.length > Math.min(ARMY_UNITS, listOf(a.faction).length) || misled(units)) continue;
      s = withArmy(withoutArmy(s, from), into, { units: inOrder(units) });
    }
  }
  return s;
}
