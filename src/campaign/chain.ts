// The whole supply chain of the player's realm (#359), from mine to men: what he has, and where it has gaps. Eric, Dec 25: "view the
// entire known supply chain and where I have capabilities and gaps". It changes nothing and asks the same functions as the end of
// the turn. A gap is only named when it matters to his army, and what would mend it is something he can do now.
//   What others hold comes from the land he has seen, the holders of regions, and roads as he knows them. Never from their stores,
//   their buildings or an army he does not see.
import { FACTION_NAMES, FACTIONS, type CampaignState, type Good, type PlaceId, type SupplyGap, type SupplyGood, type SupplyMine, type SupplyView, type SupplyWorks, type TradeRoad } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { aboard, isGeneral, men, menOf, typeOf } from './armies';
import { levelOf, workAt } from './built';
import { nextLevel } from './buildings';
import { buysMetal, caravansOf, goalsFor, idle, needsBronze, open, other, sells } from './caravans';
import { held } from './economy';
import { ground } from './ground';
import { canArm, kitOf } from './kit';
import { apart, type Land, type Place } from './land';
import { drawsOn, fieldsBronze, GOODS, lies, mined, PIECES, pitsOf, storeOf, takenTo, workAll, type Dug } from './metal';
import { list } from './news';
import { garrisonOf, holderOf } from './places';
import { roster } from './recruit';
import { BATCH, FORGE_MAKES, KIT_COIN, METAL_RESERVE, MINE_METAL } from './rules';
import { waysBetween } from './trade';

/** At most so many gaps: the panel is there to say what to do next. */
const MOST = 6;
/** How bad a gap is, the worst first. */
const RANK = { source: 1, stopped: 2, foundry: 3, forge: 4, oneWay: 5, men: 6, oneMine: 7, more: 8, oneSeller: 9 } as const;
type Found = SupplyGap & { readonly rank: number };

export function chain(l: Land, s: CampaignState): SupplyView {
  const f = s.player, places = held(l, s, f), { known } = ground(l, s), next = workAll(l, s, f), carts = caravansOf(s).filter(c => c.to === f);

  const mines = pitsOf(l).flatMap((m): SupplyMine[] => {
    const at = takenTo(s, m), his = holderOf(s, at) === f;
    if (!his && !known.has(m.site.hex)) return [];
    // A town he has not found is not given away: then the mine is listed with whoever holds the region.
    const by = his ? f : holderOf(s, at.kind === 'town' && !known.has(at.hex) ? m.capital : at);
    return [{ site: m.site.id, name: m.site.name, hex: m.site.hex, metal: m.metal, major: m.site.size === 'major', by, ...(his && { to: at.id, gives: m.gives }) }];
  });

  const works = places.flatMap(p => (['foundry', 'forge'] as const).flatMap((building): SupplyWorks[] => {
    const level = levelOf(s, p, building), w = workAt(s, p), rising = w?.building === building ? { turnsLeft: w.ready - s.turn } : undefined, shop = next.shops.get(p.id)?.find(x => x.building === building), why = shop?.why ?? shop?.less;
    return level || rising ? [{ place: p.id, building, level, ...rising, makes: shop?.makes ?? {}, uses: shop?.uses ?? {}, ...(why && { why }) }] : [];
  }));

  const total = (of: (p: Place) => number | undefined): number => places.reduce((n, p) => n + (of(p) ?? 0), 0);
  const goods = GOODS.map((good): SupplyGood => {
    const now = total(p => storeOf(s, p.id)[good]), used = works.reduce((n, w) => n + (w.uses[good] ?? 0), 0);
    return {
      good, now, coming: carts.reduce((n, c) => n + (c.load[good] ?? 0), 0), mined: mines.reduce((n, m) => n + (m.metal === good ? m.gives ?? 0 : 0), 0),
      made: works.reduce((n, w) => n + (w.makes[good] ?? 0), 0), used, ...(used > 0 && { lasts: Math.floor(now / used) }),
    };
  });

  const units = [...[...s.armies, ...aboard(s)].filter(a => a.faction === f).flatMap(a => a.units), ...places.flatMap(p => garrisonOf(s, p.id))].filter(u => !isGeneral(u));
  const count = { units: units.length, arms: units.filter(u => u.kit?.arms).length, armor: units.filter(u => u.kit?.armor).length };
  return { mines, works, goods, gaps: gapsOf(l, s, places, mines, works, goods, count), men: count };
}

