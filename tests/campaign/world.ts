// Worlds for the campaign tests: small made-up ones where every cost is plain, and the real map.
import { type SideId, sidesOf } from '../../src/shared/campaign';
import { readFileSync } from 'node:fs';
import { FACTIONS, type CampaignApi, type CampaignArmy, type CampaignEvent, type CampaignOrder, type CampaignState, type CampaignWorld, type Economy, type SeaOrder } from '../../src/shared/campaign';
import type { FactionCode, Harbor, HexMovement, MovementRules, SnowPass, TownRecord, WaterKind } from '../../src/shared/hexmap';
import { STEWARD_WAR, WARLIKE } from '../../src/campaign/rules';
import { roomOf } from '../../src/campaign/ships';
import { INTERIM_RULES } from '../../src/shared/march';

export interface Small {
  hexes: string[];
  /** Where each faction's capital stands. Each capital has a region of its own hex, the first one all the rest. */
  seats: Partial<Record<SideId, string>>;
  /** More regions, each with a capital of its own. Its other hexes are cut out of the first faction's land. Its id is `r-<name>`. */
  more?: { name: string; faction: SideId; hex: string; hexes?: string[]; size?: number }[];
  /** In the first faction's region, or in the one named. */
  towns?: { id: string; name: string; hex: string; region?: string }[];
  parts?: Record<string, HexMovement['parts']>;
  snow?: SnowPass[];
  blocked?: [string, string][];
  /** Hexes too high to enter. */
  high?: string[];
  rules?: Partial<MovementRules>;
  /** Water: hexes of `hexes` get it beside their land, all others are sea and nothing else. */
  water?: Record<string, WaterKind>;
  harbors?: { id: string; hex: string; name?: string; quality?: Harbor['quality']; town?: string }[];
  /** Rivers boats go up, from the sea to the head. */
  boats?: string[][];
}

/** Flat ground: a step costs 1 in summer and autumn, 1.1 in spring, 1.35 in winter. */
export const row = (n: number, r = 0): string[] => Array.from({ length: n }, (_, q) => `${q},${r}`);

export function small(o: Small): CampaignWorld {
  const seats = Object.entries(o.seats) as [SideId, string][], more = o.more ?? [], taken = new Set([...seats.map(s => s[1]), ...more.flatMap(m => [m.hex, ...(m.hexes ?? [])])]), high = new Set(o.high ?? []);
  const region = ([faction, hex]: [SideId, string], i: number) => ({ id: `r-${faction}`, name: `Seat ${faction}`, faction, seat: true, hex, hexes: i ? [hex] : [hex, ...o.hexes.filter(h => !taken.has(h))], neighbours: [] });
  const world = {
    grid: { hexes: [...new Set([...o.hexes, ...Object.keys(o.water ?? {})])].map(id => ({ id })) },
    terrain: { hexes: o.hexes.map(id => ({ id, terrain: { plains: 1 }, ...(high.has(id) && { impassable: true }) })) },
    regions: { regions: [...seats.map(region), ...more.map(m => ({ id: `r-${m.name}`, name: m.name, faction: m.faction, hex: m.hex, hexes: [...new Set([m.hex, ...(m.hexes ?? [])])], neighbours: [] }))], candidates: [] },
    roads: { roads: [], tracks: [] },
    rivers: { blocked: (o.blocked ?? []).map(([a, b]) => ({ a, b, river: 'Test River' })), slow: [], crossings: [], navigable: (o.boats ?? []).map(hexes => ({ hexes })) },
    movement: { meta: {}, rules: { ...INTERIM_RULES, allowance: 4, snowLoss: 0.15, ...o.rules }, snow: o.snow, hexes: [...o.hexes.filter(h => !high.has(h)).map(id => ({ id, parts: o.parts?.[id] ?? {}, ...(o.water?.[id] && { water: o.water[id] }) })), ...Object.entries(o.water ?? {}).filter(([id]) => !o.hexes.includes(id)).map(([id, water]) => ({ id, water }))], harbors: (o.harbors ?? []).map(h => ({ name: `Port ${h.id}`, quality: 'good', ...h })) },
    settlements: { capitals: Object.fromEntries(more.flatMap(m => (m.size ? [[`r-${m.name}`, m.size]] : []))), towns: (o.towns ?? []).map(t => ({ ...t, region: t.region ?? `r-${seats[0]![0]}`, holds: (o.harbors ?? []).filter(h => h.town === t.id).map(h => ({ kind: 'harbor', id: h.id })) }) as unknown as TownRecord), villages: [] },
    // Nobody goes hungry and nobody has coin to earn, so that a scene is about nothing else.
    resources: { hexes: [], ores: [], regions: [...seats.map(([f]) => `r-${f}`), ...more.map(m => `r-${m.name}`)].map(id => ({ id, faction: 'valley', yields: { grain: 1_000_000 }, ores: [] })), claims: [] },
  };
  return world as unknown as CampaignWorld;
}

