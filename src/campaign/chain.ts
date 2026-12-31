// The whole supply chain of the player's realm (#359), from mine to men: what he has, and where it has gaps. Eric, Dec 25: "view the
// entire known supply chain and where I have capabilities and gaps". It changes nothing and asks the same functions as the end of
// the turn. A gap is only named when it matters to his army, and what would mend it is something he can do now.
//   What others hold comes from the land he has seen, the holders of regions, and roads as he knows them. Never from their stores,
//   their buildings or an army he does not see. The price of a load is the one the page of partners names too.
import { FACTION_NAMES, sidesOf, type CampaignState, type Good, type PlaceId, type SupplyGap, type SupplyGood, type SupplyMine, type SupplyView, type SupplyWorks, type TradeRoad, type SideId } from '../shared/campaign';
import { aboard, costOf, isGeneral, men, menOf, typeOf } from './armies';
import { levelOf, workAt } from './built';
import { nextLevel } from './buildings';
import { buysMetal, caravansOf, goalsFor, loadText, needsBronze, nextLoads, open, other, promised, sells, smuggled, smugglersIn, wellArmed } from './caravans';
import { held } from './economy';
import { eliteOf, elitesOf, isElite } from './elites';
import { generalsOf } from './generals';
import { ground } from './ground';
import { canArm, kitOf, without } from './kit';
import { apart, type Land, type Place } from './land';
import { amount, drawsOn, fieldsBronze, forgeMakes, GOODS, ironFor, lies, metalFor, mined, PIECES, pitsOf, storeOf, takenTo, workAll, type Dug, type Piece, type Pit, type Shop } from './metal';
import { list } from './news';
import { garrisonOf, holderOf } from './places';
import { besieged, canTrain, roster } from './recruit';
import { KIT_AIM, KIT_COIN, METAL_RESERVE, MINE_METAL, WARES } from './rules';
import { partners, viewCaravans, waysBetween } from './trade';
import { startedWith, purseOf } from './sides';

/** At most so many gaps: the panel is there to say what to do next. */
const MOST = 6;
/** How bad a gap is, the worst first. */
const RANK = { still: 0, source: 1, foundry: 3, forge: 4, oneWay: 5, men: 6, oneMine: 7, more: 8, oneSeller: 9 } as const;
type Found = SupplyGap & { readonly rank: number };
/** What it takes to make each good, for whoever cannot make it yet. */
const TAKES = { bronze: 'Bronze takes a foundry, copper and tin.', arms: 'Arms take a forge and iron.', armor: 'Armor takes a forge of level 2, iron and bronze.' } as const;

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
    return level || rising ? [{ place: p.id, building, level, ...rising, makes: shop?.makes ?? {}, uses: shop?.uses ?? {}, ...(why && { why }), ...(shop?.full && { full: true as const }) }] : [];
  }));

  const total = (of: (p: Place) => number | undefined): number => places.reduce((n, p) => n + (of(p) ?? 0), 0);
  const goods = GOODS.map((good): SupplyGood => {
    const now = total(p => storeOf(s, p.id)[good]), used = works.reduce((n, w) => n + (w.uses[good] ?? 0), 0);
    return {
      good, now, coming: carts.reduce((n, c) => n + (c.load[good] ?? 0), 0), mined: mines.reduce((n, m) => n + (m.metal === good ? m.gives ?? 0 : 0), 0),
      made: works.reduce((n, w) => n + (w.makes[good] ?? 0), 0), used, ...(next.spilt[good] && { spilt: next.spilt[good] }),
      // With less than one turn of it in store the smiths live on what comes in, and there is no number to tell.
      ...(used > 0 && now >= used && { lasts: Math.floor(now / used) }),
    };
  });

  const units = [...[...s.armies, ...aboard(s)].filter(a => a.faction === f).flatMap(a => a.units), ...places.flatMap(p => garrisonOf(s, p.id))].filter(u => !isGeneral(u));
  const count = { units: units.length, arms: units.filter(u => u.kit?.arms || (isElite(u) && costOf(u.t).arms)).length, armor: units.filter(u => u.kit?.armor || (isElite(u) && costOf(u.t).armor)).length }; // an elite has its own
  const shops = [...next.shops.values()].flat(), able = (x: Piece): boolean => shops.some(w => w.able?.includes(x)), smelts = works.some(w => w.building === 'foundry' && (w.makes.bronze || w.full));
  const takes = { ...(!smelts && { bronze: TAKES.bronze }), ...(!able('arms') && { arms: TAKES.arms }), ...(!able('armor') && { armor: TAKES.armor }) };
  return { mines, works, goods, gaps: gapsOf(l, s, places, mines, works, goods, count, next.shops), whole: able('arms') && able('armor'), waits: waitsOf(l, s, works), takes, men: count };
}

