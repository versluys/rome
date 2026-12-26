// Envoys (Eric, Dec 26, #378): somebody walks to a foreign city, makes an offer there and goes home. They walk anywhere,
// also through closed land. An army at war with them sends them home, unless it belongs to those they are sent to.
import { FACTION_NAMES, FACTIONS, seasonOf, type CampaignState, type Envoy, type EnvoyView, type PlaceId, type Reason, type RelationView, type Term } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { findPath, reach, turnStops, type Path } from '../shared/march';
import { goalOf, withAim } from './aims';
import { apart, type Land, type Place } from './land';
import type { News } from './news';
import { trades } from './partners';
import { atPeace, mayDeclare, relationOf, stanceOf, truce, warsOf } from './peace';
import { garrisonOf, holderOf } from './places';
import { TREATY, WIN } from './rules';
import { strength } from './settle';
import { eyes } from './sight';
import { holds } from './water';

const withEnvoys = (s: CampaignState, envoys: readonly Envoy[]): CampaignState => { const { envoys: _, ...rest } = s; return envoys.length ? { ...rest, envoys } : rest; };
const changed = (s: CampaignState, e: Envoy): CampaignState => withEnvoys(s, s.envoys!.map(x => (x.id === e.id ? e : x)));
const without = (s: CampaignState, id: number): CampaignState => withEnvoys(s, s.envoys!.filter(x => x.id !== id));
const turnsOf = (l: Land, path: Path): number => turnStops(path, l.map.rules.allowance, l.map.rules.allowance).length;
const wayOf = (l: Land, s: CampaignState, f: FactionCode, from: string, to: string): string[] | null => findPath(l.map, from, to, { season: seasonOf(s.turn), faction: f })?.hexes ?? null;

/** He turns round and walks to the nearest capital of his own. With none left he is gone. */
function home(l: Land, s: CampaignState, e: Envoy): CampaignState {
  const cost = reach(l.map, e.hex, Infinity, { season: seasonOf(s.turn), faction: e.faction });
  const best = l.places.filter(p => p.kind === 'capital' && holderOf(s, p) === e.faction && cost.has(p.hex)).reduce<Place | undefined>((x, y) => (x && cost.get(x.hex)! <= cost.get(y.hex)! ? x : y), undefined);
  return best && best.hex !== e.hex ? changed(s, { ...e, goal: best.id, way: wayOf(l, s, e.faction, e.hex, best.hex)!.slice(1), home: true }) : without(s, e.id);
}

/** The player's order to send one. */
export function send(l: Land, s: CampaignState, from: PlaceId, to: PlaceId, news: News): CampaignState | string {
  const a = l.placeById.get(from), b = l.placeById.get(to), me = s.player;
  if (!s.relations) return 'There are no treaties in a campaign that began before envoys did.';
  if (!a || a.kind !== 'capital' || holderOf(s, a) !== me) return 'An envoy sets out from one of your capitals.';
  if (!b || b.kind !== 'capital') return 'An envoy goes to a capital.';
  const g = holderOf(s, b), name = FACTION_NAMES[g];
  if (g === me) return `${b.name} is yours.`;
  if (s.out?.[g] !== undefined) return `${name} is eliminated. Nobody there can make a treaty.`;
  if (s.envoys?.some(e => e.faction === me && e.to === g && !e.home)) return `You have sent an envoy to ${name} already.`;
  const way = wayOf(l, s, me, a.hex, b.hex);
  if (!way) return `There is no way to ${b.name} by land${seasonOf(s.turn) === 'winter' ? ' in winter' : ''}.`;
  const e: Envoy = { id: s.nextId, faction: me, name: `envoy to ${name}`, hex: a.hex, goal: b.id, to: g, way: way.slice(1) };
  news.add({ kind: 'treaty', treaty: 'envoy', envoy: e.id, on: g, hex: a.hex, text: `An envoy sets out from ${a.name} to ${b.name}.` });
  return { ...withEnvoys(s, [...(s.envoys ?? []), e]), nextId: s.nextId + 1 };
}