const read = <T>(f: string): T => JSON.parse(readFileSync(`data/hex/${f}-10mi.json`, 'utf8')) as T;
let real: CampaignWorld | undefined;
export const realWorld = (): CampaignWorld => (real ??= {
  grid: read('grid'), terrain: read('terrain'), regions: read('regions'), roads: read('roads'),
  rivers: read('rivers'), movement: read('movement'), settlements: read('settlements'), resources: read('resources'),
});

export const reload = (s: CampaignState): CampaignState => JSON.parse(JSON.stringify(s)) as CampaignState;
export const armyOf = (s: CampaignState, f: SideId): CampaignArmy => s.armies.find(a => a.faction === f)!;
export const count = (a: CampaignArmy): number => a.units.reduce((n, u) => n + u.men, 0);
/** Only the first army of each faction, for a scene of its own: no second armies and no garrisons. */
export const mainOnly = (s: CampaignState): CampaignState => ({ ...s, armies: s.armies.filter(a => armyOf(s, a.faction) === a), garrisons: {} });
/** With a small Morivik army near Aquilar's capital that a far bigger one can chase. New campaigns had one until Dec 24, 2026. */
export const withPrey = (s: CampaignState): CampaignState => {
  const id = s.nextId, units = [{ t: 'hc_riders', name: 'Clan Riders', men: 48 }, { t: 'skirm', name: 'Clan Javelins I', men: 40 }, { t: 'archer', name: 'Clan Archers I', men: 60 }];
  return { ...s, nextId: id + 1 + units.length, armies: [...s.armies, { id, faction: 'cascadia', name: 'Morivik scouting party', hex: '-21,17', left: 0, units: units.map((u, i) => ({ id: id + 1 + i, ...u })) }] };
};
/** Everybody has bread for this turn, also a faction with no land left. */
export const fed = (s: CampaignState): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: Object.fromEntries(FACTIONS.map(f => [f, { ...s.economy!.treasury[f], grain: 100_000 }])) as unknown as Economy['treasury'] } });
/** How often stewards start wars, for a scene or a file that is about something else. They still defend and take back what was theirs. Each test file has its own copy of the rules. */
export const warlike = (level: keyof typeof WARLIKE | 'never'): void => { Object.assign(STEWARD_WAR, level === 'never' ? { looks: 0 } : WARLIKE[level]); };
/** The state with an army changed by hand, to set a scene. */
export const put = (s: CampaignState, id: number, c: Partial<CampaignArmy>): CampaignState => ({ ...s, armies: s.armies.map(a => (a.id === id ? { ...a, ...c } : a)) });

/** The state with a steward's army on its way to a place, for a scene that needs him to come. An army nobody plays goes nowhere by a `goal` alone (#342). */
export const sent = (s: CampaignState, id: number, place: string): CampaignState => {
  const a = s.armies.find(x => x.id === id)!;
  return { ...s, aims: { ...s.aims, [a.faction]: { place, since: s.turn, stage: 'attack', muster: a.hex, armies: [id] } } };
};

