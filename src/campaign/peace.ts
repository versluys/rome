// How two factions stand to each other (Eric, Dec 26, #378): war, peace or a truce. A campaign saved before it has no
// `relations`, and everybody in it is at war as ever. The cities of a faction that is out (#344) are at peace with nobody.
//
// At peace an army may not enter the land of the other. One that stands there when peace comes may only leave, and does
// so by itself. And nobody can declare war while an army of his is in that land: so nobody waits in safety before a wall.
import { FACTION_NAMES, FACTIONS, type CampaignArmy, type CampaignState, type Relation, type Stance } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import type { MarchMap } from '../shared/march';
import type { Land } from './land';
import type { News } from './news';

const key = (a: FactionCode, b: FactionCode): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PEACE: Relation = { stance: 'peace', since: 1 };
export const relationOf = (s: CampaignState, a: FactionCode, b: FactionCode): Relation | undefined => s.relations && (s.relations[key(a, b)] ?? PEACE);
export const withRelation = (s: CampaignState, a: FactionCode, b: FactionCode, r: Relation): CampaignState => ({ ...s, relations: { ...s.relations, [key(a, b)]: r } });

/** How they stand this turn. */
export function stanceOf(s: CampaignState, a: FactionCode, b: FactionCode): Stance {
  const r = relationOf(s, a, b);
  if (!r || s.out?.[a] !== undefined || s.out?.[b] !== undefined || (r.war !== undefined && r.war <= s.turn)) return 'war';
  return r.stance === 'truce' && r.until! < s.turn ? 'peace' : r.stance;
}
/** Two factions that do not fight, by peace or by a truce. */
export const atPeace = (s: CampaignState, a: FactionCode, b: FactionCode): boolean => a !== b && stanceOf(s, a, b) !== 'war';
/** `by` has given `to` his word: by a truce, or by something he promised in a treaty that still runs. War would break it. */
export const bound = (s: CampaignState, by: FactionCode, to: FactionCode): boolean => stanceOf(s, by, to) === 'truce' || (stanceOf(s, by, to) === 'peace' && !!s.pacts?.some(p => p.by === by && p.to === to && p.until >= s.turn));
/** Those a faction is at war with. */
export const warsOf = (s: CampaignState, f: FactionCode): FactionCode[] => (s.out?.[f] !== undefined ? [] : FACTIONS.filter(x => x !== f && s.out?.[x] === undefined && stanceOf(s, f, x) === 'war'));

// ---- Borders ----

/** Whose land a hex is in, when an army of `f` may not enter it because the two are at peace. */
export function closedBy(l: Land, s: CampaignState, f: FactionCode, hex: string): FactionCode | undefined {
  const r = s.relations && l.regionOf.get(hex), g = r ? s.regions[r] : undefined;
  return g && atPeace(s, f, g) ? g : undefined;
}
/** It stands in land that is closed to it, and in no place of its own faction. */
export function trespasses(l: Land, s: CampaignState, a: CampaignArmy): boolean {
  const p = l.placeAt.get(a.hex);
  return !!closedBy(l, s, a.faction, a.hex) && !(p?.kind === 'town' && (s.towns[p.key] ?? p.home) === a.faction);
}

const maps = new WeakMap<MarchMap, WeakMap<object, Map<string, MarchMap>>>();
/** The map an army marches by: without the land that is closed to it. The region it stands in stays open, so that it can leave. */
export function openMap(l: Land, s: CampaignState, a: { readonly faction: FactionCode; readonly hex: string }): MarchMap {
  const shut = s.relations ? FACTIONS.filter(f => atPeace(s, a.faction, f)) : [];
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

/** War from the next turn on. Whoever still has a truce breaks his word. */
export function declare(s: CampaignState, by: FactionCode, on: FactionCode, news: News, where?: string): CampaignState {
  const broken = bound(s, by, on), r = relationOf(s, by, on)!, me = s.player, who = by === me ? 'You declare' : `${FACTION_NAMES[by]} declares`, whom = on === me ? 'you' : FACTION_NAMES[on];
  news.add({ kind: 'treaty', treaty: broken ? 'broken' : 'declared', faction: by, on, ...(where && { hex: where }), text: `${who} war on ${whom}. It begins next turn.${broken ? ` ${by === me ? 'You break your' : 'It breaks its'} word: ${stanceOf(s, by, on) === 'truce' ? 'the truce' : 'a treaty'} still held.` : ''}` });
  return { ...withRelation(s, by, on, { ...r, war: s.turn + 1 }), ...(broken && { broken: [...(s.broken ?? []), { by, to: on, turn: s.turn }] }) };
}

/** Why the player cannot declare war on a faction. */
export function mayDeclare(l: Land, s: CampaignState, on: FactionCode): true | string {
  const me = s.player, name = FACTION_NAMES[on];
  if (on === me) return 'You cannot declare war on yourself.';
  if (s.out?.[on] !== undefined) return `${name} is eliminated. Its cities stand alone, and you may take them.`;
  if (stanceOf(s, me, on) === 'war') return `You are at war with ${name}.`;
  if (relationOf(s, me, on)!.war !== undefined) return `You are at war with ${name} from next turn on.`;
  const a = s.armies.find(x => x.faction === me && closedBy(l, s, me, x.hex) === on && trespasses(l, s, x));
  return a ? `The ${a.name} still stands in the land of ${name}. It has to leave first.` : true;
}

/** At the start of a turn: wars that begin and truces that are over, as he hears of them. */
export function turnOf(s: CampaignState, news: News): CampaignState {
  if (!s.relations) return s;
  let out = s;
  for (const [k, r] of Object.entries(s.relations)) {
    const [a, b] = k.split('|') as [FactionCode, FactionCode];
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
export const truce = (s: CampaignState, a: FactionCode, b: FactionCode, turns: number): CampaignState => withRelation(s, a, b, { stance: 'truce', since: s.turn, until: s.turn + turns - 1 });