const mine = (s: CampaignState, id: number): Envoy | string => s.envoys?.find(e => e.id === id && e.faction === s.player) ?? 'That envoy is no more.';
export function recall(l: Land, s: CampaignState, id: number): CampaignState | string {
  const e = mine(s, id);
  return typeof e === 'string' ? e : e.home ? `The ${e.name} is on the way home already.` : home(l, s, e);
}

/** At the start of a turn every envoy walks as far as an army could. */
export function travel(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const was of start.envoys ?? []) {
    const own = was.faction === s.player, goal = l.placeById.get(was.goal)!, tell = (hex: string, text: string): void => { if (own) news.add({ kind: 'treaty', treaty: 'envoy', envoy: was.id, on: was.to, hex, text }); };
    if (!was.home && holderOf(s, goal) !== was.to) { tell(was.hex, `${goal.name} is no longer held by ${FACTION_NAMES[was.to]}. The ${was.name} turns back.`); s = home(l, s, was); continue; }
    if (was.home && holderOf(s, goal) !== was.faction) { s = home(l, s, was); continue; }
    if (!was.way.length) continue;
    // Snow may have closed the way since, or opened a shorter one.
    const who = { season: seasonOf(s.turn), faction: was.faction }, path = findPath(l.map, was.hex, goal.hex, who);
    if (!path) continue;
    const foe = (h: string) => s.armies.find(a => a.hex === h && a.faction !== was.faction && a.faction !== was.to && !atPeace(s, a.faction, was.faction));
    let end = turnStops(path, l.map.rules.allowance, l.map.rules.allowance)[0]!;
    const met = was.home ? -1 : path.hexes.findIndex((h, i) => i > 0 && i <= end && foe(h));
    if (met > 0) {
      const a = foe(path.hexes[met]!)!;
      tell(path.hexes[met - 1]!, `The ${was.name} is stopped by the ${a.name} and sent home.`);
      s = home(l, changed(s, { ...was, hex: path.hexes[met - 1]! }), { ...was, hex: path.hexes[met - 1]! });
      continue;
    }
    end = Math.max(1, end);
    const e: Envoy = { ...was, hex: path.hexes[end]!, way: path.hexes.slice(end + 1) };
    if (e.way.length) { s = changed(s, e); continue; }
    if (was.home) { s = without(s, was.id); continue; }
    tell(goal.hex, `The ${was.name} is in ${goal.name} and waits for your offer.`);
    s = changed(s, e);
  }
  return s;
}

// ---- What they think of it ----

const forceOf = (l: Land, s: CampaignState, f: FactionCode): number => strength([...s.armies.filter(a => a.faction === f).flatMap(a => a.units), ...l.places.filter(p => holderOf(s, p) === f).flatMap(p => garrisonOf(s, p.id))]);
const nearWin = (l: Land, s: CampaignState): boolean => {
  const n = Object.values(s.regions).filter(f => f === s.player).length, goal = goalOf(l, s.player);
  return n >= WIN.regions - TREATY.near || (!!goal && holds(s, goal) === s.player && n >= WIN.withGoal - 2);
};
/** Cities `f` had at the start that `by` holds now. */
const taken = (l: Land, s: CampaignState, f: FactionCode, by: FactionCode): number => l.places.filter(p => p.kind === 'capital' && p.home === f && holderOf(s, p) === by).length;