/** Gives orders one after the other. A refusal fails the test. */
export class Game {
  events: readonly CampaignEvent[] = [];
  /** Whether a sea battle of the player's waits for its own order (#379). Else `do` has it settled at once, and what comes of it is added to `events`, so that a scene about something else needs no word about it. */
  waits = false;
  constructor(readonly api: CampaignApi, public s: CampaignState) {}
  do(o: CampaignOrder | SeaOrder): this {
    const before = JSON.stringify(this.s), r = this.api.apply(this.s, o);
    if (JSON.stringify(this.s) !== before) throw new Error(`${o.kind} changed the state it was given`);
    if (!r.ok) throw new Error(`${o.kind} refused: ${r.reason}`);
    this.s = r.state;
    this.events = r.events;
    check(this.s);
    while (this.s.seaBattle && !this.waits) { const { events } = this; this.waits = true; this.do({ kind: 'seaBattle' }); this.waits = false; this.events = [...events, ...this.events]; }
    return this;
  }
  no(o: CampaignOrder | SeaOrder): string {
    const r = this.api.apply(this.s, o);
    if (r.ok) throw new Error(`${o.kind} was not refused`);
    return r.reason;
  }
  /** Settle the pending battle: each side keeps and loses by flight these shares of every unit. */
  fight(winner: 0 | 1 | -1, keep: [number, number], flee: [number, number] = [0, 0]): this {
    const sides = this.api.battleArmies(this.s)!;
    const cut = (i: 0 | 1) => sides[i].units.map(u => { const left = Math.floor(u.men! * keep[i]), fled = Math.floor(u.men! * flee[i]); return { left, fled, killed: u.men! - left - fled }; });
    return this.do({ kind: 'battle', winner, units: [cut(0), cut(1)] });
  }
  army(f: SideId): CampaignArmy { return armyOf(this.s, f); }
  get text(): string { return this.events.map(e => e.text).join(' '); }
}

