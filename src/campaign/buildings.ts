// Buildings (#352; Eric, Dec 25: "in RTW the cities would build features like barracks, foundries, etc to improve the capabilities").
// They decide who trains what. Here are that rule, the orders `erect` and `abandon`, what the panel shows, and how a steward
// repairs. What stands, and what a capture does to it, is in built.ts.
import { BUILDINGS, type Building, type BuildingView, type CampaignOrder, type CampaignState, type CityView, type PlaceId, type RecruitOffer, type Work } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { isGeneral, typeOf } from './armies';
import { growingAt, levelOf, levels, many, portsAt, standing, startOf, withWork, workAt, type Level } from './built';
import { marketCoin, pay } from './economy';
import { growthOf, mayGrow, stopGrowing } from './growth';
import { isElite } from './elites';
import type { Land, Place } from './land';
import { list, type News } from './news';
import { holderOf, ownPlace } from './places';
import { bestFoot, besieged, NEAR, roster } from './recruit';
import { forgeMakes } from './metal';
import { BATCH, BUILD, FOUNDRY_BATCHES, GRANARY_MORE, ROOM, SLOTS, STEWARD_COIN, TOWN_LEVEL, YARD_MORE } from './rules';

type Erect = Extract<CampaignOrder, { kind: 'erect' | 'abandon' }>;

// ---- Who trains what ----

/** The building that trains a type for a faction, and the level it takes. */
export function needs(f: FactionCode, t: string): readonly [Building, 1 | 2] {
  if (isElite({ t })) return ['forge', 2];
  const { cls, weight } = typeOf(t), light = weight !== 'heavy' || !roster(f).some(x => typeOf(x).cls === 'cav' && typeOf(x).weight !== 'heavy'); // a faction with no light horse has its heavy horse from level 1 on
  return cls === 'cav' ? ['stables', light ? 1 : 2] : cls === 'inf' ? ['barracks', t === bestFoot(f) ? 2 : 1] : ['range', 1];
}
const trainsAt = (f: FactionCode, b: Building, level: Level): string[] => roster(f).filter(t => { const [x, n] = needs(f, t); return x === b && n <= level; });
/** How many a place trains at a time: by its size, and one in a small place that has a building to train in. */
export const slotsOf = (s: CampaignState, p: Place): number => { const n = p.size ? SLOTS[p.kind][p.size] : 0; return n || (p.size && (['barracks', 'range', 'stables'] as const).some(b => levelOf(s, p, b)) ? 1 : 0); };
/** True when what stands in the place can train the type, whatever else is missing. */
export function teaches(s: CampaignState, p: Place, f: FactionCode, t: string): true | string {
  if (isGeneral({ t })) return p.kind === 'capital' || 'Only a capital finds men for the guard.';
  const [b, level] = needs(f, t), now = levelOf(s, p, b);
  if (now >= level) return true;
  if (p.kind === 'town' && level > TOWN_LEVEL) return 'Only a capital can train them.';
  // Without the name of the type, so that the panel says it once for all who lack the same.
  return level > 1 ? `It takes ${many(b) ? b : `a ${b}`} of level ${level}, and ${p.name} has ${now ? `level ${now}` : 'none'}.` : `It takes ${many(b) ? b : `a ${b}`}, and ${p.name} has none.`;
}

/** The building level a type still takes in this place, or nothing when it stands. */
export function lacking(s: CampaignState, p: Place, f: FactionCode, t: string): RecruitOffer['lacks'] {
  const [building, level] = needs(f, t);
  return levelOf(s, p, building) >= level ? undefined : { building, level, here: p.kind === 'capital' || level <= TOWN_LEVEL };
}

// ---- Building ----

const priceOf = (b: Building, level: 1 | 2): { coin: number; turns: number } => { const [coin, turns] = BUILD[b][level - 1]!; return { coin, turns }; };
export const roomOf = (p: Place): number => (p.size ? ROOM[p.kind][p.size] : 0);
/** Every level that stands or is going up. A work is always one level. A wall goes round the city and takes none of its room. */
const used = (s: CampaignState, p: Place): number => { const w = workAt(s, p); return levels(standing(s, p)) - levelOf(s, p, 'wall') + (w && w.building !== 'wall' ? 1 : 0); };

