// Plays whole campaigns to see what buildings are worth (#352): the same stand-in player with different plans for his coin.
// He is simpler than any real one, and every battle is settled by the engine's own rule, never fought in 3D.
import { createCampaign } from '../../../src/campaign';
import { costOf, isGeneral, kitPercent, menOf, typeOf } from '../../../src/campaign/armies';
import { marketCoin, mostMen } from '../../../src/campaign/economy';
import { apart, type Place } from '../../../src/campaign/land';
import { drawsOn, mined } from '../../../src/campaign/metal';
import { fighters } from '../../../src/campaign/battles';
import { asOne, holderOf } from '../../../src/campaign/places';
import { strength } from '../../../src/campaign/settle';
import { garrisonSize } from '../../../src/campaign/start';
import { BUILD, GROW_FULL, SETTLE_WORTH } from '../../../src/campaign/rules';
import { FACTIONS, type Building, type CampaignArmy, type CampaignOrder, type CampaignState, type CampaignUnit, type Goods, peopleOf } from '../../../src/shared/campaign';
import type { FactionCode } from '../../../src/shared/hexmap';
import { land } from '../tin';
import { realWorld } from '../world';

/** `none` never builds. `repair` only gives large capitals and those at the front their barracks and range back. The others do that too, and besides build only markets, only barracks, ranges and stables at the front, only granaries, or in `mixed` the quickest markets, then the front, then other markets.
 * `roads` (#306) paves his own roads that lead to those capitals at the front, the shortest first.
 * `low` is `repair` with low taxes all along. `grow` puts his coin into growing cities, what pays soonest first, and in the regions he wants to grow next he raises only men they can spare.
 * `growlow` does the same with low taxes all along, and `both` with his own taxes and after the quickest markets.
 * `arms` (#359) builds one forge and gives arms to his men, `smithy` also a foundry and the forge's second level, for armor, and `smithmix` does that after the quickest markets.
 */
export type Plan = 'none' | 'repair' | 'roads' | 'markets' | 'troops' | 'mixed' | 'granary' | 'low' | 'grow' | 'growlow' | 'both' | 'arms' | 'smithy' | 'smithmix';
export const PLANS: readonly Plan[] = ['none', 'repair', 'roads', 'markets', 'troops', 'mixed', 'granary', 'low', 'grow', 'growlow', 'both', 'arms', 'smithy', 'smithmix'];
export interface Row {
  plan: Plan; player: FactionCode; seed: number;
  /** At the start of every turn: his regions, what his places bring in at normal taxes, what all his men are worth in battle, and his coin. */
  land: number[]; coin: number[]; army: number[]; chest: number[];
  /** Begun, by building and level, and the coin that went into them. */
  built: Record<string, number>; /** Every place that has grown: the turn, whether it is a town, and its size since. */ grew: [turn: number, town: boolean, size: number][]; /** How many of his capitals have each size, 3 to 5, at the end. */ sizes: number[]; spent: number; took: number; lost: number; fought: number; hungry: number; ms: number; worst: number;
  /** For every faction (#359): the turn in which its first armed unit is in the field with an army, or 0, and at the start of every turn its units with arms, with armor, and all. */
  marches: Record<FactionCode, number>; armed: Record<FactionCode, [arms: number, armor: number, all: number][]>;
  /** For every faction at the start of every turn: its armies in the field of FIELD units and more, those of them in which every unit but the guard has arms, those in which every one has both, those in which half have both, and how many units, with both and all, its best such army has. */
  field: Record<FactionCode, [armies: number, arms: number, both: number, half: number, best: number, of: number][]>;
  /** Battles he fought against armies or cities: when, whom, whether he attacked, how many in a hundred of his units and of theirs have both pieces and how many have one, and whether he won. */
  met: [turn: number, foe: FactionCode, attacks: boolean, both: number, one: number, hisBoth: number, hisOne: number, won: boolean][];
  /** Coin he paid for fitting, and pieces he bought and iron he bought. */ fitted: number; bought: Goods;
  /** Why his cities sent for nothing, with the numbers cut out, and in how many turns. */ idle: Record<string, number>;
}

