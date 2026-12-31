// A battle's result: losses come off, whoever lost runs, a place changes hands, the count of battles goes up.
import type { ArmySpec, Side, Wall } from '../shared/battle';
import { FACTION_NAMES, type CampaignArmy, type CampaignOrder, type CampaignState, type UnitOutcome } from '../shared/campaign';
import { armyById, enemies, farBigger, isGeneral, men, menOf, strongest, withArmy, withoutArmy } from './armies';
import { isHeirself, leaderOf, led, officersOf } from './commanders';
import { deploy, holdNarrows } from './deploy';
import { isElite, theElite, unled } from './elites';
import { inNarrows } from './fields';
import { backAboard } from './fleets';
import { abandon, run } from './flight';
import type { Land } from './land';
import type { News } from './news';
import { atPeace } from './peace';
import { asArmy, asOne, garrisoned, garrisonOf, holderOf, holdsOut, mayTake, sideOf, take, withGarrison } from './places';
import { CITY_WALL, FLED_BACK_PERCENT, PASS_SUPPLY } from './rules';
import { trample } from './towns';

type BattleOrder = Extract<CampaignOrder, { kind: 'battle' }>;

type Sides = readonly [readonly CampaignArmy[], readonly CampaignArmy[]];
/**
 * Who fights in the pending battle, the attacker first. Side 1 of an attack on a capital or town is everybody
 * inside: the armies of its own faction, `defender` first, and then the garrison, which comes as an army with the id 0.
 */
export function fighters(l: Land, s: CampaignState): Sides | null {
  const b = s.battle, a = b && armyById(s, b.attacker), d = b && armyById(s, b.defender), p = b?.place === undefined ? undefined : l.placeById.get(b.place);
  // A save from before #301 may wait at a battle with an army in its city and no `place`: that one is fought as it was met.
  const side = d ? (p ? sideOf(l, s, d) : [d]) : p && garrisonOf(s, p.id).length ? [asArmy(s, p)] : undefined;
  return a && side ? [[a], side] : null;
}

/** An army as the battle wants it. Its units keep their order, so the outcomes come back in the same order. */
function spec(all: readonly CampaignArmy[], side: Side, city: boolean, narrows = false): ArmySpec {
  const a = asOne(all), spots: readonly { readonly x: number; readonly z: number; readonly high?: true }[] = narrows ? holdNarrows(a.units) : deploy(a.units, side, city), stand = side === 1 && (city || narrows || !!a.stand), name = FACTION_NAMES[a.faction], general = a.units.find(isGeneral);
  // Joined armies may have two generals, of whom the first leads, and two units of one name.
  const times = new Map<string, number>(), apartFrom = (n: string): string => { const k = (times.get(n) ?? 0) + 1; times.set(n, k); return k > 1 ? `${n} (${k})` : n; };
  return { name, captain: general?.name ?? '', officers: officersOf(a), ...(!general && { led: 'captain' as const }), units: a.units.map((u, i) => ({ t: u.t, n: apartFrom(u.name), x: spots[i]!.x, z: spots[i]!.z, men: u.men, ...(spots[i]!.high && { supply: PASS_SUPPLY }), ...(u.kit && { kit: u.kit }) })), ...(stand && { stand }) };
}
export function battleArmies(l: Land, s: CampaignState): readonly [ArmySpec, ArmySpec] | null {
  const f = fighters(l, s);
  return f && [spec(f[0], 0, false), spec(f[1], 1, s.battle!.place !== undefined, inNarrows(s))];
}
/** The city wall round side 1, with one gate toward the attacker, when a capital or town is attacked. */
export function battleWalls(s: CampaignState): readonly Wall[] {
  if (s.battle?.place === undefined) return [];
  const east = CITY_WALL.slice(1).map(([x2, z2], i): Wall => ({ x1: CITY_WALL[i]![0], z1: CITY_WALL[i]![1], x2, z2 }));
  return [...east.map(w => ({ x1: -w.x2, z1: w.z2, x2: -w.x1, z2: w.z1 })).reverse(), ...east];
}

/** Whole numbers, one outcome for each unit, and every man accounted for. */
function fits(a: CampaignArmy, out: readonly UnitOutcome[] | undefined): boolean {
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 0;
  return out?.length === a.units.length && a.units.every((u, i) => { const o = out[i]!; return whole(o.left) && whole(o.killed) && whole(o.fled) && o.left + o.killed + o.fled === u.men; });
}