function gapsOf(l: Land, s: CampaignState, places: readonly Place[], mines: readonly SupplyMine[], works: readonly SupplyWorks[], goods: readonly SupplyGood[], count: SupplyView['men']): SupplyGap[] {
  const f = s.player, out: Found[] = [], add = (rank: keyof typeof RANK, g: SupplyGap): void => { out.push({ ...g, rank: RANK[rank] }); };
  const good = (g: Good): SupplyGood => goods[GOODS.indexOf(g)]!, at = (id: PlaceId): Place => l.placeById.get(id)!, capitals = places.filter(p => p.kind === 'capital');
  const all = (b: 'foundry' | 'forge'): SupplyWorks[] => works.filter(w => w.building === b), standing = (b: 'foundry' | 'forge'): SupplyWorks[] => all(b).filter(w => w.level > 0);
  const smelts = needsBronze(l, s, f), forges = all('forge'), can = forges.some(w => w.level);

  // ---- What would mend it ----

  /** The next level of a building in the best place for it, or what stands in the way. */
  const build = (b: 'foundry' | 'forge', of: readonly Dug[], raise = false, not: readonly Place[] = []): Pick<SupplyGap, 'mend' | 'place' | 'hex'> => {
    const draws = (p: Place): boolean => drawsOn(l, s, p).some(x => of.some(m => mined(l, s, x, m) > 0));
    const spots = (raise ? capitals.filter(p => levelOf(s, p, b) === 1) : [...capitals.filter(draws), ...capitals.filter(p => !draws(p))]).filter(p => !not.includes(p)).flatMap(p => { const n = nextLevel(l, s, p, b); return n ? [{ p, ...n }] : []; });
    const best = spots.sort((x, y) => (raise ? 0 : Number(draws(y.p)) - Number(draws(x.p))) || Number(y.p.seat) - Number(x.p.seat) || (y.p.size ?? 0) - (x.p.size ?? 0) || (x.p.id < y.p.id ? -1 : 1)), has = s.economy!.treasury[f].coin;
    const go = best.find(x => x.ok === true), poor = best.find(x => x.ok !== true && x.ok.startsWith('It costs')), some = go ?? poor ?? best[0];
    if (!some) return { mend: `Take a capital with room for a ${b}.` };
    return {
      place: some.p.id, hex: some.p.hex,
      mend: go ? (raise ? `Raise the ${b} in ${go.p.name} to level 2 for ${go.coin} coin.` : `Build a ${b} in ${go.p.name} for ${go.coin} coin.`)
        : poor ? `Save up for ${raise ? `the second level of the ${b}` : `a ${b}`} in ${poor.p.name}: it costs ${poor.coin} coin, and you have ${has}.` : `The ${b} has to wait: ${some.ok}`,
    };
  };
  /** The nearest mine of a metal in the hands of others that he knows of. */
  const seize = (metal: Dug): Pick<SupplyGap, 'mend' | 'place' | 'hex'> => {
    const far = (m: SupplyMine): number => Math.min(...places.map(p => apart(p.hex, m.hex))), near = mines.filter(m => m.metal === metal && m.by !== f).sort((a, b) => far(a) - far(b) || (a.site < b.site ? -1 : 1))[0];
    const pit = near && pitsOf(l).find(x => x.site.id === near.site), to = pit && (pit.town && holderOf(s, pit.town) === near.by && holderOf(s, pit.capital) !== near.by ? pit.town : pit.capital);
    return to ? { mend: `Take ${to.name} from ${FACTION_NAMES[near!.by]}: its mine gives ${pit!.gives} ${metal} a turn.`, place: to.id, hex: to.hex } : { mend: `Send an army to look for one: no ${metal} mine of others is on your map yet.` };
  };

  // ---- Where metal comes from ----

  /** The ways over which a faction's tin or copper comes to him, the ones that are cut too. */
  const waysFrom = (x: FactionCode, metal: Dug): readonly TradeRoad[] => (metal === 'iron' ? [] : metal === 'tin' ? waysBetween(l, s, x, f) : waysBetween(l, s, f, x));
  /** How to open a road that is cut: whoever is not one of the two holds land on it, or an army stands there. */
  const reopen = (r: TradeRoad): Pick<SupplyGap, 'mend' | 'place' | 'hex'> => {
    const regions = [...new Set(r.hexes.map(h => l.regionOf.get(h)!))].filter(x => !r.between.includes(s.regions[x]!)), p = l.placeById.get(`capital:${regions[0] ?? ''}`);
    if (!p) return { mend: `${r.cut} Drive it off.`, hex: r.cutAt! };
    // One region is not always all of it.
    return { mend: `Take ${p.name} from ${FACTION_NAMES[holderOf(s, p)]}${regions.length > 1 ? `: it is the first of ${regions.length} regions that close it` : ` to open ${r.name}`}.`, place: p.id, hex: p.hex };
  };
  /** In how many regions a third party closes a road. */
  const lost = (r: TradeRoad): number => new Set(r.hexes.map(h => l.regionOf.get(h)!).filter(x => !r.between.includes(s.regions[x]!))).size;
  /** Where others mine what they could sell him. What they have in store or built he cannot know, so it is not asked. */
  const digs = (x: FactionCode, metal: Dug): Place[] => l.places.filter(p => p.home === x && holderOf(s, p) === x && mined(l, s, p, metal) >= (metal !== 'iron' && fieldsBronze(x) ? MINE_METAL[metal].major : 1));
  const source = (metal: Dug): void => {
    const own = mines.filter(m => m.metal === metal && m.by === f), had = goalsFor(l, s, f, metal), first = capitals.filter(p => p.seat), goals = had.length ? had : first.length ? first : capitals.slice(0, 1);
    const makers = FACTIONS.filter(x => x !== f && digs(x, metal).length), willing = buysMetal(s, f) ? makers.filter(x => sells(l, s, x, f)) : [];
    // One's own mines are thread enough when there are two of them, and nobody need be asked how the others' roads are.
    if (own.length > 1) return;
    const open_ = willing.filter(x => open(l, s, { from: x, to: f }, digs(x, metal), goals)), it = own[0];
    if (it) {
      if (open_.length) return;
      const p = at(it.to!), inside = menOf({ units: garrisonOf(s, p.id) });
      return add('oneMine', { kind: 'thread', good: metal, text: `All your ${metal} comes from one mine in ${p.name}, ${it.gives} a turn.`, mend: inside ? `Keep men in ${p.name}: ${men(inside)} ${inside === 1 ? 'guards' : 'guard'} it now.` : `Put men into ${p.name}: nobody guards it now.`, place: p.id, hex: p.hex });
    }
    if (!open_.length) {
      const shut = willing.flatMap(x => waysFrom(x, metal)).filter(r => r.cut), cut = shut.sort((a, b) => lost(a) - lost(b))[0], angry = makers.find(x => buysMetal(s, f) && !willing.includes(x) && !s.economy!.shut?.[x]?.includes(f)), taken = angry && l.places.find(p => p.home === angry && holderOf(s, p) === f && (p.kind === 'capital' || p.seat)) || undefined;
      if (!buysMetal(s, f) && makers.length) return add('source', { kind: 'source', good: metal, text: `You mine no ${metal}, and your cities buy none.`, mend: 'Let your cities buy metal again.' });
      // A smithy on an island that no caravan reaches gets nothing from anybody, however well they sell.
      const b = metal === 'iron' ? 'forge' : 'foundry', far = capitals.filter(p => !had.includes(p));
      if (had.length && !cut && willing.some(x => open(l, s, { from: x, to: f }, digs(x, metal), far))) return add(b, { kind: 'works', good: metal, text: `No caravan with ${metal} can reach your ${b} in ${had[0]!.name}.`, ...build(b, [metal === 'iron' ? 'iron' : other(metal)], false, had) });
      if (cut) return add('source', { kind: 'source', good: metal, text: `You mine no ${metal}, and ${shut.length > 1 ? 'every road for it' : cut.name} is cut.`, ...reopen(cut) });
      return add('source', { kind: 'source', good: metal, text: `You mine no ${metal}, and ${angry && taken ? `${FACTION_NAMES[angry]} sells you none while you hold ${taken.name}` : 'nobody brings you any'}.`, ...seize(metal) });
    }
    if (open_.length > 1) return;
    const x = open_[0]!, ways = waysFrom(x, metal), free = ways.filter(r => !r.cut), cut = ways.find(r => r.cut), name = FACTION_NAMES[x];
    if (free.length === 1 && cut) return add('oneWay', { kind: 'thread', good: metal, text: `All your ${metal} comes by ${free[0]!.name}, and ${cut.name} is cut.`, ...reopen(cut) });
    const only = free[0]?.hexes[free[0].hexes.length >> 1];
    add('oneSeller', { kind: 'thread', good: metal, text: `All your ${metal} comes from ${name}${free.length ? `, by ${free.map(r => r.name).join(' or ')}` : ''}.`, mend: `Take none of ${name}'s places, or it sells you nothing more.`, ...(only !== undefined && { hex: only }) });
  };

  if (smelts) {
    source('tin'); source('copper');
    if (!all('foundry').length) add('foundry', { kind: 'works', good: 'bronze', text: `You have no foundry to make bronze for your ${fieldsBronze(f) ? list(roster(f).filter(t => typeOf(t).cost?.bronze).map(t => typeOf(t).label)) : 'armor'}.`, ...build('foundry', ['copper', 'tin']) });
  }

  // ---- Iron and forges ----

  const iron = good('iron');
  if (forges.length) source('iron');
  else if (iron.mined) add('forge', { kind: 'works', good: 'iron', text: `You dig ${iron.mined} iron a turn and have no forge to make arms of it.`, ...build('forge', ['iron']) });
  else {
    const seller = buysMetal(s, f) ? FACTIONS.find(x => x !== f && sells(l, s, x, f) && open(l, s, { from: x, to: f }, digs(x, 'iron'), capitals)) : undefined;
    add('forge', seller ? { kind: 'works', good: 'arms', text: `You have no forge, and could have iron from ${FACTION_NAMES[seller]}.`, ...build('forge', ['iron']) } : { kind: 'source', good: 'iron', text: 'You mine no iron, and nobody brings you any for a forge.', ...seize('iron') });
  }
  // Only the first forge can be raised: whoever has a second level already lacks men before he lacks pieces.
  const makes = forges.reduce((n, w) => n + FORGE_MAKES[Math.max(1, w.level + (w.level && w.turnsLeft !== undefined ? 1 : 0)) - 1]!, 0);
  if (can && iron.mined > makes && count.arms < count.units && forges.every(w => w.level < 2 && w.turnsLeft === undefined)) add('more', { kind: 'works', good: 'iron', text: `You dig ${iron.mined} iron a turn, and your ${forges.length > 1 ? 'forges work' : 'forge works'} up only ${makes}.`, ...build('forge', ['iron'], true) });

  // ---- What stands still for want of coin ----

  const wait = /^The next load costs (\d+) coin/.exec(idle(l, s) ?? ''), stopped = (b: 'foundry' | 'forge', g: Good): boolean => { const on = standing(b); return on.length > 0 && on.every(w => !Object.keys(w.makes).length) && !good(g).coming; };
  const dry = smelts && stopped('foundry', 'bronze') && good('bronze').now < 4 * BATCH.bronze && !good('tin').coming && !good('copper').coming ? (['foundry', 'bronze'] as const) : stopped('forge', 'arms') && !iron.coming && !iron.now ? (['forge', 'arms'] as const) : undefined;
  if (wait && dry) { const w = standing(dry[0])[0]!, p = at(w.place); add('stopped', { kind: 'idle', good: dry[1], text: `The ${dry[0]} in ${p.name} stands still for want of metal, and you have ${s.economy!.treasury[f].coin} coin.`, mend: `Save up: the next load costs ${wait[1]} coin, and your cities leave ${METAL_RESERVE} in the treasury.`, place: p.id, hex: p.hex }); }

  // ---- Men who could be armed ----

  const armies = s.armies.filter(a => a.faction === f), ready = places.flatMap(p => {
    if (!PIECES.some(x => lies(l, s, p, x))) return [];
    const here = [...garrisonOf(s, p.id), ...armies.filter(a => a.hex === p.hex).flatMap(a => a.units)].filter(u => !isGeneral(u)).sort((a, b) => typeOf(b.t).val * b.men - typeOf(a.t).val * a.men || a.id - b.id);
    const able = PIECES.map(piece => ({ p, piece, units: here.filter(u => !u.kit?.[piece] && canArm(l, s, p, kitOf([u], [piece])) === true) })).filter(x => x.units.length);
    return able.slice(0, 1);
  }).sort((a, b) => b.units.length - a.units.length || (a.p.id < b.p.id ? -1 : 1))[0];
  if (ready) {
    const { p, piece, units } = ready, u = units[0]!, need = kitOf([u], [piece])[piece]!;
    add('men', { kind: 'men', good: piece, text: `${units.length === 1 ? '1 unit' : `${units.length} units`} in ${p.name} could have ${piece}, and ${lies(l, s, p, piece)} lie ready.`, mend: `Give ${need} ${piece} to the ${u.name} for ${need * KIT_COIN[piece]} coin.`, place: p.id, hex: p.hex });
  } else if (can && good('arms').now) {
    // Nobody who stands in a city can have them: then the largest army in the field goes to the nearest city that has enough for one of its units.
    const bare = armies.map(a => ({ a, units: a.units.filter(u => !isGeneral(u) && !u.kit?.arms) })).filter(x => x.units.length && !places.some(p => p.hex === x.a.hex)).sort((x, y) => y.units.length - x.units.length || x.a.id - y.a.id)[0];
    const to = bare && places.filter(p => bare.units.some(u => canArm(l, s, p, kitOf([u], ['arms'])) === true)).sort((x, y) => apart(x.hex, bare.a.hex) - apart(y.hex, bare.a.hex) || (x.id < y.id ? -1 : 1))[0];
    if (bare && to) add('men', { kind: 'men', good: 'arms', text: `${good('arms').now} arms lie ready, and ${bare.units.length === 1 ? '1 unit' : `${bare.units.length} units`} of the ${bare.a.name} ${bare.units.length === 1 ? 'has' : 'have'} none.`, mend: `March it to ${to.name} and arm it there.`, place: to.id, hex: bare.a.hex });
  }

  return out.sort((a, b) => a.rank - b.rank).slice(0, MOST).map(({ rank: _, ...g }) => g);
}