/** An army is one of so many units and more, the general's guard not counted. */
const FIELD = 5;
/** Of his coin he puts at most HOLD into buildings in a turn, and keeps KEEP. A market has to pay for itself in SOON turns, and QUICK ones come before all else in the mixed plan. The front: the FRONTS capitals nearest to somebody else's, at most FRONT hexes away. */
const HOLD = 0.5, KEEP = 300, FRONT = 14, FRONTS = 3, SOON = 20, QUICK = 12;
/** Whoever grows cities lays aside SAVED of what comes in for it, spends it on nothing else, and grows only what is worth its price in LATE turns. He spares the NEXT regions he wants to grow. */
const SAVED = 0.4, LATE = 60, NEXT = 3;
const worth = (us: readonly CampaignUnit[]): number => us.reduce((n, u) => n + (u.men * typeOf(u.t).val * (SETTLE_WORTH[u.t] ?? 100) * kitPercent(u)) / 10000, 0);
const kindOf = (t: string): 'foot' | 'horse' | 'shot' => { const { cls } = typeOf(t); return cls === 'inf' ? 'foot' : cls === 'cav' ? 'horse' : 'shot'; };
const SHARE = { foot: 50, horse: 25, shot: 25 } as const;
let api: ReturnType<typeof createCampaign> | undefined;