/** Settle the pending battle, or say why not. */
export function settle(l: Land, s: CampaignState, o: BattleOrder, news: News): CampaignState | string {
  const pending = s.battle, f = fighters(l, s);
  if (!pending || !f) return 'There is no battle to settle.';
  if (![0, 1, -1].includes(o.winner)) return 'A battle is won by one side or ends in a draw.';
  if (!f.every((side, i) => fits(asOne(side), o.units[i]))) return 'The result does not match the men who fought. The battle still has to be settled.';

  const { battle: _, ...rest } = s, [[a], side1] = f as readonly [readonly [CampaignArmy], readonly CampaignArmy[]], [one, foe] = f.map(asOne) as [CampaignArmy, CampaignArmy];
  const place = pending.place === undefined ? undefined : l.placeById.get(pending.place)!, named = garrisoned(side1);
  /** Whom somebody is after the battle: his units with the men they have left. A side's outcomes come one army after the other. */
  const after = f.map((side, i) => { let k = 0; return side.map((x): CampaignArmy => ({ ...x, units: x.units.map(u => { const r = o.units[i]![k++]!; return { ...u, men: r.left + Math.floor((r.fled * FLED_BACK_PERCENT) / 100) }; }).filter(u => u.men > 0) })); });
  const mine = after[0]![0]!, his = after[1]!, left = his.filter(x => x.units.length);
  let state: CampaignState = withArmy(rest, a.id, { units: mine.units, camp: null });
  for (const x of his) state = x.id ? withArmy(state, x.id, { units: x.units, camp: null }) : withGarrison(state, place!.id, x.units);
  const lost = f.map((x, i) => menOf(asOne(x)) - menOf(asOne(after[i]!))), side = f.findIndex(x => x[0]!.faction === s.player);
  if (side >= 0 && o.winner !== -1) state = o.winner === side ? { ...state, won: state.won + 1 } : { ...state, lost: state.lost + 1 };

  // Of a battle between two others he hears what he sees of it, in one line. The rest is told as after any battle.
  const others = side < 0, near = others ? news.sees(rest, [a.hex, pending.hex]) : 'full', whose = (x: CampaignArmy): string => (x.id ? x.name : `${FACTION_NAMES[x.faction]} ${x.name}`);
  const fallen = f.map((x, i) => x.flatMap((was, k) => was.units.filter(u => isGeneral(u) && !isHeirself(s, was.faction, u) && !after[i]![k]!.units.some(y => y.id === u.id)))).flat(); // an heir gets away (heirs.ts)
  if (others && near) news.add({ kind: 'battle', hex: pending.hex, army: a.id, ...(place && { place: place.id }), text: [
    o.winner === 1 ? `The ${whose(foe)} ${side1.length > 1 ? 'beat' : 'beats'} back the ${one.name}${named ? '' : ` ${news.at(pending.hex)}`}.` : `The ${one.name} ${o.winner ? 'fights to a draw with' : 'beats'} the ${whose(foe)}${named ? '' : ` ${news.at(pending.hex)}`}.`,
    near === 'full' ? ` They lose ${men(lost[0]!)} and ${men(lost[1]!)}.` : '', fallen.length ? ` ${fallen.map(u => u.name).join(' and ')} ${fallen.length > 1 ? 'are' : 'is'} dead.` : '',
  ].join('') });

  const how = o.winner === 0 ? `The ${one.name} beats the ${foe.name}` : o.winner === 1 ? `The ${foe.name} ${side1.length > 1 ? 'beat' : 'beats'} back the ${one.name}` : `The ${one.name} and the ${foe.name} fight to a draw`;
  if (!others) news.add({ kind: 'battle', hex: pending.hex, army: a.id, ...(place && { place: place.id }), text: `${how}${named ? '' : ` ${news.at(pending.hex)}`}. The ${one.name} loses ${men(lost[0]!)}, the ${foe.name} ${men(lost[1]!)}.` });
  const gone = (x: CampaignArmy, why: string) => !others && news.add({ kind: 'battle', hex: x.hex, ...(x.id ? { army: x.id } : { place: place!.id }), text: `The ${x.name} ${why}.` });
  [mine, ...his].forEach(x => { if (!x.units.length) gone(x, 'is destroyed'); });
  // An army takes the name of its next leader at once, and somebody has to say why (#321).
  state = led(state);
  [...f[0]!, ...side1].forEach((was, i) => {
    const x = [mine, ...his][i]!, dead = was.units.filter(u => isGeneral(u) && !x.units.some(y => y.id === u.id)), now = x.id ? armyById(state, x.id) : undefined;
    // Of an army that is destroyed nobody asks who else is dead, but where the heir is.
    const away = dead.filter(u => isHeirself(s, was.faction, u)), slain = x.units.length ? dead.filter(u => !away.includes(u)) : [];
    if (others || !(away.length + slain.length)) return;
    const next = now && leaderOf(now) !== leaderOf(was) ? ` ${leaderOf(now)} leads the army now.` : '', lone = x.id && unled(x.units) ? ` ${theElite(x.units.find(isElite)!.t).replace('the', 'The')} stay with the army until you bring them to a general or a city.` : '';
    news.add({ kind: 'general', hex: pending.hex, ...(x.id ? { army: x.id } : { place: place!.id }), text: `${[...(slain.length ? [`${slain.map(u => u.name).join(' and ')} ${slain.length > 1 ? 'are' : 'is'} dead.`] : []), ...away.map(u => `${u.name} gets away.`)].join(' ')}${next}${lone}` });
  });

  // Whoever lost runs, if there is somebody to run from.
  const ships = pending.fleet;
  if (ships === undefined && o.winner === 1 && mine.units.length && left.length) state = run(l, state, armyById(state, a.id)!, pending.hex, { ...asOne(left), hex: pending.hex }, true, news) ?? state;
  // Only an attacker who won and still has men drives anybody out.
  const won = o.winner === 0 ? armyById(state, a.id) : undefined;
  let ashore = false;
  if (won) {
    // The garrison has left its place before anybody looks for a way out. Each army runs its own way, and the garrison last.
    if (place) state = withGarrison(state, place.id, []);
    for (const x of left) {
      if (!x.id) { state = abandon(l, state, x, won, news); continue; }
      const ran = run(l, state, armyById(state, x.id)!, a.hex, won, true, news);
      if (ran) state = ran; else { state = withoutArmy(state, x.id); gone(x, 'has nowhere to run and scatters'); }
    }
    // Whoever else is in the hex cannot hold it alone against an army far bigger, unless he holds out whatever comes.
    const there = () => state.armies.filter(x => x.hex === pending.hex && enemies(x.faction, a.faction)), next = strongest(there());
    if (next && farBigger(won, next)) for (const x of there()) if (!holdsOut(l, state, x) && !atPeace(state, x.faction, a.faction)) state = run(l, state, x, a.hex, won, false, news) ?? state;
    // Another enemy army or a garrison may still hold the hex. Then the winner stays outside, so enemies never share one.
    const at = l.placeAt.get(pending.hex), inside = at && enemies(a.faction, holderOf(state, at)) && garrisonOf(state, at.id).length > 0;
    if (!there().length && !inside) {
      state = withArmy(state, a.id, { hex: pending.hex });
      if (ships === undefined) news.walked(state, won, [a.hex, pending.hex], `The ${won.name} takes the ground ${news.at(pending.hex)}.`);
      else if (a.faction === s.player) { news.trod.add(pending.hex); news.add({ kind: 'sailed', hex: pending.hex, fleet: ships, army: a.id, text: `The ${won.name} storms ashore ${news.at(pending.hex)}.` }); }
      ashore = true;
      state = trample(l, state, won, [pending.hex], news);
      if (at && mayTake(l, state, a.faction, at, place?.hex)) state = take(l, state, at, won, news);
    }
  }
  // Whoever stormed from ships and did not win the ground is aboard again. Without ships there is nowhere to go.
  if (ships !== undefined && !ashore && armyById(state, a.id)) { const back = backAboard(state, a.id, ships, news); if (!back) gone(armyById(state, a.id)!, 'has no ships to go back to and scatters'); state = back ?? withoutArmy(state, a.id); }
  news.look(state);
  return state;
}
