// How two factions stand to each other (Eric, Dec 26, #378): war, peace or a truce. A campaign saved before it has no
// `relations`, and everybody in it is at war as ever. The cities of a faction that is out (#344) are at peace with nobody.
//
// At peace an army may not enter the land of the other. One that stands there when peace comes may only leave, and does
// so by itself. And nobody can declare war while an army of his is in that land: so nobody waits in safety before a wall.
import { FACTION_NAMES, sidesOf, type CampaignArmy, type CampaignState, type Relation, type Stance, type SideId } from '../shared/campaign';
import type { MarchMap } from '../shared/march';
import type { Land } from './land';
import type { News } from './news';
import { startedWith } from './sides';

const key = (a: SideId, b: SideId): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PEACE: Relation = { stance: 'peace', since: 1 };
export const relationOf = (s: CampaignState, a: SideId, b: SideId): Relation | undefined => s.relations && (s.relations[key(a, b)] ?? PEACE);
export const withRelation = (s: CampaignState, a: SideId, b: SideId, r: Relation): CampaignState => ({ ...s, relations: { ...s.relations, [key(a, b)]: r } });

/** How they stand this turn. */
export function stanceOf(s: CampaignState, a: SideId, b: SideId): Stance {
  const r = relationOf(s, a, b);
  if (!r || s.out?.[a] !== undefined || s.out?.[b] !== undefined || (r.war !== undefined && r.war <= s.turn)) return 'war';
  return r.stance === 'truce' && r.until! < s.turn ? 'peace' : r.stance;
}
/** Two factions that do not fight, by peace or by a truce. */
export const atPeace = (s: CampaignState, a: SideId, b: SideId): boolean => a !== b && stanceOf(s, a, b) !== 'war';
/** One of the two heirs has given up the throne for the other, or both have for the third (#427): they do not fight, and their armies may cross each other's land. */
export const allied = (s: Pick<CampaignState, 'yielded'>, a: SideId, b: SideId): boolean => !!s.yielded && a !== b && (s.yielded[a] ?? a) === (s.yielded[b] ?? b);
/** The regions that count for the throne of a side: its own and those of the heirs who gave up theirs for it. */
export const under = (s: CampaignState, f: SideId): { readonly own: number; readonly allies: number } => { const all = Object.values(s.regions); return { own: all.filter(x => x === f).length, allies: s.yielded ? all.filter(x => s.yielded![x] === f && s.out?.[x] === undefined).length : 0 }; };
/** The two are allies no more, and whoever gave up the throne claims it again. */
export function parted(s: CampaignState, a: SideId, b: SideId): CampaignState {
  if (!allied(s, a, b)) return s;
  const { yielded, called, ...rest } = s, left = Object.fromEntries(Object.entries(yielded!).filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)))), asked = Object.fromEntries(Object.entries(called ?? {}).filter(([x, c]) => !((x === a && c!.by === b) || (x === b && c!.by === a))));
  return { ...rest, ...(Object.keys(left).length && { yielded: left }), ...(Object.keys(asked).length && { called: asked }) };
}
/** `by` has given `to` his word: by a truce, as an ally, or by something he promised in a treaty that still runs. War would break it. */
export const bound = (s: CampaignState, by: SideId, to: SideId): boolean => stanceOf(s, by, to) === 'truce' || (stanceOf(s, by, to) === 'peace' && (allied(s, by, to) || !!s.pacts?.some(p => p.by === by && p.to === to && p.until >= s.turn)));
/** Those a faction is at war with. */
export const warsOf = (s: CampaignState, f: SideId): SideId[] => (s.out?.[f] !== undefined ? [] : sidesOf(s).filter(x => x !== f && s.out?.[x] === undefined && stanceOf(s, f, x) === 'war'));

// ---- Borders ----

/** Whose land a hex is in, when an army of `f` may not enter it because the two are at peace. An ally may. */
export function closedBy(l: Land, s: CampaignState, f: SideId, hex: string): SideId | undefined {
  const r = s.relations && l.regionOf.get(hex), g = r ? s.regions[r] : undefined;
  return g && atPeace(s, f, g) && !allied(s, f, g) ? g : undefined;
}
/** It stands in land that is closed to it, and in no place of its own faction. */
export function trespasses(l: Land, s: CampaignState, a: CampaignArmy): boolean {
  const p = l.placeAt.get(a.hex);
  return !!closedBy(l, s, a.faction, a.hex) && !(p?.kind === 'town' && (s.towns[p.key] ?? startedWith(s, p)) === a.faction);
}