/** The highest level that would do something for this holder in a place like this. */
function mostAt(l: Land, p: Place, f: FactionCode, b: Building): Level {
  if (!p.size || (b === 'shipyard' && !portsAt(l, p).length) || (b === 'wall' && p.kind === 'town')) return 0;
  const most = Math.min(BUILD[b].length, p.kind === 'town' ? TOWN_LEVEL : 2) as 1 | 2;
  if (b !== 'barracks' && b !== 'range' && b !== 'stables') return most;
  const does = trainsAt(f, b, most);
  return Math.max(0, ...does.map(t => needs(f, t)[1])) as Level;
}
const nextOf = (l: Land, s: CampaignState, p: Place, b: Building): 1 | 2 | null => { const now = levelOf(s, p, b); return now < mostAt(l, p, holderOf(s, p), b) ? ((now + 1) as 1 | 2) : null; };
/** Whether the holder can begin the next level now, or why not. */
function canErect(s: CampaignState, p: Place, b: Building, level: 1 | 2): true | string {
  const w = workAt(s, p), { coin } = priceOf(b, level), has = s.economy!.treasury[holderOf(s, p)].coin;
  if (growingAt(s, p)) return `${p.name} is growing, and nothing else goes up there meanwhile.`;
  if (w) return w.building === b ? 'It is going up now.' : `${p.name} builds one thing at a time, and is at work on its ${w.building}.`;
  if (b !== 'wall' && used(s, p) >= roomOf(p)) return `${p.name} has no room for more.`;
  if (besieged(s, p)) return NEAR;
  return has >= coin || `It costs ${coin} coin, and you have ${has}.`;
}
/** Coin is paid and the work begins. Ask `canErect` first. */
function begin(s: CampaignState, p: Place, building: Building, level: 1 | 2): CampaignState {
  const { coin, turns } = priceOf(building, level), work: Work = { building, level, ready: s.turn + turns };
  return withWork(pay(s, holderOf(s, p), -coin), p, work);
}
/** Why a building can never go higher in this place, for this holder. */
function noMore(l: Land, s: CampaignState, p: Place, b: Building): string {
  const now = levelOf(s, p, b), f = holderOf(s, p);
  if (b === 'shipyard' && !portsAt(l, p).length) return `${p.name} has no harbor.`;
  if (!p.size) return `${p.name} has no room for more.`;
  if (b === 'wall' && p.kind === 'town') return `${p.name} is a town, and only a capital has a wall of stone.`;
  if (now >= (p.kind === 'town' ? TOWN_LEVEL : BUILD[b].length)) return p.kind === 'town' && now < BUILD[b].length ? `${p.name} is a town, and only a capital builds higher.` : 'It goes no higher.';
  const all = trainsAt(f, b, 2);
  return all.length && !now ? `Only a capital can train ${list(all.map(t => typeOf(t).label))}.` : 'It would train nobody more for you.';
}

/** The orders `erect` and `abandon`, for the player. Words when refused. */
export function construct(l: Land, s: CampaignState, o: Erect, news: News): CampaignState | string {
  const p = ownPlace(l, s, o.place, news);
  if (typeof p === 'string') return p;
  if (o.kind === 'abandon') {
    const w = workAt(s, p);
    if (growingAt(s, p)) return stopGrowing(s, p);
    if (!w) return `Nothing is going up in ${p.name}.`;
    const { coin, turns } = priceOf(w.building, w.level), next = withWork(s, p, undefined);
    return w.ready - turns === s.turn ? pay(next, s.player, coin) : next;
  }
  if (!BUILDINGS.includes(o.building)) return 'Nobody knows how to build that.';
  const level = nextOf(l, s, p, o.building);
  if (!level) return noMore(l, s, p, o.building);
  const ok = canErect(s, p, o.building, level);
  return ok === true ? begin(s, p, o.building, level) : ok;
}

// ---- What the player sees ----

