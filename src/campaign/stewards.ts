// The stewards, who run the factions nobody plays until Phase 5 (Eric, Dec 23: "defend, and retake lost ground"). A few simple
// rules, the same toward the player and toward each other (#326). They know where everybody is.
//   1. While an enemy too strong for it is near its post, an army stays at its post or goes back there.
//   2. It marches at an enemy army in its faction's land that it can beat, or at a place somebody has taken from them,
//      whichever is nearer by march.
//   3. With neither it finishes the march it has begun, and then goes back to its post.
//   4. Now and then an army with nothing to do sets out for a weak place next door. One of each faction at a time.
//   5. Two who trade metal never fight (`friends` in places.ts), and nobody starts a war on the player while the two trade metal.
//   6. Men who fled into a capital or were trained there come out again as an army when enough of them are there and nobody stops them.
import { FACTIONS, seasonOf, type CampaignArmy, type CampaignState } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { reach } from '../shared/march';
import { inOrder, isGeneral, menOf, strongest, typeOf, whoMarches, withArmy, withoutArmy } from './armies';
import type { Block } from './blocks';
import { sells } from './caravans';
import { apart, type Land, type Place } from './land';
import { walk } from './marching';
import { bordersOf } from './metal';
import type { News } from './news';
import { trades } from './partners';
import { asArmy, asOne, cityOf, friends, garrisonOf, holderOf, sideOf, withGarrison } from './places';
import { newArmy } from './ranks';
import { roll } from './rng';
import { ARMY_UNITS, SCOUTS_NAME, START_LIST, STEWARD_EVEN, STEWARD_ODDS_PERCENT, STEWARD_SALLY, STEWARD_SPARES, STEWARD_TURNS, STEWARD_WAR, STEWARD_WATCH } from './rules';
import { chances, type Circumstance } from './settle';
import { garrisonSize } from './start';

type Men = Pick<CampaignArmy, 'units'>;
/** Of a hundred battles so many are won by the attackers, by the rule that settles them. */
const odds = (a: Men, foe: Men, how: Circumstance): number => chances(a.units, foe.units, how).chance / 100;
/** Enough men to try it. Against the player's he counts men. Between two others the rule that settles the battle decides, so he asks that. */
const beats = (s: CampaignState, a: Men, foe: CampaignArmy, how: Circumstance): boolean => (foe.faction === s.player ? menOf(a) * 100 >= menOf(foe) * STEWARD_ODDS_PERCENT : !foe.units.length || odds(a, foe, how) >= STEWARD_EVEN);
/** The scouts of a campaign saved before Dec 24, 2026 wait where they are to be chased. */
const scouts = (a: CampaignArmy): boolean => a.name.endsWith(SCOUTS_NAME);
const landOf = (s: CampaignState, f: FactionCode): number => Object.values(s.regions).filter(x => x === f).length;

/** Where an army belongs: the first of a faction's at its seat, the second at the border, the others at the seat. Its seat, or any capital it still has, when that one is lost. */
export function postOf(l: Land, s: CampaignState, a: CampaignArmy): Place | undefined {
  const n = s.armies.filter(x => x.faction === a.faction && !scouts(x)).findIndex(x => x.id === a.id), posts = l.posts[a.faction], held = (p: Place | undefined) => p && holderOf(s, p) === a.faction;
  return [posts[n], posts[0], ...l.places.filter(p => p.kind === 'capital')].find(held);
}

/** Land of a faction: every region it holds, and those that were its own from the start. */
const homeOf = (l: Land, s: CampaignState, f: FactionCode, hex: string): boolean => { const r = l.regionOf.get(hex); return !!r && (s.regions[r] === f || l.placeById.get(`capital:${r}`)?.home === f); };
/** Armies he has to reckon with near a hex: the player's, and those of others that have come into his land. Two neighbors at their posts do not keep each other there for ever. */
const threats = (l: Land, s: CampaignState, f: FactionCode, hex: string): CampaignArmy[] => s.armies.filter(x => x.faction !== f && !friends(l, s, f, x.faction) && apart(x.hex, hex) <= STEWARD_WATCH && (x.faction === s.player || homeOf(l, s, f, x.hex)));