/** What has to be true of every state the engine hands out. */
export function check(s: CampaignState): void {
  if (JSON.stringify(reload(s)) !== JSON.stringify(s) || Object.values(s).some(v => v === undefined)) throw new Error('not plain JSON');
  const inside = Object.values(s.garrisons ?? {}), ids = [...s.armies.flatMap(a => [a.id, ...a.units.map(u => u.id)]), ...inside.flatMap(us => us.map(u => u.id))];
  if (inside.some(us => !us.length || us.some(u => !Number.isSafeInteger(u.men) || u.men < 1))) throw new Error('an empty garrison');
  if (new Set(ids).size !== ids.length || ids.some(i => i >= s.nextId)) throw new Error('an id is used twice');
  if (s.armies.some((a, i) => i > 0 && a.id <= s.armies[i - 1]!.id)) throw new Error('armies out of order');
  for (const a of s.armies) {
    if (!a.units.length || a.units.some(u => !Number.isSafeInteger(u.men) || u.men < 1)) throw new Error('an empty unit or army');
    if (!Number.isSafeInteger(a.left) || a.left < 0) throw new Error(`allowance left is ${a.left}`);
    if (a.goal === a.hex) throw new Error('a goal that has been reached');
    if (s.armies.some(b => b.hex === a.hex && b.faction !== a.faction)) throw new Error(`enemies share ${a.hex}`);
  }
  for (const [i, run] of (s.explored ?? []).entries()) {
    const [r, a, b] = run.split(',').map(Number) as [number, number, number], [r0, , b0] = (s.explored![i - 1] ?? '-9999,0,0').split(',').map(Number) as [number, number, number];
    if (`${r},${a},${b}` !== run || a > b || r < r0 || (r === r0 && a <= b0)) throw new Error(`ground out of order: ${run}`);
  }
  const sea = s.seaBattle;
  if (sea && (s.battle || !sea.defenders.length || ![sea.attacker, ...sea.defenders].every(id => s.fleets?.some(f => f.id === id)) || !sea.defenders.every(id => s.fleets!.find(f => f.id === id)!.hex === sea.hex))) throw new Error('a sea battle that cannot be');
  const fleets = s.fleets ?? [], yards = s.shipyards ?? [], afloat = [...fleets.flatMap(f => [f.id, ...f.ships.map(x => x.id), ...(f.army ? [f.army.id, ...f.army.units.map(u => u.id)] : [])]), ...yards.map(b => b.id)];
  if (s.fleets?.length === 0 || s.shipyards?.length === 0) throw new Error('an empty list of ships');
  if (new Set([...ids, ...afloat]).size !== ids.length + afloat.length || afloat.some(i => i >= s.nextId)) throw new Error('an id at sea is used twice');
  if (fleets.some((f, i) => i > 0 && f.id <= fleets[i - 1]!.id)) throw new Error('fleets out of order');
  for (const f of fleets) {
    if (!f.ships.length || f.ships.some(x => !Number.isSafeInteger(x.hull) || x.hull < 1 || x.hull > 100)) throw new Error('a ship that is none');
    if (!Number.isSafeInteger(f.left) || f.left < 0 || f.goal === f.hex) throw new Error(`${f.name}: ${f.left} left, goal ${f.goal}`);
    if (f.army && (!f.army.units.length || f.army.units.some(u => !Number.isSafeInteger(u.men) || u.men < 1) || f.army.left < 0 || count(f.army) > roomOf(f))) throw new Error(`${f.name} carries what it cannot`);
  }
  const e = s.economy;
  if (e) {
    if (Object.values(e.treasury).some(t => t.coin < 0 || t.grain < 0) || Object.values(e.men).some(n => n < 0)) throw new Error('somebody owes coin, grain or men');
    if (e.training.some((t, i) => ids.includes(t.id) || t.id >= s.nextId || (i > 0 && t.id <= e.training[i - 1]!.id))) throw new Error('training out of order');
    const on = e.caravans ?? [], amounts = [...Object.values(e.stores ?? {}), ...on.map(c => c.load)];
    if (e.caravans?.length === 0 || amounts.some(g => !Object.values(g).length || Object.values(g).some(n => !Number.isSafeInteger(n) || n < 1))) throw new Error('an empty store, load or list of caravans');
    if (on.some((c, i) => !c.way.length || c.id >= s.nextId || [...ids, ...afloat, ...e.training.map(t => t.id)].includes(c.id) || (i > 0 && c.id <= on[i - 1]!.id))) throw new Error('caravans out of order');
  }
  for (const [what, all] of [['built', e?.built], ['works', e?.works], ['sizes', e?.sizes], ['growing', e?.growing], ['good', e?.good]] as const) if (all && !Object.keys(all).length) throw new Error(`an empty list: ${what}`);
  if (Object.values(e?.built ?? {}).some(b => Object.values(b).some(n => n !== 1 && n !== 2)) || Object.values(e?.works ?? {}).some(w => !Number.isSafeInteger(w.ready) || w.ready <= s.turn)) throw new Error('a building of no level, or a work that should be done');
  if (Object.values(e?.sizes ?? {}).some(n => ![1, 2, 3, 4, 5].includes(n)) || Object.entries(e?.growing ?? {}).some(([id, g]) => !Number.isSafeInteger(g.ready) || g.ready <= s.turn || !!e!.works?.[id]) || Object.values(e?.good ?? {}).some(n => !Number.isSafeInteger(n) || n < 1)) throw new Error('a size that is none, a place that should have grown or builds meanwhile, or no good turns');
  const b = s.battle, met = b && s.armies.find(a => a.id === b.defender);
  if (b && !(s.armies.some(a => a.id === b.attacker) && (met ? met.hex === b.hex : b.defender === 0 && !!b.place && !!s.garrisons?.[b.place]))) throw new Error('a battle without its armies');
  const sites = Object.entries(s.founded ?? {});
  if (s.founded && !sites.length) throw new Error('an empty list of founded towns');
  if (sites.some(([id, x]) => (s.towns[id] === undefined) !== (x.ready > s.turn))) throw new Error('a town that stands too early or too late');
  if (s.armies.some(a => a.stand === false)) throw new Error('an order to stand that is none');
  if (!sidesOf(s).includes(s.player)) throw new Error('no player');
}