/** Why a faction leans to a truce with the player or against one, the heaviest first. It is the whole of what decides, and a war it plans is not in it: nobody is told of that. */
export function mood(l: Land, s: CampaignState, f: FactionCode): Reason[] {
  const me = s.player, r = relationOf(s, f, me), war = stanceOf(s, f, me) === 'war' || r?.war !== undefined, out: Reason[] = [], say = (leans: number, text: string): void => { if (leans) out.push({ text, leans }); };
  const his = forceOf(l, s, me), theirs = forceOf(l, s, f), wars = warsOf(s, f).filter(x => x !== me), lost = taken(l, s, f, me), won = taken(l, s, me, f);
  if (nearWin(l, s)) say(-20, 'You are close to winning.');
  const word = (s.broken ?? []).filter(b => b.by === me && s.turn - b.turn < TREATY.remembers).at(-1);
  if (word) say(-6, `You broke your word to ${word.to === f ? 'them' : FACTION_NAMES[word.to]}.`);
  if (war) {
    const long = stanceOf(s, f, me) === 'war' ? s.turn - r!.since : 0;
    if (his * 100 >= theirs * TREATY.stronger) say(3, 'You are stronger than they are.');
    else if (theirs * 100 >= his * TREATY.stronger) say(-2, 'They are stronger than you.');
    if (lost) say(-1, `You hold ${lost === 1 ? 'a city' : `${lost} cities`} of theirs.`);
    if (won) say(1, `They hold ${won === 1 ? 'a city' : `${won} cities`} of yours.`);
    say(long >= TREATY.long ? 2 : long < TREATY.fresh ? -2 : 0, long >= TREATY.long ? 'They are tired of this war.' : 'The war has only just begun.');
    say(-1, 'They hope to gain from this war.');
  } else say(1, 'They have no war with you.');
  // Whoever has peace on his other borders has his armies free for this one.
  const calm = FACTIONS.filter(x => x !== me && x !== f && s.out?.[x] === undefined && stanceOf(s, me, x) === 'truce');
  if (calm.length) say(-calm.length, `Your truce with ${calm.map(x => FACTION_NAMES[x]).join(' and ')} leaves your armies free for them.`);
  if (wars.length) say(2 * wars.length, `They are at war with ${wars.map(x => FACTION_NAMES[x]).join(' and ')} too.`);
  if (trades(l, f, me)) say(2, 'They need your metal.');
  return out.sort((a, b) => Math.abs(b.leans) - Math.abs(a.leans));
}

/** Whether these terms can be offered here and now. */
export function canOffer(s: CampaignState, id: number, terms: readonly Term[]): true | string {
  const e = mine(s, id);
  if (typeof e === 'string') return e;
  if (e.home) return `The ${e.name} is on the way home.`;
  if (e.way.length) return `The ${e.name} is still on the way.`;
  const t = terms[0];
  if (terms.length !== 1 || t?.t !== 'truce') return 'For now an envoy can offer a truce and nothing else.';
  if (!Number.isInteger(t.turns) || t.turns < TREATY.least || t.turns > TREATY.most) return `A truce is for ${TREATY.least} to ${TREATY.most} turns.`;
  const r = relationOf(s, s.player, e.to);
  return stanceOf(s, s.player, e.to) === 'truce' && r?.war === undefined && r!.until! >= s.turn + t.turns - 1 ? `Your truce with ${FACTION_NAMES[e.to]} holds longer than that already.` : true;
}

/** They take it or they do not, and say why. The envoy goes home either way. */
export function offer(l: Land, s: CampaignState, id: number, terms: readonly Term[], news: News): CampaignState | string {
  const ok = canOffer(s, id, terms);
  if (ok !== true) return ok;
  const e = mine(s, id) as Envoy, turns = (terms[0] as Extract<Term, { t: 'truce' }>).turns, name = FACTION_NAMES[e.to], why = mood(l, s, e.to), longer = Math.floor(Math.max(0, turns - TREATY.usual) / 4);
  const sum = why.reduce((n, x) => n + x.leans, 0), yes = sum - longer > 0, at = { hex: e.hex, faction: e.to, on: s.player, envoy: e.id };
  if (!yes) {
    const text = sum > 0 ? 'That is too long for them.' : why.find(x => x.leans < 0)!.text;
    news.add({ kind: 'treaty', treaty: 'no', ...at, text: `${name} refuses the truce. ${text}` });
    return home(l, s, e);
  }
  news.add({ kind: 'treaty', treaty: 'yes', ...at, text: `${name} agrees to a truce of ${turns} turns. ${why.find(x => x.leans > 0)!.text}` });
  let next = truce(s, s.player, e.to, turns);
  const aim = next.aims?.[e.to], p = aim && l.placeById.get(aim.place);
  if (p && holderOf(next, p) === s.player) next = withAim(next, e.to, undefined);
  return home(l, next, e);
}