/** They have metal from each other. With the player only as long as both still sell: he can end it, and so does a place he has taken. */
const deals = (l: Land, s: CampaignState, f: FactionCode, g: FactionCode): boolean => trades(l, f, g) && (g !== s.player || (sells(l, s, f, g) && sells(l, s, g, f)));
/** Whether a steward may start a war for a place, and is clearly stronger there. */
function prey(l: Land, s: CampaignState, a: CampaignArmy, p: Place): boolean {
  const f = a.faction, g = holderOf(s, p), began = l.places.filter(x => x.kind === 'capital' && x.home === g).length;
  if (g === f || deals(l, s, f, g) || friends(l, s, f, p.home) || landOf(s, g) * 100 < began * STEWARD_SPARES) return false;
  // Another is after the same faction already: nobody has all the others against him at once.
  if (s.armies.some(x => { const q = x.faction !== f && x.faction !== s.player && x.goal ? l.placeAt.get(x.goal) : undefined; return !!q && q.home !== x.faction && holderOf(s, q) === g; })) return false;
  const near = strongest(s.armies.filter(x => x.hex === p.hex && x.faction === g)), side = asOne(near ? sideOf(l, s, near) : [asArmy(s, p)]);
  return (!side.units.length || odds(a, side, 'gate') >= STEWARD_WAR.sure) && s.armies.every(x => x.faction !== g || apart(x.hex, p.hex) > STEWARD_WATCH || odds(a, x, 'open') >= STEWARD_WAR.sure);
}
/** Now and then an idle army sets out for a weak place next door, one of a faction at a time. Of all it could go for the lot decides. */
function venture(l: Land, start: CampaignState, a: CampaignArmy): { state: CampaignState; to?: string } {
  const f = a.faction, season = seasonOf(start.turn);
  if (season === 'winter' || scouts(a) || start.armies.some(x => x.id !== a.id && x.faction === f && abroad(l, start, x))) return { state: start };
  const first = roll(start.rng), state = { ...start, rng: first.rng };
  if (first.value % 100 >= STEWARD_WAR.looks) return { state };
  const near = new Set<string>();
  for (const [r, by] of bordersOf(l)) if (state.regions[r] === f) { near.add(r); by.forEach(x => near.add(x)); }
  const all = l.places.filter(p => near.has(p.region) && prey(l, state, a, p));
  if (!all.length) return { state };
  const cost = reach(l.map, a.hex, STEWARD_WAR.turns * l.map.rules.allowance, whoMarches(state, a)), some = all.filter(p => cost.has(p.hex));
  if (!some.length) return { state };
  const lot = roll(state.rng);
  return { state: { ...state, rng: lot.rng }, to: some[lot.value % some.length]!.hex };
}
/** On its way to a place that was never its own, or in one. */
const abroad = (l: Land, s: CampaignState, a: CampaignArmy): boolean => [a.goal, a.hex].some(h => { const p = h ? l.placeAt.get(h) : undefined; return !!p && p.home !== a.faction && (h === a.hex || holderOf(s, p) !== a.faction); });