/** What a building does at a level, in plain words. With `from`, only what it does more than at that one. */
function does(l: Land, s: CampaignState, p: Place, b: Building, level: 1 | 2, from: Level = 0): string {
  const f = holderOf(s, p), more = <T>(of: (n: Level) => number, words: (n: number) => T): T => words(of(level) - of(from));
  if (b === 'wall') return 'Shuts its gate to an enemy, who has to break in.';
  if (b === 'market') return more(n => (n ? marketCoin(l, s, p, n) : 0), n => `Brings ${n} more coin a turn.`);
  if (b === 'granary') return more(n => (n ? GRANARY_MORE[n - 1]! : 0), n => `Stores ${n} more grain.`);
  if (b === 'foundry') return `Makes up to ${FOUNDRY_BATCHES[level - 1]! * BATCH.bronze} bronze a turn out of copper and tin.`;
  if (b === 'forge') return `${level > 1 ? 'Makes armor of iron and bronze too' : 'Makes arms of iron'}, up to ${forgeMakes(f, level)} ${level > 1 ? 'pieces' : 'arms'} a turn.`;
  if (b === 'shipyard') { const at = portsAt(l, p).map(x => x.name); return at.length ? `Builds ${YARD_MORE} more squadron at a time in ${list(at)}.` : 'Its harbor belongs to a town now.'; }
  const names = (ts: readonly string[]): string => list(ts.map(t => typeOf(t).label)), old = trainsAt(f, b, from), now = trainsAt(f, b, level).filter(t => !old.includes(t));
  if (now.length) return from && old.length ? `Trains ${names(now)} too.` : `Trains ${names(now)}.`;
  return 'Trains nobody for you.';
}
/** The next level of a building in a place, what it costs, and whether its holder can begin it now, or why not. Null when it goes no higher there. */
export function nextLevel(l: Land, s: CampaignState, p: Place, b: Building): { readonly level: 1 | 2; readonly coin: number; readonly ok: true | string } | null { const level = nextOf(l, s, p, b); return level && { level, coin: priceOf(b, level).coin, ok: canErect(s, p, b, level) }; }
/** What the panel of one of his places shows of its buildings. */
export function site(l: Land, s: CampaignState, p: Place): Pick<CityView, 'buildings' | 'room' | 'work' | 'growth'> {
  const work = workAt(s, p), growth = growthOf(l, s, p);
  return {
    buildings: BUILDINGS.filter(b => b !== 'wall' || p.kind === 'capital').map((building): BuildingView => {
      const level = levelOf(s, p, building), next = nextOf(l, s, p, building);
      return { building, level, does: level ? does(l, s, p, building, level) : '', next: next && { level: next, ...priceOf(building, next), does: does(l, s, p, building, next, level), ok: canErect(s, p, building, next) }, ...(!next && { end: noMore(l, s, p, building) }) };
    }),
    room: { used: used(s, p), most: roomOf(p) }, work: work ? { ...work, turnsLeft: work.ready - s.turn } : null, ...(growth && { growth }),
  };
}
/** The player's places where nothing is going up and something could begin now, a building or the next size, the largest first. A wall does not count, or every full city would ask for one. */
export const idlePlaces = (l: Land, s: CampaignState): PlaceId[] => l.places.filter(p => holderOf(s, p) === s.player && !workAt(s, p) && (BUILDINGS.some(b => { if (b === 'wall') return false; const n = nextOf(l, s, p, b); return n && canErect(s, p, b, n) === true; }) || mayGrow(l, s, p) === true))
  .sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || (a.kind === b.kind ? 0 : a.kind === 'capital' ? -1 : 1) || (a.id < b.id ? -1 : 1)).map(p => p.id);

// ---- The other factions ----

/** A steward begins a level where he can, if it leaves him so much coin. Null when it cannot be. */
export const raises = (l: Land, s: CampaignState, p: Place, b: Building, level: 1 | 2, least: number): CampaignState | null => (nextOf(l, s, p, b) === level && canErect(s, p, b, level) === true && s.economy!.treasury[holderOf(s, p)].coin - priceOf(b, level).coin >= least ? begin(s, p, b, level) : null);

/**
 * A steward gives a capital back what it began the campaign with, and builds nothing else. One work a turn for each faction, in
 * the first of `order` that lacks something, the first levels before the second. Only with coin that his men and their `bread` leave over.
 */
export function rebuild(l: Land, s: CampaignState, order: readonly Place[], bread: number): CampaignState {
  for (const p of order) for (const level of [1, 2] as const) for (const b of BUILDINGS) {
    const next = (startOf(p)[b] ?? 0) < level ? null : raises(l, s, p, b, level, STEWARD_COIN.short + bread);
    if (next) return next;
  }
  return s;
}