const maps = new WeakMap<MarchMap, WeakMap<object, Map<string, MarchMap>>>();
/** The map an army marches by: without the land that is closed to it. The region it stands in stays open, so that it can leave. */
export function openMap(l: Land, s: CampaignState, a: { readonly faction: SideId; readonly hex: string }): MarchMap {
  const shut = s.relations ? sidesOf(s).filter(f => atPeace(s, a.faction, f) && !allied(s, a.faction, f)) : [];
  if (!shut.length) return l.map;
  const here = closedBy(l, s, a.faction, a.hex) ? l.regionOf.get(a.hex)! : '', id = `${shut.join()}|${here}`;
  let byRegions = maps.get(l.map);
  if (!byRegions) maps.set(l.map, byRegions = new WeakMap());
  let all = byRegions.get(s.regions);
  if (!all) byRegions.set(s.regions, all = new Map());
  let map = all.get(id);
  if (!map) {
    const parts = new Map([...l.map.parts].filter(([h]) => { const r = l.regionOf.get(h), g = r ? s.regions[r] : undefined; return !g || r === here || !shut.includes(g); }));
    all.set(id, map = { ...l.map, parts });
  }
  return map;
}

// ---- Declaring war ----

/** War from the next turn on. Whoever still has a truce breaks his word. `at`: the city by which he claimed the throne again, instead of saying so (#427). */
export function declare(s: CampaignState, by: SideId, on: SideId, news: News, at?: { readonly name: string; readonly hex: string }): CampaignState {
  const broken = bound(s, by, on), oath = allied(s, by, on), again = oath ? (s.yielded![by] === on ? by : on) : undefined, r = relationOf(s, by, on)!, me = s.player, who = by === me ? 'You declare' : `${FACTION_NAMES[by]} declares`, whom = on === me ? 'you' : FACTION_NAMES[on];
  news.add({ kind: 'treaty', treaty: broken ? 'broken' : 'declared', faction: by, on, ...(at && { hex: at.hex }), text: `${at ? `Whoever takes ${at.name} claims the throne. ` : ''}${who} war on ${whom}. It begins next turn.${broken ? ` ${by === me ? 'You break your' : 'It breaks its'} word: ${oath ? 'the two were allies.' : `${stanceOf(s, by, on) === 'truce' ? 'the truce' : 'a treaty'} still held.`}` : ''}${again ? ` ${again === me ? 'You claim' : `${FACTION_NAMES[again]} claims`} the throne again.` : ''}` });
  return { ...withRelation(parted(s, by, on), by, on, { ...r, war: s.turn + 1 }), ...(broken && { broken: [...(s.broken ?? []), { by, to: on, turn: s.turn }] }) };
}

/** Why the player cannot declare war on a faction. */
export function mayDeclare(l: Land, s: CampaignState, on: SideId): true | string {
  const me = s.player, name = FACTION_NAMES[on];
  if (on === me) return 'You cannot declare war on yourself.';
  if (s.out?.[on] !== undefined) return `${name} is eliminated. Its cities stand alone, and you may take them.`;
  if (stanceOf(s, me, on) === 'war') return `You are at war with ${name}.`;
  if (relationOf(s, me, on)!.war !== undefined) return `You are at war with ${name} from next turn on.`;
  // An ally's land is open to him. But he may not wait there and strike from it either.
  const a = s.armies.find(x => { const r = l.regionOf.get(x.hex), p = l.placeAt.get(x.hex); return x.faction === me && !!r && s.regions[r] === on && !(p?.kind === 'town' && (s.towns[p.key] ?? startedWith(s, p)) === me); });
  return a ? `The ${a.name} still stands in the land of ${name}. It has to leave first.` : true;
}

/** At the start of a turn: wars that begin and truces that are over, as he hears of them. */
export function turnOf(s: CampaignState, news: News): CampaignState {
  if (!s.relations) return s;
  let out = s;
  for (const [k, r] of Object.entries(s.relations)) {
    const [a, b] = k.split('|') as [SideId, SideId];
    const other = a === s.player ? b : b === s.player ? a : null, tells = other && s.out?.[other] === undefined;
    if (r.war !== undefined && r.war <= s.turn) {
      out = withRelation(out, a, b, { stance: 'war', since: r.war });
      if (tells) news.add({ kind: 'treaty', treaty: 'begun', faction: other, on: s.player, text: `You are at war with ${FACTION_NAMES[other]}.` });
    }
    else if (r.stance === 'truce' && r.until! < s.turn) {
      out = withRelation(out, a, b, { stance: 'peace', since: s.turn, ...(r.war !== undefined && { war: r.war }) });
      if (tells) news.add({ kind: 'treaty', treaty: 'over', faction: other, on: s.player, text: `Your truce with ${FACTION_NAMES[other]} is over. You are at peace until one of you declares war.` });
    }
  }
  return out;
}

/** Ends a war, or binds two at peace, for so many turns with this one. A war that was declared does not come. */
export const truce = (s: CampaignState, a: SideId, b: SideId, turns: number): CampaignState => withRelation(s, a, b, { stance: 'truce', since: s.turn, until: s.turn + turns - 1 });