// ---- What the player sees ----

export function relations(l: Land, s: CampaignState): RelationView[] {
  if (!s.relations) return [];
  return FACTIONS.filter(f => f !== s.player && s.out?.[f] === undefined).map(faction => {
    const r = relationOf(s, s.player, faction)!, stance = stanceOf(s, s.player, faction);
    return { faction, stance, ...(stance === 'truce' && { turns: r.until! - s.turn + 1 }), ...(stance !== 'war' && r.war !== undefined && { war: true as const }), wars: warsOf(s, faction).filter(f => f !== s.player), mood: mood(l, s, faction), bound: stance === 'truce', mayDeclare: mayDeclare(l, s, faction) };
  });
}

export function envoyViews(l: Land, s: CampaignState): Map<number, EnvoyView> {
  const out = new Map<number, EnvoyView>(), see = s.envoys?.length ? eyes(l, s) : null;
  for (const e of s.envoys ?? []) {
    const own = e.faction === s.player;
    if (!own && !see!(e.hex)) continue;
    const goal = l.placeById.get(e.goal)!, path = own && e.way.length ? findPath(l.map, e.hex, goal.hex, { season: seasonOf(s.turn), faction: e.faction }) : null;
    out.set(e.id, { id: e.id, faction: e.faction, name: e.name, hex: e.hex, mine: own, ...(own && { to: e.to, goal: e.goal, way: e.way, turns: e.way.length ? (path ? turnsOf(l, path) : e.way.length) : 0, ...(e.home && { home: true as const }) }) });
  }
  return out;
}
/** The shortest way for an envoy to a capital of that faction. The nearest pairs of cities as the crow flies are looked at first; when snow shuts all of those, every city he can walk to from the first of them. */
export function route(l: Land, s: CampaignState, to: FactionCode): { from: PlaceId; to: PlaceId; turns: number } | null {
  if (!s.relations || to === s.player || s.out?.[to] !== undefined) return null;
  const who = { season: seasonOf(s.turn), faction: s.player }, held = (f: FactionCode): Place[] => l.places.filter(p => p.kind === 'capital' && holderOf(s, p) === f), mine = held(s.player), theirs = held(to);
  const pairs = mine.flatMap(a => theirs.map(b => ({ a, b, far: apart(a.hex, b.hex) }))).sort((x, y) => x.far - y.far || (x.a.id + x.b.id < y.a.id + y.b.id ? -1 : 1));
  let best: { from: PlaceId; to: PlaceId; turns: number; cost: number } | null = null;
  const look = (a: Place, b: Place): void => { const path = findPath(l.map, a.hex, b.hex, who); if (path && (!best || path.total < best.cost)) best = { from: a.id, to: b.id, turns: turnsOf(l, path), cost: path.total }; };
  for (const { a, b } of pairs.slice(0, 5)) look(a, b);
  if (!best && pairs.length) for (const a of [...new Set(pairs.map(x => x.a))].slice(0, 3)) {
    const cost = reach(l.map, a.hex, Infinity, who), near = theirs.filter(b => cost.has(b.hex)).sort((x, y) => cost.get(x.hex)! - cost.get(y.hex)!)[0];
    if (near) { look(a, near); break; }
  }
  if (!best) return null;
  const { from, to: goal, turns } = best as { from: PlaceId; to: PlaceId; turns: number };
  return { from, to: goal, turns };
}