/** What is on its way: foundries and forges that go up, and caravans with metal or arms for him. The soonest first. */
function waitsOf(l: Land, s: CampaignState, works: readonly SupplyWorks[]): NonNullable<SupplyView['waits']> {
  const at = (id: PlaceId): Place => l.placeById.get(id)!, time = (n: number): string => (n === 1 ? '1 turn' : `${n} turns`), out: NonNullable<SupplyView['waits']>[number][] = [];
  for (const w of works) if (w.turnsLeft !== undefined) out.push({ text: `${w.level ? `The second level of the ${w.building}` : `The ${w.building}`} in ${at(w.place).name} is ready in ${time(w.turnsLeft)}.`, turns: w.turnsLeft, place: w.place, hex: at(w.place).hex });
  const seen = viewCaravans(l, s);
  for (const c of caravansOf(s)) if (c.to === s.player) {
    const v = seen.get(c.id), one = !c.load.arms || c.load.arms === 1, text = `${loadText(c.load)[0]!.toUpperCase()}${loadText(c.load).slice(1)} ${one ? 'reaches' : 'reach'} ${at(c.goal).name}`;
    out.push({ text: v?.turns !== undefined ? `${text} in ${time(v.turns)}.` : `${text} once the way is open.`, ...(v?.turns !== undefined && { turns: v.turns }), place: c.goal, hex: c.hex });
  }
  return out.sort((a, b) => (a.turns ?? Infinity) - (b.turns ?? Infinity)).slice(0, MOST);
}