/** `watch` is given the state at the start of every turn. */
export function play(plan: Plan, player: FactionCode, seed: number, turns = 40, watch?: (s: CampaignState) => void): Row {
  const engine = (api ??= createCampaign(realWorld()));
  let s = engine.newGame({ seed, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) });
  const row: Row = { plan, player, seed, land: [], coin: [], army: [], chest: [], built: {}, grew: [], sizes: [], spent: 0, took: 0, lost: 0, fought: 0, hungry: 0, ms: 0, worst: 0, marches: { valley: 0, basin: 0, southland: 0, cascadia: 0 }, armed: { valley: [], basin: [], southland: [], cascadia: [] }, field: { valley: [], basin: [], southland: [], cascadia: [] }, met: [], fitted: 0, bought: {}, idle: {} };
  const purse = (): number => s.economy!.treasury[player]!.coin, inside = (p: Place): readonly CampaignUnit[] => s.garrisons?.[p.id] ?? [];
  const mine = (): CampaignArmy[] => s.armies.filter(a => a.faction === player), held = (): Place[] => land.of(s).places.filter(p => holderOf(s, p) === player), capitals = (): Place[] => held().filter(p => p.kind === 'capital');
  const look = (): void => { watch?.(s); row.land.push(capitals().length); row.coin.push(engine.realm(s).taxes.normal.coin); row.army.push(Math.round(worth([...mine().flatMap(a => a.units), ...held().flatMap(inside)]))); row.chest.push(purse());
    for (const f of FACTIONS) {
      const field = s.armies.filter(a => a.faction === f), all = [...field.flatMap(a => a.units), ...land.of(s).places.filter(p => holderOf(s, p) === f).flatMap(inside)];
      row.armed[f].push([all.filter(u => u.kit?.arms).length, all.filter(u => u.kit?.armor).length, all.length]);
      const armies = field.map(a => a.units.filter(u => !isGeneral(u))).filter(us => us.length >= FIELD), both = (us: readonly CampaignUnit[]): number => us.filter(u => u.kit?.arms && u.kit.armor).length, best = armies.reduce<readonly CampaignUnit[]>((a, b) => (both(b) > both(a) ? b : a), []);
      row.field[f].push([armies.length, armies.filter(us => us.every(u => u.kit?.arms)).length, armies.filter(us => both(us) === us.length).length, armies.filter(us => 2 * both(us) >= us.length).length, both(best), best.length]);
      if (!row.marches[f] && field.some(a => a.units.some(u => u.kit) && !land.placeAt.has(a.hex))) row.marches[f] = s.turn;
    } };
  const go = (o: CampaignOrder): boolean => {
    const was = s, from = performance.now(), r = engine.apply(s, o), ms = performance.now() - from;
    if (!r.ok) return false;
    s = r.state;
    if (o.kind === 'endTurn') { row.ms += ms; row.worst = Math.max(row.worst, ms); if (r.events.some(e => e.kind === 'hungry' && /no grain left/.test(e.text))) row.hungry++; for (const c of s.economy!.caravans ?? []) if (c.to === player && c.from !== player && !was.economy!.caravans?.some(x => x.id === c.id)) for (const [k, n] of Object.entries(c.load) as [keyof Goods, number][]) row.bought = { ...row.bought, [k]: (row.bought[k] ?? 0) + n }; for (const e of r.events) if (e.works === 'grown') { const p = land.of(s).placeById.get(e.place!)!; row.grew.push([s.turn, p.kind === 'town', p.size!]); } }
    for (const p of land.places) if (p.kind === 'capital') { const a = holderOf(was, p), b = holderOf(s, p); if (a !== b && a === player) row.lost++; if (a !== b && b === player) row.took++; }
    if (s.battle) {
      row.fought++;
      const f = fighters(land.of(s), s)!, k = asOne(f[0]).faction === player ? 0 : 1, part = (i: number, n: number): number => { const us = asOne(f[i]!).units.filter(u => !isGeneral(u)); return Math.round((100 * us.filter(u => (u.kit?.arms ? 1 : 0) + (u.kit?.armor ? 1 : 0) === n).length) / Math.max(1, us.length)); }, { order } = engine.settling!(s)!;
      row.met.push([s.turn, peopleOf(asOne(f[1 - k]!).faction), k === 0, part(k, 2), part(k, 1), part(1 - k, 2), part(1 - k, 1), order.winner === k]);
      go(order);
    }
    if (s.seaBattle) go({ kind: 'seaBattle' });
    return true;
  };
  const front = (p: Place): number => Math.min(...land.places.filter(x => x.kind === 'capital' && holderOf(s, x) !== player).map(x => apart(x.hex, p.hex)));

  /** What he could build now, by kind of plan, the best first. */
  const wishes = (kind: 'repair' | 'markets' | 'troops' | 'granary', most = SOON): { place: string; building: Building; coin: number; level: number }[] => {
    const near = capitals().filter(p => front(p) <= FRONT).sort((a, b) => front(a) - front(b) || (a.id < b.id ? -1 : 1)).slice(0, FRONTS), out: { place: string; building: Building; coin: number; level: number; rank: number }[] = [];
    for (const p of held()) for (const { building, level, next } of engine.city(s, p.id)!.buildings!) {
      if (!next || next.ok !== true) continue;
      const it = { place: p.id, building, coin: next.coin, level: next.level }, troops = building === 'barracks' || building === 'range' || building === 'stables';
      if (kind === 'repair' && (p.size! >= 4 || near.includes(p)) && p.kind === 'capital' && !level && (building === 'barracks' || building === 'range')) out.push({ ...it, rank: building === 'barracks' ? 0 : 1 });
      if (kind === 'markets' && building === 'market') { const back = next.coin / Math.max(1, marketCoin(land.of(s), s, p, next.level) - (level ? marketCoin(land.of(s), s, p, 1) : 0)) + next.turns; if (back <= most) out.push({ ...it, rank: back }); }
      if (kind === 'granary' && building === 'granary' && p.kind === 'capital') out.push({ ...it, rank: next.coin });
      if (kind === 'troops' && troops && near.includes(p)) out.push({ ...it, rank: next.level * 100 + front(p) });
    }
    return out.sort((a, b) => a.rank - b.rank || (a.place < b.place ? -1 : 1));
  };
  const smith = plan === 'arms' || plan === 'smithy' || plan === 'smithmix';
  /** The forge where iron can be had, in the seat first as the panel advises, then farthest from the front so that nobody sacks it. After it a foundry if he has none, then the forge's second level. */
  const smithies = (): { place: string; building: Building; coin: number; level: number }[] => {
    const all = capitals().map(p => ({ p, b: engine.city(s, p.id)!.buildings!, w: engine.city(s, p.id)!.work })), top = (x: Building): number => Math.max(...all.map(c => (c.w?.building === x ? c.w.level : c.b.find(y => y.building === x)!.level)));
    const want: [Building, number] | undefined = !top('forge') ? ['forge', 1] : plan === 'arms' ? undefined : !top('foundry') ? ['foundry', 1] : top('forge') < 2 ? ['forge', 2] : undefined;
    return !want ? [] : all.filter(({ p, b }) => { const n = b.find(y => y.building === want[0])!.next; return n?.level === want[1] && (n.ok === true || / at a time, /.test(n.ok)) && (want[0] === 'foundry' || want[1] === 2 || drawsOn(land.of(s), s, p).some(x => mined(land.of(s), s, x, 'iron'))); }).sort((x, y) => Number(y.p.seat) - Number(x.p.seat) || front(y.p) - front(x.p) || (x.p.id < y.p.id ? -1 : 1)).slice(0, 1).filter(x => x.b.find(y => y.building === want[0])!.next!.ok === true).map(({ p }) => ({ place: p.id, building: want[0], coin: BUILD[want[0]][want[1] - 1]![0], level: want[1] }));
  };
  /** The best men first, arms before armor, as long as coin for the next unit is left. */
  const arm = (): void => {
    for (const p of held()) {
      const offers = engine.city(s, p.id)!.equip, here = [...inside(p), ...mine().filter(a => a.hex === p.hex).flatMap(a => a.units)].sort((a, b) => typeOf(b.t).val - typeOf(a.t).val || a.id - b.id);
      if (offers) for (const u of here) for (const x of offers[u.id] ?? []) if (x.ok === true && purse() - x.coin! >= KEEP && go({ kind: 'equip', place: p.id, units: [u.id], kit: { [x.piece]: true } })) row.fitted += x.coin!;
    }
  };
  const grows = plan === 'grow' || plan === 'growlow' || plan === 'both';
  /** What he would let grow, what pays soonest first: a man more a turn is worth two coin to him, as when he recruits. */
  const plots = (): { place: string; region: string; coin: number; ok: boolean; rank: number }[] => held().flatMap(p => {
    const g = engine.city(s, p.id)!.growth!, more = (w: RegExp): number => +(g.next?.does.map(x => w.exec(x)?.[1]).find(Boolean) ?? 0);
    return g.next && !g.now ? [{ place: p.id, region: p.region, coin: g.next.coin, ok: g.next.ok === true || g.next.ok.startsWith('It costs'), rank: g.next.coin / (more(/Brings (\d+)/) + (2 * more(/holds (\d+)/)) / 7 + 0.1) }] : [];
  }).sort((a, b) => a.rank - b.rank || (a.place < b.place ? -1 : 1));
  /** The regions he raises men in only as far as enough are left for growing. */
  let spared = new Set<string>(), fund = 0;
  const growCities = (): void => {
    fund = Math.max(0, Math.min(purse() - KEEP, fund + Math.floor(SAVED * engine.realm(s).taxes[s.economy!.taxes[player]!].coin)));
    // He saves for the best that could grow now, and does not spend on a worse one meanwhile.
    for (const w of plots()) { if (!w.ok || w.rank > LATE) continue; if (w.coin > fund || !go({ kind: 'grow', place: w.place })) break; fund -= w.coin; row.spent += w.coin; }
    spared = new Set(plots().filter(w => w.place.startsWith('capital:')).slice(0, NEXT).map(w => w.region));
  };
  const build = (): void => {
    if (plan === 'none') return;
    let left = Math.floor(purse() * HOLD);
    for (;;) {
      const [m, t] = [() => wishes('markets'), () => wishes('troops')], order = plan === 'markets' ? [m] : plan === 'troops' ? [t] : plan === 'mixed' ? [() => wishes('markets', QUICK), t, m] : plan === 'granary' ? [() => wishes('granary')] : plan === 'both' ? [() => wishes('markets', QUICK)] : plan === 'smithmix' ? [() => wishes('markets', QUICK), smithies] : smith ? [smithies] : [];
      const all = [() => wishes('repair'), ...order];
      let done = false;
      for (const f of all) { const w = f().find(x => x.coin <= left && purse() - x.coin >= KEEP); if (w && go({ kind: 'erect', place: w.place, building: w.building })) { left -= w.coin; row.spent += w.coin; const k = `${w.building} ${w.level}`; row.built[k] = (row.built[k] ?? 0) + 1; done = true; break; } }
      if (!done) return;
    }
  };

  /** Like the others he puts at most half of his coin into it in a turn, and he paves one road at a time from each city at the front. */
  const lay = (): void => {
    let left = Math.floor(purse() * HOLD);
    for (const p of capitals().filter(x => front(x) <= FRONT).sort((a, b) => front(a) - front(b) || (a.id < b.id ? -1 : 1)).slice(0, FRONTS)) {
      const all = engine.city(s, p.id)!.roads!, r = all.some(x => x.turnsLeft) ? undefined : all.find(x => x.next?.ok === true);
      if (r && r.next!.coin <= left && purse() - r.next!.coin >= KEEP && go({ kind: 'pave', road: r.id })) { left -= r.next!.coin; row.spent += r.next!.coin; row.built.road = (row.built.road ?? 0) + 1; }
    }
  };

  /** He trains the kind he is shortest of, where the region still has the men, as long as he can go on feeding all of them. */
  const recruit = (): void => {
    for (let n = 0; n < 12; n++) {
      const all = [...mine().flatMap(a => a.units), ...held().flatMap(inside)].filter(u => !isGeneral(u)).map(u => u.t).concat(s.economy!.training.filter(t => holderOf(s, land.placeById.get(t.place)!) === player).map(t => t.t)), r = engine.realm(s);
      const net = r.grain.filter(x => x.label !== 'Missing' && x.label !== 'Does not fit').reduce((k, x) => k + x.amount, 0) - s.economy!.training.reduce((k, t) => k + (holderOf(s, land.placeById.get(t.place)!) === player ? costOf(t.t).grain : 0), 0);
      if (purse() < KEEP + fund + 150 || Math.max(0, 10 - net) * 3 > 0.35 * r.taxes.normal.coin) return;
      const lack = (['foot', 'horse', 'shot'] as const).map(k => ({ k, n: SHARE[k] * (all.length + 1) - 100 * all.filter(t => kindOf(t) === k).length })).sort((a, b) => b.n - a.n), tax = s.economy!.taxes[player]!, leaves = (p: Place): number => (spared.has(p.region) ? s.economy!.men[p.region]! - (mostMen(land.of(s), p.region, 'normal') * GROW_FULL[tax]) / 100 : Infinity);
      const offers = capitals().flatMap(p => engine.city(s, p.id)!.offers.filter(o => o.ok === true && o.men <= leaves(p)).map(o => ({ p, o })));
      const value = (o: { t: string; coin: number; men: number }): number => worth([{ id: 0, t: o.t, name: '', men: typeOf(o.t).men }]) / (o.coin + 2 * o.men);
      const pick = lack.flatMap(({ k }) => offers.filter(x => kindOf(x.o.t) === k && purse() - x.o.coin >= KEEP + fund).sort((a, b) => value(b.o) - value(a.o) || front(a.p) - front(b.p))).at(0);
      if (!pick || !go({ kind: 'recruit', place: pick.p.id, t: pick.o.t })) return;
    }
  };

  const act = (): void => {
    const r = engine.realm(s);
    go({ kind: 'tax', level: plan === 'low' || plan === 'growlow' ? 'low' : purse() < 600 ? 'high' : purse() > 2500 ? 'low' : 'normal' });
    if (r.missing) go({ kind: 'buyGrain', grain: Math.max(1, Math.min(2 * r.missing, r.room, Math.floor(purse() / 3))) });
    build();
    if (plan === 'roads') lay();
    if (grows) growCities();
    for (const p of capitals()) {
      const c = engine.city(s, p.id)!;
      if (c.refill?.ok === true) go({ kind: 'refill', place: p.id, units: c.refill.units });
      const at = inside(p), out = at.filter(u => !isGeneral(u)).slice(garrisonSize(p)).concat(at.filter(isGeneral));
      if (out.length) go({ kind: 'muster', place: p.id, units: out.slice(0, 20).map(u => u.id) });
    }
    if (smith) arm();
    recruit();
    for (const { id } of mine()) for (const y of mine()) { const x = s.armies.find(z => z.id === id); if (x && y.id !== id && y.hex === x.hex && s.armies.some(z => z.id === y.id)) go({ kind: 'join', army: y.id, into: id }); }
    for (const { id } of mine().sort((a, b) => worth(b.units) - worth(a.units))) {
      const a = s.armies.find(x => x.id === id);
      if (!a || s.turn < 2 || s.battle) continue;
      const here = land.placeAt.get(a.hex), foot = a.units.filter(u => kindOf(u.t) === 'foot').at(-1);
      if (here?.kind === 'capital' && holderOf(s, here) === player && !inside(here).length && foot && a.units.length > 3) go({ kind: 'garrison', army: id, units: [foot.id] });
      const now = s.armies.find(x => x.id === id)!, size = menOf(now), seen = engine.sight(s), might = strength(now.units), views = engine.places(s), big = size >= 400;
      const targets = [
        ...s.armies.filter(x => x.faction !== player && seen.has(x.id) && s.regions[land.regionOf.get(x.hex)!] === player && might > 1.15 * strength(x.units)).map(x => ({ hex: x.hex, first: 0 })),
        ...land.places.filter(p => p.kind === 'capital' && holderOf(s, p) !== player).filter(p => { const g = views.get(p.id)!.garrison; return (p.home === player || (big && s.turn > 4)) && (!g?.units || might > 1.4 * strength(g.units, 'gate')) && !s.armies.some(x => x.hex === p.hex && x.faction !== player && seen.has(x.id) && might < 1.4 * strength([...x.units, ...(g?.units ?? [])])); }).map(p => ({ hex: p.hex, first: p.home === player ? 0 : 1 })),
      ].map(t => ({ ...t, far: apart(t.hex, now.hex) })).filter(t => t.far > 0 && t.far <= 40).sort((x, y) => x.first - y.first || x.far - y.far).slice(0, 5);
      const ways = targets.flatMap(t => { const w = engine.plan(s, id, t.hex); return w && w.hexes.at(-1) === t.hex && w.stops.length <= 3 ? [{ ...t, turns: w.stops.length }] : []; }).sort((x, y) => x.first - y.first || x.turns - y.turns);
      if (ways[0]) { go({ kind: 'march', army: id, to: ways[0].hex }); continue; }
      // The small ones go to the strongest, the strongest waits at home.
      const lead = mine().filter(x => x.id !== id && x.units.length + now.units.length <= 20).sort((x, y) => worth(y.units) - worth(x.units))[0];
      if (!big && lead && lead.hex !== now.hex && now.joins !== lead.id && worth(lead.units) > worth(now.units)) go({ kind: 'gather', into: lead.id, armies: [id] });
    }
  };

  look();
  for (let t = 0; t < turns; t++) { act(); const why = engine.trade!.idle(s)?.replace(/\d+/, 'N') ?? 'sent'; row.idle[why] = (row.idle[why] ?? 0) + 1; go({ kind: 'endTurn' }); look(); }
  row.sizes = [3, 4, 5].map(n => capitals().filter(p => p.size === n).length);
  return row;
}