/** Where a steward sends an army, best first. Empty when it stays where it is. */
export function orders(l: Land, s: CampaignState, a: CampaignArmy): string[] {
  if (scouts(a)) return a.goal ? [a.goal] : [];
  const f: FactionCode = a.faction, foes = s.armies.filter(x => x.faction !== f && !friends(l, s, f, x.faction)), post = postOf(l, s, a), back = post && post.hex !== a.hex ? [post.hex] : [];
  const best = (hex: string): CampaignArmy | undefined => strongest(foes.filter(y => y.hex === hex));
  // Only an army can march on his post. When he goes for one that is in its city, he has the garrison against him too.
  const strong = (hex: string): boolean => { const x = best(hex); return !!x && !beats(s, a, asOne(sideOf(l, s, x)), cityOf(l, s, x) ? 'gate' : 'open'); };
  if (post && threats(l, s, f, post.hex).some(x => !beats(s, a, best(x.hex)!, 'open'))) return back;

  const inside = new Set(foes.filter(x => homeOf(l, s, f, x.hex)).map(x => x.hex)), lost = l.places.filter(p => p.home === f && holderOf(s, p) !== f && !friends(l, s, f, holderOf(s, p)) && (p.kind === 'capital' || s.regions[p.region] === f) && beats(s, a, asArmy(s, p), 'gate')).map(p => p.hex);
  const aims = [...new Set([...inside, ...lost])].filter(h => !strong(h));
  if (aims.length) {
    const who = whoMarches(s, a), cost = reach(l.map, a.hex, Infinity, who), far = (h: string): number => cost.get(h) ?? Infinity, most = STEWARD_TURNS * l.map.rules.allowance;
    const near = aims.filter(h => far(h) < Infinity && (lost.includes(h) || far(h) <= most)).sort((x, y) => far(x) - far(y) || (x < y ? -1 : 1));
    // What it is already after comes first, so that it never turns to and fro between two of the same distance.
    if (near.length) return [...new Set([...near.filter(h => h === a.goal), ...near, ...back])];
  }
  // A war it has set out for goes on only while it is still clearly stronger there.
  const goal = a.goal && a.goal !== a.hex ? a.goal : undefined, p = goal ? l.placeAt.get(goal) : undefined, off = !!p && holderOf(s, p) !== f && !prey(l, s, a, p);
  return goal && !off && !strong(goal) ? [goal, ...back] : back;
}

/** One army's turn. */
export function steer(l: Land, start: CampaignState, was: CampaignArmy, news: News): CampaignState {
  let s = guard(l, start, was);
  const a = s.armies.find(x => x.id === was.id)!, dares = (b: Block): boolean => !friends(l, s, a.faction, b.army.faction) && beats(s, a, asOne(b.side), cityOf(l, s, b.army) || b.place ? 'gate' : 'open');
  let to = orders(l, s, a);
  if (!to.length) { const v = venture(l, s, a); s = v.state; if (v.to) to = [v.to]; }
  for (const hex of to) { const next = walk(l, s, a, hex, news, dares); if (next) return next; }
  return a.goal ? withArmy(s, a.id, { goal: null }) : s;
}

/** An army that has taken a capital which was never its faction's leaves a garrison there before it goes, as many units on foot as such a place has at the start. */
function guard(l: Land, s: CampaignState, a: CampaignArmy): CampaignState {
  const p = cityOf(l, s, a), n = p && p.home !== a.faction && !garrisonOf(s, p.id).length ? garrisonSize(p) : 0, stay = a.units.filter(u => typeOf(u.t).cls === 'inf').slice(-n);
  if (!p || !n || !stay.length || a.units.length - stay.length < 2) return s;
  return withGarrison(withArmy(s, a.id, { units: a.units.filter(u => !stay.includes(u)) }), p.id, stay);
}

/** Men over the starting garrison leave a capital as an army. They march next turn. */
export function comeOut(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const f of FACTIONS) for (const p of l.places) {
    if (f === s.player || p.kind !== 'capital' || holderOf(s, p) !== f) continue;
    const inside = garrisonOf(s, p.id), stay = inside.filter(u => !isGeneral(u)).slice(0, garrisonSize(p)), out = inside.filter(u => !stay.includes(u)).slice(0, ARMY_UNITS);
    if (!out.length || menOf({ units: out }) < STEWARD_SALLY) continue;
    if (threats(l, s, f, p.hex).some(x => !beats(s, { units: out }, x, 'open'))) continue;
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