function gapsOf(l: Land, s: CampaignState, places: readonly Place[], mines: readonly SupplyMine[], works: readonly SupplyWorks[], goods: readonly SupplyGood[], count: SupplyView['men'], shops: ReadonlyMap<PlaceId, readonly Shop[]>): SupplyGap[] {
  const f = s.player, out: Found[] = [], add = (rank: keyof typeof RANK, g: SupplyGap): void => { out.push({ ...g, rank: RANK[rank] }); };
  const good = (g: Good): SupplyGood => goods[GOODS.indexOf(g)]!, at = (id: PlaceId): Place => l.placeById.get(id)!, capitals = places.filter(p => p.kind === 'capital');
  const all = (b: 'foundry' | 'forge'): SupplyWorks[] => works.filter(w => w.building === b), standing = (b: 'foundry' | 'forge'): SupplyWorks[] => all(b).filter(w => w.level > 0);
  const smelts = needsBronze(l, s, f), forges = all('forge'), can = forges.some(w => w.level);

  // ---- What would mend it ----

  const isSeat = (p: Place): boolean => p.seat || p.id === s.seats?.[f];

  /** The next level of a building in the best place for it, or what stands in the way. */
  const build = (b: 'foundry' | 'forge', of: readonly Dug[], raise = false, not: readonly Place[] = []): Pick<SupplyGap, 'mend' | 'place' | 'hex'> => {
    const draws = (p: Place): boolean => drawsOn(l, s, p).some(x => of.some(m => mined(l, s, x, m) > 0));
    const spots = (raise ? capitals.filter(p => levelOf(s, p, b) === 1) : [...capitals.filter(draws), ...capitals.filter(p => !draws(p))]).filter(p => !not.includes(p)).flatMap(p => { const n = nextLevel(l, s, p, b); return n ? [{ p, ...n }] : []; });
    const best = spots.sort((x, y) => (raise ? 0 : Number(draws(y.p)) - Number(draws(x.p))) || Number(isSeat(y.p)) - Number(isSeat(x.p)) || (y.p.size ?? 0) - (x.p.size ?? 0) || (x.p.id < y.p.id ? -1 : 1)), has = purseOf(s, f).coin;
    const go = best.find(x => x.ok === true), poor = best.find(x => x.ok !== true && x.ok.startsWith('It costs')), some = go ?? poor ?? best[0];
    if (!some) return { mend: `Take a capital with room for a ${b}.` };
    return {
      place: some.p.id, hex: some.p.hex,
      mend: go ? (raise ? `Raise the ${b} in ${go.p.name} to level 2 for ${go.coin} coin.` : `Build a ${b} in ${go.p.name} for ${go.coin} coin.`)
        : poor ? `Save up for ${raise ? `the second level of the ${b}` : `a ${b}`} in ${poor.p.name}: it costs ${poor.coin} coin, and you have ${has}.` : `The ${b} has to wait: ${some.ok}`,
    };
  };
  /** What he has to take for a mine. */
  const keeper = (m: Pit): Place => (m.town && holderOf(s, m.town) !== f && holderOf(s, m.capital) === f ? m.town : m.capital);
  /** Mines his faction had at the start, and others have now. */
  const robbed = (metal: Dug): Pit[] => pitsOf(l).filter(m => m.metal === metal && startedWith(s, m.capital) === f && holderOf(s, takenTo(s, m)) !== f);
  /** Why he has none of a metal. */
  const none = (metal: Dug): string => { const n = robbed(metal).length; return n ? `You lost your ${n > 1 ? `${metal} mines` : `only ${metal} mine`}` : `You mine no ${metal}`; };
  /** The nearest mine of a metal in the hands of others that he knows of. */
  const seize = (metal: Dug): Pick<SupplyGap, 'mend' | 'place' | 'hex'> => {
    const far = (m: SupplyMine): number => Math.min(...places.map(p => apart(p.hex, m.hex))), near = mines.filter(m => m.metal === metal && m.by !== f).sort((a, b) => far(a) - far(b) || (a.site < b.site ? -1 : 1))[0];
    const pit = near && pitsOf(l).find(x => x.site.id === near.site), to = pit && keeper(pit);
    return to ? { mend: `Take ${to.name} from ${FACTION_NAMES[near!.by]}: its mine gives ${pit!.gives} ${metal} a turn.`, place: to.id, hex: to.hex } : { mend: `Send an army to look for one: no ${metal} mine of others is on your map yet.` };
  };

  // ---- Where metal comes from ----

  /** The ways over which a faction's tin or copper comes to him, the ones that are cut too. */
  const waysFrom = (x: SideId, metal: Dug): readonly TradeRoad[] => (metal === 'iron' ? [] : metal === 'tin' ? waysBetween(l, s, x, f) : waysBetween(l, s, f, x));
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
  const digs = (x: SideId, metal: Dug): Place[] => l.places.filter(p => startedWith(s, p) === x && holderOf(s, p) === x && mined(l, s, p, metal) >= (metal !== 'iron' && fieldsBronze(x) ? MINE_METAL[metal].major : 1));
  /** Those of his that stand still for want of a metal, with none of it on the road to them. */
  const still = (metal: Dug): Place[] => standing(metal === 'iron' ? 'forge' : 'foundry').map(w => at(w.place)).filter(p => shops.get(p.id)?.some(x => x.building === (metal === 'iron' ? 'forge' : 'foundry') && x.lacks?.includes(metal)) && !caravansOf(s).some(c => c.to === f && c.load[metal] && drawsOn(l, s, p).some(x => x.id === c.goal)));
  const loads = nextLoads(l, s);
  /** What to do for a smith that stands still while somebody could send him metal: every word as the end of the turn does it. */
  const remedy = (metal: Dug, dead: readonly Place[], own: readonly SupplyMine[], sellers: readonly SideId[]): Pick<SupplyGap, 'mend' | 'place' | 'hex'> => {
    const lost = own.length ? undefined : robbed(metal)[0], to = lost && keeper(lost), spot = to ?? dead[0]!, where = { place: spot.id, hex: spot.hex }, again = to ? `Retake ${to.name}` : '';
    const next = loads.find(x => (metal === 'iron') === (x.deal.ware !== 'copper' && x.deal.ware !== 'tin')), d = next?.deal, from = d && (d.from === f ? d.start.name : FACTION_NAMES[d.from]);
    if (next?.goes) return { mend: `${again && `${again}. `}The next load, ${loadText({ [d!.ware]: d!.batches * WARES[d!.ware].batch })} from ${from} for ${d!.price} coin, sets out when you end the turn.`, ...where };
    if (d) return { mend: `${again ? `${again}, or save up` : 'Save up'}: the next load costs ${d.price} coin, and your cities leave ${METAL_RESERVE} in the treasury. You have ${purseOf(s, f).coin}.`, ...where };
    // Copper and tin go only to a foundry that has the other metal from a mine of his.
    if (metal !== 'iron' && !goalsFor(l, s, f, metal).length) return to ? { mend: `${again}.`, ...where } : seize(metal);
    const deals = partners(l, s).flatMap(x => (sellers.includes(x.faction) && x.prices[metal] ? [{ x: x.faction, coin: x.prices[metal]! }] : [])).sort((a, b) => a.coin - b.coin), best = deals[0];
    const when = metal === 'iron' ? `once fewer than ${KIT_AIM} arms${forges.some(w => w.level > 1) ? ' or armor' : ''} lie ready` : 'once their bronze runs low';
    // His own mine sends too, over land or by ship, once something is wanted.
    if (metal === 'iron' && own.length && wellArmed(l, s, dead[0]!) && open(l, s, { from: f, to: f }, [at(own[0]!.to!)], dead)) return { mend: `${at(own[0]!.to!).name} sends iron ${when}.`, ...where };
    // At war it hangs on the smugglers, whatever the cities want.
    if (best && smuggled(s, { from: best.x, to: f })) { const n = smugglersIn(s, { from: best.x, to: f }); return { mend: `${again && `${again}. `}Only smugglers bring it from ${FACTION_NAMES[best.x]} while you are at war, for ${best.coin} coin a load. They go again ${n ? `in ${n} ${n === 1 ? 'turn' : 'turns'}` : 'this turn'}.`, ...where }; }
    if (best) return { mend: again ? `${again}, or buy from ${FACTION_NAMES[best.x]} for ${best.coin} coin a load: your cities send for it ${when}.` : `${FACTION_NAMES[best.x]} sells it for ${best.coin} coin a load, and your cities send for it ${when}.`, ...where };
    if (sellers.length) return { mend: `${again && `${again}. `}${list(sellers.map(x => FACTION_NAMES[x]))} ${sellers.length > 1 ? 'have' : 'has'} no load ready. Your cities send for one when there is.`, ...where };
    const mine = at(own[0]!.to!);
    return { mend: open(l, s, { from: f, to: f }, [mine], dead) ? `${mine.name} has no load ready yet. It sends one when it has.` : `No road joins ${mine.name} and ${dead[0]!.name}: take the land between them.`, ...where };
  };
  const source = (metal: Dug): void => {
    const own = mines.filter(m => m.metal === metal && m.by === f), had = goalsFor(l, s, f, metal), first = capitals.filter(p => p.seat || p.id === s.seats?.[f]), goals = had.length ? had : first.length ? first : capitals.slice(0, 1);
    const makers = sidesOf(s).filter(x => x !== f && digs(x, metal).length), willing = buysMetal(s, f) ? makers.filter(x => sells(l, s, x, f)) : [];
    // One's own mines are thread enough when there are two of them, and nobody need be asked how the others' roads are.
    const dead = still(metal);
    if (own.length > 1 && !dead.length) return;
    const open_ = willing.filter(x => open(l, s, { from: x, to: f }, digs(x, metal), goals)), it = own[0];
    if (dead.length && (it || open_.length)) {
      const b = metal === 'iron' ? 'forge' : 'foundry', stand = dead.length > 1 ? `your ${dead.length} ${b === 'forge' ? 'forges stand' : 'foundries stand'} still` : `the ${b} in ${dead[0]!.name} stands still`;
      add('still', { kind: 'idle', good: metal, text: it ? `${stand[0]!.toUpperCase()}${stand.slice(1)} for want of ${metal}.` : `${none(metal)}, and ${stand}.`, ...remedy(metal, dead, own, open_) });
      if (it) return;
    }
    if (it) {
      if (open_.length) return;
      const p = at(it.to!), inside = menOf({ units: garrisonOf(s, p.id) });
      return add('oneMine', { kind: 'thread', good: metal, text: `All your ${metal} comes from one mine in ${p.name}, ${it.gives} a turn.`, mend: inside ? `Keep men in ${p.name}: ${men(inside)} ${inside === 1 ? 'guards' : 'guard'} it now.` : `Put men into ${p.name}: nobody guards it now.`, place: p.id, hex: p.hex });
    }
    if (!open_.length) {
      const shut = willing.flatMap(x => waysFrom(x, metal)).filter(r => r.cut), cut = shut.sort((a, b) => lost(a) - lost(b))[0], angry = makers.find(x => buysMetal(s, f) && !willing.includes(x) && !s.economy!.shut?.[x]?.includes(f)), taken = angry && l.places.find(p => startedWith(s, p) === angry && holderOf(s, p) === f && (p.kind === 'capital' || p.seat)) || undefined;
      const robbed_ = robbed(metal)[0], back = robbed_ && keeper(robbed_);
      if (!buysMetal(s, f) && makers.length) return add('source', { kind: 'source', good: metal, text: `${none(metal)}, and your cities buy none.`, mend: 'Let your cities buy metal again.' });
      // A smithy on an island that no caravan reaches gets nothing from anybody, however well they sell.
      const b = metal === 'iron' ? 'forge' : 'foundry', far = capitals.filter(p => !had.includes(p));
      if (had.length && !cut && willing.some(x => open(l, s, { from: x, to: f }, digs(x, metal), far))) return add(b, { kind: 'works', good: metal, text: `No caravan with ${metal} can reach your ${b} in ${had[0]!.name}.`, ...build(b, [metal === 'iron' ? 'iron' : other(metal)], false, had) });
      if (cut) return add('source', { kind: 'source', good: metal, text: `${none(metal)}, and ${shut.length > 1 ? 'every road for it' : cut.name} is cut.`, ...reopen(cut) });
      return add('source', { kind: 'source', good: metal, text: `${none(metal)}, and ${angry && taken ? `${FACTION_NAMES[angry]} sells you none while you hold ${taken.name}` : 'nobody brings you any'}.`, ...(back ? { mend: `Retake ${back.name} from ${FACTION_NAMES[holderOf(s, back)]}.`, place: back.id, hex: back.hex } : seize(metal)) });
    }
    if (open_.length > 1) return;
    const x = open_[0]!, ways = waysFrom(x, metal), free = ways.filter(r => !r.cut), cut = ways.find(r => r.cut), name = FACTION_NAMES[x], word = promised(s, x, f);
    if (smuggled(s, { from: x, to: f })) return add('oneSeller', { kind: 'thread', good: metal, text: `All your ${metal} comes from ${name}, and only by smugglers while you are at war.`, mend: 'Make a truce, and the caravans come again.' });
    if (free.length === 1 && cut) return add('oneWay', { kind: 'thread', good: metal, text: `All your ${metal} comes by ${free[0]!.name}, and ${cut.name} is cut.`, ...reopen(cut) });
    const only = free[0]?.hexes[free[0].hexes.length >> 1];
    add('oneSeller', { kind: 'thread', good: metal, text: `All your ${metal} comes from ${name}${free.length ? `, by ${free.map(r => r.name).join(' or ')}` : ''}.`, mend: word ? `${name} promised it to you for ${word.until - s.turn + 1} more turns. After that it sells you nothing while you hold a place of theirs.` : `Take none of ${name}'s places, or it sells you nothing more.`, ...(only !== undefined && { hex: only }) });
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
    const seller = buysMetal(s, f) ? sidesOf(s).find(x => x !== f && sells(l, s, x, f) && open(l, s, { from: x, to: f }, digs(x, 'iron'), capitals)) : undefined;
    add('forge', seller ? { kind: 'works', good: 'arms', text: `You have no forge, and could have iron from ${FACTION_NAMES[seller]}.`, ...build('forge', ['iron']) } : { kind: 'source', good: 'iron', text: 'You mine no iron, and nobody brings you any for a forge.', ...seize('iron') });
  }
  // Only the first forge can be raised: whoever has a second level already lacks men before he lacks pieces.
  const makes = forges.reduce((n, w) => n + ironFor(f, forgeMakes(f, Math.max(1, w.level + (w.level && w.turnsLeft !== undefined ? 1 : 0)))), 0);
  if (can && iron.mined > makes && count.arms < count.units && forges.every(w => w.level < 2 && w.turnsLeft === undefined)) add('more', { kind: 'works', good: 'iron', text: `You dig ${iron.mined} iron a turn, and your ${forges.length > 1 ? 'forges work' : 'forge works'} up only ${makes}.`, ...build('forge', ['iron'], true) });

  // ---- What stands still and is no matter of metal ----

  const full = standing('forge').map(w => at(w.place)).find(p => shops.get(p.id)?.some(x => x.lacks?.includes('bronze')));
  const near = (['tin', 'copper', 'bronze'] as const).some(g => good(g).coming || out.some(x => x.good === g && x.rank <= RANK.foundry));
  if (full && !near) add('still', { kind: 'idle', good: 'bronze', text: `The forge in ${full.name} has no room for more arms, and no bronze to spare for armor.`, mend: 'Give arms to your men, and it goes on.', place: full.id, hex: full.hex });
  const idle = smelts ? undefined : works.find(w => w.building === 'foundry' && w.level && !w.full && !Object.keys(w.makes).length);
  if (idle && forges.length) add('more', { kind: 'idle', good: 'bronze', text: `The foundry in ${at(idle.place).name} stands still, and nobody needs its bronze before a forge makes armor.`, ...build('forge', ['iron'], true) });

  // ---- Men who could be armed ----

  const ready_ = (n: number, piece: Piece): string => `${amount(n, piece)} ${n === 1 ? 'lies' : 'lie'} ready`;
  const armies = s.armies.filter(a => a.faction === f), ready = places.flatMap(p => {
    if (!PIECES.some(x => lies(l, s, p, x)) || besieged(s, p)) return [];
    // Counted as the panel of the city counts them, so a general's guard is one of them.
    const able = PIECES.map(piece => ({ p, piece, units: without(s, p, piece).filter(u => canArm(l, s, p, kitOf([u], [piece])) === true) })).filter(x => x.units.length);
    return able.slice(0, 1);
  }).sort((a, b) => b.units.length - a.units.length || (a.p.id < b.p.id ? -1 : 1))[0];
  if (ready) {
    const { p, piece, units } = ready, u = units[0]!, need = kitOf([u], [piece])[piece]!;
    add('men', { kind: 'men', good: piece, text: `${units.length === 1 ? '1 unit' : `${units.length} units`} in ${p.name} could have ${piece}, and ${ready_(lies(l, s, p, piece), piece)}.`, mend: `Give ${amount(need, piece)} to the ${u.name} for ${need * KIT_COIN[piece]} coin.`, unit: u.id, place: p.id, hex: p.hex });
  } else if (can && good('arms').now) {
    // Nobody who stands in a city can have them: then the largest army in the field goes to the nearest city that has enough for one of its units.
    const bare = armies.map(a => ({ a, units: a.units.filter(u => !isGeneral(u) && !isElite(u) && !u.kit?.arms) })).filter(x => x.units.length && !places.some(p => p.hex === x.a.hex)).sort((x, y) => y.units.length - x.units.length || x.a.id - y.a.id)[0];
    const to = bare && places.filter(p => bare.units.some(u => canArm(l, s, p, kitOf([u], ['arms'])) === true)).sort((x, y) => apart(x.hex, bare.a.hex) - apart(y.hex, bare.a.hex) || (x.id < y.id ? -1 : 1))[0];
    if (bare && to) add('men', { kind: 'men', good: 'arms', text: `${ready_(good('arms').now, 'arms')}, and ${bare.units.length === 1 ? '1 unit' : `${bare.units.length} units`} of the ${bare.a.name} ${bare.units.length === 1 ? 'has' : 'have'} none.`, mend: `March it to ${to.name} and arm it there.`, place: to.id, hex: bare.a.hex });
  }

  // ---- An elite for a general who has none ----

  const elite = eliteOf(f), home = elite && elitesOf(l, s, f) < generalsOf(l, s, f) ? places.find(p => canTrain(l, s, p, elite) === true) : undefined;
  if (elite && home) { const { coin, label } = { ...costOf(elite), ...typeOf(elite) }, of = metalFor(elite, typeOf(elite).men); add('men', { kind: 'men', good: of.armor ? 'armor' : of.arms ? 'arms' : 'bronze', text: `${list(GOODS.filter(g => of[g as 'arms']).reverse().map(g => amount(of[g as 'arms']!, g)))} make one unit of ${label}, and they lie ready in ${home.name}.`, mend: `Train them for ${coin} coin. One of your generals has none yet.`, place: home.id, hex: home.hex }); }

  return out.sort((a, b) => a.rank - b.rank).slice(0, MOST).map(({ rank: _, ...g }) => g);
}
